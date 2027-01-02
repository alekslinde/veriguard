// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { NextRequest, NextResponse } from "next/server";
import { checkContent } from "@/lib/checkContent";
import { CHECK_RATE_LIMIT, checkAndRecordRateLimit, incrementCheckCount, recordTargetRegion } from "@/lib/reportStore";
import { inferTargetRegion } from "@/lib/targetRegion";
import { clientKeyFromHeaders } from "@/lib/geo";
import { readJsonObject } from "@/lib/jsonBody";
import { getUrlhausBlocklist } from "@/lib/urlhausBlocklist";
import { resolveRegion } from "@/lib/regionResolver";
import { corsHeaders, corsPreflightHeaders } from "@/lib/cors";
import { rateLimitedResponse } from "@/lib/readGuard";

// IMPORTANT: This route performs ONLY string analysis on the submitted content.
// It must NEVER make an outbound HTTP request, DNS lookup, or socket connection
// to any URL contained in the input. Doing so would notify the scammer's
// infrastructure that their link is under investigation. The CSP header
// (connect-src 'self') in next.config.ts enforces this at the browser layer;
// this comment is the server-side contract.
//
// The URLhaus blocklist fetch below is to a fixed trusted endpoint (abuse.ch),
// NOT to any user-supplied URL — it does not violate the contract above.

// Room for the blocklist download to finish after the response.
export const maxDuration = 60;

// Upper bound on the content this route will analyse, in characters. See the
// rejection below for why it is a rejection and not a truncation.
const MAX_CONTENT_LENGTH = 100_000;

/**
 * CORS preflight.
 *
 * A JSON POST is not a "simple" request — its Content-Type triggers a
 * preflight — so without this the browser's OPTIONS would 405 and the real
 * request would never be sent. An origin that is not allowlisted gets a bare
 * 204 with no CORS headers, which is what makes the browser refuse the
 * subsequent request.
 */
export async function OPTIONS(req: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: corsPreflightHeaders(req.headers.get("origin"), ["POST"]),
  });
}

export async function POST(req: NextRequest) {
  // Computed once and attached to every exit path below. A cross-origin caller
  // that gets a 429 or a 400 without these headers sees an opaque network
  // failure instead of the message, which is a bad experience and a confusing
  // one to debug from inside an extension.
  const cors = corsHeaders(req.headers.get("origin"));

  try {
    // Throttle before parsing or analysing — this endpoint is public and
    // unauthenticated, and analysis is the expensive part. The IP is used as a
    // transient key only and is never stored.
    //
    // Every caller is charged, identified or not: this calls the limiter
    // directly rather than going through rateLimitRead, which skips an
    // "unknown" IP because a cache stands behind the feed routes. Nothing
    // absorbs the cost here.
    if (!checkAndRecordRateLimit(`check:${clientKeyFromHeaders(req.headers)}`, CHECK_RATE_LIMIT)) {
      return rateLimitedResponse("Too many checks — give it a minute and try again.", cors);
    }

    const body = (await readJsonObject(req)) ?? {};
    const { content, region, surface, shareRegion } = body as {
      content?: unknown;
      region?: string;
      surface?: string;
      /**
       * Opt-out for target-region inference. Defaults to on: the inference is
       * aggregate-only — a day-bucketed counter with no per-check row, no IP
       * and no content — so there is no per-user record to withhold, and the
       * coverage question it answers is one the project cannot otherwise ask.
       * A client sending `false` is excluded from the aggregate entirely.
       */
      shareRegion?: boolean;
    };

    if (typeof content !== "string" || !content.trim()) {
      return NextResponse.json({ error: "Missing content" }, { status: 400, headers: cors });
    }

    // Analysis is superlinear in the length of the input: several detection
    // patterns scan the whole content, and a long non-matching run costs far
    // more than a matching one. Unbounded, a single request could occupy a CPU
    // for a minute, which the rate limit alone does not prevent — it caps how
    // often a caller asks, not how much each ask costs.
    //
    // Rejected rather than truncated: the tail of a pasted email is exactly
    // where the scam signal often sits, and silently scoring half an input
    // would return a confident verdict on evidence the user cannot see was
    // dropped. The limit sits well above a real paste — a raw email with full
    // headers runs to a few tens of KB — so reaching it means something other
    // than a person checking a message.
    if (content.length > MAX_CONTENT_LENGTH) {
      return NextResponse.json(
        {
          error: "That's too long to check — paste just the suspicious message.",
          code: "content_too_long",
        },
        { status: 413, headers: cors },
      );
    }

    // Explicit choice wins over the platform geo header; falls back to the
    // default region when neither is available (e.g. local dev).
    const resolvedRegion = resolveRegion(req.headers, region);

    // The live blocklist is cached for 6 hours. With no copy yet this waits two
    // seconds at most, then the check goes ahead without it and says so.
    const blocklist = await getUrlhausBlocklist();

    // Pull each identifier out of the input and assess it on its own. All
    // analysis is pure string work — no outbound request is made to the input.
    // Expansion runs server-side so the shortener sees our infrastructure and
    // never the user's IP (see the transport contract in lib/urlExpander.ts).
    const { text, results } = await checkContent(content, blocklist, resolvedRegion, { fetcher: fetch });

    // The surface is client-supplied, so it is validated against an allowlist
    // rather than trusted: an unchecked value would let anyone write arbitrary
    // rows into the telemetry aggregate. Only the two surfaces that actually
    // reach this route are accepted; anything else — including a missing value
    // from an older client — records as `web`, which is what this endpoint
    // served before the share target existed.
    const checkSurface = surface === "share" ? "share" : "web";
    incrementCheckCount(checkSurface).catch(() => {});

    // Which country the content appeared to be AIMED at, which is not the same
    // as `resolvedRegion` — that records where this request connected from. The
    // two disagreeing is the whole point: an HMRC impersonation forwarded from
    // Sydney is a GB campaign seen from AU, and nothing else records that.
    //
    // The DB write is deliberately not awaited, matching the check counter
    // above: the caller is waiting on a verdict, and a telemetry write must not
    // add latency to it. The INFERENCE itself is synchronous and does run on
    // the response path — it is pure string matching against module-scope
    // regexes, with no allocation per suffix.
    //
    // `.catch()` rather than bare `void`: `recordTargetRegion` swallows its own
    // failures today, so this is belt-and-braces, but a floated promise with no
    // handler turns any future throw into an unhandled rejection that takes the
    // process down rather than dropping a telemetry row.
    if (shareRegion !== false) {
      const target = inferTargetRegion(text);
      recordTargetRegion(checkSurface, target.region, target.confidence).catch(() => {});
    }

    // An empty list means it could not be fetched, so the client can say that
    // this one check did not run instead of presenting a clean result as whole.
    return NextResponse.json(
      { results, region: resolvedRegion, blocklistChecked: blocklist.size > 0 },
      { headers: cors },
    );
  } catch {
    return NextResponse.json(
      { error: "Something went sideways on our end" },
      { status: 500, headers: cors },
    );
  }
}

// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Who an email says it is from: an address ending scammers favour, an official name
// on somebody else's address, and a greeting that doesn't know the reader's name.
//
// These read what only an email has, after the discount on its body, so each
// declares one bare weight. What the headers contradict among themselves, such as a
// Reply-To that goes elsewhere, is `analyseEmailIdentities`.

import { domainOf, parseEmailHeaders } from "../emailHeaders";
import { bodyAfterHeaders } from "../messageBody";
import { isOrganisationHost } from "../organisationHosts";
import { claimsToBe } from "../senderClaim";
import type { Context, SignalDef } from "../signalRegistry";
import { row } from "./shared";

/** The sender named in the first From line inside a forwarded body, if any. */
function forwardedSender(body: string): { display: string; domain: string } | null {
  const line = /^[>\s]{0,8}From:[^\n]{1,300}/im.exec(body)?.[0];
  if (!line) return null;
  const { fromDisplay, fromAddress } = parseEmailHeaders(line.replace(/^[>\s]+/, ""));
  return fromAddress ? { display: fromDisplay, domain: domainOf(fromAddress) } : null;
}

/**
 * Whether the sender claims an official name from a domain that is not that
 * organisation's. Naming one is not enough: see `claimsToBe`.
 *
 * Both the names and the domains that count as matching are regional. A region with
 * no national suffixes skips the rule rather than calling every sender an impersonator.
 */
function pretendsToBeOfficial(ctx: Context): boolean {
  const { pack } = ctx;
  const headers = ctx.headers;
  if (!headers?.fromAddress || pack.trustedHostSuffixes.length === 0) return false;
  const said = {
    display: headers.fromDisplay,
    subject: headers.subject,
    body: bodyAfterHeaders(ctx.original),
  };
  const falselyClaims = (domain: string, claim: typeof said) =>
    domain !== "" &&
    !isOrganisationHost(domain, pack) &&
    pack.officialSenderNames.some((name) => claimsToBe(name, claim));
  if (falselyClaims(domainOf(headers.fromAddress), said)) return true;
  // A forwarded scam makes its claim in the inner From line, so that sender is
  // judged as well, on its own address.
  const inner = forwardedSender(said.body);
  return inner !== null && falselyClaims(inner.domain, { ...said, display: inner.display });
}

export const SENDER_SIGNALS: readonly SignalDef[] = [
  {
    id: "sender.ending",
    reads: ["headers"],
    channels: ["email"],
    weight: 30,
    kind: "epistemic",
    evaluate: (ctx) => {
      const domain = domainOf(ctx.headers?.fromAddress ?? "");
      const ending = ctx.pack.suspiciousTlds.find((tld) => domain.endsWith(tld));
      return row(
        ending !== undefined,
        `The sender's address ends in ${ending} — scammers often use this ending`,
        "sender",
      );
    },
  },
  {
    id: "sender.mismatch",
    reads: ["headers", "original"],
    channels: ["email"],
    weight: 40,
    kind: "epistemic",
    evaluate: (ctx) =>
      row(
        pretendsToBeOfficial(ctx),
        "Says it's an official sender, but the address doesn't match — someone is pretending to be them",
        "sender",
      ),
  },
];

export const GREETING_SIGNALS: readonly SignalDef[] = [
  {
    id: "greeting.nameless",
    reads: ["original"],
    channels: ["email"],
    weight: 15,
    kind: "structural",
    evaluate: (ctx) =>
      row(
        /dear (customer|user|member|valued|account holder|sir|madam)/i.test(ctx.original),
        "Doesn't use your name (e.g. 'Dear Customer') — real companies usually do",
        "sender",
      ),
  },
];

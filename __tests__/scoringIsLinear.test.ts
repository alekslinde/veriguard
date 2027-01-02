// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkSms, checkEmail, checkCustom, analyzeContent } from "@veriguard/detect/scamDetector";

// Scoring cost grows with the length of the input, not with its square.
//
// Every entry point here scores attacker-supplied text: `/api/check` takes a
// paste from a request, the WebExtension scores in the user's browser, and the
// inbound-email worker scores whatever was forwarded to it. A pattern that
// backtracks turns any of those into a CPU exhaustion with one message, and
// nothing else in this suite would notice — the verdict is correct, just slow.
//
// Found by CodeQL on a forwarding-scaffold pattern, as `js/polynomial-redos`,
// and confirmed by measurement rather than taken on the tool's word:
// `"12:34" + " "*n + "-" + " "*n` through `checkSms` took 326ms at 4 KB, 1.4s at
// 8 KB and 5s at 16 KB — four times the work for twice the input. The pattern
// was a chat-export line whose middle was `.*?` ahead of an optional `\]?` and
// two `\s*`, so on a line whose trailing `:` never arrived, every way of
// splitting the run of spaces was retried. Bounding the middle and excluding the
// separator from it leaves exactly one way to split a candidate line.
//
// The alert named a file this change had only MOVED the pattern into, so the
// same line sits unflagged on the default branch at its old path. It was a real
// defect either way, which is the argument for measuring rather than triaging on
// where a tool points.
//
// ## Why this asserts a ratio and not a duration
//
// A wall-clock threshold ("under 100ms") measures the machine: it fails on a
// loaded CI runner and passes on a fast laptop with the defect present. The
// ratio between two sizes is the property that actually distinguishes linear
// from quadratic, and it is what survives being run anywhere.
//
// Generous bounds, deliberately. Quadratic at these sizes is a factor of ~16
// across a 4× length increase; linear is ~4. The gate sits at 8, which no
// timing noise reaches from below and no polynomial blowup escapes from above.
// A tighter bound would buy nothing and start failing for reasons that are not
// defects.

/**
 * Inputs built to maximise backtracking against the forwarding and header
 * scaffolding, which is the code that inspects the START of a message and so
 * the code with the most alternatives to try.
 *
 * Each is a line that *begins* like something on the scaffold list and then
 * never completes it — the shape that makes an engine exhaust every split
 * before failing. A string that matches cleanly is fast; the adversarial case
 * is the near-miss.
 */
const adversarial: Array<{ label: string; build: (n: number) => string }> = [
  {
    // The measured case. Opens like a chat-export timestamp, carries two long
    // runs of whitespace around a separator, and has no trailing colon.
    label: "chat-export prefix with no closing colon",
    build: (n) => "12:34" + " ".repeat(n) + "-" + " ".repeat(n) + "x",
  },
  {
    // The routine-notice and questions-offer patterns: every word is a start
    // and none completes.
    label: "repeated openings of a routine notice and a questions offer",
    build: (n) => "call us your card questions about ".repeat(Math.ceil(n / 34)),
  },
  {
    // The inline-SVG check and the payment-brand pattern, in the same way.
    label: "repeated data: images and a payment brand with no subject",
    build: (n) => "src=data:image/svg+xml, from your paypal ".repeat(Math.ceil(n / 41)),
  },
  {
    // The sender-claim patterns, run once per official name. They need a From
    // line to run at all, and each phrase here starts one and does not finish.
    label: "repeated openings of a sender claim",
    build: (n) =>
      "From: a <a@b.com>\nSubject: x\n\n" + "this is your natwest online from: ".repeat(Math.ceil(n / 34)),
  },
  {
    // The false-alert, job-pay and card-advice patterns, again never finishing.
    label: "repeated openings of an alert, a parking fine and a job offer",
    build: (n) =>
      "new payee if this was not a parking fine pay your no experience needed reply £100 to £ call us number on "
        .repeat(Math.ceil(n / 105)),
  },
  {
    // The investment-group and paid-rating patterns. "we made 1…" ran to the end
    // of the text from every start: 27ms at 25,000 characters, 431ms at 100,000.
    label: "repeated openings of an investment tip and a paid rating",
    build: (n) => "we made 1 your stock group mr rating hotels turn 5 $200 to ".repeat(Math.ceil(n / 59)),
  },
  {
    label: "repeated openings of an upfront fee",
    build: (n) => "you have won your loan pay the need $9 avoid unless located the money ".repeat(Math.ceil(n / 70)),
  },
  {
    // The job comes first, or the rule stops before it looks for a payment.
    label: "repeated openings of a paid-for job",
    build: (n) => "You're hired. " + "selected for application for a pay fee N3 need $9 deposit salary not you ".repeat(Math.ceil(n / 73)),
  },
  {
    label: "repeated sums and payment methods in a job message",
    build: (n) => "New hires. " + "N3 $9 fee sort code iban need cover zelle will be $5 to $6 ".repeat(Math.ceil(n / 60)),
  },
  {
    label: "repeated openings of a donation appeal",
    build: (n) => "flood sick needs your a b donate give your c donation please ".repeat(Math.ceil(n / 61)),
  },
  {
    // Needs a named agency, or the rule stops before it looks for the disclaimer.
    label: "repeated openings of an agency disclaimer",
    build: (n) => "ATO never not ask you to contact you continue on a b c ".repeat(Math.ceil(n / 55)),
  },
  {
    label: "repeated openings of a hurried payment",
    build: (n) =>
      "anydesk read your pc is pay supplier i'm in a flat can't show send the i paid upgrade pay with "
        .repeat(Math.ceil(n / 95)),
  },
  {
    // Each demand is checked against the words before it. Every one here is somebody
    // else's to pay, so none ends the search.
    label: "one long sentence of payments that are not asked for",
    build: (n) => "I paid. My visa keys courier " + "we pay the fee ".repeat(Math.ceil(n / 15)),
  },
  {
    label: "repeated openings of a courier cost, a held payment and a lost visa",
    build: (n) =>
      "I paid. " + "courier pending held visa code went insurance pay the need invoice members up 2 picks my video "
        .repeat(Math.ceil(n / 96)),
  },
  {
    // Each address inside a link is read too, so the depth must be capped.
    label: "links nested inside links",
    build: (n) => "https://a.example/?u=".repeat(Math.ceil(n / 20)),
  },
  {
    // The start of an address without a scheme, which never reaches its host.
    label: "runs of blanks and slashes inside a link",
    build: (n) => {
      const run = (part: string) => part.repeat(Math.ceil(n / 4 / part.length));
      return `https://a.example/?u=${run("%20")}x&v=${run("/")}&w=/${run("%09")}x&y=${run("/%09")}&${run("z=//")}&${run("http:")}`;
    },
  },
  {
    label: "a host that is a run of dots, and one inside a link",
    build: (n) => `https://a${".".repeat(n / 2)}a https://a.example/?u=https://a${".".repeat(n / 2)}a`,
  },
  {
    // Each address a real site forwards to is scored before the site is trusted.
    label: "an official site forwarding again and again",
    build: (n) => "https://my.gov.au/x?a=https://b.example/ ".repeat(Math.ceil(n / 41)),
  },
  {
    // Every link in a message is checked, so their number must be capped.
    label: "many links to different hosts",
    build: (n) => Array.from({ length: Math.ceil(n / 24) }, (_, i) => `https://h${i}.example.com`).join(" "),
  },
  {
    label: "security-link wrappers nested without end",
    build: (n) => "https://urldefense.com/v3/__".repeat(Math.ceil(n / 28)) + "https://a.com__;".repeat(4),
  },
  {
    label: "bracketed chat-export prefix, unclosed",
    build: (n) => "[12:34" + " ".repeat(n) + "-" + " ".repeat(n) + "x",
  },
  {
    // Header-shaped, with the whitespace the header pattern's `\s*` can absorb.
    label: "header-shaped line that never resolves",
    build: (n) => "From" + " ".repeat(n) + ":" + " ".repeat(n),
  },
  {
    // The forwarded-message marker, which has two `-{2,}` runs and `\s*`
    // between them, and must end at `$`.
    label: "forwarded-message marker that never terminates",
    build: (n) => "--" + " ".repeat(n) + "forwarded message" + " ".repeat(n),
  },
  {
    // A brand's own-site link with a long run of "!" inside its path. The SMS
    // own-site check trimmed each link's trailing punctuation with
    // `/[.,;:!?)]+$/`, which retries from every "!" of a run that does not end
    // the link. CodeQL flagged it as `js/polynomial-redos`. Through checkSms a
    // run of 2,000 took 3.5ms, 8,000 took 34ms and 32,000 took 530ms. The trim
    // is an index scan now. The run is twice `n` so that it, and not the rest
    // of the message, sets the cost.
    label: "own-site link with a long run of punctuation inside it",
    build: (n) => "Amazon: your order has shipped. Track it at https://www.amazon.com.au/" + "!".repeat(2 * n) + "x",
  },
  {
    // Many scaffold-shaped lines rather than one long one, so the per-line loop
    // and its cap are exercised too.
    label: "many near-miss scaffold lines",
    build: (n) => Array.from({ length: Math.floor(n / 10) }, () => "Note: x").join("\n"),
  },
  {
    // A listed brand's real site with a short brand entry glued into every
    // label of a long subdomain chain: "nbn0.nbn1.….nbnco.com.au". The
    // brand-in-hostname rule reads outwards from each "nbn" to find the host it
    // sits in, so an unbounded read covered the whole chain once per label —
    // 6.4s at 63 KB through checkSms. The read stops where a DNS name must.
    label: "brand entry glued into every label of a long host",
    build: (n) =>
      "NBN Co: details at " +
      Array.from({ length: Math.ceil(n / 6) }, (_, i) => `nbn${i % 100}`).join(".") +
      ".nbnco.com.au",
  },
  {
    // Every link is compared with the sender before "password" stops counting.
    label: "a password notice with a different subdomain in every link",
    build: (n) =>
      "From: Acme <a@acme.co.uk>\nSubject: Reset your password\n\nReset your password " +
      Array.from({ length: Math.ceil(n / 24) }, (_, i) => `https://a${i}.acme.co.uk/r`).join(" "),
  },
  {
    label: "a run of verbs that never reach a password",
    build: (n) => "password. " + "confirm enter ".repeat(Math.ceil(n / 14)),
  },
  { label: "many small fees beside larger amounts", build: (n) => "parcel pay $45 a $2.15 fee ".repeat(Math.ceil(n / 27)) },
  {
    label: "a fake bill whose digits never become an amount",
    build: (n) => "Norton. To cancel this order, call us. " + "111 222 ".repeat(Math.ceil(n / 8)),
  },
  // A pattern that starts with `\s*` is tried from every character of a run of
  // whitespace.
  { label: "a run of line breaks", build: (n) => `Hi${"\n".repeat(n)}there` },
  { label: "a run of spaces", build: (n) => `Hi${" ".repeat(n)}there` },
  { label: "blank lines with spaces in them", build: (n) => `Hi${" \r\n".repeat(Math.ceil(n / 3))}there` },
  { label: "a run of tabs between a greeting and a name", build: (n) => `Hi. Hey${"\t".repeat(n)}mum${"\t".repeat(n)}x` },
  {
    // Links without a scheme were trimmed with `/[.,;:!?)]+$/` after the schemed
    // path had moved to an index scan, so the own-site case above passed while
    // "auspost.com.au/!!!…x" was still quadratic: a run of 40,000 took 1.6s and
    // 99,000 took 7.9s. Both kinds of link share the one index scan now.
    label: "schemeless link with a long run of punctuation inside it",
    build: (n) => "Track your parcel at auspost.com.au/" + "!".repeat(2 * n) + "x",
  },
];

/** Median of three runs, so one scheduling hiccup does not decide the result. */
async function medianMs(run: () => unknown): Promise<number> {
  const samples: number[] = [];
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    await run();
    samples.push(performance.now() - t0);
  }
  return samples.sort((a, b) => a - b)[1];
}

const SMALL = 2_000;
const LARGE = 8_000;
/** 4× the input. Linear is ~4× the work, quadratic ~16×. */
const MAX_GROWTH = 8;
/** Below this, the ratio is measuring timer noise rather than the algorithm. */
const FLOOR_MS = 2;
/** A busy machine can spoil one measurement. A slow pattern is slow in all of them. */
const TRIES = 3;

async function expectLinear(name: string, run: (text: string) => unknown, build: (n: number) => string): Promise<void> {
  let result = "";
  for (let i = 0; i < TRIES; i++) {
    const small = await medianMs(() => run(build(SMALL)));
    const large = await medianMs(() => run(build(LARGE)));

    // Too fast to measure is a pass: the defect this guards against is not
    // subtle at these sizes — it was 5 seconds — so an unmeasurably quick
    // result cannot be hiding it.
    if (large < FLOOR_MS) return;

    const growth = large / Math.max(small, 0.05);
    if (growth < MAX_GROWTH) return;
    result = `${name} took ${small.toFixed(1)}ms at ${SMALL} chars and ${large.toFixed(1)}ms at ${LARGE} — ${growth.toFixed(1)}× for 4× the input, which is superlinear`;
  }
  expect.fail(result);
}

// Every message entry point, `checkEmail` included.
//
// It was excluded for one commit, because it carried a *second* polynomial
// blowup of its own: the four SVG-attachment patterns, each using three
// variable-length lookbehinds (`{0,200}`) re-evaluated at every position —
// 169ms at 16 KB, 2.1s at 64 KB, 8.1s at 128 KB, with profiling putting 1757 of
// ~1850 samples in two of them against this file's own pattern at 75. Finding it
// is what this suite is for; the ratio assertion failed on `checkEmail` at
// 9–12.6× the first time it ran.
//
// Both are fixed, so the list is whole. That matters more than it sounds: a test
// file quietly covering two of three entry points is the "partial check
// reporting a clean sweep" shape, and the engine's one remaining `.*?` and every
// variable-length lookbehind in the scoring path are now gone.
//
// `analyzeContent` is the entry point behind a paste. Only it undoes defanging
// and collects links written without a scheme.
const entryPoints: Array<[string, (t: string) => unknown]> = [
  ["checkSms", (t) => checkSms(t, undefined, "AU")],
  ["checkEmail", (t) => checkEmail(t, undefined, "AU")],
  ["checkCustom", (t) => checkCustom(t, undefined, "AU")],
  ["analyzeContent", (t) => analyzeContent(t, undefined, "AU")],
];

describe("scoring cost grows linearly in the length of the input", () => {
  for (const [name, check] of entryPoints) {
    it.each(adversarial)(`${name} — $label`, ({ build }) => expectLinear(name, check, build));
  }

  it("scores a large adversarial input in a time a request can afford", async () => {
    // The ratio test above cannot see a cost that is linear but enormous, so
    // one absolute bound, set loosely enough to be about the algorithm rather
    // than the machine. The pre-fix figure here was ~5s at a quarter of this
    // length.
    const text = "12:34" + " ".repeat(32_000) + "-" + " ".repeat(32_000) + "x";
    expect(await medianMs(() => checkSms(text, undefined, "AU"))).toBeLessThan(2_000);
  });

  // The email path does strictly more work than the SMS path — it runs the SMS
  // pass and then its own sender, link and attachment rules — but "more" should
  // be a constant factor, not a different curve.
  //
  // This is the case that would have caught the SVG blowup on its own, and it is
  // kept as a ratio between the two channels rather than a duration for the same
  // reason the rest of this file is. Measured after both fixes, the two are
  // within noise of each other at every size: 22ms vs 23ms at 16 KB, 89ms vs
  // 88ms at 64 KB, 178ms vs 176ms at 128 KB. Before them, email was 8.1s against
  // SMS's 193ms at 128 KB.
  it("does not cost disproportionately more than the SMS path", async () => {
    const text = "12:34" + " ".repeat(16_000) + "-" + " ".repeat(16_000) + "x";
    const sms = await medianMs(() => checkSms(text, undefined, "AU"));
    const email = await medianMs(() => checkEmail(text, undefined, "AU"));
    expect(
      email,
      `email took ${email.toFixed(1)}ms against SMS ${sms.toFixed(1)}ms on the same text`,
    ).toBeLessThan(Math.max(sms * 6, 100));
  });
});

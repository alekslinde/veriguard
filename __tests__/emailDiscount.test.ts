// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkSms, checkEmail } from "@veriguard/detect/scamDetector";

// The email path scores an SMS pass over the body at 0.7. That is right for
// keyword-frequency signals — a longer message has more room to use an ordinary
// word, so a keyword hit really is weaker evidence — and wrong for a gated
// composite, which needs several independent halves to line up and does not
// become likelier to misfire because the text is longer.
//
// Before this, the discount demoted composites across the verdict boundary:
// the family script 45 → 31, task-payment 40 → 28, messaging-hijack 60 → 42.
// Each landed on "something's a bit sus", which reads as permission to keep
// reading. Found by the metamorphic eval's forwarded-prefix transform.

const asEmail = (body: string) =>
  `From: Someone <someone@example.invalid>\nSubject: hi\n\n${body}`;

/**
 * Composites whose verdict must be the same by SMS and by email.
 *
 * Each declares its own email weight in the signal registry and is scored outside
 * the discounted body pass. The exact weights are pinned per signal, in
 * `clickFixPinned`, `splicedWordingPinned`, `familyImpersonationPinned`,
 * `taskPaymentPinned` and `lastCompositesPinned`. This asserts what those are for:
 * the reader's verdict does not change with the channel.
 */
const composites: Array<[string, string, string]> = [
  [
    "messaging hijack",
    "WhatsApp: your account has been flagged for unusual activity and will be restricted within 24 hours.",
    "likely_scam",
  ],
  [
    "callback SMS",
    "You have been charged $1,249.00 for an Apple iPhone 17 order. If you did not make this purchase call 1800 954 112 to cancel.",
    // Deliberately pitched at suspicious (30), not likely_scam — see #463's
    // acceptance criteria. The property under test is "the same tier on both
    // channels", not "every composite reaches likely_scam".
    "suspicious",
  ],
];

describe("gated composites survive the email discount", () => {
  it.each(composites)("keeps the %s verdict on the email path", (_label, body, verdict) => {
    const sms = checkSms(body, undefined, "AU");
    const email = checkEmail(asEmail(body), undefined, "AU");

    // The composite is what the reader acts on, so the verdict must not drop a
    // tier merely because the same words arrived by email.
    expect(sms.verdict).toBe(verdict);
    expect(email.verdict).toBe(verdict);
  });

  it.each(composites)("accounts for the %s row in the email evidence", (_label, body, _verdict) => {
    const email = checkEmail(asEmail(body), undefined, "AU");
    const summed = (email.signals ?? []).reduce((n, s) => n + s.points, 0);
    // The rows sum to the score shown, and none of them is a blank bullet.
    expect(summed).toBe(email.score);
    expect((email.flags ?? []).every((f) => f.trim().length > 0)).toBe(true);
  });
});

// Kept here, outside the table, because it asks a different question of the
// splice rule than `splicedWordingPinned` does. That file pins the row at 25 on
// every channel; this asserts the property the row exists for — an email and an
// SMS carrying the same spliced body reach the same VERDICT. The rule is
// deliberately pitched below likely_scam, restoring a floor rather than
// delivering a verdict the keyword layer would have had to earn, so 25 against a
// threshold of 20 is the whole margin: at 0.7 it became 17 and the email read
// "safe" where the identical SMS read "suspicious".
describe("the spliced-wording signal survives the email discount", () => {
  const body = "Your ассount has been suspended";

  it("keeps its SMS score and verdict on the email path", () => {
    const sms = checkSms(body, undefined, "AU");
    const email = checkEmail(asEmail(body), undefined, "AU");
    expect(sms.verdict).toBe("suspicious");
    expect(email.score).toBe(sms.score);
    expect(email.verdict).toBe("suspicious");
  });

  it("restores the row rather than adding a padding one", () => {
    const email = checkEmail(asEmail(body), undefined, "AU");
    const summed = (email.signals ?? []).reduce((n, s) => n + s.points, 0);
    expect(summed).toBe(email.score);
    expect((email.flags ?? []).every((f) => f.trim().length > 0)).toBe(true);
  });
});

describe("keyword signals stay discounted", () => {
  it("still softens a message scored by keyword frequency", () => {
    // The discount's actual purpose. This must keep working, or the fix above
    // has simply removed it.
    const body =
      "URGENT: act now, your account is suspended, verify immediately, claim your refund before it expires.";
    const sms = checkSms(body, undefined, "AU");
    const email = checkEmail(asEmail(body), undefined, "AU");

    expect(sms.score).toBeGreaterThan(email.score);
  });
});

// #469: a deferred brand-mention row ("Claims to be from a well-known
// company") settles corroborated inside the SMS sub-pass whenever anything
// else there scores — a plain keyword rule is enough, no composite required.
// `merge` then discounted that row at 0.7x along with everything else, even
// though its weight already IS "something else here confirmed this": a
// verdict about the rest of the evidence, not the keyword-frequency claim the
// discount exists to soften. The corroborator here is "Asks you to call a number", a plain
// `sig.add`, not a composite with a row to restore by name.
describe("a deferred row corroborated by a plain keyword rule survives the email discount", () => {
  const body = "Medibank: you have recieve a refund, please call us to claim it kindly.";

  it("keeps the SMS verdict on the email path", () => {
    const sms = checkSms(body, undefined, "AU");
    const email = checkEmail(asEmail(body), undefined, "AU");

    expect(sms.verdict).toBe("likely_scam");
    expect(email.verdict).toBe("likely_scam");
  });

  it("carries the brand-mention row at full weight, not 0.7x", () => {
    const email = checkEmail(asEmail(body), undefined, "AU");
    const brandRow = (email.signals ?? []).find((s) => s.text.startsWith("Claims to be from a well-known company"));

    expect(brandRow?.points).toBe(20);
  });

  it("still sums the evidence list to the score", () => {
    const email = checkEmail(asEmail(body), undefined, "AU");
    const summed = (email.signals ?? []).reduce((n, s) => n + s.points, 0);
    expect(summed).toBe(email.score);
  });
});

// The fix above (carrying an undiscountable row at full weight rather than
// funding it from inside the discounted total) must still respect the SMS
// sub-pass's OWN 100-point clamp. This body's raw signals sum past 100
// (checkSms clamps with a visible "capped at 100" row), so the discount here
// has to be scaled off the clamped sub.score, not off the uncapped row sum —
// scaling off the raw sum would hand the email path points checkSms itself
// never awarded.
describe("the discount still respects the SMS sub-pass's own clamp", () => {
  // Three plain keyword rules, none of them scored from the registry and
  // none of them `undiscountable` — chosen so nothing here is restored by a
  // separate mechanism, and the only thing under test is whether `merge`
  // scales the discount off checkSms's clamped score (100) or its uncapped
  // row total (120).
  const body =
    "URGENT: act now, your account is suspended, verify immediately! You have been selected to WIN a $1000 prize, " +
    "claim your reward now! CONGRATULATIONS you have won a free iPhone. Please forward the verification code you " +
    "just received to confirm your identity.";

  it("clamps the SMS total before the email path ever sees it", () => {
    const sms = checkSms(body, undefined, "AU");
    const rawTotal = (sms.signals ?? []).filter((s) => s.points > 0).reduce((n, s) => n + s.points, 0);
    // The precondition this test relies on: the raw per-row sum is over 100,
    // and finalise() already pulled the reported score back down to 100 with
    // a visible clamp row.
    expect(sms.score).toBe(100);
    expect(rawTotal).toBeGreaterThan(100);
  });

  it("discounts off the clamped score, not the uncapped row total", () => {
    const email = checkEmail(asEmail(body), undefined, "AU");
    const summed = (email.signals ?? []).reduce((n, s) => n + s.points, 0);

    // Scaling off the uncapped raw total (120) instead of the clamped
    // sms.score (100) would inflate this to floor(120 * 0.7) = 84; the
    // clamp-respecting figure is floor(100 * 0.7) = 70.
    expect(summed).toBe(70);
    expect(summed).toBe(email.score);
  });
});

// Kept here, outside the table, for the reason the splice-rule block above is:
// it asks a different question of the family gate than
// `familyImpersonationPinned` does. That file pins the row at 45 on both
// channels; this asserts the property the row exists for — forwarding is how
// this script most often reaches a checker, and the wrapper must not change the
// verdict. The gate's weight is now its own declaration, so what is at risk here
// is the anchor rather than the arithmetic.
describe("forwarding does not defuse a composite", () => {
  const core =
    "Hi Mum, I dropped my phone in the sink and this is my new number. Can you transfer $850 today?";
  const forwarded = `---------- Forwarded message ----------\nFrom: Unknown\nSubject: Fwd: hi\n\n${core}`;

  it.each([
    ["forwarded once", forwarded],
    ["forwarded then quoted", forwarded.split("\n").map((l) => `> ${l}`).join("\n")],
    ["forwarded then double-quoted", forwarded.split("\n").map((l) => `>> ${l}`).join("\n")],
  ])("holds the verdict through %s", (_label, text) => {
    // The two wrappers nest: forwarding a message someone already forwarded you
    // quote-marks the whole thing, scaffold lines included. Each worked alone
    // while the pair — the commonest real case — did not.
    expect(checkSms(text, undefined, "AU").verdict).toBe("likely_scam");
  });
});

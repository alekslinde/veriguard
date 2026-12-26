// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkSms } from "@veriguard/detect/scamDetector";

// Coverage for the two 2026-11-15 roadmap proposals the sweep could not file
// itself: #552 (BASE gold "safekeeping" courier scam) and #553 (IE Garda
// missing from the no-link senders).
//
// Where the shipped behaviour differs from the filing:
// - #552 anchors the handoff as "gold to the courier/officer" rather than
//   "hand the gold to" and "give the gold to the courier". The filing's two
//   could both match one sentence, and neither matched its own second lure
//   ("give the gold to our courier"). "buy gold for safekeeping" is dropped:
//   "gold for safekeeping" already matches inside it.

const goldHit = (flags: string[]) =>
  flags.some((f) => f.startsWith("Asks for private details") && /gold/.test(f));
const noLinkFlag = (flags: string[]) => flags.find((f) => f.includes("never asks for details that way"));

describe("#552 base — gold 'safekeeping' courier scam", () => {
  it("gives each filed lure a gold hit", () => {
    // Probed 2026-12-02 against main: safe 0 and safe 0, no signals at all.
    for (const [text, region] of [
      ["Please withdraw your savings and convert to gold for safekeeping with our officer.", "AU"],
      [
        "This is Officer Daniels from the fraud department. Your bank account has been compromised. Please withdraw your savings, buy gold, and give the gold to our courier for safekeeping while we investigate.",
        "US",
      ],
    ]) {
      expect(goldHit(checkSms(text, undefined, region).flags), text).toBe(true);
    }
  });

  it("corroborates the existing courier phrase, reaching suspicious", () => {
    // Probed 2026-12-02 against main: safe 15, "courier will collect" alone.
    const r = checkSms("A courier will collect your gold bars for safekeeping tomorrow morning.", undefined, "AU");
    expect(goldHit(r.flags)).toBe(true);
    expect(r.verdict).toBe("suspicious");
  });

  it("reaches likely_scam on a full-length script", () => {
    const r = checkSms(
      "This is Agent Miller from the Federal Trade Commission. Your bank accounts have been hacked and your savings are at risk. To protect your funds, convert your savings to gold. A courier will collect the gold for safekeeping in a protected account.",
      undefined,
      "US",
    );
    expect(r.verdict).toBe("likely_scam");
  });

  it("scores one handoff sentence once", () => {
    const r = checkSms("Hand the gold to the courier at your door.", undefined, "GB");
    expect(goldHit(r.flags)).toBe(true);
    expect(r.score).toBe(15);
  });

  it("leaves ordinary gold storage and family messages safe", () => {
    for (const text of [
      "Store your gold for safekeeping in our fully insured Perth vault. Storage from $9.95 a month.",
      "Mum left me her gold for safekeeping while she moves house.",
      "Gold price update: up 1.2% this week. Buy gold bars online with free insured delivery.",
    ]) {
      expect(checkSms(text, undefined, "AU").verdict, text).toBe("safe");
    }
  });
});

describe("#553 IE — Garda as a no-link sender", () => {
  const GARDA = "An Garda Siochana: please review your case file here https://garda-files.top";
  const REVENUE = "Revenue: please review your case file here https://garda-files.top";

  it("scores a Garda-branded link exactly as the Revenue one", () => {
    // Probed 2026-12-02 against main: Garda suspicious 40, Revenue likely_scam 55.
    const garda = checkSms(GARDA, undefined, "IE");
    const revenue = checkSms(REVENUE, undefined, "IE");
    expect(noLinkFlag(garda.flags)).toBeTruthy();
    expect(garda.score).toBe(revenue.score);
    expect(garda.verdict).toBe("likely_scam");
  });

  it("names Gardaí in the flag it shows", () => {
    expect(noLinkFlag(checkSms(GARDA, undefined, "IE").flags)).toContain("An Garda Síochána");
  });

  it("matches the accented and plural forms people actually type", () => {
    for (const text of [
      "An Garda Síochána: please review your case file here https://garda-files.top",
      "Gardaí: please review your case file here https://garda-files.top",
    ]) {
      expect(noLinkFlag(checkSms(text, undefined, "IE").flags), text).toBeTruthy();
    }
  });

  it("does not fire on a link to garda.ie, or with no link at all", () => {
    const official = checkSms(
      "Garda crime prevention tips for the Christmas season are at https://www.garda.ie/en/crime-prevention/",
      undefined,
      "IE",
    );
    expect(noLinkFlag(official.flags)).toBeFalsy();
    expect(official.verdict).toBe("safe");

    const noLink = checkSms("Garda notice: a checkpoint will operate on the N7 tonight.", undefined, "IE");
    expect(noLinkFlag(noLink.flags)).toBeFalsy();
  });
});

// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkSms, checkEmail } from "@veriguard/detect/scamDetector";
import { SIGNALS } from "@veriguard/detect/signalRegistry";
import { resolveRegionPack } from "@veriguard/detect/regions";
import { ENDORSEMENT_FLAG } from "@veriguard/detect/signals/endorsement";

// #547: deepfake and fake-news "endorsements" of investment platforms by
// named public figures (ASIC 26-157MR, 26-195MR).
//
// Where the shipped behaviour differs from the filing: it also requires a call
// to action (a link, a group invite or a known fake platform), and bare crypto
// wording counts as the investment half only beside an invite or a known fake
// platform. A shared news story naming one of these people beside a crypto
// company has a name, "crypto" and a link, and is not a pitch.

const row = (flags: string[]) => flags.find((f) => f.startsWith(ENDORSEMENT_FLAG));

describe("#547 endorsement — fires on the pitch", () => {
  it.each([
    "EXCLUSIVE: Gina Rinehart reveals the AI trading platform making everyday Australians $1,500 a day. Watch the interview before it's taken down: https://news-today-au.top/rinehart",
    "Dick Smith: 'I wish I'd known about this sooner.' Join our WhatsApp group for daily returns from his bitcoin strategy.",
    "Alan Kohler recommends this investment platform with guaranteed returns. Join the Telegram channel for stock tips.",
    "Jacqui Lambie's bitcoin secret: join our Telegram channel before the banks shut it down.",
    "As seen on Channel 9 — new AI trading software. Minimum deposit $250. Register now: https://qai-au.com",
  ])("flags %s on sms and email", (text) => {
    // Probed 2026-12-13 against main: no endorsement row exists.
    expect(row(checkSms(text, undefined, "AU").flags), text).toBeTruthy();
    expect(row(checkEmail(text, undefined, "AU").flags), text).toBeTruthy();
  });

  it("lifts a named-figure lure from safe", () => {
    const r = checkSms(
      "Dick Smith: 'I wish I'd known about this sooner.' Join our WhatsApp group for daily returns from his bitcoin strategy.",
      undefined,
      "AU",
    );
    expect(r.verdict).not.toBe("safe");
  });
});

describe("#547 endorsement — stays out of the news", () => {
  it.each([
    "Gina Rinehart backs a crypto startup, the AFR reports. https://www.afr.com/companies/mining/rinehart-crypto",
    "Anthony Albanese will speak at the press club today about housing.",
    "As seen on TV! Our new frying pan is 50% off: https://shop.example.com",
    "Tom Piotrowski from CommSec explains this week's ASX moves. https://www.commsec.com.au/market-news",
    "Pauline Hanson and Angus Taylor clash over crypto regulation in the Senate.",
  ])("does not fire on %s", (text) => {
    expect(row(checkSms(text, undefined, "AU").flags)).toBeUndefined();
    expect(row(checkEmail(text, undefined, "AU").flags)).toBeUndefined();
  });

  it("does not read a name another region has not listed", () => {
    expect(resolveRegionPack("GB").impersonatedPublicFigures).toEqual([]);
    const r = checkSms(
      "Gina Rinehart reveals the AI trading platform paying $1,500 a day: https://news-today.top/x",
      undefined,
      "GB",
    );
    expect(row(r.flags)).toBeUndefined();
  });
});

describe("#547 endorsement — data and declaration", () => {
  it("carries the eleven people ASIC names", () => {
    expect(resolveRegionPack("AU").impersonatedPublicFigures).toHaveLength(11);
  });

  it("declares a bare weight of 30 on sms and email", () => {
    const def = SIGNALS.find((d) => d.id === "endorsement.figure");
    expect(def?.weight).toBe(30);
    expect(def?.channels).toEqual(["sms", "email"]);
    expect(def?.kind).toBe("epistemic");
  });
});

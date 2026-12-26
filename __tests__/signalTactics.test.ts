// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { matchedTactics, TACTIC_IDS , TACTIC_TITLES } from "@/lib/signalTactics";
import enMessages from "@/messages/en.json";
import { checkEmail, checkPhone, checkSms, checkUrl } from "@veriguard/detect/scamDetector";
import { analyseEmailIdentities, type EmailHeaders } from "@veriguard/detect/emailHeaders";
import type { Signal } from "@veriguard/detect/engineTypes";

const sig = (text: string, source: Signal["source"] = "message"): Signal => ({ text, points: 10, source });
const rows = (headers: Partial<EmailHeaders>) => ({ signals: analyseEmailIdentities(headers).flags.map((f) => sig(f, "sender")) });

describe("matchedTactics", () => {
  it("returns nothing for no signals", () => {
    expect(matchedTactics(undefined).size).toBe(0);
    expect(matchedTactics([]).size).toBe(0);
  });

  it("ignores the clamp row", () => {
    // The clamp is arithmetic about our own ceiling, not an observation about
    // the message — matching it would attribute a tactic to the score cap.
    const clamp: Signal = { text: "The points add up to 130 — the score stops at 100", points: -30, source: "score" };
    expect(matchedTactics([clamp]).size).toBe(0);
  });

  it.each([
    ["urgency", 'Uses words that push you to act: "account suspended", "verify now"', 1],
    ["impersonation", `Uses the name "mygov" in a web address that isn't theirs — a classic trick for a fake website`, 2],
    ["reward", 'Talks about a prize or reward: "you have won"', 3],
    ["authority", "Says it's from a government agency — check with the agency yourself, through its official website or app", 4],
    ["payment", "Asks you to pay a small customs fee to release the parcel", 5],
    ["rapport", "Hi Mum, I dropped my phone and this is my new number", 6],
  ])("recognises %s", (_name, text, id) => {
    expect(matchedTactics([sig(text)]).has(id as 1)).toBe(true);
  });

  it("reports several tactics from one set of signals", () => {
    const found = matchedTactics([
      sig('Uses words that push you to act: "within 24 hours"'),
      sig(`Uses the name "auspost" in a web address that isn't theirs — a classic trick for a fake website`),
    ]);
    expect(found.has(1)).toBe(true);
    expect(found.has(2)).toBe(true);
  });

  // Matching is on the engine's wording, so these come from the engine: a
  // finding reworded without its pattern fails here instead of going quiet.
  it.each<[string, () => { signals?: Signal[] }, number]>([
    ["words that push you to act", () => checkSms("Your account will be suspended. Verify now."), 1],
    ["a brand's name in another address", () => checkUrl("https://auspost-redelivery.example/a", undefined, "AU"), 2],
    ["an official name from another address", () => checkEmail("From: HMRC <refunds@hmrc-secure.top>\nSubject: Notice\n\nPlease read.", undefined, "GB"), 2],
    ["replies that go elsewhere", () => rows({ fromAddress: "a@one.example", replyTo: "b@two.example" }), 2],
    ["a name that hides the sender", () => rows({ fromDisplay: "PayPal", fromAddress: "a@one.example" }), 2],
    ["one address shown, another used", () => rows({ fromDisplay: "service@two.example", fromAddress: "a@one.example" }), 2],
    ["a failed sender check", () => rows({ fromAddress: "a@one.example", dmarc: "fail" }), 2],
    ["a prize", () => checkSms("You have won a prize! Claim your prize today."), 3],
    ["a government agency", () => checkSms("Centrelink: your payment is on hold. Update at https://pay.example/x"), 4],
    ["a small fee", () => checkSms("AusPost: your parcel is held pending a $2.15 customs fee. Pay at https://pay.example/x"), 5],
    ["the Hi Mum script", () => checkSms("Hi Mum, I dropped my phone, this is my new number. Can you send me $800 for a bill today?"), 6],
  ])("finds the tactic behind %s", (_name, run, id) => {
    expect([...matchedTactics(run().signals)]).toContain(id);
  });

  it.each([
    // "Trusted" and "won't" used to read as building rapport and as a prize.
    ["a page on free hosting", checkUrl("https://example-page.github.io/a").signals],
    ["advice to ask someone you trust", [sig("Hang up and talk to someone you trust.")]],
    ["the word won't", [sig("A real manager won't mind.")]],
  ])("reads no tactic into %s", (_name, signals) => {
    expect([...matchedTactics(signals)]).toEqual([]);
  });

  it("finds real tactics in a real scam", () => {
    // The end-to-end case: a message a user would actually paste.
    const r = checkSms(
      "AusPost: your parcel is held pending a $2.15 customs fee. Pay within 24 hours or it's returned: http://auspost-r.tk",
    );
    const found = matchedTactics(r.signals);
    expect(found.size).toBeGreaterThanOrEqual(2);
  });

  it("stays quiet on a benign message", () => {
    const r = checkSms("Hey, are we still on for lunch tomorrow?");
    expect(matchedTactics(r.signals).size).toBe(0);
  });

  it.each(["+61 412 345 678", "02 9374 4000", "1300 975 707", "1800 595 160"])(
    "accuses nobody over the kind of number %s is",
    (number) => {
      const r = checkPhone(number);
      expect(r.signals?.length).toBeGreaterThan(0);
      expect(matchedTactics(r.signals).size).toBe(0);
    },
  );

  it("never returns an id outside the six the Learn page defines", () => {
    const r = checkUrl("http://auspost-redelivery.tk/verify");
    for (const id of matchedTactics(r.signals)) {
      expect(TACTIC_IDS).toContain(id);
    }
  });
});

describe("TACTIC_TITLES", () => {
  it("matches the Learn page's own wording", () => {
    // The emailed verdict has no translator and carries these literals, while
    // the web reads learn.tactics.N.title from the bundle. Two copies of the
    // same six names will drift the moment one is reworded, and the continuity
    // the tactics layer exists for is exactly what drift destroys.
    for (const id of TACTIC_IDS) {
      const fromBundle = (enMessages as Record<string, string>)[`learn.tactics.${id}.title`];
      expect(TACTIC_TITLES[id]).toBe(fromBundle);
    }
  });

  it("names every tactic", () => {
    for (const id of TACTIC_IDS) {
      expect(TACTIC_TITLES[id]).toBeTypeOf("string");
      expect(TACTIC_TITLES[id].length).toBeGreaterThan(0);
    }
  });
});

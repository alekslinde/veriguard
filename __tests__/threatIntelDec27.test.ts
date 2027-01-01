// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// The 2026-12-27 sweep: fake charity appeals (#653, #654) and US agencies that
// move you to WhatsApp (#655). "Before" scores were measured on 2026-12-29.

import { describe, expect, it } from "vitest";
import { checkEmail, checkSms } from "@veriguard/detect/scamDetector";
import type { RegionCode } from "@veriguard/detect/regions";
import { DONATION_APPEAL_FLAG } from "../packages/detect/src/signals/donationAppeal";

const email = (text: string, region: RegionCode, from = "Sam <sam@example.invalid>") =>
  checkEmail(`From: ${from}\nSubject: hello\n\n${text}`, undefined, region);
const both = (text: string, region: RegionCode) => [checkSms(text, undefined, region), email(text, region)];
type Result = ReturnType<typeof checkSms>;
const donation = (r: Result) => (r.signals ?? []).filter((s) => s.text.startsWith(DONATION_APPEAL_FLAG));
const handoff = (r: Result) => (r.signals ?? []).filter((s) => s.text.includes("move to WhatsApp"));

const RED_CROSS =
  "Red Cross urgently needs your Christmas donation to help flood victims. Please donate now: https://redcross-giving-au.com";
const NO_BRAND =
  "This Christmas, help flood victims. Donate now before the appeal closes: vinnies-appeal.com/donate";

describe("#653 a donation appeal whose link is no charity's", () => {
  it.each<RegionCode>(["AU", "GB", "US", "ZZ"])("%s: reaches likely scam with a hurry and a link", (region) => {
    // Before: suspicious 25.
    const r = checkSms(RED_CROSS, undefined, region);
    expect(donation(r)).toHaveLength(1);
    expect(r.score).toBeGreaterThanOrEqual(45);
  });

  it.each<RegionCode>(["AU", "GB", "US", "ZZ"])("%s: warns on the appeal alone", (region) => {
    // Before: 0.
    expect(["suspicious", "likely_scam"]).toContain(checkSms(NO_BRAND, undefined, region).verdict);
  });

  it.each([
    "Help Gaza's starving children. Give generously at www.gaza-relief-now.org",
    "The earthquake has left thousands homeless. They have lost everything. Donate today: https://quake-help.example.com",
    "Bushfire relief fund: your $20 donation will feed a family. https://fire-relief.example.com",
    "Beware of scammers. Help flood victims by donating. Please donate $50 at https://flood-help.example.com",
    // One real link doesn't excuse the other
    "Help flood victims. As seen on https://www.redcross.org.uk. Donate now: https://flood-help.example.com",
  ])("scores the same by text and email: %s", (text) => {
    for (const r of both(text, "GB")) {
      expect(donation(r)).toHaveLength(1);
      expect(donation(r)[0].points).toBe(20);
    }
  });

  it.each([
    // The sweep's own two
    "Thank you for your $50 donation to the Red Cross. Your tax receipt has been emailed to you.",
    "Reminder: your workplace giving donation of $20 will be deducted from your pay this cycle, as usual.",
    // Charities' own sites, and friends' fundraising pages
    "DEC: the earthquake has left thousands homeless. Donate now at https://www.dec.org.uk",
    "UNICEF: children in need can't wait. Please donate https://www.unicef.org.uk/donate",
    "Our neighbours lost their home in the floods. Please donate if you can https://www.gofundme.com/f/abc",
    // No link
    "Help flood victims. Donate now at any branch.",
    // Nobody in trouble
    "I'm running the marathon! Please donate here https://my-run.example.com/sam",
    "Enjoyed this newsletter? Donate now: https://news.example.com/support",
    // Not money
    "Blood stocks are low after the floods. Please donate now https://bloodstock.example.org",
    "We are collecting for flood victims, please donate clothes: https://school.example.com",
    // Already given, or a warning
    "Thank you for your donation to the flood appeal. Receipt: https://receipts.example.com/1",
    'Texts saying "Help flood victims, donate now at flood-help.example.com" are fake, says the charity regulator. Beware of scams.',
  ])("leaves alone: %s", (text) => {
    for (const r of both(text, "GB")) expect(donation(r)).toHaveLength(0);
  });
});

describe("#654 AU charity names", () => {
  it.each(["Red Cross", "Australian Red Cross", "Vinnies", "St Vincent de Paul", "The Salvation Army"])(
    "%s beside a stranger's link and a hurry is a likely scam",
    (name) => {
      const text = `${name} urgently needs your help. Click https://giving-au.example.com`;
      expect(checkSms(text, undefined, "AU").verdict).toBe("likely_scam");
    },
  );

  it.each([
    "Australian Red Cross: floods have hit Queensland. Please donate now: https://www.redcross.org.au/floods",
    "Vinnies: your winter appeal donation helps families. Donate now https://www.vinnies.org.au/winter",
    "St Vincent de Paul Society: please give now at https://www.vinnies.org.au/winter",
    "Salvation Army Red Shield Appeal: donate today https://www.salvationarmy.org.au/red-shield",
    "Australian Red Cross Lifeblood: your appointment is tomorrow at 10am. Change it at https://www.lifeblood.com.au/appointments",
    "Red Cross Lifeblood: your blood donation is booked for 10am Tuesday.",
    "Thanks for dropping off your clothes at Vinnies today!",
    "Lunch at Vinnie's Pizza? https://vinniespizza.com",
  ])("stays below suspicious: %s", (text) => {
    expect(checkSms(text, undefined, "AU").score).toBeLessThan(20);
  });

  it.each([
    ["Red Cross <appeals@redcross.org.au>", "Red Cross: floods have hit Queensland. Please donate now: https://www.redcross.org.au/floods"],
    ["Lifeblood <hello@lifeblood.com.au>", "Red Cross Lifeblood: your appointment is tomorrow. Change it at https://www.lifeblood.com.au/appointments"],
    ["Vinnies <hello@vinnies.org.au>", "St Vincent de Paul Society: please give now at https://www.vinnies.org.au/winter"],
  ])("leaves the charity's own email alone: %s", (from, text) => {
    expect(email(text, "AU", from).score).toBeLessThan(20);
  });

  it("does not take the charity's site for anybody else's", () => {
    const r = checkSms("Salvation Army: donate at https://www.lifeblood.com.au", undefined, "AU");
    expect(r.score).toBeGreaterThanOrEqual(20);
  });
});

describe("#655 US agencies that move you to a messaging app", () => {
  it("flags the SSA lure", () => {
    // Before: safe 0.
    const text =
      "This is the Social Security Administration. Your benefits are under review. Continue this conversation on WhatsApp at +1-202-555-0199 to avoid suspension.";
    for (const r of both(text, "US")) {
      expect(handoff(r)).toHaveLength(1);
      expect(r.verdict).toBe("likely_scam");
    }
  });

  it("needs a named agency", () => {
    expect(handoff(checkSms("Hey it's Sam, message me on WhatsApp", undefined, "US"))).toHaveLength(0);
  });
});

describe("BancoPosta (IT)", () => {
  it("flags a fake BancoPosta text", () => {
    // Before: suspicious 35.
    const text = "BancoPosta: il tuo conto e stato sospeso. Verifica qui: https://bancoposta-login-sicuro-verifica.tk";
    for (const r of both(text, "IT")) expect(r.verdict).toBe("likely_scam");
  });

  it.each([
    "BancoPosta: il tuo estratto conto e disponibile su https://bancoposta.poste.it/login",
    "Ti ho mandato i soldi sul conto BancoPosta. Ciao!",
    // Scored 40 before, because poste.it doesn't spell out its owner's name.
    "Poste Italiane: il tuo pacco e in arrivo. Segui su https://www.poste.it/cerca",
  ])("leaves alone: %s", (text) => {
    // Texts only: an email also has a sender to check, and this one is a stranger.
    expect(checkSms(text, undefined, "IT").score).toBeLessThan(20);
  });

  it.each([
    "INPS: accedi su https://www.poste.it/x",
    "Poste Italiane e INPS: accedi su https://www.poste.it/x",
    "Poste Italiane: https://www.poste.it/x oppure https://poste.it.example.com/x",
    "Poste Italiane: accedi su https://www.poste.it/r?url=https://evil.example.com",
    "Poste Italiane: accedi su https://www.vinnies.org.au/x",
  ])("does not excuse: %s", (text) => {
    expect(checkSms(text, undefined, "IT").score).toBeGreaterThanOrEqual(40);
  });
});

describe("an agency saying it never uses messaging apps", () => {
  // The ATO's scored likely scam 55 before.
  it.each<[RegionCode, string]>([
    ["AU", "ATO reminder: we will never contact you on WhatsApp or Telegram."],
    ["US", "SSA: we will never contact you on WhatsApp or by text. Report scams at oig.ssa.gov."],
    ["US", "The IRS doesn't ask you to continue a conversation via Telegram."],
    ["GB", "HMRC will never call, text or message you on WhatsApp. Check gov.uk."],
  ])("%s: %s", (region, text) => {
    for (const r of both(text, region)) {
      expect(handoff(r)).toHaveLength(0);
      expect(r.verdict).toBe("safe");
    }
  });

  it.each([
    "ATO: we will never contact you on WhatsApp. Except today: contact our officer on WhatsApp +61 412 345 678.",
    "ATO: don't hesitate to contact us on WhatsApp about your debt.",
    "ATO: if you do not reply we will message you on WhatsApp.",
    "ATO: do not call, message us on WhatsApp to settle your debt.",
  ])("still flags a request: %s", (text) => {
    for (const r of both(text, "AU")) expect(handoff(r)).toHaveLength(1);
  });
});

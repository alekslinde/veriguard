// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { analyzeContent, checkEmail, checkSms, checkUrl } from "@veriguard/detect/scamDetector";
import { unwrapSecurityLink } from "../packages/detect/src/linkWrappers";
import { resolveRegionPack, supportedRegions } from "@veriguard/detect/regions";
import { SQUAT_SPELLINGS } from "@veriguard/detect/regions/brandOwnSites";
import { ACCOUNT_ALERT_FLAG, PARKING_FINE_FLAG } from "@veriguard/detect/signals/falseAlert";
import { ENROLMENT_HOST_FLAG } from "@veriguard/detect/signals/enrolmentHost";

// Gaps the November and December 2026 sweeps held back until they had been
// tested against genuine messages. Each block pairs the scam with the nearest
// genuine wording.

const has = (r: { flags: string[] }, flag: string) => r.flags.some((f) => f.startsWith(flag));

describe("account alerts with a stranger's link", () => {
  it.each([
    "A new device has been registered on your account. If this was NOT done by you please visit https://secure-device-check.co.uk to cancel this",
    "LLOYDS: You have successfully added a new payee MR J SMITH. If this was not you please cancel at https://payee-cancellation.com",
    "HALIFAX: A new payee has been added. If this was NOT you, visit https://halifax-payee-cancel.com",
    // One genuine link does not vouch for the other.
    "Lloyds: a new payee has been added. If this wasn't you visit https://www.lloydsbank.com or https://payee-stop.com",
  ])("%s", (text) => {
    const r = checkSms(text, undefined, "GB");
    expect(has(r, ACCOUNT_ALERT_FLAG)).toBe(true);
    expect(r.verdict).toBe("likely_scam");
  });

  it.each([
    "Lloyds Bank: A new payee has been added to your account. If this wasn't you, call 0800 917 7017.",
    "Halifax: You've added a new payee, J SMITH. If this wasn't you, please call us on the number on the back of your card.",
    "Starling: new payee added. If this wasn't you, freeze your card: https://www.starlingbank.com/help",
    "Wise: new beneficiary added. If this wasn't you, visit https://wise.com/help",
    "Discord: new device login. If this wasn't you, see https://support.discord-help.example/device",
    // A notice with a link, and no "if this wasn't you".
    "Acme Payroll: a new payee has been added as you asked. Details: https://portal.example-payroll.com",
    "Your Octopus Energy smart meter: a new device has been registered. No action needed.",
  ])("stays quiet: %s", (text) => {
    const r = checkSms(text, undefined, "GB");
    expect(has(r, ACCOUNT_ALERT_FLAG)).toBe(false);
    expect(r.score).toBeLessThan(20);
  });

  it("reads a link written without https", () => {
    const r = checkSms("NatWest: a new payee has been added. If this wasn't you visit natwest-payee.com/stop", undefined, "GB");
    expect(has(r, ACCOUNT_ALERT_FLAG)).toBe(true);
    expect(r.verdict).not.toBe("safe");
  });

  it("keeps its full weight by email", () => {
    const r = checkEmail(
      "From: Alerts <a@b-mail.com>\nSubject: Alert\n\nA new payee has been added. If this was not you, visit https://payee-stop.com",
      undefined,
      "GB",
    );
    expect(r.signals?.find((s) => s.text.startsWith(ACCOUNT_ALERT_FLAG))?.points).toBe(30);
  });
});

describe("parking fines (GB)", () => {
  it.each([
    "You have an outstanding parking fine. Pay now to avoid further charges: https://parking-fine-pay.com",
    "You have a parking fine due. Failure to pay will result in court action https://pcn-councilpay.co.uk",
    "Parking fine notice: your payment was not received, pay https://parkfine.co.uk/pay",
    "DVSA: You have a parking penalty charge due on 30/12. Pay at https://dvsa-pay.info",
  ])("%s", (text) => {
    const r = checkSms(text, undefined, "GB");
    expect(has(r, PARKING_FINE_FLAG)).toBe(true);
    expect(r.verdict).toBe("likely_scam");
  });

  it.each([
    "Bristol City Council: You have an unpaid parking fine. Pay at https://www.bristol.gov.uk/pay-pcn",
    "Leeds City Council: Your outstanding parking fine has been paid. Receipt: https://pay.example-software.co.uk/r/1",
    "RAC: is your parking fine valid? Read our guide https://www.rac.co.uk/parking",
    "I got an outstanding parking fine from work lol can you pay your half",
  ])("stays quiet: %s", (text) => {
    const r = checkSms(text, undefined, "GB");
    expect(has(r, PARKING_FINE_FLAG)).toBe(false);
    expect(r.score).toBeLessThan(20);
  });

  it("does not apply where cities do text a payment link", () => {
    const text = "City of Austin: you have an unpaid parking ticket. Pay at https://austin-citations.example";
    expect(has(checkSms(text, undefined, "US"), PARKING_FINE_FLAG)).toBe(false);
  });
});

describe("job offers with unrealistic pay", () => {
  const JOB = "Offers easy online work";
  it.each([
    "Hi! We are hiring Christmas staff, earn £250 a day, no experience needed. Reply YES to apply",
    "Part time remote work, £150-£400 a day, no experience necessary. Reply 1 if interested",
    "Seasonal work available: £200/day, no experience needed, message me on WhatsApp",
    "Online job paying $500 daily, no skills required. Interested? Reply YES",
    "Remote role, $100 to $300 per day, no experience required, text back INFO",
  ])("%s", (text) => {
    const r = checkSms(text, undefined, "GB");
    expect(has(r, JOB)).toBe(true);
    expect(r.verdict).not.toBe("safe");
  });

  it.each([
    "Reed here. Warehouse shifts in Leeds, £110 a day, no experience needed. Reply YES to be put forward",
    "Election count staff wanted: £180 per day, no experience necessary. Reply YES",
    "Casual labourer wanted in Sydney, $280 a day, no experience needed. Text back if keen",
    "Bricklayer needed, £240 a day, CSCS card required. Reply YES if available",
    "£250 a day, no experience needed. Apply at https://uk.indeed.com/jobs. Reply STOP to opt out",
  ])("stays quiet: %s", (text) => {
    const r = checkSms(text, undefined, "GB");
    expect(has(r, JOB)).toBe(false);
    expect(r.score).toBeLessThan(20);
  });
});

describe("a company name in front of a sign-in setup domain", () => {
  it.each(["acme.onetimesso.com", "shopify.registermymfa.com", "acme.mfa-enroll.com", "acme.setupmypasskey.com"])(
    "%s",
    (host) => {
      const r = checkUrl(`https://${host}/`, undefined, "CA");
      expect(has(r, ENROLMENT_HOST_FLAG)).toBe(true);
      expect(r.verdict).toBe("suspicious");
    },
  );
  it.each([
    "sso.acme.com", "acme.okta.com", "mfasetup.uchicago.edu", "mfa-registration.stanford.edu", "collections.mfa.org",
    "www.mfaboston.org", "picasso.com", "passkeys.dev", "ssoready.com", "www.activatemfa.net", "docs.setuppasskey.com",
    // Setup words with anything else in the name.
    "acme.registerforssoworkshop.com",
    "acme.registermyathlete.com", "acme.samsso.org",
  ])("stays quiet: %s", (host) => {
    expect(has(checkUrl(`https://${host}/`, undefined, "CA"), ENROLMENT_HOST_FLAG)).toBe(false);
  });
});

describe("email security wrappers", () => {
  it.each([
    ["https://urldefense.proofpoint.com/v2/url?u=http-3A__secure-2Dlogin.top_a-5Fb&d=Dw&c=abc", "http://secure-login.top/a_b"],
    ["https://urldefense.com/v3/__https://evil.top/login__;!!abc!def$", "https://evil.top/login"],
    ["https://urldefense.com/v3/__https:/evil.top/login__;!!abc!def$", "https://evil.top/login"],
    ["https://urldefense.proofpoint.com/v1/url?u=http://evil.top/x&k=abc", "http://evil.top/x"],
    ["https://nam02.safelinks.protection.outlook.com/?url=https%3A%2F%2Fevil.top%2Fx&data=05", "https://evil.top/x"],
    [
      "https://nam02.safelinks.protection.outlook.com/?url=https%3A%2F%2Furldefense.com%2Fv3%2F__https%3A%2F%2Fevil.top%2Fx__%3B!!a!b%24&data=05",
      "https://evil.top/x",
    ],
  ])("reads the address inside %s", (link, inner) => {
    expect(unwrapSecurityLink(link)).toBe(inner);
  });

  it.each([
    "https://www.proofpoint.com/us", "https://urldefense.com/", "https://urldefense.com/v3/__https://evil.top",
    "https://urldefense.com.evil.top/v3/__https://www.chase.com__;!!a", "https://safelinks.protection.outlook.com.evil.top/?url=https://www.chase.com",
    "https://urldefense.com/v3/__https://ev*l.top/__;!!a", "https://urldefense.com/v3/__javascript:alert(1)__;!!a",
  ])("leaves %s alone", (link) => {
    expect(unwrapSecurityLink(link)).toBeNull();
  });

  it("scores the real address, whichever way it arrives", async () => {
    const link = "https://urldefense.com/v3/__https://paypal-verify.top/login__;!!abc!def$";
    expect(checkUrl(link, undefined, "US").verdict).toBe("likely_scam");
    expect((await analyzeContent(link, undefined, "US"))[0].result.verdict).toBe("likely_scam");
    const blocklist = { has: (h: string) => h === "bad.example.com" };
    expect(checkUrl("https://urldefense.com/v3/__https://bad.example.com/__;!!a!b$", blocklist, "US").score).toBeGreaterThanOrEqual(70);
  });

  it.each([
    "https://urldefense.com/v3/__https://www.nytimes.com/2026/12/01/story.html__;!!abc!def$",
    "https://nam02.safelinks.protection.outlook.com/?url=https%3A%2F%2Fwww.nytimes.com%2Fstory&data=05",
  ])("adds nothing for the wrapper itself: %s", (link) => {
    expect(checkUrl(link, undefined, "US").score).toBe(0);
  });
});

describe("every link in a message", () => {
  const DODGY = "...and that link looks suspicious too";
  it("is checked, not only the first", () => {
    const r = checkSms("Your parcel is held. Info https://www.bbc.co.uk pay https://royalmail-redelivery.top/x", undefined, "GB");
    expect(has(r, DODGY)).toBe(true);
  });
  it("is checked at the end of a long list", () => {
    const padding = Array.from({ length: 60 }, (_, i) => `https://h${i}.example.com`).join(" ");
    expect(has(checkSms(`${padding} https://royalmail-redelivery.top/x`, undefined, "GB"), DODGY)).toBe(true);
  });
  it("is checked behind a wrapper that repeats", () => {
    const wrap = (u: string) => `https://urldefense.com/v3/__${u}__;!!a!b$`;
    const r = checkSms(`See ${wrap("https://www.bbc.co.uk/")} then ${wrap("https://www.theguardian.com/")} and ${wrap("https://royalmail-redelivery.top/x")}`, undefined, "GB");
    expect(has(r, DODGY)).toBe(true);
  });
  it("does not fault markup around a genuine one", () => {
    const text = 'Read https://www.bbc.co.uk/news and <a href="https://www.theguardian.com/uk">this</a>';
    expect(has(checkSms(text, undefined, "GB"), DODGY)).toBe(false);
  });
});

describe("the number on the back of your card", () => {
  const CALL = "Asks you to call a number";
  it("is safe advice", () => {
    const text = "NatWest: You've registered a new device. If this wasn't you, call us on the number on the back of your debit card.";
    expect(has(checkSms(text, undefined, "GB"), CALL)).toBe(false);
  });
  it.each([
    "Call us on the number on the back of your card or 0330 808 1234",
    "Call us on the number on the back of your card. Or call now for help",
  ])("excuses nothing else: %s", (text) => {
    expect(has(checkSms(text, undefined, "GB"), CALL)).toBe(true);
  });
});

describe("a squat's own spelling in a brand list", () => {
  it.each([
    ["US", "irs-gov.com"], ["US", "usps-tracking.com"], ["US", "medicare-gov.com"], ["GB", "gov-uk.com"], ["IE", "revenue-ie.com"],
    ["US", "usps-redelivery.cc"], ["US", "usps-redelivery.com"],
  ])("%s: %s is not the real site", (region, host) => {
    const r = checkUrl(`https://${host}/`, undefined, region);
    expect(r.verdict).toBe("likely_scam");
    expect(r.flags.filter((f) => f.includes("in a web address that isn't theirs"))).toHaveLength(1);
  });
  it("lists only entries some pack uses", () => {
    const used = new Set(supportedRegions().flatMap((c) => resolveRegionPack(c).typosquatBrands.substring));
    for (const s of SQUAT_SPELLINGS) expect(used.has(s), s).toBe(true);
  });
  it("does not trust mail from one", () => {
    const r = checkEmail("From: USPS <a@usps-tracking.com>\nSubject: Parcel\n\nYour parcel is held.", undefined, "US");
    expect(r.flags.some((f) => f.includes("the address doesn't match"))).toBe(true);
  });
});

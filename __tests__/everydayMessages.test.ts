// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// Ordinary messages that scored as scams, each beside the lure its rule is for, and
// three web addresses that scored as safe. "Before" scores were measured on 2027-01-02.

import { describe, expect, it } from "vitest";
import { checkEmail, checkSms, checkUrl } from "@veriguard/detect/scamDetector";
import type { RegionCode } from "@veriguard/detect/regions";

const email = (text: string, from = "Sam <sam@example.invalid>") =>
  checkEmail(`From: ${from}\nSubject: hello\n\n${text}`, undefined, "AU");
const sms = (text: string) => checkSms(text, undefined, "AU");
const says = (r: ReturnType<typeof checkSms>, words: string) => (r.signals ?? []).some((s) => s.text.includes(words));

describe("everyday wording", () => {
  it.each([
    "To verify your new device, open the app.",
    "The office opens at 9. File your form at the desk.",
    "Your ticket is attached. Scan the QR code at the door.",
    "You have 1 new voicemail. Dial 101 to listen.",
    "Reply YES to proceed with your booking on Friday.",
    "A $2.50 card fee applies if you pay by credit card",
    "Pay the $3 booking fee",
    "No fee is due. Your appointment is at 2.30.",
    "There is no booking fee. Entry is $5 and you can pay at the gate.",
  ])("leaves alone: %s", (text) => {
    // Before: 20 to 35 on one channel or the other.
    expect(sms(text).score).toBeLessThan(20);
    expect(email(text).score).toBeLessThan(20);
  });

  it.each([
    ["Verify your new device: enter the code AB12-CD34", "sign-in code"],
    ["Verify your new device at https://device.example.com", "sign-in code"],
    ["Please open the attached file", "open an attachment"],
    ["Open statement.pdf file now", "open an attachment"],
  ])("still flags by email: %s", (text, finding) => {
    expect(says(email(text), finding)).toBe(true);
  });

  it.each([
    ["Parking fine unpaid. Scan the QR code on the notice to pay", "QR code"],
    ["Scan the QR code at the door https://pay.example.com", "QR code"],
    ["You have 1 new voicemail. Dial 1900 123 456 to listen", "voicemail"],
    ["You have 1 new voicemail. Dial 101 or listen at https://vm.example.com", "voicemail"],
    ["You have 1 new voicemail. Listen now", "voicemail"],
    ["Reply Y to proceed with your delivery", "reply 'Y'"],
    ["Reply Y to proceed with your booking https://b.example.com", "reply 'Y'"],
    ["Your parcel is on hold. Pay the $3 booking fee", "small fee"],
    ["No delivery until the fee of $2.99 is paid", "small fee"],
    ["Pay the $2.99 customs fee", "small fee"],
    ["Your parcel is held. Pay the €2,99 fee", "small fee"],
    ["Pay the 2,99 € customs fee", "small fee"],
  ])("still flags by text: %s", (text, finding) => {
    expect(says(sms(text), finding)).toBe(true);
  });

  it.each(["Your parcel is held. Pay the €1,250 customs fee", "Your parcel is held. Pay the €1,25 0 and €45,99 fee", "Pay the €29,99 customs fee"])(
    "reads the whole amount: %s",
    (text) => {
      if (text.includes("1,25 0")) return expect(says(sms(text), "small fee")).toBe(true);
      expect(says(sms(text), "small fee")).toBe(false);
    },
  );
});

describe("companies' other domains", () => {
  it.each<[string, RegionCode]>([
    ["https://amazonpayments.com", "US"],
    ["https://wellsfargosecurities.com", "US"],
    ["https://wellsfargosecurities.com", "GB"],
  ])("%s in %s is no copy", (link, region) => {
    // Before: likely scam 45.
    expect(checkUrl(link, undefined, region).score).toBeLessThan(20);
  });

  it("takes CommBank's cba.com.au for its own", () => {
    const text = "Hi Sam, your CommBank statement is ready. https://www.commbank.com.au/statements";
    // Before: likely scam 50.
    expect(email(text, "CommBank <noreply@cba.com.au>").score).toBeLessThan(20);
    expect(email(text, "CommBank <noreply@cba-mail.com>").score).toBeGreaterThanOrEqual(45);
  });
});

describe("an ordinary name beside sign-in words", () => {
  it.each<[string, RegionCode]>([
    ["https://apple-id-verify.com", "US"],
    ["https://apple-login.com/x", "GB"],
    ["https://www.irs-refund-verify.com", "US"],
    ["https://ato-refund.com", "AU"],
  ])("%s in %s is a likely scam", (link, region) => {
    // Before: 10 or less, apart from ato-refund.com.
    expect(checkUrl(link, undefined, region).verdict).not.toBe("safe");
    expect(checkUrl(link, undefined, region).score).toBeGreaterThanOrEqual(35);
  });

  it.each([
    "https://apple.com/login",
    "https://apple-pie-recipes.com",
    "https://apple-orchard-login.com",
    "https://apple-support.org",
    "https://my-login.com",
    "https://acme-login.com",
    "https://verify-refund.com",
    "https://ice-login.com",
  ])("leaves alone: %s", (link) => {
    expect(checkUrl(link, undefined, "US").score).toBeLessThan(20);
  });
});

describe("a website name before the @", () => {
  it.each(["https://my.gov.au@evil-new.com", "https://www.paypal.com:443@evil-new.com/x"])("flags %s", (link) => {
    // Before: 0.
    expect(checkUrl(link, undefined, "AU").verdict).toBe("likely_scam");
  });

  it.each([
    "https://sam@example.com",
    "https://sam.smith@example.com",
    "https://sam:pw@example.com",
    "https://sam%40shop.com@example.com",
    "https://www.example.com@example.com/x",
    "https://medium.example/@my.site.com",
  ])("leaves alone: %s", (link) => {
    expect(checkUrl(link, undefined, "AU").score).toBeLessThan(20);
  });
});

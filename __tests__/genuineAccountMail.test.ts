// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// Three kinds of genuine message that scored suspicious, each next to the scams
// closest to it. Every scam score below is the score from before the fix.
// Probed 2026-12-23.

import { describe, expect, it } from "vitest";
import { checkEmail, checkSms } from "@veriguard/detect/scamDetector";

const mail = (from: string, subject: string, body: string) => `From: ${from}\nSubject: ${subject}\n\n${body}`;
const email = (text: string, region = "GB") => checkEmail(text, undefined, region).score;
const sms = (text: string) => checkSms(text, undefined, "GB").score;

describe("a company's own receipts", () => {
  it.each([
    ["GB", "Amazon.co.uk <auto-confirm@amazon.co.uk>", "Thank you for your order. View it: https://www.amazon.co.uk/your-orders/12"],
    ["GB", "Netflix <info@account.netflix.com>", "Here is your receipt. See https://www.netflix.com/account"],
    ["GB", "Royal Mail <no-reply@royalmail.com>", "Your item arrives today. Track it at https://www.royalmail.com/track/12"],
    ["US", "Walmart <help@walmart.com>", "Thanks for your Walmart order. https://www.walmart.com/orders/12"],
    ["US", "Verizon <no-reply@verizonwireless.com>", "Your Verizon bill is ready: https://www.verizon.com/bill"],
    ["AU", "Amazon.com.au <auto-confirm@amazon.com.au>", "Thanks for your Amazon order. https://www.amazon.com.au/orders"],
  ])("%s: %s is safe", (region, from, body) => {
    expect(email(mail(from, "Your order", body), region)).toBeLessThan(20);
  });

  it("does not read the reader's own address as a link", () => {
    const text = "From: Amazon.co.uk <a@amazon.co.uk>\nTo: sam@gmail.com\nSubject: Order\n\nThanks for your order https://www.amazon.co.uk/o";
    expect(email(text)).toBeLessThan(20);
  });

  it.each([
    [60, "a lookalike sender, genuine link", mail("Amazon <orders@amazon-refunds.shop>", "Your Amazon order", "View your order: https://www.amazon.co.uk/orders")],
    [30, "a forged sender, stranger's link", mail("Netflix <info@netflix.com>", "Your receipt", "See your Netflix account https://membership-check.example.com/login")],
    [30, "a second address elsewhere", mail("Amazon <a@amazon.co.uk>", "Order", "Amazon order placed https://www.amazon.co.uk/o then email amazon@refund-desk.example.com")],
    [30, "an open redirect", mail("Amazon <a@amazon.co.uk>", "Order", "Amazon order placed https://www.amazon.co.uk/redirect?url=https://evil.example.net")],
    [30, "a different brand's site", mail("Amazon <a@amazon.co.uk>", "Order", "Netflix order placed https://www.amazon.co.uk/o")],
    [30, "a webmail sender", mail("Orders <x@outlook.com>", "Order", "Your Amazon order https://www.amazon.co.uk/o")],
    [30, "a number to ring", mail("Amazon <a@amazon.co.uk>", "Order", "Amazon order placed. Questions? 0808 123 4567 https://www.amazon.co.uk/o")],
  ])("still %i: %s", (score, _, text) => {
    expect(email(text)).toBe(score);
  });
});

describe("password notices", () => {
  it.each([
    ["GitHub <noreply@github.com>", "We heard that you lost your GitHub password. Reset your password: https://github.com/password_reset/abc"],
    ["Acme <no-reply@acme.co.uk>", "We received a request to reset your password. Click here: https://acme.co.uk/reset-password?t=1"],
    ["Netflix <info@account.netflix.com>", "Hi Sam, let's reset your password. https://www.netflix.com/password?g=1"],
    ["Amazon.co.uk <account-update@amazon.co.uk>", "Your Amazon password was changed. https://www.amazon.co.uk/account"],
    ["Trello <do-not-reply@trello.com>", "Reset your password (https://trello.com/reset)."],
    ["Acme <no-reply@acme.co.uk>", "Forgot your password? https://acme.co.uk/forgot"],
    ["Online Services <no-reply@tax.service.gov.uk>", "Your password was changed. https://www.tax.service.gov.uk/account"],
    ["Verizon <no-reply@verizonwireless.com>", "Your Verizon password was changed. https://www.verizon.com/account"],
  ])("%s is safe", (from, body) => {
    const region = from.startsWith("Verizon") ? "US" : "GB";
    expect(email(mail(from, "Your password", body), region)).toBeLessThan(20);
  });

  const reset = "We received a request to reset your password. ";
  it.each([
    [21, "a stranger's link", mail("Acme <no-reply@acme.co.uk>", "Reset your password", `${reset}https://acme-reset.example.net/a`)],
    [21, "a sender whose name is not its domain", mail("Admin <a@mail-quota.example.com>", "Password", `${reset}https://mail-quota.example.com/login`)],
    [49, "a brand's name in someone else's domain", mail("Netflix <info@netflix-help.net>", "Reset your password", `${reset}https://netflix-help.net/reset`)],
    [21, "a second link elsewhere", mail("GitHub <noreply@github.com>", "Password", `${reset}https://github.com/reset or https://evil.example.net/reset`)],
    [21, "a bare host elsewhere", mail("GitHub <noreply@github.com>", "Password", `${reset}github-login.tk or https://github.com/reset`)],
    [21, "an address elsewhere", mail("GitHub <noreply@github.com>", "Password", `${reset}https://github.com/reset or write to github@help-desk.example.net`)],
    [21, "a number to ring", mail("GitHub <noreply@github.com>", "Password", "Your password was changed. If this wasn't you ring 0808 123 4567. https://github.com/a")],
    [21, "a page on a shared host", mail("GitHub <a@evil.github.io>", "Password", "Reset your password https://evil.github.io/login")],
    [21, "asks for the current password", mail("Acme <a@acme.co.uk>", "Password", "Confirm your current password to reset it: https://acme.co.uk/x")],
    [21, "an expiring password", mail("Acme <a@acme.co.uk>", "Password", "Your password will expire soon. https://acme.co.uk/x")],
  ])("still %i: %s", (score, _, text) => {
    expect(email(text)).toBe(score);
  });

  it("treats a safety tip as a tip only when it offers nowhere to go", () => {
    expect(sms("Never share your PIN or password with anyone. We will never ask for it.")).toBe(0);
    expect(sms("Never share your password with anyone. Log in at https://acct-check.example.net")).toBe(30);
    expect(sms("Never share your password with anyone. Log in at acct-check.tk")).toBeGreaterThanOrEqual(15);
    expect(sms("Never share your password with anyone. Ring 0808 123 4567")).toBe(15);
    expect(sms("Reply with your password. Never share your password with anyone else.")).toBe(15);
    expect(sms("Reset your password: https://acct-check.top/a")).toBe(30);
  });
});

describe("reply YES", () => {
  it.each([
    "Hi Sam, thanks for applying. Reply YES to interview on Tuesday at 10am",
    "Your annual review is on Monday 4 Jan. Reply YES to confirm your review",
    "Reply Y to confirm your viewing of 12 High St at 3pm Saturday",
    "Reply YES to attend. Wheelchair accessible entrance on Mill Lane",
    "Reply YES if you're coming to the LinkedIn networking night",
    "Reply YES to confirm. The engineer will need access to the meter",
  ])("is ordinary: %s", (text) => {
    expect(sms(text)).toBe(0);
  });

  it.each([
    "Reply 'Y' to access your parcel",
    "Reply yes to view your delivery",
    "Reply YES to get the link",
    "Reply Y to view the document",
    "Reply YES. Then open the link",
    "Reply YES to proceed to activation",
    "Please reply Y, then exit the SMS, open the SMS activation link",
  ])("is still the trick: %s", (text) => {
    expect(sms(text)).toBe(25);
  });
});

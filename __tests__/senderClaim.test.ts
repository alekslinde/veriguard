// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkEmail } from "@veriguard/detect/scamDetector";

// The sender-mismatch rule fired on any mention of an official name, in any
// email not from a government domain. Measured 2026-12-23: 21 of 22 ordinary
// emails were called "textbook impersonation", among them every bank's own.

const email = (from: string, subject: string, body: string) => `From: ${from}\nSubject: ${subject}\n\n${body}`;
const mismatch = (r: { flags: string[] }) => r.flags.some((f) => f.includes("the address doesn't match"));

describe("an organisation's own mail is not impersonation", () => {
  it.each([
    ["US", "Chase <no-reply@chase.com>", "Your Chase statement is ready."],
    ["US", "Capital One <capitalone@notification.capitalone.com>", "Capital One: your payment posted."],
    ["US", "Wells Fargo <alerts@notify.wellsfargo.com>", "Wells Fargo: your deposit posted."],
    ["US", "USPS <auto@usps.com>", "Your USPS daily digest is ready."],
    ["GB", "NatWest <news@natwest.com>", "Your NatWest statement is ready."],
    ["GB", "Barclays <info@barclays.co.uk>", "Your Barclays statement is ready."],
    ["GB", "Lloyds Bank <news@lloydsbank.com>", "Your Lloyds statement is ready."],
    ["GB", "Royal Mail <no-reply@royalmail.com>", "Royal Mail: your parcel was delivered."],
    ["AU", "CommBank <info@commbank.com.au>", "Your CommBank statement is ready."],
    ["AU", "NAB <no-reply@nab.com.au>", "Your NAB statement is ready."],
    ["IE", "An Post <info@anpost.com>", "An Post: your parcel was delivered."],
    ["NZ", "ASB <info@asb.co.nz>", "Your ASB statement is ready."],
    ["CA", "RBC <info@rbc.com>", "Your RBC statement is ready."],
    ["CA", "Canada Post <no-reply@canadapost.ca>", "Canada Post: your parcel was delivered."],
  ])("%s: %s", (region, from, body) => {
    const r = checkEmail(email(from, "Update", body), undefined, region);
    expect(mismatch(r)).toBe(false);
    expect(r.score).toBeLessThan(20);
  });
});

describe("mentioning one is not claiming to be it", () => {
  it.each([
    ["GB", "Jo Smith <jo@smithaccounts.co.uk>", "Tax return", "Hi Sam, I've sent your return to HMRC. Your HMRC payment is due in January."],
    ["AU", "Jo Smith <jo@smithaccounts.com.au>", "ATO payment plan", "Hi Sam, I've lodged your BAS with the ATO."],
    ["GB", "MoneySavingExpert <news@moneysavingexpert.com>", "Best accounts", "NatWest pays £200 to switch. Barclays and Lloyds follow."],
    ["US", "Mint <hi@intuit.com>", "Weekly summary", "You spent $40 at a cafe with Capital One."],
    // Names that are ordinary words, places and people.
    ["US", "Sam <sam@gmail.com>", "Lunch", "I discovered a great cafe. Lunch Friday?"],
    ["US", "Airbnb <news@airbnb.com>", "Discover new stays", "Discover new stays near you."],
    ["US", "Chase Miller <chasem@gmail.com>", "Hi", "This is Chase, see you Friday."],
    ["GB", "Shop <hello@smallshop.co.uk>", "News", "We now offer nationwide delivery."],
    ["GB", "Nationwide Removals <a@nationwideremovals.co.uk>", "Quote", "Your quote is ready."],
    ["GB", "Visit Yorkshire <hi@yorkshire.com>", "Trips", "Things to do near Halifax."],
    ["IE", "Growth <hi@growth.ie>", "Growth", "How to increase your revenue in 2027."],
    ["CA", "Grocer <news@grocer.ca>", "Recipes", "Try our tangerine cake."],
  ])("%s: %s — %s", (region, from, subject, body) => {
    const r = checkEmail(email(from, subject, body), undefined, region);
    expect(mismatch(r)).toBe(false);
    expect(r.score).toBeLessThan(20);
  });
});

describe("claiming to be one from another address still scores", () => {
  it.each([
    // In the display name.
    ["US", "Chase <alert@chase-secure-mail.com>", "Alert", "Please respond."],
    ["US", "Chase Online <alert@alerts-svc.com>", "Locked", "Your access is locked."],
    ["US", "Discover Card <card@mailbox-svc.com>", "Notice", "Please respond."],
    ["GB", "Lloyds Bank Plc <x@gmail.com>", "Alert", "Please review recent activity."],
    ["GB", "Nationwide Building Society <x@gmail.com>", "Alert", "Please respond."],
    ["AU", "ANZ <a@anz-secure.com>", "Alert", "Please respond."],
    ["IE", "Revenue <a@refund-ie.com>", "Refund", "You are due a refund."],
    // In the subject.
    ["GB", "Refund Unit <gov@mail-uk.com>", "HMRC refund notification", "You are due £340."],
    ["US", "Tax Dept <a@mail-us.com>", "IRS Notice", "You owe $2,000."],
    ["AU", "Support <a@x-mail.com>", "ATO tax refund", "Claim your refund."],
    // In the body.
    ["GB", "Support <help@acct-mail.com>", "Notice", "This is NatWest. Please respond."],
    ["GB", "Support <help@acct-mail.com>", "Notice", "HMRC: you are due a refund."],
    ["GB", "Support <help@acct-mail.com>", "Notice", "Your NatWest account has been limited."],
    ["GB", "Support <help@acct-mail.com>", "Notice", "Regards,\nBarclays Security Team"],
    ["US", "Service <a@b-mail.com>", "Action needed", "We saw activity on your Chase account."],
    // A domain that only looks like the organisation's.
    ["US", "IRS <a@irs.com>", "Notice", "You owe tax."],
    ["GB", "NatWest <a@natwest.com.evil.top>", "Notice", "Please respond."],
    ["GB", "NatWest <a@natwest.com.my>", "Notice", "Please respond."],
    ["GB", "Lloyds Bank <a@lloydsbank-mail.com>", "Notice", "Please respond."],
  ])("%s: %s — %s — %s", (region, from, subject, body) => {
    const r = checkEmail(email(from, subject, body), undefined, region);
    expect(mismatch(r)).toBe(true);
    expect(r.verdict).not.toBe("safe");
  });
});

describe("a forwarded message", () => {
  const forward = (from: string, body: string) =>
    `From: Sam <sam@gmail.com>\nSubject: Fwd: is this real?\n\n---------- Forwarded message ----------\nFrom: ${from}\nSubject: Update\n\n${body}`;

  it("reads the claim from the inner sender", () => {
    expect(mismatch(checkEmail(forward('"myGov" <noreply@evil.tk>', "Refund pending"), undefined, "AU"))).toBe(true);
  });
  it("does not accuse a genuine inner sender by its name alone", () => {
    expect(mismatch(checkEmail(forward("NatWest <news@natwest.com>", "We have new opening hours."), undefined, "GB"))).toBe(false);
  });
});

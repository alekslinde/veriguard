// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkEmail, checkSms } from "@veriguard/detect/scamDetector";

// How the small-fee and bank-detail rules read ordinary punctuation and words:
// the point in "$2.50", a comma after an amount, a second amount, and "account
// no" at the start of "account no longer".
//
// A small fee is as common in genuine messages as in scams, so each reading that
// finds more scams is tested against the genuine messages it could flag.

const asEmail = (body: string) => `From: Office <office@harbour-services.com.au>\nSubject: Hello\n\n${body}`;

const has = (start: string) => (text: string, region = "AU") => {
  const found = [checkSms(text, undefined, region), checkEmail(asEmail(text), undefined, region)].map((r) =>
    r.flags.some((f) => f.startsWith(start)),
  );
  expect(found[1], `email differs from SMS: ${text}`).toBe(found[0]);
  return found[0];
};
const feeRow = has("Asks you to pay a small fee");
const bondRow = has("Asks about bank details for a rental bond");
const settlementRow = has("Says the bank details for a property settlement have changed");

describe("a fee with cents in it", () => {
  it.each([
    "AusPost: your parcel is on hold. Please pay the $2.99 fee to have it delivered.",
    "Your delivery failed. Pay the $1.80 fee to schedule a new attempt.",
    "Your account is locked. The fee, now $5.50 only, is easy to pay online.",
    "Unpaid toll: pay $4.15 now and avoid a late fee.",
  ])("is a demand when something waits on it: %s", (text) => {
    expect(feeRow(text)).toBe(true);
  });

  it.each([
    "Please pay the $2.50 booking fee online.",
    "You can pay the $5.50 parking fee in the app or at the machine.",
    "Hi parents, please pay the $12.50 excursion fee through the school app by Friday.",
    "Your prescription item is ready. You pay a $7.70 fee at the counter.",
  ])("is an ordinary fee when nothing does: %s", (text) => {
    expect(feeRow(text)).toBe(false);
  });

  it("still ends at the end of a sentence", () => {
    expect(feeRow("Pay when your parcel comes. The booking fee was $2.50 last year.")).toBe(false);
  });
});

describe("a comma after the amount", () => {
  it.each([
    ["Customs has your parcel. A charge of $3.20, as a clearance fee, is outstanding.", "AU"],
    ["Royal Mail: your item has a £2.99, unpaid shipping fee. Settle it to get delivery.", "GB"],
    ["USPS: your package needs a redelivery fee, $0.30, before it can go out.", "US"],
  ])("does not hide a demand: %s", (text, region) => {
    expect(feeRow(text, region)).toBe(true);
  });

  it.each([
    "The court hire is $15.00, and there is no booking fee if you pay in cash.",
    "Delivery fee $3.99, arriving at noon. Confirm your address in the app.",
    "The processing fee is $1,250.00, payable to customs.",
  ])("does not make a demand: %s", (text) => {
    expect(feeRow(text)).toBe(false);
  });
});

describe("a small fee beside a larger amount", () => {
  it.each([
    "Your $45 order has a $2.15 customs fee.",
    "Your parcel is worth $85.00. Pay the $2.99 import fee to have it released.",
    "Your compensation of $45.00 is approved. Pay the fee of $12.50 to get it.",
    "DHL: shipment on hold. Total value $89.00, import fee: $3.50. Pay now.",
  ])("counts when the fee is the small amount and something waits: %s", (text) => {
    expect(feeRow(text)).toBe(true);
  });

  it.each([
    "Total $85.00, including a $4.95 processing fee. Enjoy the show!",
    "Your order of $45.00 includes a $3.50 processing fee. Thanks for shopping with us.",
    "Thanks for your order! Items $64.00, shipping fee $9.95. Payment received. Your parcel is on its way.",
    "Marketplace: buyer will pay $35.00 plus the $8.50 delivery fee when they collect.",
    "Tickets are $35.00 each plus a $3.95 booking fee. Pay online or at the door.",
    "School photos: packages from $30.00. Pay by Friday to avoid the $10.00 late fee.",
    "Your parcel is worth $45.00. Pay the $30 customs duty, there is a $25 import fee too. Tea is $3.",
  ])("is a line on a bill otherwise: %s", (text) => {
    expect(feeRow(text)).toBe(false);
  });
});

describe("\"account no\" is a number, not the start of a sentence", () => {
  it.each([
    "Send the rental bond today to account no 12345678 and I will hold the place for you.",
    "The holding deposit goes to account no. 4455667, name J Smith.",
    "Kindly send the holding deposit, Account No: 99887766.",
  ])("reads the abbreviation: %s", (text) => {
    expect(bondRow(text)).toBe(true);
  });

  it.each([
    "Under your lease agreement the old account no longer accepts rent.",
    "There is an account no one uses in the property manager portal, can we close it?",
    "The account, no matter how old, and the account no matter how new, stays with your property manager.",
  ])("does not read the words after it as one: %s", (text) => {
    expect(bondRow(text)).toBe(false);
    expect(checkSms(text, undefined, "AU").verdict).toBe("safe");
  });

  it("holds for a property settlement too", () => {
    expect(settlementRow("Before settlement, note that we have moved banks. The account no is below.")).toBe(true);
    expect(
      settlementRow("Before settlement, note the old trust account no longer exists as we changed banks last year."),
    ).toBe(false);
  });
});

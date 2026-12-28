// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// The fake bill that wants a phone call needs a large amount. How the amount is
// written is up to the sender, and to where the reader lives.

import { describe, expect, it } from "vitest";
import { checkEmail } from "@veriguard/detect/scamDetector";

const BILL = "Looks like a fake bill that wants you to call";

const check = (body: string, region = "AU") =>
  checkEmail(`From: Sam <sam@example.org>\nSubject: hi\n\n${body}`, undefined, region);
const isBill = (body: string, region?: string) =>
  (check(body, region).signals ?? []).some((s) => s.text.startsWith(BILL));
const renewed = (amount: string) =>
  `Your Norton subscription was renewed for ${amount}. To cancel this order, call 1800 123 456.`;

describe("a fake bill's amount", () => {
  it.each([
    ["$1,299.99", "AU"],
    ["$1,299", "US"],
    ["$12,999.00", "US"],
    ["$1299.99", "US"],
    ["US$399.99", "US"],
    ["AUD 399.99", "AU"],
    ["AUD399.99", "AU"],
    ["AUD: 399.99", "AU"],
    ["AUD $1,299.99", "AU"],
    ["aud 1,299", "AU"],
    ["NZD 399.99", "NZ"],
    ["CAD 399.99", "CA"],
    ["USD 399.99", "ZZ"],
    ["GBP 399.99", "GB"],
    ["EUR 399.99", "IE"],
    ["£399.99", "GB"],
    ["£1,299.99", "GB"],
    ["£200", "GB"],
    ["€399.99", "IE"],
    ["€1.299,99", "IE"],
    ["€1 299,99", "IE"],
    ["€1\u00a0299,99", "IE"],
    ["€1\u202f299,99", "IE"],
    ["399.99 USD", "US"],
    ["1,299.99 AUD", "AU"],
    ["1299.99 AUD", "AU"],
    ["399,99 €", "IE"],
    ["399,99€", "IE"],
    ["1.299,99 €", "IE"],
    ["1\u00a0299,99\u00a0$", "CA"],
    ["400 dollars", "AU"],
    ["400 US dollars", "US"],
    ["400 New Zealand dollars", "NZ"],
    ["400 euro", "IE"],
    ["400 pounds", "GB"],
  ])("counts as large: %s (%s)", (amount, region) => {
    expect(isBill(renewed(amount), region)).toBe(true);
    expect(check(renewed(amount), region).verdict).toBe("likely_scam");
  });

  it.each([
    "$39.99",
    "$199.99",
    "$1,29",
    "$1,2999",
    "£199.99",
    "€39,99",
    "€1.299",
    "AUD 39.99",
    "AUD 199",
    "39.99 AUD",
    "199.99 AUD",
    "19,399 cents",
    "1.399 AUD",
    "0,399 AUD",
    "0399 AUD",
    "199 dollars",
    "399 points",
    "399 eurozone",
    "399",
  ])("doesn't count as large: %s", (amount) => {
    expect(isBill(renewed(amount))).toBe(false);
  });

  it.each([
    "Norton renewal, invoice 4471 AUD 39.99. To cancel this order, call us.",
    "Norton renewal, invoice 4471 AUD $39.99. To cancel this order, call us.",
    "Norton renewal, invoice 4471 $39.99. To cancel this order, call us.",
    "To cancel this order, call 1800 123 456 €39.99 Norton renewal.",
    "Norton renewal, 39.99 for order FRAUD 4471. To cancel this order, call us.",
  ])("isn't another number beside a small one: %s", (body) => {
    expect(isBill(body)).toBe(false);
  });

  it.each([
    ["it links to the seller", `${renewed("£399.99")} https://example.org/account`],
    ["nothing is disputed", "Your Norton subscription was renewed for £399.99."],
    ["no company is named", "Your plan was renewed for £399.99. To cancel this order, call 1800 123 456."],
    ["it was only paid with PayPal", "Paid with PayPal: £399.99. To cancel this order, call 1800 123 456."],
  ])("still isn't enough alone: %s", (_why, body) => {
    expect(isBill(body, "GB")).toBe(false);
  });
});

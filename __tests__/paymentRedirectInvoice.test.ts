// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkSms, checkEmail } from "@veriguard/detect/scamDetector";

// #566: invoice and payroll redirection without a national bank identifier.
// The changed-payment-details row needed a bank-detail ask, which outside AU
// usually meant a sort code or routing number in the text. A supplier or
// payroll redirect often carries none, so these scored safe in GB.
//
// Where the shipped behaviour differs from the filing: the filed example ("our
// bank account details have changed, pay future invoices to…") has no
// deadline, and the filing asks for a time-pressure qualifier. It still scores
// where it names an identifier (AU, by its BSB), and not otherwise.

const redirectFlag = (flags: string[]) =>
  flags.find((f) => f.startsWith("Payment details presented as recently changed"));

describe("#566 — changed account, business payment, time pressure", () => {
  it.each([
    "Our banking details have changed. Kindly update your records and remit all outstanding invoices to the new account below before Friday to avoid late fees.",
    "Payroll update: I have changed banks. Please update my direct deposit to the new account before this pay run. Thanks",
    "Due to an audit our remittance details have been updated. Please process invoice INV-2231 to the new account urgently today.",
  ])("flags %s", (text) => {
    // Probed 2026-12-13 against main in GB: safe, 0 to 10.
    for (const r of [checkSms(text, undefined, "GB"), checkEmail(text, undefined, "GB")]) {
      expect(redirectFlag(r.flags), text).toBeTruthy();
      expect(r.verdict, text).toBe("suspicious");
    }
  });

  it("weights the invoice-under-pressure form above the bare changed-details form", () => {
    const pressured = checkSms(
      "Hi, our bank account details have changed. Please pay the attached invoice to our new account today, account number 12345678.",
      undefined,
      "GB",
    );
    const calm = checkSms(
      "Hi, our bank account details have changed. Our new account number is 12345678.",
      undefined,
      "GB",
    );
    expect(redirectFlag(pressured.flags)).toBeTruthy();
    expect(redirectFlag(calm.flags)).toBeTruthy();
    expect(pressured.score).toBeGreaterThan(calm.score);
  });
});

describe("#566 — ordinary business mail stays clean", () => {
  it.each([
    "Hi team, the invoice for November is attached. Please pay by Friday as usual. Thanks!",
    "Payroll reminder: timesheets are due today before the pay run closes.",
    "We've changed banks at home so I need to update my direct deposit — can HR send me the form when you get a chance?",
    "Your invoice #4411 is overdue. Please pay via the portal today.",
    "Welcome! Your new account is ready. Your first invoice is due today.",
    "Your new account manager is Sam. Please send the signed invoice today.",
  ])("leaves %s without the redirect flag", (text) => {
    for (const region of ["AU", "GB"]) {
      const r = checkEmail(text, undefined, region);
      expect(redirectFlag(r.flags), `${region}: ${text}`).toBeUndefined();
    }
  });
});

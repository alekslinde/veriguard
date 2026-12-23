// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkEmail, checkSms } from "@veriguard/detect/scamDetector";

// "Any questions? Call us on …" on a routine notice.
//
// The generic "asks you to call a number" row scored it 20, and that row then
// settled the sender's own name, so genuine notices read as scams: 40 for an
// energy supplier, 45 for Medicare, 65 for a postal operator, whose name sits
// in both the brand and the agency list. The row now waits for something else
// to score, and only where the message is recognisably routine.

const sms = (text: string, region: string) => checkSms(text, undefined, region);
const email = (text: string, region: string, domain: string) =>
  checkEmail(`From: Billing <billing@${domain}>\nSubject: Your account\n\n${text}`, undefined, region);

const CALL_ROW = /^Asks you to call a number/;
const OFFER_ROW = /^Gives a number to call if you have questions/;

describe("a number offered for questions on a routine notice", () => {
  it.each([
    ["GB", "Your direct debit has been set up with Octopus Energy for £64.00 a month. Any questions call us on 0808 164 1088."],
    ["GB", "Octopus Energy: your new tariff starts on 1 January. If you have any questions, please call us on 0808 164 1088."],
    ["GB", "British Gas: your engineer is booked for Tuesday. Questions? Call us on 0333 202 9802, 8am to 6pm Mon to Fri."],
    ["GB", "Royal Mail: your redelivery is booked for Friday. For any queries call us on 03457 740 740."],
    ["AU", "Medibank: your new membership card is in the mail. Any questions about your cover? Call us on 13 23 31."],
    ["AU", "Medicare: your new card has been posted. If you have any questions, call us on 132 011."],
    ["IE", "An Post: your mail redirection starts Monday. Any queries, call us on 01 705 7600."],
    ["US", "USPS: your mail hold starts Monday. Any questions, call us at 1-800-275-8777."],
  ])("scores nothing, and still says what to do: %s %s", (region, text) => {
    const r = sms(text, region);
    expect(r.score).toBe(0);
    expect(r.verdict).toBe("safe");
    expect(r.flags.some((f) => OFFER_ROW.test(f))).toBe(true);
  });

  it("scores nothing by email from the company's own domain", () => {
    const r = email("Your direct debit has been set up with Octopus Energy for £64.00 a month. Any questions call us on 0808 164 1088.", "GB", "octopus.energy");
    expect(r.score).toBe(0);
  });
});

describe("the same courtesy does not disarm a lure", () => {
  const offer = " Any questions call us on 0808 164 1088.";

  it.each([
    // The claim is not routine.
    ["HMRC: there is a warrant in your name.", 45],
    ["HMRC: a case has been opened in your name.", 45],
    ["Octopus Energy: a new device was added to your account.", 40],
    ["Octopus Energy: disconnection is scheduled for Friday.", 40],
    ["HMRC: your home visit by bailiffs is booked.", 45],
    ["Amazon: a login from Leeds is confirmed.", 40],
    // Routine in form, with a reason to ring at once.
    ["Octopus Energy: your direct debit is set up and your compensation is ready.", 40],
    ["Octopus Energy: your direct debit is set up. A new payee was added.", 40],
    ["Amazon: your delivery is booked for your £499 iPhone.", 40],
    ["Amazon: your order delivery is booked.", 40],
  ])("keeps the score of: %s", (claim, score) => {
    const r = sms(claim + offer, "GB");
    expect(r.score).toBe(score);
    expect(r.flags.some((f) => CALL_ROW.test(f))).toBe(true);
  });

  it.each([
    ["a hurry", "Any questions call us now on 0808 164 1088."],
    ["a purpose", "Any questions call us on 0808 164 1088 to verify your details."],
    ["a second, plain prompt", "Any questions call us on 0808 164 1088. Call back on 0808 164 1088."],
    ["no question at all", "Please call us on 0808 164 1088."],
  ])("treats %s as a demand", (_, prompt) => {
    expect(sms(`Octopus Energy: your direct debit is set up. ${prompt}`, "GB").score).toBe(40);
  });

  it("scores the number once anything else does", () => {
    const r = sms("Octopus Energy: your direct debit is set up. Manage it at https://octopus-energy-billing.top/x. Any questions call us on 0808 164 1088.", "GB");
    expect(r.verdict).toBe("likely_scam");
    expect(r.signals?.find((s) => CALL_ROW.test(s.text))?.points).toBe(20);
  });
});

describe("the email discount still applies to the settled row", () => {
  // 20 on SMS, 14 by email. The exemption other settled rows get is for rows
  // that restate the rest of the evidence, and this one is a keyword.
  it("when the sender settles it, after the body pass", () => {
    const r = email("Your direct debit has been set up with Octopus Energy for £64.00 a month. Any questions call us on 0808 164 1088.", "GB", "billing-dept.top");
    expect(r.signals?.find((s) => CALL_ROW.test(s.text))?.points).toBe(14);
    expect(r.score).toBe(64);
  });

  it("when the body settles it", () => {
    const r = email("Octopus Energy: your direct debit is set up. Manage it at https://octopus-energy-billing.top/x. Any questions call us on 0808 164 1088.", "GB", "octopus.energy");
    expect(r.signals?.find((s) => CALL_ROW.test(s.text))?.points).toBe(14);
  });
});

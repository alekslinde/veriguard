// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkSms, checkEmail, checkCustom } from "@veriguard/detect/scamDetector";

// Every score the messaging-hijack gate and the callback-SMS composite produce,
// read off the running engine before their scoring moved into the registry.
//
// What it holds:
//
//   · Each row is worth exactly 30, on email as well as SMS. The email body pass
//     discounts by 0.7, which would make 30 into 21.
//   · The rest of the body is still discounted, so several email totals sit
//     below their SMS totals while the row does not.
//   · One row per gate, even when two of its patterns match.
//   · Neither gate runs on free text. Widening that is a detection change.
//   · Two other rules stand down when the callback composite fires. They do so on
//     email too, where the composite is scored outside the body pass.

const HIJACK = "Says there is a problem with your messaging account";
const CALLBACK = "Says you paid for something, and gives a number to call";

const asEmail = (body: string) =>
  `From: Someone <someone@example.invalid>\nSubject: hi\n\n${body}`;

const cases: Array<{
  label: string;
  region: string;
  fires: "hijack" | "callback" | "both" | null;
  text: string;
  sms: number;
  email: number;
  custom: number;
}> = [
  {
    label: "WhatsApp flagged, with a deadline",
    region: "AU",
    fires: "hijack",
    text: "WhatsApp: your account has been flagged for unusual activity and will be restricted within 24 hours.",
    sms: 60,
    email: 51,
    custom: 24,
  },
  {
    label: "WhatsApp suspended, lower case",
    region: "AU",
    fires: "hijack",
    text: "Your whatsapp account has been suspended.",
    sms: 40,
    email: 37,
    custom: 8,
  },
  {
    label: "Telegram under review",
    region: "AU",
    fires: "hijack",
    text: "Telegram: your account is under review.",
    sms: 30,
    email: 30,
    custom: 10,
  },
  {
    label: "Signal account, qualified by a noun",
    region: "AU",
    fires: "hijack",
    text: "Your Signal account has been flagged for unusual activity.",
    sms: 40,
    email: 37,
    custom: 8,
  },
  {
    label: "signal account, lower case",
    region: "AU",
    fires: "hijack",
    text: "Your signal account has been limited.",
    sms: 30,
    email: 30,
    custom: 10,
  },
  {
    label: "Signal as a proper noun before a verb",
    region: "AU",
    fires: "hijack",
    text: "Signal has restricted your profile.",
    sms: 30,
    email: 30,
    custom: 10,
  },
  {
    label: "status before the app name",
    region: "AU",
    fires: "hijack",
    text: "We have deactivated your WhatsApp account.",
    sms: 30,
    email: 30,
    custom: 10,
  },
  {
    label: "status before the app, signal in capitals",
    region: "AU",
    fires: "hijack",
    text: "We have locked your SIGNAL account.",
    sms: 30,
    email: 30,
    custom: 10,
  },
  {
    label: "SIGNAL in capitals before the status",
    region: "AU",
    fires: null,
    text: "SIGNAL has been flagged.",
    sms: 0,
    email: 0,
    custom: 10,
  },
  {
    label: "two status claims in one message",
    region: "AU",
    fires: "hijack",
    text: "Your WhatsApp account has been suspended. We have locked your Telegram account.",
    sms: 40,
    email: 37,
    custom: 8,
  },
  {
    label: "halves split across sentences",
    region: "AU",
    fires: null,
    text: "This is about WhatsApp. Something has been flagged.",
    sms: 0,
    email: 0,
    custom: 10,
  },
  {
    label: "with a verification-code ask",
    region: "AU",
    fires: "hijack",
    text: "Your WhatsApp has been temporarily restricted. Forward the verification code to restore access.",
    sms: 75,
    email: 61,
    custom: 10,
  },
  {
    label: "with a QR prompt",
    region: "AU",
    fires: "hijack",
    text: "Your Signal account has been flagged. Scan this QR code to link your device.",
    sms: 50,
    email: 44,
    custom: 10,
  },
  {
    label: "with a link",
    region: "GB",
    fires: "hijack",
    text: "Your WhatsApp account has been suspended. Restore it at https://wa-restore.top/login",
    sms: 55,
    email: 47,
    custom: 28,
  },
  {
    label: "phone signal, not the app",
    region: "AU",
    fires: null,
    text: "Poor signal in the tunnel so my phone data was restricted",
    sms: 0,
    email: 0,
    custom: 10,
  },
  {
    label: "traffic signal, not the app",
    region: "AU",
    fires: null,
    text: "The traffic signal at the intersection is under review by council",
    sms: 0,
    email: 0,
    custom: 10,
  },
  {
    label: "ordinary talk about the app",
    region: "AU",
    fires: null,
    text: "Message me on WhatsApp when you land.",
    sms: 0,
    email: 0,
    custom: 10,
  },
  {
    label: "PayPal purchase",
    region: "AU",
    fires: "callback",
    text: "PayPal: You have been charged $1,249.00 for an Apple iPhone 17 order. If you did not make this purchase call 1800 954 112 to cancel.",
    sms: 30,
    email: 30,
    custom: 10,
  },
  {
    label: "Barclays direct debit",
    region: "GB",
    fires: "callback",
    text: "Barclays: A new direct debit has been set up on your account to ABC Payments Ltd for £89.99. If you do not recognise this, call 0800 012 3456 to cancel this payment.",
    sms: 30,
    email: 70,
    custom: 10,
  },
  {
    label: "AIB, a listed brand it corroborates",
    region: "IE",
    fires: "callback",
    text: "AIB: A new direct debit has been set up on your account. If you did not authorise this please call 01 555 0199.",
    sms: 50,
    email: 90,
    custom: 10,
  },
  {
    label: "Currys, a listed brand it corroborates",
    region: "GB",
    fires: "callback",
    text: "A payment of £349.00 to Currys has been authorised on your account. If you don't recognise this payment, call 0161 496 0011.",
    sms: 50,
    email: 50,
    custom: 10,
  },
  {
    label: "with urgency vocabulary",
    region: "AU",
    fires: "callback",
    text: "Your $1,249.00 purchase has been approved. If this was not you, call us on 1800 954 112 immediately.",
    sms: 40,
    email: 37,
    custom: 8,
  },
  {
    label: "bare participle",
    region: "AU",
    fires: "callback",
    text: "Riverside Plumbing: Payment of $220.00 processed for invoice #4471. If this wasn't you call us on 03 9555 0123.",
    sms: 30,
    email: 30,
    custom: 10,
  },
  {
    label: "will be debited today",
    region: "AU",
    fires: "callback",
    text: "$499.99 will be debited from your account today. If you did not authorise this, call 1800 555 000.",
    sms: 30,
    email: 30,
    custom: 10,
  },
  {
    label: "a crypto exchange, whose own row stands down",
    region: "AU",
    fires: "callback",
    text: "CoinSpot: Your withdrawal of $1,249.00 was processed. If you did not authorise this, call 1800 035 544 to cancel.",
    sms: 50,
    // By email it is a fake bill as well.
    email: 95,
    custom: 10,
  },
  {
    label: "no disown clause",
    region: "AU",
    fires: null,
    text: "Your Audible membership renewal of $16.45 has been charged. Call 1800 555 000 to cancel.",
    sms: 0,
    email: 0,
    custom: 10,
  },
  {
    label: "no transaction, so the generic call row scores",
    region: "AU",
    fires: null,
    text: "If you did not authorise this, call us on 1800 555 000.",
    sms: 20,
    email: 14,
    custom: 10,
  },
  {
    label: "a link instead",
    region: "AU",
    fires: null,
    text: "You have been charged $1,249.00. If you did not authorise this, call 1800 954 112 or visit https://refund-desk.top/a",
    sms: 15,
    email: 10,
    custom: 15,
  },
  {
    label: "bank login named as the place to check",
    region: "AU",
    fires: null,
    text: "Westpac: A payment of $90.00 was processed. If you did not authorise this, log into internet banking to check, or call 1300 655 505 to cancel.",
    sms: 0,
    email: 40,
    custom: 10,
  },
  {
    label: "number on the back of the card",
    region: "AU",
    fires: null,
    text: "A payment of $90.00 was processed. If you did not authorise this, call the number on the back of your card.",
    sms: 0,
    email: 0,
    custom: 10,
  },
  {
    label: "both composites in one message",
    region: "AU",
    fires: "both",
    text: "Your WhatsApp account has been suspended. You have been charged $89.00. If you did not authorise this, call 1800 954 112 to cancel.",
    sms: 70,
    email: 67,
    custom: 8,
  },
];

type Result = { signals?: Array<{ text: string; points: number }> };

const points = (r: Result, flag: string) =>
  (r.signals ?? []).filter((s) => s.text.startsWith(flag)).map((s) => s.points);

/** Exactly one row at 30 for each gate that fires, and none for the others. */
function expectRows(r: Result, fires: (typeof cases)[number]["fires"]): void {
  expect(points(r, HIJACK)).toEqual(fires === "hijack" || fires === "both" ? [30] : []);
  expect(points(r, CALLBACK)).toEqual(fires === "callback" || fires === "both" ? [30] : []);
}

describe("messaging-hijack and callback-SMS scoring", () => {
  it.each(cases)("$label — SMS", ({ text, region, fires, sms }) => {
    const r = checkSms(text, undefined, region);
    expect(r.score).toBe(sms);
    expectRows(r, fires);
  });

  it.each(cases)("$label — email", ({ text, region, fires, email }) => {
    const r = checkEmail(asEmail(text), undefined, region);
    expect(r.score).toBe(email);
    expectRows(r, fires);
    // The evidence list still adds up to the score the reader is shown.
    expect((r.signals ?? []).reduce((n, s) => n + s.points, 0)).toBe(r.score);
  });

  it.each(cases)("$label — free text", ({ text, region, custom }) => {
    const r = checkCustom(text, undefined, region);
    expect(r.score).toBe(custom);
    expectRows(r, null);
  });

  it.each(cases.filter((c) => c.fires === "callback" || c.fires === "both"))(
    "$label — the overlapping call rows stand down on both channels",
    ({ text, region }) => {
      for (const r of [
        checkSms(text, undefined, region),
        checkEmail(asEmail(text), undefined, region),
      ]) {
        expect(points(r, "Asks you to call a number")).toEqual([]);
        expect(points(r, "Wants you to phone a crypto company")).toEqual([]);
      }
    },
  );
});

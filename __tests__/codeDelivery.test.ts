// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// "We will send you a verification code" has the verb and the code of an ask for one,
// and it scored 45 until 2026-12-27. Who sends it, and where to, tells them apart.

import { describe, expect, it } from "vitest";
import { checkEmail, checkSms } from "@veriguard/detect/scamDetector";
import type { Context } from "../packages/detect/src/signalRegistry";
import { CODE_HANDOVER_SIGNALS } from "../packages/detect/src/signals/codeHandover";

const CODE = "Asks you to pass on a code that was sent to you";
const rows = (text: string) =>
  [checkSms(text, undefined, "AU"), checkEmail(`From: Sam <sam@example.invalid>\nSubject: hello\n\n${text}`, undefined, "AU")].map(
    (r) => (r.signals ?? []).filter((s) => s.text.startsWith(CODE)).length,
  );

describe("a code on its way to the reader is not an ask for it", () => {
  it.each([
    "We will send you a verification code.",
    "We'll send a verification code by text.",
    "We’ll send the 6-digit code shortly.",
    "To sign in, we send a one-time code by email.",
    "I will send you the login code tomorrow.",
    "I can send the activation code again.",
    "We are about to send a verification code.",
    "We're going to send a verification code.",
    "We may also need to send a login code.",
    "You asked us to send a verification code.",
    "Would you like us to send a verification code?",
    "The app will send you a verification code.",
    "Your bank will send you your one-time code to confirm the payment.",
    "The app sends a code. It can send you another verification code.",
    "Tap the button to send the verification code to your phone.",
    "A request was made to send a login code to your mobile number.",
    "Press resend to send another verification code.",
    "Share your number and we will send a verification code.",
    "Forward this to a friend and we'll send them a login code.",
  ])("%s", (text) => {
    expect(rows(text)).toEqual([0, 0]);
  });

  it.each([
    "Enter it to sign in.",
    "Do not share it.",
    "Don’t tell it to us or anyone else.",
    "Never read it out to anyone.",
    "Nobody from our team will tell you to read it back.",
    "If someone asks you to read it out, hang up.",
    "Scammers may tell you to send it to them.",
    "Didn't get it? Tap here and we will send it again.",
    "Not there yet? Send it again.",
    "Give it a minute.",
    "Give it to the driver when your parcel arrives.",
    "Share it with the driver when your parcel arrives.",
    "Read the code and type it in.",
    "Tell us if it does not arrive.",
  ])("We will send you a one-time code. %s", (next) => {
    expect(rows(`We will send you a one-time code. ${next}`)).toEqual([0, 0]);
  });
});

it("takes time in step with the length of the message", () => {
  const signal = CODE_HANDOVER_SIGNALS[0];
  const time = (n: number, unit: string) => {
    const original = `We will send you a verification code. ${unit.repeat(n)}`;
    const ctx = { original, body: original.toLowerCase(), channel: "sms" } as Context;
    let best = Infinity;
    for (let i = 0; i < 6; i++) {
      const start = performance.now();
      signal.evaluate(ctx);
      best = Math.min(best, performance.now() - start);
    }
    return best;
  };
  for (const unit of ["we will ", "we ", " ", "send ", "send you ", "us to ", "click to ", "code to your ", "tell me ", "if you did not request "]) {
    // Eight times the length: about 8 if it grows with the length, and 64 if quadratic.
    expect(time(40_000, unit) / Math.max(time(5_000, unit), 0.3), JSON.stringify(unit)).toBeLessThan(30);
  }
});

describe("an ask for the code still counts", () => {
  it.each([
    "Please send the verification code.",
    "Can you send me the login code?",
    "Will you send me the login code?",
    "You will send me the verification code.",
    "We need you to send the verification code.",
    "I'm locked out so I need you to send the login code.",
    "We ask you to send the verification code to restore your account.",
    "Contact us to send the verification code.",
    "Send you verification code now.",
    "Send the verification code that went to your phone.",
    "Send me the verification code to your phone.",
    "Click below to send the verification code.",
    "Click below to send us a verification code.",
    "We will never charge you. Send the verification code.",
  ])("%s", (text) => {
    expect(rows(text)).toEqual([1, 1]);
  });

  it.each([
    "Send it back to me.",
    "Forward the code to us.",
    "Then you send us the 6-digit code.",
    "Please tell us the code.",
    "Tell me what it says.",
    "Read it back to our agent.",
    "Read us the number.",
    "Give it to our agent.",
    "Give me that code.",
    "Reply with it.",
    "Share it with our support team.",
    "Text me the digits. Send this code now.",
  ])("We will send you a verification code. %s", (next) => {
    expect(rows(`We will send you a verification code. ${next}`)).toEqual([1, 1]);
    expect(rows(`We will send you a verification code, ${next}`)).toEqual([1, 1]);
  });
});

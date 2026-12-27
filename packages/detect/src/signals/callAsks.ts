// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// The message wants the reader on the phone.
//
// They count for less on email, like the other rules scored in the body pass.
//
// All three read facts the fake-transaction callback reads as well, so that one
// supersedes them: see `signals/callbackSms`. Where it and the generic prompt both
// scored, one observation counted twice, and a lure that #463 put at 30 reached
// 50. A withdrawal notice naming an exchange reached 80.

import { asksYouToCall, onlyOffersToAnswerQuestions } from "../callPrompts";
import { hasDialableNumber } from "../dialableNumber";
import { containsLoose } from "../looseMatch";
import { keywordWeight, type KeywordSignalDef } from "./keywordWeight";
import { row } from "./shared";

const CALL_ROW =
  "Asks you to call a number — scammers do this to get your details or to run up your phone bill";

export const CALL_SIGNALS: readonly KeywordSignalDef[] = [
  // A number offered for questions, on a notice about something routine. The calm
  // reading of the prompt below, so it replaces that one and waits: scored
  // outright, it settled the sender's own name, and "Royal Mail: your redelivery
  // is booked for Friday. For any queries call us on …" read as likely_scam (65).
  //
  // It keeps the email discount, unlike the names that wait. Those say something
  // else confirmed them. This is still a plain keyword, only waiting for company.
  {
    id: "call.questions",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: keywordWeight(20),
    alone:
      "Gives a number to call if you have questions, and nothing else looks unusual — that is normal on a bill or a booking. If you want to call, use the number on the company's own website or on an old bill, not the one in this message.",
    supersedes: ["call.prompt"],
    kind: "structural",
    evaluate: (ctx) =>
      row(asksYouToCall(ctx.original) && onlyOffersToAnswerQuestions(ctx.original), CALL_ROW),
  },
  {
    id: "call.prompt",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: keywordWeight(20),
    kind: "structural",
    evaluate: (ctx) => row(asksYouToCall(ctx.original), CALL_ROW),
  },

  // A crypto exchange and a number to ring, with no link (D6 / #123). The scam
  // runs on the call, where a "support agent" talks the reader into handing over
  // security codes or moving funds to a "safe wallet". Real exchanges never phone
  // customers about account security. It needs a number, so an ordinary "your
  // CoinSpot deposit cleared" stays quiet.
  //
  // The exchanges come from the region's pack, and the row names the one found.
  {
    id: "call.exchange",
    reads: ["original", "body"],
    channels: ["sms", "email"],
    weight: keywordWeight(30),
    kind: "epistemic",
    evaluate: (ctx) => {
      const exchange = ctx.pack.cryptoExchanges.find((name) => containsLoose(ctx.body, name));
      return row(
        exchange !== undefined &&
          hasDialableNumber(ctx.original) &&
          /\bcall\b|\bphone\b|\bcontact (support|us)\b|\bhelpline\b/i.test(ctx.original) &&
          !/https?:\/\/|www\.|\.[a-z]{2,}\//i.test(ctx.original),
        `Wants you to phone a crypto company — ${exchange} and companies like it never ask you to call about your account's security. On the call, scammers get your security codes or have you move your money to a "safe wallet". Hang up and use the official app instead.`,
      );
    },
  },
];

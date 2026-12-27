// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Easy online work: how the task scam recruits (D13 / #51). The step that takes the
// money is a rule of its own, in `signals/taskPayment`.
//
// Two readings of one offer, so one row. What makes an offer either of them is
// decided in `jobOffer`.

import { offersEasyMoneyJob, offersVagueOnlineWork } from "../jobOffer";
import { keywordWeight, type KeywordSignalDef } from "./keywordWeight";
import { row } from "./shared";

const JOB_ROW =
  "Offers easy online work — real employers don't hire people this way. These jobs often lead into fake investment schemes";

export const JOB_OFFER_SIGNALS: readonly KeywordSignalDef[] = [
  // Worth more because no real job is described that way, so an email with it
  // still warns after the discount.
  {
    id: "job.easymoney",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: keywordWeight(30),
    supersedes: ["job.vague"],
    kind: "structural",
    evaluate: (ctx) => row(offersEasyMoneyJob(ctx.original), JOB_ROW),
  },
  {
    id: "job.vague",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: keywordWeight(25),
    kind: "structural",
    evaluate: (ctx) => row(offersVagueOnlineWork(ctx.original), JOB_ROW),
  },
];

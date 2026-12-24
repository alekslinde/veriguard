// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// The way in to a fake investment, as a value: a private group with stock tips
// (D5 / #76 / ASIC 26-063MR), or one person offering to teach you.
//
// ## Group wording
//
// Two of its phrases, or one beside a crypto word, so mentioning an investment
// community does not trip it.
//
// ## Groups and mentors that promise a return
//
// Investment clubs meet, and people do teach trading. The promise is the tell: a
// large return in days or weeks, savings doubled, or a named expert handing out a
// share to buy each day. A fund reporting "4 percent last year" is neither large
// nor fast, so it stays quiet.
//
// ## Why 30
//
// Enough to warn alone and not to accuse: an uncle who trades may be real. A bare
// number, so an email is told the same thing as a text.

import { bodyAfterHeaders } from "../messageBody";
import type { Context, Hit, SignalDef } from "../signalRegistry";

export const INVESTMENT_GROUP_FLAG = "Investment group recruitment pattern";
export const INVESTMENT_MENTOR_FLAG = "Offers to show you how to make quick money from trading";

const GROUP_PHRASES = [
  /join\s+(our|the)\s+(trading|stock|investment|crypto)\s+group/i,
  /exclusive\s+(stock|trading|investment)\s+tips?/i,
  /(vip|private)\s+(trading|investment|stock)\s+(signal|group|channel)/i,
  /trading\s+signals?\s+(group|channel|community)/i,
  /we\s+(made|returned|earned)\s+\$?\d{1,12}\b.{0,80}\b(from\s+)?(tips?|trading)/i,
  /i'?ll?\s+add\s+you\s+(to\s+(our|the)\s+)?(whatsapp|telegram|signal)/i,
];
const CRYPTO = /crypto|bitcoin|wallet|sign transaction/i;

const GROUP =
  /\b(?:stock|share|trading(?! cards?\b)|traders?|investment|investors?|investing|crypto)\b[^.!?\n]{0,20}\b(?:groups?|clubs?|community|communities|channels?|chats?|circles?)\b/i;
const EXPERT_PICKS =
  /\b(?:professor|prof|dr|mr|mrs|ms|coach|analyst|mentor|teacher)\b[^.!?\n]{0,30}\b(?:shares?|gives?|sends?|posts?|recommends?|picks?)\b[^.!?\n]{0,30}\b(?:stocks?|shares?|coins?|tips?|trades?|picks?|signals?)\b/i;

/** At least 10 percent, in no more than months. */
const FAST_RETURN =
  /\b[1-9]\d{1,3} ?(?:%|percent|per cent)(?: \w+)?(?: (?:in|within|over))? (?:(?:just|only) )?(?:(?:a|one|two|three|\d{1,2}|last|this|per|each|every|the last) )?(?:days?|weeks?|months?|daily|weekly|monthly)\b/i;
const MULTIPLIED =
  /\b(?:doubl(?:e|ed|ing)|tripl(?:e|ed|ing)|quadrupl(?:e|ed)) (?:my|your|our|his|her|their|the) (?:savings|money|investment|capital|deposit)\b|\bturn(?:ed)? [$£€]?\d[\d,]* into [$£€]?\d/i;

const TEACHES =
  /\b(?:teach|show|guide|mentor|coach|help) (?:you|u)\b|\bshow(?:ed)? me how\b|\bi can (?:teach|show|guide)\b/i;
const TRADING = /\b(?:trad(?:e|er|ers|ing)|invest(?:ing|ment|or)?|crypto|bitcoin|forex|stocks?)\b/i;

/** A regulator's or bank's warning describes the same promise. */
const WARNS = /\b(?:scams?|scammers?|beware|be wary|too good to be true|fraudsters?|criminals)\b/i;

const said = (ctx: Context) => (ctx.channel === "email" ? bodyAfterHeaders(ctx.original) : ctx.original);

export const INVESTMENT_TIP_SIGNALS: readonly SignalDef[] = [
  {
    id: "investment.group",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: 30,
    kind: "structural",
    // One lure can be both. The group is the fuller description of it.
    supersedes: ["investment.mentor"],
    evaluate: (ctx): Hit[] => {
      const phrases = GROUP_PHRASES.filter((re) => re.test(ctx.original)).length;
      const text = said(ctx);
      const promises =
        GROUP.test(text) && !WARNS.test(text) &&
        (FAST_RETURN.test(text) || MULTIPLIED.test(text) || EXPERT_PICKS.test(text));
      if (phrases < 2 && !(phrases === 1 && CRYPTO.test(ctx.original)) && !promises) return [];
      return [{
        text: `${INVESTMENT_GROUP_FLAG} — scammers use 'private trading tip' groups as an entry point for pig-butchering investment fraud; real investment groups don't recruit via cold messages`,
        source: "message",
      }];
    },
  },
  {
    id: "investment.mentor",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: 30,
    kind: "structural",
    evaluate: (ctx): Hit[] => {
      const text = said(ctx);
      if (!TEACHES.test(text) || !TRADING.test(text) || WARNS.test(text)) return [];
      if (!FAST_RETURN.test(text) && !MULTIPLIED.test(text)) return [];
      return [{
        text: `${INVESTMENT_MENTOR_FLAG} — nobody can promise fast returns, and a new friend who shows you how to invest is how many people lose their savings. The first small profits are faked so you put in more. Don't send money to a platform they chose.`,
        source: "message",
      }];
    },
  },
];

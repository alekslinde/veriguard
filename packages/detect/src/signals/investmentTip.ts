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

import type { Hit, SignalDef } from "../signalRegistry";
import { asksReaderToPay } from "./moneyAsk";
import { said } from "./shared";
import { withoutWarnings } from "./warnings";

export const INVESTMENT_GROUP_FLAG = "Invites you to a group for investment tips";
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
  /\b(?:stock|share|trading(?! cards?\b)|traders?|investment|investors?|investing|crypto|forex|signals?|analysts?)\b[^.!?\n]{0,60}\b(?:groups?|clubs?|community|communities|channels?|chats?|circles?)\b|\b(?:groups?|channels?|chats?)\b[^.!?\n]{0,50}\b(?:stock|share|coin|crypto|trading|trade|investment) (?:picks?|tips?|signals?|calls?|alerts?)\b/i;
const EXPERT_PICKS =
  /\b(?:professor|prof|dr|mr|mrs|ms|coach|analyst|mentor|teacher)\b[^.!?\n]{0,30}\b(?:shares?|gives?|sends?|posts?|recommends?|picks?)\b[^.!?\n]{0,30}\b(?:stocks?|shares?|coins?|tips?|trades?|picks?|signals?)\b/i;

/** "Last week's pick went up 65%". Under 20 percent is what a real fund reports. */
const PICKS_THAT_SOARED =
  /\b(?:picks?|calls?|signals?|tips?|stocks?|coins?|trades?|members?)\b[^.!?\n]{0,40}\b(?:gain(?:ed|s)?|up|rose|jumped|soared|returned|made|making|earned|profits?)\b[^.!?\n]{0,20}\b(?:[2-9]\d|\d{3,4}) ?(?:%|percent|per cent)(?![^.!?\n]{0,15}\b(?:years?|annual\w*)\b)/i;
/** The same the other way round, and what nobody can promise. */
const SOARED_PICKS =
  /\b(?:[2-9]\d|\d{3,4}) ?(?:%|percent|per cent)[^.!?\n]{0,25}\b(?:picks?|calls?|signals?|tips?|trades?|win rate|daily|a day)\b|\b(?:picks?|stocks?|coins?|calls?)\b[^.!?\n]{0,25}\b(?:doubled|tripled|quadrupled)\b|\bguaranteed\b[^.!?\n]{0,20}\b(?:returns?|profits?|gains?)\b|\b(?:huge|massive|insane) (?:gains?|profits?|returns?)\b|\bwin rate\b/i;
/** At least 10 percent, in no more than months. */
const FAST_RETURN =
  /\b[1-9]\d{1,3} ?(?:%|percent|per cent)(?: \w+)?(?: (?:in|within|over))? (?:(?:just|only) )?(?:(?:a|a few|a couple of|a single|one|two|three|\d{1,2}|last|this|per|each|every|the last) )?(?:days?|weeks?|months?|daily|weekly|monthly)\b/i;
const MULTIPLIED =
  /\b(?:doubl(?:e|ed|ing)|tripl(?:e|ed|ing)|quadrupl(?:e|ed)) (?:my|your|our|his|her|their|the) (?:savings|money|investment|capital|deposit)\b|\bturn(?:ed)? [$£€]?\d[\d,]* into [$£€]?\d/i;

/** "I made $9,000 last week". Under a thousand is what a market stall makes. */
const MADE_A_LOT =
  /\b(?:made|earned|making|earning|profit(?:ed)?(?: of)?|withdrew|cleared|pulled in)\b[^.!?\n]{0,20}(?:[$£€] ?\d{1,3}(?:,\d{3})+|[$£€] ?\d{4,}|[$£€] ?\d{1,3}k\b)[^.!?\n]{0,25}\b(?:day|days|week|weeks|month|months|daily|weekly|monthly)\b/i;

/** "$900 a day", which is a wage nobody pays for ten minutes of it. */
const DAILY_MONEY = /[$£€] ?(?:\d{3,}|\d{1,3}(?:,\d{3})+|\d{1,3}k)\b ?(?:a|per|every|each)? ?(?:day|daily)\b/i;
/** Every trade run by the one who found you. A friend says "an index fund". */
const LEADS_EVERY_STEP =
  /\btell (?:you|u) (?:exactly )?(?:when|what) to (?:buy|sell|trade)\b|\bguide (?:you (?:on|through) )?(?:every|each|all)\b|\b(?:the |my )?(?:platform|app|site) (?:i|we|they) use\b|\bwatch (?:how )?(?:i|me) grow\b|\blearn by copying\b|\bforex signals?\b|\b\d{1,2} minutes a day\b/i;

const TEACHES =
  /\b(?:follow|copy) (?:my|our) (?:signals?|trades?|strategy|steps|lead|method)\b|\b(?:teach|show|guide|mentor|coach|help) (?:you|u)\b|\bguide (?:every|each) trade\b|\bmy students\b|\bshow(?:ed)? me how\b|\bi can (?:teach|show|guide)\b/i;
const TRADING = /\b(?:trad(?:e|er|ers|ing)|invest(?:ing|ment|or)?|crypto|bitcoin|forex|stocks?|signals?|platform)\b|\bwhen to (?:buy|sell)\b|\blearn by copying\b/i;

/** "Start small with $1000", "fund your account with $300". */
const STAKE = /\b(?:start|begin|fund|open|deposit|invest)\b[^.!?\n]{0,30}[$£€] ?\d/i;
const asksForStake = (text: string): boolean => STAKE.test(text) || asksReaderToPay(text);

/** A regulator's or bank's warning describes the same promise. */
const WARNS = /\b(?:scams?|scammers?|beware|be wary|too good to be true|fraudsters?|criminals)\b/i;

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
      const text = withoutWarnings(said(ctx), WARNS);
      const promises =
        GROUP.test(text) &&
        (FAST_RETURN.test(text) || MULTIPLIED.test(text) || EXPERT_PICKS.test(text) ||
          PICKS_THAT_SOARED.test(text) || SOARED_PICKS.test(text));
      if (phrases < 2 && !(phrases === 1 && CRYPTO.test(ctx.original)) && !promises) return [];
      return [{
        text: `${INVESTMENT_GROUP_FLAG} — scammers use private groups like this to lead people into fake investments. Real investment groups don't message strangers`,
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
      const text = withoutWarnings(said(ctx), WARNS);
      if (!TEACHES.test(text) || !TRADING.test(text)) return [];
      const promises = FAST_RETURN.test(text) || MULTIPLIED.test(text) || MADE_A_LOT.test(text) || DAILY_MONEY.test(text);
      if (!promises && !(LEADS_EVERY_STEP.test(text) && asksForStake(text))) return [];
      return [{
        text: `${INVESTMENT_MENTOR_FLAG} — nobody can promise fast returns, and a new friend who shows you how to invest is how many people lose their savings. The first small profits are faked so you put in more. Don't send money to a platform they chose.`,
        source: "message",
      }];
    },
  },
];

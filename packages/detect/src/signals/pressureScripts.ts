// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Five scripts that borrow an ordinary situation and hurry you through it
// (probed 2026-12-24):
//
//   · Remote access: a "Windows" or bank helper wants the number on your screen.
//   · Fake boss: pay a supplier now, I can't talk, keep it between us.
//   · Absent landlord: no viewing, send the deposit, the keys come by post.
//   · Account upgrade: "I paid you, but send $300 so it goes through".
//   · Prepaid card: pay with one in the next hour or lose your power.
//
// Each has a genuine twin, which is what the extra condition is for. A real
// helpdesk asks for a TeamViewer number, so remote access also needs a big name or
// a story about your computer being infected. Colleagues keep a surprise party
// quiet, landlords do go abroad, and a power company takes card payments.
//
// ## Weights
//
// 35 where the demand itself gives it away. 30 for the boss and for remote
// access: the first can be true, and the second also scores its tool by name.
// All are bare numbers, so the email discount never applies.

import type { SignalDef } from "../signalRegistry";
import { asksReaderToPay, saidPlainly } from "./moneyAsk";
import { row, said, sentences, WARNS_OF_SCAM } from "./shared";
import { withoutWarnings } from "./warnings";

export const REMOTE_ACCESS_FLAG = "Wants to control your computer or phone";
export const FAKE_BOSS_FLAG = "A quiet, urgent payment asked for by someone you can't call";
export const ABSENT_LANDLORD_FLAG = "Wants a deposit for a home you can't see first";
export const ACCOUNT_UPGRADE_FLAG = "Says they paid you, but you must send money first";
export const PREPAID_CARD_FLAG = "Threatens to cut you off unless you pay with a prepaid or gift card";

const NEGATED = /\b(?:never|not|no need|won['’]?t|don['’]?t|wouldn['’]?t|cannot|can['’]?t)\b/i;
/** Some sentence says it, and is not saying the opposite. */
const states = (text: string, pattern: RegExp): boolean =>
  sentences(text).some((s) => pattern.test(s) && !NEGATED.test(s));

// ── Remote access ──────────────────────────────────────────────────────────

const REMOTE_TOOL =
  /\b(?:any ?desk|team ?viewer|quick ?(?:support|assist)|ultra ?viewer|rust ?desk|supremo|remote (?:desktop|access)|screen[- ]?shar(?:e|ing) app)\b/i;
const LETS_THEM_IN =
  /\b(?:read|tell|give|send|share|text)\b[^.!?\n]{0,25}\b(?:number|code|id|address)\b|\b(?:install|download|open|allow|accept|run)\b/i;
const BIG_NAME_HELPER =
  /\b(?:windows|microsoft|apple|google|amazon|paypal|bank|refunds?|fraud|security)(?:['’]s)? (?:\w+ )?(?:support|team|department|helpdesk|technicians?|engineers?|officers?)\b/i;
const INFECTED =
  /\byour (?:computer|pc|laptop|mac|phone|device|tablet|router|ip address)\b[^.!?\n]{0,30}\b(?:errors?|virus(?:es)?|infected|hacked|hackers?|compromised|malware|illegal)\b/i;

// ── Fake boss ──────────────────────────────────────────────────────────────

const PAY_SOMEONE =
  /\b(?:pay|wire|transfer|settle|process|send|make|arrange)\b[^.!?\n]{0,40}\b(?:supplier|vendor|contractor|consultant|law firm|lawyers?|invoice|acquisition|payment|(?:bank|wire|same[- ]day|urgent) transfer)\b|\b(?:invoice|payment|wire|transfer)\b[^.!?\n]{0,15}\b(?:paid|sent|settled|made|processed|done)\b/i;
const KEEP_QUIET =
  /\bbetween (?:us|you and me|ourselves)\b|\b(?:strictly|completely|fully) private\b|\b(?:do not|don['’]?t) (?:loop|bring|copy|cc) (?:in )?(?:anyone|anybody|others)\b|\bkeep (?:this|it) (?:\w+ )?(?:quiet|private|to yourself)\b|\bconfidential(?:ly)?\b|\bdiscreet(?:ly)?\b|\b(?:do not|don['’]?t) (?:tell|mention|discuss|inform|talk)\b|\b(?:until|before) (?:it|this|the deal|we) (?:is|has been|are|goes?) (?:announced|public|signed|closed)\b/i;
const CANNOT_CALL =
  /\b(?:in|going into) (?:(?:a|back[- ]to[- ]back) )?(?:\w+ )?(?:meetings?|conference|call)\b|\b(?:can['’]?t|cannot|unable to) (?:talk|call|speak|take (?:any )?calls|answer|pick up|get to (?:a|the|my) phone|be reached)\b|\b(?:unavailable|not available|unreachable) (?:for|by|on) (?:calls?|phone|the phone)\b|\b(?:at|in) (?:a|the) conference\b|\b(?:after|during) my (?:flight|meeting)\b|\bonly (?:reply )?by (?:email|text)\b|\b(?:email|text|message)s? only\b|\bjust (?:reply|email|text|message)\b|\bboarding (?:a|my|the) (?:flight|plane)\b/i;
const asksToPaySomeone = (text: string): boolean => asksReaderToPay(text) || saidPlainly(text, PAY_SOMEONE);
const NICE_SECRET = /\b(?:surprise|birthday|party|leaving (?:do|gift)|farewell|baby shower|present)\b/i;

// ── Absent landlord ────────────────────────────────────────────────────────

const HOME = /\b(?:apartment|flat|house|room|studio|property|villa|condo|unit|place|home|viewings?|cottage|townhouse|lease|tenancy|keys?)\b/i;
const NO_VIEWING =
  /\b(?:i['’]?m|i am|we['’]?re|we are|currently) (?:\w+ ){0,3}(?:abroad|overseas|out of (?:the country|town|state))\b|\b(?:can['’]?t|cannot|can not|unable to|not able to|no) (?:\w+ ){0,2}(?:show|view|viewings?|inspections?|tours?|meet|let you in)\b|\b(?:inspections?|viewings?|tours?|showings?) (?:are|is)(?:n['’]?t| not) (?:\w+ )?(?:possible|available|happening)\b|\b(?:nobody|no[ -]one) (?:\w+ ){0,3}to (?:let you in|show)\b|\b(?:work|working|based|living|stationed|posted) (?:abroad|overseas|offshore)\b|\b(?:do(?:es)? not|don['’]?t|doesn['’]?t) (?:do|offer|arrange|allow) (?:\w+ )?(?:viewings?|inspections?|tours?)\b|\b(?:viewings?|inspections?|tours?)\b[^.!?\n]{0,40}\b(?:after|once|only|who have)\b[^.!?\n]{0,30}\b(?:paid|payment|deposit)\b|\bwithout (?:a |an )?(?:viewing|inspection)\b/i;
/**
 * They have moved away, which is ordinary news, and the keys will come by post, which
 * is not: whoever lets a home hands over the keys there.
 */
const MOVED_AWAY =
  /\b(?:moved|relocated|transferred|posted) (?:\w+ ){0,2}(?:to|away|abroad|overseas|interstate)\b|\b(?:abroad|overseas|interstate|another (?:city|state|country))\b/i;
const KEYS_BY_POST =
  /\b(?:post|mail|courier|fedex|ups|dhl|ship|send)(?:ed|s)?\b[^.!?\n]{0,30}\bkeys?\b|\bkeys?\b[^.!?\n]{0,25}\b(?:by|via|in the) (?:post|mail|courier|fedex|ups|dhl)\b/i;
const HOLDS_IT =
  /\b(?:deposit|bond|(?:first|1) (?:month|week)|rent in advance|holding fee|reservation fee|(?:hold|secure|reserve|lock) (?:it|in|the|this|your|one))\b/i;
/** Somebody does let you in to see it. */
const VIEWING_OFFERED =
  /\b(?:agent|sister|brother|neighbou?r|manager|friend|colleague|tenant|mum|mom|dad|partner|wife|husband)\b[^.!?\n]{0,25}\b(?:will|can|is going to|is happy to) (?:show|meet|let|walk|take|do)\b|\bwhen you move in\b|\b(?:at|on) (?:signing|check-?in)\b|\b(?:real estate|letting|estate|managing) agents?\b|\b(?:come|pop) (?:round|around|by|over|and see)\b|\b(?:viewing|inspection|open home) (?:is|on|at)\b(?! (?:not|only|impossible))|\bafter (?:you|the) (?:view|viewing|see|visit)/i;

// ── Account upgrade ────────────────────────────────────────────────────────

const SAYS_PAID =
  /\b(?:i|we)(?:['’]ve| have)? (?:already |just |now )?(?:paid|sent|transferred|made (?:the|a|your) payment|zelled|venmoed|e-?transferred|deposited)\b|\b(?:the |your |my )?(?:payment|money|funds) (?:(?:is|was|has been|have been|has|have) )?(?:already |now )?(?:left|made|sent|done|transferred|processed|pending|on hold|held)\b/i;
const NEEDS_UPGRADE =
  /\b(?:upgrad(?:e|ed|ing)|business account|merchant account|(?:account|payment|transfer) limit|(?:extend|expand|increase|raise|lift) (?:your|the) (?:\w+ )?limit|(?:receiving|transfer|payment|account) limit|limit (?:expands?|increases?|must|needs to|has to|should) be (?:increased|raised|extended|lifted|expanded))\b/i;
/** The same trick with a courier: the seller covers the insurance, and "gets it back". */
const COURIER_COST =
  /\b(?:courier|driver|shipper|shipping|delivery|movers?|pick[- ]?up)\b[^!?]{0,120}\b(?:insurance|fee|charge|deposit|cost)\b|\b(?:insurance|fee|charge|deposit|cost)\b[^!?]{0,120}\b(?:courier|driver|shipper|shipping|delivery|movers?|pick[- ]?up)\b/i;
const COURIER = /\b(?:courier|driver|shipp(?:er|ing)|delivery|movers?|pick[- ]?up)\b/i;
const YOU_GET_IT_BACK =
  /\b(?:refund(?:ed)?|reimburse(?:d)?|(?:you|you['’]ll|will) get (?:it |that |this )?back|(?:comes?|added|returned|pay (?:it|you|that)) back|added to (?:the|your) (?:payment|total|sale))\b/i;
/** The money is there, they say, and only the reader's payment frees it. */
const HELD_UNTIL_YOU_PAY =
  /\b(?:on hold|pending|held|won['’]?t (?:go|come|clear)|not (?:go|come|clear))\b[^!?\n]{0,60}\b(?:un)?til+\b|\bbefore the (?:money|funds|payment) (?:is|are|can be) released\b/i;
/** Or they "sent extra", and the extra has to go to somebody else. */
const SENT_EXTRA = /\b(?:extra|too much|on top)\b/i;

// ── Prepaid card ───────────────────────────────────────────────────────────

const PREPAID =
  /\b(?:pay|payment|settle|paid)\b[^.!?\n]{0,60}\b(?:pre-?paid|gift|reload(?:able)?|vanilla|money ?pak|green ?dot|steam|itunes) (?:debit |visa )?(?:cards?|vouchers?)\b|\b(?:pay|payment|settle|paid)\b[^.!?\n]{0,60}\b(?:bitcoin (?:atm|machine)|crypto (?:atm|machine)|money ?pak)\b/i;
const CUT_OFF =
  /\b(?:shut|cut|turn|switch)(?:ting|ning|ing)? (?:off|down)\b|\bdisconnect(?:ed|ion|ing)?\b|\barrest(?:ed)?\b|\bwarrant\b|\blose (?:your )?(?:power|service|supply)\b/i;

export const PRESSURE_SCRIPT_SIGNALS: readonly SignalDef[] = [
  {
    id: "pressure.remoteAccess",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: 30,
    kind: "epistemic",
    evaluate: (ctx) => {
      const text = withoutWarnings(said(ctx), WARNS_OF_SCAM);
      return row(
        REMOTE_TOOL.test(text) && states(text, LETS_THEM_IN) &&
          (BIG_NAME_HELPER.test(text) || INFECTED.test(text)),
        `${REMOTE_ACCESS_FLAG} — no bank or software company contacts you to ask for this. Once they are in, they can open your bank and move your money. If you already gave them the number, turn off your internet and ring your bank.`,
      );
    },
  },
  {
    id: "pressure.fakeBoss",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: 30,
    kind: "structural",
    evaluate: (ctx) => {
      const text = withoutWarnings(said(ctx), WARNS_OF_SCAM);
      return row(
        asksToPaySomeone(text) && KEEP_QUIET.test(text) && CANNOT_CALL.test(text) &&
          !NICE_SECRET.test(text),
        `${FAKE_BOSS_FLAG} — scammers pose as a manager who is too busy to talk, so you pay before checking. Ring them on the number you already have, even if they said not to. A real manager won't mind.`,
      );
    },
  },
  {
    id: "pressure.absentLandlord",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: 35,
    kind: "structural",
    evaluate: (ctx) => {
      const text = withoutWarnings(said(ctx), WARNS_OF_SCAM);
      return row(
        HOME.test(text) && (NO_VIEWING.test(text) || (MOVED_AWAY.test(text) && KEYS_BY_POST.test(text))) &&
          asksReaderToPay(text, HOLDS_IT) && !VIEWING_OFFERED.test(text),
        `${ABSENT_LANDLORD_FLAG} — the fake landlord is always away, and the home is often not theirs. Don't pay until you, or someone you trust, has been inside.`,
      );
    },
  },
  {
    id: "pressure.accountUpgrade",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: 35,
    kind: "structural",
    evaluate: (ctx) => {
      const text = withoutWarnings(said(ctx), WARNS_OF_SCAM);
      return row(
        SAYS_PAID.test(text) && asksReaderToPay(text) &&
          (NEEDS_UPGRADE.test(text) || HELD_UNTIL_YOU_PAY.test(text) ||
            (COURIER_COST.test(text) && YOU_GET_IT_BACK.test(text)) ||
            (COURIER.test(text) && SENT_EXTRA.test(text))),
        `${ACCOUNT_UPGRADE_FLAG} — you never need to upgrade an account or send money to be paid. Check your own bank app: if the payment isn't there, it wasn't made.`,
      );
    },
  },
  {
    id: "pressure.prepaidCard",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: 35,
    kind: "structural",
    evaluate: (ctx) => {
      const text = withoutWarnings(said(ctx), WARNS_OF_SCAM);
      return row(
        states(text, PREPAID) && CUT_OFF.test(text),
        `${PREPAID_CARD_FLAG} — no power company, court or government office is paid this way. The card's number is as good as cash to a scammer. Ring the company on the number on your bill.`,
      );
    },
  },
];

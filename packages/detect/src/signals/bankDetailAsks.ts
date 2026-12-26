// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Rules that pair a mention of bank details with the story around it.
//
// Neither half scores here on its own: a rental bond, keys in the post, a
// benefit claim and a new account are all ordinary things to write about.
// `mentionsBankDetails` is the half they share.
//
// They count for less on email, like the other rules scored in the body pass.
//
// They are in two lists because `checkSms` scores the family gate between them,
// and the evidence list keeps that order.

import { mentionsBankDetails } from "../bankDetails";
import { KEYS_BY_POST_PHRASES } from "../regions/base";
import { keywordWeight, type KeywordSignalDef } from "./keywordWeight";
import { firstMentioned, row } from "./shared";

const TENANCY = /rental bond|holding deposit|lease agreement|property manager/i;

export const BANK_DETAIL_SIGNALS: readonly KeywordSignalDef[] = [
  // Rental bond redirection (D5 / #105).
  {
    id: "bank.bond",
    reads: ["original", "body", "matches"],
    channels: ["sms", "email"],
    weight: keywordWeight(25),
    kind: "structural",
    evaluate: (ctx) =>
      row(
        TENANCY.test(ctx.original) && mentionsBankDetails(ctx),
        "Asks about bank details for a rental bond — scammers break into these conversations to steal the bond. If bank details change, call the agency on the number on its official website, never one in the message.",
      ),
  },

  // Keys by post (D3 / #180). On its own this is an ordinary move-in message.
  // Alongside a deposit ask it completes the remote-landlord script: no viewing,
  // no handover, money up front. Scored modestly, because the deposit phrasing
  // in requestWords already carries the main weight.
  {
    id: "bank.keys",
    reads: ["original", "body", "matches"],
    channels: ["sms", "email"],
    weight: keywordWeight(15),
    kind: "structural",
    evaluate: (ctx) =>
      row(
        firstMentioned(ctx, KEYS_BY_POST_PHRASES) !== undefined &&
          (/deposit/i.test(ctx.original) || mentionsBankDetails(ctx)),
        "Offers to post you the keys once you pay a deposit — a fake landlord is always away, so nobody can show you the home. Never pay a deposit until you, or someone you trust, has been inside.",
      ),
  },

  // Benefit-programme lures (D6 / #274 / FTC consumer alert 24 Aug 2026). Only
  // the US pack has these phrases today, but they are read from the pack like
  // every other list, so another region can fill the same slot.
  //
  // Gated on a link or an information ask because the phrasing alone is shared
  // with legitimate VA and veteran-charity mail, which already picks up +25 from
  // the "va" authority mention. The delivery mechanism is what separates "your
  // entitlement review is pending, confirm your SSN at <link>" from "your claim
  // assistance appointment is confirmed for Tuesday".
  {
    id: "bank.benefit",
    reads: ["original", "body", "matches", "rewardsAndAsks"],
    channels: ["sms", "email"],
    weight: keywordWeight(25),
    kind: "epistemic",
    evaluate: (ctx) =>
      row(
        firstMentioned(ctx, ctx.pack.gatedBenefitPhrases) !== undefined &&
          (/https?:\/\//i.test(ctx.original) ||
            (ctx.rewardsAndAsks?.asks ?? []).length > 0 ||
            mentionsBankDetails(ctx)),
        "Offers help with veterans' benefits — scammers pretend to be the VA to get your details or a fee. The VA never charges you to make a claim and never asks for your details by text. Check your claim at va.gov, or call the VA on 1-800-827-1000.",
      ),
  },
];

// ── Payment details presented as changed ────────────────────────────────────
//
// The core of redirect fraud (D5 / #105, and invoice fraud generally).
// Legitimate businesses rarely change payment details mid-relationship and
// essentially never announce it by SMS.
//
// A rule of its own rather than "updated bank details" in requestWords, where it
// overlapped the plain "bank details" entry and scored one phrase twice.

const CHANGED_ROW =
  "Says the payment details have changed — scammers break into real email conversations and put in their own account. Before you pay, call the organisation on a number you already had, never one from the message.";

/**
 * Needs an account noun nearby, so "updated your address" doesn't count. Reads
 * any "new account" as a change, which is harmless only because this reading
 * needs bank details as well.
 */
const mentionsChangedDetails = (text: string): boolean =>
  /\b(updated?|new|changed|amended|revised)\s+(bank|payment|account|remittance)\s*(details|account|number|info)?/i.test(text) ||
  /\b(bank|payment|account)\s+details\s+have\s+(been\s+)?(updated|changed|amended)/i.test(text);

/**
 * The change stated outright. With the looser reading above, "Welcome! Your new
 * account is ready. Your first invoice is due today." scored 30.
 */
const statesChangedAccount = (text: string): boolean =>
  /\b(bank(ing)?|payment|account|remittance)\s+details\s+(have\s+|has\s+)?(been\s+)?(updated|changed|amended)/i.test(text) ||
  /\b(updated?|new|changed|amended|revised)\s+(bank(ing)?|remittance)\s+(details|account)\b/i.test(text) ||
  /\bnew\s+account\s+(details|number)\b|\bto\s+(our|my|the)\s+new\s+(bank\s+)?account\b/i.test(text) ||
  /\b(changed|switched)\s+banks?\b|\bmoved\s+to\s+a\s+new\s+bank\b/i.test(text);

const BUSINESS_PAYMENT =
  /\binvoices?\b|\bpayroll\b|\bpay\s*run\b|\bsuppliers?\b|\bremit(tance)?\b|\bdirect\s+deposit\b|\bsalary\b|\boutstanding\s+(balance|payments?|amounts?)\b/i;
const TIME_PRESSURE =
  /\burgent(ly)?\b|\bimmediately\b|\basap\b|\btoday\b|\boverdue\b|\bwithin\s+(24|48)\s+hours\b|\bbefore\s+(monday|tuesday|wednesday|thursday|friday|close\s+of\s+business|cob|end\s+of\s+(the\s+)?day|this\s+pay\s*run|the\s+deadline)\b|\bavoid\s+(late\s+fees?|penalt|delays?|disruption|suspension)/i;

/**
 * "I switched banks, can you update my direct deposit? I'll send the numbers."
 *
 * A fake employee needs no deadline: payday is one. Staff do write this, so it
 * needs both the request and the new numbers, and not a question about the HR
 * portal, which is where a real change is made.
 */
const redirectsPay = (text: string): boolean =>
  /\b(?:update|change|switch|move)\s+my\s+(?:direct\s+deposit|payroll|salary|wages?|pay)\b/i.test(text) &&
  /\b(?:routing|account|sort\s+code|bsb|iban|new\s+(?:bank\s+)?details)\b[^.!?]{0,40}\b(?:numbers?|now|below|attached|here|details|is|are)\b/i.test(text) &&
  !/\b(?:portal|self[- ]service|intranet|workday)\b/i.test(text);

export const PAYMENT_CHANGE_SIGNALS: readonly KeywordSignalDef[] = [
  // Invoice and payroll redirection (2026-12-06 sweep, #566). The rule below
  // needs a bank-detail ask, and a supplier or payroll redirect often has none:
  // the new account is "in the attached invoice", or the ask is simply "pay to
  // the new account". So a changed account in a business payment counts too, but
  // only under time pressure. A calm "we have moved banks, update your records
  // when convenient" is what a genuine supplier sends, and the deadline is what
  // the scam adds so nobody phones to check. CommBank/AFP (3 Dec 2026) report AU
  // payment-redirection reports nearly doubled year on year.
  //
  // The two rules are readings of one fact, so this one scores alone.
  {
    id: "change.invoice",
    reads: ["original"],
    channels: ["sms", "email"],
    weight: keywordWeight(30),
    supersedes: ["change.details"],
    kind: "structural",
    evaluate: (ctx) => {
      const text = ctx.original;
      return row(
        statesChangedAccount(text) &&
          ((BUSINESS_PAYMENT.test(text) && TIME_PRESSURE.test(text)) || redirectsPay(text)),
        CHANGED_ROW,
      );
    },
  },
  {
    id: "change.details",
    reads: ["original", "body", "matches"],
    channels: ["sms", "email"],
    weight: keywordWeight(20),
    kind: "structural",
    evaluate: (ctx) =>
      row(mentionsChangedDetails(ctx.original) && mentionsBankDetails(ctx), CHANGED_ROW),
  },
];

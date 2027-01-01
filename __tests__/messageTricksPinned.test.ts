// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect } from "vitest";
import { checkSms, checkEmail, checkCustom } from "@veriguard/detect/scamDetector";

// What the rules about a message's tricks score today, pinned before they move
// into the signal registry: reply first, scan, a voicemail, the 'Unverified'
// label, easy work, passing on a code, winnings and money held for a fee, and
// spelling. Read off the running engine, not derived from the code.
//
// Two of them overlap in themselves. Easy work has two weights and one row, and
// money found again for a fee is the closer reading of money held for one.
//
// None of these rules runs on free text, so the last column has scores and few
// rows.
//
// The rows below TYPOS belong to other rules. They are here for the order of the
// evidence.

type Row = [start: string, points: number];

const REPLY = "Asks you to reply 'Y' first";
const QR = "Asks you to scan a QR code";
const VOICEMAIL = "Says you have a new voicemail";
const LABEL = "Tells you to ignore an 'Unverified' label";
const JOB = "Offers easy online work";
const CODE = "Asks you to pass on a code that was sent to you";
const WINNINGS = "Says you must verify yourself before you can take out your winnings";
const RECOVERED = "Says your lost money was found, but you must pay a fee";
const HELD = "Asks you to pay a fee before you can get money you're owed";
const TYPOS = "Has spelling or grammar mistakes";
const CLICKFIX = "Asks you to press Win+R or run a command";
const TASK = "Asks you to pay before you can get money you earned";
const PRIZE = "Says you won something, but you have to pay to get it";
const CALL = "Asks you to call a number";
const PLATFORM = "Names a known investment scam";
const PINNED = [REPLY, QR, VOICEMAIL, LABEL, JOB, CODE, WINNINGS, RECOVERED, HELD, TYPOS, CLICKFIX, TASK, PRIZE, CALL, PLATFORM];

const asEmail = (body: string) => `From: Notices <notices.9912@gmail.com>\nSubject: hi\n\n${body}`;

/** Scores are the whole message's; rows are only the ones named above. */
const cases: Array<{
  label: string;
  text: string;
  region?: string;
  sms: { score: number; rows: Row[] };
  email: { score: number; rows: Row[] };
  custom: { score: number; rows: Row[] };
}> = [
  // ── Reply Y first ──
  {
    label: "reply Y for a link",
    text: "Reply Y and the link will open.",
    sms: { score: 25, rows: [[REPLY, 25]] },
    email: { score: 17, rows: [[REPLY, 17]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "reply YES for links, in quotes",
    text: "Reply 'YES' to use the links.",
    sms: { score: 25, rows: [[REPLY, 25]] },
    email: { score: 17, rows: [[REPLY, 17]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "reply Y to activate",
    text: "Reply Y. It will then activate.",
    sms: { score: 25, rows: [[REPLY, 25]] },
    email: { score: 17, rows: [[REPLY, 17]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "reply Y to proceed",
    text: "Reply Y to proceed.",
    sms: { score: 25, rows: [[REPLY, 25]] },
    email: { score: 17, rows: [[REPLY, 17]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "reply Y to view",
    text: "Reply Y to view it.",
    sms: { score: 25, rows: [[REPLY, 25]] },
    email: { score: 17, rows: [[REPLY, 17]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "reply Y for access",
    text: "Reply YES for access.",
    sms: { score: 25, rows: [[REPLY, 25]] },
    email: { score: 17, rows: [[REPLY, 17]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "view in another sentence",
    text: "Reply YES to come. The view is lovely.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "an interview is no view",
    text: "Reply YES to interview.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "accessible is no access",
    text: "Reply YES to attend our accessible venue.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "reply Y, and nothing opens",
    text: "Reply Y to confirm your appointment.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "type Y to proceed",
    text: "Type Y to proceed.",
    sms: { score: 25, rows: [[REPLY, 25]] },
    email: { score: 17, rows: [[REPLY, 17]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "type YES to get the",
    text: "Type YES to get the file.",
    sms: { score: 25, rows: [[REPLY, 25]] },
    email: { score: 17, rows: [[REPLY, 17]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "type Y to get a",
    text: "Type Y to get a file.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "send Y to receive",
    text: "Send Y to receive it.",
    sms: { score: 25, rows: [[REPLY, 25]] },
    email: { score: 17, rows: [[REPLY, 17]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "send YES to access",
    text: "Send YES to access it.",
    sms: { score: 25, rows: [[REPLY, 25]] },
    email: { score: 17, rows: [[REPLY, 17]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "send Y to confirm",
    text: "Send Y to confirm.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "copy the link into the browser",
    text: "Copy the link into your browser.",
    sms: { score: 25, rows: [[REPLY, 25]] },
    email: { score: 17, rows: [[REPLY, 17]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "copy url to the browser",
    text: "Copy url to your browser.",
    sms: { score: 25, rows: [[REPLY, 25]] },
    email: { score: 17, rows: [[REPLY, 17]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "copy the link somewhere else",
    text: "Copy the link into your notes.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "reply Y with a deadline",
    text: "Reply Y to proceed. Act now, this is urgent.",
    sms: { score: 45, rows: [[REPLY, 25]] },
    email: { score: 31, rows: [[REPLY, 17]] },
    custom: { score: 16, rows: [] },
  },
  // ── Scan a QR code ──
  {
    label: "scan the QR code",
    text: "Scan the QR code on the notice.",
    sms: { score: 20, rows: [[QR, 20]] },
    email: { score: 14, rows: [[QR, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "scan this code",
    text: "Scan this code.",
    sms: { score: 20, rows: [[QR, 20]] },
    email: { score: 14, rows: [[QR, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "scan to pay",
    text: "Scan to pay.",
    sms: { score: 20, rows: [[QR, 20]] },
    email: { score: 14, rows: [[QR, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "scan to verify",
    text: "Scan to verify.",
    sms: { score: 20, rows: [[QR, 20]] },
    email: { score: 14, rows: [[QR, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "scan to win",
    text: "Scan to win.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "the attachment has one",
    text: "The attachment contains a QR code.",
    sms: { score: 20, rows: [[QR, 20]] },
    email: { score: 14, rows: [[QR, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "the attached PDF has one",
    text: "The attached pdf file includes the QR code.",
    sms: { score: 20, rows: [[QR, 20]] },
    email: { score: 14, rows: [[QR, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "one is on the flyer",
    text: "The QR code is on the attached flyer.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "scan the document",
    text: "Scan the document.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  // ── You have a new voicemail ──
  {
    label: "you have a new voicemail",
    text: "You have a new voicemail.",
    sms: { score: 20, rows: [[VOICEMAIL, 20]] },
    email: { score: 14, rows: [[VOICEMAIL, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "you have voicemail",
    text: "You have voicemail.",
    sms: { score: 20, rows: [[VOICEMAIL, 20]] },
    email: { score: 14, rows: [[VOICEMAIL, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "you have three missed voicemails",
    text: "You have three missed voicemails.",
    sms: { score: 20, rows: [[VOICEMAIL, 20]] },
    email: { score: 14, rows: [[VOICEMAIL, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a count of them",
    text: "Hello, 2 unheard voicemails.",
    sms: { score: 20, rows: [[VOICEMAIL, 20]] },
    email: { score: 14, rows: [[VOICEMAIL, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "listen to it",
    text: "Listen to your new voicemail.",
    sms: { score: 20, rows: [[VOICEMAIL, 20]] },
    email: { score: 14, rows: [[VOICEMAIL, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a voicemail notification",
    text: "Voicemail notification.",
    sms: { score: 20, rows: [[VOICEMAIL, 20]] },
    email: { score: 14, rows: [[VOICEMAIL, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a voicemail received",
    text: "Voicemail received at 9.",
    sms: { score: 20, rows: [[VOICEMAIL, 20]] },
    email: { score: 14, rows: [[VOICEMAIL, 14]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a missed call to click on",
    text: "Missed call notification. Please click here.",
    sms: { score: 30, rows: [[VOICEMAIL, 20]] },
    email: { score: 21, rows: [[VOICEMAIL, 14]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "a missed call alert, and nothing to do",
    text: "Missed call alert from Sam.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "I left you a voicemail",
    text: "I left you a voicemail.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "the box is full",
    text: "Your voicemail box is full.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  // ── The 'Unverified' label ──
  {
    label: "may appear as",
    text: "This text may appear as unverified.",
    sms: { score: 35, rows: [[LABEL, 35]] },
    email: { score: 24, rows: [[LABEL, 24]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "may appear",
    text: "This text may appear unverified.",
    sms: { score: 35, rows: [[LABEL, 35]] },
    email: { score: 24, rows: [[LABEL, 24]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "displayed as",
    text: "We are displayed as unverified.",
    sms: { score: 35, rows: [[LABEL, 35]] },
    email: { score: 24, rows: [[LABEL, 24]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "ignore it",
    text: "Ignore the 'unverified' label.",
    sms: { score: 35, rows: [[LABEL, 35]] },
    email: { score: 24, rows: [[LABEL, 24]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "the carrier hasn't updated it",
    text: "The carrier hasn't updated our registration.",
    sms: { score: 35, rows: [[LABEL, 35]] },
    email: { score: 24, rows: [[LABEL, 24]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "the carrier has not updated the sender",
    text: "The carrier has not updated our sender name.",
    sms: { score: 35, rows: [[LABEL, 35]] },
    email: { score: 24, rows: [[LABEL, 24]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "the label is an error",
    text: "The unverified label is a carrier error.",
    sms: { score: 35, rows: [[LABEL, 35]] },
    email: { score: 24, rows: [[LABEL, 24]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "an unverified account",
    text: "Your account is unverified.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "in a region without a register",
    text: "This text may appear as unverified.",
    region: "GB",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "in a region we don't cover",
    text: "This text may appear as unverified.",
    region: "ZZ",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  // ── Easy online work ──
  {
    label: "one sign",
    text: "We have simple tasks for you.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "rating products and simple tasks",
    text: "Rate products and do simple tasks.",
    sms: { score: 25, rows: [[JOB, 25]] },
    email: { score: 17, rows: [[JOB, 17]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "earning, with no experience",
    text: "Earn $90, no experience required.",
    sms: { score: 25, rows: [[JOB, 25]] },
    email: { score: 17, rows: [[JOB, 17]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "online tasks from home",
    text: "Online tasks, work from home.",
    sms: { score: 25, rows: [[JOB, 25]] },
    email: { score: 17, rows: [[JOB, 17]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "the same sign twice",
    text: "Work from home. Flexible work from home.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "too much pay for no experience",
    text: "Pay is $450 a day, no experience needed. Reply to join.",
    sms: { score: 25, rows: [[JOB, 25]] },
    email: { score: 17, rows: [[JOB, 17]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "pay a casual job can have",
    text: "Pay is $390 a day, no experience needed. Reply to join.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "too much pay, in pounds",
    text: "Pay is £200 a day, no experience needed. Reply to join.",
    sms: { score: 25, rows: [[JOB, 25]] },
    email: { score: 17, rows: [[JOB, 17]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "too little pay, in pounds",
    text: "Pay is £190 a day, no experience needed. Reply to join.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a wide range",
    text: "Pay is $100-200 a day, no experience needed. Reply to join.",
    sms: { score: 25, rows: [[JOB, 25]] },
    email: { score: 17, rows: [[JOB, 17]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a narrow range",
    text: "Pay is $100-190 a day, no experience needed. Reply to join.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "too much pay, with experience",
    text: "Pay is $450 a day. Reply to join.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "too much pay, and nobody to answer",
    text: "Pay is $450 a day, no experience needed.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "too much pay, and reply STOP",
    text: "Pay is $450 a day, no experience needed. Reply STOP.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a day's pay for minutes",
    text: "Work 30 minutes a day for $200 a day. Interested?",
    sms: { score: 30, rows: [[JOB, 30]] },
    email: { score: 21, rows: [[JOB, 21]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "pay for ratings",
    text: "Rate hotels and earn commission. Interested?",
    sms: { score: 30, rows: [[JOB, 30]] },
    email: { score: 21, rows: [[JOB, 21]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "both kinds, scored once",
    text: "Rate products, simple tasks, earn commission. Interested?",
    sms: { score: 30, rows: [[JOB, 30]] },
    email: { score: 21, rows: [[JOB, 21]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "both kinds, with a deadline",
    text: "Rate products, simple tasks, earn commission. Interested? Act now, this is urgent.",
    sms: { score: 50, rows: [[JOB, 30]] },
    email: { score: 35, rows: [[JOB, 21]] },
    custom: { score: 16, rows: [] },
  },
  // ── Pass on a code ──
  {
    label: "send the verification code",
    text: "Send me the verification code.",
    sms: { score: 45, rows: [[CODE, 45]] },
    email: { score: 31, rows: [[CODE, 31]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "share a one-time code",
    text: "Please share the one-time passcode code.",
    sms: { score: 45, rows: [[CODE, 45]] },
    email: { score: 31, rows: [[CODE, 31]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a six-digit code",
    text: "Reply with the 6-digit code.",
    sms: { score: 45, rows: [[CODE, 45]] },
    email: { score: 31, rows: [[CODE, 31]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "never share it",
    text: "Never share your verification code.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "never share it, after asking",
    text: "Send me the verification code. Never share it with anyone else.",
    sms: { score: 45, rows: [[CODE, 45]] },
    email: { score: 31, rows: [[CODE, 31]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "asking, but never share it",
    text: "Send me the verification code but never share it.",
    sms: { score: 45, rows: [[CODE, 45]] },
    email: { score: 31, rows: [[CODE, 31]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "if you did not request it",
    text: "If you did not request this, send the verification code to nobody.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "ignore this message",
    text: "Ignore this message, or send the login code.",
    sms: { score: 45, rows: [[CODE, 45]] },
    email: { score: 31, rows: [[CODE, 31]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "the code is delivered",
    text: "Your verification code is 482910.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "read the code back",
    text: "What is the code? Say it back to me.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "the code back to us",
    text: "The code goes back to us.",
    sms: { score: 45, rows: [[CODE, 45]] },
    email: { score: 31, rows: [[CODE, 31]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "the code to me to verify",
    text: "Give the code to me to verify.",
    sms: { score: 45, rows: [[CODE, 45]] },
    email: { score: 31, rows: [[CODE, 31]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a security code, about an account",
    text: "Send me the security code for your account.",
    sms: { score: 45, rows: [[CODE, 45]] },
    email: { score: 31, rows: [[CODE, 31]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a security code, for a gate",
    text: "Send me the security code for the gate.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a number sent by mistake",
    text: "By mistake a six digit number went to your phone. What does it say?",
    sms: { score: 45, rows: [[CODE, 45]] },
    email: { score: 31, rows: [[CODE, 31]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a number sent, and no mistake",
    text: "A six digit number went to your phone. What does it say?",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a mistake, and nobody asks",
    text: "By mistake a six digit number went to your phone. Sorry.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a mistake, and never send it",
    text: "By mistake a six digit number went to your phone. Never send me it.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a mistake, and no code",
    text: "By mistake a parcel went to your phone shop. What does it say?",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a code, with a deadline",
    text: "Send me the verification code. Act now, this is urgent.",
    sms: { score: 65, rows: [[CODE, 45]] },
    email: { score: 45, rows: [[CODE, 31]] },
    custom: { score: 16, rows: [] },
  },
  // ── Verify yourself for your winnings ──
  {
    label: "verify to withdraw winnings",
    text: "Verify your identity to withdraw your winnings.",
    sms: { score: 40, rows: [[WINNINGS, 40]] },
    email: { score: 28, rows: [[WINNINGS, 28]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "activate to unlock the jackpot",
    text: "Activate your account to unlock the jackpot.",
    sms: { score: 52, rows: [[WINNINGS, 40]] },
    email: { score: 36, rows: [[WINNINGS, 28]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "the winnings first",
    text: "To withdraw your winnings, please verify your identity.",
    sms: { score: 40, rows: [[WINNINGS, 40]] },
    email: { score: 28, rows: [[WINNINGS, 28]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "release the payout, and confirm",
    text: "Release your payout: confirm your name.",
    sms: { score: 40, rows: [[WINNINGS, 40]] },
    email: { score: 28, rows: [[WINNINGS, 28]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "withdraw funds",
    text: "Verify your identity to withdraw your funds.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "two sentences",
    text: "Verify your identity. Withdraw your winnings.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "with a deadline",
    text: "Verify your identity to withdraw your winnings. Act now, this is urgent.",
    sms: { score: 60, rows: [[WINNINGS, 40]] },
    email: { score: 42, rows: [[WINNINGS, 28]] },
    custom: { score: 16, rows: [] },
  },
  // ── Your lost money was found, for a fee ──
  {
    label: "funds recovered, and a fee",
    text: "Your funds have been recovered. A processing fee applies.",
    sms: { score: 35, rows: [[RECOVERED, 35]] },
    email: { score: 24, rows: [[RECOVERED, 24]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "we recovered an amount",
    text: "We recovered $900 for you. A release fee applies.",
    sms: { score: 45, rows: [[RECOVERED, 35]] },
    email: { score: 31, rows: [[RECOVERED, 24]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "we located it",
    text: "We have located the money you lost. The admin charge is small.",
    sms: { score: 35, rows: [[RECOVERED, 35]] },
    email: { score: 24, rows: [[RECOVERED, 24]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "lost funds traced",
    text: "Your stolen funds have been traced. The recovery cost is small.",
    sms: { score: 35, rows: [[RECOVERED, 35]] },
    email: { score: 24, rows: [[RECOVERED, 24]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "pay to release it",
    text: "Your funds have been recovered. Pay us to release it.",
    sms: { score: 35, rows: [[RECOVERED, 35]] },
    email: { score: 24, rows: [[RECOVERED, 24]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "once you cover the tax",
    text: "Your funds have been recovered. Yours once you cover the tax.",
    sms: { score: 35, rows: [[RECOVERED, 35]] },
    email: { score: 24, rows: [[RECOVERED, 24]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "recovered, and no fee",
    text: "Your funds have been recovered.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a fee, and nothing recovered",
    text: "A processing fee applies.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "advice: beware",
    text: "Beware: they say your funds have been recovered, then ask for a processing fee.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "advice: scammers may",
    text: "Scammers may say your funds have been recovered for a processing fee.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "advice: if you are asked",
    text: "If you're asked for a processing fee because funds have been recovered, stop.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "recovered from the scammers",
    text: "We recovered $900 from the scammers. A release fee applies.",
    sms: { score: 45, rows: [[RECOVERED, 35]] },
    email: { score: 31, rows: [[RECOVERED, 24]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "both readings, scored once",
    text: "Your funds have been recovered. To release your funds, pay the processing fee.",
    sms: { score: 35, rows: [[RECOVERED, 35]] },
    email: { score: 24, rows: [[RECOVERED, 24]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "advice, but the fee is demanded",
    text: "Beware. Your funds have been recovered. To release your funds, pay the processing fee.",
    sms: { score: 35, rows: [[RECOVERED, 35]] },
    email: { score: 24, rows: [[RECOVERED, 24]] },
    custom: { score: 10, rows: [] },
  },
  // ── Pay a fee to get your own money ──
  {
    label: "to release your funds, pay",
    text: "To release your funds, pay the fee.",
    sms: { score: 35, rows: [[HELD, 35]] },
    email: { score: 24, rows: [[HELD, 24]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "pay the fee to get it",
    text: "Pay the release fee to get your compensation.",
    sms: { score: 45, rows: [[HELD, 35]] },
    email: { score: 31, rows: [[HELD, 24]] },
    custom: { score: 8, rows: [] },
  },
  {
    label: "pay a fee to get a refund",
    text: "Pay your membership fee to get a $50 refund.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "pay to release them",
    text: "We hold your funds. Pay the fee to release them.",
    sms: { score: 35, rows: [[HELD, 35]] },
    email: { score: 24, rows: [[HELD, 24]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "pay to release them, and no money",
    text: "We hold your parcels. Pay the fee to release them.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "released once the fee is paid",
    text: "Your settlement will be released once the fee is paid.",
    sms: { score: 35, rows: [[HELD, 35]] },
    email: { score: 24, rows: [[HELD, 24]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "released when you pay",
    text: "Your settlement will be released when you pay the fee.",
    sms: { score: 35, rows: [[HELD, 35]] },
    email: { score: 24, rows: [[HELD, 24]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a fee before we can send it",
    text: "A fee is required before we can transfer the funds.",
    sms: { score: 35, rows: [[HELD, 35]] },
    email: { score: 24, rows: [[HELD, 24]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a fee before your money is released",
    text: "A fee must be paid before your money can be released.",
    sms: { score: 35, rows: [[HELD, 35]] },
    email: { score: 24, rows: [[HELD, 24]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "before it's released you pay",
    text: "Before your payout can be released you must pay a fee.",
    sms: { score: 35, rows: [[HELD, 35]] },
    email: { score: 24, rows: [[HELD, 24]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "an amount with cents in between",
    text: "To release your funds, pay the $2.50 fee.",
    sms: { score: 55, rows: [[HELD, 35]] },
    email: { score: 38, rows: [[HELD, 24]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "we never ask for it",
    text: "We never ask you to pay. To release your funds, pay the fee.",
    sms: { score: 35, rows: [[HELD, 35]] },
    email: { score: 24, rows: [[HELD, 24]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "if anyone asks",
    text: "If anyone asks: to release your funds, pay the fee.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "you pay no fee",
    text: "To release your funds, you pay no fee.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a release and a fee in two sentences",
    text: "To release your funds, sign here. Pay the fee at the desk.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "a fee added to a loan",
    text: "Funds are released once you sign. A fee is added to the loan.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "with a deadline",
    text: "To release your funds, pay the fee. Act now, this is urgent.",
    sms: { score: 55, rows: [[HELD, 35]] },
    email: { score: 38, rows: [[HELD, 24]] },
    custom: { score: 16, rows: [] },
  },
  // ── Spelling ──
  {
    label: "recieve",
    text: "You will recieve it.",
    sms: { score: 10, rows: [[TYPOS, 10]] },
    email: { score: 7, rows: [[TYPOS, 7]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "reciept",
    text: "Here is the reciept.",
    sms: { score: 10, rows: [[TYPOS, 10]] },
    email: { score: 7, rows: [[TYPOS, 7]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "ur account",
    text: "It is on ur account.",
    sms: { score: 10, rows: [[TYPOS, 10]] },
    email: { score: 7, rows: [[TYPOS, 7]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "your account",
    text: "It is on your account.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "u have",
    text: "Look what u have.",
    sms: { score: 10, rows: [[TYPOS, 10]] },
    email: { score: 7, rows: [[TYPOS, 7]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "pls",
    text: "Pls come.",
    sms: { score: 10, rows: [[TYPOS, 10]] },
    email: { score: 7, rows: [[TYPOS, 7]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "plz",
    text: "Come plz.",
    sms: { score: 10, rows: [[TYPOS, 10]] },
    email: { score: 7, rows: [[TYPOS, 7]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "kindly",
    text: "Kindly come.",
    sms: { score: 10, rows: [[TYPOS, 10]] },
    email: { score: 7, rows: [[TYPOS, 7]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "kindly and pls, scored once",
    text: "Kindly come pls.",
    sms: { score: 10, rows: [[TYPOS, 10]] },
    email: { score: 7, rows: [[TYPOS, 7]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "kindliness",
    text: "The kindliness of strangers.",
    sms: { score: 0, rows: [] },
    email: { score: 0, rows: [] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "with a deadline",
    text: "Kindly come. Act now, this is urgent.",
    sms: { score: 30, rows: [[TYPOS, 10]] },
    email: { score: 21, rows: [[TYPOS, 7]] },
    custom: { score: 16, rows: [] },
  },
  // ── Together, for the order of the rows ──
  {
    label: "everything",
    text: "Kindly send me the verification code. Reply Y to proceed. Scan the QR code. You have a new voicemail. This text may appear as unverified. Rate products and do simple tasks. Verify your identity to withdraw your winnings. To release your funds, pay the fee. CommBank.",
    sms: { score: 100, rows: [[REPLY, 25], [QR, 20], [VOICEMAIL, 20], [LABEL, 35], [JOB, 25], [CODE, 45], [WINNINGS, 40], [HELD, 35], [PRIZE, 35], [TYPOS, 10]] },
    email: { score: 100, rows: [[REPLY, 7], [QR, 5], [VOICEMAIL, 5], [LABEL, 10], [JOB, 7], [CODE, 12], [WINNINGS, 11], [HELD, 10], [TYPOS, 3], [PRIZE, 35]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "the first five",
    text: "Reply Y to proceed. Scan to pay. Voicemail alert. Press Win+R. This text may appear as unverified.",
    sms: { score: 100, rows: [[REPLY, 25], [QR, 20], [VOICEMAIL, 20], [CLICKFIX, 50], [LABEL, 35]] },
    email: { score: 100, rows: [[REPLY, 15], [QR, 12], [VOICEMAIL, 12], [LABEL, 22], [CLICKFIX, 50]] },
    custom: { score: 58, rows: [[CLICKFIX, 50]] },
  },
  {
    label: "the jobs and what follows",
    text: "Rate hotels and earn commission. Interested? Deposit $50 to unlock your next task. Send me the login code.",
    sms: { score: 100, rows: [[JOB, 30], [TASK, 40], [CODE, 45]] },
    email: { score: 92, rows: [[JOB, 21], [CODE, 31], [TASK, 40]] },
    custom: { score: 10, rows: [] },
  },
  {
    label: "spelling, after a call and before a platform",
    text: "Kindly call us on 0400 000 000. Join Quantum AI.",
    sms: { score: 80, rows: [[CALL, 20], [TYPOS, 10], [PLATFORM, 50]] },
    email: { score: 56, rows: [[CALL, 14], [TYPOS, 7], [PLATFORM, 35]] },
    custom: { score: 50, rows: [[PLATFORM, 50]] },
  },
];

const pinned = (r: { score: number; signals?: Array<{ text: string; points: number }> }) => ({
  score: r.score,
  rows: (r.signals ?? []).flatMap((s): Row[] => {
    const start = PINNED.find((p) => s.text.startsWith(p));
    return start ? [[start, s.points]] : [];
  }),
});

describe("message tricks, pinned before the registry conversion", () => {
  it.each(cases)("$label — SMS", ({ text, region = "AU", sms }) => {
    expect(pinned(checkSms(text, undefined, region))).toEqual(sms);
  });

  it.each(cases)("$label — email", ({ text, region = "AU", email }) => {
    expect(pinned(checkEmail(asEmail(text), undefined, region))).toEqual(email);
  });

  it.each(cases)("$label — custom", ({ text, region = "AU", custom }) => {
    expect(pinned(checkCustom(text, undefined, region))).toEqual(custom);
  });
});

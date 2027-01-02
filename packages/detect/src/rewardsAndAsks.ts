// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Which of the reward and request words in a message count.
//
// Finding a listed word is the easy half. "Claim" is a prize word and an
// insurance form, "free" is a giveaway and a Friday, and "never share your PIN"
// is a bank's own advice. The judgements are shared: a gift card is on both
// lists, and a payment app is on the request list and the brand list. So they
// are made here once, and the reward rule, the request rule, the brand rule and
// the veterans' benefit rule all read the same answer.
//
// Decides nothing about points: see `signals/rewardAndRequest`.

import { freeMeansAvailable, isEverydayMoneyTalk } from "./everydayMoney";
import type { RegionPack } from "./regions";
import { withoutWarnings } from "./signals/warnings";

/**
 * A clause that WARNS against sharing something, rather than asking for it.
 *
 * Exported because two rules need it: the verification-code harvest rule, and
 * the credential-warning filter below. Evaluated per clause by both — scoped to
 * the whole message it becomes a bypass, since appending one reassurance
 * sentence would disarm the signal ("Send me the code. Never share it with
 * anyone.").
 */
export const NEGATED_ASK =
  /\b(never|do\s?n'?o?t|don't|no\s+one|nobody|will\s+never|would\s+never)\b[^.!?]{0,40}\b(share|forward|send|give|disclose|reveal|ask|enter|type|provide)\b/i;

/**
 * Request phrases that name a secret so sensitive the ordinary consumer use of
 * the term is the warning never to share it. Anti-fraud advice from a wallet
 * vendor, an exchange or a bank uses the exact words a phishing message does,
 * so these are the entries where a negated clause has to suppress the hit.
 *
 * Deliberately narrow: "bank details" and "password" appear in plenty of
 * legitimate asks ("update your bank details in the portal"), so a negation
 * guard over the whole request list would weaken real signals. These three have
 * no legitimate ask at all.
 */
const CREDENTIAL_WARNING_TERMS = ["seed phrase", "recovery phrase", "verification code"];

/**
 * Entries that name a service rather than request something.
 *
 * Derived from the pack, not hardcoded: a word listed in BOTH requestWords and
 * authorityMentions is by definition the name of a body, so "asks for sensitive
 * info: mygov" is a false statement about a message that merely named it. The
 * two lists already carry that fact, and reading it beats maintaining a third
 * list — an AU-only constant here missed the US "social security", which scored
 * a genuine Social Security notice at 40/suspicious.
 *
 * The crypto entries are the exception the rule does not reach: "crypto" and
 * "bitcoin" name a subject rather than a body, so they are not in
 * authorityMentions but are equally not an ask.
 */
const SUBJECT_NOT_ASK = new Set(["crypto", "bitcoin"]);

function serviceNames(pack: Pick<RegionPack, "authorityMentions" | "requestWords">): Set<string> {
  const authorities = new Set(pack.authorityMentions.map((a) => a.toLowerCase()));
  return new Set([
    ...SUBJECT_NOT_ASK,
    ...pack.requestWords.filter((w) => authorities.has(w.toLowerCase())),
  ]);
}

// "claim" is a prize word in "claim your prize" and an ordinary noun in "your
// claim has been processed" — a Medicare or insurance claim, which is what the
// real sender writes. Dropped only as that noun, so the verb sense every reward
// lure uses still scores, and counted PER OCCURRENCE: a whole-text test let one
// appended sentence defuse a live lure, dropping "Congratulations! Claim your
// $1000 prize now. Your claim is ready." from 40 to 24.
//
// The compound-noun use ("benefits claim assistance", "claim status") needs the
// trailing noun to disambiguate — it is administrative vocabulary, and it scored
// +12 on ordinary VA correspondence, reaching 37/suspicious alongside the
// authority mention. A reward lure says "claim your prize", never "claim
// assistance".
const CLAIM_AS_NOUN =
  /\b(?:your|the|this|a|my|their|our)\s+claims?\b|\bclaims?\s+(?:has|have|was|were|is|are)\b|\bclaims?\s+(?:assistance|status|number|reference|form|history|decision|department|centre|center|processing|adjuster|handler|id)\b/gi;

function claimIsAlwaysNoun(text: string): boolean {
  const all = text.match(/\bclaims?\b/gi) ?? [];
  return all.length > 0 && all.length === (text.match(CLAIM_AS_NOUN) ?? []).length;
}

/**
 * The clauses `NEGATED_ASK` is asked about, one at a time.
 *
 * Split on coordinating conjunctions as well as sentence punctuation. On
 * punctuation alone, "Enter your seed phrase to restore access but never share
 * it with anyone" was ONE clause, so the trailing negation covered the ask and
 * the message scored 0/safe — the evasion this guard exists to prevent, just
 * without a full stop. Splitting here costs nothing: a genuine warning ("never
 * share your seed phrase or recovery phrase") keeps the negation and the term in
 * the same fragment.
 */
export const askClauses = (text: string): string[] =>
  text.split(/[.!?\n]+|\b(?:but|however|though|although|and then)\b/i);

/**
 * The credential words a message only warns about.
 *
 * A credential term inside a "never share your …" clause is anti-fraud advice,
 * not an ask. Ledger, exchanges and banks all publish exactly this wording, and
 * it scored 30/suspicious — flagging the warning that protects people is worse
 * than missing it, because it teaches them the verdict is noise. Evaluated per
 * clause, so a scam cannot buy the exemption by appending a reassurance sentence
 * to a real ask.
 */
function warnedTerms({ text, matches, hasDestination }: Message): Set<string> {
  const clauses = askClauses(text);
  // "Never share your PIN or password" is a bank's safety tip when the message
  // offers nowhere to go. With a link or a number it may be there to reassure.
  const terms = [...CREDENTIAL_WARNING_TERMS, ...(hasDestination ? [] : ["password", "pin"])];
  return new Set(
    terms.filter(
      (term) =>
        clauses.some((c) => NEGATED_ASK.test(c) && matches(c.toLowerCase(), term)) &&
        !clauses.some((c) => !NEGATED_ASK.test(c) && matches(c.toLowerCase(), term)),
    ),
  );
}

/**
 * Advice about a scam names what the scam asks for: "scammers ask you to move money to
 * a safe account", "we never ask for gift cards". Not a bare "scammers", which a lure
 * says as well.
 */
const DESCRIBES_A_SCAM =
  /\b(?:scammers?|fraudsters?|criminals) (?:\w+ ){0,2}(?:pretend|pose|say|claim|ask|tell|call|text|use|want|send|offer)\b|\b(?:will|would|we|they|officers?|agents?|banks?) never (?:\w+ ){0,2}(?:ask|call|text|e-?mail|message|demand|request|contact)\b/i;

/** A clause about not paying asks for nothing: "you never pay to claim it". */
const NOT_PAYING = /\b(?:never|not|don['’]?t|no need to|nothing to) (?:\w+ ){0,2}pay\b/i;
/** What a prize lure tells the reader to do, or hurries them with. */
const SOMETHING_TO_DO =
  /\b(?:claim|redeem|reply|replying|respond|call|ring|text|whatsapp|telegram|message|dm|click|tap|contact|visit|e-?mail|send|pay|transfer|verify|confirm|provide|register|details|fees?|charges?|tax|codes?|buy|purchase|please|need|(?:can|could|will|would) you|urgent|hurry|expires?)\b/i;
/** And how it says who won: "you have been selected", "you are a winner". */
const YOU_ARE_THE_WINNER =
  /\byou(?:['’](?:re|ve)| are| have| were) (?:\w+ ){0,4}(?:winners?|won|selected|chosen)\b|\byour (?:\w+ )?(?:number|name|email|entry|ticket)\b/i;
/** Or what for: $500 and up. A school raffle's prize is a hamper. */
const LARGE_SUM = /[$£€]\s?(?:[5-9]\d{2}|\d{1,3},\d{3}|\d{4,})\b|\bmillion\b/i;

/** The words for a win. The reward list also has investment offers, and no news has those. */
const WIN_WORDS = new Set([
  "won", "winner", "prize", "congratulations", "reward", "cash", "gift card", "voucher", "lucky",
  "jackpot", "claim", "unclaimed",
]);

/**
 * Whether prize words are only news: "you won the raffle, the hamper is at the front
 * desk". A prize lure needs the reader to do something, or at least a prize worth
 * asking about. Something "free" is an offer, unless the message is about not paying.
 */
const isPrizeNews = (text: string, words: readonly string[], hasDestination: boolean): boolean =>
  !hasDestination &&
  words.every((w) => WIN_WORDS.has(w) || (w === "free" && NOT_PAYING.test(text))) &&
  !YOU_ARE_THE_WINNER.test(text) &&
  !LARGE_SUM.test(text) &&
  !askClauses(text).some((clause) => !NOT_PAYING.test(clause) && SOMETHING_TO_DO.test(clause));

/** "Someone got in, I had to change my password": the writer's own, and no ask. */
const onlyTheirOwnPassword = (text: string): boolean =>
  (text.match(/\bpasswords?\b/gi) ?? []).length === (text.match(/\bmy passwords?\b/gi) ?? []).length;

interface Message {
  /** As submitted. */
  text: string;
  pack: RegionPack;
  /** The engine's shared pack-entry matcher. */
  matches: (text: string, entry: string) => boolean;
  /** Whether the message has a link, a site or a number to go to. */
  hasDestination: boolean;
  /**
   * Whether the message is news about the reader's own password. A function,
   * because it checks every link and is only asked when "password" is there.
   */
  isOwnPasswordNotice: () => boolean;
}

export interface RewardsAndAsks {
  /** Reward words that are about a reward. */
  rewards: readonly string[];
  /** Request words that ask the reader for something. */
  asks: readonly string[];
  /** Request words that only name a service or a subject. */
  services: readonly string[];
  /**
   * Payment apps friends would use, when this reads as friends talking. Naming
   * one is not a company claiming to write to the reader.
   */
  friendlyApps: ReadonlySet<string>;
}

export function readRewardsAndAsks(message: Message): RewardsAndAsks {
  const { pack, matches, hasDestination, isOwnPasswordNotice } = message;
  const everydayMoney = isEverydayMoneyTalk(message.text, hasDestination);
  // With a link or a number to go to, a warning may be there to reassure.
  const text = hasDestination ? message.text : withoutWarnings(message.text, DESCRIBES_A_SCAM);
  const lower = text.toLowerCase();

  const claimIsNoun = claimIsAlwaysNoun(text);
  const freeIsTime = everydayMoney && freeMeansAvailable(text);
  const mentioned = pack.rewardWords.filter(
    (w) =>
      matches(lower, w) &&
      !(w === "claim" && claimIsNoun) &&
      !(w === "free" && freeIsTime) &&
      // "Cash App" is a payment app, not cash on offer.
      !(w === "cash" && everydayMoney && !/\bcash\b(?! app\b)/i.test(text)),
  );

  // One word of news is still shown. It's the count that made it look like a lure.
  const prizeNews = mentioned.length > 1 && isPrizeNews(text, mentioned, hasDestination);
  const rewards = prizeNews ? mentioned.slice(0, 1) : mentioned;

  const warned = warnedTerms({ ...message, text });
  const ownPassword = !hasDestination && onlyTheirOwnPassword(text);
  const passwordIsNews = matches(lower, "password") && isOwnPasswordNotice();
  const requested = pack.requestWords.filter(
    (w) =>
      matches(lower, w) &&
      !warned.has(w) &&
      !((passwordIsNews || ownPassword) && w === "password") &&
      !(prizeNews && w === "gift card") &&
      // Between friends a gift card is a present, not a payment being demanded.
      !(everydayMoney && w === "gift card" && rewards.every((hit) => hit === "gift card")),
  );

  // A payment app is on both the request and the brand list. Between friends one
  // mention is one fact: "Interac e-Transfer" is not two asks.
  const friendlyApps = new Set(
    everydayMoney ? pack.requestWords.filter((w) => pack.brandMentions.substring.includes(w)) : [],
  );
  const firstApp = requested.find((w) => friendlyApps.has(w));

  // Service names are matched but not counted as an ask.
  //
  // "medicare", "mygov", "ato" sit in requestWords because naming one is part of
  // the impersonation, not because anything was asked for. The flag said "Asks
  // for sensitive info: mygov" about a message reading "you have a new myGov
  // message, sign in to read it" — a false statement about the text in front of
  // the reader, since every genuine myGov notification names myGov. They still
  // contribute via the authority-mention rule, which is where "this message is
  // about a government service" belongs.
  const names = serviceNames(pack);
  return {
    rewards,
    asks: requested.filter((w) => !names.has(w) && (!friendlyApps.has(w) || w === firstApp)),
    services: requested.filter((w) => names.has(w)),
    friendlyApps,
  };
}

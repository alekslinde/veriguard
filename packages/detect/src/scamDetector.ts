// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

import { parseEmailHeaders, analyseEmailIdentities, domainOf } from "./emailHeaders";
import { extractIdentifiers, normaliseForAnalysis, defang, refang, isDefanged, normaliseUnicode, hasMixedScriptHost, displayedHyphenCount, stripTrailingPunctuation, withScheme } from "./urlSanitizer";
import { extractBareHosts } from "./bareHost";
import { looksNonEnglish } from "./languageGuess";
import { stem } from "./stemGuess";
import { registrableLabel, registrableDomain, publicSuffix, isNationalCommercialSuffix } from "./publicSuffix";
import { findKeyboardTypo } from "./keyboardAdjacency";
import { BASE_SIGNALS } from "./regions/base";
import { BRAND_OWN_SITES, SQUAT_SPELLINGS } from "./regions/brandOwnSites";
import { detectType } from "./detectType";
import { claimsToBe } from "./senderClaim";
import { isOfficialHost, isOrganisationHost } from "./organisationHosts";
import { normaliseHost } from "./hostname";
import { unwrapSecurityLink } from "./linkWrappers";
import { linksStayWithSender, readsAsPasswordNotice } from "./passwordNotice";
import { analysePhone, type PhoneIntel } from "./phoneIntel";
import { isShortened, expandUrl, type ExpandFetch } from "./urlExpander";
import { resolveRegionPack, supportedRegions, DEFAULT_REGION, type RegionInput, type RegionCoverage, type RegionPack } from "./regions";
import { freeMeansAvailable, isEverydayMoneyTalk } from "./everydayMoney";
import { offersEasyMoneyJob } from "./jobOffer";
import { registryScore, type Channel, type SignalDef } from "./signalRegistry";
import { CLICKFIX_SIGNALS } from "./signals/clickfix";
import { FAMILY_IMPERSONATION_SIGNALS } from "./signals/familyImpersonation";
import { PHONE_SIGNALS, SPOOFING_POINTS, NOTHING_FOUND_POINTS } from "./signals/phone";
import { SETTLEMENT_REDIRECT_SIGNALS } from "./signals/settlementRedirect";
import { WALLET_UPDATE_SIGNALS } from "./signals/walletUpdate";
import { ENDORSEMENT_SIGNALS } from "./signals/endorsement";
import { FALSE_ALERT_SIGNALS } from "./signals/falseAlert";
import { ENROLMENT_HOST_SIGNALS } from "./signals/enrolmentHost";
import { SPLICED_WORDING_SIGNALS } from "./signals/splicedWording";
import { CALLBACK_SMS_SIGNALS, isTransactionCallback } from "./signals/callbackSms";
import { COERCION_SCRIPT_SIGNALS } from "./signals/coercionScripts";
import { INVESTMENT_TIP_SIGNALS } from "./signals/investmentTip";
import { UPFRONT_FEE_SIGNALS } from "./signals/upfrontFee";
import { PRESSURE_SCRIPT_SIGNALS } from "./signals/pressureScripts";
import { MESSAGING_HIJACK_SIGNALS } from "./signals/messagingHijack";
import { TASK_PAYMENT_SIGNALS } from "./signals/taskPayment";
// Re-exported rather than moved out of reach: each was already reachable
// through this module's subpath, and the conversion is meant to be
// observationally identical at the API boundary as well as in the scores. The
// ClickFix flags needed no such line because they were never exported.
export { SPLICED_WORDING_FLAG } from "./signals/splicedWording";
export { FAMILY_IMPERSONATION_FLAG } from "./signals/familyImpersonation";
// The anchor's two guards, now `messageBody.ts` for the reason the bare-host
// guard became its own module: a signal module cannot reach the entry point.
// Re-exported because the tests and one app-side caller import them from here.
// Both are re-exported and neither is imported: the family gate was the only
// caller of either, and it now reaches them through `anchorText`, which is where
// "the start of the message" is decided once for every rule that asks.
export { stripForwardingPrefix, bodyAfterHeaders } from "./messageBody";
import { bodyAfterHeaders } from "./messageBody";
import { KEYS_BY_POST_PHRASES, SCAM_COACHING_PHRASES, TRANSFER_SECRECY_PHRASES } from "./regions/base";
import type { CheckResult, HostLookup, Signal, SignalSource } from "./engineTypes";

// ScamType and CheckResult live in engineTypes.ts to break the import cycle
// with detectType (see the note there). Re-exported here so every existing
// consumer keeps importing them from the scorer.
export type { ScamType, CheckResult } from "./engineTypes";
export type { Signal, SignalSource } from "./engineTypes";
export type { PhoneIntel };

// ────────────────────────────────────────────────────────────────────────────
// Evidence collection
// ────────────────────────────────────────────────────────────────────────────
//
// Every checker below builds a Signals list rather than pushing to a bare
// string[] and mutating a separate score. The two were always meant to move
// together — a reason without its weight cannot explain a verdict — and keeping
// them in one call makes it impossible to add a reason and forget the points,
// or to change a weight and leave the wording describing the old one.
//
// `total()` is the pre-clamp sum. Clamping stays at the call sites that already
// did it, because the ceiling is part of each checker's policy, not of
// collection: see finalise(), which records the clamp as its own visible row.

/** What a deferred row becomes if something else scores. */
interface DeferredTerms {
  corroborated: string;
  points: number;
  /** The row still takes a channel discount once settled — see addDeferred. */
  discountable?: boolean;
}

/** A signal row plus, while scanning, its unresolved corroborated alternative. */
type PendingSignal = Signal & {
  deferred?: DeferredTerms & {
    /** A row that may not settle this one — see addDeferred. */
    notCorroboratedBy?: Readonly<Signal>;
  };
  /**
   * Set once a deferred row settles corroborated (see resolveDeferred). Its
   * weight already encodes "something else here confirmed this" — the exact
   * condition a channel-wide discount exists to be blind to, since that
   * discount is calibrated for keyword FREQUENCY, not for a row that is
   * already a verdict about the rest of the evidence. `merge` reads this to
   * carry the row through a sub-result discount at full weight instead of a
   * proportional share of it. Never cleared: unlike `deferred`, there is no
   * later pass this needs to survive into, only the one merge about to read it.
   */
  undiscountable?: boolean;
};

/**
 * Deferred rows a sub-result was still holding when it was scored, keyed by the
 * text the row carries while alone.
 *
 * The email path analyses the body by running the SMS checker over it and
 * merging the result. That inner pass settles its own deferred rows against its
 * own evidence, which is a narrower question than the one the rule is asking:
 * the sender and link rules have not run yet, so nothing they find can
 * corroborate anything the body deferred. An agency mention paired with a
 * mismatched sender domain — the single strongest corroboration available, and
 * the textbook shape of the scam — settled as "nothing else unusual" because
 * the only evidence contradicting that lived in a different collection.
 *
 * So an unsettled row rides out with the sub-result and is re-deferred into the
 * outer collection, which settles once, at the end, against all of the evidence.
 * Carried beside CheckResult rather than inside Signal because it is scanning
 * state, not a reader-facing row: it is meaningless by the time anything renders.
 */
const PENDING = new WeakMap<object, Map<string, DeferredTerms>>();

class Signals {
  private readonly list: PendingSignal[] = [];
  /** Filled by resolveDeferred; see unsettled(). */
  private readonly leftUnsettled = new Map<string, DeferredTerms>();

  /** Record one reason and the points it contributes. Returns the row, so a
   *  deferred row recorded later can name it as one that may not settle it
   *  (see addDeferred). */
  add(source: SignalSource, text: string, points = 0): Readonly<Signal> {
    const row: PendingSignal = { text, points, source };
    this.list.push(row);
    return row;
  }

  /**
   * Fold in a sub-result (the SMS pass over an email body, the header identity
   * check). Its reasons keep their own wording, and `discount` divides the
   * sub-total across them in proportion to what each contributed, so the rows
   * still sum to the weighted score the caller adds. A sub-result that carries
   * no signals of its own falls back to one row holding the whole amount.
   *
   * A row the sub-result resolved `undiscountable` (see resolveDeferred) is
   * carried at its full points regardless of `discount`: it already settled
   * as "something else here corroborated this", which is a verdict about the
   * rest of the evidence, not the keyword-frequency claim the discount is
   * calibrated against. Without this, a brand or agency mention that settled
   * corroborated inside the sub-pass shared the same 0.7x as everything else
   * it was merged with, even on a channel where the row that corroborated it
   * was itself restored to full weight afterwards (#469) — the two rows'
   * fates diverged although one is a direct restatement of the other.
   */
  merge(source: SignalSource, sub: { flags: string[]; signals?: Signal[]; score: number }, discount: number): number {
    const inner = sub.signals?.filter((x) => x.source !== "score") ?? [];
    // Rows the sub-result settled as uncorroborated only because its own pass
    // had nothing else to offer. Re-deferred here so the outer list decides.
    const carried = PENDING.get(sub as object);
    const undiscounted = inner.filter((x) => (x as PendingSignal).undiscountable);
    const discounted = inner.filter((x) => !(x as PendingSignal).undiscountable);
    const rawTotal = discounted.reduce((n, x) => n + x.points, 0);
    const fullPoints = undiscounted.reduce((n, x) => n + x.points, 0);
    if (inner.length && (rawTotal > 0 || fullPoints > 0)) {
      // The discount is calibrated against keyword FREQUENCY, so it applies
      // only to the discountable share — the undiscountable rows' points are
      // added on top, at full weight, rather than funded out of the same
      // capped budget. Funding them from inside `Math.floor(sub.score *
      // discount)` kept the email TOTAL pinned to the discounted figure
      // regardless of which rows carried it, so a corroborated brand or
      // agency mention could read at full weight on its own row while the
      // verdict it was meant to help carry still landed a tier low (#469).
      //
      // The discountable share's own BUDGET still has to come from the
      // sub-result's own clamped `sub.score`, not from the raw row sum —
      // `rawTotal` is pre-clamp and can run past 100 on its own (checkSms and
      // checkUrl both clamp with `Math.min(sig.total(), 100)`), and scaling
      // the discount off that uncapped figure silently undid the sub-result's
      // own ceiling on the way into the merged total.
      const discountableBudget = Math.max(0, sub.score - fullPoints);
      const toShare = Math.floor(discountableBudget * discount);
      const weighted = toShare + fullPoints;
      let handed = 0;
      let sharedSeen = 0;
      inner.forEach((x) => {
        if ((x as PendingSignal).undiscountable) {
          this.list.push({ text: x.text, points: x.points, source });
          return;
        }
        sharedSeen += 1;
        // Last discounted row takes the remainder so rounding never loses or
        // invents a point. `rawTotal` is guaranteed > 0 whenever `discounted`
        // is non-empty — resolveDeferred only marks a row `undiscountable`
        // when some OTHER, non-deferred row scored, and that row is itself a
        // member of `discounted` — but the guard costs nothing and this
        // invariant lives in a different function.
        const share = sharedSeen === discounted.length
          ? toShare - handed
          : rawTotal > 0 ? Math.round((x.points / rawTotal) * toShare) : 0;
        handed += share;
        this.list.push({ text: x.text, points: share, source });
      });
      return weighted;
    }
    // A sub-result with no per-signal weights of its own (no `signals`, or
    // every row filtered to "score"): its flags are the reasons, and there is
    // no row-level total to discount a share of, so this falls back to the
    // sub-result's own (already-clamped) score. `weighted` is the whole
    // contribution. The weight goes on the FIRST flag rather than on a row of
    // its own, because appending a separate scoring row printed every reason
    // twice — once at zero and once carrying the total — and the reader is
    // invited to check that the evidence adds up. A duplicate makes it
    // visibly not.
    const weighted = Math.floor(sub.score * discount);
    sub.flags.forEach((text, i) => {
      const pending = carried?.get(text);
      // A carried row keeps its deferred shape, so evidence found later in the
      // outer pass can still settle it. A discountable row takes its discount
      // here, the last point that knows it; the others ride at full weight.
      if (pending) {
        const points = pending.discountable ? Math.floor(pending.points * discount) : pending.points;
        this.list.push({ text, points: 0, source, deferred: { ...pending, points } });
      }
      else this.list.push({ text, points: i === 0 ? weighted : 0, source });
    });
    if (weighted !== 0 && sub.flags.length === 0) {
      // Nothing to attach the weight to, but it still has to be accounted for
      // or the rows stop summing to the score.
      this.list.push({ text: "Sub-check contribution", points: weighted, source });
    }
    return weighted;
  }

  /**
   * Record a row whose weight depends on whether anything ELSE scores.
   *
   * The authority-mention rule needs "is this corroborated", and asking mid-scan
   * answers a different question: whether corroboration happened to be found
   * *before* this point in the function. Signals added later — the call-back
   * prompt, foreign-authority, brand and crypto rules all run afterwards — could
   * not corroborate it, so "ATO: you owe a debt. Call back now on 1800 123 456"
   * reported "nothing else unusual in the message" while a call-back signal
   * scored 20 forty lines below.
   *
   * The row is placed now, so evidence keeps the order it was found in, and
   * resolved by resolveDeferred() once every rule has run.
   *
   * `notCorroboratedBy` names a row that is part of the same claim rather than
   * evidence about it, so it may not settle this one; every other row still
   * can. The brand mention passes the link row when that link is the brand's
   * own site — see pointsOnlyAtNamedBrand.
   *
   * `discountable` keeps the email discount on the settled row. A settled row
   * is exempt by default, because its weight is a verdict about the rest of the
   * evidence. A plain keyword row that is only waiting for company is not.
   */
  addDeferred(
    source: SignalSource,
    alone: string,
    corroborated: string,
    points: number,
    { notCorroboratedBy, discountable }: { notCorroboratedBy?: Readonly<Signal>; discountable?: boolean } = {},
  ): void {
    this.list.push({ text: alone, points: 0, source, deferred: { corroborated, points, notCorroboratedBy, discountable } });
  }

  /**
   * Settle every deferred row against the finished evidence list.
   *
   * "Corroborated" means some OTHER row scored — a deferred row cannot
   * corroborate itself, and two deferred rows cannot corroborate each other.
   * Nor can the row it names in `notCorroboratedBy`.
   */
  resolveDeferred(): void {
    // Taken before anything settles, so a row settled by this loop cannot
    // corroborate one after it.
    const independent = this.list.filter((s) => s.points > 0 && !s.deferred);
    for (const row of this.list) {
      if (!row.deferred) continue;
      const { corroborated, points, notCorroboratedBy, discountable } = row.deferred;
      if (independent.some((s) => s !== notCorroboratedBy)) {
        row.text = corroborated;
        row.points = points;
        // Corroborated by something else scoring, not by a keyword appearing
        // more than once — this row's weight is already a statement about the
        // rest of the evidence, which is what a channel-wide discount is
        // calibrated to be blind to. See `undiscountable` and merge().
        row.undiscountable = !discountable;
      } else {
        // Settled uncorroborated. Remember it against the text it settled
        // under, so a caller still gathering evidence can re-defer it into a
        // wider list — resolveDeferred runs from total(), which every checker
        // calls before its result is built, so this is the last point at which
        // the row's deferred shape still exists.
        //
        // Only the terms travel. The row they disregard belongs to this list;
        // the caller's list settles against rows of its own.
        this.leftUnsettled.set(row.text, { corroborated, points, discountable });
      }
      delete row.deferred;
    }
  }

  /**
   * Deferred rows that settled with nothing corroborating them in THIS pass.
   *
   * Populated by resolveDeferred and readable afterwards, because the score is
   * computed before the result is assembled and settling is what makes the
   * answer knowable. Empty whenever something else here scored, unless the
   * only row that did is one a deferred row disregards (see addDeferred).
   */
  unsettled(): Map<string, DeferredTerms> {
    return this.leftUnsettled;
  }

  /**
   * Pre-clamp sum of every contribution.
   *
   * Settles deferred rows first: their weight is a question about the finished
   * evidence list, and every caller reads the total exactly once, after all
   * rules have run. resolveDeferred is idempotent, so a second read is safe.
   */
  total(): number {
    this.resolveDeferred();
    return this.list.reduce((n, s) => n + s.points, 0);
  }

  get length(): number {
    return this.list.length;
  }

  /** Reader-facing sentences, in the order they were found. */
  texts(): string[] {
    return this.list.map((s) => s.text);
  }

  all(): Signal[] {
    return [...this.list];
  }

  /**
   * Close the list off at a final score, appending a "score" row whenever the
   * clamp actually bit. Without that row the evidence visibly fails to add up:
   * six signals totalling 130 above a headline reading 100 looks like a bug to
   * anyone who checks our arithmetic, and we invite them to.
   *
   * Only when the total *overshot*. A raw total below the score is not a clamp
   * — it is the shortener-expansion path, which carries both sides' rows as
   * pointless evidence and takes the worse of the two scores rather than their
   * sum. Treating that as a clamp produced "Signals total 0 — the score is
   * capped at 55", which is arithmetic nonsense in the one place we are asking
   * to be checked on our arithmetic.
   */
  finalise(score: number): Signal[] {
    const raw = this.total();
    if (raw > score) {
      this.list.push({
        text: `Signals total ${raw} — the score is capped at ${score}`,
        points: score - raw,
        source: "score",
      });
    }
    return this.all();
  }
}

// ────────────────────────────────────────────────────────────────────────────
// Signal lists
// ────────────────────────────────────────────────────────────────────────────
//
// Signals live in region packs (lib/regions/), not here. The scoring logic below
// is shared by every region; only the data it matches against changes.
//
// Every checker takes an optional region code and resolves its pack per call.
// Resolution is memoised and falls back to DEFAULT_REGION for anything
// unrecognised, so omitting the argument preserves the original AU behaviour.

/**
 * Inflectional endings tolerated after a long single-token entry. A closed set
 * of grammatical suffixes rather than "any letters", so a word can reach its
 * own inflections without wandering into a different word ("voucher" must not
 * reach "voucherless").
 */
const INFLECTION = "(?:s|es|ed|d|ing|ly)?";

/**
 * Entries this long or shorter get no inflection tolerance.
 *
 * Unconditional suffix tolerance undid the short-entry protection from the
 * other end: "pin" reached "pins", "free" reached "freed", "cash" reached
 * "cashed", and those stack — "The pins fell over and the cheque was cashed and
 * the prisoner freed" scored 39/suspicious on ordinary English. At four
 * characters and under every pack entry is a standalone word or identifier
 * (tfn, ppsn, nino, $500, 401k, ato, pin, free, cash) whose inflections are
 * meaningless or someone else's word; above it, entries are real words that
 * inflect ("urgent"/"urgently").
 */
const INFLECTION_MIN_LEN = 4;

/**
 * Substring match, tolerant of whitespace variation but WITHOUT word boundaries.
 *
 * For lists whose entries are meant to fire inside a longer token — brand names
 * in "amazonsupport.tk", an exchange in "coinspotsecure.com". mentions() refuses
 * exactly those, so routing these lists through it dropped a live lure from 20
 * to 0; includes() catches them but reintroduces the literal-single-space bug
 * for the multi-word entries (fakeInvestmentPlatforms is 8/8 multi-word). This
 * is the intersection: the words stay glued-matchable, the gaps between them
 * match any run of whitespace.
 */
export function containsLoose(text: string, entry: string): boolean {
  const needle = entry.toLowerCase();
  if (!/\s/.test(needle)) return text.includes(needle);
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(escaped.replace(/\s+/g, "\\s+"), "i").test(text);
}

/** The fraudulent investment platform `text` names, if any. `text` is lowercased. */
function namedFakePlatform(
  text: string,
  pack: Pick<RegionPack, "fakeInvestmentPlatforms" | "fakeInvestmentPlatformWords">,
): string | undefined {
  return (
    pack.fakeInvestmentPlatforms.find((p) => containsLoose(text, p)) ??
    pack.fakeInvestmentPlatformWords.find((p) => mentions(text, p))
  );
}

/**
 * Strip combining accents so an accented entry matches an unaccented paste.
 *
 * Pack entries are authored with correct diacritics ("agence nationale des
 * titres sécurisés", "pôle emploi", "autorité des marchés financiers"), but
 * the text a user pastes frequently has none: SMS gateways transliterate,
 * keyboards omit, and scammers write the plain form deliberately. Without
 * folding, those entries matched only the accented spelling — so FR's agency
 * names were unreachable from the most common way they are actually typed.
 *
 * Applied to BOTH sides, so it neither adds nor removes matches beyond the
 * accent dimension: "sécurisés" and "securises" become one key, and a word
 * that differs by an actual letter still fails.
 */
function foldAccents(value: string): string {
  return value.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/**
 * `foldAccents` for the message side of a match, remembering the last one.
 * The same message is matched against every entry in a pack, and on accented
 * text refolding it each time was most of the check: 100,000 characters of
 * "ã" took a second. Kept apart from the entry side, which changes every call.
 */
function foldMessage(text: string): string {
  if (text !== lastFoldedMessage.input) {
    lastFoldedMessage = { input: text, folded: foldAccents(text) };
  }
  return lastFoldedMessage.folded;
}
let lastFoldedMessage = { input: "", folded: "" };

/**
 * Match a pack entry against text: word boundaries for single tokens,
 * substring for multi-word phrases.
 *
 * Agency lists are plain string arrays with no substring/word split of their
 * own, and national agency acronyms are overwhelmingly three letters, so plain
 * `includes()` fires inside ordinary English: it flagged "your account is fine"
 * as government impersonation (NZ "acc" ⊂ "account"), and would read "message"
 * as the SSA and "security" as the SEC. Capping the protection by length left
 * the same failure one letter up — "claim" inside "unclaimed", "prize" inside
 * "prizewinning" — so "Unclaimed baggage goes to the storage room" reached
 * suspicious (24). **Length was never the distinction; token-ness is.** A
 * single token has boundaries to respect; a multi-word phrase is specific
 * enough that its own spaces do the work, and anchoring it would break the
 * punctuation-tolerant matching it relies on.
 *
 * Boundary matching is not exact matching, which is what makes it safe for the
 * domain and hyphen entries the packs are full of: \b sits at any non-word
 * character, so "medicare" still matches "medicare.gov.au" and "target" still
 * matches "target-shop". What it drops is letter-adjacent compounds ("garda"
 * no longer fires inside "gardai"), each already listed as its own entry.
 *
 * Structural rather than a curated list because the failure mode is mechanical:
 * any token collides eventually, and a new pack should inherit the protection
 * without anyone remembering to opt in.
 *
 * Exported so the pack guards in `__tests__` model matching with the engine's
 * own rule rather than a hand-copied mirror — three copies of this logic
 * drifted apart once already.
 */
export function mentions(text: string, entry: string): boolean {
  const needle = foldAccents(entry.toLowerCase());
  text = foldMessage(text);
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Multi-word phrases keep substring matching — their specificity is their
  // own protection, and \b would break matching across punctuation — but the
  // gap between the words is matched as \s+ rather than the literal single
  // space the entry happens to be written with.
  //
  // An includes() here made every phrase in the packs defeatable by any
  // whitespace variation: a doubled space, a tab, a hard wrap mid-phrase, or
  // the non-breaking space a mail client leaves behind when text is pasted out
  // of Word. That is ~65% of every region pack (2,917 of 4,493 entries), and it
  // failed silently — "Hi Mum, I dropped  my phone …" dropped from likely_scam
  // to safe with no flags at all, because the family-impersonation gate needs
  // its pretext phrase and had no other way to see one. Whitespace carries no
  // meaning inside a phrase, so nothing is given up by ignoring its shape.
  //
  // Only the separators are relaxed. The words themselves stay literal, and no
  // boundary is asserted at either end, so this matches exactly what
  // includes() did on well-formed input.
  if (/\s/.test(needle)) {
    return new RegExp(escaped.replace(/\s+/g, "\\s+"), "i").test(text);
  }
  // \b is a word-character boundary, so an entry that starts or ends with a
  // non-word character (".shop", "gov.au") has no boundary to anchor on there —
  // asserting one would never match. Anchor each side only where it applies.
  const left = /^\w/.test(needle) ? "\\b" : "";
  // The start is anchored hard but the end tolerates an inflection, because the
  // two directions fail differently. A collision is almost always a PREFIX
  // one — "claim" inside "unclaimed" and "reclaiming", "prize" inside
  // "prizewinning", "free" inside "freemoney.tk" — and anchoring the start
  // kills all of those. Refusing a trailing "-ly"/"-ing"/"-ed" instead throws
  // away real hits: "urgent" is listed, and "act urgently" is the same signal
  // in the same message. An exact-match rule measured that as a live
  // regression, dropping the "claim now at freemoney.tk urgently" evasion case
  // in bareHostname.test.ts from suspicious to safe.
  // Short entries get a hard right anchor: their inflections are other words.
  const suffix = needle.length > INFLECTION_MIN_LEN ? INFLECTION : "";
  const right = /\w$/.test(needle) ? `${suffix}\\b` : "";
  if (new RegExp(`${left}${escaped}${right}`, "i").test(text)) return true;

  // Stem fallback — a SECOND OPINION consulted only once the regex above has
  // already missed, never a replacement for it. INFLECTION covers six literal
  // suffixes; it cannot reach an irregular (pay/paid), a -y -> -ies swap
  // (verify/verifies) or consonant doubling (refer/referred), because none of
  // those is "strip a fixed suffix". See stemGuess.ts for why this is a small
  // hand-rolled stemmer rather than a general-purpose dependency.
  //
  // Gated on STEM_FALLBACK_ENABLED, on the entry being a single bare word (the
  // same shape the suffix allowance above requires — \w on both ends, above
  // INFLECTION_MIN_LEN, so short tokens like "pin" or "ato" are never run
  // through a stemmer that would conflate them with unrelated words), and on
  // English only — see looksNonEnglish's sibling note on why stemming any
  // other language risks the entropy trap the roadmap withdrew once already.
  if (STEM_FALLBACK_ENABLED && left === "\\b" && right !== "" && needle.length > INFLECTION_MIN_LEN) {
    const words = stemmedWordsOf(text);
    if (words) {
      const needleStem = stem(needle);
      for (const word of words) {
        if (word.length > INFLECTION_MIN_LEN && stem(word) === needleStem) return true;
      }
    }
  }
  return false;
}

/**
 * The stem fallback's per-text precomputation, cached the same way
 * foldMessage is above: this message is matched against every pack entry in
 * a run, and recomputing looksNonEnglish(text) plus the full word-stem list
 * on every single mentions() call that reaches this fallback was most of the
 * check on long input — a 100,000-character message re-tokenised and
 * re-stemmed once per entry made the fallback itself the quadratic cost it
 * exists to avoid becoming. Returns null for non-English text, so the
 * one-line gate at the call site is "do we have a word list" rather than a
 * separate flag that could drift from the list it is supposed to guard.
 */
function stemmedWordsOf(text: string): string[] | null {
  if (text !== lastStemmedWords.input) {
    const words = looksNonEnglish(text) ? null : text.match(/[a-z]+/gi);
    lastStemmedWords = { input: text, words };
  }
  return lastStemmedWords.words;
}
let lastStemmedWords: { input: string; words: string[] | null } = { input: "", words: null };

/**
 * Switches the stem fallback above on or off without touching mentions()'s
 * call sites — the single point the eval ratchet's flip list is read against
 * (see stemGuess.ts and the roadmap note on adopting it). Left as a runtime
 * flag rather than removed once adopted, so a future regression has a one-line
 * way to rule the fallback in or out of a bisection.
 */
const STEM_FALLBACK_ENABLED = true;

function mentionsAny(text: string, entries: string[]): boolean {
  return entries.some((entry) => mentions(text, entry));
}

// ── Short agency acronyms that are also ordinary words, matched on CASE ─────
//
// "sec", "ice", "sars", "police" are agency names and ordinary vocabulary at
// once, and mentions() is case-insensitive, so it matches "grab some ice" as
// readily as "ICE:". Dropping the entry loses the acronym-only lure ("SEC
// NOTICE: your brokerage account…"), the common SMS form; keeping it flags
// innocent text, and that flag then supplies the authority half of a composite.
//
// Case carries the distinction spelling cannot: these entries match only when
// the token is in caps AND the message is not itself mostly caps, the second
// condition being what stops "GRAB SOME ICE ON THE WAY HOME" reading as an
// agency. A narrow exception applying only to entries a pack marks as
// colliding. A scammer typing "sec notice" in lower case defeats this one
// signal — the accepted cost, since the alternative is a false accusation and a
// real lure's other signals do not depend on it.
const MOSTLY_CAPS_RATIO = 0.7;

function messageIsMostlyCaps(text: string): boolean {
  const letters = text.replace(/[^A-Za-z]/g, "");
  if (letters.length === 0) return false;
  const upper = letters.length - letters.replace(/[A-Z]/g, "").length;
  return upper / letters.length > MOSTLY_CAPS_RATIO;
}

/**
 * Whether `entry` appears in `text` in exactly the case the entry is authored
 * in. `text` must be the ORIGINAL-CASE message — a lowercased one never
 * matches.
 *
 * The entry's own spelling is the rule: "SEC" matches only "SEC", and a pack
 * wanting the title-case form of a romanised name lists "Yubin" as well. That
 * keeps the judgement in the pack, where the author knows whether a given
 * capitalisation also begins ordinary sentences — "Police" and "Revenue" do,
 * "Yubin" does not, and no property of the string itself distinguishes them.
 */
export function mentionsAsAcronym(text: string, entry: string): boolean {
  if (messageIsMostlyCaps(text)) return false;
  const folded = foldMessage(text);
  // An all-lower entry means "the caps form of this", so that authors do not
  // have to shout every acronym; any entry carrying a capital is taken
  // literally.
  const wanted = /[A-Z]/.test(entry) ? entry : entry.toUpperCase();
  const escaped = foldAccents(wanted).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}\\b`).test(folded);
}

/**
 * Whether `text` presents `entry` as the body speaking or calling, rather than
 * just containing its name.
 *
 * For a name shared with something ordinary in the same capitals, where neither
 * boundaries nor case can tell the two apart: CISA the agency and CISA the
 * auditor certification. "Certified with CISA." and "Agent Smith from CISA."
 * differ only in who the sentence says is talking, so that is what is matched:
 *
 * - a caller's title, up to three words of name, then "from", "with" or "at"
 * - "I'm from", "we are from", "calling from", "a call from", "on behalf of"
 * - "someone from X called", "X called me"
 * - "this is X", or "this is John Smith from X" but not "this is a certificate
 *   from X", unless a certification word follows
 * - "X agent", "X investigator", and "X alert:" as a heading
 *
 * A bare "X:" sender prefix is not matched: a study-group message opens the
 * same way. Every repeat is bounded, so a near-miss costs linear time.
 */
export function mentionsAsSpeaker(text: string, entry: string): boolean {
  const name = foldAccents(entry.toLowerCase()).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // Not the start of the agency's own hostname: "tips from cisa.gov".
  const x = `(?:the\\s{1,5})?${name}\\b(?!\\.[a-z0-9])`;
  const course = "(?:exam|cert|review|training|study|prep|course|class|week|chapter|member)";
  const reached = "(?:called|phoned|rang|contacted|texted|emailed|messaged)";
  return new RegExp(
    [
      `\\b(?:agent|officer|investigator|inspector|detective|director)\\s{1,5}(?:[a-z.'-]{1,20}\\s{1,5}){0,3}(?:from|with|at)\\s{1,5}${x}(?!\\s{1,5}${course})`,
      `\\b(?:i['’]?m|i am|we['’]?re|we are|calling|a call|on behalf)\\s{1,5}(?:from|with|of)\\s{1,5}${x}(?!\\s{1,5}${course})`,
      `\\bsomeone\\s{1,5}from\\s{1,5}${x}\\s{1,5}(?:${reached}|says|said|told|is)\\b`,
      `\\b${name}\\s{1,5}${reached}\\s{1,5}(?:me|you|us)\\b`,
      `\\b(?:this|my\\s{1,5}name)\\s{1,5}is\\s{1,5}(?!(?:an?|the|your|our|my)\\b)(?:[a-z.'-]{1,20}\\s{1,5}){1,3}(?:from|with|at)\\s{1,5}${x}(?!\\s{1,5}${course})`,
      `\\bthis\\s{1,5}is\\s{1,5}${x}(?!\\s{1,5}${course})`,
      `\\b${name}\\s{1,5}(?:agent|investigator)\\b`,
      `\\b${name}\\s{1,5}alert\\s{0,5}[:!]`,
    ].join("|"),
    "i",
  ).test(foldMessage(text));
}

/**
 * Score the ClickFix pair from the registry, on whichever channel is asking.
 *
 * One helper rather than a copy of the branch per entry point, which is the
 * change: the rule was scored at two call sites, in `checkSms` and
 * `checkCustom`, each carrying its own `if`/`else if` over the same predicates.
 * The variants' mutual exclusion — a lure naming both OSes scores once, not
 * twice — now comes from `clickfix.windows` declaring `supersedes`, resolved in
 * `registryScore`, instead of from the shape of an `else` a reader has to find
 * in two places and compare.
 *
 * Reads only `original`, so the context is this thin on purpose: the signals
 * declare what they consume and nothing here gets to hand them more.
 */
function addClickFixSignals(
  sig: Signals,
  text: string,
  pack: RegionPack,
  channel: Channel,
): void {
  // No `words`: these signals read `original` and nothing tokenises here, so
  // the field is left absent rather than filled with a plausible `[]`. See the
  // note on `Context.words`.
  for (const row of registryScore(
    { channel, pack, original: text, body: text.toLowerCase() },
    CLICKFIX_SIGNALS,
  )) {
    sig.add(row.source, row.text, row.points);
  }
}

/**
 * Drop the header lines whose URLs are list plumbing rather than an ask.
 *
 * These are the headers a bulk sender is expected to publish: the unsubscribe
 * endpoints, and the abuse-reporting address. A URL in one of them is the
 * sender offering a way OUT, which is the opposite of the thing the link rule
 * is looking for.
 *
 * Line-based, and only for the headers named. Continuation lines (a header
 * value wrapped onto following lines, which start with whitespace per RFC 5322)
 * go with their header — a List-Unsubscribe URL is long and wraps routinely, so
 * missing them would leave half the value behind. Scanning stops at the blank
 * line that ends the header block, so a body line beginning with whitespace is
 * never mistaken for a continuation.
 */
const LIST_MANAGEMENT_HEADER = /^(list-unsubscribe|list-unsubscribe-post|list-help|list-id|x-report-abuse|feedback-id|x-feedback-id)\s*:/i;

function stripListManagementHeaders(raw: string): string {
  const lines = raw.split(/\r?\n/);
  const out: string[] = [];
  let inHeaders = true;
  let dropping = false;

  for (const line of lines) {
    if (inHeaders && line.trim() === "") {
      inHeaders = false;
      dropping = false;
      out.push(line);
      continue;
    }
    if (!inHeaders) {
      out.push(line);
      continue;
    }
    const isContinuation = /^[ \t]/.test(line);
    if (isContinuation) {
      if (!dropping) out.push(line);
      continue;
    }
    dropping = LIST_MANAGEMENT_HEADER.test(line);
    if (!dropping) out.push(line);
  }
  return out.join("\n");
}

/** Entries matched, for the compounds that score on how many distinct hits. */
function mentionsCount(text: string, entries: string[]): number {
  return entries.filter((entry) => mentions(text, entry)).length;
}


/**
 * The MULTI-label suffixes on which a covered region's brands legitimately
 * register — `co.uk`, `com.au`, `co.nz`, `com.sg`.
 *
 * Consulted only for multi-label suffixes; single-label TLDs are exempt by
 * default, since that is where brands register worldwide and no list could
 * enumerate them (see the call site).
 *
 * The union across packs rather than a per-region lookup, because brands are
 * not confined to one country — `bankofireland.co.uk` is genuine, and `paypal`
 * is in all six full packs. What the union excludes is the case this exists
 * for: an open-registration foreign namespace like `.gov.co` or `.co.io`,
 * where a covered brand owning the label is evidence of a squat rather than of
 * ownership.
 *
 * Computed once. The packs are immutable, so this cannot go stale, and it keeps
 * the typosquat loop from rebuilding a set per URL.
 */
const BRAND_SUFFIXES: ReadonlySet<string> = new Set(
  supportedRegions().flatMap((code) => resolveRegionPack(code).brandSuffixes),
);

/** Suffixes whose registry vets who may register, in any pack. */
const VETTED_SUFFIXES: ReadonlySet<string> = new Set(
  supportedRegions().flatMap((code) =>
    resolveRegionPack(code).trustedHostSuffixes.map((s) => s.replace(/^\./, "")),
  ),
);

/**
 * For each brand, the suffixes of the packs that list it: where it trades, as
 * far as the packs know. "commbank" maps to Australia's endings only.
 */
const BRAND_HOME_SUFFIXES: ReadonlyMap<string, ReadonlySet<string>> = (() => {
  const homes = new Map<string, Set<string>>();
  for (const code of supportedRegions()) {
    const { typosquatBrands, brandSuffixes } = resolveRegionPack(code);
    for (const brand of [...typosquatBrands.substring, ...typosquatBrands.word]) {
      const home = homes.get(brand) ?? new Set<string>();
      for (const suffix of brandSuffixes) home.add(suffix);
      homes.set(brand, home);
    }
  }
  return homes;
})();

/**
 * The brands from the global floor, as a set for the ownership rule.
 *
 * These are the entries every pack inherits, so "is this brand global" cannot
 * be asked of the resolved pack — by then the two layers are unioned and
 * indistinguishable. Read from BASE_SIGNALS directly, which is the one place
 * that distinction survives.
 */
const GLOBAL_BRANDS: ReadonlySet<string> = new Set(BASE_SIGNALS.typosquatBrands);

/**
 * A query parameter carrying a whole second URL — the open-redirect shape.
 *
 * checkUrl scores it for hiding where the link goes, whatever is inside. What
 * is inside is judged separately: see linksInside.
 */
const NESTED_URL_PARAM = /[?&](url|u|redirect|dest|destination|target|continue|next)=https?(:|%3a)/i;

/** Where another address starts inside a link: a second scheme, or "next=//host". */
const ADDRESS_INSIDE = /(?=https?:[\\/])|(?<==)(?=[\\/]{2}[\w-])/i;

/** Where the reader came from, not where the link goes. */
const CAME_FROM_PARAM = /([?&](?:ref|referr?er|utm_\w{1,20})=)[^&#\s]*/gi;

/** Each hop may encode the address again. This many layers are read. */
const ENCODED_LAYERS = 3;

/** Most sites inside one link that are scored, from its front and its back. */
const MAX_SITES_INSIDE = 40;

/** The reader's own computer or private network, where a sign-in may return to. */
const isOwnNetwork = (hostname: string): boolean =>
  /^(?:0\.0\.0\.0|(?:127|10)(?:\.\d+){3}|(?:192\.168|169\.254|172\.(?:1[6-9]|2\d|3[01])|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))(?:\.\d+){2})$/.test(hostname);

/**
 * The addresses written inside a link, one per site: google.com/url?q=…, a
 * sign-in page's returnUrl, a mail tracker's /L0/https:%2F%2F….
 *
 * Looked for anywhere in the link rather than in a named parameter. Each site
 * names it differently, and a harmless address in front would hide the next.
 */
function linksInside(link: string): string[] {
  const bySite = new Map<string, string>();
  let text = link;
  for (let layer = 0; layer < ENCODED_LAYERS; layer++) {
    // The first piece is the link itself.
    for (const piece of text.replace(CAME_FROM_PARAM, "$1").split(ADDRESS_INSIDE).slice(1)) {
      const [written] = piece.split(/[&\s"'<>]/, 1);
      const address = /^h/i.test(written) ? written : `https:${written}`;
      try {
        const { hostname } = new URL(address);
        if (!isOwnNetwork(hostname)) bySite.set(hostname, address);
      } catch {
        // Not an address after all.
      }
    }
    // Decoded here because decodeURIComponent throws on one stray "%".
    const decoded = text.replace(/%([0-7][\da-f])/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
    if (decoded === text) break;
    text = decoded;
  }
  const found = [...bySite.values()];
  if (found.length <= MAX_SITES_INSIDE) return found;
  return [...found.slice(0, MAX_SITES_INSIDE / 2), ...found.slice(-MAX_SITES_INSIDE / 2)];
}

/**
 * Whether a link on somebody's own site hands the reader on to a stranger's.
 *
 * Most addresses inside a genuine link do not. Amazon's tracking links name
 * amazon.com, a myGov sign-in returns to the ATO, and "openid.ns" names a
 * standard. So it has to be an unlisted site, in a parameter that forwards or
 * worth a warning by itself. An address that is there but cannot be read is not
 * vouched for.
 */
function sendsElsewhere(url: URL, pack: RegionPack, blocklist?: HostLookup): boolean {
  const forwards = NESTED_URL_PARAM.test(url.search);
  const inside = linksInside(url.href);
  if (inside.length === 0) return forwards;
  const own = registrableDomain(url.hostname);
  const owner = ownerOf(url.href, pack);
  return inside
    .filter((link) => {
      const { hostname } = new URL(link);
      return registrableDomain(hostname) !== own && !isOrganisationHost(hostname, pack);
    })
    .some((link) => forwards || scoreSiteOf(link, owner, blocklist, pack.code).score >= INSIDE_WORTH_A_WARNING);
}

// ────────────────────────────────────────────────────────────────────────────
// URL checker
// ────────────────────────────────────────────────────────────────────────────

/** What a copy adds to a company's name: "paypal-secure-login.com". A bank's "securities" are its own. */
const LURE_IN_NAME =
  /log-?in|sign-?in|verif|secur(?!ities)|confirm|validat|unlock|updat|refund|rebate|claim|billing|payment(?!s|ech)|redeliver|suspend/;

/** What Anzac sites and streets are called. ANZ's own words, as in "anzaccards", are not here. */
const ANZAC =
  /anzac(?![a-z])|anzacs?(?=appeal|ave|biscuit|bridge|cent(?:enary|re)|cottage|cove|dawn|day|field|gallipoli|health|hill|history|hotel|house|legend|march|memorial|museum|parade|park|portal|reserve|ride|road|spirit|square|station|street|terrace|tour|trek|walk|weekend)/g;

/**
 * Words with a bank's name in them: purchasealerts.com scored 45 as a Chase
 * squat, and anzacday.org.au as an ANZ one. A second "chase" or "anz" in the
 * host still counts.
 */
function withoutLookalikeWords(host: string): string {
  const rest = host.replace(/(?:pur|steeple)chase/g, "");
  return LURE_IN_NAME.test(host) ? rest : rest.replace(ANZAC, "");
}

/**
 * A link as found in a message, made ready for `new URL()`: trimmed of the
 * punctuation it picked up from the prose around it, and given a scheme if it
 * has none.
 *
 * The trim happens here, where links are parsed, rather than at each regex
 * that extracts one, so every caller gets it. Left on, the punctuation parses
 * into the hostname. The "," of "…amazon.com.au, thanks" made the host
 * "www.amazon.com.au,", which Amazon does not own, so the brand read as
 * squatting it and a genuine link scored 45 as a lookalike. It hid evidence
 * too: "amazon-support.tk)" has no ".tk" top-level domain to score. See
 * stripTrailingPunctuation, which keeps a balanced ")".
 *
 * A link that is nothing but punctuation, after its scheme or without one, is
 * kept whole. "https://..." is a link someone elided, not "https://" and a
 * full stop, and trimmed to nothing it would fail to parse, which checkUrl
 * scores as a malformed link.
 */
function parseableLink(raw: string): string {
  const written = raw.trim();
  const trimmed = stripTrailingPunctuation(written);
  const link = trimmed === "" || trimmed.endsWith("://") ? written : trimmed;
  return withScheme(link);
}

/**
 * An address inside a link is judged by its site alone, and has to earn a
 * warning by itself. Plain http or the word "login" is not enough.
 */
const INSIDE_WORTH_A_WARNING = 30;

/** Survey, help-desk, careers and sign-in services. Each customer has a subdomain with its name. */
const CUSTOMER_PAGES = new Set([
  "freshdesk.com", "myworkdayjobs.com", "okta.com", "qualtrics.com", "service-now.com", "surveymonkey.com", "zendesk.com",
]);

/**
 * The site an address inside a link is on. `owner` is whose link it is: see
 * ownerOf. Their own name there is no sign of a copy, unless something else is
 * wrong with it too.
 *
 * An organisation can go by another name at a service it uses. Australia Post's
 * auspost.com.au leads to australiapost.zendesk.com.
 */
function scoreSiteOf(link: string, owner: string, blocklist?: HostLookup, region?: RegionInput): CheckResult {
  const host = normaliseHost(new URL(link).hostname);
  const site = `https://${host}/`;
  if (!owner || LURE_IN_NAME.test(registrableLabel(host))) return scoreLink(site, blocklist, region);
  const names = CUSTOMER_PAGES.has(registrableDomain(host)) ? [owner, host.split(".")[0]] : [owner];
  const nameless = scoreLink(site, blocklist, region, undefined, names);
  return nameless.score >= INSIDE_WORTH_A_WARNING ? scoreLink(site, blocklist, region) : nameless;
}

/**
 * The name a listed organisation's site goes by, or "". Its links lead to other
 * sites with that name: qantas.com to qantasloyalty.com, or to its own page at a
 * survey company.
 */
function ownerOf(link: string, pack: RegionPack): string {
  try {
    const host = normaliseHost(new URL(parseableLink(link)).hostname);
    return isOrganisationHost(host, pack) ? registrableLabel(host) : "";
  } catch {
    return "";
  }
}

/**
 * Score a link, and any address written inside it. The result is the worse of
 * the two, not their sum: a scam link sent through a real site's redirect is
 * exactly as bad as the scam link.
 */
export function checkUrl(
  raw: string,
  blocklist?: HostLookup,
  region?: RegionInput,
  /**
   * The URL as the user actually wrote it, before normaliseForAnalysis.
   *
   * Only the script-mixing check needs this. `new URL()` punycodes a non-ASCII
   * hostname on parse, so by the time a caller has normalised — which
   * analyzeContent does, and must, to close percent-encoding tricks — the
   * Cyrillic or Greek characters that make a homoglyph domain detectable are
   * gone, replaced by an all-ASCII "xn--" label.
   *
   * Optional so direct callers keep working: when omitted, `raw` is used, which
   * is correct for anyone who has not normalised first.
   */
  original?: string,
): CheckResult {
  const pack = resolveRegionPack(region);
  const outer = scoreLink(raw, blocklist, region, original);
  const address = unwrapSecurityLink(raw) ?? raw;
  const inside = linksInside(address);
  const owner = inside.length ? ownerOf(address, pack) : "";
  let worst: { link: string; result: CheckResult } | undefined;
  for (const link of inside) {
    const result = scoreSiteOf(link, owner, blocklist, region);
    if (!worst || result.score > worst.result.score) worst = { link, result };
  }
  if (!worst || worst.result.score < INSIDE_WORTH_A_WARNING || worst.result.score <= outer.score) return outer;

  // The inner rows keep their points, so the evidence still adds up to the score.
  const sig = new Signals();
  sig.add("link", `Has another address inside it, and may take you there: ${defang(worst.link).slice(0, 80)}`);
  for (const row of worst.result.signals ?? []) if (row.source !== "score") sig.add(row.source, row.text, row.points);
  for (const row of outer.signals ?? []) if (row.source !== "score") sig.add(row.source, row.text);
  return scoreToResult(worst.result.score, sig, "URL", pack.coverage, pack.reportingBody);
}

/** One link, without looking at any address inside it. */
function scoreLink(
  raw: string,
  blocklist?: HostLookup,
  region?: RegionInput,
  original?: string,
  /** Brands that may appear in the domain name: see scoreSiteOf. */
  own: readonly string[] = [],
): CheckResult {
  const PACK = resolveRegionPack(region);
  const {
    shortenerDomains: SCAM_DOMAINS,
    suspiciousTlds: SUSPICIOUS_TLDS,
    ipfsGateways: IPFS_GATEWAYS,
    suspiciousHosting: SUSPICIOUS_HOSTING,
    hostingScores: HOSTING_SCORES,
    legitDomains: LEGIT_AU_DOMAINS,
    typosquatBrands: TYPOSQUAT_BRANDS,
  } = PACK;
  const sig = new Signals();
  let urlObj: URL | null = null;

  // Everything below judges the real address, not the security service's.
  const unwrapped = unwrapSecurityLink(raw);
  const input = parseableLink(unwrapped ?? raw);
  const asWritten = unwrapped ?? original ?? raw;

  try {
    urlObj = new URL(input);
  } catch {
    // A positive detection, so coverage doesn't gate it — but carry the value
    // through so consumers can still see which pack ran.
    return {
      verdict: "suspicious",
      score: 60,
      flags: ["Couldn't parse this as a valid URL — dodgy already"],
      details: "The link format looks off. Legit sites don't usually send malformed URLs.",
      coverage: PACK.coverage,
    };
  }

  // Trailing root dot stripped here, at the one place every hostname check in
  // this function reads from, rather than at each caller. "evil.tk." is a valid
  // FQDN for the identical host, but it survives URL parsing into `hostname`
  // and defeats every `=== d` and `endsWith("." + d)` below.
  //
  // It cuts BOTH ways, which is why this belongs at the entry point and not in
  // one matcher: a scam on "evil-login.tk./x" evaded the suspicious-TLD check
  // (55 → 25), and a real "ato.gov.au./mytax" missed the legit-domain
  // allowlist. Callers that route through normaliseForAnalysis were already
  // covered; the ones that hand checkUrl a raw regex match were not, so the
  // protection depended on which path the string arrived by.
  const hostname = normaliseHost(urlObj.hostname);
  const fullUrl = input.toLowerCase();

  // Known-legitimate domains for this region — strong positive signal. Routed
  // through the coverage gate because the allowlist is itself regional: under
  // partial coverage the list is thin, so a miss here means "not on our short
  // list", not "not legitimate".
  //
  // Not when the link hands the reader on to a site that is not on the list.
  const isLegit = (host: string) => LEGIT_AU_DOMAINS.some((d) => host === d || host.endsWith("." + d));
  if (isLegit(hostname) && linksInside(input).every((link) => isLegit(new URL(link).hostname))) {
    return downgradeForCoverage(
      {
        verdict: "safe",
        score: 5,
        flags: [PACK.legitDomainFlag],
        details: PACK.legitDomainDetails,
        coverage: PACK.coverage,
      },
      PACK.coverage,
    );
  }

  // URLhaus live blocklist — hostname confirmed malicious by abuse.ch reporters
  if (blocklist?.has(hostname)) {
    sig.add("link", "This domain is on the URLhaus live malware/phishing blocklist — reported by security researchers as actively malicious", 70);
  }

  if (unwrapped) {
    sig.add("link", `Wrapped by an email security service — the real address is ${hostname}`);
  }
  addEnrolmentHostSignals(sig, hostname, PACK, "url");

  // Known URL shorteners
  if (SCAM_DOMAINS.some((d) => hostname === d || hostname.endsWith("." + d))) {
    sig.add("link", "URL shortener detected — hides the real destination", 40);
  }

  // Suspicious TLDs
  const tldMatch = SUSPICIOUS_TLDS.find((t) => hostname.endsWith(t));
  if (tldMatch) {
    sig.add("link", `Dodgy top-level domain (${tldMatch}) — commonly used by scammers`, 30);
  }

  // IP address instead of domain
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(hostname)) {
    sig.add("link", "IP address used instead of a domain name", 35);
  }

  // IPFS-hosted content (D9 / #56). Decentralised hosting that can't be taken
  // down — increasingly used for phishing. Match known public gateways by
  // hostname OR any host serving the /ipfs/<CID> path convention.
  if (IPFS_GATEWAYS.has(hostname) || /\/ipfs\/[A-Za-z0-9]{20,}/.test(urlObj.pathname)) {
    sig.add("link", "IPFS-hosted content — stored on a decentralised network that can't be taken down; increasingly used to host phishing pages", 40);
  }

  // Free-tier cloud dev platforms abused as phishing hosting (D1/D2 / #63).
  // These inherit a "trusted" reputation from the parent platform, so URL
  // filters wave them through. Match on the registrable suffix only.
  const hostingMatch = SUSPICIOUS_HOSTING.find((h) => hostname === h || hostname.endsWith("." + h));
  if (hostingMatch) {
    sig.add("link", `Hosted on ${hostingMatch} — a free developer platform frequently abused to host phishing pages because it inherits a trusted reputation`, HOSTING_SCORES[hostingMatch] ?? 35);
  }

  // Trusted-service redirect abuse (D16 / roadmap). A legitimate host whose
  // query string carries a full second URL is a classic open-redirect cloak.
  // Kept to a low score because legitimate tracking links do this too.
  const REDIRECT_HOSTS = ["lnkd.in", "cdn.ampproject.org"];
  const carriesNestedUrl = NESTED_URL_PARAM.test(urlObj.search);
  if (REDIRECT_HOSTS.some((h) => hostname === h || hostname.endsWith("." + h)) ||
      (hostname === "linkedin.com" || hostname.endsWith(".linkedin.com")) && urlObj.pathname.includes("/slink") ||
      // google.com/share.google?q=…, an unpublished form phishing kits route
      // through (Barracuda, 25 Nov 2026). Not the share.google host, which is
      // what the Google app produces whenever someone shares a page.
      (registrableLabel(hostname) === "google" && /^\/share\.google\/?$/i.test(urlObj.pathname)) ||
      carriesNestedUrl) {
    sig.add("link", "Trusted service used as a redirect — the real destination is hidden in the link and may be malicious", 15);
  }

  // Typosquatted brands for this region. Which brands get impersonated is the
  // most region-specific signal we have, so the lists come from the pack.
  //
  // Two exemptions, and the distinction matters:
  //
  //  1. Eligibility-restricted suffixes (`.gov.au`, `.gov.uk`, `.nhs.uk`) —
  //     the registry vets who may register, so a brand name is genuine.
  //     Deliberately NOT `.co.uk` or `.org.uk`: those are open registrations,
  //     and exempting them would whitelist the domains scammers actually buy.
  //  2. The brand *owns the registrable label* — `barclays.co.uk` and
  //     `tesco.com` are the real sites. Typosquats bolt the brand onto
  //     something else (`barclays-secure-verify.co.uk`, `login-tesco.com`), so
  //     the brand appears in the label without being it.
  //
  // Without (2), dropping `.co.uk` from the trusted list flagged 21 of 24 real
  // UK brand sites as likely_scam. Without (1) being narrow, the UK's most
  // common suffix silently disabled brand scoring altogether.
  const onTrustedSuffix = PACK.trustedHostSuffixes.some((s) => hostname.endsWith(s));
  if (!onTrustedSuffix && !isLegit(hostname) && !BRAND_OWN_SITES.has(registrableDomain(hostname))) {
    // The registrable label: the name the brand would own, ignoring subdomains
    // and the public suffix. "www.barclays.co.uk" → "barclays";
    // "barclays-secure.co.uk" → "barclays-secure"; "login.barclays.com.evil.top"
    // → "evil".
    //
    // Resolved against the Public Suffix List rather than a hand-kept set of
    // two-part suffixes. That set was explicitly scoped to "the ccTLDs the packs
    // actually cover", which is a rule that expires: with SG live at `minimal`,
    // "barclays.com.sg" computed its registrable label as "com", missed the
    // brand-owns-the-label exemption and scored 55/likely_scam — a false
    // positive on a real bank's own site.
    //
    // The PSL also keeps the defect the hand-written list was built to fix.
    // `.gov.co`, `.com.co` and `.co.io` are genuine public suffixes and are in
    // the list, so `chase.gov.co` still resolves to "chase.gov.co" rather than
    // letting the brand own the label and silently exempting itself.
    const registrable = registrableLabel(hostname);

    // Whether owning the registrable label proves ownership depends on the
    // SHAPE of the suffix, so this is a denylist, not an allowlist.
    //
    // Single-label (`.com`, `.de`, `.tv`) is where brands register worldwide,
    // so the exemption applies by default — there are more such TLDs than any
    // list could enumerate. Gating on a 45-entry union of the packs' own
    // suffixes inverted that and flagged 216 of 216 real sites in a sweep.
    // Multi-label is a national namespace where the country matters:
    // `barclays.co.uk` is Barclays, `barclays.gov.co` is a squat in Colombia's
    // government namespace, which is sold openly. The PSL cannot answer this
    // alone — `gov.co` is a genuine public suffix, so it correctly makes
    // "barclays" the registrable label and the squat would exempt itself.
    const suffix = publicSuffix(hostname);
    const onBrandSuffix = !suffix.includes(".") || BRAND_SUFFIXES.has(suffix);

    // A GLOBAL brand inverts the multi-label default, and has to.
    //
    // The pack union only reads correctly while every brand is authored in the
    // pack whose national suffixes it registers under, and the global floor is
    // exactly the set where that is false: no pack lists `.com.br`, `.co.jp` or
    // `.co.za`, so `paypal.com.br` and `amazon.co.za` were flagged — 96 such
    // flags across six brands and 18 national suffixes. Enumerating the world's
    // commercial namespaces is the "scoped to what we cover today" mistake the
    // PSL adoption already unpicked, and an attempt to enumerate the squat
    // namespaces instead shipped two regressions on contact. So
    // `isNationalCommercialSuffix` answers it from the PSL's own data.
    //
    // WIDENS rather than replaces, and must stay `||`: the two conditions ask
    // different questions, and a global brand owning its label is genuine if
    // either says so. As a ternary it discarded the pack union for those six
    // brands and scored `amazon.org.uk`, `paypal.me.uk` and `netflix.org.au`
    // 45/likely_scam where main scored 0/safe — nine of the 31 multi-label
    // suffixes the packs author sit outside the commercial set (`org.uk`,
    // `me.uk`, `asn.au`…). Widening cannot reopen the squats: those suffixes
    // are in no pack's `brandSuffixes` either.
    const knownForeignSite = PACK.brandForeignSites.includes(registrableDomain(hostname));
    const brandOwnsLabel = (brand: string) =>
      registrable === brand
      && !SQUAT_SPELLINGS.has(brand)
      && (onBrandSuffix || knownForeignSite
        || (GLOBAL_BRANDS.has(brand) && isNationalCommercialSuffix(suffix)));

    // Separator-delimited words within the registrable label, so "agl-billing"
    // yields ["agl","billing"] — that's how a short brand is matched without
    // colliding with "bagelshop".
    const labelWords = registrable.split(/[^a-z0-9]+/i).filter(Boolean);

    // "Impersonates X in the domain name" rather than "looks like it's
    // impersonating X": the reader is deciding whether to trust a link, and the
    // hedge invited them to weigh it up. Naming *where* the brand appears is
    // also the teachable part — the tell is the brand sitting somewhere other
    // than the registrable label, which is exactly what the check tests.
    for (const brand of TYPOSQUAT_BRANDS.substring) {
      // The brand owning the whole label is the real site, not a squat.
      if (withoutLookalikeWords(hostname).includes(brand) && !brandOwnsLabel(brand) && !own.includes(brand)) {
        sig.add("link", `Impersonates "${brand}" in the domain name — classic phishing move`, 45);
      }
    }
    for (const brand of TYPOSQUAT_BRANDS.word) {
      const alreadyScored = TYPOSQUAT_BRANDS.substring.some((b) => b.includes(brand) && hostname.includes(b));
      if (labelWords.includes(brand) && !brandOwnsLabel(brand) && !own.includes(brand) && !alreadyScored) {
        sig.add("link", `Impersonates "${brand}" in the domain name — classic phishing move`, 45);
      }
    }

    // The exact name of a brand, on the ending of a country no pack lists it in:
    // commbank.co.nz (#599). The exemption above has to let these through,
    // because the address alone cannot say whose site it is. Probed 2026-12-22,
    // 498 such names resolved: some were the brand (ebay.co.uk, jbhifi.co.nz),
    // some an unrelated business (hcf.co.uk is a financial adviser), and some
    // were for sale. So this asks the reader to check and accuses no one. At 15
    // a plain address stays safe, and one asking for a login reads suspicious.
    const foreignBrand = [...TYPOSQUAT_BRANDS.substring, ...TYPOSQUAT_BRANDS.word].find(
      (brand) => brand === registrable,
    );
    if (
      foreignBrand && suffix.includes(".") && brandOwnsLabel(foreignBrand)
      && !knownForeignSite && !GLOBAL_BRANDS.has(foreignBrand)
      && !VETTED_SUFFIXES.has(suffix) && !BRAND_HOME_SUFFIXES.get(foreignBrand)?.has(suffix)
    ) {
      sig.add(
        "link",
        `Uses the name "${foreignBrand}" with another country's ending (.${suffix}) — this could be its site there, an unrelated business or a copy. Compare it with the address you normally use before you sign in or pay.`,
        15,
      );
    }

    // ── Keyboard-adjacency typosquat ───────────────────────────────────────
    //
    // The rules above need the brand to APPEAR in the label; a squat that
    // misspells it ("payppal.com", "wsstpac.com") contains no brand string and
    // scored nothing. Structural by construction — it is about keystrokes, so
    // it needs no per-country research and improves every region including `ZZ`.
    //
    // Scored BELOW the substring rules (35 vs 45): a visible brand is
    // unambiguous, a near-miss is inference. Enough to reach `suspicious`
    // alone, not `likely_scam` without corroboration.
    //
    // Both brand lists feed this, unlike the rules above. The substring/word
    // split guards against a short brand matching inside a longer word ("nib"
    // in "nibble"), which cannot arise here — every candidate is within one
    // character of the brand, so the length floor rejects it first. Excluding
    // the word list was the first cut and dropped every brand listed only
    // there, so "startrackk.com" scored nothing. Verified across all packs: no
    // brand is a keyboard-typo of any other.
    const typo = findKeyboardTypo(registrable, [
      ...TYPOSQUAT_BRANDS.substring,
      ...TYPOSQUAT_BRANDS.word,
    ]);
    //
    // Suppress only where the SUBSTRING RULE ALREADY SCORED this brand, which
    // is NOT the same as whether the hostname contains it. Testing containment
    // (`!hostname.includes(typo)`) silently disabled the whole doubling shape,
    // since doubling leaves the brand intact ("startrackk" contains
    // "startrack"). It survived review because the worked example, "payppal",
    // doubles a letter mid-word and so happens not to contain "paypal".
    //
    // So this mirrors the two rules above exactly rather than approximating
    // them: `startrack` is a WORD brand the substring rule never looked at, so
    // a containment test suppressed a flag nothing had scored. A brand present
    // but exempt (owning the label, or on a trusted suffix) scored nothing to
    // double against — and is the real site, so must not be flagged here
    // either, which is what `brandOwnsLabel` separates.
    const scoredBySubstringRule =
      typo !== null
      && TYPOSQUAT_BRANDS.substring.includes(typo)
      && hostname.includes(typo)
      && !brandOwnsLabel(typo);
    const scoredByWordRule =
      typo !== null
      && TYPOSQUAT_BRANDS.word.includes(typo)
      && labelWords.includes(typo)
      && !brandOwnsLabel(typo);
    const isRealBrandSite = typo !== null && brandOwnsLabel(typo);

    if (typo && !scoredBySubstringRule && !scoredByWordRule && !isRealBrandSite) {
      sig.add(
        "link",
        `Domain is one mistyped letter away from "${typo}" — scammers register misspellings so a slip of the finger lands on their site instead`,
        35,
      );
    }
  }

  // ── Punycode / internationalised domain ──────────────────────────────────
  //
  // `new URL()` punycodes a non-ASCII hostname, so a homoglyph domain arrives
  // already encoded — "commbаnk.com" (Cyrillic а) becomes "xn--commbnk-6fg.com".
  // Two bugs before this block existed: nothing scored it (a Cyrillic lookalike
  // of a major bank scored 30, because urlSanitizer deliberately does not fold
  // homoglyphs to Latin and left the signal to the scorer), and the hyphen rule
  // counted hyphens in the ENCODED form, reporting "Heaps of hyphens in the
  // domain (3)" for a hostname displaying none. A false explanation on a real
  // detection is worse than a miss — the teaching layer is the product.
  //
  // An encoded label is NOT automatically an attack. "münchen.de" and a wholly
  // Japanese domain are ordinary internationalised names, and scoring them
  // suspicious would punish non-Latin scripts for being non-Latin — a false
  // positive aimed at people whose language is not English. What separates an
  // attack is MIXED SCRIPT WITHIN ONE LABEL, because a homoglyph only has value
  // if the rest of the word still reads as the brand being impersonated.
  //
  // Scored against the PRE-ENCODING hostname from the raw input: the encoded
  // form has no script information left in it.
  const punycodeLabels = hostname.split(".").filter((l) => l.startsWith("xn--"));
  const isPunycode = punycodeLabels.length > 0;
  if (isPunycode) {
    // Tested against `raw`, the untouched argument — `input` has already been
    // through normaliseForAnalysis, which punycodes the hostname and destroys
    // the script information this depends on. That mismatch was a real bug: the
    // rule worked when checkUrl was called directly and silently downgraded to
    // the benign-IDN branch on the analyzeContent path the app actually uses,
    // which is how it reached the metamorphic harness as a "homoglyph makes the
    // verdict WEAKER" violation rather than as a failing unit test.
    if (hasMixedScriptHost(asWritten)) {
      sig.add(
        "link",
        "Mixed-script web address — this domain combines ordinary letters with Cyrillic or Greek characters that look identical to them. This is how a fake address is made to read exactly like a real one",
        45,
      );
    } else {
      // A legitimate-looking IDN. Worth naming so the reader knows the address
      // is not plain ASCII, but not an accusation on its own.
      sig.add(
        "link",
        "Internationalised domain name — this address uses non-Latin characters. That is normal for many sites, but check it against the real one if you were not expecting it",
        10,
      );
    }
  }

  // Excessive hyphens (scam site hallmark)
  //
  // Counted on the PRE-ENCODING hostname. Punycode uses hyphens structurally,
  // so counting them in `hostname` invents hyphens the reader cannot see — that
  // is what put "Heaps of hyphens in the domain (3)" on hosts displaying none.
  //
  // Skipping the rule outright for internationalised hosts was the first fix
  // and was too blunt: it also discarded the REAL hyphens in
  // "münchen-bank-secure-login.de", so a single accented letter shed a signal
  // its plain-ASCII twin still scored. Counting on the original keeps the
  // artefact out without handing evaders a way to switch the rule off.
  const hyphens = isPunycode
    ? displayedHyphenCount(asWritten)
    : (hostname.match(/-/g) || []).length;
  if (hyphens >= 3) {
    sig.add("link", `Heaps of hyphens in the domain (${hyphens}) — scammers love this trick`, 20);
  }

  // HTTP not HTTPS
  if (urlObj.protocol === "http:") {
    sig.add("link", "No HTTPS — your data wouldn't be encrypted", 15);
  }

  // Very long URL
  if (input.length > 200) {
    sig.add("link", "Suspiciously long URL — often used to hide the real destination", 15);
  }

  // Weird subdomains depth
  const parts = hostname.split(".");
  if (parts.length > 5) {
    sig.add("link", "Too many subdomain levels — used to make fake URLs look legit", 20);
  }

  // Legit-looking patterns but suspicious
  if (fullUrl.includes("login") || fullUrl.includes("signin") || fullUrl.includes("verify") || fullUrl.includes("secure")) {
    sig.add("link", "Contains login/verify/secure keywords — common in phishing URLs", 10);
  }

  // AiTM (adversary-in-the-middle) phishing-kit path shape (D3 / #357 /
  // 2026-09-25 sweep). Tycoon 2FA, Mamba 2FA, EvilProxy, Sneaky 2FA and
  // Evilginx — the dominant 2026 phishing-as-a-service kits — all proxy a
  // Microsoft 365 or Google Workspace login page behind an "/oauth2/" or
  // "/openid/" path to relay MFA and steal the resulting session cookie. A
  // genuine OAuth2/OpenID endpoint lives on a small, known set of identity-
  // provider hosts; that same path shape on any other domain is the kit's
  // fingerprint, not a coincidence.
  //
  // Matched on the registrable domain, not a naive last-two-labels split — AU
  // and UK domains routinely have three-label public suffixes (.com.au,
  // .co.uk), which a naive split would misread as the "domain" and match
  // nothing. registrableDomain() already handles this correctly elsewhere in
  // this file (see the typosquat check above).
  //
  // Scored at +15, one point under the "suspicious" threshold (score >= 20 in
  // scoreToResult), so a lone hit stays "safe". That is a deliberate FP guard —
  // self-hosted OAuth2/OIDC servers (Ory Hydra, an Azure AD B2C custom domain)
  // legitimately use this path shape on a non-provider domain. It is not a full
  // guard: a self-hosted host whose URL also carries "login"/"verify"/"secure"
  // picks up the +10 keyword signal above and reaches "suspicious". Accepted —
  // a real kit URL almost always carries further signals (abused hosting, a
  // high-abuse TLD) and lands at likely_scam regardless.
  const KNOWN_OAUTH_HOSTS = new Set([
    "login.microsoftonline.com", "login.live.com", "login.windows.net",
    "account.microsoft.com", "accounts.google.com", "appleid.apple.com",
    "auth0.com", "okta.com", "login.okta.com",
  ]);
  if (/\/(oauth2|openid)\//i.test(urlObj.pathname)) {
    const registrable = registrableDomain(hostname);
    const isKnownOauthHost =
      KNOWN_OAUTH_HOSTS.has(hostname) ||
      (registrable !== "" && KNOWN_OAUTH_HOSTS.has(registrable));
    if (!isKnownOauthHost) {
      sig.add(
        "link",
        "OAuth2/OpenID login path on a domain that isn't a known identity provider — a hallmark of adversary-in-the-middle phishing kits that proxy Microsoft 365 or Google login pages to steal session cookies",
        15,
      );
    }
  }

  const score = Math.min(sig.total(), 100);
  return scoreToResult(score, sig, "URL", PACK.coverage, PACK.reportingBody);
}

// ────────────────────────────────────────────────────────────────────────────
// SMS checker
// ────────────────────────────────────────────────────────────────────────────

/**
 * A clause that WARNS against sharing something, rather than asking for it.
 *
 * Module-scoped because two rules need it: the verification-code harvest rule,
 * and the credential-warning filter on REQUEST_WORDS. Evaluated per clause by
 * both — scoped to the whole message it becomes a bypass, since appending one
 * reassurance sentence would disarm the signal ("Send me the code. Never share
 * it with anyone.").
 */
const NEGATED_ASK =
  /\b(never|do\s?n'?o?t|don't|no\s+one|nobody|will\s+never|would\s+never)\b[^.!?]{0,40}\b(share|forward|send|give|disclose|reveal|ask|enter|type|provide)\b/i;
const DISREGARD_NOTICE =
  /\b(if\s+you\s+did\s?n'?o?t\s+request|ignore\s+this\s+message)\b/i;

/**
 * Request phrases that name a secret so sensitive the ordinary consumer use of
 * the term is the warning never to share it. Anti-fraud advice from a wallet
 * vendor, an exchange or a bank uses the exact words a phishing message does,
 * so these are the entries where a negated clause has to suppress the hit.
 *
 * Deliberately narrow: "bank details" and "password" appear in plenty of
 * legitimate asks ("update your bank details in the portal"), so a negation
 * guard over the whole REQUEST_WORDS list would weaken real signals. These
 * three have no legitimate ask at all.
 */
const CREDENTIAL_WARNING_TERMS = ["seed phrase", "recovery phrase", "verification code"];

/**
 * "New Zealand" as organisations write it in a domain: New Zealand Post is at
 * nzpost.co.nz and New Zealand Couriers at nzcouriers.co.nz. Takes a name with
 * its spaces and hyphens already removed.
 */
const withShortCountry = (name: string) => name.replace("newzealand", "nz");

/**
 * Does an agency name plausibly identify this host?
 *
 * Organisations shorten their own names in domains, so a literal substring test
 * fails on exactly the cases that matter: "australia post" is auspost.com.au,
 * "an post" is anpost.com, "services australia" hosts Centrelink and Medicare.
 * Inferring identity from string overlap alone got the headline case wrong —
 * "Australia Post: track it at auspost.com.au" still scored 55.
 *
 * Three passes, cheapest first:
 *   · the whole normalised name appears in the host ("revenue" in revenue.ie)
 *   · the host contains an accepted abbreviation of a multi-word name
 *     ("auspost" from "australia post", "anpost" from "an post")
 *   · every word of the name appears in the host in order
 *     ("servicesaustralia" from "services australia")
 *
 * Deliberately no fuzzy or initialism matching: "ato" must not be satisfied by
 * an unrelated host that happens to contain those three letters.
 */
function authorityMatchesHost(authority: string, haystack: string): boolean {
  const words = authority.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (words.length === 0) return false;
  const full = words.join("");
  if (full.length < 3) return false;
  if (haystack.includes(full) || haystack.includes(withShortCountry(full))) return true;

  // Abbreviated compounds: keep the first word's leading syllable. "australia
  // post" → "auspost", "an post" → "anpost". Only tried for multi-word names,
  // where the shortening is a real naming convention rather than a guess.
  if (words.length > 1) {
    const rest = words.slice(1).join("");
    for (let n = 2; n <= Math.min(5, words[0].length); n++) {
      if (haystack.includes(words[0].slice(0, n) + rest)) return true;
    }
  }

  // All words present in order, allowing anything between them.
  let from = 0;
  for (const w of words) {
    const at = haystack.indexOf(w, from);
    if (at === -1) return false;
    from = at + w.length;
  }
  return true;
}

/**
 * Do all the links in this message point at the region's own allowlisted
 * agency/brand domains, or into its government estate?
 *
 * The companion to isOwnDomainSender for the case with no sender metadata to
 * trust: an SMS carries no verified sender, so the only checkable thing is
 * where the message actually sends you, and a link to the agency's real domain
 * is the one thing a phishing SMS cannot fake.
 *
 * Requires EVERY link to be allowlisted, not merely one — the standard evasion
 * pads a message with a legitimate link alongside the payload, so a `.some()`
 * test would hand attackers the exemption for free. Checks both allowlists:
 * consulting `legitDomains` alone left a real Australia Post tracking SMS
 * scoring 55, because `authorityOwnDomains` is where organisations whose real
 * mail comes from a non-government domain are listed.
 *
 * A host under one of the pack's `governmentHostSuffixes` counts too, with no
 * allowlist entry. Its registry admits government bodies only, so the link
 * cannot be faked either. The allowlist cannot enumerate those hosts. The US
 * one names no state or local domain, so a genuine California DMV text linking
 * dmv.ca.gov scored 40/suspicious, the same as a lookalike. Packs whose
 * allowlist carries the bare suffix ("gov.au", "gov.uk") already worked this
 * way. `minimal` packs, whose tier forbids an allowlist, could not.
 *
 * Matching is exact-or-subdomain, identical to checkUrl's allowlist branch, so
 * "revenue.ie.evil.tk" and "dmv.ca.gov.evil.tk" do not qualify. Returns false
 * when there are no links at all — "no links" is not "safe links".
 */
function allLinksOnLegitDomains(
  urls: string[] | null,
  pack: RegionPack,
  namedAuthorities: string[],
  blocklist?: HostLookup,
): boolean {
  if (!urls || urls.length === 0) return false;
  const allowed = [...pack.legitDomains, ...pack.authorityOwnDomains];
  return urls.every((u) => {
    let link: URL;
    try {
      // Read as checkUrl reads it, or "(https://my.gov.au)" fails the allowlist
      // on the host "my.gov.au)".
      link = new URL(parseableLink(unwrapSecurityLink(u) ?? u));
    } catch {
      return false;
    }
    // Trailing dot stripped for the same reason normaliseForAnalysis strips it:
    // "auspost.com.au." is a valid FQDN for the identical host, but it survives
    // URL parsing into `hostname` and defeats every comparison below. Left in,
    // it fails in the costly direction here — a real Australia Post tracking
    // SMS written with the root dot misses the allowlist and scores
    // 55/likely_scam, which is exactly the false positive this exemption exists
    // to prevent.
    //
    // The metamorphic host-trailing-dot relation caught THIS case, because a
    // false positive raises the worst card. It does not cover the mirror
    // direction — a dot dropping a suspicious-TLD flag lowers the message card
    // while the per-URL card (which normalises first) stays high, and the
    // harness scores the worst card. So that half is guarded by
    // urlTrailingDot.test.ts, not by the relation. Do not read a green
    // metamorphic run as coverage of the scam direction.
    const host = normaliseHost(link.hostname);
    const onAllowlist = allowed.some((d) => {
      const domain = d.toLowerCase();
      return host === domain || host.endsWith("." + domain);
    });
    // The government estate, matched the same exact-or-subdomain way. The
    // leading dot is normalised rather than trusted: matched raw, an entry
    // written as "gov.uk" would accept "fakegov.uk", which anyone can register.
    const inGovEstate = pack.governmentHostSuffixes.some((suffix) => {
      const estate = suffix.toLowerCase().replace(/^\./, "");
      return host === estate || host.endsWith("." + estate);
    });
    if (!onAllowlist && !inGovEstate) return false;

    // An allowlisted or government host that forwards to a stranger's is an
    // open redirect: the real destination is the parameter, not the host.
    // Honouring it here would let gov.ie/redirect?url=revenue-ie.top launder
    // the exemption.
    if (sendsElsewhere(link, pack, blocklist)) return false;

    // The link must not CONTRADICT any agency the message names in its prose.
    // Testing only "is this domain allowlisted" let an impersonation launder
    // through a link to an unrelated allowlisted domain — "ATO: your tax refund
    // is pending, log in at auspost.com.au/track" was cleared to safe.
    //
    // Phrased as "no conflict" rather than "must match" on purpose. A genuine
    // notification often names its sender nowhere but the link itself ("Track
    // your parcel at auspost.com.au"), and requiring a prose match would put
    // that straight back to 55 — the exact bug this exemption exists to fix.
    // So a message naming no authority in prose keeps the exemption; one that
    // names any has to point at one of them.
    //
    // EVERY named authority must be consistent with the link, not merely one.
    // A .some() here was the mirror of the padding evasion the links loop
    // guards against: appending the single word "AusPost." to an ATO
    // impersonation pointing at auspost.com.au dropped it from 55 to 15/safe.
    if (namedAuthorities.length === 0) return true;

    // Identity is compared against the whole host, not just the registrable
    // label. A bare public-suffix allowlist entry ("gov.ie", "gov.au") has an
    // empty label, which denied the exemption for the very domain the
    // no-link-sender flag tells the reader to use — a Revenue message linking
    // gov.ie scored 55 while advising "log in at gov.ie directly instead".
    //
    // A host inside the jurisdiction's own government estate satisfies ANY
    // agency the message names. gov.au and gov.ie host the whole estate, so an
    // agency's real link frequently lives on a domain that does not carry its
    // name at all — Centrelink and Medicare both live under
    // servicesaustralia.gov.au, Revenue publishes under gov.ie, and a county
    // sheriff publishes under the county's .gov domain. String matching cannot
    // bridge a parent agency relationship, and requiring one scored those
    // genuine messages 55 while the emitted flag told the reader to use the
    // very domain it flagged.
    //
    // The estate is the government-only suffixes, not every vetted registry.
    // isOwnDomainSender trusts a sender on any vetted suffix, `.ac.za`
    // included. That asks who may register there. This asks whether a link
    // is an agency's official channel, and a university page is not.
    if (inGovEstate) return true;

    const haystack = `${host}.${registrableLabel(host)}`.replace(/[^a-z0-9]/g, "");
    return namedAuthorities.every((a) => authorityMatchesHost(a, haystack));
  });
}

/**
 * Whether the text gives a number someone could dial.
 *
 * Region-agnostic, but a *dialable* number only. Three shapes: international
 * `+NN…`, a national trunk-prefixed `0…`, and non-geographic service ranges
 * that carry no trunk prefix (AU 1800/1300/13xx, US/CA 1-8xx). The previous
 * AU-only pattern meant the crypto-exchange callback composite could never fire
 * outside Australia.
 *
 * Deliberately no bare-digit-run alternative. A 10-14 digit sequence with no
 * dialing prefix is far more often an order number, reference or invoice ID —
 * "suspicious login on order 1234567890123, call support" satisfied the phone
 * half with no phone number present at all. The service-number branch is
 * prefix-anchored for the same reason: `1[38]00` and `1-8xx` are real dialing
 * patterns, not any digit string that happens to be long enough.
 *
 * Shared by that composite and pointsOnlyAtNamedBrand, so a number one of them
 * reads as dialable is one the other does too.
 */
function hasDialableNumber(text: string): boolean {
  return (
    /\+\d{1,3}[\s-]?(?:\d[\s-]?){6,14}\d/.test(text) ||
    /\b0\d(?:[\s-]?\d){7,10}\b/.test(text) ||
    /\b1[\s-]?(?:800|300|3\d{2}|8\d{2})(?:[\s-]?\d){5,8}\b/.test(text) ||
    /\b13[\s-]?\d{2}[\s-]?\d{2}\b/.test(text)
  );
}

/**
 * "Call us on the number on the back of your card" is what a bank should say and
 * no use to a scammer, so it is not a prompt to ring them. Not trusted when the
 * message gives a number as well.
 */
function withoutCardNumberAdvice(text: string): string {
  if (hasDialableNumber(text)) return text;
  return text.replace(
    /\bcall (?:us|now|back)\b[^.!?\n]{0,30}\bnumber (?:shown |printed )?on (?:the back of )?your (?:[a-z]{1,12} )?card\b/gi,
    " ",
  );
}

/** Most links a message is checked for. Newsletters repeat hosts, so those go first. */
const MAX_LINKS_CHECKED = 20;

/**
 * One link per host, cut where markup would end it. The first is kept exactly as
 * matched, malformed or not. Past the limit the last ones are kept too, so
 * padding the middle does not hide the end.
 */
function linksToCheck(urls: string[]): string[] {
  const byHost = new Map<string, string>([["", urls[0]]]);
  // A second link on a host seen already matters only if it forwards elsewhere.
  const forwarding: string[] = [];
  for (const raw of urls.slice(1)) {
    const link = raw.split(/["'<>]/, 1)[0];
    try {
      // A wrapper's host says nothing about which link this is.
      const url = new URL(unwrapSecurityLink(link) ?? link);
      if (!byHost.has(url.hostname)) byHost.set(url.hostname, link);
      else if (linksInside(link).length > 0) forwarding.push(link);
    } catch {
      // Markup debris, not a link.
    }
  }
  const links = [...byHost.values()];
  if (links.length <= MAX_LINKS_CHECKED) {
    return [...links, ...forwarding.slice(0, MAX_LINKS_CHECKED - links.length)];
  }
  return [...links.slice(0, MAX_LINKS_CHECKED / 2), ...links.slice(-MAX_LINKS_CHECKED / 2)];
}

/**
 * A job offer with pay no unskilled job has, no experience needed, and a reply
 * rather than an application.
 *
 * Agencies really do text "£110 a day, no experience needed, reply YES", so the
 * pay decides: 200 a day in pounds or euros, 400 in dollars, where casual work
 * can pay 250, or a range whose top is at least double its bottom.
 */
function offersUnrealisticPay(text: string): boolean {
  if (!/\bno (?:prior |previous )?(?:experience|skills?|qualifications?) (?:is |are )?(?:needed|required|necessary)\b/i.test(text)) return false;
  if (!/\b(?:reply|text(?: back)?|message|respond)\b(?! stop\b)|\bwhats ?app\b/i.test(text)) return false;
  const pay = /([£€$])\s?(\d{2,4})(?:\s?(?:-|–|to)\s?[£€$]?\s?(\d{2,4}))?\s?(?:(?:a|per|each|every)\s|\/\s?)?(?:day|daily)\b/gi;
  for (const [, currency, low, high] of text.matchAll(pay)) {
    const top = Number(high ?? low);
    if (top >= (currency === "$" ? 400 : 200) || (high && top >= 2 * Number(low))) return true;
  }
  return false;
}

/** The generic "ring us" prompt. */
const CALL_PROMPT = /call\s+(back|now|us|this number)/i;

/**
 * "Any questions? Call us on …": a number offered in case it is wanted.
 *
 * Questions and queries only. "Need help?" is left out, because it follows an
 * invented problem as readily as a real one. The lookahead turns an offer back
 * into a demand: a purpose ("to cancel", "to verify"), a hurry, a threat, or a
 * payment card to have ready. Ordinary help is none of these: opening hours,
 * "before we close", "before your visit", "before your account closes for the
 * move", "have your Medicare card handy". It reads past the full stops of a
 * number written "1.888.555.0147".
 */
const QUESTIONS_CALL_US =
  /\b(?:questions?|quer(?:y|ies)|enquiries)\b(?: about [^.?!\n]{1,40})?[?,:;.]? {0,2}(?:please )?call us\b(?!(?:[^.!?\n]|\.(?=\d)){0,80}\b(?:now|immediately|urgently|asap|today|within|(?:before|or) your account (?:is |gets |will be )?(?:clos|expir|block|suspend|lock|stop|cancel)\w*\b(?! (?:for (?:the|your) (?:\w{1,12} )?(?:move|switch|transfer)|at your request|as you|when you|once you)\b)|have your (?:(?:bank|credit|debit|payment)(?: or (?:credit|debit))? card|card (?:number|details)|16[- ]digit)|to (?!\d|(?:mon|tue|wed|thu|fri|sat|sun))[a-z]))/gi;

/**
 * Something routine of the reader's own has been arranged: "your redelivery is
 * booked", "your new card has been posted".
 *
 * Both halves are needed. On the verb alone, "disconnection is scheduled for
 * Friday" and "a login from Leeds is confirmed" were routine.
 *
 * A list of what qualifies rather than of what does not. Naming the alarming
 * claims instead let every unlisted one through: "HMRC: there is a warrant in
 * your name. Any questions call us on …" fell from 45 to 0. A notice missing
 * from this list keeps the score it always had.
 */
const ROUTINE_NOTICE =
  /\byour\b[^.!?\n]{0,40}\b(?:direct debit|appointment|booking|(?:re)?delivery|engineer|card|tariff|plan|policy|mail|redirection|statement|letter)\b[^.!?\n]{0,30}\b(?:(?:is|are|been|now)\s+(?:set up|booked|scheduled|rescheduled|arranged|confirmed|posted)|in the (?:mail|post)|(?:starts?|begins?)\s+(?:on\b|today|tomorrow|mon|tue|wed|thu|fri|sat|sun))/i;

/**
 * A reason to ring at once, which makes the number beside it the hook even in a
 * message that also reads as routine: "your order of $899 is confirmed" is the
 * callback lure without its disown clause. "Your direct debit" is not here, and
 * "a new direct debit" is: the first is what a genuine confirmation confirms,
 * the second is news to the reader.
 */
const REASON_TO_RING =
  /\b(?:charged|debited|placed|processed|authori[sz]ed|approved|purchased?|orders?|transactions?|subscriptions?|refund(?:ed)?|rebate|compensation|owed?|owing|overdue|unpaid|debt|arrears|penalty|fine|new (?:direct debit|standing order|payee|device|login)|payee|fraud|suspicious|unusual|warrant|arrest|court|police|legal|investigat(?:ed|ion)|hearing|cut off|cancel(?:led|lation)?)\b/i;

/** What can be arranged in someone's name. */
const ARRANGEMENT =
  "(?:account|agreement|appointment|booking|cancellation|card|change|code|contract|cover|debit|deliver(?:y|ies)|details?|device|e?sim|engineer|item|letter|loan|mail|order|password|payment|plan|policy|product|purchase|redeliver(?:y|ies)|redirection|refund|(?:auto-?)?renewal|replacement|request|reservation|reset|service|signator(?:y|ies)|statement|subscription|switch|tariff|transaction|transfer|upgrade|visit|withdrawal)s?";

/** Where such a sentence is a hook: it stops there, sends the reader to somebody, or alarms them. */
const HOOKS = String.raw`\b(?:(?: \w{1,12}){0,2}\s{0,3}(?:[.!?\n]|$)|[^.!?\n]{0,40}?\b(?:act fast|call|contact|get in touch|let us|phone|reply|report|respond|ring|speak|tell|at risk|block(?:ed)?|compromised|freeze|frozen|fraud\w*|hacked|misused|(?:cannot|can['’]?t|do(?:n['’]?t| not)|must not|never) (?:\w{1,12} )?(?:delete|disregard|ignore)|not (?:be )?safe|some(?:body|one)(?: else)? (?:could|has|is|may|might)|stolen|unauthori[sz]ed|unsafe)\b)`;

/**
 * "If you did not request this, tell us", "Didn't order it?", "You never made
 * this booking". Asked or supposed, never just said: "you did not make your
 * last payment" and "you did not ask for paper bills, so" are news of the
 * reader's own. And only as a hook: "if you did not request it, your GP
 * referred you" explains itself.
 */
const DISOWNED = (() => {
  const not = String.raw`(?:did(?:n['’]?t| not)|never) (?:\w{1,12} )?`;
  const ask = String.raw`(?:request|ask|order|appl(?:y|ied)|arrange|authori[sz]e|book|recogni[sz]e|submit(?:ted)?|sign(?:ed)? up)(?:e?d)?(?: for)?`;
  const made = "ma[kd]e";
  const stops = String.raw`\s{0,3}(?:[,.;:!?)–—\n]|- |$)`;
  const it = String.raw`(?:${ask}(?: (?:this|that|it|these|those|them|one|any of (?:this|these|it)|such an? \w{1,12})|(?=${stops}))|set (?:this|that|it) up|${made} (?:this|that|these|those))`;
  const thisThing = String.raw`(?:${ask}|${made}) (?:this|that|these|those) (?:\w{1,12} ){0,2}${ARRANGEMENT}`;
  const aThing = String.raw`(?:${ask} (?:the|your|an?|any)|${made} (?:the|an?|any)) (?:\w{1,12} ){0,2}${ARRANGEMENT}`;
  const sentenceEnds = String.raw`\s{0,3}(?:[.!?\n]|$)`;
  const supposed = String.raw`\bif (?:[^.!?\n]{0,40} )?you (?:[^.!?\n]{0,30} (?:and|but|or) )?${not}`;
  // "Never" has to be followed by a past tense: "Never request a code by text" is advice.
  const begins = String.raw`(?:^|[.!?\n])\s{0,3}(?!never (?!(?:\w{1,12} )?(?:\w{2,12}ed|made)\b))`;
  return [
    supposed + `(?:${it}|${aThing})` + HOOKS,
    supposed + String.raw`(?:(?:ask|request|apply)(?:ed)? to (?:change|close|move|reset|switch|transfer|update|withdraw)|(?:try to )?(?:sign|log)(?:ged|ed)? in)` + HOOKS,
    begins + not + it + stops,
    begins + "you " + not + it + sentenceEnds,
    begins + "(?:you )?" + not + thisThing + sentenceEnds,
    begins + "(?:you )?" + not + aThing + String.raw`\s?\?`,
  ].map((source) => new RegExp(source, "i"));
})();

/** The reader's own doing, said before or after it. */
const AS_YOU_ASKED = String.raw`(?:as (?:you(?:['’]ve| have)? )?(?:asked|requested|instructed)|your (?:\w{1,12} )?(?:instructions?|move|request)|redirect(?:ion|ed)|change of address|you(?:['’](?:re|ve)| are| have)? (?:just |recently )?mov(?:ed|ing))`;

/**
 * News of something the reader did not do: a sign-in, a card sent elsewhere, or
 * being asked whether it was them.
 *
 * Each has an everyday neighbour that must stay out. "Once you have logged in",
 * "logged in from the app", "a new address, as you asked", "your new address"
 * and "we did not book a time" are all in genuine notices.
 */
const NOT_YOUR_DOING = [
  /\b(?:an?|new|recent|another|failed) (?:sign|log)[- ]?in (?:to your account|from|on(?! our\b)|at|attempt|was)\b/i,
  /\b(?:someone|somebody)(?: else)? (?:has |have )?(?:just )?(?:signed|logged) in\b/i,
  /(?<!\b(?:once|when(?:ever)?|after|if|until|unless|while|sure|soon as) (?:you(?:['’](?:ve|re)| have| are)? )?)\b(?:signed|logged) in from\b(?! (?:your|our|the (?:\w{1,12} ){0,2}(?:app|page|portal|site|website))\b)/i,
  new RegExp(
    String.raw`(?<!\b${AS_YOU_ASKED}\b[^.!?\n]{0,60})\b(?:sent|posted|mailed|delivered) (?:it |them )?to (?:a (?:new|different)|another) (?:\w{1,12} )?address\b` +
      String.raw`(?![^.!?\n]{0,30}\b(?:you(?:['’]ve| have)? (?:added|asked|changed|chose|entered|gave|given|nominated|picked|provided|registered|requested|told|updated)|of your cho(?:ice|osing)|nearby|${AS_YOU_ASKED})\b)`,
    "i",
  ),
  /\bif (?:this|that|it) (?:was|is)(?:n['’]?t| not) you\b|\b(?:not|wasn['’]?t) you\?/i,
  ...DISOWNED,
  new RegExp(String.raw`\bdo(?:n['’]?t| not) recogni[sz]e (?:this|that|it|the (?:\w{1,12} ){0,2}(?:${ARRANGEMENT}|activity|(?:log|sign)[- ]?in))${HOOKS}`, "i"),
];

/** Being told to do nothing. "Do not ignore this" is the opposite. */
const NO_ACTION =
  String.raw`(?:(?<!\b(?:not|never|don['’]?t|can['’]?t|cannot) (?:afford to |just |simply )?)\b(?:ignore|disregard|delete)\b` +
  String.raw`|\bno (?:further )?action\b(?! (?:has|have|was|yet|will|may|can|could)\b)` +
  String.raw`|\bno (?:further |other )?(?:steps?|response|reply) (?:is |are )?(?:needed|required|necessary)\b` +
  String.raw`|\b(?:do(?:n['’]?t| not) (?:need|have) to|no need to|need(?:n['’]?t| not)) (?:do (?:anything|a thing)|take any (?:further )?action|reply|respond)\b` +
  String.raw`|\b(?:please|just|simply|can|need(?: to)?) do nothing\b` +
  String.raw`|\bnothing (?:else |more |further )?(?:(?:that )?you (?:need|have) |for you )?to do\b` +
  String.raw`|\bnothing (?:else |more |further )?(?:(?:is )?(?:needed|required)|(?:will |has )?changed?s?)\b|\bno (?:worries|problem)\b` +
  String.raw`|\b(?:reply|text) stop\b(?! (?:to (?:block|dispute|freeze|report|reverse|secure)|and)\b)|\bunsubscribe\b)`;

/** The rest of a clause, up to being told to ring or tell someone. */
const NOT_RINGING = String.raw`(?!\b(?:call|ring|phone|contact|tell|let)\b)[^.!?\n]`;

/**
 * "If you did not request this, please ignore this message" sends nobody to the
 * phone, whichever way round it is put. "If you did not request this, call us"
 * does.
 */
const NOTHING_TO_DO = new RegExp(
  [
    String.raw`\bif (?:you|this|that|it)\b(?:${NOT_RINGING}){0,60}?${NO_ACTION}`,
    String.raw`\b(?:did(?:n['’]?t| not)|never|not|wasn['’]?t) (?:${NOT_RINGING}){1,40}\?\s{0,2}(?:${NOT_RINGING}){0,30}?${NO_ACTION}`,
    // Stops at a second "if": "ignore this if it was you, if it wasn't …".
    String.raw`${NO_ACTION}(?:(?! - | if |[,;–—])${NOT_RINGING}){0,40} if (?:you|this|that|it)\b(?:(?! - | if |[,;–—])${NOT_RINGING}){0,50}`,
  ].join("|"),
  "gi",
);

/** An amount. "Pounds" needs three digits, because parcels are weighed in them. */
const AMOUNT =
  /[£$€]\s?\d|\b\d[\d,.]{0,12}\s?(?:[£$€](?!\w)|(?:(?:us|australian|canadian|nz) )?dollars\b|(?:euros?|quid|bucks|usd|aud|nzd|cad|gbp|eur)\b)|\b\d[\d,]{2,9}(?:\.\d{2})?\s?pounds\b|\b(?:usd|aud|nzd|cad|gbp|eur)\s?\d/i;

/** Money about to go. "Will leave your account on 3 January" is an ordinary notice. */
const MONEY_GOING =
  /\b(?:leav(?:e|es|ing)|(?:taken|deducted|withdrawn) from) your (?:\w{1,12} ){0,2}account (?:today|tonight|now|(?:with)?in (?:the next |an? )?(?:\d{1,2} )?(?:hours?|hrs?|minutes?|mins?))\b/i;

/** Both are reasons to ring too, except what a direct debit of the reader's own takes. */
const OWN_DIRECT_DEBIT = /\byour direct debit\b/i;

/**
 * Is every call prompt here only an offer to answer questions about something
 * routine?
 *
 * Such a number is ordinary on a bill or a booking, but the generic row scored
 * it 20, and that row then settled the sender's own name: "Royal Mail: your
 * redelivery is booked for Friday. For any queries call us on …" read as
 * likely_scam (65). Decides only whether the row waits for other evidence,
 * never whether it is recorded.
 */
function onlyOffersToAnswerQuestions(written: string): boolean {
  // Mail programs wrap a line at about 76 characters, wherever that falls.
  const text = written.replace(/ ?\r?\n(?=[a-z])/g, " ");
  return (
    ROUTINE_NOTICE.test(text) &&
    !REASON_TO_RING.test(text) &&
    !NOT_YOUR_DOING.some((news) => news.test(text.replace(NOTHING_TO_DO, " "))) &&
    (OWN_DIRECT_DEBIT.test(text) || !(AMOUNT.test(text) || MONEY_GOING.test(text))) &&
    !CALL_PROMPT.test(text.replace(QUESTIONS_CALL_US, " "))
  );
}

/**
 * Does the message point only at the own site of the brand it names?
 *
 * The brand twin of allLinksOnLegitDomains. A brand mention is deferred because
 * naming the brand is what a genuine message from it does — and linking to the
 * brand's own site is the same kind of fact, so that link must not be what
 * settles the row. It was: "Amazon: your order has shipped. Track it at
 * https://www.amazon.com.au/orders" scored 35/suspicious on that link alone,
 * under a flag advising "not via any link in this message".
 *
 * The agency helper's rules are kept where they carry over: EVERY link must
 * qualify (the padding evasion), an open redirect does not, and the link must
 * not contradict a brand the prose names — "DoorDash: … at
 * https://www.amazon.com.au/…" keeps scoring, while a message that names its
 * brand nowhere but the link keeps the exemption, as genuine notifications do.
 *
 * "Own site" is the `ownDomain` guard's rule — the brand must END the host,
 * subdomains and two-part suffixes allowed — asked of the Public Suffix List
 * rather than a regex, with the suffix held to the region's `brandSuffixes`.
 * Both are stricter than that guard on purpose. The guard decides whether a
 * hostname earns +20; this withholds a link's corroboration, so a wrong yes
 * reads a lure as safe. Its regex accepts any one or two labels after the brand
 * as a suffix, so "amazon.tk" and "amazon.evil.tk" both pass it, and the first
 * scored 35 with nothing but its link holding it there.
 *
 * Two conditions have no counterpart in the agency helper, whose exemption
 * drops its row outright rather than withdrawing one source of corroboration:
 *
 *   · Bare hosts and email addresses count as links. The hostname rule tests
 *     the whole message, so one own-site host anywhere disarms it for every
 *     other: "… https://www.amazon.com.au/orders or email
 *     support@amazon-help.tk" was held at 35 by its link alone.
 *   · No phone number. The callback composite stands down for any message
 *     with a link, so the link was also what held "If this wasn't you, call
 *     1800 123 456 to cancel" at 35. A real site vouches for nothing about a
 *     number.
 *
 * `prose` is the lowercased message with its schemed links removed — the text
 * the agency rule reads names from, for its reason: a link's own hostname must
 * not be what proves the message names that brand.
 */
function pointsOnlyAtNamedBrand(
  text: string,
  prose: string,
  urls: string[],
  pack: RegionPack,
): boolean {
  const rest = text.replace(/https?:\/\/\S+/gi, " ");
  if (urls.length === 0 || hasDialableNumber(rest)) return false;

  // Entries as the registrable label they would own: "uber eats" is ubereats.
  const asLabel = (brand: string) => brand.toLowerCase().replace(/\s+/g, "");
  const { substring, word } = pack.brandMentions;
  const brands = new Set([...substring, ...word].map(asLabel));
  const named = [
    ...substring.filter((b) => containsLoose(prose, b)),
    ...word.filter((b) => new RegExp(`\\b${b}\\b`, "i").test(prose)),
  ].map(asLabel);

  // Anchored at a token start, as stripUrlOwnedText anchors the same shape, so
  // a long run with no "@" in it is scanned once rather than from every offset.
  const emailDomains = [...rest.matchAll(/(?<!\S)\S+@(\S+)/g)].map((m) => m[1]);

  return [...urls, ...extractBareHosts(text, pack.suspiciousTlds), ...emailDomains].every((raw) => {
    const token = stripTrailingPunctuation(raw.trim());
    let link: URL;
    try {
      link = new URL(withScheme(unwrapSecurityLink(token) ?? token));
    } catch {
      return false;
    }
    if (sendsElsewhere(link, pack)) return false;

    // Root dot stripped, as allLinksOnLegitDomains does and for its reason.
    const host = normaliseHost(link.hostname);
    const owner = registrableLabel(host);
    const ownSite =
      BRAND_OWN_SITES.has(registrableDomain(host)) ||
      (brands.has(owner) && pack.brandSuffixes.includes(publicSuffix(host)));
    if (!ownSite) return false;

    // A name in the prose agrees with the site if it IS the owner, or a shorter
    // alias inside it — "nbn" for nbnco.com.au. Under three characters only the
    // exact label counts, the floor authorityMatchesHost keeps: "ee" is EE's
    // own label, not something to go looking for inside another brand's.
    // Hyphens are ignored for this comparison only: "Netaporter" in prose is
    // net-a-porter.com. The owner check above stays literal, or amaz-on.com
    // would pass as Amazon's own site.
    const bare = (label: string) => withShortCountry(label.replace(/-/g, ""));
    return named.every(
      (n) => n === owner || (n.length >= 3 && bare(owner).includes(bare(n))),
    );
  });
}

/**
 * Whether an email genuinely came from the organisation it talks about.
 *
 * The impersonation signals catch a message that NAMES an agency while arriving
 * from somewhere else. When the sender is the agency's own domain that premise
 * fails, and the advice ("verify via official channels") is wrong for mail that
 * arrived through one.
 *
 * Deliberately strict, because a false positive here means a real scam scores
 * lower: email only (an SMS "From" is trivially spoofed, so the reasoning does
 * not transfer); the domain must equal an allowlisted domain or be a subdomain
 * of one (`track.auspost.com.au` qualifies, `auspost.com.au.evil.tk` and
 * `notauspost.com.au` do not); and it consults the region's own allowlists only,
 * so an unrecognised domain is untrusted rather than assumed fine.
 *
 * NOT a claim that the sender is authentic — nothing here verifies SPF or DKIM,
 * and a spoofed From would pass. That is why it only ever suppresses a signal
 * that would otherwise misfire and never lowers a score by itself; header-based
 * spoofing is caught separately by analyseEmailIdentities.
 */
function isOwnDomainSender(
  channel: "sms" | "email",
  senderDomain: string | undefined,
  pack: Pick<RegionPack, "authorityOwnDomains" | "legitDomains" | "trustedHostSuffixes">,
): boolean {
  if (channel !== "email" || !senderDomain) return false;
  return isOfficialHost(senderDomain, pack);
}

/**
 * An email from a listed organisation's own domain, linking only to the brand it
 * names. Genuine receipts scored 30 for naming their own shop and linking to it.
 *
 * Both halves are needed. The From line can be forged, and anyone can link to
 * the real site. Forging both leaves the reader on the real site.
 */
function isBrandsOwnEmail(text: string, pack: RegionPack): boolean {
  const { fromAddress, fromDisplay, subject } = parseEmailHeaders(text);
  if (!fromAddress || !isOrganisationHost(domainOf(fromAddress), pack)) return false;
  // The body only: the reader's own address in "To:" is not a link.
  const body = bodyAfterHeaders(text);
  const prose = `${fromDisplay} ${subject} ${body}`.toLowerCase().replace(/https?:\/\/\S+/gi, " ");
  return pointsOnlyAtNamedBrand(body, prose, body.match(/https?:\/\/\S+/gi) ?? [], pack);
}

/**
 * Whether "password" is news about the reader's own account, not a request.
 *
 * An email's links must stay on the sender's domain, or on the brand's when the
 * sender is a listed organisation. A text has no sender to check, so its links
 * must all go to the brand's own site.
 */
function isOwnPasswordNotice(
  text: string,
  channel: "sms" | "email",
  blocklist?: HostLookup,
  region?: RegionInput,
): boolean {
  const pack = resolveRegionPack(region);
  const body = channel === "email" ? bodyAfterHeaders(text) : text;
  const { fromAddress, fromDisplay, subject } =
    channel === "email" ? parseEmailHeaders(text) : { fromAddress: "", fromDisplay: "", subject: "" };
  if (!readsAsPasswordNotice(`${subject}\n${body}`)) return false;

  const urls = body.match(/https?:\/\/\S+/gi) ?? [];
  if (urls.length === 0 || hasDialableNumber(body.replace(/https?:\/\/\S+/gi, " "))) return false;
  const stays =
    channel === "email"
      ? (fromAddress !== "" &&
          linksStayWithSender({ display: fromDisplay, domain: domainOf(fromAddress), body }, pack)) ||
        isBrandsOwnEmail(text, pack)
      : pointsOnlyAtNamedBrand(text, text.toLowerCase().replace(/https?:\/\/\S+/gi, " "), urls, pack);
  // A free site builder's name spells its own domain too, so the link must be clean.
  return stays && linksToCheck(urls).every((link) => checkUrl(link, blocklist, region).score < 20);
}

/** The sender named in the first From line inside a forwarded body, if any. */
function forwardedSender(body: string): { display: string; domain: string } | null {
  const line = /^[>\s]{0,8}From:[^\n]{1,300}/im.exec(body)?.[0];
  if (!line) return null;
  const { fromDisplay, fromAddress } = parseEmailHeaders(line.replace(/^[>\s]+/, ""));
  return fromAddress ? { display: fromDisplay, domain: domainOf(fromAddress) } : null;
}

export interface MessageCheckOptions {
  /** Where the text came from. Defaults to "sms", preserving prior behaviour. */
  channel?: "sms" | "email";
  /**
   * The From domain, when the caller has parsed headers (checkEmail does).
   *
   * Used only to suppress impersonation signals when the sender IS the
   * organisation the body mentions — a real Australia Post email naming
   * Australia Post is not impersonation. Never used to lower a score on its own.
   */
  senderDomain?: string;
}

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

function serviceNames(pack: RegionPack): Set<string> {
  const authorities = new Set(pack.authorityMentions.map((a) => a.toLowerCase()));
  return new Set([
    ...SUBJECT_NOT_ASK,
    ...pack.requestWords.filter((w) => authorities.has(w.toLowerCase())),
  ]);
}

/**
 * Score the family-impersonation gate from the registry, on whichever channel
 * is asking.
 *
 * One helper rather than a branch per entry point, matching
 * `addSplicedWordingSignals` and `addClickFixSignals`. The gate had one call
 * site, in `checkSms`, which `checkEmail` merged — so unlike those two there was
 * no second copy to reconcile, and the thing this helper replaces is not
 * duplication but the merge: the declared 45 arrived as 31 on email until the
 * flag was named in an exemption list somewhere the author was not looking.
 *
 * Scoring it in the caller, outside `merge`, is what keeps "a weight read from
 * the registry is the weight that reaches the score" true.
 *
 * `matches` carries the engine's shared pack-entry matcher to the signal, which
 * cannot import it without a cycle — see the note on `Context.matches` for why
 * it is passed rather than moved or restated.
 */
function addFamilyImpersonationSignals(
  sig: Signals,
  text: string,
  pack: RegionPack,
  channel: Channel,
): void {
  // No `words`: this signal reads `original` and `body`, and does its own
  // anchoring, so the field is left absent rather than filled with a plausible
  // `[]`. See the note on `Context.words`.
  for (const row of registryScore(
    {
      channel,
      pack,
      original: text,
      body: text.toLowerCase(),
      matches: mentions,
    },
    FAMILY_IMPERSONATION_SIGNALS,
  )) {
    sig.add(row.source, row.text, row.points);
  }
}

/**
 * Score the task-payment gate from the registry, on whichever channel is asking.
 *
 * One helper rather than a branch per entry point, matching the three
 * conversions before it. Like the family gate it had one call site, in
 * `checkSms`, which `checkEmail` merged — so the thing this helper replaces is
 * not duplication but the merge: the declared 40 arrived as 28 on email until the
 * flag was named in an exemption list somewhere the author was not looking.
 *
 * Scoring it in the caller, outside `merge`, is what keeps "a weight read from
 * the registry is the weight that reaches the score" true.
 *
 * No `matches`: unlike the family gate this rule consults no pack list at all,
 * so the capability the previous conversion added to the context is one this one
 * does not take. It reads `original` and nothing else.
 */
function addTaskPaymentSignals(
  sig: Signals,
  text: string,
  pack: RegionPack,
  channel: Channel,
): void {
  // No `words`: this signal reads `original` with its own regexes, so the field
  // is left absent rather than filled with a plausible `[]`. See the note on
  // `Context.words`.
  for (const row of registryScore(
    { channel, pack, original: text, body: text.toLowerCase() },
    TASK_PAYMENT_SIGNALS,
  )) {
    sig.add(row.source, row.text, row.points);
  }
}

/**
 * Score registry composites that read the pack through the matcher, on
 * whichever channel is asking.
 *
 * Born in the registry rather than converted into it: each declares its own
 * weight, so the email pass scores it outside `merge` and the 0.7 never
 * touches it — the defect #521 was filed about. `matches` is supplied because
 * these rules read the pack's lists (bank identifiers, crypto exchanges).
 */
function addMatcherCompositeSignals(
  sig: Signals,
  text: string,
  pack: RegionPack,
  channel: Channel,
  defs: readonly SignalDef[],
): void {
  // No `words`: these signals read `original` and `body` with their own
  // regexes and the matcher, so the field is left absent. See `Context.words`.
  for (const row of registryScore(
    { channel, pack, original: text, body: text.toLowerCase(), matches: mentions },
    defs,
  )) {
    sig.add(row.source, row.text, row.points);
  }
}

/** The property-settlement redirect composite (2026-11-08 roadmap ENGINE-D1 / #521). */
function addSettlementRedirectSignals(
  sig: Signals,
  text: string,
  pack: RegionPack,
  channel: Channel,
): void {
  addMatcherCompositeSignals(sig, text, pack, channel, SETTLEMENT_REDIRECT_SIGNALS);
}

/** The crypto-wallet "mandatory update" composite (2026-11-22 roadmap BASE-D1 / #543). */
function addWalletUpdateSignals(
  sig: Signals,
  text: string,
  pack: RegionPack,
  channel: Channel,
): void {
  addMatcherCompositeSignals(sig, text, pack, channel, WALLET_UPDATE_SIGNALS);
}

/** The fake public-figure endorsement composite (2026-11-29 roadmap AU-D1 / #547). */
function addEndorsementSignals(
  sig: Signals,
  text: string,
  pack: RegionPack,
  channel: Channel,
): void {
  addMatcherCompositeSignals(sig, text, pack, channel, ENDORSEMENT_SIGNALS);
}

/** A genuine alert's wording with a stranger's link: payee, device, parking fine. */
function addFalseAlertSignals(
  sig: Signals,
  text: string,
  pack: RegionPack,
  channel: Channel,
): void {
  addMatcherCompositeSignals(sig, text, pack, channel, FALSE_ALERT_SIGNALS);
}

/** A messaging-app account said to be flagged or restricted (D3 / #227). */
function addMessagingHijackSignals(
  sig: Signals,
  text: string,
  pack: RegionPack,
  channel: Channel,
): void {
  addMatcherCompositeSignals(sig, text, pack, channel, MESSAGING_HIJACK_SIGNALS);
}

/** The fake-transaction callback (D1 / #463). */
function addCallbackSmsSignals(
  sig: Signals,
  text: string,
  pack: RegionPack,
  channel: Channel,
): void {
  addMatcherCompositeSignals(sig, text, pack, channel, CALLBACK_SMS_SIGNALS);
}

/** Safe account, sextortion, isolation and refund-to-card scripts. */
function addCoercionScriptSignals(
  sig: Signals,
  text: string,
  pack: RegionPack,
  channel: Channel,
): void {
  addMatcherCompositeSignals(sig, text, pack, channel, COERCION_SCRIPT_SIGNALS);
}

/** A payment demanded before a prize or loan, or to avoid removal. */
function addUpfrontFeeSignals(
  sig: Signals,
  text: string,
  pack: RegionPack,
  channel: Channel,
): void {
  addMatcherCompositeSignals(sig, text, pack, channel, UPFRONT_FEE_SIGNALS);
}

/** Ordinary situations with a hurry in them: see `signals/pressureScripts`. */
function addPressureScriptSignals(
  sig: Signals,
  text: string,
  pack: RegionPack,
  channel: Channel,
): void {
  addMatcherCompositeSignals(sig, text, pack, channel, PRESSURE_SCRIPT_SIGNALS);
}

/** Investment groups with stock tips, and mentors promising fast returns. */
function addInvestmentTipSignals(
  sig: Signals,
  text: string,
  pack: RegionPack,
  channel: Channel,
): void {
  addMatcherCompositeSignals(sig, text, pack, channel, INVESTMENT_TIP_SIGNALS);
}

/** Signals about the hostname alone. */
function addEnrolmentHostSignals(
  sig: Signals,
  hostname: string,
  pack: RegionPack,
  channel: Channel,
): void {
  for (const row of registryScore(
    { channel, pack, original: hostname, body: hostname, hostname },
    ENROLMENT_HOST_SIGNALS,
  )) {
    sig.add(row.source, row.text, row.points);
  }
}

/**
 * Score homoglyph splicing in a message body from the registry, on whichever
 * channel is asking.
 *
 * One helper rather than a copy per entry point, for the reason
 * `addClickFixSignals` is one: the rule was scored at two call sites, `checkSms`
 * (which `checkEmail` merges) and `checkCustom`, which keeps its own keyword
 * pass rather than delegating and so inherited the same evasion independently.
 * The same input must not score differently for the box it was pasted into.
 *
 * The weight and the undiscount are now the signal's own declarations rather
 * than a 25 here and a name in a list over there — see `signals/splicedWording`
 * for why the weight is flat and why the rule returns one row rather than one
 * per spliced word.
 *
 * Reads only `original`: the whole rule is about character identity, and
 * normalisation is what destroys it.
 */
function addSplicedWordingSignals(
  sig: Signals,
  text: string,
  pack: RegionPack,
  channel: Channel,
): void {
  // No `words`: this signal reads `original` and does its own splitting behind
  // the strip, so the field is left absent rather than filled with a plausible
  // `[]`. See the note on `Context.words`.
  for (const row of registryScore(
    { channel, pack, original: text, body: text.toLowerCase() },
    SPLICED_WORDING_SIGNALS,
  )) {
    sig.add(row.source, row.text, row.points);
  }
}

/**
 * The host that a brand-entry match in `lower` sits in, or null when the text
 * around the match is not a host.
 *
 * Reads outwards from the match over host characters, no further than a DNS
 * name can run (253). Null, so the caller keeps its squat reading, when the
 * run is longer than that or when its neighbours say it is not a site:
 *
 *   · Before it, only a scheme's "://", whitespace, "@", or an opening bracket
 *     or quote. A bare "/" makes the run a path ("secure-pay.net/nbnco.com.au")
 *     and "=" a query value ("?u=nbnco.com.au").
 *   · After it, only whitespace, a path, port, query or fragment delimiter, a
 *     closing bracket or quote, or sentence punctuation. "@" makes the run a
 *     userinfo prefix or an email's local part ("nbnco.com.au@gmail.com"), and
 *     "%" or a non-ASCII letter means the real host carries on past what was
 *     read ("nbnco.com.au%2esecure-pay.net").
 *
 * Dots and hyphens at either end are dropped: a trailing dot ends a sentence,
 * or is the DNS root.
 */
function hostAround(lower: string, start: number, end: number): string | null {
  const hostChar = /[a-z0-9.-]/;
  let from = start;
  while (from > 0 && hostChar.test(lower[from - 1])) {
    if (end - --from > 253) return null;
  }
  let to = end;
  while (to < lower.length && hostChar.test(lower[to])) {
    if (++to - from > 253) return null;
  }

  const opens =
    from === 0 || /[\s([<"'@]/.test(lower[from - 1]) || lower.slice(Math.max(0, from - 3), from) === "://";
  const closes = to === lower.length || /[\s/:?#)\]>"',;!]/.test(lower[to]);
  if (!opens || !closes) return null;

  // Trimmed by index: CodeQL flags `/[.-]+$/` as polynomial. The 253 cap keeps
  // the run short here, but nothing in the pattern says so.
  let first = from;
  let last = to;
  while (first < last && (lower[first] === "." || lower[first] === "-")) first++;
  while (last > first && (lower[last - 1] === "." || lower[last - 1] === "-")) last--;
  const host = lower.slice(first, last);
  return /^[a-z0-9.-]+$/.test(host) ? host : null;
}

/**
 * Does every place a brand entry sits glued into a host fall on a listed
 * brand's own site?
 *
 * The brand-in-hostname rule judges each entry alone, so a short entry inside
 * a longer one's label read that brand's real site as a squat of the short
 * one: "nbn" inside nbnco.com.au, "esb" inside esbnetworks.ie, "dunnes" inside
 * dunnesstores.com. "NBN Co: your new service is ready. Details at
 * www.nbnco.com.au/connect" scored 20/suspicious on that alone, and 35 with
 * the link written out; the two IE pairs scored the same.
 *
 * A listed brand's own site is a host whose registrable label IS an entry,
 * spaces removed ("nbn co" owns nbnco), on one of the region's brandSuffixes.
 * The Public Suffix List decides what the registrable label is, so
 * nbnco.com.au.evil.tk belongs to "evil" and nbnco-support.top to
 * "nbnco-support". Every occurrence must qualify, so a real host does not
 * excuse a squat elsewhere in the same message — which the ownDomain guard,
 * testing the whole message at once, cannot promise.
 */
function gluedOnlyOnListedBrandSites(
  lower: string,
  glued: RegExp,
  brandLabels: ReadonlySet<string>,
  brandSuffixes: readonly string[],
): boolean {
  for (const match of lower.matchAll(new RegExp(glued.source, "gi"))) {
    const start = match.index ?? 0;
    const host = hostAround(lower, start, start + match[0].length);
    if (!host) return false;
    if (BRAND_OWN_SITES.has(registrableDomain(host))) continue;
    if (!brandLabels.has(registrableLabel(host)) || !brandSuffixes.includes(publicSuffix(host))) {
      return false;
    }
  }
  return true;
}

const HELD_MONEY_FEE_ROW =
  "Asks you to pay a fee before money you are owed is released — advance-fee fraud. An organisation that really holds money for you takes its costs out of the amount; it does not ask you to pay first. Contact it using details you find yourself, never the ones in this message.";

/**
 * Whether the message makes the reader pay a fee to be given their own money:
 * "To release your funds, pay the fee today".
 *
 * The recovery-fraud rule's sibling, for lures that never say the money was
 * "recovered". Dispute schemes, regulators and courts are all impersonated this
 * way; FSCL, a New Zealand complaints scheme, warned of it in 2025 (#602).
 * Matching the demand covers every such name, and spares the genuine lenders
 * and insurers that name FSCL as their complaints scheme.
 *
 * The message has to tie the fee to the release. Funds and a fee side by side
 * is ordinary: "funds will be released once you sign; a $250 establishment fee
 * is added to the loan". "Claim" is not a release verb here, because a tribunal
 * does charge a filing fee to lodge a claim.
 *
 * A warning about this scam uses the same words, so one is not matched. Gaps
 * are bounded and stop at sentence ends, a decimal point aside.
 */
function asksFeeForHeldMoney(text: string): boolean {
  const gap = (max: number) => `(?:[^.!?]|\\.(?=\\d)){0,${max}}`;
  const money =
    "(?:funds?|money|compensation|settlement|payout|refund|inheritance|winnings|award)";
  const matches = (pattern: string) => new RegExp(pattern, "i").test(text);

  const warning =
    "\\b(?:never|won['’]?t|will\\s+not|does\\s+not|doesn['’]?t|do\\s+not|don['’]?t)\\s+(?:ever\\s+)?(?:ask|require|request|charge|(?:need|have)\\s+to\\s+pay)\\b" +
    // Not a bare "if you … ask": "if you have questions, ask Mark" is a lure's
    // own small talk, and would switch the rule off.
    `|\\bif\\s+(?:you(?:\\s+a|['’])re\\s+(?:asked|told)|(?:any|some)(?:one|body)${gap(15)}\\b(?:asks?|tells?))\\b|\\bpay\\s+no\\b`;
  if (matches(warning)) return false;

  return (
    // "To release your funds, pay the fee" / "agree to release funds and pay the
    // fee". The "to" keeps out "we will release the funds and pay the fees".
    matches(`\\bto\\s+(?:release|unlock|receive)\\b${gap(20)}\\b${money}\\b${gap(30)}\\bpay\\b${gap(40)}\\bfees?\\b`) ||
    // "Pay the release fee now to get your compensation"
    // but not "pay your membership fee to get a $50 refund".
    matches(`\\bpay\\b${gap(40)}\\bfees?\\b${gap(15)}\\bto\\s+(?:(?:release|unlock)|(?:receive|get)\\s+(?:your|the))\\b${gap(20)}\\b${money}\\b`) ||
    // "We are holding your funds. Pay the fee to release them."
    (matches(`\\bpay\\b${gap(40)}\\bfees?\\b${gap(15)}\\bto\\s+(?:release|unlock|receive|get)\\s+(?:it|them)\\b`) &&
      matches(`\\byour\\s+${money}\\b`)) ||
    // "Your funds will be released once the processing fee is paid"
    matches(`\\b${money}\\b${gap(40)}\\breleased\\b${gap(10)}\\b(?:once|after|when|until)\\b${gap(30)}\\bfees?\\b${gap(15)}\\bpaid\\b`) ||
    matches(`\\b${money}\\b${gap(40)}\\breleased\\b${gap(10)}\\b(?:once|after|when|until)\\b${gap(15)}\\b(?:pay|paid)\\b${gap(30)}\\bfees?\\b`) ||
    // "A release fee is required before we can transfer the funds"
    matches(`\\bfees?\\b${gap(30)}\\b(?:required|payable|due|needed|paid)\\b${gap(10)}\\bbefore\\b${gap(30)}\\b(?:releas\\w+|transfer\\w*|send)\\b${gap(15)}\\b${money}\\b`) ||
    // "A processing fee must be paid before the money can be released"
    matches(`\\bfees?\\b${gap(30)}\\b(?:required|payable|due|needed|paid)\\b${gap(10)}\\bbefore\\b${gap(10)}\\b(?:your|the)\\b${gap(15)}\\b${money}\\b${gap(20)}\\breleased\\b`) ||
    // "Before your settlement can be released you must pay a clearance fee"
    matches(`\\bbefore\\b${gap(15)}\\b${money}\\b${gap(20)}\\breleased\\b${gap(20)}\\bpay\\b${gap(40)}\\bfees?\\b`)
  );
}

export function checkSms(
  text: string,
  blocklist?: HostLookup,
  region?: RegionInput,
  options?: MessageCheckOptions,
): CheckResult {
  const channel = options?.channel ?? "sms";
  const PACK = resolveRegionPack(region);
  const {
    urgencyWords: URGENCY_WORDS,
    rewardWords: REWARD_WORDS,
    requestWords: REQUEST_WORDS,
    identityRereg: MYID_REREG_PHRASES,
    brandMentions: BRAND_MENTIONS,
    bankIdentifiers: BANK_IDENTIFIERS,
  } = PACK;
  const CRYPTO_TOAD_BRANDS = PACK.cryptoExchanges;
  const sig = new Signals();
  const lower = text.toLowerCase();

  // Homoglyph splicing in the message body.
  //
  // Scored FIRST because it explains why the rest of this function is about to
  // find nothing: every keyword list below is matched as literal Latin text, so
  // one Cyrillic character inside a word removes that word from detection
  // entirely. "Your account has been suspended" scores 30; the spliced form
  // renders identically to the reader and scored 0 before this rule existed.
  //
  // Skipped on the email channel and scored by `checkEmail` instead, for the
  // reason `addClickFixSignals` is: `checkEmail` merges this whole sub-result at
  // 0.7, which is a multiplier downstream of a weight the signal declared and
  // that never knew the signal existed. The declared 25 arrived as 17 — under
  // the 20 this rule is pitched at — which is the same arithmetic that cut
  // ClickFix's 50 to 35, found the same way: by pinning the scores before
  // converting rather than by reading the code.
  //
  // Scoring it in the caller is what keeps "a weight read from the registry is
  // the weight that reaches the score" true, rather than discounting the row and
  // then restoring it by name — which is the shape being removed.
  if (channel !== "email") {
    addSplicedWordingSignals(sig, text, PACK, channel);
  }

  const urgencyHits = URGENCY_WORDS.filter((w) => mentions(lower, w));
  if (urgencyHits.length > 0) {
    sig.add("message", `Urgency language detected: "${urgencyHits.slice(0, 3).join('", "')}"`, Math.min(urgencyHits.length * 10, 35));
  }

  // Scam coaching (#423): told to keep the bank out of it, or given a cover
  // story for the teller. Scored once, however many phrases appear. Probed
  // 2026-10-06: "Do not tell your bank about this call" in an FBI lure scored
  // safe 0. Curly apostrophes are folded so "don’t" matches the list.
  //
  // The workplace form (#549) is the same instruction aimed at colleagues
  // instead of the bank, so it shares the rule and its single +30 rather than
  // stacking a second score for one tactic. Only the wording differs, and the
  // bank wording wins when both appear.
  const coachingText = lower.replace(/[\u2018\u2019]/g, "'");
  if (mentionsAny(coachingText, SCAM_COACHING_PHRASES)) {
    sig.add(
      "message",
      "Tells you to keep this from your bank, or what to tell the bank — scam coaching. No police force, agency or bank fraud team asks you to hide a payment from your bank. Anyone who does is the scammer.",
      30,
    );
  } else if (mentionsAny(coachingText, TRANSFER_SECRECY_PHRASES)) {
    sig.add(
      "message",
      "Tells you to keep this transfer secret — the script of fake-CEO payment fraud, where someone posing as an executive or their lawyer asks for an urgent transfer. No genuine executive or lawyer stops you checking a transfer with your finance team. Confirm it by calling them on a number you already have, not one in this message.",
      30,
    );
  }

  // Small-fee payment lure. A trivial amount — a few dollars of "customs",
  // "redelivery" or "processing" fee — attached to a payment demand. The money
  // is not the point: the amount is chosen to be too small to argue with, so
  // the card details entered to pay it are the actual take.
  //
  // The size test is what carries the signal, which is why it is a rule of its
  // own rather than another urgencyWords entry. A large sum reads as a scam to
  // most people unaided and trips the existing money rules; $2.15 is the one
  // that gets paid without a second thought. Capped at $20 — above that the
  // "too trivial to question" property stops holding.
  //
  // The amount must be matched WHOLE. A pattern that reads a prefix inverts the
  // rule: "$1,250.00" matched as "$1" and "$1500" as "$15", so the largest
  // demands were the ones flagged as too small to question. Hence the boundary
  // on both ends — no thousands separator, no further digit, and no bare
  // trailing digits after a decimal group. ("$450" truncating to 45 is why the
  // first large-fee test passed while the rule was broken; it now uses figures
  // that cannot truncate into range.)
  //
  // The lookahead rejects a following digit or comma, and a period only when a
  // digit follows it — so "$3.20." ending a sentence still matches, while
  // "$1,250.00" and "$1500" do not.
  //
  // Deliberately does NOT require a currency symbol to be adjacent — "a fee of
  // 2.15" and "$2.15 customs fee" are the same lure — but it does require a
  // decimal or a symbol somewhere, since a bare "2" in prose is usually a count.
  const SMALL_FEE = /(?:[$£€]\s?(\d{1,2}(?:\.\d{2})?)|\b(\d{1,2}\.\d{2}))(?![\d,]|\.\d)/;

  // The framing must be a DEMAND, not a line item. "delivery fee $3.99" on a
  // food order and "monthly service fee" on a subscription name a cost the
  // reader has already agreed to; the lure asks them to pay something now to
  // release something they are waiting on. So the bare "<word> fee" alternative
  // is limited to the deliverable-release vocabulary, and the everyday billing
  // words (delivery, service, handling, shipping) are accepted only alongside an
  // explicit pay/release ask. Without this split a Netflix renewal notice scored
  // 20/suspicious carrying the lure flag.
  //
  // "admin(?:in)?" was a typo — it matched the nonexistent "adminin fee" and
  // missed "administration fee", which is the wording the lure actually uses.
  const RELEASE_FEE = /\b(?:customs|import|admin(?:istration)?|clearance|release|redelivery|re-?delivery|processing|small)\s+fees?\b/i;
  const BILLING_FEE = /\b(?:delivery|shipping|handling|service)\s+fees?\b/i;
  const PAYMENT_ASK = /\b(?:pay|paid|payment|settle|clear|release|unlock|confirm)\b/i;
  const feeFraming =
    RELEASE_FEE.test(lower) ||
    (BILLING_FEE.test(lower) && PAYMENT_ASK.test(lower)) ||
    /\bfees?\s+(?:of|is|due)\b/i.test(lower) ||
    /\bpay\b[^.]{0,40}\bfees?\b/i.test(lower) ||
    /\bfees?\b[^.]{0,40}\bpay\b/i.test(lower);

  const feeAmount = SMALL_FEE.exec(text);
  if (feeAmount && feeFraming) {
    const amount = parseFloat(feeAmount[1] ?? feeAmount[2] ?? "");
    if (Number.isFinite(amount) && amount > 0 && amount <= 20) {
      sig.add(
        "message",
        "Small-fee payment lure — a token amount like this is chosen to be too small to question, and the card details you enter to pay it are what the scam is actually after",
        20,
      );
    }
  }

  // Address correction presented as blocking a delivery (D1 / 2026-08-29
  // sweep). AusPost names this as the dominant live AU parcel lure, but the
  // phrases are ordinary retail commerce alone — "confirm your address for our
  // records before we ship" is a legitimate dispatch message. So the phrase
  // needs a delivery signal already present, which is what turns it from a
  // shipping formality into the thing standing between you and your goods.
  //
  // +20 rather than an urgency hit's +10: the pairing is the complete lure, and
  // it reaches `suspicious` without reaching `likely_scam`, the right ceiling
  // when each component is individually innocent.
  //
  // The context is a plain delivery NOUN, not a hit in the parcel urgency list.
  // Gating on the latter almost never fired — these messages are engineered to
  // sound routine, so "Your parcel is waiting. Update your address to complete
  // delivery" produces zero urgency hits, meaning the gate could only open for
  // messages that were already scoring.
  const hasDeliveryContext = /\b(parcels?|packages?|shipments?|deliver\w*|courier|consignment|tracking)\b/i.test(text);
  const addressPhraseHit = PACK.parcelAddressPhrases.find((p) => mentions(lower, p));
  if (addressPhraseHit && hasDeliveryContext) {
    sig.add("message", 
      `Asks you to fix an address to release a delivery ("${addressPhraseHit}") — Australia Post warns this is the most common parcel scam. A real carrier tells you about a delivery problem; it doesn't need your address again to hand over goods it already has.`,
    20,
    );
  }

  // "claim" is a prize word in "claim your prize" and an ordinary noun in "your
  // claim has been processed" — a Medicare or insurance claim, which is what the
  // real sender writes. Dropped only as that noun, so the verb sense every
  // reward lure uses still scores, and counted PER OCCURRENCE: a whole-text
  // test let one appended sentence defuse a live lure, dropping
  // "Congratulations! Claim your $1000 prize now. Your claim is ready." from 40
  // to 24.
  //
  // The compound-noun use ("benefits claim assistance", "claim status") needs
  // the trailing noun to disambiguate — it is administrative vocabulary, and it
  // scored +12 on ordinary VA correspondence, reaching 37/suspicious alongside
  // the authority mention. A reward lure says "claim your prize", never "claim
  // assistance".
  const CLAIM_AS_NOUN =
    /\b(?:your|the|this|a|my|their|our)\s+claims?\b|\bclaims?\s+(?:has|have|was|were|is|are)\b|\bclaims?\s+(?:assistance|status|number|reference|form|history|decision|department|centre|center|processing|adjuster|handler|id)\b/gi;
  const claimIsAlwaysNoun =
    /\bclaims?\b/i.test(text) &&
    (text.match(/\bclaims?\b/gi) ?? []).length === (text.match(CLAIM_AS_NOUN) ?? []).length;
  // "Never share your PIN or password" is a bank's safety tip when the message
  // offers nowhere to go. With a link or a number it may be there to reassure.
  const offersNowhereToGo =
    !/https?:\/\//i.test(text) && !hasDialableNumber(text) &&
    extractBareHosts(text, PACK.suspiciousTlds).length === 0;
  const everydayMoney = isEverydayMoneyTalk(text, !offersNowhereToGo);
  const freeIsTime = everydayMoney && freeMeansAvailable(text);
  const rewardHits = REWARD_WORDS.filter(
    (w) =>
      mentions(lower, w) &&
      !(w === "claim" && claimIsAlwaysNoun) &&
      !(w === "free" && freeIsTime) &&
      // "Cash App" is a payment app, not cash on offer.
      !(w === "cash" && everydayMoney && !/\bcash\b(?! app\b)/i.test(text)),
  );
  if (rewardHits.length > 0) {
    sig.add("message", `Prize/reward language: "${rewardHits.slice(0, 2).join('", "')}"`, Math.min(rewardHits.length * 12, 40));
  }

  // Service names are matched but not counted as an ask.
  //
  // "medicare", "mygov", "ato" sit in requestWords because naming one is part
  // of the impersonation, not because anything was asked for. The flag said
  // "Asks for sensitive info: mygov" about a message reading "you have a new
  // myGov message, sign in to read it" — a false statement about the text in
  // front of the reader, since every genuine myGov notification names myGov.
  // They still contribute via the authority-mention rule below, which is where
  // "this message is about a government service" belongs.
  // A credential term inside a "never share your …" clause is anti-fraud
  // advice, not an ask. Ledger, exchanges and banks all publish exactly this
  // wording, and it scored 30/suspicious — flagging the warning that protects
  // people is worse than missing it, because it teaches them the verdict is
  // noise. Evaluated per clause, so a scam cannot buy the exemption by
  // appending a reassurance sentence to a real ask.
  //
  // Split on coordinating conjunctions as well as sentence punctuation. On
  // punctuation alone, "Enter your seed phrase to restore access but never
  // share it with anyone" was ONE clause, so the trailing negation covered the
  // ask and the message scored 0/safe — the evasion this guard exists to
  // prevent, just without a full stop. Splitting here costs nothing: a genuine
  // warning ("never share your seed phrase or recovery phrase") keeps the
  // negation and the term in the same fragment.
  const clauses = text.split(/[.!?\n]+|\b(?:but|however|though|although|and then)\b/i);
  const warnedTerms = new Set(
    [...CREDENTIAL_WARNING_TERMS, ...(offersNowhereToGo ? ["password", "pin"] : [])].filter((term) =>
      clauses.some((c) => NEGATED_ASK.test(c) && mentions(c.toLowerCase(), term)) &&
      !clauses.some((c) => !NEGATED_ASK.test(c) && mentions(c.toLowerCase(), term)),
    ),
  );
  // A password notice whose every link goes to the site it is about.
  const passwordIsNews = mentions(lower, "password") && isOwnPasswordNotice(text, channel, blocklist, region);
  const requestHits = REQUEST_WORDS.filter(
    (w) =>
      mentions(lower, w) &&
      !warnedTerms.has(w) &&
      !(passwordIsNews && w === "password") &&
      // Between friends a gift card is a present, not a payment being demanded.
      !(everydayMoney && w === "gift card" && rewardHits.every((hit) => hit === "gift card")),
  );
  const SERVICE = serviceNames(PACK);
  // A payment app is on both the request and the brand list. Between friends one
  // mention is one fact: "Interac e-Transfer" is not two asks, and it is not a
  // company claiming to write to you either (see the brand rule below).
  const paymentApps = new Set(
    everydayMoney ? REQUEST_WORDS.filter((w) => BRAND_MENTIONS.substring.includes(w)) : [],
  );
  const firstApp = requestHits.find((w) => paymentApps.has(w));
  const genuineAsks = requestHits.filter(
    (w) => !SERVICE.has(w) && (!paymentApps.has(w) || w === firstApp),
  );
  const namedServices = requestHits.filter((w) => SERVICE.has(w));
  if (genuineAsks.length > 0) {
    // A service name alongside a real ask still counts — "confirm your myGovID
    // and tax file number" is a stronger signal than the ask by itself, because
    // the pairing is the whole scam shape. It just cannot score on its own, so
    // it is added to the weight rather than to the count that gates the row.
    const weight = Math.min(genuineAsks.length * 15 + namedServices.length * 15, 50);
    sig.add("message", `Asks for sensitive info: "${[...genuineAsks, ...namedServices].slice(0, 2).join('", "')}"`, weight);
  }

  // Rental/property bond redirect fraud (D5 / #105). Composite: a rental
  // context plus a bank-detail ask. Neither half scores here on its own —
  // "rental bond" is ordinary tenancy language and "bsb" already sits in
  // REQUEST_WORDS — but together they're the signature of bond redirection.
  //
  // The bank-ask half draws its national identifier from the pack: "bsb" is
  // Australian and means nothing in the UK, where the equivalent ask is a sort
  // code. Hardcoding either would silently drop half the composite in the other
  // region, leaving only the generic phrasings.
  const hasRentalContext = /rental bond|holding deposit|lease agreement|property manager/i.test(text);
  const hasBankAsk = /bank details|account number|account no\b/i.test(text) ||
    mentionsAny(lower, BANK_IDENTIFIERS);
  if (hasRentalContext && hasBankAsk) {
    sig.add("message", "Property bond fraud pattern — scammers intercept rental communications to redirect bond payments. Always verify bank detail changes by calling the agency on a number from their official website, never one in the message.", 25);
  }

  // Keys-by-post, gated (D3 / #180). On its own this is an ordinary move-in
  // message, so it never scores alone. Alongside a deposit ask it completes the
  // remote-landlord script — no viewing, no handover, money up front — which is
  // the part that makes the scam work. Scored modestly: the deposit phrasing in
  // REQUEST_WORDS already carries the main weight, and this only corroborates.
  const hasDepositAsk = /deposit/i.test(text);
  if (mentionsAny(lower, KEYS_BY_POST_PHRASES) && (hasDepositAsk || hasBankAsk)) {
    sig.add("message", "Keys promised by post alongside a deposit request — in the fake-landlord script the 'landlord' is always abroad, so there's no viewing and no key handover. Never send a deposit for a property you or someone you trust hasn't physically viewed.", 15);
  }

  // Benefit-programme lures, gated (D6 / #274 / FTC consumer alert 24 Aug 2026).
  // Currently only the US pack populates gatedBenefitPhrases (veterans' benefit
  // programmes), but the rule reads it from the pack like every other list, so
  // another region can fill the same slot without touching this file — and the
  // phrases stay inside the packShadowing / entryOverlap invariants.
  //
  // Gated on a link or an information ask because the phrasing alone is shared
  // with legitimate VA and veteran-charity correspondence, which already picks
  // up +25 from the "va" authority mention. Requiring the delivery mechanism is
  // what separates "your entitlement review is pending, confirm your SSN at
  // <link>" from "your claim assistance appointment is confirmed for Tuesday".
  if (
    mentionsAny(lower, PACK.gatedBenefitPhrases) &&
    (/https?:\/\//i.test(text) || genuineAsks.length > 0 || hasBankAsk)
  ) {
    sig.add("message", "Veterans-benefit lure — scammers impersonate VA programmes to collect personal details or up-front fees. The VA never charges to file a claim and never asks for your details by text; check your claim at va.gov or call the VA on 1-800-827-1000.", 25);
  }

  // Family impersonation, the "Hi Mum" script (D2 / #251). Scored from the
  // registry — see `signals/familyImpersonation` for the three halves, why the
  // pretext is required rather than one of two ways in, and why the weight is
  // 45 on both channels it runs on rather than 45 here and a name in a list
  // over there.
  //
  // Skipped on the email channel and scored by `checkEmail` instead, for the
  // reason the splice rule and ClickFix are: `checkEmail` merges this whole
  // sub-result at 0.7, a multiplier downstream of a weight the signal declared
  // and that never knew the signal existed. The declared 45 arrived as 31 —
  // "a bit sus" for a complete scam script — which is the same arithmetic that
  // cut ClickFix's 50 to 35 and the splice rule's 25 to 17, found the same way
  // all three times: by pinning the scores before converting.
  if (channel !== "email") {
    addFamilyImpersonationSignals(sig, text, PACK, channel);
  }

  // Payment details presented as *changed* — the core of redirect fraud (D5 /
  // #105 and invoice/BEC fraud generally). Legitimate businesses rarely change
  // payment details mid-relationship and essentially never announce it by SMS.
  //
  // This is scored as its own signal rather than by listing "updated bank
  // details" in requestWords, where it overlapped the plain "bank details"
  // entry and silently double-scored one phrase. The qualifier is a real signal;
  // it just has to be matched as one instead of inflating another. Requires an
  // account-detail noun nearby so "updated your address" doesn't score.
  const changedPaymentDetails =
    /\b(updated?|new|changed|amended|revised)\s+(bank|payment|account|remittance)\s*(details|account|number|info)?/i.test(text) ||
    /\b(bank|payment|account)\s+details\s+have\s+(been\s+)?(updated|changed|amended)/i.test(text);

  // Invoice and payroll redirection (2026-12-06 sweep, #566). The row above
  // needs a bank-detail ask, and in most regions that means a national
  // identifier in the text. A supplier or payroll redirect often has none: the
  // new account is "in the attached invoice", or the ask is simply "pay to the
  // new account". So a changed account in a business-payment frame qualifies
  // too, but only under time pressure. A calm "we have moved banks, update
  // your records when convenient" is what a genuine supplier sends, and the
  // deadline is what the scam adds so nobody phones to check. CommBank/AFP
  // (3 Dec 2026) report AU payment-redirection reports nearly doubled year on
  // year.
  //
  // Stricter than `changedPaymentDetails`, which reads any "new account" or
  // "new payment" as a change: harmless there, where a bank-detail ask is also
  // required, but here it put "Welcome! Your new account is ready. Your first
  // invoice is due today." at 30. A change has to be stated outright.
  const changedAccount =
    /\b(bank(ing)?|payment|account|remittance)\s+details\s+(have\s+|has\s+)?(been\s+)?(updated|changed|amended)/i.test(text) ||
    /\b(updated?|new|changed|amended|revised)\s+(bank(ing)?|remittance)\s+(details|account)\b/i.test(text) ||
    /\bnew\s+account\s+(details|number)\b|\bto\s+(our|my|the)\s+new\s+(bank\s+)?account\b/i.test(text) ||
    /\b(changed|switched)\s+banks?\b|\bmoved\s+to\s+a\s+new\s+bank\b/i.test(text);
  const businessPaymentFrame =
    /\binvoices?\b|\bpayroll\b|\bpay\s*run\b|\bsuppliers?\b|\bremit(tance)?\b|\bdirect\s+deposit\b|\bsalary\b|\boutstanding\s+(balance|payments?|amounts?)\b/i.test(text);
  const timePressure =
    /\burgent(ly)?\b|\bimmediately\b|\basap\b|\btoday\b|\boverdue\b|\bwithin\s+(24|48)\s+hours\b|\bbefore\s+(monday|tuesday|wednesday|thursday|friday|close\s+of\s+business|cob|end\s+of\s+(the\s+)?day|this\s+pay\s*run|the\s+deadline)\b|\bavoid\s+(late\s+fees?|penalt|delays?|disruption|suspension)/i.test(text);
  // "I switched banks, can you update my direct deposit? I'll send the numbers."
  // A fake employee needs no deadline: payday is one. Staff do write this, so it
  // needs both the request and the new numbers, and not a question about the HR
  // portal, which is where a real change is made.
  const payrollRedirect =
    changedAccount &&
    /\b(?:update|change|switch|move)\s+my\s+(?:direct\s+deposit|payroll|salary|wages?|pay)\b/i.test(text) &&
    /\b(?:routing|account|sort\s+code|bsb|iban|new\s+(?:bank\s+)?details)\b[^.!?]{0,40}\b(?:numbers?|now|below|attached|here|details|is|are)\b/i.test(text) &&
    !/\b(?:portal|self[- ]service|intranet|workday)\b/i.test(text);
  const invoiceRedirect = (changedAccount && businessPaymentFrame && timePressure) || payrollRedirect;

  if ((changedPaymentDetails && hasBankAsk) || invoiceRedirect) {
    sig.add("message", "Payment details presented as recently changed — this is the signature of redirect fraud, where a scammer intercepts a real invoice or tenancy thread and substitutes their own account. Confirm any change by phoning the organisation on a number you already had, never one from the message.", invoiceRedirect ? 30 : 20);
  }

  // Property-settlement redirection (#521) — settlement context, a changed
  // account, and somewhere to pay — the crypto-wallet update lure (#543) and
  // the fake public-figure endorsement (#547).
  // Scored from the registry; see `signals/settlementRedirect` for why the
  // first is a new composite rather than a wider rental-bond gate, and
  // `signals/walletUpdate` and `signals/endorsement` for the others' gates.
  // Skipped on the email channel and scored by `checkEmail` instead, for the
  // reason the task-payment gate is: the merge would discount a weight the
  // signal declared.
  if (channel !== "email") {
    addSettlementRedirectSignals(sig, text, PACK, channel);
    addWalletUpdateSignals(sig, text, PACK, channel);
    addEndorsementSignals(sig, text, PACK, channel);
    addFalseAlertSignals(sig, text, PACK, channel);
    addCoercionScriptSignals(sig, text, PACK, channel);
  }

  // Contains a URL.
  //
  // List-management headers are excluded first. The email path hands this
  // function the WHOLE raw message, headers included — deliberately, because a
  // Subject line naming an agency is evidence like any other. But a
  // List-Unsubscribe URL is not something the sender is asking the reader to
  // click: it is required of bulk mail by convention and by law in several
  // places, and scoring it penalises a sender for complying. Measured across
  // five real bulk senders, every one scored a link from this header, and for
  // one of them the body contained no link at all — the entire finding was the
  // unsubscribe URL the sender is obliged to publish.
  //
  // Only these headers are removed, not all of them: anything else in a header
  // is still read, and a URL that appears in BOTH a header and the body still
  // scores, because stripping is by line rather than by URL.
  const scannable = stripListManagementHeaders(text);
  const urlMatch = scannable.match(/https?:\/\/[^\s]+/gi);
  // Kept so the brand mention below can decline it as corroboration when the
  // link is the brand's own site — see pointsOnlyAtNamedBrand.
  let linkRow: Readonly<Signal> | undefined;
  if (urlMatch) {
    linkRow = sig.add("message", `Contains link: ${urlMatch[0].slice(0, 50)}${urlMatch[0].length > 50 ? "…" : ""}`, 15);
    // Every link, not just the first: a harmless one in front hid the bad one.
    if (linksToCheck(urlMatch).some((link) => checkUrl(link, blocklist, region).score > 40)) {
      sig.add("message", "...and that link looks dodgy too", 20);
    }
  }

  // "Reply Y to activate" filter-bypass tactic (D3 / #54). Replying upgrades the
  // sender to a trusted contact on iOS/Android, making inert URL text tappable
  // and bypassing built-in phishing filters. The last clause catches the
  // "copy the link into your browser" variant used to dodge link scanners.
  const replyBypass =
    /reply\s*(?:['"]\s*)?[Yy](es)?\b.{0,40}\b(links?\b|activat|proceed)/i.test(text) ||
    // Whole words, in the same sentence. Unanchored, "view" matched "Reply YES
    // to interview" and "access" matched "Reply YES to attend. Wheelchair
    // accessible entrance", which scored 25.
    /reply\s*(?:['"]\s*)?[Yy](es)?\b[^.!?\n]{0,40}\b(access|view)\b/i.test(text) ||
    /type\s+[Yy](es)?\s+to\s+(proceed|activat|access|get\s+the)/i.test(text) ||
    /send\s+[Yy](es)?\s+to\s+(get|receive|access|activat)/i.test(text) ||
    /copy\s+(the\s+|this\s+|that\s+)?(link|url)\s+(into|to)\s+your\s+browser/i.test(text);
  if (replyBypass) {
    sig.add("message", "'Reply Y' trick detected — scammers tell you to reply first so links become tappable, bypassing your phone's spam filters", 25);
  }

  // QR-code "quishing" prompts (D11 / part of roadmap). The URL hides inside an
  // image, so the prompt language is the only text-side signal.
  if (/scan\s+(the\s+|this\s+)?(qr\s*code|code)\s*(to|and)?/i.test(text) ||
      /\bscan\s+to\s+(verify|update|claim|pay|confirm)/i.test(text) ||
      // PDF-embedded "Scanception" quishing (D7 / #113). Attackers put the QR
      // inside a PDF so email filters can't scan it, then reference it from the
      // body. The inverted phrasing ("the attachment contains a QR code") has no
      // "scan the QR code" verb phrase for the patterns above to latch onto —
      // the scan instruction comes later as a bare pronoun ("scan it") or is
      // left implicit. Requires the attachment noun and the QR mention in the
      // same clause, so a legitimate "the QR code on the attached flyer" stays
      // clean. Reuses the flag and +20 score — the existing wording already
      // describes this variant correctly.
      /\b(?:attachment|attached|(?:attached\s+)?(?:pdf|file|document|invoice))\s+(?:\w+\s+){0,2}?(?:contains?|includes?|has)\s+(?:a\s+|the\s+)?qr\s*code\b/i.test(text)) {
    sig.add("message", "QR code scan prompt — 'quishing' attacks hide malicious URLs inside QR images to dodge link scanners", 20);
  }

  // Fake voicemail notification lures (D5 / #122). Flubot-era smishing
  // (Scamwatch has a dedicated page) and the ongoing UpCrypter campaign both
  // use "you have a new voicemail" to get a click — the payload is malware or
  // a fake Microsoft 365 / Google Workspace credential page. Real voicemail
  // services deliver audio or a transcript inline, or link into the
  // authenticated app; they don't send a bare click-through in a separate SMS.
  //
  // Anchored on the *notification* shape rather than the bare word, so ordinary
  // conversational use ("I left you a voicemail", "your voicemail box is full")
  // stays clean. Scored +20 to match the QR-quishing prompt above: both are
  // click-lures that need a URL, brand or urgency signal to escalate.
  //
  // Each optional group carries its own trailing separator rather than sitting
  // between bare `\s*` runs. Written the latter way, a space run that never
  // reaches "voicemail" can be split between the groups in exponentially many
  // ways and the engine tries all of them: "you have " plus 5,000 spaces cost
  // 20 seconds of CPU, reachable from any caller that passes in message text.
  // Owning the separator leaves exactly one way to match, so there is nothing
  // to backtrack through. See the timing guard in the engine tests.
  if (/you\s+have\s+(?:(?:a|an|\d+|one|two|three)\s+)?(?:(?:new|unheard|missed|pending|urgent)\s+)?voicemail/i.test(text) ||
      // The leading `\d+` is anchored so a long run of digits is attempted
      // once rather than from each position in turn, each attempt rescanning
      // the rest of the run: 100,000 digits cost 3.5 seconds without it. That
      // is a separate cause from the ambiguity described above, and the group
      // rewrite alone did not address it.
      /(?<!\d)\d+\s+(?:(?:new|unheard|pending)\s+)?voicemail/i.test(text) ||
      /listen\s+(?:to\s+)?(?:your\s+)?(?:new\s+)?voicemail/i.test(text) ||
      /voicemail\s+(?:notification|alert|waiting|received|pending)/i.test(text) ||
      /missed\s+call\s+(?:notification|alert)[\s\S]{0,30}(?:click|tap|visit|listen)/i.test(text)) {
    sig.add("message", "Fake voicemail notification — scammers send fake 'you have a new voicemail' messages to trick you into clicking a malicious link. Legitimate voicemail services never deliver audio via a separate SMS link.", 20);
  }

  // ClickFix "run a command" social engineering (D3 / #74 / #143). A fake
  // CAPTCHA overlay tells the user to press Win+R, or to open Terminal and
  // paste, running malware themselves. No legitimate entity asks this.
  //
  // Scored from the registry, which also owns the exclusion between the two OS
  // variants and their weight on this channel. The same call is in checkCustom
  // — one rule, one place it is scored from.
  //
  // **Skipped on the email channel, and scored by `checkEmail` itself instead.**
  // That reads like an exception and is the opposite of one. `checkEmail`
  // analyses the body by running this function and merging the result at 0.7, so
  // a registry row scored here would be weighted twice: once by its own declared
  // channel weight, and again by a blanket multiplier applied to the sub-result
  // afterwards. Pinning the scores before converting is what caught it — the
  // declared 50 arrived as 35, which is the defect class the registry exists to
  // delete, reaching the row through the merge instead of through the exemption
  // list.
  //
  // Scoring it in the caller is what keeps "a weight read from the registry is
  // the weight that reaches the score" true, rather than discounting the row and
  // then restoring it by name — which is the shape being removed.
  if (channel !== "email") {
    addClickFixSignals(sig, text, PACK, channel);
  }

  // ACMA SMS Sender ID "Unverified" label override language (D7 / #78 / post-1
  // July 2026). Since the register went live, unregistered senders show as
  // "Unverified"; scammers pre-emptively explain the label away. No legitimate
  // registered sender ever needs to — the language is self-identifying.
  const unverifiedOverride =
    /may\s+appear\s+(as\s+)?unverified/i.test(text) ||
    /displayed?\s+as\s+unverified/i.test(text) ||
    /ignore\s+(the\s+)?['"]?unverified['"]?/i.test(text) ||
    /carrier\s+(has\s+not|hasn'?t)\s+updated\s+our\s+(registration|sender)/i.test(text) ||
    /unverified\s+(label|tag|display)\s+is\s+a\s+(carrier\s+)?(error|delay|bug)/i.test(text);
  // Only scored where the region actually runs a sender-ID registration
  // scheme — asserting foreign regulation to users elsewhere would be false.
  if (unverifiedOverride && PACK.senderIdFlag) {
    sig.add("message", PACK.senderIdFlag, 35);
  }

  // Fake task/job recruitment funnel for pig-butchering (D13 / #51). Composite:
  // require ≥2 distinct signals so legitimate job ads (which may use one of these
  // phrases) don't trip on their own.
  const jobSignals = [
    /\brate\s+products\b/i, /\bsimple\s+tasks?\b/i, /\bearn\s+\$?\d+/i,
    /\bno\s+experience\s+required\b/i, /\bonline\s+tasks?\b/i,
    // "work from home" (with or without a "flexible" qualifier) is one concept,
    // counted once — the qualifier must not let the same phrase score twice.
    /\bwork\s+from\s+home\b/i,
  ].filter((re) => re.test(text)).length;
  // The easy-money offer is worth more because no real job is described that way,
  // so an email carrying it still warns after the discount. See `jobOffer`.
  const easyMoneyJob = offersEasyMoneyJob(text);
  if (jobSignals >= 2 || offersUnrealisticPay(text) || easyMoneyJob) {
    sig.add("message", "Task/job recruitment pattern — a common funnel into 'pig-butchering' investment scams; real employers don't recruit this way", easyMoneyJob ? 30 : 25);
  }

  // The task-scam payment gate — the step that takes the money (D2 / #226 /
  // Scamwatch alert, 7 Aug 2026).
  //
  // `jobSignals` above catches the recruitment half of the same funnel, and the
  // two are deliberately separate rules rather than one composite: the payment
  // demand is the tell on its own, since no employer has ever required payment to
  // release wages. That separation is also why the issue's proposed REWARD_WORDS
  // entries were dropped — "rate products to earn commission" would have
  // double-scored against the recruitment composite's own regex.
  //
  // Scored from the registry, which owns its weight on this channel and the
  // reasoning for the number. See `signals/taskPayment` for why it returns one
  // row rather than one per matching branch, and for the dead currency
  // alternative the conversion carried across rather than revived.
  //
  // **Skipped on the email channel, and scored by `checkEmail` itself instead.**
  // That reads like an exception and is the opposite of one, for the reason
  // `addClickFixSignals` and the two conversions after it are: `checkEmail`
  // analyses the body by running this function and merging the result at 0.7, so
  // a registry row scored here would be weighted twice — once by its own declared
  // channel weight, and again by a blanket multiplier applied to the sub-result
  // afterwards. The declared 40 arrived as 28, which is the defect class the
  // registry exists to delete, reaching the row through the merge instead of
  // through the exemption list.
  if (channel !== "email") {
    addTaskPaymentSignals(sig, text, PACK, channel);
  }

  // Verification-code harvesting — messaging-app account takeover (D3 / #227 /
  // FBI IC3 PSA260320, updated June 2026).
  //
  // The signal is not the code — every legitimate 2FA message contains one, and
  // "your verification code is 482910" must stay silent. The signal is being
  // asked to SEND one on. No service that issues a code asks for it back
  // through the same channel, which is why every legitimate one says "don't
  // share this with anyone". Requires the verb and the code noun in ONE CLAUSE,
  // so a delivery has no verb and "reply STOP" has no code noun.
  //
  // A negated ask is the opposite signal, and is what every real 2FA message
  // and bank fraud warning says: "Never share your verification code with
  // anyone" measured likely_scam (45) against a verb-only rule — the worst
  // false positive available here, since it flags the anti-fraud advice itself.
  // Evaluated PER CLAUSE, because scoped to the whole text it was a bypass:
  // "Send me the verification code that just arrived. Never share it with
  // anyone else." scored 0, and smishing routinely carries that trailing
  // boilerplate, copied from the notices it imitates.
  //
  // "confirm" is deliberately absent from the verbs — confirming a code you
  // hold is what legitimate flows ask for. And the code noun must be one only a
  // service issues: "security code" and "access code" are excluded as the
  // ordinary words for a door or alarm code, after "forward me the security
  // code for the gate" scored likely_scam on a benign message. Both stay
  // reachable via the app-context branch below.
  const CODE_ASK =
    /\b(forward|send|share|reply\s+with|text\s+(?:me|us)|give\s+(?:me|us)|read\s+(?:me|us)\s+out)\b[^.!?]{0,40}\b(?:the\s+|your\s+|that\s+|this\s+|a\s+)?(?:\d[\s-]?)?(?:verification|authentication|login|one[\s-]?time|activation|otp|6[\s-]?digit|4[\s-]?digit)\b[^.!?]{0,20}\bcode\b/i;
  const CODE_RETURN =
    /\bcode\b[^.!?]{0,30}\b(?:back\s+to\s+(?:me|us)|to\s+(?:me|us)\s+to\s+(?:verify|restore|confirm|unlock))\b/i;
  // A weaker noun ("security code", "access code") only counts where the
  // message is already about an account being verified or restored, which is
  // what separates the takeover script from a gate code.
  const WEAK_CODE_ASK =
    /\b(forward|send|share|reply\s+with|text\s+(?:me|us)|give\s+(?:me|us))\b[^.!?]{0,40}\b(?:the\s+|your\s+|that\s+)?(?:security|access|sms)\b[^.!?]{0,20}\bcode\b/i;
  // "I put your number in by accident, a six digit number went to your phone, what
  // does it say?" The ask names no code, so CODE_ASK misses it. Needs all three
  // parts, across sentences: the mistake, a code sent to you, and the ask.
  const STRAY_CODE = /\b(?:(?:4|5|6|four|five|six)[\s-]?digit|verification|one[\s-]?time|login)\s(?:code|number|pin)\b[^.!?]{0,40}\b(?:to|on)\s+your\s+(?:phone|number|mobile)\b/i;
  const BY_MISTAKE = /\b(?:by\s+(?:accident|mistake)|accidentally|mistakenly)\b/i;
  const READ_IT_OUT = /\b(?:tell|send|text|give|forward)\s+(?:me|it\s+to\s+me)\b|\bwhat\s+(?:does\s+it\s+say|it\s+says|is\s+it)\b/i;
  const strayCodeAsk = clauses.some(
    (clause) => READ_IT_OUT.test(clause) && !NEGATED_ASK.test(clause) && !DISREGARD_NOTICE.test(clause),
  ) && STRAY_CODE.test(text) && BY_MISTAKE.test(text);
  const accountContext =
    /\b(account|verify|verification|restore|unlock|suspend|suspended|locked\s+out|log\s?in|sign\s?in|2fa|two[\s-]factor)\b/i.test(text);
  const codeHarvest = clauses
    .some((clause) => {
      if (NEGATED_ASK.test(clause) || DISREGARD_NOTICE.test(clause)) return false;
      if (CODE_ASK.test(clause) || CODE_RETURN.test(clause)) return true;
      return WEAK_CODE_ASK.test(clause) && accountContext;
    });
  if (codeHarvest || strayCodeAsk) {
    sig.add("message", "Asks you to pass on a verification code — no legitimate service ever asks for a code it just sent you. Anyone with that code can take over the account it belongs to, which is how messaging and bank accounts are stolen. Never send it on, even to someone who seems to be a contact.", 45);
  }

  // Messaging-app account-status lures — see `signals/messagingHijack`. Skipped
  // on email for the reason the task-payment gate is: the merge would discount a
  // weight the signal declared.
  if (channel !== "email") {
    addMessagingHijackSignals(sig, text, PACK, channel);
  }

  // Withdrawal-gate lure — fake gambling platforms, "scambling" (D1 / #225 /
  // ACCC 14 Aug 2026, NASC fusion cell to Dec 2026; 927% H1 2026 report surge).
  //
  // The campaign's tell is not the bonus offer — licensed operators promote by
  // SMS constantly, and "exclusive bonus"/"VIP access"/"free spins" measured
  // safe-to-24 in isolation, hitting a legitimate Crown registration SMS at 22.
  // Flat REWARD_WORDS entries would have scored that FP higher.
  //
  // The tell is the *withdrawal gate*: winnings exist, but releasing them
  // requires an out-of-band verification step. Real operators run KYC at signup
  // or before a payout completes; none withhold a stated balance behind an SMS
  // instruction to verify. Requires both halves — a verify/confirm instruction
  // AND the withdrawal-of-winnings framing — in the same message, so a bare
  // "verify your account" (already +10 urgency) and a plain withdrawal
  // confirmation both stay clear.
  //
  // The gated noun is deliberately "winnings"/"payout" and not "funds" or
  // "balance". Legitimate one-time KYC does say "verify your identity before
  // you can withdraw funds" — measured at 40 (suspicious) against the looser
  // form, a false positive on ordinary regulated onboarding. Winnings are the
  // distinguishing claim: the scam asserts a balance the victim has already
  // won, then gates it. An exchange or bookmaker verifying identity before a
  // first withdrawal is describing a limit, not withholding a stated prize.
  const withdrawalGate =
    /\b(verify|confirm|validate|activate)\b[^.!?]{0,60}\b(withdraw|withdrawal|release|unlock|claim)\b[^.!?]{0,40}\b(winnings|prize|jackpot|payout)\b/i.test(text) ||
    /\b(withdraw|release|unlock)\b[^.!?]{0,40}\b(winnings|prize|jackpot|payout)\b[^.!?]{0,60}\b(verify|confirm|validate)\b/i.test(text);
  if (withdrawalGate) {
    sig.add("message", "Winnings held behind a verification step — the signature of fake gambling platform scams. A licensed operator verifies your identity when you sign up or when a payout is processed; none hold a balance you can see behind an extra 'verification' fee or ID upload. Money or documents sent at this step are not recoverable.", 40);
  }

  // Recovery fraud, second stage (2026-10-06 roadmap D5 / #424). Base already
  // carries the recovery OFFER ("we can recover your money", #179). This is the
  // follow-up: the money "has been recovered", and a fee stands between the
  // victim and it. CAFC (fraud trends H1 2026): recovery fraud is growing, and
  // fraudsters pose as the CAFC itself. Probed 2026-10-06: the GB, US and CA
  // forms all scored 0.
  //
  // Both halves are required. "Recovered" alone is everyday wording (a
  // recovered account, a recovered parcel), but no police force, regulator or
  // bank charges a fee to hand back recovered money. The gaps are bounded and
  // stop at sentence ends (a decimal point in an amount is let through), so
  // neither pattern can backtrack across the message.
  const recoveredClaim =
    /\b(?:funds?|money|losses|payment|deposit)\b(?:[^.!?]|\.(?=\d)){0,40}\b(?:have|has)\s+been\s+recovered\b/i.test(text) ||
    /\bwe\s+(?:have\s+)?recovered\b(?:[^.!?]|\.(?=\d)){0,40}(?:[$£€]|\d)/i.test(text) ||
    // "We have located the money you lost", "your lost funds have been traced".
    /\b(?:located|traced|found|recovered|retrieved)\s+(?:all\s+)?(?:the|your)\s+(?:lost\s+|stolen\s+)?(?:money|funds|savings|investment|crypto)\b[^.!?]{0,20}\b(?:you\s+lost|lost|stolen|taken|scammed)\b/i.test(text) ||
    /\b(?:lost|stolen)\s+(?:money|funds|savings|investment|crypto)\s+(?:has|have)\s+been\s+(?:located|traced|found|retrieved)\b/i.test(text);
  const releaseFee =
    /\b(?:release|processing|clearance|recovery|transfer|administration|admin)\s+(?:fees?|charges?|costs?)\b/i.test(text) ||
    /\bpay\b[^.!?]{0,40}\bto\s+release\b/i.test(text) ||
    /\b(?:once|after|when|before|until)\b[^.!?]{0,20}\b(?:pay|cover|settle|send)\b[^.!?]{0,30}\b(?:fees?|charges?|costs?|tax(?:es)?)\b/i.test(text);
  // Advice about this scam. Not a bare "scammers", which the lure says as well:
  // "we recovered your money from the scammers".
  const recoveryAdvice =
    /\b(?:scammers?|fraudsters?|criminals)\s+(?:may|might|can|will|often|also|say|claim|pretend|pose)\b|\bbeware\b|\bif\s+you(?:['’]re|\s+are)\s+asked\b/i.test(text);
  if (recoveredClaim && releaseFee && !recoveryAdvice) {
    sig.add(
      "message",
      "Says your lost money has been recovered but needs a fee to release it — recovery fraud. No police force, regulator or bank charges you to return recovered funds. This is the same scammer, or one who bought the victim list, coming back for a second payment.",
      35,
    );
  } else if (asksFeeForHeldMoney(text)) {
    sig.add("message", HELD_MONEY_FEE_ROW, 35);
  }

  // Pay first to get a prize or a loan, or to stay in the country — see
  // `signals/upfrontFee`. Skipped on email like the other registry composites.
  if (channel !== "email") {
    addUpfrontFeeSignals(sig, text, PACK, channel);
  }

  // Remote access, the fake boss, the absent landlord, the account upgrade and the
  // prepaid card — see `signals/pressureScripts`.
  if (channel !== "email") {
    addPressureScriptSignals(sig, text, PACK, channel);
  }

  // Investment groups and trading mentors — see `signals/investmentTip`. Skipped
  // on email, where `checkEmail` scores them outside the discounted pass.
  if (channel !== "email") {
    addInvestmentTipSignals(sig, text, PACK, channel);
  }

  // Sender mentions a gov agency but is a random number.
  //
  // Skipped when the message genuinely came FROM that organisation's own
  // domain. The flag says "verify directly via official channels", which is
  // wrong advice for mail that already arrived through the official channel —
  // and it was scoring a real Australia Post delivery notification as
  // suspicious. The domain is matched exactly or as a subdomain, so a lookalike
  // like `auspost.com.au.evil.tk` does not qualify (see isOwnDomainSender).
  // SMS only. An email has a verifiable sender domain, and isOwnDomainSender
  // already uses it — so for email the body link must NOT override the sender:
  // a spoofed message from auspost.com.au.evil.tk quoting the real
  // auspost.com.au/track link is an ordinary phishing shape, and treating its
  // link as proof of identity would clear it. SMS carries no sender domain at
  // all, which is exactly why the body link is the only evidence available
  // there.
  // Matched against the message text with the URLs stripped out. The link's own
  // hostname must not be what proves the message names that agency, or the test
  // is circular: "ATO: log in at auspost.com.au" would find "auspost" inside the
  // URL, call it a named authority, and clear the impersonation it was meant to
  // catch.
  const proseOnly = lower.replace(/https?:\/\/[^\s]+/gi, " ");
  // Same prose, original case kept — the only thing that separates "ICE:" the
  // agency from "some ice" (see mentionsAsAcronym).
  const proseOnlyCased = text.replace(/https?:\/\/[^\s]+/gi, " ");
  const CASE_SENSITIVE = new Set(
    PACK.caseSensitiveAuthorities.map((a) => a.toLowerCase()),
  );
  const authorityIn = (prose: string, cased: string, entry: string) => {
    if (CASE_SENSITIVE.has(entry.toLowerCase())) return mentionsAsAcronym(cased, entry);
    if (PACK.speakerOnlyAuthorities.includes(entry)) return mentionsAsSpeaker(prose, entry);
    return mentions(prose, entry);
  };
  const namedAuthorities = PACK.authorityMentions.filter((a) =>
    authorityIn(proseOnly, proseOnlyCased, a),
  );
  const linksAreOfficial =
    channel === "sms" && allLinksOnLegitDomains(urlMatch, PACK, namedAuthorities, blocklist);
  if (
    PACK.authorityMentions.some((a) => authorityIn(lower, text, a)) &&
    !isOwnDomainSender(channel, options?.senderDomain, PACK) &&
    // ...and not when every link in the message goes to that agency's own
    // domain. "Verify directly via official channels" is wrong advice for a
    // message whose only link IS the official channel. A real Australia Post
    // tracking SMS scored 55/likely_scam here — the same score as an outright
    // lookalike (revenue-ie.top) — which is the failure this prevents.
    !linksAreOfficial
  ) {
    // Naming an agency is not by itself evidence of anything: every genuine
    // message from the ATO says "ATO", and the real AusPost delivery notice
    // says "AusPost". Uncorroborated, this rule scored a 25 on ordinary mail
    // and told the reader to "verify directly via official channels" about a
    // message that had already arrived through one.
    //
    // What separates the scam is never the mention — it is what the mention is
    // paired with: a link, a callback number, urgency, an actual ask. So the
    // points are held back until something else has already scored. Across
    // every AU corpus case carrying an authority mention this separates the two
    // classes exactly: the benign ones have no other positive signal, the scams
    // all do.
    //
    // The flag is still emitted at zero weight when it stands alone, because
    // the reader should see that we noticed the agency name — silence would
    // read as "nothing here", which is not what was concluded.
    sig.addDeferred(
      "message",
      "Names a government agency, with nothing else unusual in the message — on its own that is ordinary for mail from that agency. Check anything it asks you to do by going to the official app or site yourself, not through this message.",
      "Claims to be from a government agency — verify directly via official channels",
      25,
    );

    // Senders that have publicly removed links from their unsolicited SMS — a
    // link alongside one of these is a scam. Scoped to the confirmed no-link
    // senders so the flag wording stays accurate (toll operators, by contrast,
    // do use links).
    //
    // SMS ONLY. The 2024 commitment covers unsolicited text messages, not
    // email: Australia Post, myGov and the ATO all send legitimate email with
    // clickable links, so applying this to an email flags ordinary mail — and
    // the flag text ("an SMS from one of these bodies...") is then plainly
    // wrong about what was checked. Found when a genuine Australia Post
    // delivery notification scored 38/suspicious on this rule.
    // The official-link exemption applies here too — this rule's premise is
    // "these bodies do not put links in their texts", which cannot be the right
    // call for a link to the body's own domain. It is not repeated in this
    // condition because the enclosing `if` already requires !linksAreOfficial;
    // duplicating it would read as an independent guard that is really the same
    // one. If that outer condition is ever loosened, this branch needs the
    // check added back explicitly — see the officialLinkExemption tests, which
    // assert the no-link-sender flag directly rather than through the outer rule.
    if (channel === "sms" && urlMatch && mentionsAny(lower, PACK.noLinkSenders)) {
      sig.add("message", PACK.noLinkSendersFlag, 15);
    }
  }

  // Agency moves the case onto WhatsApp/Telegram (2026-10-06 roadmap D2 /
  // #426). Probed 2026-10-06: "ATO notice: ... contact our officer on WhatsApp
  // +61 ..." scored safe 0. Both halves are required — a named agency (prose
  // only, so a link's hostname can't supply it) and an explicit instruction to
  // continue on the app — so "message me on WhatsApp" from a friend is
  // untouched. Opt-in per pack: see authorityMessagingAppFlag. The gap is
  // bounded and excludes sentence ends, so it cannot backtrack across the text.
  if (
    PACK.authorityMessagingAppFlag &&
    namedAuthorities.length > 0 &&
    /\b(?:contact|message|chat|continue|reach|speak|talk)\b[^.!?]{0,40}\b(?:on|via|through|using)\s+(?:whatsapp|telegram)\b/i.test(proseOnly)
  ) {
    sig.add("message", PACK.authorityMessagingAppFlag, 30);
  }

  // Foreign-authority impersonation (D3 / #103 / AFP May 2026). Kept separate
  // from authorityMentions because the reasoning is different and stronger: an
  // authority with no enforcement jurisdiction here demanding payment is a scam
  // signal on its own, rather than a "verify via official channels" prompt.
  // Scored +35 (vs +25).
  if (mentionsAny(lower, PACK.foreignAuthorityMentions)) {
    sig.add("message", PACK.foreignAuthorityFlag, 35);
  }

  // Consumer brands impersonated in SMS but not government agencies, so they get
  // their own flag wording. Which brands these are is regional, so the lists
  // come from the pack; the `word` list is matched on boundaries because short
  // names like "agl" would otherwise fire on "bagel" and "flagship".
  const shortBrandHit = BRAND_MENTIONS.word.some((b) =>
    new RegExp(`\\b${b}\\b`, "i").test(lower));

  // containsLoose, not mentions: these entries exist to catch the GLUED form a
  // scam domain uses — "amazonsupport.tk", "coinspotsecure.com" — which is
  // exactly what a word boundary refuses. Routing them through mentions()
  // dropped "Verify at amazonsupport.tk now" from 20 to 0 with no flags at all.
  // Their protection against firing inside an innocent word is entry length,
  // not an anchor; the short ones live in BRAND_MENTIONS.word, which IS
  // boundary-matched.
  // A brand glued into a hostname is evidence on its own — "amazonsupport.tk"
  // is not something a genuine message contains, and no legitimate sender
  // writes their own name that way. A brand in prose ("Your Amazon order has
  // shipped") is what a genuine message DOES contain, so only that half is
  // deferred. Without this split "Verify at amazonsupport.tk now" scored 0.
  //
  // Entries as the registrable label each would own: "nbn co" is nbnco.
  const brandLabels: ReadonlySet<string> = new Set(
    [...BRAND_MENTIONS.substring, ...BRAND_MENTIONS.word].map((b) => b.toLowerCase().replace(/\s+/g, "")),
  );
  const brandInHostname = [...BRAND_MENTIONS.substring, ...BRAND_MENTIONS.word].some((b) => {
    const brand = b.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // The brand appears inside a hostname label.
    // No leading `[a-z0-9-]*`: under `.test` it changes nothing a match can
    // be, but it made every start position in a long run of letters scan to
    // the end hunting for the dot — quadratic, times the brand list. The
    // trailing run stays inside one label, so 63 (the DNS label maximum)
    // bounds it without refusing any real hostname.
    const glued = new RegExp(`${brand}[a-z0-9-]{0,63}\\.[a-z]{2,}`, "i");
    // …but not as the sender's own registrable domain. The leading class admits
    // a DOT so a subdomain qualifies: "tools.usps.com" and "www.royalmail.com"
    // are the carrier's own tracking pages, and without it every legitimate
    // subdomain read as a squat — which then corroborated the deferred agency
    // row and put a genuine carrier SMS back at 45, the exact double-score this
    // split exists to remove.
    //
    // The trailing guard keeps that dot safe: the brand must end the host, so
    // "usps.com.evil.tk" and "royalmail.com.secure-pay.tk" (the real domain used
    // as a PREFIX of the attacker's) and "myusps.net" are all still caught. The
    // optional second suffix group admits a two-part public suffix —
    // "nzpost.co.nz", "auspost.com.au" — which a single-label guard rejected,
    // putting a genuine NZ Post SMS at 45.
    //
    // The lookahead rejects a further host character OR a dot that begins
    // another label, but not a bare trailing dot: "Details at www.nzpost.co.nz."
    // ends a sentence, and reading that period as part of the host scored the
    // message 45 too.
    const ownDomain = new RegExp(
      `(?:^|[\\s/@.])${brand}\\.[a-z]{2,}(?:\\.[a-z]{2,})?(?![a-z0-9-]|\\.[a-z0-9-])`,
      "i",
    );
    // …nor only ever inside another listed brand's own site. Judged alone, a
    // short entry reads a longer one's real domain as a squat of itself — "nbn"
    // in nbnco.com.au. See gluedOnlyOnListedBrandSites.
    return (
      glued.test(lower) &&
      !ownDomain.test(lower) &&
      !gluedOnlyOnListedBrandSites(lower, glued, brandLabels, PACK.brandSuffixes)
    );
  });
  if (shortBrandHit || BRAND_MENTIONS.substring.some((b) => !paymentApps.has(b) && containsLoose(lower, b))) {
    // Deferred for the same reason as the agency mention above: naming a brand
    // is what a genuine message from that brand does. Left scored, it also
    // became the agency mention's corroboration — postal operators sit in BOTH
    // lists in GB, US, NZ and IE (AU is the only pack where they do not
    // overlap), so one mention scored twice and each half propped up the other.
    // "USPS: your package is out for delivery today. No action needed." reached
    // likely_scam (45) while its AU twin scored 0.
    if (brandInHostname) {
      sig.add("message", "Claims to be from a well-known company — verify by logging in directly through the official app or website, not via any link in this message", 20);
    } else {
      // A link to the brand's own site is the same kind of fact as its name —
      // it is where the genuine message sends you — so it may not settle this
      // row (see pointsOnlyAtNamedBrand). Anything else that scores still does:
      // urgency, an ask, a call-back prompt.
      //
      // That reaches the overlap above as well. In GB, US, NZ and IE the postal
      // sites are on legitDomains, so the agency row already stands down for a
      // text linking to one, and this row was all that was left: "Royal Mail:
      // your parcel is out for delivery today. Track it at
      // https://www.royalmail.com/…" scored 35, as did its USPS, NZ Post and
      // An Post twins.
      //
      // An email has a sender domain, and a body link must not stand in for it.
      // So there the sender has to be a listed organisation's own domain too.
      const onlyNamedBrand =
        channel === "sms"
          ? urlMatch !== null && pointsOnlyAtNamedBrand(scannable, proseOnly, urlMatch, PACK)
          : isBrandsOwnEmail(text, PACK);
      const ownSiteLink = onlyNamedBrand ? linkRow : undefined;
      sig.addDeferred(
        "message",
        "Names a well-known company, with nothing else unusual in the message — on its own that is ordinary for mail from that company. If it asks you to do something, go to the official app or website yourself rather than through this message.",
        "Claims to be from a well-known company — verify by logging in directly through the official app or website, not via any link in this message",
        20,
        { notCorroboratedBy: ownSiteLink },
      );
    }
  }

  // The fake-transaction callback — see `signals/callbackSms`. Scored here on SMS
  // and by `checkEmail` on email, but asked about on both: the two call rows
  // below read the same facts and stand down for it whichever pass scores it.
  const callbackComposite = isTransactionCallback(text);
  if (channel !== "email") {
    addCallbackSmsSignals(sig, text, PACK, channel);
  }

  // Asks to call back a number
  //
  // Suppressed when the callback composite above already fired: both read the
  // same "call ... to cancel/us/now/back" fact, so scoring both double-counts
  // one observation. Without this, the GB Barclays acceptance case in #463
  // would reach 50 (30 + 20) rather than the 30 the issue specifies — one row
  // carrying the evidence once. Where the lure also names a brand the engine
  // already defers (IE's AIB, for instance), that row is untouched by this
  // guard and can still corroborate — see __tests__/callbackSmsBenignCorpus
  // for the measured number and why it differs from the issue's estimate.
  if (!callbackComposite && CALL_PROMPT.test(withoutCardNumberAdvice(text))) {
    const asksYouToCall = "Asks you to call a number — scammers use this to run up your phone bill or gather info";
    if (onlyOffersToAnswerQuestions(text)) {
      sig.addDeferred(
        "message",
        "Gives a number to call if you have questions, with nothing else unusual in the message — that is ordinary on a bill or a booking. If you do want to ring, use the number on the company's own website or a past bill rather than the one in this message.",
        asksYouToCall,
        20,
        { discountable: true },
      );
    } else {
      sig.add("message", asksYouToCall, 20);
    }
  }

  // Crypto-exchange TOAD composite (D6 / #123). An exchange name plus a phone
  // number to ring and no link is the telephone-oriented attack: the scam runs
  // on the call, where a "support agent" walks the victim through handing over
  // 2FA codes or moving funds to a "safe wallet". Real exchanges never phone
  // customers about account security. Requires an explicit number so ordinary
  // "your CoinSpot deposit cleared" texts stay unflagged.
  //
  // Brands come from the pack's callback list (base crypto names plus the
  // region's own exchanges) rather than a hardcoded AU trio, and the flag names
  // whichever brand actually matched — the old copy asserted "CoinSpot, Swyftx
  // and Binance" to every region.
  const cryptoToadHit = CRYPTO_TOAD_BRANDS.find((b) => containsLoose(lower, b));
  // A dialable number only, not any long run of digits — see hasDialableNumber.
  const hasPhoneNumber = hasDialableNumber(text);
  const mentionsCalling = /\bcall\b|\bphone\b|\bcontact (support|us)\b|\bhelpline\b/i.test(text);
  const hasUrl = /https?:\/\/|www\.|\.[a-z]{2,}\//i.test(text);

  // Suppressed when the callback composite above already fired: both reach
  // the same conclusion from the same transaction-claim-plus-call-no-link
  // shape when the lure happens to also name a crypto exchange — "CoinSpot:
  // Your withdrawal of $1,249.00 was processed. If you did not authorise
  // this, call 1800 035 544 to cancel." triple-stacked to likely_scam 80
  // (brand mention + this row + the callback composite) before this guard,
  // for one underlying observation.
  if (!callbackComposite && cryptoToadHit && hasPhoneNumber && mentionsCalling && !hasUrl) {
    sig.add("message", `Crypto exchange asking you to phone them — ${cryptoToadHit} and other exchanges never ring customers or ask you to call about account security. The scam happens on the call: they'll talk you through handing over 2FA codes or moving funds to a "safe wallet". Hang up and log in through the official app instead.`, 30);
  }

  // Grammar/typo signals.
  //
  // Word-boundaried, because these are short tokens matched against free text
  // and the unanchored form fired inside ordinary words: "ur account" matched
  // inside "yo|ur account| settings" and "fo|ur account|s", so every message
  // containing "your account" was flagged for typos it does not have. Same
  // collision class the pack lists guard against in __tests__/packShadowing —
  // a short needle matching inside a longer legitimate word.
  //
  // "pls"/"plz"/"ur" need the boundary most; "recieve"/"reciept" are already
  // unambiguous misspellings but are anchored too, for consistency.
  const typos = text.match(/\brecieve\b|\breciept\b|\bur\s+account\b|\bu\s+have\b|\bpls\b|\bplz\b|\bkindly\b/gi);
  if (typos && typos.length > 0) {
    sig.add("message", "Spelling/grammar patterns common in scam messages", 10);
  }

  // Named fraudulent investment platforms (D4 / #104). ASIC/Scamwatch have
  // explicitly warned against these exact names — a single match is a
  // high-confidence scam signal with essentially no legitimate use case.
  const platformHit = namedFakePlatform(lower, PACK);
  if (platformHit) {
    sig.add("message", PACK.fakeInvestmentPlatformFlag(platformHit), 50);
  }

  // myID forced re-registration phishing (D6 / #106). Dedicated wording rather
  // than a govMentions entry, because these are "digital identity" phrases, not
  // an agency name — the govMentions "claims to be a government agency" flag
  // would read wrong here.
  if (mentionsAny(lower, MYID_REREG_PHRASES)) {
    sig.add("message", PACK.identityReregFlag, 25);
  }

  const score = Math.min(sig.total(), 100);
  return scoreToResult(score, sig, "SMS", PACK.coverage, PACK.reportingBody, looksNonEnglish(text));
}

// ── The SVG-attachment guard ───────────────────────────────────────────────
//
// Find the `.svg` token, then ask what precedes it. The previous shape asked
// both questions in one pattern, with three variable-length lookbehinds
// (`{0,200}`) in front of the token — and a lookbehind of variable length is
// re-tried at every position in the text, so the cost grew with the SQUARE of
// the message length. Measured through `checkEmail`: 169ms at 16 KB, 2.1s at
// 64 KB, 8.1s at 128 KB, with profiling putting 1757 of ~1850 samples in two of
// those four patterns. This entry point is the one behind forward-to-check, so
// the text is attacker-chosen by construction — it is whatever was in the mail
// somebody forwarded.
//
// Splitting the two questions is what makes it linear, and it is also the
// clearer statement of the rule: *is this token an attachment, and is it near
// attachment language*. `bareHost.ts` went the same way for the same class of
// question about hostnames — find the candidate, then decide with a guard.
//
// Every exclusion below is a measured false positive rather than a precaution.

/** Attachment language proper, not a bare verb — see `isAssetReference`. */
const ATTACH_WORD = String.raw`attach(?:ment|ments|ed|ing)?|enclosed`;
/** Payload framing, which stands in for an attachment word. */
const PAYLOAD_NOUN = String.raw`invoice|statement|receipt|remittance`;

/** A run of the characters a filename is made of. */
const FILENAME_RUN = /[\w.-]+/g;
const WORD_CHAR = /\w/;

/**
 * Each filename ending `.svg` in a line, with where it starts. Found first,
 * judged second.
 *
 * Gives exactly what `/\b[\w.-]+\.svg\b/gi` matched, in linear time. That
 * pattern was quadratic on a long run of filename characters with no `.svg`
 * boundary at its end, such as a host built of many short labels: from each
 * word start in the run, `[\w.-]+` ran to the end of the run and backed off
 * looking for `.svg`. Measured through `checkEmail`: 12ms at 8 KB, 160ms at
 * 32 KB, against an `analyzeContent` that is otherwise linear.
 *
 * The pattern's matches can be read off each maximal run directly. A run's
 * left edge is a word boundary only if its first character is a word
 * character. Otherwise the first boundary in the run is its first word
 * character, so that is where a match starts. Greedy `[\w.-]+` then backs off
 * to the run's LAST `.svg` that is followed by a boundary, which is the end of
 * the run or a `.` or `-`. That consumes every candidate in the run, so each
 * run holds at most one match.
 */
function* svgTokens(line: string): Generator<{ token: string; start: number }> {
  FILENAME_RUN.lastIndex = 0;
  for (let m = FILENAME_RUN.exec(line); m !== null; m = FILENAME_RUN.exec(line)) {
    const run = m[0];
    let first = 0;
    while (first < run.length && !WORD_CHAR.test(run[first])) first++;
    const lower = run.toLowerCase();
    for (let dot = lower.lastIndexOf(".svg"); dot > first; dot = lower.lastIndexOf(".svg", dot - 1)) {
      const after = dot + 4;
      if (after === run.length || !WORD_CHAR.test(run[after])) {
        yield { token: run.slice(first, after), start: m.index + first };
        break;
      }
    }
  }
}

/** How far either side of the token the attachment language may sit. */
const ATTACH_WINDOW = 40;
const PAYLOAD_WINDOW = 20;

/**
 * How far back to look for the attribute or scheme that would make this token
 * an asset reference.
 *
 * The old lookbehinds used 200, and the bound is kept: a `src="…"` whose value
 * runs longer than this before reaching the filename is not a shape real mail
 * produces. Bounded here it costs one fixed-size slice per token rather than a
 * re-scan of the whole message per position.
 */
const ASSET_CONTEXT = 200;

/**
 * Is this `.svg` an asset reference — a logo, a tracking pixel — rather than a
 * file being sent?
 *
 * `.svg` is an everyday asset suffix, sitting in the image references at the
 * foot of most marketing mail, which is precisely the mail this app is handed.
 * Three shapes, each one a flag a real email used to get:
 *
 *   · an absolute URL (`https://cdn.example.com/logo.svg`);
 *   · a quoted attribute value (`<img src="/assets/logo.svg">`);
 *   · an unquoted or root-relative one (`<img src=/assets/logo.svg>`,
 *     `<img src=logo.svg>`), which the quoted shape alone misses.
 *
 * Asked of the text immediately before the token, so each is a fixed-cost test
 * anchored at the end of a short slice rather than a lookbehind the engine
 * re-tries from every position.
 */
function isAssetReference(before: string): boolean {
  // Anchored at the END of the slice with `$`, which is what makes these
  // equivalent to the lookbehinds they replace: the question is what sits
  // immediately before this token, not whether the shape appears anywhere.
  return (
    /https?:\/\/[^\s"']*$/i.test(before) ||
    /(?:src|href)\s*=\s*["'][^"']*$/i.test(before) ||
    /(?:src|href)\s*=\s*[^\s"'<>]*$/i.test(before)
  );
}

/**
 * Does the message present a `.svg` as something it is sending?
 *
 * Returns the token, so the caller's dedup against the generic
 * open-attachment rule keeps working unchanged.
 *
 * Both orders are checked for each cue, which is what the four patterns did:
 * the attachment word may precede the filename ("the attached invoice.svg") or
 * follow it ("statement.svg is attached"). The windows differ between the two
 * cue kinds and are preserved exactly — a payload noun is weaker evidence than
 * an attachment word, so it has to sit closer.
 */
function hasAttachedSvg(text: string): string | null {
  // Line-scoped, because the original patterns used `[^\n]` for the gap and so
  // never matched across a newline. That was load-bearing rather than
  // incidental: the standard marketing header puts "View in browser" and a logo
  // reference on one line and the body below, and matching across lines made
  // every such email a phishing hit.
  for (const line of text.split(/\r?\n/)) {
    for (const { token, start } of svgTokens(line)) {
      const end = start + token.length;
      if (isAssetReference(line.slice(Math.max(0, start - ASSET_CONTEXT), start))) continue;

      // The window INCLUDES the token, which is deliberate and was measured
      // rather than chosen: the cue is allowed to sit inside the filename, and
      // the old patterns allowed it because their gap was lazy and could be
      // empty. `remittance-advice.svg` on its own is a hit today, and so is
      // `receipt-8821.svg` — which is the common real shape, since the attacker
      // names the file to look like the document it claims to be.
      //
      // Excluding the token looked tidier and dropped a pinned case, which is
      // the whole reason the pin was written first.
      const near = (window: number, cue: string): boolean => {
        const re = new RegExp(String.raw`\b(?:${cue})\b`, "i");
        return re.test(line.slice(Math.max(0, start - window), end + window));
      };
      if (near(ATTACH_WINDOW, ATTACH_WORD) || near(PAYLOAD_WINDOW, PAYLOAD_NOUN)) {
        return token;
      }
    }
  }
  return null;
}

const SVG_DATA_URI = /data:image\/svg\+xml[;,]/gi;

/**
 * Does the message link to an SVG carried whole inside a `data:` URI?
 *
 * The same trick as an attached `.svg` with no filename for hasAttachedSvg to
 * find. An embedded logo or background is the ordinary use, so one that is an
 * image source or a CSS `url()` does not count; what is left is a link to open.
 */
function linksToInlineSvg(text: string): boolean {
  return [...text.matchAll(SVG_DATA_URI)].some(({ index }) => {
    const before = text.slice(Math.max(0, index - 20), index);
    return !/(?:\bsrc(?:set)?|xlink:href)\s*=\s*(?:3D)?["']?$|url\(\s*(?:["']|&quot;)?$/i.test(before);
  });
}

/**
 * PayPal or QuickBooks as what the caller claims to be selling or guarding.
 *
 * Kept out of the packs' `callbackBrands`, where a bare mention is enough.
 * These two are named on other companies' genuine mail — "paid with PayPal",
 * "powered by QuickBooks" — and a booking confirmation with a number to cancel
 * would have scored 45. "Intuit" is absent because it is inside "intuitive".
 */
const PAYMENT_BRAND_AS_SUBJECT =
  /(?<!\b(?:from|with|via|using|through|by|to)\s(?:your\s)?)\b(?:paypal|quickbooks)\b[^.!?\n]{0,30}\b(?:account|subscription|renew(?:al|ed|s)?|plan|support|membership)\b/i;

// ────────────────────────────────────────────────────────────────────────────
// Email checker
// ────────────────────────────────────────────────────────────────────────────

export function checkEmail(text: string, blocklist?: HostLookup, region?: RegionInput): CheckResult {
  const PACK = resolveRegionPack(region);
  const {
    suspiciousTlds: SUSPICIOUS_TLDS,
    callbackBrands: CALLBACK_BRANDS,
    officialSenderNames: OFFICIAL_SENDER_NAMES,
    trustedHostSuffixes: TRUSTED_HOST_SUFFIXES,
  } = PACK;
  const sig = new Signals();
  const lower = text.toLowerCase();

  // Reuse SMS signals for body content. The region must be forwarded — without
  // it every email check ran the default (AU) signal set regardless of the
  // caller's region, so a UK email was scored against Australian agencies and
  // brands while the URL and SMS checkers correctly used the UK pack.
  // Parsed up front so the shared body analysis can tell "names an agency" from
  // "actually came from that agency" — see isOwnDomainSender.
  const senderHeaders = parseEmailHeaders(text);
  const smsCheck = checkSms(text, blocklist, region, {
    channel: "email",
    senderDomain: senderHeaders.fromAddress ? domainOf(senderHeaders.fromAddress) : undefined,
  });
  // Email gets a bit more lenience than the same words in an SMS.
  sig.merge("message", smsCheck, 0.7);

  // The registry's share of the body, scored here rather than inside the pass
  // above — which skips it on this channel for exactly this reason.
  //
  // The 0.7 is right for keyword rows: a long email has more room to use an
  // ordinary word. A gate that needs several independent conditions does not get
  // likelier by chance with length, and discounting one drops its verdict a tier.
  // These rows never go through `merge`, so each signal's declared email weight is
  // the weight that reaches the score.
  //
  // Placed immediately after the merge so the evidence keeps the order a reader
  // saw before the conversion: body rows, then the sender and link analysis.
  //
  // Ordered as `checkSms` scores them, so the evidence list reads the same whichever channel the
  // text arrived on.
  // The splice rule first is the load-bearing part: it is the row that explains
  // why the keyword rows found nothing.
  //
  // Worth stating as a rule rather than a preference, because getting it wrong
  // is invisible. Nothing here asserts an order, every pin asserts points and
  // row counts, and a reader comparing an SMS verdict with the email verdict for
  // the same text is the only one who would notice. The first version of this
  // block had ClickFix and the family gate the other way round, under a comment
  // claiming it matched `checkSms`.
  //
  // Task payment, the messaging gate and the callback come last because that is
  // where `checkSms` scores them.
  addSplicedWordingSignals(sig, text, PACK, "email");
  addFamilyImpersonationSignals(sig, text, PACK, "email");
  addSettlementRedirectSignals(sig, text, PACK, "email");
  addWalletUpdateSignals(sig, text, PACK, "email");
  addEndorsementSignals(sig, text, PACK, "email");
  addFalseAlertSignals(sig, text, PACK, "email");
  addCoercionScriptSignals(sig, text, PACK, "email");
  addClickFixSignals(sig, text, PACK, "email");
  addTaskPaymentSignals(sig, text, PACK, "email");
  addMessagingHijackSignals(sig, text, PACK, "email");
  addUpfrontFeeSignals(sig, text, PACK, "email");
  addPressureScriptSignals(sig, text, PACK, "email");
  addInvestmentTipSignals(sig, text, PACK, "email");
  addCallbackSmsSignals(sig, text, PACK, "email");

  // Header-aware sender analysis: parse From / Reply-To / Return-Path and flag
  // display-name masking and From≠Reply-To spoofing.
  const headers = parseEmailHeaders(text);
  if (headers.fromAddress) {
    const senderDomain = domainOf(headers.fromAddress);
    const suspTlds = SUSPICIOUS_TLDS.find((t) => senderDomain.endsWith(t));
    if (suspTlds) {
      sig.add("sender", `Sender email uses a dodgy domain extension (${suspTlds})`, 30);
    }
    // Impersonation pattern: the sender claims an official name from a domain
    // that is not that organisation's. Naming one is not enough; see claimsToBe.
    // Both the names and the domains that count as matching are regional; a
    // region with no national suffixes skips the rule rather than calling every
    // sender an impersonator.
    const said = { display: headers.fromDisplay, subject: headers.subject, body: bodyAfterHeaders(text) };
    // A forwarded scam makes its claim in the inner From line, so that sender is
    // judged as well, on its own address.
    const inner = forwardedSender(said.body);
    const falselyClaims = (domain: string, claim: typeof said) =>
      domain !== "" && !isOrganisationHost(domain, PACK) &&
      OFFICIAL_SENDER_NAMES.some((name) => claimsToBe(name, claim));
    if (TRUSTED_HOST_SUFFIXES.length > 0 &&
        (falselyClaims(senderDomain, said) ||
          (inner !== null && falselyClaims(inner.domain, { ...said, display: inner.display })))) {
      sig.add("sender", `Sender claims to be official but domain doesn't match — textbook impersonation`, 40);
    }
  }

  // Identity spoofing signals (display-name masking, From≠Reply-To, Return-Path)
  const identity = analyseEmailIdentities(headers);
  sig.merge("sender", identity, 1);

  // Generic greeting
  if (/dear (customer|user|member|valued|account holder|sir|madam)/i.test(text)) {
    sig.add("sender", "Generic greeting (e.g. 'Dear Customer') — legit orgs use your actual name", 15);
  }

  // Asks to open attachment
  const opensAttachment = /open.{0,20}(attachment|file|document|invoice)/i.test(text);
  if (opensAttachment) {
    sig.add("sender", "Prompts you to open an attachment — common malware delivery method", 25);
  }

  // SVG phishing attachment (D6 / 2026-08-09 roadmap / APWG Q2 2026, Proofpoint,
  // Any.run). SVG attachments carry embedded JavaScript redirecting to a
  // credential-harvest page, slip past scanners that only inspect Office and
  // PDF, and render directly in the browser when opened.
  //
  // The hard part: .svg is also an ordinary asset extension, appearing in the
  // logo and tracking-pixel references at the foot of most marketing email —
  // precisely the mail this app is handed. So it only counts when it is the
  // thing being *sent*, via two narrow halves, both learned from review:
  //
  //   - The cue must be attachment language proper, not a bare verb. Accepting
  //     see/open/download/view made "View in browser <img …/logo.svg>" — the
  //     standard marketing header — a phishing hit. Those verbs count only when
  //     they govern an attachment noun.
  //   - The trailing half must not accept bare "file"/"document": "our logo.svg
  //     file lives in the shared drive" is office chatter. It needs an explicit
  //     attachment word, or a payload-framing noun (invoice, statement,
  //     receipt, remittance).
  //
  // The URL guard is independent: an .svg in an href/src is an asset reference,
  // so scheme-prefixed URLs and attribute values are excluded, quoted or not —
  // `<img src=/assets/logo.svg>` is as ordinary as the quoted absolute form.
  //
  // Scored below likely_scam on purpose: this is a delivery-mechanism signal,
  // not proof of intent — see the +25 interaction note at the scoring line.
  const svgMatch = hasAttachedSvg(text);
  if (svgMatch) {
    sig.add("sender", "SVG file attached — SVG attachments are a known phishing delivery trick: the file looks like an image but can carry hidden code that opens a fake login page in your browser. Legitimate invoices and statements are not sent as .svg.");
    // De-duplicated against the generic open-attachment rule above, but only
    // when both are describing the *same* attachment. "Please open the attached
    // invoice.svg" is one file and both rules match it — charging 25 + 20
    // double-counts a single fact and landed it on exactly 45, the likely_scam
    // boundary, purely by arithmetic.
    //
    // The test is locality, not a whole-text boolean: an email can legitimately
    // say "open the attached remittance advice" in one paragraph and carry a
    // separate invoice.svg in another. Those are two attachments and two
    // independent facts, so the SVG charge still applies. Keying off
    // `opensAttachment` alone suppressed it there too, which under-scored a
    // strictly worse email than the single-file case.
    //
    // Where both do describe one file, the SVG flag still replaces the generic
    // wording with the specific warning; it just doesn't stack a second charge.
    const opensSameFile =
      opensAttachment &&
      new RegExp(String.raw`open.{0,20}(?:attachment|file|document|invoice)[^\n]{0,20}?\.svg\b`, "i").test(text);
    if (!opensSameFile) sig.add("attachment", "Attachment is presented as a document to open", 20);
  } else if (linksToInlineSvg(text)) {
    sig.add("link", "Links to an SVG file built into the message — a known phishing trick: it opens like an image but can carry a whole fake login page. Don't open it.", 20);
  }

  // Device code / OAuth token phishing (D4 / #75 / FBI PSA260521). Attackers
  // abuse Microsoft's OAuth device-code flow to steal a session token with no
  // fake login page — the victim enters the code on the real microsoft.com but
  // authorises the attacker's device. Legitimate device-code flows are
  // user-initiated (e.g. smart-TV sign-in) and don't arrive unsolicited.
  const deviceCodeHit =
    /enter\s+(this\s+)?device\s+code/i.test(text) ||
    /your\s+device\s+code\s+is/i.test(text) ||
    /microsoft\.com\/devicelogin/i.test(text) ||
    /device\s+auth(orization)?\s+code/i.test(text) ||
    /activate\s+(your\s+)?new\s+device/i.test(text) ||
    /verify\s+(your\s+)?new\s+device/i.test(text);
  if (deviceCodeHit) {
    sig.add("sender", "Device code phishing — scammers abuse Microsoft's OAuth device login flow to steal your account access without a fake login page. Do not enter any code at microsoft.com/devicelogin unless YOU initiated the login.", 30);
  }

  // TOAD / callback phishing (D2 / #102). A fake subscription or purchase
  // invoice naming a cover brand, quoting a large charge, telling you to call to
  // dispute it, and containing NO link. The four-factor compound is very
  // specific — a genuine renewal email always links back to the vendor's site,
  // so hasNoUrl alone rules most legitimate mail out. Scamwatch "Fake purchase
  // callback scam" alert (June 2026).
  // Boundary-matched for short entries: the Irish pack carries "eir", which as a
  // bare substring hits "their" and "receiving" — enough to satisfy the brand
  // half of this compound on ordinary prose.
  const callbackBrandHits = mentionsCount(lower, CALLBACK_BRANDS);
  const hasCallToDispute =
    /call\s.{0,30}(dispute|cancel|reverse|refund|unauthori[sz]ed)/i.test(text) ||
    /to\s+(dispute|cancel|reverse)\s+(this|the)\s+(charge|payment|order|invoice|subscription)/i.test(text);
  const hasLargeAmount = /\$\s*[2-9]\d{2}|\$\s*[1-9]\d{3}/.test(text);
  const hasNoUrl = !/https?:\/\//i.test(text);

  const namesCoverBrand =
    callbackBrandHits >= 1 || (PAYMENT_BRAND_AS_SUBJECT.test(text) && hasDialableNumber(text));

  if (namesCoverBrand && hasCallToDispute && hasLargeAmount && hasNoUrl) {
    sig.add("sender", "Fake subscription callback scam — this looks like a fraudulent invoice designed to make you call a scammer. No legitimate company sends a billing dispute this way. Do not call the number.", 45);
  } else if (callbackBrandHits >= 2 && hasCallToDispute) {
    sig.add("sender", "Possible fake invoice callback scam — multiple fake-subscription brand names combined with a call-to-dispute pattern.", 25);
  }

  const score = Math.min(sig.total(), 100);
  return scoreToResult(score, sig, "Email", PACK.coverage, PACK.reportingBody, looksNonEnglish(text));
}

// ────────────────────────────────────────────────────────────────────────────
// Phone number checker
// ────────────────────────────────────────────────────────────────────────────

export function checkPhone(number: string, region?: RegionInput): CheckResult {
  const PACK = resolveRegionPack(region);
  const intel = analysePhone(number, region);
  const sig = new Signals();

  const spoofPoints = SPOOFING_POINTS[intel.spoofingRisk];

  // The observations about this number, scored from the registry rather than
  // from ten inline branches. Each is an independent weighted fact — a line
  // type, wangiri, the originating country — which is exactly what a SignalDef
  // holds, and the order is preserved because the evidence list is rendered in
  // the order it was found.
  //
  // What stays below is pass-level and genuinely not a signal: the spoofing
  // assessment belongs to the number rather than to any observation and gets no
  // row of its own, the floor's weight depends on whether anything else fired,
  // and the note-coverage filter asks about rows already collected. See the
  // note at the end of signals/phone.ts for why those were not forced into the
  // registry's shape during a conversion meant to change nothing observable.
  for (const row of registryScore(
    {
      channel: "phone",
      pack: PACK,
      original: number,
      body: number.toLowerCase(),
      // Left absent rather than `[number]`: a phone number is not prose and
      // nothing here splits one, so claiming a tokenisation would have handed a
      // future `reads: ["words"]` signal a one-element answer that looks valid.
      phone: intel,
    },
    PHONE_SIGNALS,
  )) {
    sig.add(row.source, row.text, row.points);
  }

  // The spoofing assessment is a property of the number itself rather than of
  // any one observation, so it rides on the first note that is not already
  // covered above. With no note to carry it, it becomes its own row: the points
  // are real and have to be visible somewhere or the evidence stops adding up.
  // Order matters and matches the original: the "nothing found" floor is
  // decided on the observations above, BEFORE spoofing notes are appended. A
  // number whose only evidence is a spoofing note still earns the floor.
  const fresh = intel.spoofingNotes.filter(
    (note) => !sig.texts().some((f) => f.includes(note.slice(0, 20))),
  );

  // The spoofing assessment belongs to the number, not to any one observation,
  // so it rides on the first row that is not already covered above. Ordering
  // matches the original: the "nothing found" floor is decided on the
  // observations, before the spoofing notes are appended, and that row absorbs
  // the spoofing points when there is no note to carry them -- the original
  // emitted exactly one flag for a clean number and this keeps that true.
  const nothingFound = sig.length === 0;
  if (nothingFound) {
    // The floor is Math.max(total, 15) against a total that already included
    // the spoofing points, so this row carries the difference and `fresh`
    // below carries the rest -- or all of it, when there is no note.
    sig.add(
      "phone",
      "No obvious red flags from the number format alone — caller ID can always be spoofed, so stay cautious",
      fresh.length
        ? Math.max(spoofPoints, NOTHING_FOUND_POINTS) - spoofPoints
        : Math.max(spoofPoints, NOTHING_FOUND_POINTS),
    );
  }
  if (fresh.length) {
    fresh.forEach((note, i) => sig.add("phone", note, i === 0 ? spoofPoints : 0));
  } else if (!nothingFound && spoofPoints !== 0) {
    // Points with no note of their own would otherwise leave the rows short of
    // the headline score.
    sig.add("phone", `Caller-ID spoofing risk for this number type: ${intel.spoofingRisk.replace("_", " ")}`, spoofPoints);
  }

  const score = Math.min(sig.total(), 100);
  const result = scoreToResult(score, sig, "Phone Number", PACK.coverage, PACK.reportingBody);
  // Nothing was recognised about a short code, so a low score is an absence of
  // evidence. "Safe" would vouch for a number that was never identified.
  if (intel.shortCode && result.verdict === "safe") {
    result.verdict = "unknown";
    result.details = "This is a short number we can't identify. That isn't a sign of a scam, but it isn't a clean bill of health either.";
  }
  result.phoneIntel = intel;
  return result;
}

// ────────────────────────────────────────────────────────────────────────────
// Custom / free-text checker
// ────────────────────────────────────────────────────────────────────────────

export function checkCustom(text: string, blocklist?: HostLookup, region?: RegionInput): CheckResult {
  const PACK = resolveRegionPack(region);
  const {
    urgencyWords: URGENCY_WORDS,
    rewardWords: REWARD_WORDS,
    requestWords: REQUEST_WORDS,
    identityRereg: MYID_REREG_PHRASES,
  } = PACK;
  const sig = new Signals();
  const lower = text.toLowerCase();

  // Homoglyph splicing — the pasted-text path carries the same evasion as
  // checkSms, and is the likelier one for a message copied out of a client.
  addSplicedWordingSignals(sig, text, PACK, "custom");

  const allSignals = [...URGENCY_WORDS, ...REWARD_WORDS, ...REQUEST_WORDS];
  // Matched through mentions() for parity with checkSms (#233). A raw
  // includes() here meant the same pasted text scored differently depending on
  // which box it was pasted into — "pin" fired inside "spins", "ato" inside
  // "atomic" — and, unlike checkSms, every list was flattened into one count,
  // so the collisions stacked: "The atomic superstore has unclaimed freebies;
  // won't last" reached suspicious (40) on four phantom hits.
  const hits = allSignals.filter((w) => mentions(lower, w));

  if (hits.length > 0) {
    sig.add("message", `Suspicious keywords found: "${hits.slice(0, 4).join('", "')}"`, Math.min(hits.length * 8, 60));
  }

  // Check for embedded URLs
  const urls = text.match(/https?:\/\/[^\s]+/gi);
  if (urls) {
    sig.add("message", `Contains ${urls.length} link(s) — checked separately`);
    const worst = urls.map((u) => checkUrl(u, blocklist, region)).sort((a, b) => b.score - a.score)[0];
    sig.merge("link", worst, 0.5);
  }

  // ClickFix (D3 / #74 / #143). Pasted fake-CAPTCHA page text is the likeliest
  // input path for this here, which is why it is scored on this channel too —
  // but no longer by a second copy of the branch. The same registry call as
  // checkSms, so the two channels cannot drift apart in wording, weight or in
  // which variant wins.
  addClickFixSignals(sig, text, PACK, "custom");

  // Named fraudulent investment platforms (D4 / #104) — mirror of the checkSms
  // rule so pasted ad text / recruitment messages are caught here too.
  const platformHit = namedFakePlatform(lower, PACK);
  if (platformHit) {
    sig.add("message", PACK.fakeInvestmentPlatformFlag(platformHit), 50);
  }

  // myID forced re-registration phishing (D6 / #106) — mirror for pasted email
  // bodies routed through the free-text checker.
  if (mentionsAny(lower, MYID_REREG_PHRASES)) {
    sig.add("message", PACK.identityReregFlag, 25);
  }

  if (sig.length === 0) {
    sig.add("message", "No obvious scam signals found in the text", 10);
  }

  const score = Math.min(sig.total(), 100);
  return scoreToResult(score, sig, "Custom", PACK.coverage, PACK.reportingBody, looksNonEnglish(text));
}

// ────────────────────────────────────────────────────────────────────────────
// Shared helpers
// ────────────────────────────────────────────────────────────────────────────

// Coverage honesty: a "safe" verdict asserts we looked and found nothing. That
// assertion is only true where we have rules to look with. Under partial or no
// regional coverage a low score can equally mean "no rule matched because no
// rule exists", so a clean result is downgraded to "unknown" — not enough to go
// on, rather than a confident pass.
//
// Only the clean case is touched. A positive detection is still a positive
// detection: base signals (shorteners, abused TLDs, credential asks) fire
// everywhere, so anything they caught is reported as found, regardless of
// coverage.
//
// The test is "not full" rather than an enumeration of the tiers that
// downgrade, which is why adding `minimal` needed no change here: a new tier
// must opt *in* to asserting safety by being `full`, never inherit it by being
// absent from a list someone forgot to update.
//
// `languageUncertain` applies the same honesty to an axis RegionCoverage cannot
// see: every keyword list is English regardless of region, so a `full` AU pack
// reading non-English text has no more right to assert "safe" than a `none`
// pack reading English. It downgrades independently of `coverage`, hence the
// check even at `full`. Callers with no prose to judge pass `undefined` rather
// than `false`, so "not applicable" never reads as "checked, and it's English".
function downgradeForCoverage(
  result: CheckResult,
  coverage: RegionCoverage,
  languageUncertain?: boolean,
): CheckResult {
  if (result.verdict !== "safe") return result;
  const coverageGap = coverage !== "full";
  if (!coverageGap && !languageUncertain) return result;

  // Both reasons are named when both apply, rather than one silently eclipsing
  // the other — a partial-coverage region reading a non-English message has
  // two independent grounds to withhold "safe", and dropping either one here
  // would be the same kind of false confidence this function exists to avoid.
  const reasons: string[] = [];
  if (languageUncertain) {
    reasons.push("This doesn't read as English, and our rules are written for English text");
  }
  if (coverageGap) {
    reasons.push("We don't have full scam-detection rules for your region yet");
  }
  const details =
    `${reasons.join(", and ")}, so we can't give this a clean bill of health. ` +
    "Nothing in our universal checks flagged it — but treat that as 'not checked', not 'safe'.";
  return { ...result, verdict: "unknown", details };
}

function scoreToResult(
  score: number,
  sig: Signals,
  category: string,
  coverage: RegionCoverage = "full",
  // Where to report a confirmed scam. Named per region — telling a UK or US
  // user to contact Scamwatch would send them to an agency with no remit
  // over their case.
  reportingBody: string = resolveRegionPack(DEFAULT_REGION).reportingBody,
  // Undefined for checkers with no message body to judge (checkUrl, checkPhone):
  // see the note on downgradeForCoverage above.
  languageUncertain?: boolean,
): CheckResult {
  let verdict: CheckResult["verdict"];
  let details: string;

  // `details` is a one-line summary for surfaces that want one; the web sheet
  // deliberately does not render it (see VerdictBadge), because every value
  // restates copy the sheet already shows. Keep it neutral: the regional
  // register was retired in e5ee74b, and this was the last place it survived.
  if (score < 20) {
    verdict = "safe";
    details = "Nothing here matched our scam patterns — but stay alert anyway.";
  } else if (score < 45) {
    verdict = "suspicious";
    details = "Something here looks off. Don't click any links, share personal info, or send money until you've verified this yourself.";
  } else if (score < 70) {
    verdict = "likely_scam";
    details = "This has strong signs of a scam. Do not engage, click links, or provide any information.";
  } else {
    verdict = "likely_scam";
    details = `This is almost certainly a scam. Delete it, block the sender, and report it to ${reportingBody}.`;
  }

  // Read before finalise(), which settles these rows against this pass's
  // evidence alone. A caller still gathering evidence (the email path, mid-way
  // through its body analysis) re-defers them into its own list instead.
  const unsettled = sig.unsettled();

  // finalise() appends the clamp row when the raw total overshot, so signals and
  // flags are produced from the same list and cannot drift apart.
  const signals = sig.finalise(score);
  const result = downgradeForCoverage(
    { verdict, score, flags: signals.map((x) => x.text), details, category, coverage, signals },
    coverage,
    languageUncertain,
  );
  if (unsettled.size) PENDING.set(result as object, unsettled);
  return result;
}

// ────────────────────────────────────────────────────────────────────────────
// Per-identifier orchestration
// ────────────────────────────────────────────────────────────────────────────
//
// Rather than blend everything into one verdict, pull each distinct identifier
// out of the input and assess it on its own — so a pasted email yields a
// separate card for the sender, each embedded link, and any phone number.

export interface AnalyzedIdentifier {
  kind: "url" | "email" | "phone" | "message";
  value: string;          // raw identifier (or a snippet for "message"); defanged at display
  result: CheckResult;
}

const MAX_CARDS = 5;
/** Link cards shown per message, the worst ones first. */
const MAX_LINK_CARDS = 3;
const URL_GLOBAL = /https?:\/\/[^\s<>"']+/gi;

// Schemeless hostnames — where a host ends in prose — live in `bareHost.ts`,
// shared with the splice signal's strip. Both callers must answer that question
// the same way, and the module is what makes them: a token the strip removes is
// exactly a token this extractor raises a URL card for.

/**
 * Emitted when a shortened link was found but its destination was not resolved.
 *
 * Exported because a client has to be able to *recognise* this case, not merely
 * display it: a bundled engine with no transport hits it for every shortener,
 * and a surface that cannot tell this note apart from an ordinary finding will
 * present an incomplete verdict as a complete one. Consumers match on this
 * constant rather than on the wording, so the sentence stays free to change.
 */
export const UNEXPANDED_SHORTENER_NOTE = "Shortened URL — destination could not be checked";

// Expands a shortened URL and merges the destination analysis into the base result.
// If expansion fails or times out, the base result is returned unchanged.
async function applyExpansion(link: string, base: CheckResult, blocklist?: HostLookup, region?: RegionInput, fetcher?: ExpandFetch): Promise<CheckResult> {
  // A company's mail filter wraps short links like any other, and a redirect can
  // carry one.
  const address = unwrapSecurityLink(link) ?? link;
  const url = [address, ...linksInside(address)].find(isShortened);
  if (url === undefined) return base;

  const { expandedUrl, rawExpandedUrl, hops } = await expandUrl(url, fetcher);
  if (!expandedUrl) {
    // Say so whenever the destination was not resolved, rather than returning a
    // verdict that reads as if it had been assessed. This covers both causes:
    // no transport ("unavailable") and a timeout, missing Location or
    // exhausted hop budget ("failed"). The shortener is all we ever saw, and a
    // silent base result would present that as a complete answer.
    const note = UNEXPANDED_SHORTENER_NOTE;
    return {
      ...base,
      flags: [...base.flags, note],
      signals: [...(base.signals ?? []), { text: note, points: 0, source: "link" as const }],
    };
  }

  // `expandedUrl` passed as the original for the same reason as the call sites
  // above: normaliseForAnalysis punycodes a non-ASCII hostname, so without it
  // a shortener resolving to a homoglyph domain reads as an ordinary IDN. The
  // destination of a shortener is exactly where a hidden lookalike lands.
  // `rawExpandedUrl` is the Location header as sent, before the expander's own
  // `new URL()` resolved and punycoded it — without it the homoglyph check sees
  // an "xn--" host with no script left to inspect, and a shortener hiding a
  // lookalike domain scores as an ordinary IDN. Falls back to `expandedUrl` for
  // callers that construct an ExpandResult without the field.
  const destResult = checkUrl(
    normaliseForAnalysis(expandedUrl),
    blocklist,
    region,
    rawExpandedUrl ?? expandedUrl,
  );
  const destDefanged = defang(expandedUrl);
  // The merged score is the worse of the two, not their sum, so neither side's
  // rows can be read as adding up to it. They are carried as evidence with no
  // points rather than re-attributed to weights they did not produce here.
  const mergedScore = Math.min(Math.max(base.score, destResult.score), 100);
  const sig = new Signals();
  const carry = (from: CheckResult) => {
    const rows = from.signals?.filter((x) => x.source !== "score");
    if (rows?.length) for (const r of rows) sig.add(r.source, r.text);
    else for (const f of from.flags) sig.add("link", f);
  };
  carry(base);
  sig.add("link", `Shortened URL expanded — real destination: ${destDefanged}`);
  carry(destResult);
  if (hops.length > 1) sig.add("link", `Multi-hop chain (${hops.length} redirects) — extra suspicious`);

  const pack = resolveRegionPack(region);
  const merged = scoreToResult(mergedScore, sig, "URL", pack.coverage, pack.reportingBody);
  return { ...merged, score: mergedScore, expandedUrl: destDefanged, category: "URL" };
}

/**
 * Options for a run of the engine.
 *
 * `fetcher` is the network transport used to unshorten links. Omitting it means
 * the engine makes no network calls of any kind, and shortened URLs are
 * reported as unexpanded rather than silently assessed on the shortener alone.
 * Server callers pass fetch; see the transport contract in lib/urlExpander.ts.
 */
export interface AnalyzeOptions {
  fetcher?: ExpandFetch;
}

export async function analyzeContent(content: string, blocklist?: HostLookup, region?: RegionInput, options?: AnalyzeOptions): Promise<AnalyzedIdentifier[]> {
  const raw = content.trim();
  if (!raw) return [];

  // Refang before anything else looks at the input. Defanging ("hxxp://evil[.]tk")
  // is how security-aware people share a suspicious link without making it
  // clickable, so it is ordinary input — but every extractor here requires a
  // literal http(s)://, so those submissions previously matched nothing and fell
  // through to generic message analysis scoring 0. The people most careful with
  // a scam link got the least protection, and our own defanged verdict output
  // could not be pasted back in.
  //
  // This is a string transformation for analysis only; nothing is ever fetched.
  // Fold Unicode confusables first, on the same terms as refang below: a string
  // transformation for analysis only, nothing is ever fetched. Zero-width
  // characters and dash lookalikes split a hostname during extraction, so
  // "com<U+200B>mbank-secure-login.tk" was extracted as "mbank-…" and lost its
  // brand-impersonation flag while rendering identically to the victim.
  //
  // Before refang rather than after, because refang keys off literal ASCII
  // "[.]" and "hxxp". A defanged link written with full-width brackets
  // ("evil［.］tk") survives refang untouched if it runs first, and normalising
  // afterwards cannot recover it — the defang markers are gone from the
  // extractor's view but the dot never came back. Normalising first folds them
  // to ASCII so refang sees the form it was written for. On every other input
  // the two orders produce identical output.
  const normalised = normaliseUnicode(raw);

  const wasDefanged = isDefanged(normalised);
  const text = wasDefanged ? refang(normalised) : normalised;

  const type = detectType(text);
  const ids = extractIdentifiers(text);
  const headers = parseEmailHeaders(text);
  const out: AnalyzedIdentifier[] = [];

  // Distinct URLs found anywhere in the input (trailing punctuation trimmed),
  // plus schemeless hostnames — scam SMS routinely drops the scheme, and those
  // previously produced no URL card at all. See extractBareHosts.
  const schemed = (text.match(URL_GLOBAL) || []).map((u) => stripTrailingPunctuation(u));
  const bare = extractBareHosts(text, resolveRegionPack(region).suspiciousTlds);
  const distinct = Array.from(new Set([...schemed, ...bare]));
  const candidates =
    distinct.length <= MAX_LINKS_CHECKED
      ? distinct
      : [...distinct.slice(0, MAX_LINKS_CHECKED / 2), ...distinct.slice(-MAX_LINKS_CHECKED / 2)];
  // The worst few, not the first few: three harmless links in front hid the
  // fourth. Sorting is stable, so links that score the same keep their order.
  const urls = candidates
    // `u` as well as the normalised form: normalisation punycodes a non-ASCII
    // hostname, and the homoglyph check needs the characters it destroys.
    .map((u) => ({ u, base: checkUrl(normaliseForAnalysis(u), blocklist, region, u) }))
    .sort((a, b) => b.base.score - a.base.score)
    .slice(0, MAX_LINK_CARDS);

  // Overall "message" assessment, by detected type.
  if (type === "email") {
    out.push({ kind: "email", value: headers.fromAddress || ids.scamEmail || "sender", result: checkEmail(text, blocklist, region) });
  } else if (type === "sms") {
    out.push({ kind: "message", value: text.slice(0, 80), result: checkSms(text, blocklist, region) });
  } else if (type === "phone") {
    out.push({ kind: "phone", value: text, result: checkPhone(text, region) });
  } else if (type === "url") {
    // A bare URL is assessed by the per-URL cards below; if the regex missed it
    // (e.g. a "www." host with no scheme), assess the whole string as a URL.
    if (urls.length === 0) {
      const normalised = normaliseForAnalysis(text);
      // `text` as well as the normalised form: normalisation punycodes a
      // non-ASCII hostname, and the homoglyph check needs the characters it
      // destroys. Here the whole input IS the URL, so `text` is the original.
      const base = checkUrl(normalised, blocklist, region, text);
      const result = await applyExpansion(normalised, base, blocklist, region, options?.fetcher);
      out.push({ kind: "url", value: text, result });
    }
  } else {
    out.push({ kind: "message", value: text.slice(0, 80), result: checkCustom(text, blocklist, region) });
  }

  // A card per embedded URL (normalised first to close percent-encoding tricks).
  // Expansion runs for each URL that resolves to a known shortener host.
  for (const { u, base } of urls) {
    const result = await applyExpansion(normaliseForAnalysis(u), base, blocklist, region, options?.fetcher);
    out.push({ kind: "url", value: u, result });
  }

  // Phone card only when the whole input is a number (extractIdentifiers is
  // deliberately conservative about in-text numbers).
  if (ids.scamPhone && type !== "phone") {
    out.push({ kind: "phone", value: ids.scamPhone, result: checkPhone(ids.scamPhone, region) });
  }

  // De-dup by kind+value, keep highest score first, always return ≥1 card.
  const seen = new Set<string>();
  const deduped = out.filter((c) => {
    const key = `${c.kind}:${c.value}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (deduped.length === 0) {
    deduped.push({ kind: "message", value: text.slice(0, 80), result: checkCustom(text, blocklist, region) });
  }
  return deduped.sort((a, b) => b.result.score - a.result.score).slice(0, MAX_CARDS);
}

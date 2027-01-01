// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

import { normaliseHost } from "./hostname";
import { decodeHostname } from "./punycode";

// URL sanitization for safe handling of untrusted/suspicious links.
//
// Three concerns:
//   1. Display safety  — never render a live clickable link; defang instead
//   2. Analysis safety — normalise to close bypass tricks before pattern matching
//   3. Storage safety  — strip tracking params that could fingerprint the reporter

// ── Tracking parameters to strip before storage ──────────────────────────────
// Keeping these would let the scammer know which of their campaigns got reported
// and which tracking pixel fired.
const TRACKING_PARAMS = new Set([
  "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term",
  "utm_id", "utm_creative_format", "utm_marketing_tactic",
  "fbclid", "gclid", "msclkid", "dclid", "gbraid", "wbraid",
  "twclid", "igshid", "ttclid", "li_fat_id",
  "mc_cid", "mc_eid",                              // Mailchimp
  "ref", "referral", "source", "src",              // Generic referral trackers
  "affiliate", "aff", "partner",
  "click_id", "clickid",
  "zanpid", "s_kwcid",                             // Amazon / Adobe
]);

// ── Defanging ─────────────────────────────────────────────────────────────────
// Standard infosec convention for displaying malicious URLs safely.
// Replaces protocol and dots so the string looks like a URL but isn't clickable
// and won't be treated as a hyperlink by email clients or chat apps.
//
// https://malicious.tk/phish → hxxps://malicious[.]tk/phish
export function defang(url: string): string {
  return url
    // http → hxxp, https → hxxps. Both t's, which is the actual convention —
    // this replaced only the first, emitting the non-standard "hxtps://".
    // Case is preserved per character so "HTTPS" defangs to "HXXPS".
    .replace(/^https?/i, (p) =>
      p.replace(/t/gi, (t) => (t === "T" ? "X" : "x")),
    )
    .replace(/^ftp/i, "fxp")
    .replace(/\./g, "[.]");
}

// ── Refanging ─────────────────────────────────────────────────────────────────
// The inverse of defang: turn a neutralised URL back into a parseable one for
// ANALYSIS ONLY. Nothing here makes a request — the result is scored as a
// string, exactly like any other input.
//
// Why this is needed: defanging is how security-aware people share suspicious
// links without making them clickable, so "hxxp://evil[.]tk" is a completely
// ordinary thing for someone to paste. Before this, none of those forms were
// recognised as URLs at all — they fell through to generic message analysis and
// scored 0, meaning the users most careful about handling a scam link got the
// least protection. Our own defang() output had the same problem: a verdict
// copied out of the UI and pasted back in returned nothing.
//
// Conventions handled (all seen in the wild, and all case-insensitive):
//   hxxp:// hxxps:// hxtp:// h**p:// fxp://   → http:// https:// ftp://
//   [.]  (.)  {.}  [dot]  (dot)  {dot}          → .
//   [:]  [://]                                  → : ://
//   [@]                                         → @
// Not anchored: a defanged link is usually pasted inside a sentence ("someone
// sent me hxxps://evil[.]tk — is it real?"), so anchoring to the start of the
// string would leave the common case unrefanged.
const REFANG_SCHEME = /\bh(?:xx|xt|\*\*)(ps?|tps?)?:\/\//gi;
const REFANG_FTP = /\bfxp:\/\//gi;
// Bracketed separators, with the whitespace that is part of the obfuscation.
//
// Deliberately NOT handling the unbracketed " dot " form: it rewrites ordinary
// English ("I dot my i" → "I.my i"). Bracketed forms are unambiguous
// obfuscation; a bare "dot" between words is usually a word.
const BRACKETED: ReadonlyArray<[RegExp, string]> = [
  [/[[({]\s*(?:\.|dot)\s*[\])}]\s*/i, "."],
  [/[[({]\s*:\s*\/\s*\/\s*[\])}]\s*/, "://"],
  [/[[({]\s*:\s*[\])}]\s*/, ":"],
  [/[[({]\s*(?:@|at)\s*[\])}]\s*/i, "@"],
];

/**
 * Puts `plain` in place of `bracketed` and of any whitespace in front of it. A
 * leading `\s*` in the pattern would do the same, but the engine would try it
 * from every space of a long run.
 */
function unbracket(text: string, [bracketed, plain]: readonly [RegExp, string]): string {
  const parts = text.split(bracketed);
  return parts.map((part, i) => (i < parts.length - 1 ? part.trimEnd() : part)).join(plain);
}

export function refang(text: string): string {
  // Scheme first, so a mangled scheme does not survive dot-replacement.
  const schemed = text.replace(REFANG_SCHEME, (m) => (/s/i.test(m) ? "https://" : "http://")).replace(REFANG_FTP, "ftp://");
  return BRACKETED.reduce(unbracket, schemed);
}

/**
 * Whether refanging changed anything — i.e. the input was defanged.
 *
 * Callers use this to decide whether to re-run extraction on the refanged text,
 * so ordinary input costs nothing.
 */
export function isDefanged(text: string): boolean {
  return refang(text) !== text;
}

/**
 * A link `new URL()` can read: trimmed, and given a scheme if it has none.
 *
 * In any case, because phones capitalise the first letter of a message and send
 * "Https://". Slashes are not required: "https:/evil.tk" names a host too, and
 * so does "http//evil.tk", typed without its colon. A bare "http" is not a
 * scheme, since "httpbin.org" and "http:8080" are hosts.
 */
export const withScheme = (link: string): string => {
  const trimmed = link.trim();
  if (/^https?:(?!\d)/i.test(trimmed)) return trimmed;
  return trimmed.replace(/^(?:(https?)[;.]?\/\/)?/i, (_, scheme = "https") => `${scheme}://`);
};

// ── Strip tracking parameters ────────────────────────────────────────────────
// Returns the URL with all known tracking/analytics query params removed.
// Falls back to the original string if parsing fails.
export function stripTrackingParams(raw: string): string {
  try {
    const u = new URL(withScheme(raw));
    for (const key of [...u.searchParams.keys()]) {
      if (TRACKING_PARAMS.has(key.toLowerCase())) {
        u.searchParams.delete(key);
      }
    }
    // Preserve the original protocol if the input didn't have one
    const result = u.toString();
    return withScheme(raw) === raw.trim() ? result : result.replace(/^https?:\/\//, "");
  } catch {
    return raw;
  }
}

// ── Unicode normalisation ────────────────────────────────────────────────────
//
// Runs before extraction, so every downstream checker sees one spelling of a
// character rather than the dozen Unicode offers for it. Without this the
// packs' keyword lists and the URL extractor are both defeatable by characters
// that render identically to what they replace:
//
//   "com<U+200B>mbank-secure-login.tk"  → extractor keeps only "mbank-…",
//                                         so the brand-impersonation flag is
//                                         correctly absent from a host that is
//                                         genuinely no longer commbank
//   "commbank–secure–login.tk"          → en-dash is not a URL character, so
//                                         extraction starts at "login.tk"
//
// Both scored likely_scam (85) → suspicious (40) with the brand flag gone.
// Found by the metamorphic eval, which asserts an obfuscated input may score
// higher but never lower.
//
// Three passes, because no single one is sufficient:
//
//   1. Strip invisibles. NFKC does NOT remove zero-width characters — it
//      preserves U+200B/200C/200D/2060/FEFF and the soft hyphen unchanged —
//      and they carry no meaning in any input we score, so they go first.
//   2. NFKC. Folds full-width forms ("ｃｏｍｍｂａｎｋ" → "commbank",
//      "０４１２" → "0412"), most exotic spaces, and compatibility variants.
//   3. Fold the separator families NFKC leaves alone. It maps U+FF0D to "-"
//      but leaves the en-dash, em-dash, figure dash and minus sign as
//      themselves, and those are what a hostname evasion actually uses.
//
// What this deliberately does NOT do is fold Cyrillic or Greek homoglyphs to
// Latin. "commbаnk.tk" with a Cyrillic а is a genuinely different domain that
// resolves elsewhere, and rewriting it to the Latin spelling would make the
// engine report the real CommBank's hostname while describing the scammer's
// site — telling the reader the wrong thing about which domain they visited.
// A mixed-script hostname is a signal to raise, not a string to rewrite, and
// that belongs in the scorer rather than here.

/** Invisible characters: zero-width, joiners, text-direction marks, BOM, soft hyphen, Mongolian vowel separator. */
const INVISIBLE = /[\u00AD\u180E\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u206F\uFEFF]/g;

/** Dash-like characters NFKC leaves as themselves, folded to ASCII hyphen. */
const DASHES = /[\u2010-\u2015\u2212\u2043]/g;

/** Dot-like characters used in IDN-style host evasion, folded to ASCII full stop. */
const DOTS = /[\u3002\uFF61\u2024]/g;

/** Slash-like characters, folded to ASCII solidus. */
const SLASHES = /[\u2044\u2215]/g;

/**
 * Apostrophe- and quote-like characters, folded to their ASCII forms.
 *
 * NFKC leaves U+2019 alone, and phones substitute it for a typed apostrophe by
 * default — so "or it's returned" arrives as "or it\u2019s returned" and every
 * pack phrase spelled with an ASCII apostrophe silently fails to match. That is
 * 49 phrases across the six region packs, all of them written the way a
 * keyboard produces them rather than the way a handset sends them.
 *
 * Folded centrally rather than per-phrase: the alternative is spelling every
 * entry twice and remembering to do so forever.
 */
const QUOTES = /[\u2018\u2019\u201B\u02BC\u02B9\u2032]/g;
const DQUOTES = /[\u201C\u201D\u201F\u2033]/g;

/**
 * Fold a string to one canonical spelling before any pattern matching.
 *
 * Length is not preserved — invisibles are removed and NFKC can expand a
 * character — so this must not be used to compute offsets into the original
 * text. Every caller here re-extracts from the normalised string instead.
 */
export function normaliseUnicode(text: string): string {
  return text
    .replace(INVISIBLE, "")
    .normalize("NFKC")
    .replace(DASHES, "-")
    .replace(DOTS, ".")
    .replace(SLASHES, "/")
    .replace(QUOTES, "'")
    .replace(DQUOTES, '"');
}

/** Whether normalisation changes anything — i.e. the input carried confusables. */
export function hasConfusables(text: string): boolean {
  return normaliseUnicode(text) !== text;
}

/**
 * The Cyrillic and Greek letters that actually render as a Latin lookalike,
 * as opposed to "any letter in Cyrillic or Greek" (the previous shape of
 * this check, CONFUSABLE_SCRIPTS, which tested the whole Unicode block for
 * each script).
 *
 * Cyrillic passes through whole, unchanged from before: it supplies a
 * lookalike for most Latin letters, and the few that do not (zh/z/shch-shaped
 * letters) mixed with Latin in a label read as a real Cyrillic word with a
 * Latin fragment attached, not a disguise — the same judgement call the
 * body-text rule (TEXT_CONFUSABLES, below) already makes.
 *
 * Greek is where the old block test over-flagged: it is now enumerated down
 * to the letters that render close enough to a Latin one to carry a
 * homoglyph. This is exactly TEXT_CONFUSABLES's own Greek set (below) plus
 * mu, which free text carves back OUT for its unit/symbol use ("500μg",
 * "10μF") but a hostname has no such case to resolve, so mu stays in here
 * as the unambiguous lookalike it is. The rest of the Greek alphabet — beta,
 * zeta, theta, xi and their neighbours — shares no shape with any Latin
 * letter, so excluding it costs no detection while sparing a hostname that
 * happens to pair a Latin TLD or brand fragment with ordinary Greek.
 *
 * Widening either half to "any non-Latin script" was rejected earlier still
 * and flagged ordinary Japanese, Arabic or Thai domains — both wrong and
 * discriminatory, since those scripts share no shapes with Latin and cannot
 * mislead a reader the way a lookalike can.
 */
const CONFUSABLE_LETTERS = /[\u0400-\u04FF\u0500-\u052F]|[\u0391\u0392\u0395\u0396\u0397\u0399\u039A\u039C\u039D\u039F\u03A1\u03A3\u03A4\u03A5\u03A7\u03B1\u03B5\u03B7\u03B9\u03BA\u03BC\u03BD\u03BF\u03C1\u03C3\u03C4\u03C5\u03C7]/;

/**
 * The hostname as written, before `new URL()` punycodes it.
 *
 * Shared by the mixed-script check and the hyphen counter, which both need the
 * pre-encoding form for the same reason: punycode is all-ASCII and uses hyphens
 * structurally, so the encoded string answers neither "what script is this" nor
 * "how many hyphens did the registrant choose".
 *
 * Returns "" when no host can be recovered, which every caller treats as "no
 * signal" rather than as evidence either way.
 */
function rawHostname(raw: string): string {
  const m = /^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[^/?#@\s]*@)?([^/?#\s:]+)/i.exec(raw.trim());
  // A host can arrive already encoded: mail clients and some senders punycode
  // it before the text reaches us, so "commbаnk.com" (Cyrillic а) is pasted as
  // "xn--commbnk-6fg.com". Decoded here, so both callers read what the
  // reader's browser displays rather than the ASCII encoding.
  return decodeHostname(m?.[1] ?? "");
}

/**
 * How many hyphens the hostname actually shows, counted before encoding.
 *
 * Punycode uses hyphens as structure — "münchen.de" encodes to "xn--mnchen-3ya"
 * — so counting them in the encoded form invents hyphens the reader cannot see.
 * That produced a "Heaps of hyphens in the domain (3)" flag on hosts displaying
 * none, which is a false explanation attached to a real detection.
 *
 * Skipping the rule for internationalised hosts was the first fix and was too
 * blunt: it also discarded the *real* hyphens in "münchen-bank-secure-login.de",
 * so one accented letter shed the signal its ASCII twin still scored. Counting
 * on the pre-encoding string keeps both halves honest.
 */
export function displayedHyphenCount(raw: string): number {
  return (rawHostname(raw).match(/-/g) ?? []).length;
}

/**
 * Whether a URL's hostname mixes Latin letters with a Cyrillic or Greek
 * letter *shaped like one* inside a single label — the homoglyph attack, as
 * distinct from an ordinary internationalised domain.
 *
 * **Must be called on the RAW input, before normaliseForAnalysis.** `new URL()`
 * punycodes a non-ASCII hostname on parse, and the encoded form carries no
 * script information: "аuspost-redelivery.bond" (Cyrillic а) becomes
 * "xn--uspost-redelivery-r4n.bond", in which nothing is Cyrillic any more.
 * The signal is taken from the string while it still exists. A host that was
 * already encoded when it reached us is decoded back (see rawHostname), so it
 * is judged the same as its displayed form.
 *
 * Tests CONFUSABLE_LETTERS: the mixing that matters is a Latin word carrying
 * a lookalike, not any Latin label touching any Cyrillic or Greek character.
 * "münchen.de", "bücher.de" and a wholly
 * Japanese domain are ordinary names; so is a label pairing a Latin TLD
 * fragment with a real Cyrillic or Greek word that happens to contain a
 * non-lookalike letter (ж, щ, β, δ…) — none of those mixes a confusable
 * *shape* into a Latin word, because a homoglyph only has value when the rest
 * of the word still reads as the brand being impersonated. Scoring either as
 * an attack would penalise people for their language, which is the worst
 * place for this engine to be wrong.
 */
export function hasMixedScriptHost(raw: string): boolean {
  return rawHostname(raw)
    .split(".")
    .some((label) => /[a-z]/i.test(label) && CONFUSABLE_LETTERS.test(label));
}

/**
 * The subset of CONFUSABLE_SCRIPTS that can actually deceive in free text.
 *
 * Cyrillic passes through whole — it supplies a lookalike for most Latin
 * letters and has no symbol use in English prose. Greek does not: μ, Ω, π, λ,
 * Δ, φ and their neighbours are *units and symbols*, and they abut Latin
 * letters and digits in ordinary writing. "500μg", "10μF" and "5μm" are one
 * word in two scripts by any structural test, and a pharmacy dispatch note or
 * an electronics order confirmation is exactly the message this rule must not
 * accuse of being "written to slip past filters".
 *
 * So the Greek half is enumerated rather than taken as a range, and the
 * enumeration sits on the side that is bounded: the letters that render close
 * enough to a Latin one to carry a homoglyph. A symbol that looks like nothing
 * in Latin cannot be used to disguise a Latin word, so excluding it costs no
 * detection. Ranges were the first attempt and swept in Δ, which is the tell —
 * the set is a judgement about shapes, not a contiguous block of the alphabet.
 *
 * Hostnames (CONFUSABLE_LETTERS, above) keep the Greek unit/symbol letters
 * in their lookalike set: domain names carry no measurements, so the
 * ambiguity this excludes them for does not arise there.
 */
const TEXT_CONFUSABLES = /[\u0400-\u04FF\u0500-\u052F]|[ΑΒΕΖΗΙΚΜΝΟΡΤΥΧαεηικνορστυχ]/;

/**
 * Words in free text that splice a confusable script into a Latin word.
 *
 * The body-text counterpart of hasMixedScriptHost, and it exists because the
 * keyword layer is defeated by one character. "Your account has been
 * suspended" scores 30; swapping two Latin letters for their Cyrillic
 * lookalikes renders identically and scores 0, because every keyword list is
 * matched as literal Latin text. Five of seven sampled scam messages evaded
 * entirely this way, three of them dropping to zero.
 *
 * The unit is the WORD, not the message. A message that merely *contains* two
 * scripts is ordinary — bilingual texting, a Latin brand name inside Greek
 * prose, a signature line — and flagging it would tax people for writing in
 * their own language, which is the failure mode that withdrew character
 * entropy. Mixing within a single word is different in kind: there is no
 * reason to write one, because the homoglyph only has value if the rest of the
 * word still reads as the Latin word being impersonated.
 *
 * Scoped to Cyrillic and Greek, and within Greek to the letters that actually
 * look Latin — see TEXT_CONFUSABLES. Thai, Arabic, Hebrew, Han and Kana share
 * no shapes with Latin, so a reader cannot be misled by them and their
 * presence is not evidence of anything.
 *
 * Returns the offending words so the flag can quote them: the teaching value
 * is in showing the reader a word that looks ordinary and is not.
 */
export function mixedScriptWords(
  text: string,
  /**
   * Removes the parts of `text` that belong to the URL checker — schemed URLs,
   * email addresses and schemeless hostnames — leaving the prose this rule is
   * about.
   *
   * Injected rather than done here, because deciding what is a hostname is not
   * a TLD lookup: it is five guards in `extractBareHosts`, and every version of
   * this rule that approximated them locally was wrong. The first gated on "a
   * dot and two letters" and deleted prose; the second gated on the TLD set
   * alone and was simultaneously too loose for `.co`/`.app` and too strict for
   * `.bond`/`.zip`. The engine passes the real thing; the default is identity,
   * so a direct caller reads the whole string rather than a guess.
   */
  stripHosts: (text: string) => string = (t) => t,
): string[] {
  const out: string[] = [];
  for (const word of stripHosts(text).split(/[^\p{L}\p{M}\p{N}]+/u)) {
    // Latin letters only — \p{L} would count the confusable characters
    // themselves as "letters" and make every wholly-Cyrillic word qualify.
    if (/[a-z]/i.test(word) && TEXT_CONFUSABLES.test(word)) out.push(word);
  }
  return out;
}

// ── Normalise for analysis ────────────────────────────────────────────────────
// Closes common evasion tricks before pattern matching:
//   - Lowercase hostname (checkers are case-insensitive but lists are lowercase)
//   - Decode percent-encoding in the host (e.g. %61to.gov.au → ato.gov.au)
//   - Collapse repeated slashes in the path
export function normaliseForAnalysis(raw: string): string {
  try {
    const u = new URL(withScheme(raw));
    // Trailing dot is a valid FQDN form ("ato.gov.au.") that resolves to the
    // same host, but it survives URL parsing into `hostname` and defeats every
    // endsWith() comparison downstream. Left in place it cuts both ways: a
    // scam on "evil.tk./x" evades the suspicious-TLD check (100 → 70), and a
    // real "ato.gov.au./mytax" misses the legit-domain allowlist and scores 0
    // with no flags at all. Stripped here so both compare against the host the
    // browser will actually visit.
    u.hostname = normaliseHost(decodeURIComponent(u.hostname));
    u.pathname = u.pathname.replace(/\/+/g, "/");
    return u.toString();
  } catch {
    return raw.toLowerCase();
  }
}

// ── Safe display string ───────────────────────────────────────────────────────
// Strips tracking params then defangs. Use this whenever a URL is shown in the UI.
export function safeDisplayUrl(raw: string): string {
  return defang(stripTrackingParams(raw));
}

// ── Defang URLs embedded in free text ────────────────────────────────────────
// Finds all http/https URLs in a block of text and applies safeDisplayUrl to each.
// What follows a link is not part of it: the "…" that marks a shortened one came
// out as "%E2%80%A6".
export function defangText(text: string): string {
  return text.replace(/https?:\/\/[^\s"'>]+/gi, (match) => {
    const link = stripTrailingPunctuation(match);
    return safeDisplayUrl(link) + match.slice(link.length);
  });
}

// ── Defang email addresses ────────────────────────────────────────────────────
// user@domain.com → user[@]domain[.]com. A name shown in its place keeps the
// dots that end a word: "Example Pty. Ltd."
export function defangEmail(email: string): string {
  return email.replace("@", "[@]").replace(/\.(?=\S)/g, "[.]");
}

// ── Defang phone numbers ──────────────────────────────────────────────────────
// Inserts zero-width joiners (U+2060) between consecutive digit pairs so
// browsers and OS text-detection don't auto-link the number as a tel: URI,
// while keeping the display visually identical to the original.
export function defangPhone(phone: string): string {
  return phone.replace(/(\d)(?=\d)/g, "$1⁠");
}

// An address in free text. Matches what `\b[local]+@domain` would, but only
// tries to start at the beginning of a run of local-part characters: `\b`
// fires at every "." or "-" in "a.a.a.…", and each of those starts scanned to
// the end of the run hunting for an "@". The run's leading punctuation is
// skipped outside the capture, so group 1 begins at the run's first word
// character — the same place `\b` put the leftmost match.
//
// The character before the run is matched rather than looked behind at: pages
// load this file, and a phone on iOS 15 can't read a lookbehind.
const EMAIL_IN_TEXT =
  /(?:^|[^a-zA-Z0-9._%+\-])[.%+\-]*([a-zA-Z0-9_][a-zA-Z0-9._%+\-]*@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}\b)/;

/** Trimmed from the end of a link whenever they end it. See stripTrailingPunctuation. */
const TRAILING_PUNCTUATION = new Set([
  // Sentence punctuation.
  ".", ",", ";", ":", "!", "?", "\u2026",
  // Quotes, straight and curly, and the close of an <angle-bracketed> link.
  '"', "'", "`", "\u201D", "\u2019", "\u00BB", "\u203A", ">",
  // Markdown emphasis: **bold**, _italic_, ~~struck~~.
  "*", "_", "~",
]);

/** Closing brackets, each trimmed only while the link holds more of it than of its opener. */
const CLOSING_BRACKETS: Readonly<Record<string, string>> = { ")": "(", "]": "[", "}": "{" };

/**
 * A link with the punctuation it picked up from the prose around it removed:
 * "(https://www.amazon.com.au)" and "https://www.amazon.com.au, thanks" both
 * give "https://www.amazon.com.au".
 *
 * Link extraction runs to the next space, so whatever follows a link up to that
 * space rides along with it, and when the link has no path a URL parser puts
 * it in the hostname. Nobody can register "www.amazon.com.au,", but it is not
 * amazon.com.au either, so the brand appeared to sit in a host it does not own
 * and a genuine link scored as a lookalike.
 *
 * The rule follows GitHub-Flavored Markdown's for autolinks, widened to quotes
 * and to closing brackets of every kind:
 *
 * - Sentence punctuation, quotes and emphasis markers are trimmed whenever they
 *   end the link, as prose puts them there far more often than an address ends
 *   in one. Inside a link they are left alone.
 * - A closing bracket is trimmed only while the link holds more closing
 *   brackets of that kind than opening ones. A balanced ")" is part of the
 *   address: "https://en.wikipedia.org/wiki/Scam_(fraud)" keeps its own, and
 *   only an extra one, the close of the prose's parentheses, is removed.
 *
 * Only the end of the link changes, and no top-level domain ends in any of
 * these characters, so a lookalike stays a lookalike: "amazon.com.au.evil.tk,"
 * still reaches the scorer as evil.tk.
 *
 * Index scans rather than a regex: CodeQL flags `/[.,;:!?)]+$/` as polynomial
 * on attacker-controlled length, since the trailing `+` can retry from many
 * starting offsets on a long run of punctuation. The brackets are counted once
 * and the trim walks back once, so this is linear in the link's length.
 */
export function stripTrailingPunctuation(url: string): string {
  const opened: Record<string, number> = { "(": 0, "[": 0, "{": 0 };
  const closed: Record<string, number> = { ")": 0, "]": 0, "}": 0 };
  for (const ch of url) {
    if (ch in opened) opened[ch]++;
    else if (ch in closed) closed[ch]++;
  }

  let end = url.length;
  while (end > 0) {
    const ch = url[end - 1];
    if (TRAILING_PUNCTUATION.has(ch)) {
      end--;
    } else if (ch in CLOSING_BRACKETS && closed[ch] > opened[CLOSING_BRACKETS[ch]]) {
      closed[ch]--;
      end--;
    } else {
      break;
    }
  }
  return url.slice(0, end);
}

/**
 * The lines of an email that say who it was sent to, in the languages mail
 * programs write them in. A list of people may go on over further lines.
 */
const RECIPIENTS =
  /^[>* \t]{0,8}(?:to|b?cc|cci|(?:delivered|envelope|x-original|x-forwarded)-to|à|pour|destinataire|copie à|an|kopie(?: \(cc\))?|para|destinatario|c[oó]pia|a|aan|ontvanger)\*?[ \t]?:(?:[^\n]*[,;][ \t]*\n)*[^\n]*(?:\n[ \t]+[^\n]*)*/gim;
/** An address in a sentence, "send it to claims@evil.example", and not in a list of people. */
const IN_SENTENCE = /(?:^|\s)\p{Ll}+\s+[^\s<>()[\]"'@]+@/u;
/** Gmail shows "to me" below whoever wrote to the reader, with the time in between. The reader may have written first. */
const TO_ME =
  /<([^\s<>@]{1,64}@[^\s<>@]{1,255})>[^\n]{0,60}\n\s{0,9}(?:\S[^\n]{0,60}\n\s{0,9})?(?:to|à|an|para|a|aan) (?:[^\n]{0,60}, )?(?:me|moi|mich|mí|mim|mij)(?=,|[ \t]*$)/im;
/** "Dear sam@example.com," */
const GREETED = /^[>* \t]{0,8}(?:dear|hello|hi|hey|attention|attn)[ \t:,]{1,3}<?[^\s<>@]{1,64}@[^\s<>@]{1,255}/gim;

/**
 * The text above the message it answers, which starts at "On 21 June 2026, Sam
 * Example <sam@example.com> wrote:", a line that may be wrapped. All of the
 * text where it answers none, or has nothing above that.
 */
function aboveAnswered(text: string): string {
  const lines = text.split("\n");
  const wrote = lines.findIndex(
    (line, i) =>
      /[:-]$/.test(line.trimEnd()) &&
      /wrote|[ée]crit|scritto|escribi[óo]|escreveu|schrieb|schreef/i.test(line) &&
      (line.includes("@") || lines[i - 1]?.includes("@")),
  );
  if (wrote < 0) return text;
  return lines.slice(0, lines[wrote].includes("@") ? wrote : wrote - 1).join("\n") || text;
}

// ── Extract scam identifiers from free text ───────────────────────────────────
// Pulls out the first URL, the first email address, and (only if the entire
// trimmed string is a phone number) the phone number.  Intentionally conservative
// — in-text phone extraction produces too many false positives.
//
// The address must not be the reader's own: nobody it was sent to, nobody it
// greets by address, and nobody it answers.
export function extractIdentifiers(text: string): { scamUrl: string; scamEmail: string; scamPhone: string } {
  const t = text.trim();
  const urlMatch   = t.match(/https?:\/\/[^\s<>"']+/i);
  const emailMatch = t.match(TO_ME) ?? aboveAnswered(t)
    .replace(RECIPIENTS, (people) => people.split(/[,;\n]/).filter((part) => IN_SENTENCE.test(part)).join("\n"))
    .replace(GREETED, "")
    .match(EMAIL_IN_TEXT);
  const isPhone    = /^[\+\d][\d\s\-().]{5,25}[\d]$/.test(t);
  return {
    scamUrl:   urlMatch   ? stripTrailingPunctuation(urlMatch[0]) : "",
    scamEmail: emailMatch ? emailMatch[1] : "",
    scamPhone: isPhone    ? t : "",
  };
}

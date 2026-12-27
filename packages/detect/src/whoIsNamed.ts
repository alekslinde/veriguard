// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Which agencies and brands a message names, and whether it leads to them.
//
// Several rules start from that: the agency claim, the agencies that put no links
// in their texts, the move to a messaging app, and the brand claim. So it is
// worked out here once. Checking a link needs the blocklist and the link scorer,
// which only the entry point has, so those two questions arrive as functions.
//
// Decides nothing about points: see `signals/agencyClaims` and
// `signals/brandClaims`.

import { containsLoose } from "./looseMatch";
import { publicSuffix, registrableDomain, registrableLabel } from "./publicSuffix";
import type { RegionPack } from "./regions";
import { BRAND_OWN_SITES } from "./regions/brandOwnSites";

export interface WhoIsNamed {
  /** Agencies the wording names. A name inside a link doesn't count. */
  agencies: readonly string[];
  /** An agency is named, in a link or not, and neither sender nor links are its own. */
  claimsAgency: boolean;
  /**
   * How a listed brand appears: inside somebody else's web address, or just by
   * name. Absent when none does.
   */
  brand?: "inHost" | "named";
  /** The named brand's own site is the only place the message leads. */
  leadsToBrand: boolean;
}

interface Message {
  /** As submitted. */
  text: string;
  pack: RegionPack;
  /** Payment apps mentioned between friends, which claim nothing. */
  friendlyApps: ReadonlySet<string>;
  /** Whether a text names a listed agency. Gets it lowercased and as written. */
  namesAgency: (lower: string, written: string, entry: string) => boolean;
  /** Whether the sender, or every link, is one of these agencies' own. */
  isAgencysOwn: (agencies: readonly string[]) => boolean;
  /**
   * Whether the message leads only to the brand it names. Gets the wording
   * without its links. A function, because it checks every link and is only asked
   * when a brand is named.
   */
  leadsToBrand: (wording: string) => boolean;
}

const LINKS = /https?:\/\/[^\s]+/gi;

export function readWhoIsNamed(message: Message): WhoIsNamed {
  const { text, pack, namesAgency, isAgencysOwn } = message;
  const lower = text.toLowerCase();
  // Without the links, or the test is circular: "ATO: log in at auspost.com.au"
  // would find "auspost" in the address, call it a named agency, and clear the
  // impersonation it was meant to catch.
  const wording = lower.replace(LINKS, " ");
  // Case is all that separates "ICE:" the agency from "some ice".
  const written = text.replace(LINKS, " ");

  const agencies = pack.authorityMentions.filter((a) => namesAgency(wording, written, a));
  const claimsAgency =
    pack.authorityMentions.some((a) => namesAgency(lower, text, a)) && !isAgencysOwn(agencies);

  const brand = brandNamed(lower, pack, message.friendlyApps);
  return {
    agencies,
    claimsAgency,
    brand,
    leadsToBrand: brand === "named" && message.leadsToBrand(wording),
  };
}

/**
 * How the message names a listed brand, if it does.
 *
 * `containsLoose` for the longer names, because they exist to catch the glued
 * form a scam domain uses, "amazonsupport.tk", which a word boundary refuses.
 * What keeps them out of innocent words is their length. The short ones, such as
 * "agl", would fire on "eagle", so they are matched as whole words.
 */
function brandNamed(
  lower: string,
  pack: RegionPack,
  friendlyApps: ReadonlySet<string>,
): WhoIsNamed["brand"] {
  const { word, substring } = pack.brandMentions;
  const named =
    word.some((b) => new RegExp(`\\b${b}\\b`, "i").test(lower)) ||
    substring.some((b) => !friendlyApps.has(b) && containsLoose(lower, b));
  if (!named) return undefined;
  return isInsideAnotherHost(lower, pack) ? "inHost" : "named";
}

/** Whether a brand's name is part of a web address that isn't the brand's own. */
function isInsideAnotherHost(lower: string, pack: RegionPack): boolean {
  const brands = [...pack.brandMentions.substring, ...pack.brandMentions.word];
  // Entries as the registrable label each would own: "nbn co" is nbnco.
  const brandLabels: ReadonlySet<string> = new Set(
    brands.map((b) => b.toLowerCase().replace(/\s+/g, "")),
  );
  return brands.some((b) => {
    const brand = b.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    // The brand appears inside a hostname label.
    // No leading `[a-z0-9-]*`: under `.test` it changes nothing a match can be,
    // but it made every start position in a long run of letters scan to the end
    // hunting for the dot — quadratic, times the brand list. The trailing run
    // stays inside one label, so 63 (the DNS label maximum) bounds it without
    // refusing any real hostname.
    const glued = new RegExp(`${brand}[a-z0-9-]{0,63}\\.[a-z]{2,}`, "i");
    // …but not as the sender's own registrable domain. The leading class admits a
    // DOT so a subdomain qualifies: "tools.usps.com" and "www.royalmail.com" are
    // the carrier's own tracking pages, and without it a genuine carrier text
    // scored 45.
    //
    // The trailing guard keeps that dot safe: the brand must end the host, so
    // "usps.com.evil.tk" and "royalmail.com.secure-pay.tk" (the real domain used
    // as a PREFIX of the attacker's) and "myusps.net" are all still caught. The
    // optional second suffix group admits a two-part public suffix, as in
    // "nzpost.co.nz" and "auspost.com.au".
    //
    // The lookahead rejects a further host character OR a dot that begins another
    // label, but not a bare trailing dot: "Details at www.nzpost.co.nz." ends a
    // sentence.
    const ownDomain = new RegExp(
      `(?:^|[\\s/@.])${brand}\\.[a-z]{2,}(?:\\.[a-z]{2,})?(?![a-z0-9-]|\\.[a-z0-9-])`,
      "i",
    );
    return (
      glued.test(lower) &&
      !ownDomain.test(lower) &&
      !gluedOnlyOnListedBrandSites(lower, glued, brandLabels, pack.brandSuffixes)
    );
  });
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

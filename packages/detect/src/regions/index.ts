// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Region pack resolution — merges the universal base signals with one region's
// national layer into the RegionPack that checkers consume.

import { BASE_SIGNALS } from "./base";
import { AU } from "./au";
import { GB } from "./gb";
import { US } from "./us";
import { NZ } from "./nz";
import { CA } from "./ca";
import { IE } from "./ie";
import { SG } from "./sg";
import { DE } from "./de";
import { ZA } from "./za";
import { IN } from "./in";
import { JP } from "./jp";
import { BR } from "./br";
import { FR } from "./fr";
import { ES } from "./es";
import { IT } from "./it";
import { MX } from "./mx";
import { ID } from "./id";
import { NL } from "./nl";
import { SE } from "./se";
import { PH } from "./ph";
import { NG } from "./ng";
import { KE } from "./ke";
import { KR } from "./kr";
import { TH } from "./th";
import { VN } from "./vn";
import { PL } from "./pl";
import { AE } from "./ae";
import { REST_OF_WORLD } from "./rest-of-world";
import type { RegionCode, RegionDefinition, RegionPack } from "./types";

export type { RegionCode, RegionCoverage, RegionPack } from "./types";

// The second coverage axis. `RegionCoverage` says how much a pack knows;
// this says whether the engine can read the languages that region's people
// receive scam messages in. Derived from the packs rather than declared on
// them — see the module header for why the two are separate questions.
export type { LanguageCoverage } from "./languageCoverage";
export {
  // Both of these are exported for the checks that hold the derivation in
  // place rather than for callers: the table and the field list are the two
  // hand-made judgements in it, and each was injectable without failing
  // anything while it could only be reached through the functions that gate
  // it. A guard reachable only in series with another guard is not checked.
  KEYWORD_LANGUAGES,
  PROSE_FIELDS,
  keywordLanguages,
  languageCoverage,
  subtractBase,
  unreadableLanguageShare,
} from "./languageCoverage";

/**
 * What callers may pass as a region. Deliberately wider than RegionCode: the
 * value usually originates from a request header or user setting, so it can be
 * absent or arbitrary. resolveRegionPack narrows it, falling back to the
 * default rather than throwing.
 */
export type RegionInput = RegionCode | string | null | undefined;

/**
 * The region used when we have no signal at all about where someone is —
 * absent geo headers, local dev. Not used for *unknown* countries: those
 * resolve to REST_OF_WORLD, which is honest about having no local rules.
 */
export const DEFAULT_REGION: RegionCode = "AU";

/** The base-only pack for countries with no national layer. */
export const FALLBACK_REGION: RegionCode = "ZZ";

const REGIONS: Record<RegionCode, RegionDefinition> = {
  AU,
  GB,
  US,
  NZ,
  CA,
  IE,
  SG,
  DE,
  ZA,
  IN,
  JP,
  BR,
  FR,
  ES,
  IT,
  MX,
  ID,
  NL,
  SE,
  PH,
  NG,
  KE,
  KR,
  TH,
  VN,
  PL,
  AE,
  ZZ: REST_OF_WORLD,
};

/**
 * Every emergency number any pack authors, unioned across all regions.
 *
 * `phoneIntel` holds a hardcoded universal set (000/999/911/112…) and its
 * comment states the rule this implements: *"dialling another country's
 * emergency number is not a scam signal, and treating an unrecognised one as
 * fabricated is the failure mode worth avoiding."* That was true of the
 * hardcoded set and false of everything a pack added — a pack's numbers were
 * only consulted when that pack happened to be the active region, so BR's 190,
 * IN's 1930 and JP's 188 scored `likely_scam` ("too short to be real") for a
 * user checking from anywhere else.
 *
 * Built from REGIONS rather than hand-listed, so a pack authoring a number gets
 * this for free and the union cannot drift from the packs. Sorted for a stable
 * shape; membership is what callers use.
 */
export const ALL_EMERGENCY_NUMBERS: readonly string[] = [
  ...new Set(
    Object.values(REGIONS).flatMap((r) => r.phonePlan?.emergencyNumbers ?? []),
  ),
].sort();

function buildPack(region: RegionDefinition): RegionPack {
  const urgency = {
    generic: BASE_SIGNALS.urgency.generic,
    voiceClone: BASE_SIGNALS.urgency.voiceClone,
    ...region.urgency,
  };

  return {
    code: region.code,
    name: region.name,
    coverage: region.coverage,
    languages: region.languages,
    caseSensitiveAuthorities: region.caseSensitiveAuthorities ?? [],
    speakerOnlyAuthorities: region.speakerOnlyAuthorities ?? [],

    urgency,
    // Flat union the checkers match against. Membership is what matters —
    // callers use .some()/.filter(), so this is order-independent — but the
    // groups are listed in a stable order to keep diffs readable.
    urgencyWords: [
      ...urgency.generic,
      ...urgency.foreignAuthority,
      ...urgency.toll,
      ...urgency.parcel,
      ...urgency.voiceClone,
      ...urgency.utility,
      ...urgency.pension,
      ...urgency.recall,
      ...urgency.tax,
      ...urgency.taxThreat,
    ],

    rewardWords: [...BASE_SIGNALS.rewardWords, ...(region.rewardWords ?? [])],
    requestWords: [...BASE_SIGNALS.requestWords, ...(region.requestWords ?? [])],

    shortenerDomains: BASE_SIGNALS.shortenerDomains,
    suspiciousTlds: BASE_SIGNALS.suspiciousTlds,
    ipfsGateways: BASE_SIGNALS.ipfsGateways,
    suspiciousHosting: BASE_SIGNALS.suspiciousHosting,
    hostingScores: BASE_SIGNALS.hostingScores,

    fakeInvestmentPlatformWords: region.fakeInvestmentPlatformWords ?? [],
    fakeInvestmentPlatforms: [
      ...BASE_SIGNALS.fakeInvestmentPlatforms,
      ...(region.fakeInvestmentPlatforms ?? []),
    ],
    callbackBrands: [...BASE_SIGNALS.callbackBrands, ...(region.callbackBrands ?? [])],
    cryptoExchanges: [...BASE_SIGNALS.cryptoExchanges, ...(region.cryptoExchanges ?? [])],
    impersonatedPublicFigures: region.impersonatedPublicFigures ?? [],

    // Global brands first, then the national layer. Base-merged like
    // callbackBrands and cryptoExchanges above, and for the same reason: the
    // names were identical in every pack that authored them, so six copies was
    // duplication rather than judgement — and duplication a `minimal` or `ZZ`
    // pack could not inherit, which left the structural typosquat rules with
    // nothing to match against in exactly the countries they exist to reach.
    //
    // Only the `substring` half merges. There is no global `word` list, by
    // design — see BaseSignals.typosquatBrands.
    //
    // The union is NOT deduplicated here, and must not need to be: the URL
    // checker adds one signal per matching entry, so a brand in both layers
    // scores +90 rather than +45. Silently collapsing that would hide the
    // authoring mistake instead of surfacing it, so the disjointness is a
    // pack invariant asserted in regions.test.ts.
    typosquatBrands: {
      substring: [...BASE_SIGNALS.typosquatBrands, ...region.typosquatBrands.substring],
      word: region.typosquatBrands.word,
    },
    trustedHostSuffixes: region.trustedHostSuffixes,
    governmentHostSuffixes: region.governmentHostSuffixes,
    brandSuffixes: region.brandSuffixes,
    brandForeignSites: region.brandForeignSites ?? [],
    authorityOwnDomains: region.authorityOwnDomains ?? [],
    gatedBenefitPhrases: region.gatedBenefitPhrases ?? [],
    brandMentions: region.brandMentions,
    officialSenderNames: region.officialSenderNames,

    authorityMentions: region.authorityMentions,
    noLinkSenders: region.noLinkSenders,
    noLinkSendersFlag: region.noLinkSendersFlag,
    noLinkSendersSource: region.noLinkSendersSource,
    foreignAuthorityMentions: region.foreignAuthorityMentions,
    foreignAuthorityFlag: region.foreignAuthorityFlag,
    bankIdentifiers: region.bankIdentifiers,
    identityRereg: region.identityRereg,
    identityReregFlag: region.identityReregFlag,
    // Defaults to empty: only regions whose carrier lure is address-shaped
    // define these, and an absent list must mean "never gated in", not undefined.
    parcelAddressPhrases: region.parcelAddressPhrases ?? [],
    fakeInvestmentPlatformFlag: region.fakeInvestmentPlatformFlag,
    legitDomains: region.legitDomains,
    legitDomainFlag: region.legitDomainFlag,
    legitDomainDetails: region.legitDomainDetails,
    senderIdFlag: region.senderIdFlag,
    authorityMessagingAppFlag: region.authorityMessagingAppFlag,
    reportingBody: region.reportingBody,
    reportingUrl: region.reportingUrl,
    // Normalised to an object so phoneIntel can read fields unconditionally;
    // a region with no authored plan simply has every field undefined.
    phonePlan: region.phonePlan ?? {},
  };
}

// Packs are immutable data, so resolution is memoised per region code.
const PACK_CACHE = new Map<RegionCode, RegionPack>();

/**
 * Resolve a region pack by code, falling back to DEFAULT_REGION for anything
 * unrecognised. Never throws — an unknown region must degrade to a working
 * checker, not break the check.
 */
export function resolveRegionPack(code?: string | null): RegionPack {
  const key = (code ?? "").toUpperCase();
  const region = (key in REGIONS ? (key as RegionCode) : DEFAULT_REGION);

  let pack = PACK_CACHE.get(region);
  if (!pack) {
    pack = buildPack(REGIONS[region]);
    PACK_CACHE.set(region, pack);
  }
  return pack;
}

/** Region codes with a pack available. */
export function supportedRegions(): RegionCode[] {
  return Object.keys(REGIONS) as RegionCode[];
}

/**
 * Selectable regions for the UI, covered regions first and the base-only
 * fallback last — it's the "none of these" option, not a peer.
 */
export const REGION_OPTIONS: { code: RegionCode; name: string }[] =
  (Object.keys(REGIONS) as RegionCode[])
    .map((code) => ({ code, name: REGIONS[code].name }))
    .sort((a, b) =>
      a.code === FALLBACK_REGION ? 1 : b.code === FALLBACK_REGION ? -1 : a.name.localeCompare(b.name),
    );

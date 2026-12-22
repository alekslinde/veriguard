// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: Apache-2.0

// Region pack interface — the data shape that makes detection country-aware.
//
// Detection stays rule-based: a region pack is *data* (keyword lists, domain
// allowlists, copy), never logic. The scoring engine in scamDetector.ts is
// shared across every region; only the signals it matches against change.
//
// Two layers compose into the pack a checker actually consumes:
//   · BASE  (lib/regions/base.ts) — universal signals with no national tie:
//           generic urgency, voice-clone/"Hi Mum", reward and request language,
//           URL shorteners, abused TLDs, IPFS gateways, phishing hosting.
//   · REGION (lib/regions/au.ts, …) — national brands, agencies, number-plan
//           semantics, legitimate-domain allowlists, region-specific campaigns.
//
// resolveRegionPack() in ./index.ts merges the two. Anything universal belongs
// in base so a new region inherits it for free.

/** ISO 3166-1 alpha-2, uppercase. */
export type RegionCode =
  | "AU" | "GB" | "US" | "NZ" | "CA" | "IE"
  | "SG" | "DE" | "ZA" | "IN" | "JP" | "BR"
  | "FR" | "ES" | "IT" | "MX" | "ID" | "NL" | "SE"
  | "PH" | "NG" | "KE" | "KR" | "TH" | "VN" | "PL" | "AE"
  | "ZZ";

/**
 * ISO 639-1, lowercase — the languages a region's population actually reads
 * scam messages in.
 *
 * **This is not a claim of detection coverage.** Every keyword list in the
 * repo is English today; declaring `["ja"]` on JP says what Japanese users
 * receive, not what the engine can score. The two are deliberately separate,
 * because conflating them is what made the coverage tier overstate itself —
 * see the note on RegionCoverage.
 *
 * What the axis buys immediately is *negative* knowledge: it lets a check know
 * which language an entry must be safe in. A short agency acronym that is also
 * an ordinary word is a false-positive source, but only in a language the
 * region's readers write — "dia" collides with Spanish "día" and is harmless
 * in New Zealand, where DIA is the Department of Internal Affairs. Without
 * this field a collision check must consult every language at once and flags
 * genuine acronyms; with it, the check is scoped and quiet. See
 * acronymWordCollision.test.ts.
 */
export type LanguageCode =
  | "en" | "fr" | "de" | "es" | "it" | "nl" | "sv" | "pl"
  | "pt" | "id" | "ms" | "ta" | "zh" | "ja" | "ko" | "th"
  | "vi" | "hi" | "af" | "sw" | "tl" | "ar";

/**
 * How much detection coverage a region actually has.
 *
 * Consumed from Phase 3 onward: a low score from a region we have no rules for
 * must never render as a confident "looks fine". Declared here so packs carry
 * the field from the start.
 *
 *   full    — maintained keyword sets, agency list and domain allowlist
 *   partial — base signals plus a thin region layer; gaps expected
 *   minimal — agencies and reporting body only; no brands, keywords, allowlist
 *   none    — base signals only; no national coverage
 *
 * **This type is a promise about what a `safe` verdict means, not a
 * description of effort spent.** Only `full` earns the right to assert "we
 * looked with local rules and found nothing"; every other tier downgrades a
 * clean result to `unknown` (see downgradeForCoverage in scamDetector.ts).
 *
 * `minimal` exists to make breadth affordable. A `full` pack is ~400 lines of
 * researched judgement and has historically shipped about one defect apiece,
 * which does not scale to the whole world. A `minimal` pack is roughly 30
 * lines sourced from public registries — who the tax office is, where to
 * report, which suffixes the registry gates — and is reviewable by someone who
 * does not speak the language.
 *
 * **It is emphatically not a weaker `partial`.** It ranks *below* `partial` in
 * overallCoverage: CA ships `partial` with brands, agencies and a number plan
 * and lacks only French keywords, whereas a `minimal` pack has no brand
 * knowledge at all. The value it adds is a *positive* one — naming the local
 * authority and telling the user where to report — never a cleaner pass.
 */
export type RegionCoverage = "full" | "partial" | "minimal" | "none";

/**
 * Urgency signals grouped by campaign so each can be tuned or removed
 * independently. Checkers consume the flat union (see RegionPack.urgencyWords);
 * the grouping exists for maintenance and provenance, not for scoring.
 *
 * Group names are deliberately generic rather than national — `utility` rather
 * than NBN, `pension` rather than superannuation — so other regions can fill
 * the same slot with their own equivalent.
 */
export interface UrgencyGroups {
  /** Generic pressure language common to nearly all scam messaging. */
  generic: string[];
  /** Impersonated foreign police / immigration / consular threats. */
  foreignAuthority: string[];
  /** Road toll and congestion-charge lures. */
  toll: string[];
  /** Parcel / delivery-failure lures. */
  parcel: string[];
  /** AI voice-clone and family-emergency follow-up messages. */
  voiceClone: string[];
  /** Telco / broadband disconnection threats. */
  utility: string[];
  /** Retirement / pension scheme phishing. */
  pension: string[];
  /** Fake product-recall lures. */
  recall: string[];
  /** Tax and cost-of-living *benefit* lures (refunds, rebates). */
  tax: string[];
  /** Tax *coercion* lures (debt, audit, enforcement threats). */
  taxThreat: string[];
}

/**
 * National number-plan semantics that libphonenumber cannot supply.
 *
 * The library owns parsing, validity, line type and country — that is a static
 * lookup table, not a model, so it fits the rule-based constraint. What it has
 * no opinion on is *scam* semantics: which ranges scammers favour, and which
 * number shapes get impersonated here. That judgement is regional, so it lives
 * in the pack.
 *
 * A region may omit this entirely; phone analysis then relies on libphonenumber
 * plus the universal signals (wangiri, high-scam country codes) alone.
 */
export interface PhonePlan {
  /**
   * Premium-rate prefixes in national (0-prefixed) form.
   *
   * Deliberately ours rather than the library's: libphonenumber rejects AU
   * `190x` numbers as invalid, so deferring to it would downgrade a "you will
   * be charged premium rates" warning into a generic "invalid number" — less
   * useful advice for exactly the case that costs money.
   */
  premiumPrefixes?: string[];
  /** Copy for the premium-rate flag; names the local range, so it's regional. */
  premiumFlag?: string;

  /**
   * Mobile prefixes commonly allocated to VoIP / virtual-number providers.
   * Number portability makes carrier attribution unreliable, so this is a hint,
   * not an assertion — it only nudges risk to medium.
   */
  voipMobilePrefixes?: string[];

  /** Geographic area/STD codes → human-readable area, in national form. */
  areaCodes?: Record<string, string>;

  /**
   * Region-specific emergency numbers, added to the universal set in
   * phoneIntel. That set (000/999/911/111/112…) already covers the common
   * ones and applies regardless of region — a pack must not be required for an
   * emergency number to be recognised. Use this only for national additions.
   */
  emergencyNumbers?: string[];

  /**
   * Copy for toll-free and shared-cost lines. Both are heavily impersonated,
   * but the number ranges and the bodies scammers pose as differ per country,
   * so the wording is authored regionally rather than templated.
   */
  tollFreeFlag?: string;
  sharedCostFlag?: string;
}

/**
 * Impersonated consumer brands, split by how they're matched.
 *
 * Extracted from scamDetector in Phase 5 — these lists were still hardcoded AU
 * arrays inside the checkers, which meant a UK pack would have scored `commbank`
 * and `linkt` and missed `hsbc` and `dvla` entirely. The interface holds them
 * now because *which* brands get impersonated is the most region-specific signal
 * there is.
 *
 * The `substring` / `word` split is not cosmetic. Both lists are matched against
 * unanchored text, so a short entry collides: bare "agl" fires on "bagel",
 * "eagle" and "flagship", and UK "eon" fires on "peon" and "neon". Anything
 * under ~5 characters, or that reads as a common English fragment, belongs in
 * `word` and is matched on \b boundaries instead.
 */
export interface BrandSet {
  /** Distinctive enough to match as a bare substring. */
  substring: string[];
  /** Short or dictionary-colliding names, matched on word boundaries. */
  word: string[];
}

/** Signals with no national tie — shared by every region. */
export interface BaseSignals {
  urgency: Pick<UrgencyGroups, "generic" | "voiceClone">;
  /** Prize / winnings / guaranteed-return bait. */
  rewardWords: string[];
  /** Credential, payment and remote-access solicitation. */
  requestWords: string[];
  /** URL shorteners that hide the real destination. */
  shortenerDomains: string[];
  /** TLDs with high phishing-abuse ratios. */
  suspiciousTlds: string[];
  /** Public IPFS gateways used for takedown-resistant phishing. */
  ipfsGateways: Set<string>;
  /** Free-tier cloud platforms used as phishing hosting. */
  suspiciousHosting: string[];
  /** Per-platform score overrides for suspiciousHosting; default is +35. */
  hostingScores: Record<string, number>;
  /** Named fraudulent trading platforms with regulator warnings. */
  fakeInvestmentPlatforms: string[];
  /** Brands used as cover in callback/TOAD phishing. */
  callbackBrands: string[];
  /**
   * Crypto exchanges named in the "exchange rings you about your account" SMS
   * composite. A narrower list than callbackBrands, which also carries
   * tech-support and e-signature covers — those belong to the email invoice
   * script, not this one. Regions append their local exchanges.
   */
  cryptoExchanges: string[];
  /**
   * Brands impersonated in hostnames worldwide, unioned into every pack's
   * `typosquatBrands.substring`.
   *
   * A flat list rather than a `BrandSet`: there is no global `word` half. The
   * word rule exists for names too short or too dictionary-like to substring-
   * match safely, and judging that safely for a country whose language and
   * business names nobody here knows is exactly the research a `minimal` pack
   * does not do. See GLOBAL_TYPOSQUAT_BRANDS in base.ts.
   */
  typosquatBrands: string[];
}

/** The national layer, authored per country. */
export interface RegionDefinition {
  code: RegionCode;
  /** Display name for user-facing copy. */
  name: string;
  coverage: RegionCoverage;

  /**
   * Languages this region's users read scam messages in, most widely read
   * first. Required, so a new pack cannot omit it by accident — a pack with no
   * declared language would silently opt out of every language-scoped check.
   *
   * Declaring a language is not a claim to detect it; see LanguageCode.
   */
  languages: LanguageCode[];

  /** Campaign urgency groups this region contributes on top of base. */
  urgency: Omit<UrgencyGroups, "generic" | "voiceClone">;

  /**
   * Government agencies, national posts and toll operators impersonated in
   * this region. Matched case-insensitively.
   */
  authorityMentions: string[];
  /**
   * The subset of authorityMentions that are also ordinary words in a language
   * this region reads, and so match only when written in caps.
   *
   * "sec" is the SEC and "a sec"; "ice" is ICE and frozen water; "police" and
   * "sars" and "revenue" likewise. A case-insensitive match cannot tell these
   * apart, and both ways of resolving it by editing the list are wrong: drop
   * the entry and the acronym-only lure ("SEC NOTICE: …") stops scoring, which
   * is the common SMS form; keep it and ordinary messages are told they name a
   * government agency.
   *
   * Entries listed here must also appear in authorityMentions — they are a
   * matching rule for those entries, not an additional list. Enforced by
   * acronymWordCollision.test.ts, which also fails if a colliding entry is
   * missing from here.
   */
  caseSensitiveAuthorities?: string[];

  /**
   * The subset of authorityMentions whose name also belongs to something
   * ordinary, and so match only where the message presents the body as the one
   * speaking or calling: "Agent Smith from CISA", "CISA called me".
   *
   * For a collision that case cannot settle. CISA is both a US agency and an
   * auditor certification, in caps either way. Entries must also appear in
   * authorityMentions, as for caseSensitiveAuthorities. See mentionsAsSpeaker.
   */
  speakerOnlyAuthorities?: string[];

  /**
   * The subset of authorityMentions that have publicly committed to sending no
   * links in unsolicited SMS — a link alongside one of these is a scam signal.
   * Must be a subset of authorityMentions, else the flag copy would misstate.
   */
  noLinkSenders: string[];
  /** Copy for the no-link-sender flag; names the bodies, so it's per-region. */
  noLinkSendersFlag: string;
  /**
   * Where the bodies' no-links commitment is published, as an https URL on the
   * country's own government namespace. Required before a `minimal` pack may
   * fill `noLinkSenders`: that tier does no local research, so the policy
   * claim the flag makes has to rest on the government's own words.
   */
  noLinkSendersSource?: string;

  /** Impersonated foreign authorities that have no jurisdiction here. */
  foreignAuthorityMentions: string[];
  /** Copy for the foreign-authority flag. */
  foreignAuthorityFlag: string;

  /**
   * National bank-routing identifiers ("bsb" in AU, "sort code" in GB). Used by
   * the bond-redirect composite, which pairs a rental context with a bank-detail
   * ask — hardcoding one country's term would silently drop half the composite
   * elsewhere.
   *
   * These may also appear in `requestWords`, and usually should: the two serve
   * different rules. `requestWords` scores the bare ask ("send your sort code")
   * additively with other solicited identifiers, while this list is one half of
   * a composite that fires only alongside a rental context. Listing an
   * identifier in both is intentional, not duplication.
   *
   * What must *not* happen is listing a phrase twice within `requestWords`
   * itself — it is substring-matched, so "new sort code" alongside "sort code"
   * scores one phrase twice.
   */
  bankIdentifiers: string[];

  /** Digital-identity re-registration phishing phrases. */
  identityRereg: string[];
  /** Copy for the identity re-registration flag. */
  identityReregFlag: string;

  /**
   * Address-correction phrases that score only alongside a parcel/delivery
   * signal. Optional: a region defines it when its carrier's dominant lure is
   * address-shaped, which today is AU only. Ordinary retail commerce uses these
   * words, so they must never score flat — see PARCEL_ADDRESS_PHRASES in au.ts.
   */
  parcelAddressPhrases?: string[];

  /**
   * Copy for the named-fraudulent-platform flag. A function because the flag
   * embeds the matched platform name, and the sentence names this region's
   * regulator — both vary per region.
   */
  fakeInvestmentPlatformFlag: (platform: string) => string;

  /**
   * Brands whose names appearing in a *hostname* indicate typosquatting —
   * banks, telcos, government portals, retailers. Checked with
   * `hostname.includes()`, excluding the region's own trusted suffixes below.
   *
   * **This region's own brands only.** Globally-impersonated names live in
   * `BaseSignals.typosquatBrands` and are unioned in by `buildPack`, so a pack
   * listing one here would score it twice — the URL checker adds a signal per
   * matching entry. Enforced by test rather than left to convention.
   */
  typosquatBrands: BrandSet;

  /**
   * Hostname suffixes that exempt a typosquat match, because a brand name under
   * them is expected rather than suspicious.
   *
   * **Only eligibility-restricted suffixes belong here.** The exemption
   * suppresses brand scoring entirely, so it is only safe where the registry
   * verifies who may register: `.gov.au` and `.com.au` require government
   * status or an ABN, and `.gov.uk` / `.nhs.uk` are restricted to public bodies.
   * Open registrations must *not* be listed — `.co.uk` and `.org.uk` are sold to
   * anyone, so exempting them would whitelist exactly the domains scammers buy
   * (`barclays-secure-verify.co.uk` scoring no brand signal at all).
   *
   * This is why the field can't simply be "the region's own suffixes": that
   * reasoning holds for Australia, where the national second-level domains are
   * all gated, and breaks for the UK. Legitimate brands on an open suffix are
   * handled by `legitDomains` instead, which is an explicit allowlist rather
   * than a blanket pattern.
   */
  trustedHostSuffixes: string[];

  /**
   * The subset of `trustedHostSuffixes` whose registry admits government bodies
   * only: the jurisdiction's own government estate. `.gov` is open only to US
   * government organisations, so every host under it is a government site.
   *
   * A link to such a host is a link to the government itself, so the SMS
   * official-link exemption accepts it for any agency the message names, with
   * no allowlist entry and no agency name in the host. Local government is the
   * case this exists for. A county sheriff publishes under the county's `.gov`
   * domain, not under a domain named after the sheriff.
   *
   * Narrower than `trustedHostSuffixes`, which asks only whether the registry
   * vets who may register. `.ac.jp`, `.or.jp`, `.edu.br`, `.ac.in`, `.edu.sg`
   * and `.ac.za` are vetted, so a brand name under them is no squat. But they
   * admit universities and non-profits, not agencies, and a university page is
   * not an agency's official channel.
   *
   * Every entry must also be in `trustedHostSuffixes`, which regions.test.ts
   * asserts. Like that field, this is a registry fact rather than local
   * judgement, so a `minimal` pack may assert it.
   */
  governmentHostSuffixes: string[];

  /**
   * Public suffixes on which this region's brands legitimately register.
   *
   * Gates the "the brand owns the registrable label, so it is the real site"
   * exemption in the typosquat rule. `barclays.co.uk` is Barclays; the label is
   * the brand and the suffix is one a UK brand actually uses, so no flag.
   * `barclays.gov.co` also has "barclays" as its registrable label — `gov.co`
   * is a genuine public suffix — but Colombia's government namespace is not
   * somewhere a UK bank registers, so the exemption must not apply and the
   * squat must still score.
   *
   * **This is a different question from the Public Suffix List, and the
   * distinction is the whole reason this field exists.** The PSL answers "where
   * is the registration boundary" — a structural fact, and it correctly says
   * `gov.co` is a suffix. This answers "would this region's brands be here at
   * all", which is a judgement about impersonation and cannot be derived from
   * structure. Before the PSL, a hand-kept suffix list conflated the two by
   * simply omitting `.gov.co`, `.com.co` and `.co.io`; that worked only because
   * the list was also wrong about structure, and it broke the moment a region
   * shipped on a suffix nobody had listed.
   *
   * Also distinct from `trustedHostSuffixes`, which is narrower again: that
   * asks "is registration eligibility-restricted" (`.gov.uk` yes, `.co.uk` no)
   * and suppresses brand scoring entirely. This one only decides whether owning
   * the label counts as proof of authenticity.
   *
   * An open suffix belongs here — `.co.uk` is sold to anyone, and Barclays is
   * still on it. Omitting a region's real suffixes causes false positives on
   * genuine sites; adding a foreign one reopens the squat gap.
   */
  brandSuffixes: string[];

  /**
   * Genuine sites that this pack's `typosquatBrands` run on ANOTHER country's
   * ending, as registrable domains ("jbhifi.co.nz").
   *
   * Exempts that one domain from the brand rules, where adding its suffix to
   * `brandSuffixes` would exempt every brand on it. Add one only after checking
   * that the site is the brand's, or redirects to a site that is. A foreign site
   * missing from here costs a low-scoring note, not an accusation.
   */
  brandForeignSites?: string[];

  /**
   * Non-government brands impersonated in *message bodies* — delivery apps,
   * telcos, energy retailers, exchanges. Scored lower than an authority mention
   * and with separate copy, since "verify via official channels" reads wrong for
   * a food-delivery text.
   */
  brandMentions: BrandSet;

  /**
   * Names that, appearing in an email body sent from a domain outside
   * `trustedHostSuffixes`, indicate impersonation. Deliberately narrower than
   * brandMentions — only bodies whose real mail always comes from a national
   * domain, so a mismatch is meaningful rather than merely possible.
   */
  officialSenderNames: string[];

  /** Known-legitimate domains that should short-circuit URL scoring. */
  legitDomains: string[];

  /**
   * Domains of organisations named in `authorityMentions` that do NOT sit on a
   * gated national suffix — Australia Post on `.com.au`, for instance.
   *
   * Used only to recognise that an email genuinely came from the body it talks
   * about, so the impersonation signal does not fire on the organisation's own
   * mail. Kept apart from `legitDomains` because that list short-circuits URL
   * scoring to "safe" with government-specific copy, which would be wrong here:
   * a link on a corporate domain still deserves normal scrutiny, and only the
   * *sender* claim is being resolved.
   *
   * Add a domain only when the organisation is in `authorityMentions` and its
   * real mail demonstrably comes from that domain. An entry here weakens a scam
   * signal, so the bar is evidence, not plausibility.
   *
   * Optional: a pack with no researched entries omits it and the impersonation
   * signal behaves exactly as before. Absent means "we have not checked", which
   * is the safe default — never "no such domains exist".
   */
  authorityOwnDomains?: string[];
  /**
   * Benefit-programme lure phrases that must never score on their own.
   *
   * Gated by the caller on a link or an information ask, because the wording is
   * shared with the genuine programme's own correspondence. Optional: a pack
   * with none omits it.
   */
  gatedBenefitPhrases?: string[];
  /** Copy for the legit-domain pass; names the jurisdiction, so it's regional. */
  legitDomainFlag: string;
  /** Details line for the legit-domain pass. */
  legitDomainDetails: string;

  /**
   * Sender-ID registration scheme, where the region has one. Scammers tell
   * victims to ignore an "Unverified" label; that only means something where
   * such a scheme exists, so a region without one omits this and the rule is
   * skipped rather than asserting foreign regulation.
   */
  senderIdFlag?: string;

  /**
   * Flag for an agency message that moves the conversation onto WhatsApp or
   * Telegram. Whether a government uses those apps is a per-country fact —
   * Singapore runs official Gov.sg WhatsApp channels, and some agencies
   * elsewhere take reports there — so only a region whose agencies are on
   * record as never doing it sets this, and the rule is skipped elsewhere.
   */
  authorityMessagingAppFlag?: string;

  /** Where to report a confirmed scam — the agency differs per jurisdiction. */
  reportingBody: string;

  /**
   * Report-a-scam URL for `reportingBody`, used by the UI's action steps and
   * report-success footer. Optional: packs for jurisdictions without a single
   * stable reporting URL omit it and the UI renders the body name as plain
   * text rather than linking nowhere. Must be an https URL on a domain the
   * pack already trusts (ideally one in `legitDomains`), never a URL
   * shortener or a redirect — this link is the last line of a "this is almost
   * certainly a scam" verdict, so it has to survive scrutiny.
   */
  reportingUrl?: string;

  /** National number-plan semantics. Omitted where we have none authored. */
  phonePlan?: PhonePlan;

  /** Region-specific brands appended to the base callback-brand list. */
  callbackBrands?: string[];
  /** Locally-popular crypto exchanges appended to the base exchange list. */
  cryptoExchanges?: string[];
  /**
   * Real public figures a national regulator has named as faked in investment
   * ads: deepfake videos and fabricated news articles "endorsing" a trading
   * platform. Read by the endorsement composite, which never scores a name on
   * its own: these people are named in ordinary news every day. Only names a
   * regulator has published belong here.
   */
  impersonatedPublicFigures?: string[];
  /** Region-specific fraudulent platforms appended to the base list. */
  fakeInvestmentPlatforms?: string[];
  /**
   * Fraudulent platforms whose name also sits inside ordinary words or names,
   * so it is matched on word boundaries. The main list matches anywhere, which
   * is what catches a name glued into a domain. Scores the same.
   */
  fakeInvestmentPlatformWords?: string[];
  /** Region-specific reward/bait phrases appended to the base list. */
  rewardWords?: string[];
  /** Region-specific solicited identifiers appended to the base list. */
  requestWords?: string[];
}

/**
 * A fully-resolved pack: base merged with one region. This is what checkers
 * consume — they never reach into base or a region definition directly.
 */
export interface RegionPack {
  code: RegionCode;
  name: string;
  coverage: RegionCoverage;
  /** Languages this region's users read, most widely read first. */
  languages: LanguageCode[];
  /** Authority entries that match only in caps — see RegionDefinition. */
  caseSensitiveAuthorities: string[];
  /** Authority entries that match only as the speaker — see RegionDefinition. */
  speakerOnlyAuthorities: string[];

  /** Grouped urgency signals, base and region combined. */
  urgency: UrgencyGroups;
  /** Flat union of every urgency group — what the checkers match against. */
  urgencyWords: string[];

  rewardWords: string[];
  requestWords: string[];

  shortenerDomains: string[];
  suspiciousTlds: string[];
  ipfsGateways: Set<string>;
  suspiciousHosting: string[];
  hostingScores: Record<string, number>;

  fakeInvestmentPlatforms: string[];
  /** Platforms matched on word boundaries — see RegionDefinition. */
  fakeInvestmentPlatformWords: string[];
  callbackBrands: string[];
  cryptoExchanges: string[];
  /** Empty where the region names none. */
  impersonatedPublicFigures: string[];

  typosquatBrands: BrandSet;
  trustedHostSuffixes: string[];
  /** Government-only subset of `trustedHostSuffixes` — see RegionDefinition. */
  governmentHostSuffixes: string[];
  /** Suffixes this region's brands legitimately register on. */
  brandSuffixes: string[];
  /** Brands' genuine sites on other countries' endings — see RegionDefinition. */
  brandForeignSites: string[];
  brandMentions: BrandSet;
  officialSenderNames: string[];

  authorityMentions: string[];
  noLinkSenders: string[];
  noLinkSendersFlag: string;
  noLinkSendersSource?: string;
  foreignAuthorityMentions: string[];
  foreignAuthorityFlag: string;
  bankIdentifiers: string[];
  identityRereg: string[];
  identityReregFlag: string;
  /** Gated address-correction phrases; empty for regions that define none. */
  parcelAddressPhrases: string[];
  fakeInvestmentPlatformFlag: (platform: string) => string;
  legitDomains: string[];
  authorityOwnDomains: string[];
  gatedBenefitPhrases: string[];
  legitDomainFlag: string;
  legitDomainDetails: string;
  senderIdFlag?: string;
  authorityMessagingAppFlag?: string;
  reportingBody: string;
  /** Resolved report-a-scam URL; absent where the definition carries none. */
  reportingUrl?: string;
  /** Always present on a resolved pack; an empty plan where none is authored. */
  phonePlan: PhonePlan;
}

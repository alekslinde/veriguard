# Threat-intelligence roadmap — 2026-12-20

**Correction (2026-12-22):** one of this cycle's original findings (a
bank-detail-redirection proposal for AU/BASE) was withdrawn after review —
it had already shipped before this sweep ran. See the Correction under
"Step 1 — live orientation" below for the full account; it is kept there
as a withdrawal note rather than deleted, per this archive's convention of
correcting in place.

## Methodology note for this cycle

Each proposal's headline test message carries a before-score and an
after-score, both measured against the live detector, never calculated
by hand — with three named exceptions: the DE proposal's second phrase
(`"paket nicht zustellbar"`) was never run against a message of its own,
and neither was the hypothetical of both DE phrases matching the same
message (the "two hits, +20" figure in the DE acceptance criterion below
is arithmetic on the per-hit weight, not a run of the function); and AU-2
(the Yepbit lookalike domains) is evidence only and has no proposed rule
to measure. SG's illustrative bare-brand example ("Shopee: your parcel is
held…") was measured both before and after — it's included specifically
to show that adding the brand alone makes no difference (`unknown 0`
both times), not because the proposal is expected to move it. Where a
figure below is followed by its arithmetic in parentheses — SG's "(exact:
30 + 20)", FR's "(three phrase hits × 10 each, under the 35 per-message
cap)", AU's `checkEmail` 0.7-discount breakdown — that arithmetic explains
a number that was itself measured, never a substitute for measuring it;
every other figure below was reached by running the function, not by
calculation alone. The before-score is the candidate message run as-is. The after-score — for
SG/FR/DE, where the proposal is a pack-data addition (`brandMentions`,
`urgency.parcel`), not yet in `main` — was obtained by applying that exact
addition to a local copy of the pack file, running the same message through
the real function, and reverting the pack file before anything was
committed; AU's after-score (`fakeInvestmentPlatforms`) was obtained the
same way. Not every proposal was measured against the same function, and
that distinction mattered this cycle: AU's before/after figures cover
`checkSms`, `checkCustom` and `checkEmail` individually (see the Proposed
detection improvements table); SG/FR/DE are measured through `checkSms`
only, since that is the channel each lure arrives on. The Correction below
describes a measurement that used only `checkCustom` and was wrong as a
result — that was a mistake in one withdrawn finding, not a general
property of `checkCustom`. The region count, coverage tiers, and every
claim about what the engine already catches were checked directly against
the files in this repository, not from memory or from last cycle's
roadmap.

The region demand signal was not measured — see that section below.

## Step 1 — live orientation

`ls packages/detect/src/regions/*.ts | wc -l` → 32 files. Excluding
`base.ts`, `rest-of-world.ts`, `types.ts`, `index.ts` and
`languageCoverage.ts` (not region packs) leaves **27 region packs**:

| Coverage | Regions |
|---|---|
| `full` (5) | AU, GB, IE, NZ, US |
| `partial` (1) | CA |
| `minimal` (21) | AE, BR, DE, ES, FR, ID, IN, IT, JP, KE, KR, MX, NG, NL, PH, PL, SE, SG, TH, VN, ZA |

Plus `rest-of-world.ts` (code `ZZ`, `coverage: "none"`), the base-only
fallback, not counted among the 27. Identical count and tiers to the
2026-12-06 cycle — no pack has changed coverage tier since.

Full read of `types.ts` and `base.ts`. `scamDetector.ts` read partially
(~2,000 of ~3,755 lines — the signal-list and URL/SMS-checker sections, not
`checkEmail`, `checkPhone` or `checkCustom` in full) and otherwise searched
by `Grep` for the specific functions this cycle's measurements needed. Any
"already covered" conclusion drawn from that file rests on this partial
read plus targeted search, not a line-by-line read of the whole file. (The
signal *arrays* this cycle's "already covered" claims name —
`URGENCY_TAX_THREAT`, `IDENTITY_REREG`, `URGENCY_VOICE_CLONE` — live in the
pack files, `au.ts` and `base.ts`, both read in full; the generic
hit-counting logic that consumes them is in the part of `scamDetector.ts`
that was read.) Also read in full: `phoneIntel.ts`,
the `signals/` composite modules (`settlementRedirect.ts`, `clickfix.ts`,
`walletUpdate.ts`, `endorsement.ts`, `familyImpersonation.ts`,
`taskPayment.ts`, `splicedWording.ts`, `phone.ts`), `au.ts`, `sg.ts`,
`fr.ts`, `de.ts`, `id.ts`, and the `README.md` archive conventions.
`gb.ts` and `ca.ts` were only spot-read (grepped for specific entries, not
read end to end), so the GB and CA "already covered" conclusions below
rest on that narrower check, not a full read. The last three roadmaps
(`2026-12-06`/`2026-11-29`/`2026-11-22`)
were read for their watchlist sections and region-coverage tables — carried
items are addressed in the "Lower-priority / watchlist items" section
below rather than re-investigated from scratch, and the
2026-12-06 executive summary was checked item-by-item against the live
code (see below) — it had no Status block when this sweep started; this
cycle adds one, to `2026-12-06-threat-roadmap.md` itself.

**All six of the 2026-12-06 executive-summary items are shipped**, confirmed
by grep against the current tree: Punycode decoding (`punycode.ts`, imported
in `urlSanitizer.ts`), `"commsec"` in `au.ts` (`typosquatBrands`/
`brandMentions`/`officialSenderNames`), the `at&t` ampersand spelling now in
`us.ts` (Verizon and T-Mobile were already there before this cycle — see
the 2026-12-06 Status block's US-D1 deviation note for the exact scope),
`th.ts`'s `noLinkSenders` is now populated, `"jbhifi"`/
`"harrisfarm"`/`"aldi"`/`"ikea"` are in `au.ts`, and the bank-detail
invoice/payroll BEC widening (the 2026-12-06 roadmap's second executive-summary item, filed as #566) shipped via
#579 on 2026-12-13.

**Correction (2026-12-22):** this roadmap originally carried the #566
invoice/payroll BEC-widening proposal forward as still-open, filed it again
as a new issue, and used it as the basis for an "AU-W1" finding below with
measured before/after scores. That was wrong on two counts: #566 was already
closed by #579 seven days before this sweep ran (2026-12-13 to 2026-12-20),
and the "before" scores were
measured with `checkCustom` rather than `checkSms`/`checkEmail`, which is
where #579's fix actually lives — measured correctly, the gap this proposal
described no longer exists. The GitHub issue filed for it (#592) has been
closed as a duplicate of the already-shipped #566. The exec-summary item
and the proposals-table row and acceptance criterion it produced have
been removed outright; the finding itself, at §"AU-W1" below, is kept,
but rewritten as a short withdrawal note explaining what was wrong and
why, in place of the original claim, rather than left standing
incorrectly.

## Executive summary — top picks this cycle, ranked by impact × ease

1. **[AU]** Add nine fraudulent AI-trading platform brand names — four
   quoted directly by ASIC (CFD Reserve AI, Zeongrow, Arbinio, BTC +750
   Dilc) and five read from domains with no quoted name: one, GuardEquity
   AI, is the CFD Reserve AI entity's *own* second domain
   (`guardequity.ai`) read as a display name, and the other four
   (NeuroInvest, VoltrexGroup, SwissWealthPro, WomanInFinances) come from
   separate entities in the same ASIC-named cluster that have no quoted
   name of their own — to `au.ts`'s
   `fakeInvestmentPlatforms`. Measured: the named-fraudulent-platform signal
   does not fire on any of these today in any of the three real entry
   points that read this list — see the Proposed detection improvements
   table below for the full `checkSms`/`checkCustom`/`checkEmail`
   before/after. Near-zero FP, same regulator (ASIC Investor Alert List via
   IOSCO I-SCAN).
2. **[SG]** Seed `sg.ts`'s empty `brandMentions` (`{ substring: [], word: [] }`
   today) with `dbs` and `shopee`. Four Singapore Police Force advisories —
   15 Jul 2026 (courier-company impersonation), 20 Aug 2026 (S$2.2m+ in
   iMessage-channel losses, 30,000+ accounts disrupted), 2 Sep 2026 (DBS and
   Shopee named directly), and 14 Nov 2026 (S$31,000+ in a newer courier
   wave) — describe the same iMessage-phishing pattern naming DBS and
   Shopee specifically or courier brands generally. (Two other 2026 SPF
   advisories turned up in research — 27 Mar on SG Post impersonation via
   WhatsApp, 29 Oct on SIMBA staff impersonation — but name different brands
   on a different channel and aren't evidence for this proposal.) Measured:
   "DBS: Your account has been suspended
   due to unusual activity. Call 1800-111-1111 to verify." scores
   `suspicious 30` today on generic urgency wording alone, with no
   brand-specific signal; adding `"dbs"` settles the engine's existing
   deferred brand-mention row (+20, corroborated by the urgency hit already
   present) and raises the identical message to `likely_scam 50`. A brand
   name with no other signal present in the message does not move by
   itself — `brandMentions` is designed to corroborate, not to score
   alone — so the gap this closes is lures that already carry urgency
   wording or a link, which the reported SG cases do.
3. **[FR]** Seed `fr.ts`'s empty `urgency.parcel` (`[]` today — the pack
   deliberately carries no French-language campaign phrases yet) with the
   French delivery-smishing opener the Ministère de l'Intérieur has
   specifically named. Measured: the textbook French parcel-smishing opener
   with no link scores `unknown 0` today — completely unseen, not even a
   generic urgency hit.
4. **[DE]** Seed `de.ts`'s equally empty `urgency.parcel` with two German
   phrases, sourced from Verbraucherzentrale Hamburg and a 2 Dec 2026
   consumer-tech report. Measured on the textbook German opener, which
   matches only the first of the two phrases: with its accompanying link
   (the lure Verbraucherzentrale Hamburg describes always carries one),
   the message scores `suspicious 35` today on the link alone; adding the
   phrase raises the identical message to `likely_scam 45`, crossing a
   verdict tier. On text alone, with no link, the same one phrase raises
   the message from `unknown 0` to `unknown 10` — still below the
   `suspicious` floor (20) on a single hit, so this proposal's measurable
   benefit is in combination with the link/TLD signal a real lure carries,
   not on the bare opener by itself. (The second phrase,
   `"paket nicht zustellbar"`, exists to catch the shorter variant of the
   same lure and wasn't separately measured against a message of its own.)

## New/evolved threats this week, by region

### Australia (`full`) — deepest pass

**AU-1. ASIC Investor Alert List: nine-entity, eleven-domain fake-AI-trading-
platform ring impersonating eToro AUS Capital Limited.** ASIC's Investor
Alert List (mirrored on IOSCO's I-SCAN network and the Dutch AFM's own
warning page) lists at least nine fraudulent operations under the standard
entry name "Impersonation of eToro AUS Capital Limited", across eleven
domains. Exactly **four** carry a regulator-quoted alternate name distinct
from their domain — the source itself says each is "also known as" this
name: CFD Reserve AI (its domains are `guardequity.ai` and
`cfdreserve.net`), Zeongrow (`advancedmarketingstop.com` and
`intelligentprocessoptimization.online`), Arbinio (`ledgerfusionlab.com`),
and BTC +750 Dilc (`rusymyra.pro`). "GuardEquity AI" is **not** one of
these four quoted names, despite reading like one — it is this cycle's own
reading of the `guardequity.ai` domain (one of CFD Reserve AI's own two
domains, alongside `cfdreserve.net`) as a display name, the same treatment
given to the five domains below, not something the source separately
quotes. The remaining five domains — `neuroinvest.link`,
`enterprisoftwareplatform.com`, `womaninfinances.com`, `voltrexgroup.com`,
`swisswealthpro.com` — belong to entities with no quoted name at all, and
carry no alternate name in the source beyond the domain itself.

The proposal below covers nine entries from eight of these nine entities
(`enterprisoftwareplatform.com`'s entity is excluded — see below), not a
one-to-one name count: Zeongrow, Arbinio and BTC +750 Dilc each contribute
one entry under their regulator-quoted name (3 entries); the CFD Reserve
AI entity contributes two entries — its regulator-quoted name
`"cfd reserve ai"`, plus `"guardequity ai"` as a domain-derived second
name for the same operation (2 entries); and four of the five domains with
no quoted name are read as the brand name a visitor would actually see
(NeuroInvest, VoltrexGroup, SwissWealthPro, WomanInFinances — 4 entries) —
lower-confidence than the regulator-quoted names, since the source doesn't
separately confirm these are the names used in outreach, but each is
distinctive enough to carry the same near-zero FP risk. 3 + 2 + 4 = 9, from
four regulator-quoted names and five domain-derived ones.

`"btc +750 dilc"` is matched by `containsLoose`, which is whitespace-tolerant
but not punctuation-tolerant: verified directly, it matches "BTC +750 Dilc"
and "BTC  +750  Dilc" (any run of whitespace between the three parts) but
not "BTC+750Dilc" with no space at all. The entry is kept in the spacing the
source itself quotes the name in, on the understanding that a victim
typing or pasting it is more likely to reproduce that spacing than to
collapse it — but this is a narrower match than the other eight names in
this proposal, which have no internal punctuation to miss.

`enterprisoftwareplatform.com` is
deliberately left out: its domain reads as a generic phrase
("enterprise software platform"), not a brand name distinctive enough for
text matching — adding it as a `fakeInvestmentPlatforms` entry risks matching
ordinary enterprise-software discussion. None of these nine overlap with
`au.ts`'s existing `fakeInvestmentPlatforms` (`yepbit`, `qufc exchange`/
`qufcexchange`, `loxaris`) or with base's four generic names. Sources: ASIC
Investor Alert List (asic.gov.au, moneysmart.gov.au), IOSCO I-SCAN, AFM
(Dutch regulator) mirror warning. See the Executive summary's first item
above for the measured before/after.

**AU-W1 (withdrawn). Checked and already shipped, not a finding (correction, 2026-12-22):** this
roadmap originally listed an "AU-W1" finding here, built around CommBank and the AFP's
3 December 2026 payment-redirection advisory (Scamwatch reports nearly
doubled, 1,388 → 2,691, Apr–Sep 2025 vs. 2026), and used it to re-propose
widening bank-detail redirect detection to supplier-invoice and payroll BEC
framing. That proposal — down to the same evidence — was already filed as
#566 after the 2026-12-06 sweep and shipped via #579 ("fix(detector): score
invoice redirects without IDs") on 2026-12-13, seven days before this
sweep ran. The "still unshipped" claim was wrong because the before-scores behind
it were measured with `checkCustom` rather than `checkSms`/`checkEmail`,
which is where #579's `invoiceRedirect` gate actually lives: measured
correctly, "Our banking details have changed. Please remit all outstanding
invoices to the new account below before Friday to avoid late fees." already
scores `suspicious 30` today via that gate. See the Correction under
"Step 1 — live orientation" near the top of this file for the full
account; the GitHub issue filed from the
original mistake (#592) has been closed as a duplicate.

**AU-2. ASIC's Yepbit enforcement names four specific lookalike domains.**
ASIC's 8 Dec 2026 action against Yepbit (already in `fakeInvestmentPlatforms`
since the 2026-09-13 sweep, #509) names the domains `yepbit6.com`,
`ybtaa.com`, `yepbit.xyz` and `yepbit.net`. The platform name itself is
already caught via text mention; these are hostnames with no corresponding
field to populate (see "Pack-interface notes" below) — recorded here as evidence,
not a proposal.

**Checked and already covered, so not re-proposed:** the ATO's "cryptocurrency
compliance" phishing wave (Oct–Nov 2026, listed on the ATO's own scam-alerts
page) — generic ATO/crypto compliance-threat framing is already caught by
`URGENCY_TAX_THREAT` (`"audit notice"`, `"tax audit"`) plus base's `"crypto"`
request word and the ATO authority mention; the ACCC's "scambling" fusion-cell
campaign (running to 9 Dec 2026) — already covered by the gambling-platform
reward phrases shipped 2026-08-16 (#225); the myID/myGovID "transition" phishing
page warning — already covered by `IDENTITY_REREG`. The "ghost store" AI
fake-retailer watchlist item (carried since 2026-11-15) remains unresolved —
no safe keyword-level rule identified this cycle either; still needs a product
decision, not a word-list fix.

### GB, US, NZ, IE (`full`) — checked, nothing new this cycle

**GB.** "Spray and pay" / "SMS blaster" Christmas parcel smishing was widely
covered this week (a 4 Dec 2026 *This Morning* segment, GB News, Thinkmoney).
The lure content — a small redelivery fee claimed by a message impersonating
Royal Mail or Evri — is already caught: `gb.ts`'s `URGENCY_PARCEL` already
lists `"redelivery fee"`, `royal mail`/`royalmail`/`evri`/`hermes` are already
in `brandMentions`, and the engine's generic small-fee composite in
`scamDetector.ts` already scores a trivial-amount payment demand. What is
genuinely new is the *delivery mechanism* — an illegal portable "SMS blaster"
cell tower that bypasses carrier spam filtering and can inject into an
existing message thread — which is a network-layer evasion technique with no
text-content signature to add; this is the same conclusion the 2026-12-06
roadmap reached about SMS sender-ID/thread-injection generally. No proposal.

**US.** Holiday fake-delivery-text coverage (FBI/USPS Inspection Service
regional warning, early Dec 2026; multiple outlets) describes the same
USPS/FedEx/UPS impersonation pattern `us.ts` already catches — these parcel
carriers are long-established entries, not new from any recent cycle. No
new IOC or brand surfaced beyond what already ships.

**NZ.** ANZ NZ's December 2026 note flags a general rise in phishing texts and
emails but gives no new tactic, brand or phrase beyond what's already covered.
NCSC NZ's public alerts feed (checked directly) carried nothing but CVE/
vulnerability advisories in the review window (17 Dec down to 1 Oct 2026) —
no consumer-scam item at all this cycle. Quiet.

**IE.** An Post/Revenue customs-fee smishing continues (seasonal coverage,
no new dated advisory); already caught by `ie.ts`'s existing `"customs fee"`/
`"customs duty owing"` parcel urgency. IE-D8 (exact Fixed Charge Notice SMS
wording) remains outstanding and unfiled — sixth cycle running, no source has
yet quoted the literal lure text.

### Canada (`partial`) — light pass

Interac e-Transfer "bank investigator" fraud (victim told to e-Transfer funds
to their own phone, then asked for the code from the resulting link — a
session-hijack variant of the long-running investigator script) and CRA
impersonation via fake e-Transfer notices are both already covered:
`ca.ts` already lists `interac`/`e-transfer`/`etransfer` across
`requestWords`, `brandMentions` and `officialSenderNames`, and `CRA never
demands payment by gift card, e-transfer...` is already in the pack's own
comments. No new finding. The French-language structural gap keeping `ca.ts`
at `partial` is unchanged — carried, not re-investigated (same conclusion five
cycles running).

### Minimal-coverage regions touched this cycle: SG, FR, DE

Rotation note: the 2026-12-06 cycle deliberately swept all 27 packs at once
(a stated one-off deviation); this cycle returns to a rotating subset as that
roadmap recommended. SG, FR and DE were chosen because each produced a
concrete, sourced, measured gap (see the Executive summary's SG/FR/DE
items above and the proposals
table). The remaining 18 minimal packs (AE, BR, ES, ID, IN, IT, JP, KE, KR,
MX, NG, NL, PH, PL, SE, TH, VN, ZA) were not actively researched this cycle
beyond the checks already reported for ID and KR below.

**ID.** Satgas PASTI's December 2026 updates (17 Dec high-level meeting; 1,529
illegal entities stopped Jan–Nov 2026) describe deposit-based and task-based
investment-scam patterns in aggregate but name no new specific platform or
phrase. Already covered in substance: `id.ts` carries the `ojk` authority
mention and the fraudulent-platform composite already fires on a named
platform; the generic task-payment composite (`signals/taskPayment.ts`)
already covers task-based scheme framing. Quiet.

**KR.** No December 2026 FSC/FSS release found. The most recent dated material
is the FSC's 10 Feb 2026 Lunar New Year "10 Commandments" advisory (AI
voice-clone kidnapping calls, malicious-app installation, loan-repayment
redirect to a third-party account) — already covered by base's
`URGENCY_VOICE_CLONE` group and the remote-access/malware request words.
Carried: still needs a native-Korean-language review pass, as recommended
since 2026-11-15.

### Cross-region / country-independent

Nothing new found this cycle beyond what's already in base. AI voice-cloning
coverage this week (Trend Micro, Fortune, McAfee survey data) restates the
existing family-emergency/kidnap script already covered by
`URGENCY_VOICE_CLONE` and the `FAMILY_IMPERSONATION_SIGNALS` composite — no
new phrasing. The widely-reported "CAPTCHAgeddon" ClickFix variant, despite
surfacing in a search dated December 2026, is Guardio research **originally
published August 2025**; its Win+R/Terminal mechanics are exactly what
`signals/clickfix.ts` already detects. Tycoon 2FA/Evilginx coverage this week
is post-takedown infrastructure churn, not a new lure shape; the engine's
OAuth2/OpenID path-shape rule (shipped 2026-09-25) is unaffected either way.
QR-code (quishing) volume continues to climb (Microsoft: 18.7m attacks in
March 2026) but no new *evasion shape* was found this cycle beyond the
HTML-table/PDF-embedded tricks already on the 2026-12-06 watchlist as an
architecture question.

## Proposed detection improvements

| Tactic | Proposed rule | Target pack/file | Region(s) | FP risk | Priority |
|---|---|---|---|---|---|
| ASIC eToro-impersonation AI-trading ring | Add `"cfd reserve ai"`, `"guardequity ai"`, `"zeongrow"`, `"arbinio"`, `"btc +750 dilc"`, `"neuroinvest"`, `"voltrexgroup"`, `"swisswealthpro"`, `"womaninfinances"` to `fakeInvestmentPlatforms` (`enterprisoftwareplatform.com` deliberately excluded — see AU-1) | `packages/detect/src/regions/au.ts` | AU | Very low — nine distinctive invented brand names, no dictionary/common-word collision, same bar as existing `yepbit`/`loxaris` entries | HIGH |
| DBS/Shopee impersonation smishing & iMessage phishing | Add `"shopee"` to `brandMentions.substring` and `"dbs"` to `brandMentions.word` | `packages/detect/src/regions/sg.ts` | SG | Low — `"dbs"` is only 3 characters and `brandMentions.substring` has no automatic boundary protection (unlike `mentions()`), so it must go in `word`, not `substring`, to avoid matching inside tokens like "database"; `"shopee"` is distinctive enough for `substring` | MEDIUM |
| French parcel-redelivery smishing opener | Add `"bonjour, c'est le livreur"`, `"colis n'a pas pu être déposé"`, `"reprogrammer la livraison"` to `urgency.parcel` | `packages/detect/src/regions/fr.ts` | FR | Low — specific multi-word French phrases named by the Ministère de l'Intérieur as the recurring fraud opener; no legitimate courier uses this exact self-introduction | MEDIUM |
| German parcel-redelivery smishing opener | Add `"paket konnte nicht zugestellt werden"`, `"paket nicht zustellbar"` to `urgency.parcel` | `packages/detect/src/regions/de.ts` | DE | Low — specific German phrasing from Verbraucherzentrale Hamburg's own alert; genuine German carriers don't phrase delivery failure this way in an unsolicited text | MEDIUM |

Acceptance criteria (exact signal, target score and verdict; measured
before-state in parentheses — all measured directly against the functions
named):

- AU: "I just invested in CFD Reserve AI, it promises guaranteed returns,
  you should join too" fires the named-fraudulent-platform signal
  (flat +50 where it scores at full weight) in all three real entry points
  that read `fakeInvestmentPlatforms`, raising every one from `safe`:
  `checkSms` `safe 12` → `likely_scam 62`; `checkCustom` `safe 8` →
  `likely_scam 58` (identical to the existing `"yepbit"` entry's measured
  effect on the same sentence shape); `checkEmail` `safe 8` →
  `suspicious 43` — lower because `checkEmail` applies its existing
  channel-wide 0.7 discount to a merged SMS sub-result (50 × 0.7 = 35),
  which is already true of every other `fakeInvestmentPlatforms` entry and
  not something this proposal changes.
- SG: with `"dbs"` added to `brandMentions.word` (not `substring`) and
  `"shopee"` to `substring`, `checkSms("DBS: Your account has been
  suspended due to unusual activity. Call 1800-111-1111 to verify.")`
  settles the existing deferred brand-mention row (+20) against the
  urgency hit already present → raises `suspicious 30` to `likely_scam 50`
  (exact: 30 + 20). A brand name with no other signal in the message
  (e.g. a bare "Shopee: your parcel is held…" text) stays at `unknown 0`
  — `brandMentions` corroborates, it does not score alone. FP check,
  measured: `checkSms("Your database management system needs an update.
  Call 6555-0000.")` stays at `unknown 0` — the `word`-list placement
  means "dbs" does not fire inside "database".
- FR: `checkSms("Bonjour, c'est le livreur, votre colis n'a pas pu être
  déposé. Merci de reprogrammer la livraison.")` → `suspicious 30` (three
  phrase hits × 10 each, under the 35 per-message cap), up from `unknown 0`.
- DE: the proposal adds two phrases (`"paket konnte nicht zugestellt
  werden"`, `"paket nicht zustellbar"`), but only the first matches the
  test message `checkSms("Ihr Paket konnte nicht zugestellt werden. Bitte
  bestätigen Sie die Zustellung hier: http://paket-service.top/x")` —
  the second phrase does not appear in it. That one phrase hit → +10,
  measured at `suspicious 35` before applying the pack change and
  `likely_scam 45` after (the existing link/TLD signal's `suspicious 35`
  plus the one phrase hit). On text alone with no
  link, the same single phrase raises `unknown 0` to `unknown 10` — below
  the `suspicious` floor (20) on one hit; this proposal's measurable
  benefit is in combination with the link signal a real lure carries, not
  the bare opener alone. A message matching both phrases would score
  higher still (two hits, +20 on the per-hit weight) — arithmetic, not a
  separately measured case; see the Methodology note.

## Pack-interface notes

- **No hostname-level counterpart to `fakeInvestmentPlatforms`.** That list is
  matched against message *text* (`containsLoose` on the platform's name).
  ASIC's Yepbit enforcement this week named four specific lookalike domains
  (`yepbit6.com`, `ybtaa.com`, `yepbit.xyz`, `yepbit.net`) with no platform
  name in the hostname pattern that would help a bare link ("check this out:
  https://ybtaa.com") land anywhere but on generic TLD/link scoring. `types.ts`
  has no per-pack "known scam domain" list distinct from `typosquatBrands`
  (which is for impersonating a *real* brand's name in a hostname, not for a
  fraud operation's own domains). Whether that gap is worth a new field, or is
  better served by a shared URLhaus-style blocklist feed, is a product
  question for a human — not resolved here.
- No other proposal this cycle needs a field `types.ts` doesn't already have.

## Region demand signal

Not measured this cycle.

## Region coverage

| Region | Depth | Notes |
|---|---|---|
| AU | deep | 3 items below (AU-1, AU-2, AU-W1): 1 new proposal (AU-1), 1 evidence-only with no actionable field (AU-2), 1 withdrawn on correction (AU-W1, already shipped before this sweep ran — see the Correction under "Step 1 — live orientation") |
| GB | deep | 1 cluster checked ("spray and pay"), fully already covered; the novel part (SMS-blaster delivery mechanism) has no text signature to add |
| US | deep | Checked; nothing beyond what's already shipped |
| NZ | deep | Quiet — no new consumer-scam item in NCSC NZ's public alert feed this cycle, ANZ note too general to action |
| IE | deep | Quiet; IE-D8 still outstanding, sixth cycle |
| CA | light | Quiet; Interac/CRA already covered, French-language gap carried unchanged |
| SG, FR, DE | light | 1 new proposal each (rotation subset this cycle) |
| ID, KR | light | Reviewed; both already covered or carried for native-language review, no new proposal |
| AE, BR, ES, IN, IT, JP, KE, MX, NG, NL, PH, PL, SE, TH, VN, ZA | skipped | Not in this cycle's rotation |

## Lower-priority / watchlist items

- **IE D8 — Fixed Charge Notice exact SMS wording.** Still outstanding;
  sixth cycle running, unfiled.
- **CA French-language keyword gap.** Structural, carried unchanged — fifth
  cycle; needs native-French review, not a weekly word addition.
- **AU — "ghost store" AI fake online retailers.** Carried from 2026-11-15;
  still no safe keyword-level rule identified — needs a product decision.
- **AU — ASIC's four Yepbit lookalike domains.** See Pack-interface notes;
  not actionable without a hostname-list field or a shared blocklist feed.
- **The 18 minimal regions not targeted by a new proposal this cycle
  (including KR and ID, both of which got a light check — see the
  "New/evolved threats this week, by region" section above).**
  Recommend KR and ID specifically get a native-language-source pass
  before the next rotation touches them again, as recommended since
  2026-11-15/12-06.
- **GB/network-layer "SMS blaster" evasion.** Genuinely new mechanism, no
  text-content signature — same conclusion as the 2026-12-06 roadmap's
  sender-ID/thread-injection item; flagged for a human in case it ever becomes
  relevant to a different part of the product.
- **Quishing evasion tricks (QR embedded in images/PDFs, AI-generated "photo
  of your parcel" attachments reported in French smishing this cycle).**
  Still architecturally out of scope for a text/URL/phone analyzer that does
  not process images — same conclusion as 2026-12-06.

## Sources

- ASIC, Investor Alert List — "Impersonation of eToro AUS Capital Limited"
  entries. Regulator-quoted names: CFD Reserve AI (guardequity.ai,
  cfdreserve.net), Zeongrow, Arbinio, BTC +750 Dilc. Domains with no
  quoted name, read as a display name this cycle rather than separately
  confirmed by the source: neuroinvest.link, voltrexgroup.com,
  swisswealthpro.com, womaninfinances.com, enterprisoftwareplatform.com
  (not proposed — see AU-1):
  <https://moneysmart.gov.au/check-and-report-scams/investor-alert-list>,
  mirrored at IOSCO I-SCAN (<https://www.iosco.org/i-scan/>) and the Dutch
  AFM (<https://www.afm.nl/en/consumenten/waarschuwingen>).
- ASIC — Yepbit enforcement and named lookalike domains (8 Dec 2026),
  via FinanceMagnates coverage: <https://www.financemagnates.com/cryptocurrency/asic-says-yepbit-falsely-blamed-regulator-for-frozen-investor-funds/>.
- CommBank newsroom / AFP, "Commonwealth Bank and police warn as payment
  redirection scam reports nearly double" (3 Dec 2026):
  <https://www.commbank.com.au/articles/newsroom/2026/12/scams-AFP-scamwatch.html>.
- ATO scam alerts page (cryptocurrency compliance scam, updated 10 Nov 2026):
  <https://www.ato.gov.au/online-services/identity-security-and-scams/scam-alerts>.
- myID, "How to verify or report a scam" (transition-phishing guidance):
  <https://www.myid.gov.au/security-and-privacy/how-to-verify-or-report-a-scam>.
- ACCC/NASC, "Keep this festive season stress free with scam safety checks"
  (scambling fusion cell to 9 Dec 2026): <https://www.accc.gov.au/media-release/keep-this-festive-season-stress-free-with-scam-safety-checks>.
- GB News / Thinkmoney, "spray and pay" Christmas parcel-delivery smishing
  and SMS-blaster mechanism: <https://www.gbnews.com/money/fraud-warning-festive-criminals-phone>;
  <https://thinkmoney.co.uk/blog/how-to-spot-spray-and-pray-delivery-scams-this-christmas>.
- City of London Police / UK Finance, SMS-blaster prosecutions:
  <https://www.reportfraud.police.uk/news/man-jailed-for-role-in-sms-blaster-fraud-operation-following-city-of-london-police-investigation/>.
- FBI / U.S. Postal Inspection Service regional holiday-scam warning
  (early Dec 2026), via ABC11: <https://abc11.com/post/holiday-shopping-scams-how-spot-fake-package-delivery-texts/20128720/>.
- ANZ New Zealand, "December 2026 text message and email phishing scams":
  <https://www.anz.co.nz/banking-with-anz/banking-safely/recognise-scams-fraud/latest-scams/december-2026-text-message-and-email-phishing-scams/>.
- NCSC New Zealand, public alerts feed (checked directly, 17 Dec 2026):
  <https://www.ncsc.govt.nz/alerts>.
- An Garda Síochána / FraudSMART, student and investment-fraud warnings
  (25 Aug 2026; May 2026): <https://www.garda.ie/en/about-us/our-departments/office-of-corporate-communications/press-releases/2026/august/25-08-2026-an-garda-siochana-issues-student-fraud-warning-ahead-of-cao-offers-25th-august-2026.html>;
  <https://bpfi.ie/surge-ai-generated-adverts-promoting-bogus-investment-schemes-fraudsmart/>.
- Canadian Anti-Fraud Centre, fraud-trends and recovery-fraud guidance:
  <https://antifraudcentre-centreantifraude.ca/features-vedette/2026/08/fraud-trends-tendances-matiere-fraude-eng.htm>.
- Singapore Police Force, advisories on iMessage courier/DBS/Shopee
  impersonation (14 Nov 2026, 2 Sep 2026, 20 Aug 2026, 15 Jul 2026):
  <https://www.police.gov.sg/media-hub/news/2026/11/20261114_police_advisory_on_phishing_scams_via_apple_imessage>;
  <https://www.police.gov.sg/media-hub/news/2026/09/20260902_police_advisory_on_phishing_scams_impersonating_dbs_and_shopee_via_imessage>;
  <https://www.police.gov.sg/Media-Hub/News/2026/08/20260820_police_advisory_on_exploitation_of_apple_imessage_by_scammers>;
  <https://www.police.gov.sg/Media-Hub/News/2026/07/20260715_police_advisory_on_phishing_scams_impersonating_courier_companies>.
- Ministère de l'Intérieur (France) / cybermalveillance.gouv.fr / Ministère
  de l'Économie fiche (14 Sep 2026), French parcel-smishing opener and
  AI-generated parcel-photo variant: coverage via Clubic
  (<https://www.clubic.com/actualite-588127-bonjour-c-est-le-livreur-le-ministere-de-l-interieur-alerte-sur-cette-increvable-arnaque-au-colis-encore-de-retour.html>)
  and Futura-Sciences (<https://www.futura-sciences.com/tech/actualites/cybersecurite-arnaques-faux-colis-vos-vieux-reflexes-ne-suffisent-plus-132990/>).
- Verbraucherzentrale Hamburg, "Paketdienst-SMS: Vorsicht Abzocke":
  <https://www.vzhh.de/themen/telefon-internet/phishing-mails-spam/smishing-achtung-gefaehrliche-paket-sms-koennen-teuer-werden>;
  Notebookcheck, "Delivery scams and fake stores: How to check a parcel"
  (2 Dec 2026), on the same seasonal wave:
  <https://www.notebookcheck.net/Delivery-scams-and-fake-stores-How-to-check-a-parcel.1462242.0.html>.
- OJK Satgas PASTI, Semester II 2026 high-level meeting and Jan–Nov 2026
  totals (17 Dec 2026): <https://ojk.go.id/id/berita-dan-kegiatan/info-terkini/Pages/Satgas-Pasti-Perkuat-Pencegahan-dan-Percepat-Penanganan-Aktivitas-Keuangan-Ilegal-Serta-Penipuan-Digital.aspx>.
- Korea FSC, Lunar New Year "10 Commandments" voice-phishing advisory
  (10 Feb 2026): <https://www.fsc.go.kr/no010101/86250>.
- Guardio research on ClickFix "CAPTCHAgeddon" — originally published
  August 2025, not a December 2026 finding (correction noted above):
  <https://cybersecuritynews.com/captchageddon-new-clickfix-attack/>.
- Okta Threat Intelligence, Tycoon 2FA post-takedown infrastructure churn:
  <https://www.okta.com/en-au/blog/threat-intelligence/tycoon_2fa_phishing_actors_scatter/>.
- Microsoft (via QR-phishing vendor roundups), March 2026 quishing volume
  figures — secondary citation, not independently verified against a
  Microsoft primary source this cycle.

## Issues opened

Checked for duplicates first — no existing open issue matched the ASIC/CFD
Reserve/DBS/Shopee/livreur/Paket terms. One prior *closed* issue,
**#566**, turned out — on correction — to be the exact ask this
roadmap originally tried to re-file as new (see the Correction under
"Step 1 — live orientation").

One issue was filed for the sole HIGH-priority proposal that survived
correction:

| Proposal | Issue |
|---|---|
| AU-1 — ASIC eToro-impersonation AI-trading platform ring | [#591](https://github.com/alekslinde/veriguard/issues/591) |

A second issue (#592, for the now-withdrawn invoice/payroll BEC item) was
filed, found to duplicate the already-shipped #566, and closed with an
explanation on the same day.

The three MEDIUM-priority proposals (SG, FR, DE) are not filed as issues
this cycle, per the HIGH-only filing convention — they remain in the
proposals table above for a future cycle or direct implementation to pick up.

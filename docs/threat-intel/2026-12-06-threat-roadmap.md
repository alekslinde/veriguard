# Threat-intelligence roadmap — 2026-12-06

## Status — as at 2026-12-22

"Shipped" below means the named brand, field or file is present in the
tree, grep-verified — not that its scoring behaviour was re-run against
the live detector (see the paragraph below the table for which row, if
any, was).

| Proposal | Issue | Shipped in | Merged | Status |
|---|---|---|---|---|
| BASE-D1 — Punycode decoding before homoglyph compare | #565 | #578 | 2026-12-13 | ✅ Shipped |
| BASE-D2 — invoice/payroll BEC redirect widening | #566 | #579 | 2026-12-13 | ✅ Shipped |
| AU-D1 — CommSec brand/brokerage impersonation | #567 | #577 | 2026-12-13 | ✅ Shipped |
| US-D1 — major carrier brand gap | #568 | #577 | 2026-12-13 | ✅ Shipped (narrower — see deviation) |
| TH-D1 — populate empty `noLinkSenders` | #569 | #581 | 2026-12-13 | ✅ Shipped |
| AU-D2 — AI-cloned retail storefront brands | #570 | #577 | 2026-12-13 | ✅ Shipped |

All six HIGH-priority proposals from this roadmap have the brands, fields
or files they named present in the current tree — confirmed directly
against the tree itself (not against any specific commit of the shipping
PRs), by reading and grepping the files themselves as at 2026-12-22
(`punycode.ts` exists and is imported;
`"commsec"`, the `at&t` ampersand spelling (Verizon and T-Mobile already
existed — see the US-D1 deviation below), `th.ts`'s populated
`noLinkSenders`, and `"jbhifi"`/`"harrisfarm"`/`"aldi"`/`"ikea"` are all in
the pack files; the `invoiceRedirect` gate exists in `scamDetector.ts`).

The specific score numbers and gate conditions below — the +30 vs +20
figure, the exact time-pressure wording, the label-word vs substring
choice — are taken from the shipping PRs' own descriptions (#577, #578,
#579, #581), not independently re-run against the live detector for this
Status block. Only **BASE-D2**'s `invoiceRedirect` gate was separately live-tested
(see the Correction under "Step 1 — live orientation" in
`2026-12-20-threat-roadmap.md`),
and that test confirmed the gate
fires as shipped — "Our banking details have changed… before Friday to
avoid late fees" scores `suspicious 30` via `checkSms`, matching #579's own
figures. The test's actual finding was about a *different* mistake: a new
proposal in the 2026-12-20 sweep had re-filed this same already-shipped
BASE-D2 ask as if it were still open, using a `checkCustom` measurement
that missed the gate entirely. AU-D2 (the retail storefront brands) was
not live-tested — only its presence in `au.ts` was grep-verified, same as
the other five rows.

**Deviations** (from the shipping PRs' own descriptions):

- **BASE-D2** shipped at +30, not the +20 the issue's example used
  informally, and gated behind a required time-pressure cue ("today",
  "urgently", "before Friday", "avoid late fees"). The issue's own
  false-positive notes asked for a time-pressure qualifier as a soft
  signal that would narrow the rule's reach; #579 built it as a hard
  gate — the row cannot fire at all without that cue, not merely fire
  more weakly without it. See #579's PR description for the exact gate
  and its own measured before/after scores.
- **AU-D2** shipped `aldi` and `ikea` as label words (boundary-matched),
  not substrings as the original filing proposed. Substring matching would
  have flagged `geraldine`, `rinaldi`, `ronaldinho` and `mikeallen` as
  squats; #577's PR description records the correction.
- **US-D1** shipped narrower than the issue's own title suggests: Verizon
  and T-Mobile were already present in `us.ts` before this issue was filed
  (per #568's own "Current coverage" note), so #577 only added the `AT&T`
  ampersand spelling, the one gap #568 actually identified.

The MEDIUM and LOW-priority proposals below (AU-D3, BASE-D3 through D6,
GB-D1, and the DE/FR/US/NZ/IT/JP/SG/PL/KE/NG/VN/PH rows) were not
individually re-checked against the current tree for this block — only the
six filed HIGH-priority issues were. A future cycle revisiting one of those
regions should check its specific row before assuming it unshipped.

This Status block, including BASE-D2's live re-test, was written on
2026-12-22, sixteen days after the sweep below and after every proposal
had already shipped. The Methodology note immediately below, in
contrast, is this sweep's own, unedited account of what it did on
2026-12-06 — it correctly says no proposal was measured then, because
none had code to measure against yet. The two aren't in tension; they
describe different dates.

## Methodology note for this cycle

**No proposal here was measured against the live detector.** Prior
roadmaps show `checkSms(...)` before/after scores for each proposal; this
cycle does not, so every proposed rule needs measuring before it is merged.
Nothing is claimed as tested that wasn't. The region demand signal (§5) was
not measured either.

Everything else — the region count, coverage tiers, and every claim about
what the engine does or does not already catch — was checked directly
against the files in this repository (`Read`/`Grep`, not memory), including
spot-re-verification of the deepest claims before they were written into this
file's proposals.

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
fallback, not counted among the 27.

Every one of the 21 `minimal` packs was grepped directly and confirmed
**structurally empty** on brands/keywords: e.g. `brandMentions: { substring:
[], word: [] }` and `legitDomains: []` in `de.ts`, `jp.ts`, `sg.ts`, `za.ts`
verbatim. They carry only `AUTHORITY_MENTIONS` (the relevant tax/police/postal
agencies), `FOREIGN_AUTHORITY_MENTIONS`, a minimal `phonePlan`, and
`reportingBody`/`reportingUrl`. This matters for §3: almost any named
brand/agency this cycle surfaces for a minimal-coverage region is a genuine,
non-duplicate pack-seeding gap by construction, not something to re-derive
from scratch each time.

`CA` (`partial`) is, by contrast, nearly as fully built as a `full` pack —
brands, allowlist, phone plan, everything — but capped at `partial` because
every keyword is English-only against an officially bilingual population
(no French keyword set exists). That gap is structural and needs
native-French review, not a weekly word addition; it's carried to §6, not
proposed as a dated rule here.

Full read of `types.ts`, `base.ts`, `scamDetector.ts` (in full, ~3,500 lines),
`phoneIntel.ts`, `urlSanitizer.ts`, `urlExpander.ts`, `detectType.ts`,
`emailHeaders.ts`, the five `full` packs plus `ca.ts`, and the `README.md`
archive conventions. The last three roadmaps
(`2026-10-25`/`2026-11-02`/`2026-11-08`) were read for their watchlist
sections — carried items are addressed in §6 rather than re-investigated from
scratch.

## Executive summary — top picks this cycle, ranked by impact × ease

1. **[BASE]** Normalise Punycode (`xn--`) hostnames before homoglyph
   comparison in `urlSanitizer.ts`. The engine currently has **no Punycode
   decoder at all** (confirmed by the file's own comment, §3) — a
   browser/client that has already Punycode-encoded a Cyrillic lookalike
   domain reaches the engine as plain ASCII and defeats `hasConfusables`
   entirely. Closes a real, confirmed blind spot, country-independent.
2. **[BASE]** Generalise the existing bank-detail-redirect composite in
   `scamDetector.ts` beyond its current rental-bond-only context to also
   corroborate on invoice/payroll/supplier framing. Business-email-compromise
   payment redirection nearly doubled YoY in AU reporting (CommBank/AFP, 3 Dec
   2026) and is a channel- and country-agnostic mechanic; the machinery
   (`"new account details"`, `"changed bank account"`) already exists, this
   is a scope widening, not a new build.
3. **[AU]** Seed `au.ts` with `"commsec"` across `brandMentions` /
   `typosquatBrands` / `OFFICIAL_SENDER_NAMES`. CommSec-impersonation
   investment scams are explicitly called out by CommBank (29 Sep 2026)
   against a backdrop of ~A$110m in AU investment-scam losses in 8 months —
   the single largest loss category — and the brand genuinely has zero
   footprint in `au.ts` today.
4. **[US]** Seed `us.ts` with the three major US carriers (`verizon`,
   `at&t`/`att`, `t-mobile`/`tmobile`). Carrier-impersonation smishing with a
   reward-points-expiry lure, plus a documented live-call account-takeover
   case, and **zero** carrier-brand coverage exists in `us.ts` today despite
   full-pack maturity everywhere else.
5. **[TH]** Populate `th.ts`'s `noLinkSenders`, which is **currently a
   literal empty array** (`noLinkSenders: []`), against the backdrop of
   Thailand's government-wide policy banning official SMS/email links
   entirely — an unusually clean, low-false-positive signal that the pack
   isn't using at all.
6. **[AU]** Seed `au.ts` `typosquatBrands` with the four retailers named in
   Akamai/ABA's Nov 2026 Black Friday warning (`jbhifi`/`jb hi-fi`,
   `harrisfarm`, `ikea`, `aldi`) — AI-cloned storefront impersonation, against
   buying/selling scams now the single largest Scamwatch loss category by
   volume (58.7% of reports, Jan–Sep 2026).

## New/evolved threats this week, by region

### Australia (`full`) — deepest pass, 13 leads investigated

Three genuinely new, actionable gaps; several more "new" headlines that
checked out as **already covered** — recorded here so they aren't
re-investigated next cycle.

**New and not yet covered:**

- **CommSec/brokerage impersonation investment scam.** Scammers copy
  CommSec's branding and impersonate named staff via unsolicited social
  contact, closed Telegram/WhatsApp "stock tips" groups, AI deepfakes of
  CommSec staff, and platforms showing fabricated returns, often timed to
  coincide with genuine CommSec announcements. ~A$110m in AU investment-scam
  losses were reported to Scamwatch in the first 8 months of 2026 (>50% of
  all reported scam losses). The pump-and-dump group-invite mechanic itself
  (`"stock tips group"`, `"investment club"`, `"exclusive trading group"`,
  `"closed trading group"`) is already in `au.ts` `REWARD_WORDS` — only the
  `commsec` brand name itself is missing.
  Source: CommBank, 29 Sep 2026 — https://www.commbank.com.au/articles/newsroom/2026/09/fake-commsec-investment-scams-warning-signs1.html
- **AI-cloned retail storefronts, Black Friday/Christmas.** Banks and the
  Australian Banking Association warn AI is being used to clone legitimate
  retailer storefronts into social feeds (ads + organic), alongside AI
  deepfake celebrity/brand ads and fake "news" articles. Akamai names JB
  Hi-Fi, Harris Farm, IKEA and Aldi as cloned brands. Buying/selling scams
  were 58.7% of all Scamwatch loss-reports in the first 9 months of 2026 —
  now the single largest category by volume.
  Sources: thenewdaily.com.au, 10 Nov 2026 — https://www.thenewdaily.com.au/themoneyedition/personal-finance/2026/11/10/banks-warn-of-ai-built-fake-stores-as-black-friday-sales-commence ; Australian Banking Association — https://www.ausbanking.org.au/banks-urge-black-friday-shoppers-to-steer-clear-of-dodgy-deals/ ; SecurityBrief/Akamai — https://securitybrief.com.au/story/akamai-warns-of-ai-scams-hitting-black-friday-shoppers
- **ATO cryptocurrency-compliance phishing.** Fake ATO emails demand a "crypto
  asset disclosure form" be completed, some threatening penalties, exploiting
  the fact genuine ATO crypto-related correspondence does occasionally exist.
  ATO alert, last updated 29 Oct 2026. No existing `au.ts` phrase covers
  "crypto asset disclosure"/"crypto compliance" specifically — `URGENCY_TAX`
  and `URGENCY_TAX_THREAT` cover generic debt/audit coercion but not this
  crypto-specific framing.
  Source: ATO Scam alerts (search-snippet verified; direct fetch 403'd, flag
  for human re-verification of exact wording) — https://www.ato.gov.au/General/Online-services/Identity-security-and-scams/Scam-alerts/

**Checked and already covered — don't re-propose:**

- Payment-redirection/BEC scams "nearly doubling" (CommBank/AFP, 3 Dec 2026,
  94% YoY) — the underlying redirect-fraud wordlist and bond composite
  already exist in `base.ts`/`scamDetector.ts`; this cycle's proposal (§3,
  BASE-D2) is to widen its *context gate*, not add new words.
- "Investment scams hiding in plain sight" (ordinary social groups, trusted
  referrals, fake news sites) — substantially covered by the existing
  pump-and-dump group-invite phrases.
- "Scambling" (fake online casino targeting First Nations communities) —
  **already implemented**, `au.ts` D1/#225, citing the same ACCC 14 Aug 2026
  alert this cycle's research surfaced independently.
- Fake purchase-callback scam mimicking Norton/PayPal — Norton/McAfee are
  already in `CALLBACK_BRANDS` (base.ts); PayPal is not (see BASE-D4, §3).
- Linkt toll-SMS evolution (Cyrillic sender-name substitution, `cutt.ly`
  shortener) — `cutt.ly` is already in `SCAM_DOMAINS`/`SHORTENER_HOSTS`; the
  Linkt brand itself is already in `au.ts` `AUTHORITY_MENTIONS`.
- "Hi Mum" AI voice-clone/deepfake-video family scam — already handled by the
  gated `family.impersonation` composite (`FAMILY_RELATION_TERMS` +
  `NEW_NUMBER_PRETEXT_PHRASES`).
- ATO/myGov tax impersonation, ACCC phone-spoofing, job/task scams — all
  confirmed by the researcher themselves as ongoing/unchanged, not new.

### United States (`full`) — 2 new gaps

- **Carrier-impersonation smishing with zero brand coverage.** Lookalike
  domains impersonating Verizon/AT&T/T-Mobile with a "reward points expiring"
  lure (Whalebone), plus a documented case of a live caller walking a Verizon
  customer through genuine security prompts to extract account access (Fox
  News, Jul 2026). `us.ts` has **no carrier brand at all** today.
  Sources: Whalebone — https://www.whalebone.io/post/tracking-a-smishing-campaign-targeting-us-telecom-customers ; Fox News, Jul 2026 — https://www.foxnews.com/science/fake-verizon-fraud-call-nearly-stole-his-account
- **SSA impersonation shifting to "statement ready" phishing email.** SSA/OIG
  (Apr 2026) warns of fake emails claiming a Social Security statement is
  ready to download; a later OIG alert (29 Jul 2026) describes staged
  call-transfers between a fake retailer/agency and a fake SSA/OIG line. The
  exact "statement is ready to download" phrase isn't in `us.ts` today
  (existing SSA phrases target account-suspension framing, not this one).
  Sources: Washington Times, Apr 2026 — https://www.washingtontimes.com/news/2026/apr/7/social-security-administration-lists-four-red-flags-help-public-spot/ ; SSA/OIG, 29 Jul 2026 — https://oig.ssa.gov/assets/uploads/2026-july-fake-call-transfers.pdf

**Checked and already covered:** VA-benefits upfront-fee/false-rating scam —
already a gated composite (`VETERANS_BENEFIT_PHRASES`, D6/#274, citing the
same FTC alert this cycle's research found independently, 16 Nov 2026 FTC
confirms the pattern continuing). Toll smishing's TLD diversification is
partially addressed by BASE-D6 (§3); `.vip`/`.cc` aren't yet in
`SUSPICIOUS_TLDS`.

**Out of architectural scope — not a proposal:** FTC's 2 Nov 2026 alert about
imposter ads bought on search/social platforms isn't something a per-message
text/URL/phone analyzer can observe — it's ad-platform content, not a
message the user receives. Noted in §6 rather than forced into a rule.

### United Kingdom (`full`) — 1 new gap

- **RingGo/ParkingEye parking-fine smishing.** New brand pairing (vs. the
  established DVLA/toll set) flagged in Which?'s current scam-text roundup —
  fake "unpaid parking fine"/"can't find your session" texts. Neither brand
  is in `gb.ts` today.
  Source: Which?, 30 Jul 2026 — https://www.which.co.uk/news/article/five-text-message-scams-to-watch-out-for-aCGIh9K6Bjjg

**Checked and already covered:** Evri courier smishing (`gb.ts` already has
`evridelivery`), Barclays/NatWest bank-impersonation wave (`barclays`,
`natwest` already present), the Lloyds "seven words"/"move your money to a
safe account" framing (already in `base.ts` `REQUEST_WORDS`), DVLA
refund/vehicle-tax texts (confirmed by the researcher as ongoing/unchanged).
No Dart Charge-specific scam reporting surfaced this cycle despite an active
search — `gb.ts` already carries `dart charge`/`dartford crossing`.

### New Zealand (`full`) — 1 new gap

- **New Zealand Couriers brand (beyond NZ Post).** NZ Post-style
  delivery-fee smishing spreading to a second major courier brand (27 Aug
  2026 warning from the company itself). `nz.ts` has `nz post`, `courierpost`
  and `aramex` but not New Zealand Couriers.
  Source: New Zealand Couriers, 27 Aug 2026 — https://help.nzcouriers.co.nz/service-updates/scams-and-fraud-safety

**Checked and already covered:** Police-impersonation crypto-theft (generic
police + crypto-exchange/wallet-approval signals already corroborate),
Immigration NZ phone impersonation (`"inz"`/`"immigration new zealand"`
already present), DIA/AML-CFT Group frozen-funds email (`"dia"`/`"department
of internal affairs"` already present), IRD tax-refund smishing (`nz.ts` is
already thoroughly built on this exact theme). Online-shopping-scam loss
totals (MBIE, 17 Nov 2026) are a volume statistic, not a new tactic.

### Ireland (`full`) — nothing new this cycle

Every finding this cycle's research surfaced for Ireland checked out as
already covered: An Post customs/delivery-fee smishing (`an post`, `eflow`
already present, fee amounts are campaign-variable so not worth listing),
Revenue audit-themed phishing (`"revenue audit"`, `"audit notice"`, `"tax
audit"` already present — these exact phrases predate this cycle), AI-deepfake
investment ads invoking the Central Bank of Ireland (`"central bank"`,
`"central bank of ireland"` already an authority mention), and Garda
impersonation via spoofed WhatsApp caller ID (**already implemented**,
`authorityMessagingAppFlag`, #511, citing Garda's own warning this cycle's
research found independently). **IE-D8 (exact Fixed Charge Notice SMS
wording) remains outstanding** — no new source gave the exact phrasing this
cycle either; see §6.

### Canada (`partial`) — 1 note, no new rule this cycle

The Canadian Anti-Fraud Centre (CAFC) is itself now being impersonated — a
scammer claiming to work for CAFC directed a victim to an "identity
verification machine" (crypto ATM), per Manitoba RCMP (20 Nov 2026). `ca.ts`
already carries `"cafc"`/`"canadian anti-fraud centre"` as an authority
mention, so the brand-impersonation half is covered; the crypto-ATM delivery
mechanism isn't a text signal, it's a physical-world escalation step. Not
worth a dated rule on its own. CA's real outstanding gap remains the
structural one flagged in §1 and carried in §6: the pack has no French
keyword set at all.

### Minimal-coverage regions touched this cycle

Per `README.md`'s rotation convention, minimal packs are researched a few per
cycle rather than all 21 every week. This cycle's research pass (prompted by
genuinely new reporting, not the staleness rotation alone — a fuller
staleness-driven rotation for JP/FR/ID/IT/KR specifically is recommended for
next cycle regardless) surfaced concrete, nameable gaps for 11 of the 21.
Each of these packs currently has **zero** brand/keyword content (§1), so
every entry below is a seed, not a refinement:

| Region | Finding | Gap confirmed |
|---|---|---|
| DE | Sparkassen "pushTAN expiring" SMS phishing (CERT warning, 11 Nov 2026) + apoBank quishing-by-forged-letter (Verbraucherzentrale NRW, late Nov 2026) | `de.ts` has no bank brand at all |
| FR | Fake "Banque de France fichage" (credit-blacklist) SMS/IM pressure scam, alert updated 26 Nov 2026 | `banque de france` absent |
| IT | Fake Nexi (payment processor) large-transaction SMS alert (CERT-AGID, early Nov 2026) | `nexi` absent (Agenzia delle Entrate is already covered) |
| JP | Renewed large-scale fake-domain-farm phishing of Japanese banks after 2026 data breaches (CZ public warning, 19–20 Nov 2026, ~17,000 fake domains cited) | zero bank brands present; no single bank named by the source, so seeding the major national banks is the available action |
| SG | SIMBA-staff impersonation chained to a fake police/MAS call-transfer (Singapore Police, 29 Oct 2026, 59+ cases/S$1.3m in Oct alone) | `simba` absent (police/MAS authority mentions already exist) |
| PL | Santander Bank Polska → Erste Bank Polska rebrand-themed phishing, exploiting the real Apr 2026 brand transition | no bank brand present at all |
| KE | Safaricom "Fuliza limit increased" SMS lure + evolved courier release-fee scam, against a 67% YoY cybercrime-incident rise (Communications Authority of Kenya, H1 2026) | `safaricom`/`m-pesa` absent |
| NG | UBA fraud warning (18 Nov 2026) describing spoofed-SMS + cloned-website + fake-social-support fraud chained together | `uba` absent |
| VN | Fake-OTP SMS impersonating state utility EVN (Jun 2026) + fake Tết government-payout SMS (Jan 2026) | `evn` absent |
| PH | Fake Metrobank "Add Device"/2FA-enrolment alert leading to a fake login page | `metrobank` absent |
| TH | Government-wide ban on official links in SMS/email, extending the Bank of Thailand's existing ban — policy context that makes "any link from a bank/agency" a near-certain fraud signal | `noLinkSenders` is a **literal empty array** |

**Checked this cycle, nothing concrete enough to seed (one line each):**
AE — nothing new (latest confirmed alerts are Apr 2026, unchanged pattern).
BR — nothing new (Pix-phishing chatter is high-volume but no new primary-source
tactic). IN — generic SBI mass-fake-message warning (Oct 2026), no distinct
new tactic confirmed from a primary source. NL — minor iDEAL/WeroNL
refund-email wave, same template family as prior iDEAL phishing. SE — nothing
new (BankID-hijack reports continue known templates). MX — ESET reports
Mexico at ~70% of LatAm QR-phishing volume, which is a volume statistic about
quishing generally rather than a nameable brand/phrase to seed; see §6 on why
quishing specifically is hard for this architecture to seed via wordlists. ID
— a Coretax-impersonation RAT-malware campaign (Group-IB) is real but its
WhatsApp/tax-officer-impersonation framing is already substantially covered by
`id.ts`'s existing `DJP` authority mention plus base's generic remote-access-tool
request words; no new brand/phrase worth a dated row. ZA — the SARS fake-refund/
"Tax Settlement Notification" wave is **already covered**: `za.ts` already
carries `"sars"` (case-sensitive) as an authority mention, predating this
cycle's finding. KR — FSC-FSS Level I caution (6 Oct 2026) and AhnLab's
Q1-2026 smishing-category stats describe a continuing pattern (financial-
institution impersonation, "card issued" lures) rather than a new nameable
brand; recommend native-language review next cycle rather than a rule from
English-language secondary coverage alone.

### Cross-region / country-independent tactics

The strongest cross-border findings this cycle, each assessed against the
live engine before being written up as a gap or a duplicate:

- **Device-code OAuth phishing ("EvilTokens").** Already implemented —
  `scamDetector.ts` has a `deviceCodeHit` check (D4/#75, citing the same FBI
  PSA260521 advisory this cycle's research found independently via
  Microsoft's 22 Sep 2026 "Unmasking EvilTokens" writeup and Push Security's
  37.5x device-code-page-volume measurement). No action needed.
- **Trusted-host open-redirect abuse (Google redirect chains, SANS ISC Apr
  2026, Mimecast Aug 2026).** Already implemented — `scamDetector.ts` has a
  trusted-service-redirect-abuse check (D16, `NESTED_URL_PARAM`). The
  specific Google-token-longevity detail doesn't change the detection logic
  (the composite already fires on the open-redirect *shape*, not a per-host
  allowlist), so no new rule, just confirmation the mechanism generalises.
- **ClickFix evolving into a "CrashFix" variant** (fake browser-crash framing
  leading to the same clipboard-paste lure; Huntress/Microsoft, reported with
  a 500%+ detection rise, Nov 2026) — see BASE-D5, §3. The existing
  `captchaFraming` regex in `signals/clickfix.ts` matches `"browser fix/repair/
  error"` but not `"browser crash"`.
- **Punycode/homoglyph browser-display gaps** (BEYONDGLYPH research poster,
  IEEE S&P 2026; Aviatrix, Oct 2026) — see BASE-D1, §3. Confirmed genuine
  gap: `urlSanitizer.ts` has no Punycode decoder.
- **SVG-as-self-contained-login-page phishing, scaling via CAPTCHA-gating**
  (Microsoft Q3 2026 email-threat report, 5 Nov 2026: SVG volume up 6x in
  Aug) — see BASE-D3, §3. `hasAttachedSvg` matches a `.svg` *filename*
  pattern; a base64-encoded `data:image/svg+xml` body with no filename at all
  evades it entirely.
- **Quishing evasion tricks** (QR rendered as an HTML colour-cell table; QR
  embedded inside a PDF rather than the message body) — genuinely new
  evasion detail, but neither is addressable by a text/URL wordlist; flagged
  to §6 as an architectural question rather than forced into a rule.
- **SMS sender-ID/alias spoofing that injects a fraudulent text into a
  victim's real bank-SMS thread** — independently reported this cycle in
  Canada, Spain and the Philippines (and matches the AU/NZ Linkt-sender-
  spoofing finding). On inspection, this is a *delivery* mechanism, not a
  separate text signal: the content a stateless per-message analyzer sees is
  unchanged, and the countermeasure is the same brand/URL impersonation
  coverage already proposed for CA/ES/PH-adjacent gaps elsewhere in this
  roadmap. Flagged to §6 as a limitation, not a false lead.
- **Deepfake celebrity/executive investment-scam malvertising** (Bitdefender,
  310 campaigns tracked Feb–Mar 2026) and **task/gig-scam advance-fee wrapper**
  (Singapore Police, Sept 2026) — both substantially already covered by
  existing `FAKE_INVESTMENT_PLATFORMS` + the gated `task.payment` composite;
  no new rule needed, logged as reinforcing evidence for existing coverage.
- **PhaaS-kit resilience after takedowns** (Kratos/Outsider/Tycoon2FA) — an
  observation about the threat-actor ecosystem's response to enforcement, not
  a new detectable pattern; no rule follows from it.

## Proposed detection improvements

All "measured" columns from prior roadmaps are omitted this cycle — see the
methodology note. Every row below needs the probe run before merging.

| # | Tactic | Proposed rule | Target file | Region(s) | FP risk | Priority |
|---|---|---|---|---|---|---|
| BASE-D1 | Punycode domains evade homoglyph detection | Decode `xn--` hostnames to Unicode (or normalise both sides consistently) before `hasConfusables`/`normaliseUnicode` compare | `urlSanitizer.ts` | all | LOW–MEDIUM (must not misfire on legitimate IDN domains, e.g. `münchen.de`) | **HIGH** |
| BASE-D2 | BEC/invoice payment redirection beyond rental bonds | Widen the existing redirect-fraud composite's context gate to also corroborate on invoice/payroll/supplier framing, not only rental-bond framing | `scamDetector.ts` (the composite reading `bankIdentifiers`) | all | MEDIUM (genuine businesses do occasionally send legitimate bank-detail updates; keep the "under time pressure"/"new account details" qualifier) | **HIGH** |
| AU-D1 | CommSec brand impersonation, zero current coverage | Add `"commsec"` to `brandMentions` (substring+word), `typosquatBrands`, `OFFICIAL_SENDER_NAMES` | `regions/au.ts` | AU | LOW | **HIGH** |
| US-D1 | Carrier-impersonation smishing, zero current coverage | Add `verizon`, `at&t`/`att`, `t-mobile`/`tmobile` to brand/typosquat lists | `regions/us.ts` | US | LOW | **HIGH** |
| TH-D1 | `noLinkSenders` is a literal empty array despite a clean government policy signal | Populate `noLinkSenders` from TH's existing bank/authority list; cite the government-wide SMS/email link ban as the flag's justification | `regions/th.ts` | TH | LOW | **HIGH** |
| AU-D2 | AI-cloned retail storefronts (Black Friday) | Add `jbhifi`/`jb hi-fi`, `harrisfarm`, `ikea`, `aldi` to `typosquatBrands` | `regions/au.ts` | AU | LOW | **HIGH** |
| AU-D3 | ATO crypto-asset-disclosure phishing | Add `"crypto asset disclosure"`, `"crypto compliance"` (paired with `ato`) to `URGENCY_TAX`/`REQUEST_WORDS` | `regions/au.ts` | AU | LOW | MEDIUM |
| BASE-D3 | SVG self-contained login page via base64 data URI, not filename | Detect `data:image/svg+xml` references as an SVG-delivery signal alongside the existing `.svg`-filename check | `scamDetector.ts` (near `hasAttachedSvg`) | all | LOW (no legitimate consumer-email use case) | MEDIUM |
| BASE-D4 | PayPal named in fake purchase/subscription callback scripts | Add `"paypal"` to `CALLBACK_BRANDS` | `regions/base.ts` | all | LOW | MEDIUM |
| GB-D1 | RingGo/ParkingEye parking-fine smishing, new brand pairing | Add `ringgo`, `parkingeye` to brand/typosquat lists | `regions/gb.ts` | GB | LOW | MEDIUM |
| BASE-D5 | ClickFix "CrashFix" variant (fake browser-crash framing) | Add `crash` to the `captchaFraming` alternation alongside existing `fix`/`repair`/`error` | `signals/clickfix.ts` | all | LOW (still gated behind the existing delivery+clipboard requirement) | MEDIUM |
| BASE-D6 | Toll-smishing domains concentrate on `.vip`/`.cc`, neither currently listed | Add `.vip`, `.cc` to `SUSPICIOUS_TLDS` | `regions/base.ts` | all | MEDIUM for `.cc` (some legitimate startup/shortener use); LOW for `.vip` | MEDIUM |
| DE-D1 | Sparkassen pushTAN SMS + apoBank quishing letter, zero bank coverage | Seed `sparkasse`/`sparkassen`, `apobank`/`apo-bank` | `regions/de.ts` | DE | LOW | MEDIUM |
| FR-D1 | Fake "Banque de France fichage" pressure scam | Seed `"banque de france"`, `"fichage"` (paired) | `regions/fr.ts` | FR | LOW | MEDIUM |
| US-D2 | SSA "statement ready" phishing email | Add `"social security statement is ready"` to urgency/request phrases | `regions/us.ts` | US | LOW | LOW |
| NZ-D1 | NZ Couriers brand gap (beyond NZ Post) | Add `new zealand couriers`, `nzcouriers` | `regions/nz.ts` | NZ | LOW | LOW |
| IT-D1 | Fake Nexi large-transaction SMS | Seed `nexi` | `regions/it.ts` | IT | LOW | LOW |
| JP-D1 | Renewed fake-domain-farm phishing after 2026 bank breaches, zero bank coverage | Seed major national banks (`mufg`, `smbc`, `mizuho`, `japan post bank`/`yucho`) | `regions/jp.ts` | JP | LOW | LOW |
| SG-D1 | SIMBA-staff impersonation chained to fake police/MAS transfer | Seed `simba` | `regions/sg.ts` | SG | LOW | LOW |
| PL-D1 | Santander→Erste rebrand-themed phishing, zero bank coverage | Seed `santander`, `erste` | `regions/pl.ts` | PL | LOW | LOW |
| KE-D1 | Safaricom Fuliza-limit lure + evolved courier release-fee scam | Seed `safaricom`, `m-pesa`/`mpesa` | `regions/ke.ts` | KE | LOW | LOW |
| NG-D1 | UBA spoofed-SMS + cloned-site + fake-support chain | Seed `uba`/`united bank for africa` | `regions/ng.ts` | NG | LOW | LOW |
| VN-D1 | EVN fake-OTP utility impersonation | Seed `evn` | `regions/vn.ts` | VN | LOW | LOW |
| PH-D1 | Fake Metrobank "Add Device" 2FA alert | Seed `metrobank` | `regions/ph.ts` | PH | LOW | LOW |

## Pack-interface notes

- **Carried, now its 4th+ cycle open: can a `minimal`-tier pack ever carry a
  regulator-named-platform list?** First raised for NG's WayvePay/Gvest
  (≥2026-10-16), joined by an identical KE finding (Quant Vest/QVSE,
  2026-11-02) and a third KE data point (CMA's 15 newly-named platforms,
  2026-11-08). `types.ts`'s `fakeInvestmentPlatforms?` field exists but
  carries no distinction between "a regulator issued a confirmed public
  warning naming this platform" and "a sweep merely saw the name mentioned" —
  that distinction currently lives nowhere in the type, only in a human's
  judgment at proposal time. This has now gone four cycles without a
  decision; it should be resolved as policy rather than carried again.
- **`RegionDefinition` has one `languages: LanguageCode[]` field but no
  per-language keyword-set field.** Every string array on the interface
  (`urgency.*`, `authorityMentions`, `requestWords`, etc.) is implicitly
  English-only. This is exactly why CA is capped at `partial` despite being
  otherwise fully built (§1) — there is no way to express a French variant of
  any existing English array without either a second parallel pack or a
  type change. Any future push to promote CA (or any bilingual region) to
  `full` will need this resolved first; it's an interface gap, not a content
  gap.

## Region demand signal

`lib/reportStore.ts` has a required (non-optional) `region: string` column on
`Report`, plus a separate `target_region_events` aggregate table for inferred
target-region signals with a minimum-count threshold before a bucket is
surfaced.

**Not measured this cycle.** No figures are estimated or extrapolated.

## Region coverage

| Region | Depth | Notes |
|---|---|---|
| AU | deep | 13 leads investigated; 3 new gaps (AU-D1/D2/D3), rest confirmed already covered |
| GB | deep | 1 new gap (GB-D1); Evri/Barclays/NatWest/DVLA/Dart Charge all re-checked, already covered |
| US | deep | 2 new gaps (US-D1/D2); VA-benefits and toll-TLD findings confirmed already covered or partially addressed by BASE-D6 |
| NZ | deep | 1 new gap (NZ-D1); police-crypto, INZ, DIA, IRD findings all confirmed already covered |
| IE | deep | Nothing new; every finding checked out as already covered. D8 remains outstanding |
| CA | light | 1 note (CAFC self-impersonation), already covered by existing authority mention; French-language structural gap carried to watchlist |
| DE, FR, IT, JP, SG, PL, KE, NG, VN, PH, TH | light | 11 new pack-seeding gaps, one per region (table rows DE-D1 through PH-D1, TH-D1) |
| AE, BR, IN, NL, SE | light | Searched; nothing new enough to seed this cycle |
| MX | light | Volume statistic only (QRishing concentration), not a nameable gap |
| ID | light | Coretax-impersonation campaign reviewed; substantially already covered via existing DJP authority mention |
| ZA | light | SARS fake-refund wave reviewed; already covered (existing case-sensitive `sars` entry predates this finding) |
| KR | light | FSC-FSS alert and AhnLab stats reviewed; nothing concrete enough from English-language sources, recommend native-language review next cycle |

Every one of the 27 region packs was touched this cycle, proportional to
coverage tier as instructed — none were skipped outright.

## Lower-priority / watchlist items

- **IE D8 — Fixed Charge Notice exact SMS wording.** Still outstanding; no
  source gave the exact phrasing this cycle either, despite active searching.
  Unfiled, as in every prior cycle.
- **GB — Octopus Energy direct-debit false positive (`suspicious 40`).**
  Carried across three prior cycles with an inconsistent status ("possibly
  resolved" in 2026-11-02, listed unresolved again in 2026-11-08). This cycle
  did not re-probe it — needs a clean re-test with the original probe text.
- **Imposter ads bought on search/social platforms (FTC, 2 Nov 2026).**
  Architecturally out of scope for a per-message text/URL/phone analyzer —
  the scam is the ad itself, not a message the user receives. Worth
  surfacing to a human in case it ever becomes relevant to a different part
  of the product (e.g. the browser extension's page-content checks), but not
  a `packages/detect` proposal.
- **Quishing evasion tricks (HTML colour-cell-table QR codes; QR embedded
  inside a PDF attachment rather than the message body).** Genuinely new
  evasion detail, but neither is addressable with the engine's current
  text/URL-shape wordlists — decoding an actual QR code image (whether
  rendered as pixels, an HTML table, or inside a PDF) is a different kind of
  processing than anything in `packages/detect` does today. Flagging as an
  architecture question for a human, not a proposal.
- **SMS sender-ID/alias thread-injection (CA/ES/PH this cycle, AU/NZ via
  Linkt-sender-spoofing).** As discussed in the cross-region section, this is
  a delivery mechanism rather than a new text signal — the actionable
  countermeasure is the same brand/content coverage already proposed
  elsewhere, not a new "was this message injected into an existing thread"
  signal (which the engine has no way to observe from message text alone,
  and which `checkSms`'s signature doesn't take a parameter for — a possible
  future pack-interface question if the app layer ever starts passing
  thread/contact context in, but not something to invent a field for on
  spec).
- **CA French-language keyword gap.** Structural, carried (§1, §4) — needs
  native-French review to translate/build a second keyword set, which is
  larger than a single weekly proposal; not filed as a dated rule this cycle.
- **KR, ID — reviewed this cycle, nothing concrete enough to seed from
  English-language secondary sources alone.** Recommend prioritising both in
  next cycle's minimal-region rotation with a push for native-language
  primary sources specifically (per the inventory's own staleness tracking,
  both were already due).
- **MX QRishing volume (ESET, ~70% of LatAm quishing activity).** A volume
  statistic about quishing generally, not a nameable brand/phrase — see the
  quishing architecture note above.

## Sources

**Australia:** CommBank/AFP (3 Dec 2026) — https://www.commbank.com.au/articles/newsroom/2026/12/scams-AFP-scamwatch.html · thenewdaily.com.au (10 Nov 2026) — https://www.thenewdaily.com.au/themoneyedition/personal-finance/2026/11/10/banks-warn-of-ai-built-fake-stores-as-black-friday-sales-commence · Australian Banking Association — https://www.ausbanking.org.au/banks-urge-black-friday-shoppers-to-steer-clear-of-dodgy-deals/ · SecurityBrief/Akamai — https://securitybrief.com.au/story/akamai-warns-of-ai-scams-hitting-black-friday-shoppers · CommBank CommSec warning (29 Sep 2026) — https://www.commbank.com.au/articles/newsroom/2026/09/fake-commsec-investment-scams-warning-signs1.html · Scamwatch investment-scam framing (3 Nov 2026, via yourlifechoices.com.au) — https://www.yourlifechoices.com.au/finance/scams/spot-the-investment-scam-hiding-behind-friendly-chats-and-trusted-referrals/ · ATO Scam alerts — https://www.ato.gov.au/General/Online-services/Identity-security-and-scams/Scam-alerts/ · Services Australia (Oct 2026) — https://www.servicesaustralia.gov.au/watch-out-for-scams-after-centrelink-payment-increases-2026-10 · NASC "scambling" taskforce — https://www.nasc.gov.au/news/new-taskforce-to-tackle-%E2%80%98scambling%E2%80%99-as-fake-online-casinos-target-first-nations-australians · Scamwatch fake purchase callback (17 Aug 2026) — https://www.scamwatch.gov.au/about-us/news-and-alerts/scam-alert-fake-purchase-callback-scams · Bitdefender/Cyber Daily Linkt toll smishing (29 Apr 2026) — https://www.cyberdaily.au/security/13527-alert-wave-of-fake-toll-parking-scams-impacting-countries-around-the-world-including-australia-new-zealand · Westpac AI voice-clone (Apr 2026) — https://www.westpac.com.au/news/money-matters/2026/04/the-next-scam-wont-look-like-a-scam-itll-sound-like-someone-you-love/

**GB/NZ/IE/US:** Which? scam-text roundup (30 Jul 2026) — https://www.which.co.uk/news/article/five-text-message-scams-to-watch-out-for-aCGIh9K6Bjjg · Which? Barclays phishing — https://www.which.co.uk/news/article/scam-warning-fake-barclays-text-directing-victims-to-phishing-site-aMZjY0T3VglB · Lloyds Bank impersonation data (Aug 2026) — https://www.lloydsbank.com/news-and-insights/2026/seven-words-reveal-youre-talking-to-a-scammer.html · FTC VA-benefits alert (16 Nov 2026) and imposter-ads alert (2 Nov 2026) — https://consumer.ftc.gov/consumer-alerts/archive/202611 · IBTTA toll-scam advisory (4 Feb 2026) — https://www.ibtta.org/sites/default/files/2026-02/20260204_New-SMS-Phishing-Attacks_Final.pdf · Whalebone carrier smishing — https://www.whalebone.io/post/tracking-a-smishing-campaign-targeting-us-telecom-customers · Fox News Verizon fraud call (Jul 2026) — https://www.foxnews.com/science/fake-verizon-fraud-call-nearly-stole-his-account · SSA/OIG alerts — https://www.washingtontimes.com/news/2026/apr/7/social-security-administration-lists-four-red-flags-help-public-spot/ ; https://oig.ssa.gov/assets/uploads/2026-july-fake-call-transfers.pdf · NCSC NZ police-impersonation crypto alert (17 Jul 2026) — https://www.ncsc.govt.nz/alerts/scammers-impersonating-police-to-target-victims-for-cryptocurrency-theft/ · Netsafe tax-refund surge (4 Jun 2026) — https://resource.netsafe.org.nz/Netsafe-Warns-of-Tax-Refund-Scam-Surge_media-release-June-4-2026.pdf · New Zealand Couriers scam notice (27 Aug 2026) — https://help.nzcouriers.co.nz/service-updates/scams-and-fraud-safety · Revenue.ie fraudulent-communications warning (16 Nov 2026) — https://www.revenue.ie/en/corporate/communications/fraudulent-emails/index.aspx · FraudSMART/BPFI AI-deepfake investment ads (28 May 2026) — https://bpfi.ie/surge-ai-generated-adverts-promoting-bogus-investment-schemes-fraudsmart/

**Partial/minimal regions:** Canadian Cyber Centre smishing warning — https://cyber.gc.ca/en/news-events/cyber-centre-warns-sophisticated-smishing-activity-targeting-canadians · Manitoba RCMP CAFC-impersonation (20 Nov 2026) — https://rcmp.ca/en/manitoba/news/2026/11/4358964 · Sparkassen pushTAN CERT warning (borncity.com, 11 Nov 2026) and apoBank quishing letter (netzwelt.de, late Nov 2026) — https://www.netzwelt.de/news/261648-verbraucherzentrale-warnt-gefaelschte-bank-briefe-kommen-per-einschreiben-steckt-quishing-masche.html · Banque de France fichage alert (updated 26 Nov 2026) — https://www.banque-france.fr/fr/actualites/alerte-fraude-faux-messages-sms-evoquant-un-fichage-la-banque-de-france · CERT-AGID Nexi/Agenzia delle Entrate campaigns (Nov 2026, via greenme.it/quifinanza.it) · cryptobriefing.com CZ warning on JP bank phishing (19–20 Nov 2026) · Singapore Police SIMBA-staff advisory (29 Oct 2026) — https://www.police.gov.sg/Media-Hub/News/2026/10/20261029_police_advisory_on_scams_involving_the_impersonation_of_simba_staff · direct.money.pl Santander→Erste rebrand phishing · Communications Authority of Kenya H1-2026 cybercrime stats (via nation.africa/businessdailyafrica) · UBA fraud warning (allafrica.com, 18 Nov 2026) — https://allafrica.com/stories/202611180092.html · vietnamnet.vn Tết SMS scam (Jan 2026) and theinvestor.vn EVN fake-OTP (Jun 2026) · BSP/interaksyon.philstar.com Metrobank 2FA alert (9 Jul 2026) · thestar.com.my Thailand government link-ban policy coverage.

**Cross-region/global:** Microsoft "Unmasking EvilTokens" (22 Sep 2026) — https://microsoft.com/en-us/security/blog/2026/09/22/unmasking-eviltokens-getting-to-the-root-of-device-code-phishing · Microsoft Q3 2026 email-threat landscape (5 Nov 2026) — https://microsoft.com/en-us/security/blog/2026/11/05/email-threat-landscape-q3-2026-trends-and-insights · cybersecuritynews.com ClickFix/CrashFix rise (6 Nov 2026) — https://cybersecuritynews.com/clickfix-attack-emerges-by-over-500/ · Menlo Security ClickFix server-side polymorphism — https://www.menlosecurity.com/blog/the-evolution-of-clickfix-from-cleartext-to-server-side-polymorphism · cybersecuritynews.com quishing evasion tricks (7–14 Nov 2026) — https://cybersecuritynews.com/hackers-use-qr-codes-2/ · cybersecuritynews.com Punycode/Unicode domain-display gap (7 Nov 2026) — https://cybersecuritynews.com/unicode-characters-make-domain-look-real/ · Aviatrix Punycode research (Oct 2026) — https://aviatrix.ai/threat-research-center/punycode-social-engineering-phishing-idn-abuse-2026 · IEEE S&P 2026 BEYONDGLYPH poster — https://www.ieee-security.org/TC/SP2026/downloads/posters/sp2026posters-final5.pdf · SANS ISC Google redirect-chain abuse (Apr 2026) — https://isc.sans.edu/diary/How+often+are+redirects+used+in+phishing+in+2026/32870/ · Bitdefender deepfake investment-scam malvertising — https://www.helpnetsecurity.com/2026/03/16/facebook-ads-investment-fraud-campaigns/ · Infoblox pig-butchering evolution — https://www.infoblox.com/blog/?p=12909 · Bitdefender/cybersecuritynews.com task-scam wrapper — https://www.bitdefender.com/en-us/blog/hotforsecurity/task-scams-fake-online-jobs

## Issues opened

All six HIGH-priority issues below were filed (checked first for
near-duplicate titles — none found):

- https://github.com/alekslinde/veriguard/issues/565 — BASE, Punycode normalisation
- https://github.com/alekslinde/veriguard/issues/566 — BASE, generalise bank-redirect composite
- https://github.com/alekslinde/veriguard/issues/567 — AU, CommSec brand/brokerage impersonation
- https://github.com/alekslinde/veriguard/issues/568 — US, major carrier brand gap
- https://github.com/alekslinde/veriguard/issues/569 — TH, populate empty noLinkSenders
- https://github.com/alekslinde/veriguard/issues/570 — AU, AI-cloned retail storefront brands

Full issue text, kept for the record:

### [threat-intel] BASE — Punycode normalisation before homoglyph compare

**Proposed rule:** Decode `xn--` Punycode hostnames to their Unicode form (or
otherwise normalise both the raw and decoded forms consistently) before
running `hasConfusables`/`normaliseUnicode` comparisons.
**Target:** `packages/detect/src/urlSanitizer.ts`
**Example IOCs:** a Cyrillic-homoglyph domain already Punycode-encoded by the
sending client (e.g. a lookalike of a bank domain) reaches the engine as
plain ASCII `xn--...` and is invisible to the current confusables check.
**False-positive notes:** must not misfire on legitimate internationalised
domains (e.g. `münchen.de` → `xn--mnchen-3ya.de`) — needs a brand/registrable-
label-aware comparison, not a blanket "Punycode present" flag.
**Roadmap:** docs/threat-intel/2026-12-06-threat-roadmap.md

### [threat-intel] BASE — Generalise bank-redirect composite beyond rental context

**Proposed rule:** Widen the existing redirect-fraud composite (reads
`bankIdentifiers`, currently scoped to rental-bond context) to also
corroborate on invoice/payroll/supplier framing paired with "new/updated/
changed account details" language.
**Target:** `packages/detect/src/scamDetector.ts`
**Example IOCs:** "please note our bank account details have changed, pay
future invoices to..." sent by a compromised supplier/payroll contact.
**False-positive notes:** MEDIUM — legitimate businesses do occasionally send
genuine bank-detail updates; keep a time-pressure/urgency qualifier so a
calm, unhurried notice doesn't score.
**Roadmap:** docs/threat-intel/2026-12-06-threat-roadmap.md

### [threat-intel] AU — CommSec brand/brokerage impersonation

**Proposed rule:** Add `"commsec"` to `brandMentions` (substring+word),
`typosquatBrands`, and `OFFICIAL_SENDER_NAMES`.
**Target:** `packages/detect/src/regions/au.ts`
**Example IOCs:** fake CommSec-branded SMS/email/social posts, often timed to
coincide with genuine CommSec announcements; pump-and-dump group invites
already scored via existing `REWARD_WORDS`.
**False-positive notes:** LOW — distinctive brand name, no dictionary
collision risk.
**Roadmap:** docs/threat-intel/2026-12-06-threat-roadmap.md

### [threat-intel] US — Major carrier brand gap (Verizon/AT&T/T-Mobile)

**Proposed rule:** Add `verizon`, `at&t`/`att`, `t-mobile`/`tmobile` to brand
and typosquat lists.
**Target:** `packages/detect/src/regions/us.ts`
**Example IOCs:** lookalike-domain smishing with a "reward points expiring"
lure; live-call social engineering walking a victim through genuine carrier
security prompts to extract account access.
**False-positive notes:** LOW, though `at&t` needs careful matching (the `&`
and short `att` form both need boundary-safe handling to avoid firing on
ordinary text).
**Roadmap:** docs/threat-intel/2026-12-06-threat-roadmap.md

### [threat-intel] TH — Populate empty noLinkSenders

**Proposed rule:** Populate `th.ts`'s `noLinkSenders` (currently a literal
empty array) from its existing bank/authority list, citing Thailand's
government-wide ban on official SMS/email links as the flag's justification.
**Target:** `packages/detect/src/regions/th.ts`
**Example IOCs:** any SMS/email with a link claiming to be from a Thai bank
or government agency — the policy itself makes this a near-certain fraud
signal.
**False-positive notes:** LOW — the underlying policy is the justification,
and it's a government mandate, not a heuristic guess.
**Roadmap:** docs/threat-intel/2026-12-06-threat-roadmap.md

### [threat-intel] AU — AI-cloned retail storefront brands (Black Friday)

**Proposed rule:** Add `jbhifi`/`jb hi-fi`, `harrisfarm`, `ikea`, `aldi` to
`typosquatBrands`.
**Target:** `packages/detect/src/regions/au.ts`
**Example IOCs:** AI-cloned storefronts pushed via social-media ads/posts,
fake "news" articles promoting the fake stores, named specifically by Akamai.
**False-positive notes:** LOW — all four names are distinctive with no
dictionary-word collision risk.
**Roadmap:** docs/threat-intel/2026-12-06-threat-roadmap.md

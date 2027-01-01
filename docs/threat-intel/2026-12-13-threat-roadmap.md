# 2026-12-13 Threat Intelligence Roadmap

## Status — as at 2027-01-02

"Shipped" means the named brand, field or file is present in the tree; scoring was not re-run.

| Proposal | Issue | Shipped in | Merged | Status |
|---|---|---|---|---|
| AU-1 — Lorna Jane, NET-A-PORTER storefronts | #586 | #600 | 2026-12-22 | ✅ Shipped |
| AU-2 — Harvey Norman storefront | — | — | — | ⬜ Not shipped (AU pack) |
| US-1 — CISA impersonation | #587 | #600 | 2026-12-22 | ✅ Shipped |
| BASE-1 — safe-link wrapper redirects | — | #620 | 2026-12-23 | ✅ Shipped (different — see note) |
| BASE-2 — seasonal job-offer opener | — | #620 | 2026-12-23 | ✅ Shipped |

BASE-1 did not score the wrapper as a redirector; it is removed and the address inside is scored.

Every live-engine score below is reproducible against `packages/detect/src/`
as it stands at commit `b24f6e5` (2026-12-13) — the detection engine has had
no further commits since, only dependency bumps and a CI workflow fix
elsewhere in the repo.

## Region coverage

| Region | Depth | Notes |
|---|---|---|
| AU | deep | full tier, weekly |
| GB | deep | full tier, weekly |
| US | deep | full tier, weekly |
| NZ | deep | full tier, weekly — no in-window evidence; the closest source is 4 months old (see the NZ section) |
| IE | deep | full tier, weekly — no source within the freshness window this cycle; every citation is either ~5 months old or undated (see the freshness note in the IE section) |
| CA | light | partial tier, weekly |
| AE | light | minimal tier, rotation (stalest-first, per `check-research-freshness.ts`) — no in-window evidence found; nothing dated within the last 1–2 months turned up |
| BR | light | minimal tier, rotation — no in-window evidence; its one source is 14 Jan 2026, well outside the freshness window |
| DE | light | minimal tier, rotation — one in-window source (11 Nov 2026) |
| ES | light | minimal tier, rotation — no in-window evidence; the AEAT item is already covered by existing rules, and the thread-injection item is single-sourced and undated |
| FR | light | minimal tier, rotation — no in-window evidence; the parcel-photo item is confirmed but dated March 2026 (~9 months old), and the wrong-number-opener item has no source that held up — see the FR section |
| ID, KR, MX, ZA | skipped | not due — `check-research-freshness.ts` reports each last researched 2026-12-06 (7 days before this sweep, inside their 42-day minimal-tier window) |
| IN, IT, JP, KE, NG, NL, PH, PL, SE, SG, TH, VN | skipped | not due — each last researched 2026-11-29 (14 days before this sweep, inside their 42-day minimal-tier window) |

This cycle returns to the standard rotation after 2026-11-29's one-off
all-27-region sweep, per the explicit recommendation in that roadmap and
2026-12-06's. `scripts/check-research-freshness.ts` picked AE/BR/DE/ES/FR as
this cycle's five stalest minimal packs.

## Executive summary

A quiet cycle. Most leads investigated this week turned out to already be
caught by existing rules once measured against the live detector — which is
the point of the verification discipline this archive requires, and is
recorded below as explicit negative results rather than silently dropped.
Five items came out of that check, across three different categories:

**A fresh finding this cycle, filed as an issue:**

1. **AU-1 — two AI-cloned retail-storefront brands** (target: `regions/au.ts`
   `TYPOSQUAT_BRANDS`/`BRAND_MENTIONS`): Lorna Jane, NET-A-PORTER. Measured:
   a clean-TLD lookalike for either scores `safe`/0–10 today. (`jbhifi`,
   `harrisfarm`, `aldi` and `ikea` — proposed in the 2026-12-06 roadmap's
   issue #570 — are already shipped.) **One implementation subtlety found
   while verifying this, detailed in the proposals table:** NET-A-PORTER
   needs *both* a hyphenated and unhyphenated substring entry to catch real
   and lookalike hostnames alike.

**A third brand from the same Avast-reported list, held rather than filed,
because the clean fix would weaken an unrelated protection:**

2. **AU-2 — Harvey Norman, the third brand in the same storefront campaign**
   (target: `regions/au.ts`). Held, not filed: the obvious fix — add
   `harveynorman` to `TYPOSQUAT_BRANDS` plus `com.my` to `brandSuffixes`, so
   the real `harveynorman.com.my` site doesn't false-positive — works for
   Harvey Norman specifically, but `brandSuffixes` is one global exemption
   shared by every AU brand (pack-interface note 5), so it would also clear
   `commbank.com.my`, `auspost.com.my` and every other AU brand's exact-label
   domain on that suffix, not only Harvey Norman's. That's not a new class of
   exposure — the identical pattern already exists live for every suffix
   already in the union — but widening it one TLD further for one storefront
   brand is a security-posture call this research cycle isn't positioned to
   make unilaterally, so it stays unshipped pending either a per-brand
   exemption mechanism or an explicit decision to accept the wider trade.

**A standing gap, not a new campaign, that this cycle's verification pass
happened to catch — filed as an issue on its own merits:**

3. **US-1 — add `cisa` to `AUTHORITY_MENTIONS`** (target: `regions/us.ts`).
   CISA's own alert describing this tactic is dated June 2024 (see the US
   section) — this is not a fresh threat, it is a longstanding gap that
   simply hadn't been checked against the live engine before. Measured: a
   representative lure today scores only `suspicious` (37) because CISA
   earns no authority-mention credit. A one-word, zero-containment-risk fix
   for a real, still-unaddressed miss, which is why it's filed despite not
   being this cycle's "news."

**Two more held items — real gaps, no ready-to-ship fix, filed nowhere
(alongside AU-2 above). A later cycle must do the stated further work
before implementing any of the three, not ship them as described below:**

4. **BASE-1 — extend `REDIRECT_HOSTS`** (target: `scamDetector.ts`) with
   `urldefense.proofpoint.com`, the one enterprise safe-link wrapper directly
   documented as abused — by Cloudflare, though that report turns out to be
   dated 30 Jul 2025, not 2026 — at the existing low +15 tier. Held:
   the false-positive risk is HIGH — see the proposals table — because this
   wraps nearly every outbound link for an organisation that deploys it.
   Needs a measured false-positive rate, or a gate on a corroborating
   signal, before this is issue-ready.
5. **BASE-2 — unsolicited seasonal job-offer SMS opener** (target:
   `scamDetector.ts`, new composite): measured gap — "Earn £300/day working
   from home this Christmas! No experience needed… reply YES" scores `safe`/0
   today, and so does the same opener with "$300" in place of "£300" for a
   US or AU region — the gap is in the lure's shape, not one currency or
   market, which is why it's proposed at base level. Needs careful gating
   (FP risk from genuine seasonal retail recruiting), so this is a design
   task, not a one-line keyword add. Held.

No HIGH-priority GB, IE, NZ or CA proposal survived verification this cycle
— see each region's section for what was checked and found already covered.
That is a real result, not an absence of research.

## New/evolved threats this week, by region

### AU (full — deepest treatment)

- **AI "web of deception" investment scams — regulator confirms the public-
  figure list is now the known set.** ASIC media release 26-195MR describes
  scammers chaining fake news articles, fabricated reviews, ads and
  endorsement-video networks that reinforce each other, funnelling victims
  from a social ad through a scripted callback to a fake trading platform
  with staged early "profits." The figures it names —  Anthony Albanese, Tom
  Piotrowski, Alan Kohler, Stephen Koukoulas, Jacqui Lambie, Angus Taylor,
  Dick Smith, Gina Rinehart, Alan Oster, Pauline Hanson, John Laws — are
  **already the exact and complete contents of `au.ts`'s
  `impersonatedPublicFigures`**. Checked, not a gap. Source:
  https://www.asic.gov.au/about-asic/news-centre/find-a-media-release/2026-releases/26-195mr-asic-warns-scammers-are-using-ai-to-spin-vast-webs-of-deception
- **Australia Post: AI voice-cloning added to the gift-card delivery scam.**
  The Nightly (18–19 Nov 2026, still current as of 12 Dec) reports Australia
  Post flagging AI voice-mimicry alongside its existing fake-delivery/QR lure,
  now asking for gift cards rather than a bank transfer. Measured against the
  live engine: a voice-clone opener ("I've been in an accident… don't tell
  dad") plus a gift-card ask already reaches `likely_scam` (94) via the
  existing family-impersonation composite plus `rewardWords`/`requestWords` —
  not a gap. Source:
  https://thenightly.com.au/business/scammers-impersonating-posties-are-catching-people-out-australia-post-warns-c-23179592
- **AI-cloned storefronts: three brands beyond what's already shipped.**
  Avast, via CFOtech Australia (late Nov 2026), names fake lookalike sites for
  Lorna Jane, NET-A-PORTER, Harvey Norman, IKEA and Harris Farm. IKEA, Harris
  Farm, JB Hi-Fi and Aldi are already in `au.ts` (issue #570 shipped since the
  2026-12-06 roadmap). Lorna Jane, NET-A-PORTER and Harvey Norman are not —
  Lorna Jane and NET-A-PORTER are proposal AU-1; Harvey Norman is AU-2,
  held rather than filed (see the proposals table). Source:
  https://cfotech.com.au/story/avast-warns-of-surge-in-fake-online-shops-in-australia
- **Sender-ID "Unverified" labelling — already reflected.** Multiple sources
  (Linkt, Services Australia, and ACMA's own "SMS Sender ID Register goes
  live" announcement) confirm the mandatory scheme is live; `au.ts`'s
  `senderIdFlag` already encodes it. Checked, not a gap. Sources:
  https://www.linkt.com.au/help/security/latest-scams ,
  https://www.servicesaustralia.gov.au/mygov-text-message-link-scams ,
  https://www.acma.gov.au/articles/2026-06/sms-sender-id-register-goes-live-help-protect-australians-scams
- **Context, not actionable as a keyword rule:** NASC's 20,353 scam-site
  takedowns in 2026 to date, timed ahead of Black Friday/Christmas (Scamwatch,
  late Oct/early Nov 2026,
  https://www.scamwatch.gov.au/about-us/news-and-alerts/media-update-when-the-shopfront-is-a-scam
  ); ACCC media release 128/26, "Think and check before letting AI shop on
  your behalf" (27 Nov 2026) —
  https://www.accc.gov.au/media-release/think-and-check-before-letting-ai-shop-on-your-behalf
  — warns that AI shopping agents may not accurately identify a scam and
  can present one alongside legitimate products, and that businesses (not
  consumers) are liable under consumer law for what their AI tools tell
  shoppers — this describes risk to someone using a third-party AI shopping
  agent, not a message or link a user pastes into Veriguard, so there is no
  rule to propose; recorded for awareness.
- **Nothing materially new found on:** toll/Linkt smishing, myGov/ATO
  impersonation mechanics, cyber.gov.au/ACSC consumer-scam advisories, or bank
  (CommBank/NAB/Westpac/ANZ) impersonation scripts — all unchanged since the
  2026-12-06 sweep.

### GB (full)

- **DWP post-cyber-incident scam wave (early Dec 2026).** Following a cyber
  attack that took DWP's benefits systems offline, fraudulent texts push
  "direct links" to (re)claim benefits or report earnings — DWP says it
  never sends these. Measured: `gb.ts` already carries `dwp` in
  `AUTHORITY_MENTIONS`; representative lure text using either the sourced
  "cyber attack"/"cyber incident" wording or the looser "system outage"
  phrasing scores identically — `suspicious`/35 via the existing authority +
  urgency rules in every case tested. Checked, not a gap. Sources: FFNews/
  londonlovesbusiness.com (early Dec 2026).
- **Ofcom "Avoid being Ho-Ho-Hoaxed" festive advisory (26 Nov 2026).**
  Titled as five festive scams; only three are confirmed here: fake
  missed-parcel texts, bogus seasonal job offers, and "you've won a
  competition you don't remember entering." The page returns HTTP 403 to
  automated fetches (confirmed on a direct attempt), so the other two named
  scams are not identified — stated plainly as unknown, not approximated or
  assumed absent. Measured against the live engine: the missed-parcel and
  competition-win variants already reach `likely_scam` (85 and 55
  respectively) via existing parcel/fee and reward rules. **The bare
  seasonal job-offer opener does not** — see cross-region proposal BASE-2,
  since job-text bait is not GB-specific.
- **Royal Mail "£1.99/£2.99 unpaid shipping fee" smishing, recurring every
  December** — already covered (see missed-parcel measurement above). One
  report notes these texts now land inside the same thread as genuine Royal
  Mail delivery texts — a delivery/sender-ID mechanism the text-content
  checker cannot see; recorded as a watchlist item, consistent with the
  archive's prior sender-ID-collision entries.
- **Watchlist item resolved: Octopus Energy direct-debit false positive.**
  Carried across 3+ prior cycles as unresolved. Re-tested this cycle: "Thanks
  for setting up your Direct Debit with Octopus Energy. Your first payment of
  £85 will be collected on 15 December" scores `safe`/0 on the live engine.
  **Closing this watchlist item — no further action needed.**
- **EE "reward points expiring" smishing** — re-checked, already scores
  `likely_scam` (56) via the existing word-boundary `ee` brand entry. Not a
  gap (and outside this cycle's freshness window regardless — March 2026).
- **DVLA vehicle-tax phishing, TV Licensing spoofed-sender phishing, Argos
  credential-stuffing wave** — all older than the 1–2 month window, and the
  first two are already covered by existing `dvla`/`tv licensing` authority
  entries; Argos is an account-takeover pattern with no message-text IOC to
  detect (same class as the SIM-swap item on the standing watchlist).

### US (full)

- **CISA-staff impersonation for cash/gift-card/crypto payment — a
  longstanding gap, not a fresh finding.** The source is CISA's own alert,
  "Phone Scammers Impersonating CISA Employees"
  (https://www.cisa.gov/news-events/alerts/2024/06/12/phone-scammers-impersonating-cisa-employees
  ), dated 12 June 2024 — well outside this cycle's 1–2 month window.
  Coverage of it keeps recirculating without a fresh 2026 date (Tripwire —
  https://www.tripwire.com/state-of-security/watch-out-cisa-warns-it-being-impersonated-scammers
  ; BankInfoSecurity —
  https://www.bankinfosecurity.com/cisa-warns-government-impersonation-scammers-are-on-rise-a-25501
  ; Infosecurity Magazine —
  https://infosecurity-magazine.com/news/cisa-phone-scammers-impersonating
  ; Dark Reading —
  https://darkreading.com/cyberattacks-data-breaches/widespread-vishing-impersonates-cisa-staff
  ). It is included
  because the detector gap itself is real and current, verified against the
  live engine independent of the source's age, across three independently-
  worded lures so the result isn't an artifact of one hand-written sample:
  "This is Agent Smith from CISA… you must purchase gift cards…" scores
  `suspicious`/37; a text-only gift-card demand with no name/agent framing
  also scores `suspicious`/37; a crypto-payment variant scores `safe`/15
  (worse, since it also misses the reward-word credit the other two get).
  All three miss for the same reason: `cisa` is not in `AUTHORITY_MENTIONS`,
  so none gets authority corroboration. Real, live gap — see proposal US-1.
- **Toll-scam channel shift, SMS → email.** CFX's scam-alert page (updated
  Nov 2026, within window) flags fraudulent E-ZPass balance notices now
  arriving as email, not just SMS; IBTTA's 437-new-toll-scam-domain count
  (4 Feb 2026 bulletin — background corroboration, outside the 1–2 month
  window, cited for scale, not as a fresh finding) supports the general
  pattern. Measured: `checkEmail` already merges the message body through
  the SMS checker, so a representative fake toll email already scores
  `likely_scam`/49. **Not a gap** — the channel shift is real, the detector
  already follows it. Sources: https://www.cfxway.com/scamalert/ ;
  https://www.ibtta.org/sites/default/files/2026-02/20260204_New-SMS-Phishing-Attacks_Final.pdf
- **Fake-recruiter/job-text scams.** Background only — the FTC alert (Apr
  2026) and Fortune's reporting of FTC loss figures (Nov 2025) are both well
  outside the 1–2 month window, cited here for the established pattern, not
  as a fresh finding. The two-stage script (unsolicited text → "rate
  products for pay" task scheme → victim deposits own funds) matches
  `TASK_PAYMENT_SIGNALS`. This is a case where the *escalated* script is
  already caught and the *bare opener* is not — a gap independently
  verified against the live engine regardless of the sourcing's age — see
  BASE-2, since the opener itself names no US-specific brand or agency.
- **Election-themed smishing (FBI/CISA, ~23 Oct 2026)** and the **"boss asks
  for gift cards" reminder (FTC, Jan 2026)** — the former is a time-boxed
  midterm-season alert with low durable value for a consumer detector; the
  latter is unchanged messaging on an already-covered mechanic. Neither
  proposed.

### NZ (full)

Thin cycle — nothing clearly new within the 1–2 month window. Netsafe's
August 2026 bank-impersonation-report spike (34% of that month's reports,
up from ~20%) is four months old by this sweep and describes a "move funds
to a safe account" script already covered by base's `safeAccount`-style
request phrases. A reported AI-voice-spoofing-of-Immigration-NZ escalation
(VisaVerge, citing Jan/May 2026 reporting) could not be corroborated as
recurring in December 2026 and is carried to the watchlist rather than
reported as a finding. No NCSC NZ or Netsafe alert dated within the
freshness window turned up. Source:
https://resource.netsafe.org.nz/Netsafe-scams-update-August-2026.pdf

### IE (full)

**Freshness note:** none of the IE sources this cycle are within the
1–2 month window — Bank of Ireland's customs-charge warning and AIB's
fraudulent-investment-site figures are both 29/26 June 2026, and the parcel-
fee pattern is sourced to An Post's own (undated, evergreen) festive-scam
page rather than a dated 2026 alert. Applying the same discipline used for
NZ this cycle (where an out-of-window item was flagged as background, not a
finding): these are standing, still-active campaigns — An Post's own
Christmas blog confirms the parcel-fee lure recurs every festive season —
but **"no new IE gap" below reflects measuring these older, representative
scripts against the engine, not a finding that nothing happened in IE this
month.** No fresher IE-specific source turned up this cycle.

An Post's Christmas delivery-fee smishing, Bank of Ireland's customs-charge
two-stage OTP-harvesting warning, and AIB's fraudulent-investment-site
surge are all measured as already caught: a representative An Post fee
text already scores `likely_scam`/75 via the existing small-fee-lure,
authority and brand rules. The Bank of Ireland escalation is a phone-call
follow-up with no additional text-side IOC to add. No new IE-specific gap
found this cycle.

### CA (partial — light)

The Canadian Anti-Fraud Centre reports being impersonated itself — fraudsters
posing as CAFC investigators, using its name/branding, offering to "recover"
money from a prior scam. Measured: a representative lure already scores
`suspicious`/37 (CAFC's own name already sits in `authorityMentions`, and
"recover your lost funds" already sits in base's reward list) — a real but
partial catch, not a clean miss. A separate "fake milk class-action
settlement" SMS lure (CP24, Apr 2026) is ordinary reward/claim bait with
nothing CA-specific to add. No new CA proposal this cycle; the structural
French-language gap that keeps CA at `partial` remains open (see Pack-
interface notes).

### Minimal-tier rotation: AE, BR, DE, ES, FR (light)

- **AE:** nothing dated within the last 1–2 months found. Nothing new this
  cycle.
- **BR:** two real but background items, neither a new shape of fraud.
  "Pix agendado" (scheduled-transfer-that-never-completes) fraud is sourced
  to uai.com.br (14 Jan 2026 — well outside the window), reported as having
  made "thousands of victims" in 2026. The recurring "Pix de R$0,01"
  wrong-transfer refund-request scam is also circulating again (TecMundo —
  https://www.tecmundo.com.br/seguranca/415695-golpe-do-pix-de-r-001-so-transferencia-nao-invade-conta-bancaria.htm
  , undated). Both are refinements of already-known Pix bait, and `br.ts` is a
  `minimal` pack with no keyword authoring to extend without native-
  Portuguese research. Carried to the watchlist as a pack-seeding candidate.
- **DE:** a genuinely new *vector*, not just a new campaign — fake bank
  letters (apoBank branding) sent by registered post with an embedded QR
  code, per netzwelt.de's 11 Nov 2026 report (32 days before this sweep —
  inside the 1–2 month window). QR-phishing delivered on paper rather
  than by SMS/email is a real escalation, but it is image-based and outside
  what a text/URL checker can see — the same architectural limit as every
  other quishing-evasion item already on the standing watchlist. Not
  proposable as a rule.
- **ES:** the AEAT tax-agency smishing wave, first flagged 25 May 2026
  (INCIBE —
  https://www.incibe.es/ciudadania/avisos/la-agencia-tributaria-no-ha-emitido-ninguna-comunicacion-dirigida-usted
  ) and still reactivating as of the June 2026 tax-return season (Maldita.es
  — https://maldita.es/desinfo/20260609/timos-sms-correo-agencia-tributaria-renta/
  ) — both well outside this cycle's window, cited as background — but
  `es.ts` already lists `aeat`/`agencia tributaria` in `AUTHORITY_MENTIONS`.
  Not a gap. A reported SMS thread-injection pattern (scam texts landing in
  the same thread as a user's real bank SMS) has no source that could be
  re-found this cycle; carried to the watchlist as unconfirmed, pending
  corroboration.
- **FR:** two items, neither proposable this cycle. A "wrong number" pig-
  butchering opener is a known global pattern, left unattributed to any
  outlet here since no primary French source names it specifically. The
  pattern itself (an opener this innocuous can't be flagged alone) is the
  same *opener-is-innocuous-alone* problem as the "Hi Mum" script before its
  gated composite existed — but unlike that script, an ordinary wrong-number
  text is extremely common and entirely harmless on its own, so there is no
  safe keyword and no composite signal to gate on without tracking
  escalation across multiple messages, which this engine's single-message
  model doesn't support. The second FR item is confirmed: a parcel-smishing
  variant now attaches an AI-generated photo of a labelled parcel bearing
  the victim's own name, since March 2026 (Futura Sciences —
  https://www.futura-sciences.com/tech/actualites/cybersecurite-arnaques-faux-colis-vos-vieux-reflexes-ne-suffisent-plus-132990/
  ; Daily Geek Show —
  https://dailygeekshow.com/arnaque-sms-colis-ia/
  ) — image-based, same architectural limit as the DE item
  above. Both carried to the watchlist.

### Cross-region / country-independent

- **Blind-redirector abuse of enterprise safe-link wrappers — the evidence
  behind this is older than it first appeared, found while sourcing it
  properly.** Cloudflare's own report
  (https://www.cloudflare.com/threat-intelligence/research/report/attackers-abusing-proofpoint-intermedia-link-wrapping-to-deliver-phishing-payloads/
  ) is dated **30 July 2025** — about 17 months before this sweep, not a
  2026 finding at all. TechRepublic's coverage, which carries Proofpoint's
  statement naming Sophos and Cisco as also abused
  (https://www.techrepublic.com/article/news-proofpoint-link-wrapping-phishing/
  ), is from the same period. This is background on a known, dated tactic,
  not a fresh finding — kept here only because it is the primary source
  behind proposal BASE-1, which is HELD regardless of this. LevelBlue
  SpiderLabs
  (https://www.levelblue.com/blogs/spiderlabs-blog/weaponizing-safe-links-abuse-of-multi-layered-url-rewriting-in-phishing-attacks
  ) separately documents chains through other vendors' wrappers (their
  worked example runs sophos.com → inky.com → edgepilot.com → cudasvc.com,
  peaking January 2026, tied to the Tycoon2FA/Sneaky2FA kits) and KnowBe4
  (https://blog.knowbe4.com/bulletproof-blind-redirector-phishing-kit-analysis
  , Aug 2026) documents a "bulletproof" blind-redirector kit where the
  phishing domain never appears in the email at all — both named for
  completeness, but out of scope for BASE-1, which proposes only the one
  Cloudflare-confirmed host. In all these cases the visible link is a
  trusted security vendor's own domain, with the real destination resolved
  server-side via a token rather than carried in a query parameter — a shape
  the existing `NESTED_URL_PARAM` regex structurally cannot see.
- **Quishing volume and lure-content shift, not a new mechanism.**
  Background — both volume figures are well outside the 1–2 month window
  (Microsoft-cited detections rose 7.6M→18.7M Jan–Mar 2026; ESET's H1 2026
  report, covering Dec 2025–May 2026, estimates QR codes in ≥11% of
  phishing email), cited only to show the trend's scale. Lure themes have
  shifted since (GTA VI-hype phishing, fake corporate HR/payroll-benefits
  QR codes) but the underlying signal — a QR code in a message — is already
  covered; these are content updates to an existing detection, not a new
  one.
- **AI voice-clone "scam-as-a-service" industrialisation.** Background —
  Trend Micro's source (16 Apr 2026) is well outside the 1–2 month window,
  cited for the established trend, not as a fresh finding. It describes
  bundled kits (voice clone + deepfake video + fake storefront) for as
  little as $60/month from 3 seconds of source audio, expanding beyond
  family-emergency framing into bank-officer and crypto-influencer
  impersonation. Background also for Reuters' report (25 Sep 2026, via
  Cybernews), ~11 weeks before this sweep and outside the window, of a
  deepfake voice-clone attempt against Intesa Sanpaolo's Fideuram
  private-banking arm. This is the same underlying signal
  (`URGENCY_VOICE_CLONE`) under new branding/targets rather than a new
  phrase shape — no proposal this cycle, recorded as trend context.
- **PhaaS kit churn** — background. Malwarebytes' "BlueKit" (7 Oct 2026) and
  Group-IB's "Outsider" surviving takedown with 700+ new pages in a month
  (3 Sep 2026) are both outside the 1–2 month window too. Infrastructure
  observations with no new text/URL pattern distinct from what's already
  tracked.

## Proposed detection improvements

| Tactic | Proposed rule | Target pack/file | Region(s) | FP risk | Priority |
|---|---|---|---|---|---|
| AU-1: AI-cloned retail storefronts (Lorna Jane, NET-A-PORTER) | Add `lornajane` AND BOTH `netaporter` and `net-a-porter` to `TYPOSQUAT_BRANDS` (substring) and the equivalent `BRAND_MENTIONS` entries. Both NET-A-PORTER forms are needed: `hostname.includes()` is a literal substring check with no hyphen-stripping, so `netaporter` alone never matches the real `net-a-porter.com` or a hyphenated lookalike, and `net-a-porter` alone never matches an unhyphenated one (`netaporter-sale.com`) — verified against the live engine both ways, neither form is a substring of the other so this doesn't double-score | `packages/detect/src/regions/au.ts` | AU | LOW — no dictionary-word collision for any of the three entries, no containment clash with existing entries, and both of Lorna Jane's real domains (`.com`/`.us`) are single-label suffixes, exempt by construction — checked individually against the live engine, no equivalent of Harvey Norman's `.com.my` complication (see AU-2) | HIGH |
| AU-2: AI-cloned retail storefront, Harvey Norman (held) | Add `harveynorman` to `TYPOSQUAT_BRANDS`/`BRAND_MENTIONS` — same shape as AU-1, but Harvey Norman's real `harveynorman.com.my` site would score a false `+45` impersonation hit: the brand-owns-the-label exemption checks a global union of every region pack's `brandSuffixes` (`BRAND_SUFFIXES` in `scamDetector.ts`), and there is no Malaysia pack to contribute `com.my` to it. (Harvey Norman's `.ie`, `.co.nz` and `.com.sg` sites are fine — checked individually against the live engine: `.ie` is exempt by construction, and NZ's/Singapore's own packs already contribute `co.nz`/`com.sg`.) The only known fix — add `com.my` to `au.ts`'s own `brandSuffixes` — is not Harvey-Norman-specific: that field is one global union shared by every brand in every pack, and `onBrandSuffix` in the brand-owns-label check doesn't re-check which pack contributed a suffix or which brand it was meant for. Once `com.my` is in the union, the identical exact-label exemption applies to every other AU brand on `.com.my` too — `commbank.com.my`, `auspost.com.my`, and so on — not only Harvey Norman's. Verified this is not a new class of exposure: the identical pattern already exists live for every suffix already in the union — `commbank.co.nz`, `auspost.co.nz` and `jbhifi.co.nz` (exact label, no change needed) all score `safe`/0 today via `.co.nz`, contributed by `nz.ts` for an unrelated brand, while a lookalike shape like `commbank-secure-login.co.nz` still scores `likely_scam`/55. That existing precedent is why this isn't rated as introducing a brand-new engine flaw — but deliberately widening it one TLD further, for one new storefront brand, on this cycle's say-so alone, is a call this research routine isn't positioned to make: it needs either a per-brand suffix-exemption mechanism (pack-interface note 5), which the interface doesn't have, or an explicit decision elsewhere that the wider trade is acceptable | `packages/detect/src/regions/au.ts` (blocked on a `types.ts` change, or a decision — see pack-interface note 5) | AU | N/A — this is a false-negative question (would `commbank.com.my`-shaped domains stop being flagged), not a false-positive one | HELD — not filed this cycle; needs the interface question resolved first, same footing as BASE-1/BASE-2 |
| US-1: CISA impersonation (cash/gift-card/crypto demands) | Add `cisa` to `AUTHORITY_MENTIONS` | `packages/detect/src/regions/us.ts` | US | LOW — not an English dictionary word; verified no containment clash with existing 3–4 letter entries (`irs`, `ssa`, `ice`, `dhs`) | HIGH — standing gap, not a fresh finding (the source is a June 2024 CISA alert; see the US section): justified on fix-cost/risk grounds — a one-word, zero-containment-risk fix for a real, still-unaddressed miss — not on freshness |
| BASE-1: blind-redirector abuse of enterprise safe-link wrappers | Add `urldefense.proofpoint.com` to `REDIRECT_HOSTS`, scored at the existing +15 tier. This is the only wrapper host with a primary source documenting abuse — Cloudflare, 30 Jul 2025, so this is dated evidence, not a 2026 finding; Sophos/Inky/Edgepilot/Cudasvc (LevelBlue) and Cisco (named in Proofpoint's own statement, via TechRepublic — https://www.techrepublic.com/article/news-proofpoint-link-wrapping-phishing/ , same period) are out of scope for this proposal — no independent confirmation found | `packages/detect/src/scamDetector.ts` (`REDIRECT_HOSTS`, region-agnostic) | all | HIGH — unlike `lnkd.in`, this wraps nearly every outbound link for an organisation that deploys it, so a legitimate rewrapped link a user pastes in is the common case, not the exception, and the real destination isn't visible to check it against. +15 alone is below `suspicious`, but it still nudges a legitimate link toward a false positive when any other weak signal is present | HELD — needs a measured false-positive rate on real rewrapped links, or a gate on a corroborating signal, before it is issue-ready; not a plain addition to the existing tier |
| BASE-2: unsolicited seasonal job-offer SMS opener | New gated composite: vague high-pay claim (e.g. "$NNN a day" or "£NNN a day") + "no experience needed"-type phrasing + an explicit reply-to-apply instruction, with no genuine employer brand named. Measured as `safe`/0 for both the £-GB and $-US/AU phrasings of the same opener — the gap is in the shape of the lure, not tied to one region's currency or season name, which is why this is proposed as base rather than per-region. Needs design, not a flat keyword list — modelled on the family-impersonation composite's opener-plus-pretext gating | `packages/detect/src/scamDetector.ts` (new composite, region-agnostic) | all | MEDIUM — genuine seasonal retail recruiting texts exist; the three-part gate is intended to exclude them, but needs probing before it ships | HELD — needs a worked-out composite design before it is issue-ready |

Everything else this cycle — DWP outage texts, Ofcom's missed-parcel and
competition-win lures, EE reward-points smishing, US toll-via-email, the
US/GB job-text *escalation* stage, IE's An Post/Bank of Ireland/AIB
campaigns, ES's AEAT wave, CA's CAFC impersonation, and AU's voice-clone
gift-card variant — was measured against the live engine and found already
caught. Recorded above as explicit negative results rather than omitted.

## Pack-interface notes

Four carried forward from prior cycles, re-confirmed still open; one new
this cycle (5):

1. **No per-language keyword-set field on `RegionDefinition`.** Every string
   array is implicitly English-only, which is the structural reason CA
   cannot reach `full` coverage despite an otherwise complete English build —
   it needs French equivalents and there is no field to carry them
   independently of the English set.
2. **`emailHeaders.ts`'s `IMPERSONATED_BRANDS` list is hardcoded AU-only**
   and does not switch on the resolved region pack. Any GB/US/etc. proposal
   needing display-name-masking detection (a sender name claiming to be a
   brand while the address doesn't match) hits this gap — it is an
   architectural limit of that module, not something a pack's data can fix
   (`grep IMPERSONATED_BRANDS packages/detect/src/emailHeaders.ts` shows one
   flat const, no `region`/`pack` parameter at its call site).
3. **`checkCustom` (pasted free-text) runs almost none of the gated
   composites** — not family-impersonation, not task-payment, not
   settlement/wallet/endorsement, and none of the authority/brand/foreign-
   authority/sender-ID/messaging-app logic that `checkSms`/`checkEmail` run.
   This is a real, reusable gap the moment a research finding is specifically
   about scam text *pasted* into the free-text box evading detection — flagged
   for visibility, not for action this cycle (no finding this week was
   custom-channel-specific).
4. **Regulator-named-platform lists on a `minimal` pack** (KE's 15-platform
   CMA list, NG's WayvePay/Gvest) — open as a policy question for 4+ cycles
   now: can a `minimal` pack, whose whole tier rule is "no brand/keyword
   authoring without native research," carry a list sourced entirely from a
   regulator's own published warning, which is a different evidentiary bar
   than ordinary brand-name authoring? This needs a decision, not another
   cycle of being carried.
5. **`brandSuffixes` cannot be scoped to one brand.** Found while verifying
   AU-2 (Harvey Norman): every pack's `brandSuffixes` feed one shared, global
   set (`BRAND_SUFFIXES` in `scamDetector.ts`), and the brand-owns-label check
   (`onBrandSuffix`) tests only "is this suffix in the set", never which pack
   contributed it or which brand it was meant to cover. A pack cannot add a
   suffix for its own brand's genuine foreign site without silently granting
   the identical exact-label exemption to every other brand already listed in
   every pack. Confirmed already live today, not hypothetical: `commbank.co.nz`,
   `auspost.co.nz` and `jbhifi.co.nz` (exact label, `.co.nz` contributed by
   `nz.ts` for an unrelated brand) all score `safe`/0, while
   `commbank-secure-login.co.nz` correctly still scores `likely_scam`/55. This
   is why AU-2 is held rather than shipped with the obvious `com.my` fix: that
   fix would extend an already-live pattern, not invent a new one, but there
   is no interface-level way to add a suffix for Harvey Norman alone without
   also granting it to every other AU brand, and deciding whether that's an
   acceptable trade for one storefront brand is a call outside this research
   routine's remit. A per-brand suffix field on `BrandSet`/`RegionDefinition`
   would resolve it.

## Region demand signal

Not measured this cycle.

## Lower-priority / watchlist

- **IE — Fixed Charge Notice exact SMS wording.** Outstanding since at least
  2026-11-08 (6+ cycles). No source has yet quoted the literal lure text. Not
  re-investigated this cycle; carried again.
- **CA — French-language keyword gap.** Structural (see Pack-interface notes
  above). Unresolved every cycle it's been carried.
- **KE/NG — regulator-named-platform-list-in-a-`minimal`-pack policy
  question.** See Pack-interface notes above. Should be resolved as policy
  rather than carried again.
- **BR — Pix fraud evolution** ("Pix agendado", wrong-transfer refund
  requests). Needs native-Portuguese pack-seeding, not a code change this
  cycle.
- **ES — SMS thread-injection via sender-ID collision** (scam texts landing
  inside a real bank's SMS thread). Single-sourced, undated. Needs
  corroboration before any proposal — and even corroborated, this is a
  delivery-mechanism finding the text-content checker has no visibility into,
  the same class as the GB Royal Mail thread-collision note this cycle and
  the standing SMS-sender-ID-alias watchlist item.
- **DE — QR phishing delivered by physical registered mail.** Image-based;
  architecturally out of scope for a text/URL checker, same as every other
  quishing-image item already on this watchlist.
- **FR — "wrong number" opener as a pig-butchering/romance-scam entry point**,
  and **AI-generated personalised parcel-photo smishing**. Neither has a safe
  keyword or an available text-only composite signal — see the FR section
  above for why. Carried for awareness, not as an open proposal.
- **NZ — AI-voice-spoofing of Immigration NZ caller ID.** Reported but not
  corroborated as recurring within this cycle's freshness window. Re-check
  next time NZ comes up for deep treatment.
- **"Hi Mum" WhatsApp-number opener without a money ask.** Deferred many
  cycles, unchanged — still no safe way to score an opener alone.

## Full source list

**Australia:** ASIC 26-195MR —
https://www.asic.gov.au/about-asic/news-centre/find-a-media-release/2026-releases/26-195mr-asic-warns-scammers-are-using-ai-to-spin-vast-webs-of-deception
· The Nightly, Australia Post gift-card/voice-clone (18–19 Nov 2026) —
https://thenightly.com.au/business/scammers-impersonating-posties-are-catching-people-out-australia-post-warns-c-23179592
· CFOtech Australia / Avast, AI-cloned storefronts (late Nov 2026) —
https://cfotech.com.au/story/avast-warns-of-surge-in-fake-online-shops-in-australia
· Linkt sender-ID guidance — https://www.linkt.com.au/help/security/latest-scams
· ACMA, "SMS Sender ID Register goes live" (Jun 2026) —
https://www.acma.gov.au/articles/2026-06/sms-sender-id-register-goes-live-help-protect-australians-scams
· Services Australia myGov link-scam guidance —
https://www.servicesaustralia.gov.au/mygov-text-message-link-scams
· Scamwatch shopfront-takedown update —
https://www.scamwatch.gov.au/about-us/news-and-alerts/media-update-when-the-shopfront-is-a-scam
· ACCC media release 128/26, AI shopping-agent liability warning (27 Nov
2026) —
https://www.accc.gov.au/media-release/think-and-check-before-letting-ai-shop-on-your-behalf
(ato.gov.au scam-alerts page and a yourlifechoices.com.au article were not
reached this cycle.)

**GB:** Ofcom, "Avoid being Ho-Ho-Hoaxed: five festive scams to watch out
for" (26 Nov 2026) —
https://www.ofcom.org.uk/phones-and-broadband/scam-calls-and-messages/avoid-being-ho-ho-hoaxed-five-festive-scams-to-watch-out-for
(the page returns HTTP 403 to automated fetches; see the GB section for
what could and couldn't be confirmed from search results instead) · FF
News, "DWP claimants warned
over scam text messages following cyber attack" —
https://ffnews.com/news/dwp-claimants-warned-over-scam-text-messages-following-cyber-attack-8093b09a
· London Loves Business, same story —
https://londonlovesbusiness.com/dwp-claimants-warned-over-scam-text-messages-following-cyber-attack/
(both early Dec 2026; the underlying DWP disruption is reported as a cyber
incident, not a plain system outage).

**US:** CISA, "Phone Scammers Impersonating CISA Employees" (12 June 2024) —
https://www.cisa.gov/news-events/alerts/2024/06/12/phone-scammers-impersonating-cisa-employees
(outside this cycle's freshness window — see the US section) · CFX
scam-alert page —
https://www.cfxway.com/scamalert/ · IBTTA bulletin (4 Feb 2026) —
https://www.ibtta.org/sites/default/files/2026-02/20260204_New-SMS-Phishing-Attacks_Final.pdf
· FTC job-text alert (Apr 2026) —
https://www.consumer.ftc.gov/consumer-alerts/2026/04/job-offer-text-probably-scam
· FBI/CISA election-smishing advisory (~23 Oct 2026, via KnowBe4) —
https://blog.knowbe4.com/fbi-warns-of-phishing-attacks-ahead-of-the-us-midterm-elections
· FTC gift-card "boss" alert (Jan 2026) —
https://consumer.ftc.gov/consumer-alerts/2026/01/no-thats-not-your-boss-asking-you-buy-gift-cards
· Fortune, "FTC data confirms job offer text scams more common now" (17 Nov
2025) —
https://fortune.com/2025/11/17/ftc-data-confirms-job-offer-text-scams-more-common-now/

**NZ:** Netsafe scams update, August 2026 —
https://resource.netsafe.org.nz/Netsafe-scams-update-August-2026.pdf
· VisaVerge, Immigration NZ voice-spoofing report —
https://www.visaverge.com/news/immigration-new-zealand-warns-visa-holders-as-ai-generated-voices-spoof-government-numbers/

**IE:** An Post, "How to Spot and Avoid Delivery Scams This Festive
Season" (undated, An Post's own site) —
https://www.anpost.com/Money/Managing-Finances/Blog/How-to-Spot-and-Avoid-Delivery-Scams-This-Festive-Season
· Donegal Now, Garda warning on An Post scam texts (undated) —
https://donegalnews.com/donegal-gardai-issue-warning-over-an-post-scam-text
· Bank of Ireland, "Bank of Ireland warns about expected scams on new
customs charges" (29 Jun 2026) —
https://www.bankofireland.com/about-bank-of-ireland/press-releases/2026/bank-of-ireland-warns-about-expected-scams-on-new-customs-charges/
· Irish Times, "AIB reports huge increase in fraudulent investment site
activity this year" (26 Jun 2026) —
https://www.irishtimes.com/your-money/2026/06/26/aib-reports-huge-increase-in-fraudulent-investment-site-activity-this-year/

The Bank of Ireland and AIB items are about 5 months old by this sweep
(29/26 June 2026), and the An Post and Donegal Now items are undated;
none falls within this cycle's freshness window — see the freshness note
in the IE section above.

**CA:** Canadian Anti-Fraud Centre, CAFC-impersonation recovery fraud (via
money.ca) — https://money.ca/news/canadian-anti-fraud-centre-recovery-fraud-scam
· CP24, fake milk class-action SMS (4 Apr 2026) —
https://www.cp24.com/news/canada/2026/04/04/a-new-alarming-scam-trend-is-running-rampant-in-canada/

**Minimal-tier rotation:** netzwelt.de, DE fake-bank-letter quishing (11 Nov
2026) — https://www.netzwelt.de/news/261648-verbraucherzentrale-warnt-gefaelschte-bank-briefe-kommen-per-einschreiben-steckt-quishing-masche.html
· uai.com.br, "Pix agendado" fraud (14 Jan 2026) —
https://www.uai.com.br/economia/2026/01/14/banco-central-alerta-brasileiros-do-golpe-do-pix-agendado-que-ja-fez-milhares-de-vitimas-em-2026/
· TecMundo, "Pix de R$0,01" scam (undated) —
https://www.tecmundo.com.br/seguranca/415695-golpe-do-pix-de-r-001-so-transferencia-nao-invade-conta-bancaria.htm
· Futura Sciences, AI-generated parcel-photo smishing (Mar 2026) —
https://www.futura-sciences.com/tech/actualites/cybersecurite-arnaques-faux-colis-vos-vieux-reflexes-ne-suffisent-plus-132990/
· Daily Geek Show, same pattern —
https://dailygeekshow.com/arnaque-sms-colis-ia/
· INCIBE, AEAT smishing alert (25 May 2026) —
https://www.incibe.es/ciudadania/avisos/la-agencia-tributaria-no-ha-emitido-ninguna-comunicacion-dirigida-usted
· Maldita.es, AEAT tax-season reactivation (9 Jun 2026) —
https://maldita.es/desinfo/20260609/timos-sms-correo-agencia-tributaria-renta/
(the ES thread-injection claim has no source that could be re-found this
cycle — carried to the watchlist as unconfirmed, not cited here.)

**Cross-region/global:** Cloudflare, Proofpoint/Intermedia link-wrapping
abuse (30 Jul 2025, background — see the findings above) —
https://www.cloudflare.com/threat-intelligence/research/report/attackers-abusing-proofpoint-intermedia-link-wrapping-to-deliver-phishing-payloads/
· TechRepublic, same campaign, Proofpoint's statement on Sophos/Cisco —
https://www.techrepublic.com/article/news-proofpoint-link-wrapping-phishing/
· LevelBlue SpiderLabs, multi-layered URL-rewriting abuse —
https://www.levelblue.com/blogs/spiderlabs-blog/weaponizing-safe-links-abuse-of-multi-layered-url-rewriting-in-phishing-attacks
· KnowBe4, "bulletproof" blind-redirector kit (Aug 2026) —
https://blog.knowbe4.com/bulletproof-blind-redirector-phishing-kit-analysis
· Microsoft, Q1 2026 email threat landscape (QR-phishing 7.6M→18.7M
Jan–Mar) —
https://microsoft.com/en-us/security/blog/2026/04/30/email-threat-landscape-q1-2026-trends-and-insights
· ESET, H1 2026 Threat Report (QR codes in ~11% of detected phishing
email) —
https://www.eset.com/us/about/newsroom/research/eset-threat-report-ai-boosts-cyber-attackers-efficiency/
· Trend Micro, AI voice-clone "scam-as-a-service" kits (16 Apr 2026) —
https://news.trendmicro.com/2026/04/16/ai-voice-cloning/
· Reuters, via Cybernews, Fideuram/Intesa Sanpaolo deepfake voice-clone
fraud (~€95m, 25 Sep 2026) —
https://cybernews.com/news/ai-voice-scam-hits-italian-bank-for-95-million/
· Malwarebytes, "BlueKit" AI-powered
phishing kit (7 Oct 2026) —
https://www.malwarebytes.com/blog/threat-intel/2026/10/ai-powered-phishkit-arms-criminals-with-account-hijacking-tools-in-10-minutes
· Group-IB, "Outsider" PhaaS kit surviving takedown (3 Sep 2026) —
https://www.group-ib.com/blog/chenlun-outsider-phaas-kit/

## Issues opened

Both HIGH-priority, ready-to-ship proposals were filed via `gh api` (checked
first for near-duplicate titles via `gh api search/issues` — none found for
CISA, Lorna Jane, Harvey Norman, NET-A-PORTER, redirect-wrapper or job-offer
terms):

- https://github.com/alekslinde/veriguard/issues/586 — AU, AI-cloned retail
  storefronts (Lorna Jane, NET-A-PORTER)
- https://github.com/alekslinde/veriguard/issues/587 — US, CISA
  impersonation not in `AUTHORITY_MENTIONS` (standing gap)

AU-2 (Harvey Norman), BASE-1 (safe-link-wrapper redirect abuse) and BASE-2
(seasonal job-offer opener) are HELD, not MEDIUM-and-pending — and were
**not filed as issues this cycle**, per the HIGH-only filing rule. **None
of the three is ready to implement as written above.** AU-2's fix is
known and one line, but shipping it means deliberately widening a shared
exemption for every AU brand on `.com.my`, not only Harvey Norman's — see
pack-interface note 5 — and that decision belongs to a human, not this
routine. BASE-1 is explicitly held pending a measured false-positive rate
(see its row in the proposals table) — a future cycle must not ship the
plain `+15`-on-`urldefense.proofpoint.com` version without first doing
that measurement or adding a corroborating-signal gate. BASE-2 needs a
worked-out composite
design before it is issue-ready at all. All three remain as roadmap text for
a future cycle (or a human decision) to pick up, not as pre-approved
additions.

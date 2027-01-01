# Threat-intelligence roadmap — 2026-12-27

## Status — as at 2027-01-02

"Shipped" means the rule is in the tree and its lure below was scored again.

| Proposal | Issue | Shipped in | Merged | Status |
|---|---|---|---|---|
| BASE-1 — job-offer fee | #652 | #667 | 2026-12-28 | ✅ Shipped |
| BASE-2 — fake charity appeal | #653 | #668 | 2026-12-29 | ✅ Shipped |
| AU-1 — charity names | #654 | #668 | 2026-12-29 | ✅ Shipped |
| US-1 — agencies moving to WhatsApp | #655 | #668 | 2026-12-29 | ✅ Shipped |
| IT-1 — BancoPosta | — | #673 | 2027-01 | ✅ Shipped, with poste.it read as its own site |
| KE-1 — Safaricom, M-Pesa, Fuliza | — | — | — | ⬜ Not shipped: `minimal` packs hold no brands |

KE-1 should leave M-Pesa out if it ships. Shops and schools ask to be paid by
it: with the name listed, "Pay by M-Pesa" beside an invoice link went from 15
to 35.

## Methodology note for this cycle

Every before/after score below was measured directly against the live
functions in `packages/detect/src/`, never calculated by hand, with one
exception: BASE-1 and BASE-2 are new composites that do not exist yet,
so there is no "after" to measure and their acceptance criteria name a
target verdict tier rather than an exact score — the same shape the
2026-11-08 roadmap's ENGINE-D1 used for a new composite before it
shipped. For the
four pack-data proposals (AU-1, US-1, IT-1, KE-1) the "after" figure was
obtained by applying the exact proposed addition to a local copy of the
named pack file, running the representative lure through the real
`checkSms`, and reverting the pack file with `git checkout --` before
anything was committed — the same measure-then-revert technique the
2026-12-20 roadmap used for its AU and SG/FR/DE figures. `git status`
was checked clean after every revert; no detection file carries any
change from this cycle. The two base-level proposals (BASE-1, BASE-2)
are new composite *logic*, not pack data, so there is no pack file to
revert — their "before" figures are measured against the current
engine as-is, and their "after" behaviour is described qualitatively
against the shape of the nearest existing composite
(`UPFRONT_FEE_SIGNALS` in `signals/upfrontFee.ts`), the same way the
2026-11-08 roadmap's ENGINE-D1 described a new composite before it was
implemented.

The region demand signal was not measured — see that section below.

## Step 1 — live orientation

`ls packages/detect/src/regions/*.ts | wc -l` → 33 files. Excluding
`base.ts`, `rest-of-world.ts`, `types.ts`, `index.ts`, `brandOwnSites.ts`
and `languageCoverage.ts` (not region packs) leaves **27 region packs**,
identical count and tiers to the 2026-12-06 and 2026-12-20 cycles — no
pack has changed coverage tier:

| Coverage | Regions |
|---|---|
| `full` (5) | AU, GB, IE, NZ, US |
| `partial` (1) | CA |
| `minimal` (21) | AE, BR, DE, ES, FR, ID, IN, IT, JP, KE, KR, MX, NG, NL, PH, PL, SE, SG, TH, VN, ZA |

Plus `rest-of-world.ts` (code `ZZ`, `coverage: "none"`), not counted
among the 27.

Full read: `types.ts`, `base.ts` (including `BASE_SIGNALS`, the family-
impersonation and Chinese-authority exports), and the region packs
`au.ts`, `gb.ts`, `us.ts`, `nz.ts`, `ie.ts`, `ca.ts`, plus this cycle's
five rotation packs `in.ts`, `it.ts`, `jp.ts`, `ke.ts`, `ng.ts`.
`scamDetector.ts` read to line ~2,200 of ~3,260 (the signal-list,
`mentions()`/matching-rule and URL/SMS-checker sections, including the
full `Signals` class and every `add*Signals` helper and its registry
wiring) and otherwise searched by `Grep`/`Read` for the specific
functions this cycle's measurements needed — `jobOffer.ts` and
`signals/jobOffers.ts` (full), `signals/upfrontFee.ts` (full).
`phoneIntel.ts` read in full. `docs/threat-intel/README.md` read in
full (archive conventions, the Status-block/standing-gap/source-registry
rules). The three most recent roadmaps (2026-12-06, 2026-12-13,
2026-12-20) were read for their Region-coverage tables and watchlist
sections — IE's D8 item is carried forward below rather than
re-investigated.

This cycle's rotation, from `scripts/check-research-freshness.ts
--plan 5`: **weekly** AU, GB, US, NZ, CA, IE · **rotation (stalest-first)**
IN, IT, JP, KE, NG. The weekly sweep-brief issue (#447, refreshed today)
confirms the same regions and reports no scam-specific feed items for
AU this cycle beyond generic AU tech/security news; ES, DE, NL, PL,
JP feeds carried only CVE-advisory and corporate-news items, not
consumer-scam material. No scam-tactic items surfaced in the registered
feeds this week — every finding below came from targeted search against
each region's tier-1 authorities, not from the brief.

## Executive summary — top 5 this cycle, ranked by impact × ease

1. **[BASE]** Add an advance-fee **job/recruitment** story to the
   `upfrontFee.ts` composite (alongside the existing prize/loan/removal
   three). A lure claiming the reader has been "selected"/"hired"/
   "approved" for a position, paired with a fee demand to "secure your
   position" or release a starter kit, scores **`safe 12`/`unknown 12`
   today in every region tested, AU, GB, US and ZZ alike** — a true
   base-level blind spot, not a regional one. Routed to BASE because the
   tactic is country-independent by construction, exactly the bar the
   existing prize/loan/removal trio already clears.
2. **[BASE]** Add a fake-charity / disaster-appeal donation composite.
   A Christmas-appeal lure naming a real charity, with a link and no
   other signal, scores only `suspicious 25` today (generic urgency +
   link; the "likely_scam" compounding needs a brand-mention hit this
   composite doesn't yet provide) — and a bare donation ask with no
   named brand scores `safe 0`–`10`. Corroborated this week by two
   independent tier-1 sources in two different full-coverage regions at
   once: Australia's ACNC and the UK's gov.uk/Action Fraud, both issuing
   near-identical Christmas-appeal warnings in December 2026.
3. **[AU]** Seed `au.ts`'s `brandMentions` with the Australian charity
   names the ACNC's December warning names as impersonated (Australian
   Red Cross, Vinnies/St Vincent de Paul, Salvation Army) — the AU half
   of item 2, measured today at `suspicious 25` → `likely_scam 45` using the
   existing brand-mention mechanism alone, before BASE-2 even ships.
4. **[US]** Set `authorityMessagingAppFlag` on `us.ts`, citing the
   SSA's own 1 Nov 2026 consumer alert ("government employees will
   never contact you by text or messaging apps like WhatsApp"). AU, GB
   and IE already carry this field for their own agencies; the US pack
   has simply never populated it. Measured: an SSA-WhatsApp pivot lure
   scores `safe 0` today, `likely_scam 55` with the flag set.
5. **[IT]** Add `"bancoposta"` to `it.ts`'s `authorityMentions`, citing
   CERT-AgID's reported 10 Dec 2026 BancoPosta-branded smishing wave.
   `"poste italiane"` is already listed, but BancoPosta is Poste
   Italiane's banking arm and is named directly in the lure, not the
   parent company — measured `suspicious 35` → `likely_scam 60` on a
   lure carrying a link.

A sixth, lower-impact proposal (KE-1, seeding `ke.ts`'s empty
`brandMentions` with Safaricom/M-Pesa/Fuliza) is in the proposals table
below but not in this top-5, since it deepens a `minimal` pack's first
brand entry rather than closing a measured gap in a `full`/`partial`
region.

## New/evolved threats this week, by region

### Australia (`full`) — deepest pass

**AU-1 — fake-charity Christmas appeals (new).** The ACNC's December
2026 release ("'Tis the season": regulator urges donors to be alert to
fake charity scams) warns that fraudulent donation requests arrive by
text, email, call or social media, "often using emotionally charged
Christmas appeals," and names Australian Red Cross, Vinnies and the
Salvation Army among the brands impersonated this way. SBS's companion
coverage this month cites 96 reports and over $82,000 lost in fake
charity scams so far this reporting period. Neither `au.ts`'s
`brandMentions` nor any composite in `scamDetector.ts` carries a
donation-specific signal today (grepped: `charity`/`donat` appear only
in three comments — `signals/bankDetailAsks.ts:60`,
`signals/callbackSms.ts:60`, `regions/br.ts:166` — none in matched
strings or logic).
Measured: `checkSms("Red Cross urgently needs your Christmas donation
to help flood victims. Please donate now: https://redcross-giving-au.com",
undefined, "AU")` → `suspicious 25` (10 for the "urgent" hit, 15 for the
plain link). See AU-1 in the proposals table.

**Checked and already covered, no new proposal:** the ASIC
eToro-impersonation ring (AU-1 from the 2026-12-20 cycle — confirmed
shipped: `cfdreserve`, `guardequity`, `voltrexgroup`, `swisswealthpro`
are all present in `au.ts`'s `fakeInvestmentPlatforms` today); CommBank
and the AFP's 3 December payment-redirection-scam warning (nearly
doubled year-on-year) — the "safe account"/bank-detail-redirect
composite and the bond-redirect rule already cover this shape; the
NASC's festive-season checklist (toll, "scambling," scratchie/prize
lures) — scratchie-card prize-fee lures are already caught by the
existing `UPFRONT_FEE_SIGNALS.upfront.prize` rule (measured:
`"Congratulations! You have won a $240,000 prize on your scratchie
card. To claim, pay a small release fee of $49.99 now."` →
`likely_scam 85` today, no change needed); toll/Linkt and quishing/QR
campaigns are both already covered (Linkt is in `AUTHORITY_MENTIONS`
and `TYPOSQUAT_BRANDS`; EasyPark and the Medicare/Centrelink QR variant
are already in `BRAND_MENTIONS`); job and side-hustle "task scam"
recruitment via WhatsApp is already covered by `offersEasyMoneyJob`/
`offersVagueOnlineWork` in `jobOffer.ts` — but see BASE-1 below, which
is a *different* job-scam shape this one does not reach.

**Standing item, not promoted.** IDCARE's July 2026 report of a fake
physical letter impersonating Ledger (hardware-wallet seed-phrase
theft by post) is outside this cycle's 1–2 month window and I found no
newer AU-dated source repeating it this cycle, so it is not rated as a
standing gap under the README's rule (no "search for a newer source"
turned up one) — noted in the watchlist below instead of filed.

### GB, US, NZ, IE (`full`) — checked, nothing region-local new this cycle

**GB.** Action Fraud/Report Fraud and gov.uk both published Christmas
charity-fraud guidance this month, corroborating AU-1 above — see BASE-2.
No GB-specific brand or agency gap found beyond that; Dart Charge, DVLA,
HMRC and Royal Mail lures researched and already covered. Action Fraud's
December press material repeats, rather than evolves, its standing
"vague appeal wording" and "QR code/link" guidance already reflected in
the engine's generic link and urgency signals.

**US.** The SSA's 1 November 2026 consumer alert ("Is That A Call From
The Government—Or A Scammer?") is the source for US-1 above — see the
proposals table. The IRS's 2026 "Dirty Dozen" list (AI-voice-mimicked
IRS robocalls, ranked first) describes nothing beyond what
`URGENCY_VOICE_CLONE` and the existing IRS authority/no-link-sender
entries already catch. No USPS-specific December item found.

**NZ.** ANZ's December 2026 phishing notice is generic ("scammers
create a sense of urgency") with no new IOC. CERT NZ and Netsafe's
most recent dated items (a July NCSC-police-crypto alert, a November
2025 Netsafe shopping-scam update) are outside this cycle's window and
already reflected in prior cycles' findings. Quiet.

**IE.** No December-dated An Garda Síochána or FraudSMART release
found this cycle beyond generic festive-season recurrence (The
Journal's piece is a 2025 article, not 2026). IE-D8 (exact Fixed Charge
Notice SMS wording) remains outstanding — carried to the watchlist
below unchanged, seventh cycle.

### Canada (`partial`) — light pass

Desjardins' 9 December 2026 holiday advisory cites CAFC figures
(bank-investigator fraud losses ~$28.6M in H1 2026) but describes the
same "bank investigator"/"safe account" impersonation script the
existing `COERCION_SCRIPT_SIGNALS` composite already covers. No new CA
proposal this cycle; the French-language structural gap (`ca.ts`'s
`coverage: "partial"`) is unchanged and not re-investigated.

### Minimal-coverage regions touched this cycle: IN, IT, JP, KE, NG

**IN.** The Supreme Court's August–October 2026 "digital arrest"
directions to the RBI are an institutional/regulatory response, not a
new consumer-facing text pattern — `in.ts`'s design already declines to
encode the "digital arrest" script itself (it runs in several languages,
which the file's own header flags as out of scope for a `minimal`
English-keyword pack). No new proposal.

**IT.** See IT-1 in the proposals table — the CERT-AgID BancoPosta
smishing wave, 10 December 2026.

**JP.** The NPA's provisional end-November 2026 figures show record
"特殊詐欺" (specialised fraud) losses, with fake-police-impersonation
losses up roughly 30% year-on-year, and the National Banking
Association's 21 December 2026 notice warns of malware/phishing
targeting internet banking via malicious ad clicks. Both are
Japanese-language, voice-call-heavy or malware-delivery tactics with no
text-content signature an English-keyword `minimal` pack could encode —
consistent with `jp.ts`'s own documented design limit (romanised/
English agency names only; the structural homoglyph/keyboard-adjacency
signals in `base.ts` already reach Japan regardless of language). No
new proposal.

**KE.** See KE-1 in the proposals table — Safaricom's own published
top-scams list names a fake "your Fuliza limit has been increased"
SMS, and mobile-money fraud losses are reported up ~16% year-on-year
through November 2026 (Standard Media, citing CBK-adjacent reporting).

**NG.** The EFCC's late-November/December 2026 warnings about fake
recruitment emails demanding a "₦3,354 processing fee" and disowning a
viral fake recruitment-exam notice are the sourcing evidence for BASE-1
(the advance-fee job composite) above — NG needs no `ng.ts` change of
its own: `"efcc"` is already in `AUTHORITY_MENTIONS`, and the gap this
cycle closes is in the base engine's job-offer logic, not in NG's
agency list. Measured: `checkSms("Dear Aspiring Employee, your EFCC
recruitment application requires a 3354 naira processing fee. Pay now
to secure your position.", undefined, "NG")` → `unknown 0` today (the
authority mention defers for corroboration and finds none).

### Cross-region / country-independent

**Advance-fee job/recruitment scam — see BASE-1.** Corroborated beyond
NG by the FTC's reporting that job-offer text scams are increasingly
common (noted in prior-year FTC data, still the standing US scam-type
ranking), FlexJobs' 2026 job-scam report and a Kelly Services 2026
briefing citing job fraud as up to 20% of scam losses in parts of
Europe — the tactic is genuinely global, not tied to one country's
agency name.

**Fake-charity/disaster-appeal donations — see BASE-2.** Corroborated
in both AU and GB this cycle (see above); the same generic "urgent
appeal + donate now + link" shape with no country-specific wording.

**AI-automated vishing kits (Balonx Sistema, GXC Team, AnonyMousKIT,
ATHR).** Group-IB, KnowBe4 and Okta reporting (Sep–Oct 2026, nothing
newly dated this cycle) describes phishing kits that now place fully
AI-voiced phone calls rather than send text. This is, as the 2026-12-06
and 2026-12-20 roadmaps already concluded for the SMS-blaster and
quishing-image cases, architecturally out of scope for a text/URL/phone
*content* analyser that does not place or receive calls — noted, not
proposed.

## Proposed detection improvements

| ID | Tactic | Proposed rule | Target pack/file | Region(s) | FP risk | Priority |
|---|---|---|---|---|---|---|
| BASE-1 | Advance-fee job/recruitment scam ("pay a fee to secure your position") | New `upfront.job` entry in `UPFRONT_FEE_SIGNALS`, reusing the module's own `PAY_FIRST` and `demandsPayment` helpers: fires on a job-offered/selected/hired claim **and** a fee demand in the same message, mirroring the existing prize/loan/removal three-story shape exactly | `packages/detect/src/signals/upfrontFee.ts` (region-agnostic) | ALL (sourced from NG + global FTC/FlexJobs/Kelly Services reporting) | LOW — needs both the offer claim and an explicit fee demand together; a genuine hiring message with no fee ask (`"Congratulations, you've been selected for the Warehouse Associate role at Woolworths..."`) does not carry a fee demand and would not trigger the new rule | **HIGH** |
| BASE-2 | Fake charity / disaster-appeal donation lure | New composite (own file or extend `signals/rewardAndRequest.ts`): crisis/urgency wording + an explicit donation ask ("donate now", "your donation", "give now") + an unsolicited link, weighted so it alone reaches `suspicious` and compounds with a brand-mention hit to `likely_scam` — same shape as the existing prize/loan/removal trio | `packages/detect/src/signals/` (region-agnostic; new file, name TBD by implementer) | ALL (AU + GB evidence this cycle) | LOW-MEDIUM — must gate on the combination so a genuine donation receipt (`"Thank you for your $50 donation to the Red Cross. Your tax receipt has been emailed to you."`) stays clean (measured `safe 0` today); a charity's own appeal mail from its own domain needs the same kind of own-domain exemption `isBrandsOwnEmail` already gives other brand mentions — flagged for the implementer, not resolved here | **HIGH** |
| AU-1 | Fake-charity Christmas appeals naming AU charities | Add `"red cross"`, `"australian red cross"`, `"vinnies"`, `"st vincent de paul"`, `"salvation army"` to `BRAND_MENTIONS` (substring) | `packages/detect/src/regions/au.ts` | AU | LOW — multi-word, distinctive names; no dictionary collision | **HIGH** |
| US-1 | SSA/government WhatsApp-pivot impersonation | Set `authorityMessagingAppFlag` on the `US` export, citing the SSA's "never by text or messaging apps like WhatsApp" wording | `packages/detect/src/regions/us.ts` | US | LOW — mirrors the mechanism AU, GB and IE already use for their own agencies | **HIGH** |
| IT-1 | BancoPosta-branded smishing wave (CERT-AgID, 10 Dec 2026) | Add `"bancoposta"` to `AUTHORITY_MENTIONS` | `packages/detect/src/regions/it.ts` | IT | LOW — distinctive brand name, not an Italian dictionary word | MEDIUM |
| KE-1 | Fake "Fuliza limit increased" / M-Pesa smishing | Seed `brandMentions.substring` with `"safaricom"`, `"m-pesa"`, `"mpesa"`, `"fuliza"` (currently `{ substring: [], word: [] }`) | `packages/detect/src/regions/ke.ts` | KE | LOW — distinctive brand names; this is the pack's first `brandMentions` entry, a tier-deepening step rather than a claim of full brand coverage | MEDIUM |

### BASE-1 — measured before/after

`checkSms("Dear Applicant, you have been selected for a remote
data-entry position. Pay a $45 registration fee today to secure your
position and receive your starter kit.")` scores `safe 12` in AU, GB
and US alike (one `"selected"` reward-word hit) and `unknown 12` under
`ZZ` — identical across every region tested, confirming this is a base
engine gap, not a regional one. The NG-specific instance
(`"Dear Aspiring Employee, your EFCC recruitment application requires
a 3354 naira processing fee. Pay now to secure your position."`) scores
`unknown 0` under `NG` for the same reason: `"efcc"` defers for
corroboration and finds none.

**Acceptance criteria:** either representative lure above should reach
at least `suspicious` (ideally `likely_scam`, matching the existing
`upfront.loan` rule's weight of 35) once the new rule ships; the
Woolworths-hiring FP example below must stay below `likely_scam`.

**FP note, measured:** `checkSms("Congratulations, you have been
selected for the Warehouse Associate role at Woolworths. Please
complete your induction paperwork by Friday.")` scores `suspicious 24`
**today, already**, on the pre-existing reward-word hit
(`"congratulations"`, `"selected"`) — this is an existing behaviour the
new rule does not change or worsen, since the message carries no fee
demand and so would not trigger `upfront.job`. Two other FP checks,
both clean today and expected to stay clean: `"Thanks for applying —
your interview with our HR team is confirmed for Tuesday at 10am."` →
`safe 0`; `"Your Centrelink JobSeeker payment has been approved and
will be paid into your account on Thursday."` → `safe 0` (no job
offer, no fee demand).

### BASE-2 — measured before/after

`checkSms("Red Cross urgently needs your Christmas donation to help
flood victims. Please donate now: https://redcross-giving-au.com")`
scores `suspicious 25` in GB, US and `ZZ` alike (10 for the "urgent"
hit, 15 for the plain link) — one tier short of `likely_scam` with no
charity name recognised at all. A bare appeal naming no charity
(`"This Christmas, help flood victims. Donate now before the appeal
closes: vinnies-appeal.com/donate"`) scores `safe 0` in AU today.

**Acceptance criteria:** the first lure should reach `likely_scam` once
a donation-specific signal compounds with the existing urgency+link
score; the second should reach at least `suspicious` on the
donation-ask wording alone, without needing a brand name.

**FP note, measured:** `checkSms("Thank you for your $50 donation to
the Red Cross. Your tax receipt has been emailed to you.")` → `safe 0`;
`checkSms("Reminder: your workplace giving donation of $20 will be
deducted from your pay this cycle, as usual.")` → `safe 0`. Neither
carries an unsolicited "donate now" imperative or a link, so neither
should move under the proposed gate.

### AU-1 — measured before/after

Before (no entry): `checkSms("Red Cross urgently needs your Christmas
donation to help flood victims. Please donate now:
https://redcross-giving-au.com", undefined, "AU")` → `suspicious 25`.
After (local-copy edit, reverted before commit): `likely_scam 45` — the
existing brand-mention mechanism adds the new brand credit (+20) to the
urgency hit (+10) and the link (+15).

**Acceptance criteria:** the lure above should reach `likely_scam`
once the names are added — met today by the brand-mention mechanism
alone, ahead of BASE-2 shipping.

**FP note:** none of the five names collides with ordinary English or
Australian commercial usage; all are listed as multi-word phrases, so
no boundary-matching concern applies. Re-measured with the names added
(local-copy test, reverted before commit): a donation receipt
(`"Thank you for your $50 donation to the Red Cross. Your tax receipt
has been emailed to you."`), a Red Cross Lifeblood blood-donation
appointment reminder, a Vinnies clothing-drop-off thank-you and a
Salvation Army Red Shield door-knock thank-you all stay `safe 0` — the
brand-mention mechanism only corroborates an existing deferred urgency
or link signal, it does not score a bare brand name alone.

### US-1 — measured before/after

Before: `checkSms("This is the Social Security Administration. Your
benefits are under review. Continue this conversation on WhatsApp at
+1-202-555-0199 to avoid suspension.", undefined, "US")` → `safe 0`
(the SSA authority mention defers for corroboration and, with no link
and no other signal present, finds none). After (local-copy edit,
reverted before commit): `likely_scam 55` (the deferred authority hit
settles at full, undiscounted weight — +25 — against the new
messaging-app-pivot flag, +30).

**Acceptance criteria:** the lure above should reach `likely_scam` once
the flag is set, matching the AU/GB/IE mechanism exactly.

**FP note:** mirrors the existing AU/GB/IE flags; no new string is
added to any matched list, only the flag field and its copy.

### IT-1 — measured before/after

Before: `checkSms("BancoPosta: il tuo conto e stato sospeso. Verifica
qui: https://bancoposta-login-sicuro-verifica.tk", undefined, "IT")` →
`suspicious 35` (link + suspicious-TLD signals only; no authority
credit). After (local-copy edit, reverted before commit):
`likely_scam 60` (the new authority-mention credit, +25, undiscounted,
on top of the existing link signals).

A link-free, Italian-language-only version of the same lure
(`"Poste Italiane: il tuo conto e stato sospeso. Verifica subito:
poste-italiane-verifica.com"` with no scheme) stays at `unknown 0`
whether or not `"bancoposta"` is added — this is `it.ts`'s documented,
pre-existing structural limit (the pack's own header: "Italian scam
messaging is in Italian... this pack contributes on the positive side
only"), confirmed by testing that the already-shipped `"poste
italiane"` entry behaves identically on the same shape of message. The
proposal's measurable benefit is specifically in the common case where
the lure also carries a link, which is the shape CERT-AgID's own
advisory describes (a button linking to a fake BancoPosta login page).

**Acceptance criteria:** a link-bearing BancoPosta lure should reach
`likely_scam`, as measured above.

**FP note:** `"bancoposta"` is not a standalone Italian word and has no
collision with ordinary Italian vocabulary.

### KE-1 — measured before/after

Before: `checkSms("Safaricom: Your Fuliza limit has been increased to
KES 50,000. Dial *234# or click here to confirm your new limit:
https://safaricom-fuliza-update.com", undefined, "KE")` →
`suspicious 25` (urgency "click here" + link only). After (local-copy
edit, reverted before commit): `likely_scam 45` (the new brand-mention
credit, +20, added to the existing signals).

**Acceptance criteria:** the lure above should reach `likely_scam` once
the names are seeded.

**FP note:** all four names are distinctive brand/product names with no
Swahili or English dictionary collision; listed in `substring`, not
`word`, since none is short enough to need boundary protection.

## Pack-interface notes

No proposal this cycle needs a field `types.ts` doesn't already have.
`authorityMessagingAppFlag` (US-1) and `brandMentions`/
`authorityMentions` (AU-1, IT-1, KE-1) are all existing optional fields
simply left unset or empty in their packs. BASE-1 and BASE-2 are new
entries in the existing `SignalDef`/`KeywordSignalDef` registry shape
used by every other composite in `signals/` — no interface change.

## Region demand signal

Not measured this cycle.

## Region coverage

| Region | Depth | Notes |
|---|---|---|
| AU | deep | 1 new proposal (AU-1, charity brands); scratchie, toll, quishing, ASIC eToro, payment-redirection all re-checked and already covered |
| GB | deep | Quiet locally; corroborates BASE-2 (charity) alongside AU |
| US | deep | 1 new proposal (US-1, messaging-app flag) |
| NZ | deep | Quiet — no new consumer-scam item dated this cycle |
| IE | deep | Quiet; IE-D8 still outstanding, seventh cycle |
| CA | light | Quiet; Desjardins holiday advisory already covered by existing coercion-script signals |
| IN | light | Reviewed; already covered by existing structural signals or out of text-scope, no new proposal |
| JP | light | Reviewed; already covered by existing structural signals or out of text-scope, no new proposal |
| IT | light | 1 new proposal (IT-1, BancoPosta) |
| KE | light | 1 new proposal (KE-1, Safaricom/Fuliza brand seeding) |
| NG | light | Sourcing evidence for BASE-1; no `ng.ts` change needed |
| AE, BR, DE, ES, FR, ID, KR, MX, NL, PH, PL, SE, SG, TH, VN, ZA | skipped | Not in this cycle's rotation |

## Lower-priority / watchlist items

- **IE D8 — Fixed Charge Notice exact SMS wording.** Still outstanding;
  seventh cycle running, unfiled (no source yet gives the exact live
  SMS text or a malicious domain/IOC to file responsibly).
- **AU — fake Ledger hardware-wallet letter (IDCARE, reported Jul
  2026).** Outside this cycle's window; no newer AU-dated source found
  on a fresh search this cycle, so it does not meet the standing-gap
  bar in the README and is not filed. Re-check next time IDCARE
  publishes.
- **GB/US network-layer SMS-blaster evasion.** Unchanged conclusion
  from 2026-12-06/2026-12-20: a delivery-mechanism story with no
  text-content signature to add.
- **AI-automated vishing kits (Balonx Sistema, GXC Team, AnonyMousKIT,
  ATHR).** Unchanged conclusion from prior cycles on voice-only
  mechanisms: architecturally out of scope for a text/URL/phone
  content analyser.
- **ID, KR** — still recommended for a native-language-source pass,
  per the 2026-12-06/12-13 roadmaps; not in this cycle's rotation.

## Sources

- ACNC, "'Tis the season': regulator urges donors to be alert to fake
  charity scams" (Dec 2026):
  <https://newshub.medianet.com.au/2026/12/tis-the-season-regulator-urges-donors-to-be-alert-to-fake-charity-scams/185937/>.
- SBS, "Christmas is coming and so are the charity scams" (Dec 2026):
  <https://www.sbs.com.au/news/podcast-episode/christmas-is-coming-and-so-are-the-charity-scams/jdhj2td4a>.
- Cyber Daily, "ACNC warns Australians to beware of fake charity scams
  ahead of Christmas":
  <https://www.cyberdaily.au/security/14562-acnc-warns-australians-to-beware-of-fake-charity-scams-ahead-of-christmas>.
- gov.uk, "Donate your money to charities not criminals this Christmas":
  <https://www.gov.uk/government/news/donate-your-money-to-charities-not-criminals-this-christmas>.
- Report Fraud (UK), "Charity donation fraud":
  <https://www.reportfraud.police.uk/charity-donation-fraud/>.
- Friends Against Scams, "The 12 Scams of Christmas":
  <https://www.friendsagainstscams.org.uk/the-12-scams-of-christmas>.
- Social Security Administration, "Is That A Call From The
  Government—Or A Scammer?" (1 Nov 2026):
  <https://www.ssa.gov/news/en/mip/2026-11-01-e.html>.
- Cybersecurity360, BancoPosta-themed smishing analysis (CERT-AgID,
  10 Dec 2026 wave):
  <https://www.cybersecurity360.it/nuove-minacce/smishing-a-tema-poste-italiane-i-dettagli-e-come-difendersi/>.
- SmartWorld.it, BancoPosta/Poste Italiane PEC phishing wave (CERT-AgID):
  <https://www.smartworld.it/news/phishing-pec-bancoposta-poste-italiane-cert-agid.html>.
- Standard Media (Kenya), mobile-money fraud losses, Jan–Nov 2026:
  <https://www.standardmedia.co.ke/business/article/2001563125/banks-lose-sh19bn-to-fraud-as-mobile-money-scams-rise>.
- K24 Digital, "Safaricom lists fake Fuliza limit messages among top
  scams targeting M-Pesa users":
  <https://k24.digital/lifestyle/money/safaricom-lists-fake-fuliza-limit-messages-among-top-scams-targeting-m-pesa-users/amp>.
- TechCabal, "How M-Pesa's new number masking feature could stop
  thousands of scams" (Mar 2026):
  <https://techcabal.com/2026/03/02/m-pesa-simple-fix-stop-scams/>.
- Nairametrics, "EFCC disowns viral recruitment update, warns
  applicants against fraudsters" (30 Nov 2026):
  <https://nairametrics.com/2026/11/30/efcc-disowns-viral-recruitment-update-warns-applicants-against-fraudsters/>.
- The Nigeria Lawyer, "EFCC recruitment is absolutely free — commission
  warns Nigerians against fake employment emails demanding ₦3,354":
  <https://thenigerialawyer.com/efcc-recruitment-is-absolutely-free-commission-warns-nigerians-against-fake-employment-emails-demanding-₦3354/>.
- AllAfrica, EFCC fake-recruitment-update warning (30 Nov 2026):
  <https://allafrica.com/stories/202611300121.html>.
- Fortune, "FTC data confirms job offer text scams more common now"
  (17 Nov 2025 — standing-trend corroboration, not this cycle's primary
  evidence):
  <https://fortune.com/2025/11/17/ftc-data-confirms-job-offer-text-scams-more-common-now/>.
- FlexJobs, "30 Job Scams to Watch for in 2026":
  <https://www.flexjobs.com/blog/post/job-scam-report/>.
- Kelly Services, "SPOTLIGHT: Job Scams in the Age of AI":
  <https://docs.kellyservices.com/story/need-to-know-briefing-6-8-2026/page/5>.
- Desjardins / Canadian Anti-Fraud Centre, holiday impersonation-fraud
  advisory (9 Dec 2026):
  <https://www.insurancebusinessmag.com/ca/news/breaking-news/holiday-fraud-warning-lands-as-canadian-scam-losses-mount-600806.aspx>.
- NPA Japan, provisional end-November 2026 "特殊詐欺" (specialised
  fraud) statistics (24 Dec 2026):
  <https://www.npa.go.jp/bureau/safetylife/sos47/new-topics/261224/01.html>.
- Zenginkyo (Japanese Bankers Association), malware/phishing notice
  (21 Dec 2026): <https://www.zenginkyo.or.jp/topic/detail/nid/22236/>.
- Supreme Court of India / Bar and Bench, digital-arrest directions to
  the RBI (Aug–Oct 2026):
  <https://www.barandbench.com/news/supreme-court-issues-directions-to-curb-digital-arrest-scams-asks-rbi-to-frame-sop-on-mule-accounts>.
- Group-IB / KnowBe4 / Okta, AI-automated vishing kit reporting
  (Balonx Sistema, GXC Team, ATHR — Sep–Oct 2026, cited for
  cross-region context, not a new finding):
  <https://blog.knowbe4.com/new-phishing-kit-uses-ai-to-fully-automate-vishing-attacks>;
  <https://www.okta.com/en-au/blog/threat-intelligence/tycoon_2fa_phishing_actors_scatter/>.

## Issues opened

Checked for duplicates first (`gh api search/issues`) — no open issue matched; one closed,
unrelated issue (#273, "BASE — money mule recruitment phrases") shares
the word "recruitment" but is a different tactic. All four HIGH-priority
proposals were filed, one issue each:

| Proposal | Issue |
|---|---|
| BASE-1 — advance-fee job/recruitment scam | [#652](https://github.com/alekslinde/veriguard/issues/652) |
| BASE-2 — fake charity / disaster-appeal donation lure | [#653](https://github.com/alekslinde/veriguard/issues/653) |
| AU-1 — fake-charity Christmas appeals | [#654](https://github.com/alekslinde/veriguard/issues/654) |
| US-1 — SSA/government WhatsApp-pivot impersonation | [#655](https://github.com/alekslinde/veriguard/issues/655) |

The two MEDIUM-priority proposals (IT-1, KE-1) are not filed as issues
this cycle, per the HIGH-only filing convention — they remain in the
proposals table above for a future cycle or direct implementation to
pick up.

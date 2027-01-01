# Weekly threat-intel roadmap — 2026-11-29

## Status — as at 2027-01-02

"Shipped" means the named brand, field or file is present in the tree; scoring was not re-run.

| Proposal | Issue | Shipped in | Merged | Status |
|---|---|---|---|---|
| AU-1 — deepfake investment endorsements | #547 | #580 | 2026-12-13 | ✅ Shipped |
| AU-2 — EasyPark smishing | #548 | #556 | 2026-12-02 | ✅ Shipped |
| AU-3 — AI-cloned retailer storefronts | — | #577 | 2026-12-13 | ✅ Shipped |
| AU-4 — E-ZPass equivalent (no change proposed) | — | — | — | — n/a |
| GB-1 — Martin Lewis endorsements | — | — | — | ⬜ Not shipped |
| US-1 — E-ZPass "overdue balance" | — | — | — | ⬜ Not shipped |
| ENGINE-D1 — help-desk vishing SSO domains | — | #620 | 2026-12-23 | ✅ Shipped (narrower) |
| BASE-1 — workplace-BEC secrecy phrases | #549 | #556 | 2026-12-02 | ✅ Shipped |
| BASE-2 — `share.google` redirect | — | #617 | 2026-12-23 | ✅ Shipped |
| BASE-3 — `.qpon` / `.help` TLDs | #550 | #555 | 2026-12-01 | ✅ Shipped |
| DE-1 — bank/fintech brands | — | — | — | ⬜ Not shipped |
| DE-2 — ELSTER tax notice | — | — | — | Partly: `elster` only |
| FR-1 — carrier brands | — | — | — | Partly: `la poste` only |
| FR-2 — DGFiP quishing | — | — | — | Partly: `dgfip` only |
| ES-1 — DGT fake fine | — | — | — | Partly: `dgt` present; fine phrase not verified |
| IT-1 — SEND/PagoPA fine | — | — | — | ⬜ Not shipped |
| NL-1 — fake-invoice brands | — | — | — | ⬜ Not shipped |
| SE-1 — Trafikpolisen fine | — | #617 | 2026-12-23 | ✅ Shipped |
| PL-1 — PKO BP phishing | — | — | — | ⬜ Not shipped |
| VN-1 — VNeID site | — | — | — | — Already in the tree before this sweep |
| SG-1 — Simba telco | — | — | — | ⬜ Not shipped |
| NG-1 — NCC registration portal | — | — | — | ⬜ Not shipped |

ENGINE-D1 covers setup-word sign-in domains, not the `<org>sso.com` or `<org>internal.com` shapes.

Research-only cycle. Nothing in this file has been implemented — every proposal
below is a recommendation for a human to pick up (or for the issues filed from
it, see *Issues opened*).

## Step 1 — live orientation (verify-before-propose)

`ls packages/detect/src/regions/*.ts | wc -l` → **32 files**. Four are not
region packs: `base.ts` (universal signals), `types.ts` (the pack interface),
`index.ts` (`getRegionPack` + merge-over-base), and `languageCoverage.ts` (a
derived language-coverage helper, not detection data). The remaining 28 are
pack definitions: 27 national packs plus `rest-of-world.ts` (the `ZZ`
base-only fallback) — consistent with the 27 real codes + `ZZ` in
`RegionCode` (`types.ts`).

`grep -H 'coverage:' packages/detect/src/regions/*.ts` →

- **full (5):** AU, GB, US, NZ, IE
- **partial (1):** CA
- **minimal (21):** AE, BR, DE, ES, FR, ID, IN, IT, JP, KE, KR, MX, NG, NL, PH, PL, SE, SG, TH, VN, ZA
- **none (1):** ZZ (`rest-of-world.ts`, the base-only fallback)

5 + 1 + 21 + 1 = 28, matching the pack count above.

**Methodology note:** prior roadmaps rotated research across roughly five
minimal packs per cycle, resuming where the last cycle left off (see
`scripts/check-research-freshness.ts`). This cycle instead gave every one of
the 21 minimal packs a light pass (a couple of searches each) plus CA, so the
research effort scaled to the full set of non-full-coverage packs rather than
a rotating subset. Treat this as a one-off broad sweep, not a new standing
policy — a future cycle should return to the rotating approach.

**Carried-forward proposals, checked against live code before writing
anything below:** several detection improvements proposed in earlier
roadmaps are already implemented and are not re-proposed here: the
"$2,000 tariff rebate" SMS lure in `us.ts` (`"tariff rebate"`/`"tariff
dividend"`), the fake "Provincial Court" traffic-summons text in `ca.ts`
(`"provincial court"`, `"traffic summons"`), NCSC self-impersonation plus a
WhatsApp-redirect flag in `gb.ts` (`authorityMessagingAppFlag`), the
property-settlement/conveyancing BEC composite in `scamDetector.ts`
(`addSettlementRedirectSignals`), the "bonus payment" cost-of-living clickbait
and the named fraudulent platform "Yepbit" in `au.ts`. Two proposals remain
unshipped: a Garda/Fixed Charge Notice no-link-sender gap in `ie.ts` (no
"fixed charge" text found — still outstanding, see Watchlist, "IE D8"), and a
fake-news/deepfake investment-endorsement pattern for named Australian public
figures in `au.ts` (no "as seen on"/deepfake-endorsement signal found —
promoted this cycle below with fresh ASIC evidence, since it was never
shipped or filed as an issue). A further six proposals from the most recent
prior cycle — a crypto-wallet "mandatory update" phishing composite, the
`.garden` TLD, two named fraudulent AU trading platforms (QUFC Exchange and
Loxaris), a US fake traffic-citation/hearing smishing pattern, and a second,
narrower IE Fixed Charge Notice smishing proposal — are also still
unimplemented in the engine; none of them is re-proposed here.

---

## Executive summary

Top 5 by impact × ease, each tagged with its target pack/file:

| Rank | Proposal | Target | Why |
|---|---|---|---|
| 1 | **AU — fake-news/deepfake public-figure investment endorsement** | `regions/types.ts` (new field) + `scamDetector.ts` (composite) + `regions/au.ts` | Closes the long-outstanding, never-filed AU-D1 item from 2026-11-08 with much stronger evidence: ASIC's own Nov 2026 releases name 11 real Australians deepfaked in fabricated endorsements, tie $7.4M in losses to the five most-impersonated, and report 19,400+ FY26 takedowns (+182% YoY) |
| 2 | **AU — EasyPark + AI-cloned-retailer brand additions** | `regions/au.ts` (`brandMentions`, `typosquatBrands`) | Two concrete, named, bank/retailer-sourced gaps (CommBank's own alert page; Akamai/CommBank Black Friday research) — trivial list additions, high seasonal relevance |
| 3 | **BASE — add `.qpon` and `.help` to `SUSPICIOUS_TLDS`** | `regions/base.ts` | Interisle's *Cybercrime Supply Chain 2026* report ranks both as the highest per-capita abuse scores among TLDs not already listed — one-line change, benefits every region |
| 4 | **DE — bank-impersonation wave + ELSTER tax-refund phishing** | `regions/de.ts` (`brandMentions`, `authorityMentions`) | `de.ts` currently has zero brand knowledge (minimal tier); Verbraucherzentrale's own Phishing-Radar logged six distinct bank/fintech impersonations in one week (20-27 Nov), plus a separate dated ELSTER fake-tax-notice wave |
| 5 | **BASE — secrecy/confidentiality phrases added to `SCAM_COACHING_PHRASES`** | `regions/base.ts` | A $129M DOJ-indicted scheme (unsealed 5 Nov 2026) used AI voice/video CEO-clone calls plus fake "outside counsel" instructing victims to keep the wire transfer secret — a workplace-BEC variant of the existing "don't tell your bank" family, country-independent by construction |

**Region demand:** not measurable this cycle — see *Region demand signal*,
below.

Many more findings and smaller proposals are below; these five are not the
only real findings, just the top-ranked ones. AU proposals are capped at 6
and every other region at 4, to keep a busy week from burying the roadmap;
several regions yielded fewer because the week was genuinely quiet for them
(see per-region sections).

---

## Threats by region

### Australia (`full`) — deep

1. **Deepfake/fake-news investment-endorsement escalation.** ASIC media
   releases 26-157MR and 26-195MR (exact day/month not shown on either page;
   both are FY26 releases sitting in ASIC's numbering sequence between
   26-122MR and the confirmed-12-Nov-2026 26-285MR, so most plausibly Sept-Nov
   2026) describe AI-fabricated video "endorsements" from eleven named
   Australians — Anthony Albanese, Tom Piotrowski, Alan Kohler, Stephen
   Koukoulas, Jacqui Lambie, Angus Taylor, Dick Smith, Gina Rinehart, Alan
   Oster, Pauline Hanson, John Laws — built into whole fake-news ecosystems
   (fabricated articles, fake reviews, deepfake video), funnelling victims via
   social-media ads into WhatsApp/Telegram "investor" groups before a
   pump-and-dump. $7.4M in losses tied to the most-impersonated figures;
   19,400+ scams removed in FY26 (+182% YoY).
   Sources: [ASIC 26-195MR](https://www.asic.gov.au/about-asic/news-centre/find-a-media-release/2026-releases/26-195mr-asic-warns-scammers-are-using-ai-to-spin-vast-webs-of-deception), [ASIC 26-157MR](https://www.asic.gov.au/about-asic/news-centre/find-a-media-release/2026-releases/26-157mr-asic-warning-pump-and-dump-scammers-intensify-use-of-fake-celebrity-endorsements).
2. **EasyPark parking-fee smishing chaining into a fake NetBank page.**
   CommBank's own "latest scams and security alerts" page (Nov 2026 entries):
   SMS claims a parking-payment problem, some sent from overseas numbers or
   via iMessage, links to a fake EasyPark site that harvests
   personal/vehicle/card details and can chain into a cloned NetBank logon
   page. Genuine EasyPark messages self-identify as "EasyPark ANZ" and never
   ask for security codes or transfers.
   Source: [CommBank security alerts](https://www.commbank.com.au/support/security/latest-scams-and-security-alerts.html).
3. **AI-cloned retail storefronts naming specific AU brands for Black
   Friday.** Akamai research (17 Nov 2026) and CommBank's own 16 Nov 2026
   article name **JB Hi-Fi, Harris Farm, IKEA and Aldi** as cloned by
   generative-AI storefronts with fabricated reviews/photos, working fake
   "support chat," and API-level account-probing against real retailers as a
   precursor technique. Scamwatch separately logged 20,000+ scam-site
   takedowns in 2026 and issued its own Black Friday advisory.
   Sources: [IT Brief / Akamai](https://itbrief.com.au/story/akamai-warns-of-ai-scams-hitting-black-friday-shoppers), [CommBank](https://www.commbank.com.au/articles/newsroom/2026/11/online-shopping-scams-fake-websites.html), [Scamwatch/ACCC](https://www.scamwatch.gov.au/about-us/news-and-alerts/shopping-for-online-bargains-this-black-friday-weekend-make-sure-its-the-real-deal).
4. **Opportunistic fake-Microsoft-support scam exploiting the real 13 Nov
   2026 M365 outage.** Multiple AU banks (CommBank, ING) issued coordinated
   warnings the same week that scammers would pose as Microsoft/IT support
   during and after the outage, pushing remote-access installs or payment —
   and explicitly warned the risk would persist after the outage itself
   resolved.
   Source: [The New Daily, 16 Nov 2026](https://www.thenewdaily.com.au/themoneyedition/ai-and-technology/2026/11/16/hang-up-on-fake-microsoft-callers-banks-warn-australians).
5. NAB's rotating subject-line smishing/phishing wave continued with new
   themes this cycle — "Account Payment Notice," "Unfamiliar charge on your
   card," and a thin "vehicle financing transfer" SMS (NAB security alerts
   page, Oct-Nov 2026 entries) — largely already caught by existing generic
   urgency/request-word signals; not separately proposed below.
6. CommBank also flagged NFC/"scan your card" account-takeover and
   Google-Meet staff-impersonation vishing this cycle (same alerts page,
   Oct 2026) — both are voice/video-channel social engineering with no
   reliable text-level signal, so neither is proposed as a rule; see
   Watchlist.
7. Several leads turned up nothing new: myGov/Centrelink SMS (only an
   Oct 2026 "bonus payment" restatement of an already-shipped signal),
   PayID, superannuation/SMSF, Qantas loyalty points (most recent dated
   reporting: Feb 2026), and Linkt/toll smishing (continuation of an
   existing campaign, not an evolution).

### United Kingdom (`full`) — light, one finding

1. **FCA clone-firm wave, 12 warnings in roughly one week (28 Oct-12 Nov
   2026).** Named clones this window: `shardcreditpartners.uk`,
   `Client.octopus-firm.com`, "LW Management," "Northern Index," a clone of
   First Spear Capital, plus eight further unauthorised-operator names (Apex
   Asset Growth, Mobile Savings Plan, TRADE FLOW, Assets Explore, Hedgemark
   Securities LLC, CMLC Ltd, Prime Yield Assets, Global Pip Markets). Not
   proposed as a keyword rule — clone-firm names rotate weekly and would be
   stale within days; flagged for awareness only. Reached only via a
   secondary aggregator (fastbull.com, malwaretips.com), not the live FCA
   Warning List directly — spot-check before citing further.
   Sources: [fastbull.com](https://www.fastbull.com/brokersview/news/fca12warningsfourclonesoctober28november22026-328118), [malwaretips.com](https://malwaretips.com/blogs/?p=445416).
2. Deepfake impersonation of financial journalist **Martin Lewis** in
   investment-scam ads is a recurring template (Netcraft's ongoing "Who Gets
   Deepfaked" research, most recently logged 12 Nov 2026) — the same
   AU-1 pattern with a different named figure. Proposed below as GB's
   contribution to the shared composite rather than a separate rule.
3. Ofcom opened investigations into (24 Sep 2026) and fined £437,500 (21 Oct
   2026) telecoms providers for failing to prevent scam-number misuse —
   regulatory/infrastructure news, not a consumer-facing tactic; no rule
   proposed.
4. Festive parcel-fee "spray and pay" smishing and AI-assisted
   HMRC Self Assessment phishing were both reconfirmed as recurring, with no
   new IOC or lure text dated to this window — already covered by existing
   parcel/urgency signals.

### United States (`full`) — light

1. **Fake E-ZPass "overdue balance" email — channel shift from SMS to
   email, with a specific sender domain.** Fox News, 16 Nov 2026: subject
   "Your E-ZPass Account Has an Overdue Balance," sender display name
   "E-ZPass Violations Dept #276797," sender/reply-to domain
   `cashcoma.cooljz.com`, spoofed-from address `noreply@ezpassviolations.com`,
   citing a real but misapplied federal regulation ("23 CFR Part 940") and a
   "$100 per violation" threat. **Largely already covered** — `us.ts`
   already lists `"e-zpass"`/`"ezpass"` in `URGENCY_TOLL` and
   `authorityMentions` (L24-28, L252-254, L363-364), so this lure already
   scores. The one new element worth a small addition is the specific
   spoofed domain/invented-regulation-citation pattern; low priority (see
   table).
   Source: [Fox News](https://www.foxnews.com/tech/fake-ezpass-email-threatens-100-fine-unpaid-toll).
2. ABA campaign (13 Oct 2026) describes real-caller-ID-spoofed bank calls
   following a fake fraud-alert text, instructing victims to disregard the
   genuine fraud warning they may also receive and move money via Zelle.
   The call-based "ignore your bank's real warning" instruction is new, but
   is call-channel and has no independent text-level IOC beyond the
   fake-fraud-alert SMS itself, which already scores on existing urgency
   signals.
3. FTC-impersonation vishing (2 Nov 2026) and FBI/CISA midterm-election
   phishing warnings (23 Oct 2026) are both phone/voice-channel or
   thematic-only, with no new text-detectable pattern.

### New Zealand (`full`) — quiet, no new finding

NZ's Fraud Awareness Week (15-21 Nov 2026) produced several dated
statistics releases (GASA/Netsafe *State of Scams* report, MBIE online-
shopping alert, FMA investment-scam guidance) and two local incident reports
(a hospitality group-booking scam, a tradesman-impersonation arrest), but
nothing with a concrete new lure pattern, brand, or IOC distinct from
existing coverage. No proposal this cycle.

### Ireland (`full`) — quiet, no new finding

Revenue reissued its fraudulent-communications warning on 16 Nov 2026,
newly flagging audit-themed phishing emails specifically — but with no new
wording or IOC beyond "Revenue never asks for financial information by
phone/email/SMS," which is already covered. IE D8 (the Fixed Charge Notice
exact-phrasing gap) remains open for a fifth cycle — see Watchlist.

### Canada (`partial`) — light, one engine-routed finding

1. **Help-desk "passkey migration" vishing-to-phishing chain targeting
   legal/financial-sector orgs.** Canadian Centre for Cyber Security Alert
   AV26-028 (28 Oct 2026): callers impersonate internal IT/help-desk staff
   claiming an urgent passkey/MFA re-enrollment is needed, then relay
   credentials through AiTM pages on domains shaped like
   `<org-name>.onetimesso[.]com`, `<org-name>.registermymfa[.]com`,
   `<org-name>sso[.]com`, `<org-name>internal[.]com`. **Routed to the engine,
   not `ca.ts`**: the tactic (fake internal-SSO domain following an
   IT-helpdesk vishing call) is country-independent — any org anywhere can be
   targeted — so per the routing rule this belongs as a region-agnostic
   heuristic in `scamDetector.ts`, not a Canadian pack entry, even though
   Canada's CCCS happened to publish it first. See the Proposed table (row
   "ENGINE-D1") and the false-positive caveat there — this is explicitly a
   proposal needing careful scoping, not a drop-in list addition.
   Source: [cyber.gc.ca AV26-028](https://cyber.gc.ca/en/alerts-advisories/al26-028-ongoing-help-desk-voice-phishing-campaign-targeting-canadian-organizations).
2. A nationwide wave of spoofed-RCMP-caller-ID calls (multiple detachment
   releases, Nov 2026) and the recurring CAFC/bank-investigator "recovery"
   impersonation are both either voice-only (no text IOC) or already covered
   by the existing recovery-fraud reward-word group — no new proposal.
3. The French-language gap that holds `ca.ts` at `partial` remains
   unresolved — searched again this cycle, nothing concrete surfaced. Carried
   on the Watchlist for a fifth time.

### Minimal-coverage regions touched this cycle (all 21)

This cycle researched every minimal pack rather than a 5-region rotation
(see the orientation note above on why). Ordered roughly by strength of
finding.

**Germany (DE).** Verbraucherzentrale's own Phishing-Radar logged a
coordinated bank/fintech-impersonation wave, 20-27 Nov 2026, naming **DKB,
Consorsbank, Advanzia, PayPal, Commerzbank, Volksbank** — each with a
short-deadline account-lockout threat. Separately, a dated ELSTER
fake-tax-notice wave (Techbook, 19 Nov 2026; Verbraucherzentrale Hamburg;
Berlin.de) harvests ELSTER logins plus card data via a fake "2025/2026
Steuerbescheid" email. `de.ts` currently has zero brand/authority coverage
beyond the bare minimum. Sources: [Verbraucherzentrale Phishing-Radar](https://www.verbraucherzentrale.de/phishing-radar), [Techbook](https://www.techbook.de) (ELSTER wave, 19 Nov 2026).

**France (FR).** Two distinct, well-sourced findings: (1) a physical-mail
"quishing" letter impersonating DGFiP, citing the real DAC8 crypto-reporting
directive and a QR code to a fake "actifs numériques" portal — deliberately
on paper to dodge email/SMS filters, and apparently targeted using addresses
from the Jan-2026 Colis Privé breach (Clubic, 4 Sep 2026); (2) AI-generated,
personalised-photo parcel smishing naming **La Poste, Colissimo, Chronopost,
DPD, UPS and Mondial Relay**, now the subject of an official Ministry of
Economy advisory (14 Sep 2026) and a Cybermalveillance.gouv.fr fiche (26 Aug
2026). Sources: [Clubic](https://www.clubic.com/actualite-628261-un-faux-et-presque-parfait-courrier-papier-de-la-dgfip-exploite-la-fuite-de-colis-prive-pour-faire-des-victimes.html), [Selectra](https://selectra.info/telecom/actualites/marche/faux-sms-livraison-photo-colis-ia).

**Spain (ES).** INCIBE-2026-666 (28 Sep 2026, rated "Alta"): coordinated
email+SMS impersonating the DGT (traffic authority) with an escalating
fake-fine flow and a card-payment form. A second, platform-abuse finding
(INCIBE-2026-764, 21 Oct 2026) — a "vote for my child" WhatsApp message that
walks the victim through WhatsApp's own "link a device" feature to hand over
account control — is novel and well-sourced but single-source and
structurally complex (abuses a legitimate platform feature rather than
naming a brand); carried to the Watchlist rather than proposed as a rule this
cycle. Sources: [INCIBE-2026-666](https://www.incibe.es/ciudadania/avisos/correos-y-sms-suplantan-la-dgt-para-robar-tus-datos-con-falsas-multas), [INCIBE-2026-764](https://www.incibe.es/ciudadania/avisos/un-falso-concurso-de-baile-permite-los-ciberdelincuentes-utilizar-tu-cuenta-de).

**Italy (IT).** CSIRT Italia alert AL01/261106/CSIRT-ITA (6 Nov 2026):
SMS impersonating SEND/PagoPA about a pending administrative fine, cloning
the institutional interface and demanding full card details. A recurring
wave (CERT-AgID logged 49 such campaigns in one week back in June 2026), but
this is the most recent dated reissue and SEND/PagoPA is not yet in `it.ts`.

**Netherlands (NL).** A multi-brand fake-invoice/deadline wave (iphoned.nl,
9 Nov 2026) named **Odido, DELA, Mondial Relay (NL) and Triodos Bank** in one
week, plus Ziggo flagged 26 Nov 2026. Separately, a BENU Apotheek
smishing-to-vishing chain (Fraudehelpdesk, 12 Nov 2026) is notable for
chaining a data-harvest SMS directly into a live follow-up vishing call via
a "fraud button" on the fake page — single-source and structurally novel,
carried to the Watchlist rather than proposed outright.

**Sweden (SE).** A fake "Trafikpolisen" (traffic police) unpaid-fine SMS
wave (Dagens PS, 12 Nov 2026; regional police, 9 Nov 2026) — police state
they never send fine notices by SMS/link, only by letter or Kivra.

**Poland (PL).** PKO Bank Polski's own security bulletins: a fake
"reactivate your security key" phishing email (2 Nov 2026) and a fake
Black-Week shop-ad wave cloning real retail brands (18 Nov 2026).

**Vietnam (VN).** A fake VNeID (national e-ID) verification site (17 Nov
2026) plus related "re-verify your VNeID/subscriber info" SMS pretexts
(13-14 Nov 2026) — reported via Vietnamese press (cafef.vn, lsvn.vn) citing
police warnings rather than a primary .gov.vn release, so treat as tier-2.
Also notable but not separately proposed: police warn some scammers now
call specifically to harvest voice samples for later AI-clone impersonation
calls (19 Nov 2026) — a VN-sourced instance of the same voice-clone
escalation seen globally.

**Singapore (SG).** Two SPF advisories: malware-via-social-media-ads using
APK sideloading disguised as senior-focused programme registration (20 Oct
2026, ≥62 cases/S$989k since April), and scammers impersonating telco
**Simba** plus government officials (29 Oct 2026, S$1.3M lost in October
alone). The APK-sideloading mechanic is largely already caught by existing
"download software"/"install software" request-word signals; the Simba
brand name is not yet in `sg.ts`.

**Nigeria (NG).** NCC advisory (13 Nov 2026): phishing sites/emails/texts
impersonating the NCC's own Device Registration Portal, with lookalike URLs
threatening device blocking. `ng.ts` doesn't yet name the NCC Device
Registration Portal specifically.

**Mexico (MX) — quiet.** The one Nov-dated item found is CONDUSEF's "Buen
Fin" (Mexico's Black-Friday-equivalent) advisory about fake pages/messages
impersonating the SAT (verified 12 Nov 2026) — but SAT is already an
authority mention in `mx.ts` (confirmed shipped via issue #496), so this is
a seasonal restatement, not a gap.

**Brazil (BR) — quiet.** No Nov-2026-dated advisory found from Banco
Central, Febraban or Serasa; the most recent dated item (Jul 2026,
"golpe da falsa central telefônica") is a continuation of an existing
fake-call-centre/TOAD pattern already covered conceptually by the
callback-brand composite.

**South Africa (ZA) — quiet.** SAPS-impersonation-via-WhatsApp/video-call
extortion and a general "AI scam surge tied to festive shopping" framing
were the most current items, both undated to a specific November release.

**Kenya (KE) — quiet.** DCI advisories this window target mobile-money
*agents* (not end users) and restate generic dating/job-scam guidance — no
new consumer-facing text/email IOC.

**Japan (JP) — quiet.** An NPA cyber-police newsletter item on
leaked-credential follow-up phishing (~Oct 2026) and a Shinjuku City
advisory (5 Nov 2026) on fake-police vishing pivoting to a LINE video call
are the most current; neither yields a safe new keyword beyond what
"police"/generic urgency signals already catch.

**South Korea (KR) — quiet, sources unconfirmed.** The most-repeated claims
(year-end delivery/customs smishing, NTS tax-settlement impersonation) could
not be traced to an official KISA/police release in this pass — flagged as
needing a direct kisa.or.kr check rather than used as evidence.

**Thailand (TH) — quiet.** No Royal Thai Police/Bank of Thailand release
specifically dated November 2026 was found; the standing baseline (banks and
now all government agencies barred from sending links in SMS/email) is
unchanged.

**Philippines (PH) — quiet.** Most recent confirmed material (BPI/BDO
thread-spoofed smishing, fake BSP-official solicitation) dates to July 2026;
nothing new confirmed for this window.

**Indonesia (ID) — quiet.** OJK's Nov 2026 releases are victim-pattern
statistics (part-time-job/"love scams," cheap-flight offers) and a new
anti-scam app launch — context, not a new attacker tactic.

**India (IN) — context only, not consumer-actionable.** I4C's 3 Nov 2026
advisory on "agentic AI"-driven bank/fintech API attacks is real and
significant, but it describes an infrastructure-level attack on banks'
own systems (exploiting unpatched servers, automated fund-disbursement
APIs) with no consumer-facing SMS/email/URL IOC — out of scope for this
app's detection surface.

**UAE (AE) — quiet, sources unconfirmed.** No UAE Central Bank or Dubai
Police release specifically dated November 2026 was found; most recent
dated item is a Aug 2026 fake visa/job-offer warning. Flagged as needing a
direct centralbank.ae/dubaipolice.gov.ae check.

### Cross-region / country-independent tactics

1. **AI voice/video CEO-clone fraud escalates into enterprise BEC with a
   fake-"outside counsel" secrecy script.** DOJ (SDNY) indictment unsealed
   5 Nov 2026: a scheme using live AI voice/video impersonation of a target
   company's own CEO, escalated by accomplices posing as outside attorneys
   at real, named global law firms, explicitly instructing the victim to
   keep the wire transfer secret from colleagues. $129M stolen from
   "thousands of" companies. No country or brand name is load-bearing — the
   signal is the pretext shape (CEO-clone call + fake-counsel follow-up +
   secrecy instruction + wire request), which fires identically anywhere.
   Source: [Help Net Security, 9 Nov 2026](https://www.helpnetsecurity.com/2026/11/09/deepfake-ceo-fraud-129-million-indictment/).
2. **Sneaky2FA PhaaS kit adds Google-infrastructure redirect-laundering.**
   Barracuda, 27 Nov 2026: this AiTM kit now routes initial links through
   `google.com/share.google?q=...` and sends via `smtp-relay.gmail.com` to
   borrow Google's domain reputation, auto-fills the victim's email
   (base64 in the URL fragment), and gates the fake Microsoft login behind a
   Cloudflare-Turnstile-lookalike bot check.
   Source: [Barracuda](https://blog.barracuda.com/2026/11/25/sneaky-2fa-evolves-phishing-tricks-security-checks).
3. **New high-abuse TLDs: `.qpon` and `.help`.** Interisle Consulting
   Group's *Cybercrime Supply Chain 2026* (20 Oct 2026): across 30M+ analysed
   attacks, new gTLDs are 52% of maliciously-registered domains; of names
   not already on this project's excluded list, `.qpon` and `.help` carry
   the highest per-capita Cybercrime Scores, attributed to very cheap
   registration.
   Source: [Domain Name Wire](https://domainnamewire.com/2026/10/20/report-cheap-domains-bulk-registrations-subdomains-favored-among-cybercriminals/).
4. **Deepfake celebrity-endorsement investment ads recur with swapped-in
   local figures.** Netcraft's ongoing research plus two fresh November
   instances (an Indian cabinet minister, 21 Nov 2026; UK journalist Martin
   Lewis, 12 Nov 2026) confirm the same ad-funnel template — paid
   social-media video ad of a recognisable face "endorsing" a crypto/trading
   platform — recurs with whichever locally-trusted figure maximises
   click-through. This is the same template as AU finding #1 above; the
   underlying composite should be engine-level with a per-region named-figure
   list (see Pack-interface notes).
   Sources: [Inside AI News](https://insideainews.com), [detectdeepfakes.com log](https://detectdeepfakes.com).
5. **TheMailer — LLM-personalising phishing-kit-as-a-service.** Varonis
   Threat Labs (mid/late Nov 2026): a commercial PhaaS kit whose "Inbox
   Loop" sends test emails, checks spam-folder placement via API, and has
   an LLM rewrite the lure per mail provider/language until it lands in the
   inbox. No published domains/hashes — a behavioural signature, not a
   keyword-rule candidate; noted for awareness only.
   Source: [Varonis](https://www.varonis.com/blog/themailer-ai-phishing-kit).
6. **EtherHiding — blockchain-hosted C2 for ClickFix infrastructure.**
   Netskope Threat Labs (just outside the strict window, 1-3 Sep 2026, but
   the most recent primary documentation): 5,400+ hacked sites read their
   next-stage payload address from a BNB Smart Chain/Polygon smart contract
   instead of a domain, defeating domain/IP takedowns. The front-end lure is
   still the already-covered ClickFix fake-CAPTCHA script — this is an
   infrastructure evasion behind existing coverage, not a new textual
   signal.
   Source: [BleepingComputer](https://www.bleepingcomputer.com/news/security/over-5-400-hacked-sites-serve-clickfix-payloads-stored-on-the-blockchain/).
7. Wallet-approval/permission-draining as the pig-butchering endgame
   (Chainalysis 2026 Crypto Crime Report) is already covered by existing
   `REQUEST_WORDS` entries ("connect wallet," "approve transaction," "wallet
   approval," "sign transaction") — no gap.
8. The Kali365→"Green Octopus" PhaaS instant-rebrand-after-takedown
   (SpyCloud, 3 Sep 2026, just outside the window) targets the same
   Microsoft device-code/OAuth flow `checkEmail` already detects — no new
   victim-facing IOC, since the kit's internal name is never shown to a
   victim.

---

## Proposed detection improvements

| # | Tactic | Proposed rule | Target | Region(s) | FP risk | Priority |
|---|---|---|---|---|---|---|
| AU-1 | Deepfake/fake-news investment endorsement (named public figures) | New composite: (named-figure match OR "as seen on <outlet>" phrase) AND (investment/crypto keyword OR `fakeInvestmentPlatforms` match OR WhatsApp/Telegram group-invite phrase) | `types.ts` (new `impersonatedPublicFigures?: string[]` field) + `scamDetector.ts` (composite) + `au.ts` (figure list) | AU (+ GB, see GB-1) | Low — full names are distinctive; gate on compounding with an investment/crypto signal | **HIGH** |
| AU-2 | EasyPark parking-fee smishing → fake NetBank | Add `"easypark"` to `brandMentions.substring` | `regions/au.ts` | AU | Low — distinctive compound word | **HIGH** |
| AU-3 | AI-cloned retailer storefronts (Black Friday) | Add `"jb hi-fi"`, `"harris farm"` to `typosquatBrands.substring`; `"aldi"`, `"ikea"` to `typosquatBrands.word` (short/dictionary-adjacent — boundary-matched) | `regions/au.ts` | AU | Low-medium — "aldi"/"ikea" need the `word` boundary match, not substring, to avoid incidental collisions | MEDIUM |
| AU-4 | E-ZPass-style channel-shift refinement (see US-1) | n/a — AU equivalent not found this cycle | — | — | — | — |
| GB-1 | Deepfake endorsement using Martin Lewis | Add `"martin lewis"` to `impersonatedPublicFigures` (same composite as AU-1) | `regions/gb.ts` | GB | Low | MEDIUM |
| US-1 | Fake E-ZPass email — spoofed domain + invented regulation citation | Minor: add `"overdue balance"` to `URGENCY_TOLL`, or a narrow "cites a federal/state regulation number alongside a fine threat" signal | `regions/us.ts` | US | Low, but narrow/one-off — `"e-zpass"` already fires on this exact lure, so this is a refinement, not a gap | LOW |
| ENGINE-D1 | Help-desk vishing → fake internal-SSO domain (`<org>.onetimesso.com`, `<org>.registermymfa.com`, `<org>sso.com`, `<org>internal.com`) | Region-agnostic URL heuristic: hostname = organisation-name-looking label + auth-enrollment keyword (sso/mfa/passkey + register/activate/enroll), NOT on the org's own `trustedHostSuffixes` | `scamDetector.ts` (`checkUrl`) | All (CA-sourced, but the tactic is global) | **Medium-high** — SSO/portal naming is common in legitimate enterprise domains; needs careful scoping, flagged explicitly as needing design judgement, not a drop-in keyword list | MEDIUM |
| BASE-1 | Workplace-BEC secrecy instruction (CEO-clone + fake outside counsel) | Add `"keep this transaction confidential"`, `"do not discuss this transfer with colleagues"`, `"outside counsel will be in touch"` to `SCAM_COACHING_PHRASES` | `regions/base.ts` | All | Low — none of these phrases occur in ordinary transactional mail | **HIGH** |
| BASE-2 | Sneaky2FA Google-redirect laundering | Add `google.com` + `/share.google` path to the nested-URL/redirect-host check (alongside `lnkd.in`, `cdn.ampproject.org`) | `scamDetector.ts` (`REDIRECT_HOSTS` / `carriesNestedUrl`) | All | Low — `share.google` is a narrow, rarely-legitimate path shape | MEDIUM |
| BASE-3 | New high-abuse TLDs | Add `.qpon`, `.help` to `SUSPICIOUS_TLDS` | `regions/base.ts` | All | Low-medium — `.help` has some legitimate support-site use, consistent with the existing `.shop`/`.store` compound-scoring tier | **HIGH** |
| DE-1 | Bank/fintech impersonation wave (6 brands) | Add `"dkb"`, `"consorsbank"`, `"advanzia"`, `"paypal"`, `"commerzbank"`, `"volksbank"` to `brandMentions` | `regions/de.ts` | DE | Low | MEDIUM |
| DE-2 | ELSTER fake tax-notice phishing | Add `"elster"`, `"steuerbescheid"` to `authorityMentions` | `regions/de.ts` | DE | Low — "Steuerbescheid" is a formal term, rarely used casually | MEDIUM |
| FR-1 | Carrier/postal brand impersonation (parcel smishing) | Add `"la poste"`, `"colissimo"`, `"chronopost"`, `"dpd"`, `"mondial relay"` to `brandMentions` | `regions/fr.ts` | FR | Low | MEDIUM |
| FR-2 | DGFiP crypto-registration quishing | Add `"dgfip"`, `"actifs numériques"` to `authorityMentions` | `regions/fr.ts` | FR | Low | LOW |
| ES-1 | DGT fake-fine phishing | Add `"dgt"` (caution: 3 letters, likely needs `caseSensitiveAuthorities` treatment) + a fine-themed phrase to `authorityMentions` | `regions/es.ts` | ES | Medium — "DGT" is short, needs the caps-only matching convention other short acronyms use | MEDIUM |
| IT-1 | SEND/PagoPA fake-fine smishing | Add `"send"` (caution: ordinary word, must use `caseSensitiveAuthorities` or drop in favour of `"pagopa"` alone), `"pagopa"` to `authorityMentions`/`brandMentions` | `regions/it.ts` | IT | Medium — "SEND" collides with the English verb; recommend relying on "pagopa" as the primary entry | MEDIUM |
| NL-1 | Multi-brand fake-invoice wave | Add `"odido"`, `"dela"`, `"triodos"`, `"ziggo"` to `brandMentions` | `regions/nl.ts` | NL | Low | MEDIUM |
| SE-1 | Fake "Trafikpolisen" fine SMS | Add `"trafikpolisen"` to `authorityMentions` | `regions/se.ts` | SE | Low | LOW |
| PL-1 | PKO BP phishing + fake Black Week shops | Add `"pko bp"`, `"ipko"` to `brandMentions` | `regions/pl.ts` | PL | Low | LOW |
| VN-1 | Fake VNeID verification site | Add `"vneid"` to `authorityMentions` | `regions/vn.ts` | VN | Low | LOW |
| SG-1 | Simba telco impersonation | Add `"simba"` to `brandMentions.word` (short, dictionary-adjacent — use word boundary) | `regions/sg.ts` | SG | Medium — "Simba" collides with the common name/word; must be word-boundary matched and will still have some baseline FP rate | LOW |
| NG-1 | NCC Device Registration Portal phishing | Add `"ncc device registration"`/`"device registration portal"` to `authorityMentions` | `regions/ng.ts` | NG | Low | LOW |

AU: 3 firm proposals + 1 explicit non-finding row (6-cap not reached — the
week didn't produce 6 genuinely new, non-duplicate AU items). All other
regions are at or under the 4-per-region cap.

---

## Pack-interface notes

1. **No field exists for "named public figures impersonated in deepfake
   endorsements."** AU-1/GB-1 need a new optional `RegionDefinition` field
   (proposed: `impersonatedPublicFigures?: string[]`) plus a region-agnostic
   composite in `scamDetector.ts` that fires on a name match (or a generic
   "as seen on <outlet>" phrase) compounding with an investment/crypto
   signal. This is the same shape as `callbackBrands`/`cryptoExchanges` —
   base carries the mechanism, each region supplies its own names — but no
   such slot currently exists for people, only for organisations/brands.
2. **Open policy question, carried from prior cycles, still unresolved:**
   can a `minimal` pack ever carry a regulator-named-platform list (e.g.
   Kenya's CMA 15-platform list, Nigeria's WayvePay/Gvest)? Two independent
   data points now exist and no decision has been made either cycle. Not
   resolved here — flagging again so it doesn't silently drop.
3. The ENGINE-D1 help-desk/fake-SSO-domain heuristic (see table) has no
   existing representation in `checkUrl` — the closest analogue
   (`REDIRECT_HOSTS`, `SUSPICIOUS_HOSTING`) both key off a fixed known-host
   list, not a generic "organisation-name + auth-keyword" shape. Implementing
   it safely likely needs a new, narrowly-scoped regex class rather than a
   simple list addition — flagged as a design question for whoever picks
   this up, not a ready-to-ship rule.

---

## Region demand signal

`lib/reportStore.ts`'s `reports.region` column could not be queried this
cycle: no production database credentials are configured and no local
SQLite fallback file exists, so `lib/db.ts` has no reachable database. No
figures are estimated or inferred — this section is empty by necessity, same
as every prior cycle noted this limitation.

| Region | Checks | Resolved to `ZZ` (rest-of-world) |
|---|---|---|
| — | not measurable | not measurable |

---

## Region coverage

| Region | Depth | Notes |
|---|---|---|
| AU | deep | 4 findings, 3 proposals |
| GB | light | 1 proposal (shared composite), 1 non-actionable cluster (FCA clones) |
| US | light | 1 low-priority proposal; rest already covered or voice-channel |
| NZ | light | quiet — no new finding |
| IE | light | quiet — no new finding; IE D8 still open |
| CA | light | 1 engine-routed finding; French-language gap still open |
| DE | light | 2 proposals |
| FR | light | 2 proposals |
| ES | light | 1 proposal + 1 watchlist item |
| IT | light | 1 proposal |
| NL | light | 1 proposal + 1 watchlist item |
| SE | light | 1 proposal |
| PL | light | 1 proposal |
| VN | light | 1 proposal |
| SG | light | 1 proposal |
| NG | light | 1 proposal |
| MX | light | quiet — existing SAT coverage already applies |
| BR | light | quiet |
| ZA | light | quiet |
| KE | light | quiet |
| JP | light | quiet |
| KR | light | quiet, sources unconfirmed — needs direct kisa.or.kr check |
| TH | light | quiet |
| PH | light | quiet |
| ID | light | quiet |
| IN | light | one finding, not consumer-actionable (bank-API infrastructure attack) |
| AE | light | quiet, sources unconfirmed — needs direct primary-site check |

All 27 region codes plus the base/cross-region layer were touched this
cycle — a deviation from the rotating-5-minimal-regions convention of recent
roadmaps, done to give every non-full-coverage pack at least a light pass
this time rather than a fixed rotating subset. A future cycle should return
to rotation unless told otherwise.

---

## Watchlist — deferred or monitored

| Item | Status | Notes |
|---|---|---|
| IE D8 — Fixed Charge Notice exact SMS phrasing | **OUTSTANDING, unfiled** | Fifth cycle running; still no source quotes the literal lure text or an IOC |
| CA — French-language gap keeping `ca.ts` at `partial` | **MONITORING** | Searched again; nothing concrete surfaced, fifth cycle |
| ES — WhatsApp "link a device" dance-contest account takeover | **NEEDS CORROBORATION — new** | Single INCIBE source (2026-10-21); structurally novel (abuses a legitimate platform feature) but needs a second source before a composite is designed |
| NL — BENU Apotheek smishing-to-vishing "fraud button" chain | **NEEDS CORROBORATION — new** | Single Fraudehelpdesk source (2026-11-12); the chain-into-live-call pattern is interesting but thin |
| KE / NG — regulator-named unlicensed-platform lists in a `minimal` pack | **NEEDS POLICY DECISION** | Carried unchanged, see Pack-interface notes |
| AU — "ghost store" AI fake online retailers | **NEEDS PRODUCT DECISION** | Carried from 2026-11-15; no safe keyword-level rule identified |
| AU — "Fake St.George Payment Alert" callback scam | **NEEDS PRIMARY SOURCE** | Carried from 2026-11-15; single tier-3 report, likely already covered by the generic callback/TOAD composite regardless |
| JP — National Tax Agency impersonation-site surge | **NEEDS NATIVE REVIEW** | Carried from 2026-11-15; 6× month-on-month surge reported, one data point |
| KR — FSS/FSC post-breach vishing (response window extended to Dec 2026) | **NEEDS NATIVE REVIEW** | Carried from 2026-11-15 |
| IT — AdE IRPEF-refund / Bonus Vacanze phrasing | **NEEDS NATIVE REVIEW** | Carried from 2026-11-15, distinct from this cycle's SEND/PagoPA finding |
| CA — spoofed-RCMP-caller-ID wave (Nov 2026, multi-province) | **MONITORING — no text surface** | Caller-ID spoofing of real detachment numbers; voice-channel only |
| US — FTC-impersonation "verify independently" counter-trap | **MONITORING — no text surface** | Voice-channel social-engineering trick; no SMS/email IOC |
| KR / AE — no official Nov-2026-dated source confirmed | **RESEARCH GAP, not a finding** | General web search surfaced only secondary aggregators or stale dates; a future cycle should crawl kisa.or.kr and centralbank.ae/dubaipolice.gov.ae directly |
| "Hi Mum" WhatsApp-number opener without a money ask | **DEFERRED** | Carried unchanged across multiple cycles |
| Smishing Triad / PhaaS TLD rotation | **MONITORING** | No new TLD surfaced this cycle beyond `.qpon`/`.help` (see cross-region #3) |

---

## Issues opened

Issues were filed for the four HIGH-priority proposals (checked first
against existing issues for duplicates — none found):

| Proposal | Issue |
|---|---|
| AU-1 — fake-news/deepfake public-figure investment endorsements | [#547](https://github.com/alekslinde/veriguard/issues/547) |
| AU-2 — EasyPark parking-fee smishing → fake NetBank | [#548](https://github.com/alekslinde/veriguard/issues/548) |
| BASE-1 — workplace-BEC secrecy phrases | [#549](https://github.com/alekslinde/veriguard/issues/549) |
| BASE-3 — add `.qpon`/`.help` to `SUSPICIOUS_TLDS` | [#550](https://github.com/alekslinde/veriguard/issues/550) |

Every other proposal in this roadmap is MEDIUM or LOW priority and is not
filed as an issue this cycle, per the cap — they remain here for a future
cycle or direct implementation to pick up.

---

## Sources

**AU:** [Australia Post QR/thread-spoofing](https://thenightly.com.au/business/scammers-impersonating-posties-are-catching-people-out-australia-post-warns-c-23179592) · [CommBank alerts](https://www.commbank.com.au/support/security/latest-scams-and-security-alerts.html) · [NAB alerts](https://www.nab.com.au/securityalerts) · [The New Daily — Microsoft outage scams](https://www.thenewdaily.com.au/themoneyedition/ai-and-technology/2026/11/16/hang-up-on-fake-microsoft-callers-banks-warn-australians) · [IT Brief / Akamai](https://itbrief.com.au/story/akamai-warns-of-ai-scams-hitting-black-friday-shoppers) · [CommBank Black Friday](https://www.commbank.com.au/articles/newsroom/2026/11/online-shopping-scams-fake-websites.html) · [Scamwatch/ACCC Black Friday](https://www.scamwatch.gov.au/about-us/news-and-alerts/shopping-for-online-bargains-this-black-friday-weekend-make-sure-its-the-real-deal) · [ASIC 26-195MR](https://www.asic.gov.au/about-asic/news-centre/find-a-media-release/2026-releases/26-195mr-asic-warns-scammers-are-using-ai-to-spin-vast-webs-of-deception) · [ASIC 26-157MR](https://www.asic.gov.au/about-asic/news-centre/find-a-media-release/2026-releases/26-157mr-asic-warning-pump-and-dump-scammers-intensify-use-of-fake-celebrity-endorsements) · [AFP/JPC3 July 2026](https://afp.gov.au/news-centre/media-release/criminal-networks-weaponise-tech-steal-millions-everyday-australians)

**GB:** [FCA clone-firm roundup](https://www.fastbull.com/brokersview/news/fca12warningsfourclonesoctober28november22026-328118) · [malwaretips.com FCA clone](https://malwaretips.com/blogs/?p=445416) · [Ofcom investigation](https://www.ofcom.org.uk/phones-and-broadband/phone-numbers/ofcom-launches-investigations-into-whether-two-telecoms-companies-failed-to-prevent-misuse-of-their-phone-numbers-by-scammers) · [Ofcom fine](https://www.ofcom.org.uk/phones-and-broadband/phone-numbers/telecoms-provider-fined-437500-for-failing-to-prevent-misuse-of-its-phone-numbers-by-scammers) · [gov.uk Self Assessment scam warning](https://www.gov.uk/government/news/scams-warning-as-self-assessment-customers-targeted)

**US:** [Bitdefender FTC vishing](https://www.bitdefender.com/en-au/blog/hotforsecurity/ftc-scam-phone-number-used-to-scam-others) · [Fox News fake E-ZPass email](https://www.foxnews.com/tech/fake-ezpass-email-threatens-100-fine-unpaid-toll) · [WFSB ABA campaign](https://www.wfsb.com/2026/10/13/banking-group-launches-campaign-help-consumers-spot-impersonation-scams/) · [KnowBe4 / FBI-CISA midterm PSA](https://blog.knowbe4.com/fbi-warns-of-phishing-attacks-ahead-of-the-us-midterm-elections)

**NZ:** [1News GASA/Netsafe report](https://www.1news.co.nz/2026/11/13/almost-half-of-nzers-who-encounter-a-scam-interact-with-it-report/) · [MBIE online-shopping alert](https://www.mbie.govt.nz/about/news/68-million-reported-in-online-shopping-scams-as-kiwis-urged-to-check-before-buying) · [FMA Fraud Awareness Week](https://www.fma.govt.nz/library/campaigns/fraud-awareness-week-2026/) · [Kiwibank scam page](https://www.kiwibank.co.nz/contact-us/security/types-of-scams/latest-scams/)

**IE:** Revenue audit-phishing update (via Chartered Accountants Ireland, 16 Nov 2026) · [ComReg SMS Sender ID Registry](https://www.comreg.ie/sms-sender-id-registry/)

**CA:** [Canadian Centre for Cyber Security AV26-028](https://cyber.gc.ca/en/alerts-advisories/al26-028-ongoing-help-desk-voice-phishing-campaign-targeting-canadian-organizations) · [RCMP New Brunswick spoofed-number alert](https://rcmp.ca/en/nb/news/2026/11/4358672) · [MobileSyrup — Cyber Centre AI-scam holiday guidance](https://mobilesyrup.com/2026/10/15/canadian-centre-for-cyber-security-warns-of-ai-scams-ahead-of-holiday-shopping-season/) · [CAFC impersonation advisory](https://www.londonpolice.ca/media/4sgbxwrs/20260703-cafc-impersonation-fraud-en.pdf)

**DE:** [Verbraucherzentrale Phishing-Radar](https://www.verbraucherzentrale.de/phishing-radar)

**FR:** [Clubic — DGFiP paper-mail quishing](https://www.clubic.com/actualite-628261-un-faux-et-presque-parfait-courrier-papier-de-la-dgfip-exploite-la-fuite-de-colis-prive-pour-faire-des-victimes.html) · [Selectra — AI parcel-photo smishing](https://selectra.info/telecom/actualites/marche/faux-sms-livraison-photo-colis-ia)

**ES:** [INCIBE-2026-666 — DGT fake fines](https://www.incibe.es/ciudadania/avisos/correos-y-sms-suplantan-la-dgt-para-robar-tus-datos-con-falsas-multas) · [INCIBE-2026-764 — WhatsApp linked-device scam](https://www.incibe.es/ciudadania/avisos/un-falso-concurso-de-baile-permite-los-ciberdelincuentes-utilizar-tu-cuenta-de)

**IT:** CSIRT Italia AL01/261106/CSIRT-ITA (6 Nov 2026, via pasqualepillitteri.it) · CyberSecurity360 — Poste Italiane breach (19 Nov 2026)

**NL:** [iphoned.nl multi-brand wave](https://www.iphoned.nl/tips/laat-je-niet-oplichten/) · Fraudehelpdesk / Security.NL — BENU Apotheek chain (12-14 Nov 2026)

**SE:** Dagens PS — fake Trafikpolisen SMS (12 Nov 2026) · [Polisen — "Våga vara otrevlig" campaign](https://polisen.se/aktuellt/nyheter/nationell/2026/september/kraftsamlar-mot-bedragerier--fortsatt-vaga-vara-otrevlig/)

**PL:** [PKO BP — fake security-key reactivation](https://www.pkobp.pl/aktualnosci/bezpieczenstwo/oszusci-podszywaja-sie-pod-bank-11-2026) · [PKO BP — fake Black Week shops](https://www.pkobp.pl/aktualnosci/bezpieczenstwo/falszywe-sklepy-tez-maja-wyprzedaze)

**VN:** [lsvn.vn — fake VNeID site](https://lsvn.vn/canh-bao-website-gia-mao-he-thong-dinh-danh-dien-tu-vneid-de-lua-dao-a182388.html) · [cafef.vn — VNeID re-verification SMS](https://cafef.vn/nguoi-dan-co-vneid-chu-y-thong-bao-tu-cong-an-188261113064044358.chn)

**SG:** [SPF — social-media-ad malware advisory](https://www.police.gov.sg/media-hub/news/2026/10/20261020_police_advisory_on_malware_from_social_media_advertisements) · [thestar.com.my — Simba/government-official impersonation](https://www.thestar.com.my/aseanplus/aseanplus-news/2026/10/29/at-least-s13mil-lost-in-october-to-scammers-posing-as-simba-staff-and-government-officials-in-singapore)

**NG:** NCC consumer advisory — Device Registration Portal phishing (13 Nov 2026, consumer.ncc.gov.ng)

**MX:** [ruptura360.mx — CONDUSEF Buen Fin / SAT impersonation](https://ruptura360.mx/periodismo-de-servicio/fraudes-en-el-buen-fin-condusef-quintana-roo/)

**Cross-region:** [Help Net Security — $129M deepfake CEO fraud indictment](https://www.helpnetsecurity.com/2026/11/09/deepfake-ceo-fraud-129-million-indictment/) · [Barracuda — Sneaky2FA evolution](https://blog.barracuda.com/2026/11/25/sneaky-2fa-evolves-phishing-tricks-security-checks) · [Domain Name Wire — Interisle Cybercrime Supply Chain 2026](https://domainnamewire.com/2026/10/20/report-cheap-domains-bulk-registrations-subdomains-favored-among-cybercriminals/) · [Varonis — TheMailer](https://www.varonis.com/blog/themailer-ai-phishing-kit) · [BleepingComputer — EtherHiding/ClickFix](https://www.bleepingcomputer.com/news/security/over-5-400-hacked-sites-serve-clickfix-payloads-stored-on-the-blockchain/)

No new entries are proposed for `sources.yml` this cycle — that is a
follow-up step for whoever implements these proposals.

# Threat Intelligence Roadmaps

Periodic research briefs for Veriguard. Each roadmap surveys new and evolving
scam tactics, then proposes concrete detection changes to the engine
(`packages/detect/`).

**Roadmaps are research-and-proposals only. They never modify detection code.**
That ships separately, via numbered issues, in its own PR with tests.
That separation is deliberate — it keeps the evidence layer reviewable on its
own terms, and keeps detection PRs small enough to review as code.

**Licence:** the sweeps, this README and `sources.yml` are
[CC BY-SA 4.0](../../LICENSES/CC-BY-SA-4.0.txt). That covers the writing here;
quoted material and the sources it cites remain under their owners' terms.

---

## Why these are kept

Detection here is hardcoded keyword lists, regexes, and weighted scores — the
kind of code that rots into unexplainable magic strings. These files are the
provenance layer that stops that happening.

1. **Evidence for every rule.** Why is `.bond` worth +30? Why is
   `"quantum ai"` +50? Without a roadmap those are arbitrary. With one, `.bond`
   traces to Interisle's measurement that it is 100% maliciously registered, and
   `"quantum ai"` to a named ASIC warning. For a tool that publicly tells people
   "this is a scam", being able to show the working matters.

   This cuts both ways, which is the point. `.monster` was the example used here
   until 2026-08-29, when checking it against Interisle's *Phishing Landscape
   2025* showed the CSC DBS ">60% abuse" figure behind it has no independent
   corroboration — `.monster` is not individually measured by anyone. It stays
   in the list on cohort grounds, but the traceability is what surfaced the weak
   citation. See the evidence correction in the 2026-07-26 roadmap.

2. **Negative results.** The watchlist section is as valuable as the proposals.
   *SIM swap — no text-side signal, existing brand+request detection already
   covers the preparatory SMS.* *LINE/KakaoTalk funnels — insufficient AU
   evidence, FP risk too high.* Recording these stops each cycle
   re-investigating the same threats and reaching the same conclusion. The
   `.shop`/`.store` promotion is the payoff: watchlisted on 2026-07-01 for
   insufficient evidence, promoted on 2026-07-26 once Barracuda and Brandsec
   published. That only works because the deferral was written down.

3. **False-positive discipline.** Every proposal carries an explicit FP-risk
   assessment. It's the guardrail against the obvious failure mode of keyword
   detection — flagging legitimate messages. It demonstrably works: two
   2026-07-26 proposals (D3, D5) were changed during implementation on FP and
   correct-advice grounds.

---

## The Status block convention

A roadmap is written as a forward-looking proposal, so it goes stale the moment
its proposals ship. **Once any proposal from a roadmap lands, add a Status block
directly under the title** and keep it current. Without this, a reader can't
tell a shipped roadmap from a wishlist, and the file gets misread as a
description of how the detector actually behaves.

The block has three parts. See
[`2026-07-26-threat-roadmap.md`](2026-07-26-threat-roadmap.md) for a worked
example.

### 1. A status table — one row per proposal

```markdown
## Status — as at YYYY-MM-DD

| Proposal | Issue | Shipped in | Status |
|---|---|---|---|
| D1 — High-abuse TLDs (`.shop`, `.store`, …) | #101 | #111 | ✅ Shipped |
| D7 — PDF + QR hybrid body signal | #113 | — | ⬜ Outstanding |
```

### 2. Deviations — where the implementation differed from the proposal

Record these, with the reason. They're the most valuable part of the block: a
deviation is usually a proposal that was wrong, and the reason is what stops it
being re-proposed next cycle.

> - **D3** — the foreign-authority terms did *not* go into `govMentions` as
>   proposed. That list emits "verify directly via official channels", which is
>   actively wrong advice for a Chinese police impersonation. They live in a
>   separate `foreignAuthorityMentions` list scored at +35 with its own wording.

### 3. Corrections — where the research itself was wrong

Verify proposals against the live code before shipping, and correct the file
in place (marked, not silently rewritten) when they don't hold up:

> **Correction (2026-08-02):** tested against the live regex, `"scan the QR code
> in the attached PDF…"` is already caught, so that pattern is redundant. Only
> the inverted `"the attachment contains a QR code"` phrasing is a real gap.

**Leave the original research as written.** The Status block is the only part
updated after the fact. The value of the file is what was known and argued at
the time — rewriting it to match the outcome destroys that.

---

## The Region coverage table and the rotation

Every roadmap carries a `## Region coverage` table, one row per region pack:

```markdown
## Region coverage

| Region | Depth | Notes |
|---|---|---|
| AU | deep | full tier, every cycle |
| DE | light | rotation |
| ES | skipped | in rotation, not due |
```

`deep` and `light` mean the region was researched this cycle; `skipped` means
it was not. Researching every region every week costs model tokens in
proportion to the number of packs, and most packs are `minimal` tier, so
`full` and `partial` regions are swept every cycle while `minimal` regions
rotate, a few per cycle, stalest first.

The table is what keeps the rotation honest. A skipped region reads exactly
like a region where nothing happened, which is the failure recorded under
*Known gaps* below. [`check-research-freshness.ts`](../../scripts/check-research-freshness.ts)
(`npm run check-research-freshness`) reads the tables, reports any region past
its window (full 14 days, partial 21, minimal 42), and picks the next
rotation (`--plan 5`). Roadmaps written before this convention have no table,
so their regions read as *never recorded*: the honest answer for a quiet-week
line nobody can now confirm.

**The sweep brief** is the sweep's input. [`sweep-brief.ts`](../../scripts/sweep-brief.ts)
runs in CI an hour before the sweep. It collects new items since the newest
roadmap from every registered source with a `feed:`, adds the rotation plan,
names the cycle's regions that have no feed (or whose every feed failed this
run), and publishes all of it as one
*🧭 Weekly sweep brief* issue. Discovery needs no judgement, so it costs no
model tokens; the sweep spends its budget on whether an item is a new tactic
and whether the engine already catches it. Feed titles are third-party text:
the script strips markup, URLs and @-mentions, caps length, and drops any
item whose link is not https on the source's own host. Links are printed in
their parsed form, as autolinks, so nothing hidden in one renders as markdown.
When that filter removes every item a feed offered, the brief reports the feed
as failed rather than as empty — otherwise a feed nothing can read looks like
a source with no news.

The brief is only as wide as the registry's feeds. A region with no
feed-bearing source falls back to capped search, and the brief says which
those are. Registering a source's feed, when it publishes one, is the cheapest
way to make that region's research both better and cheaper.

---

## Cadence — what runs when

Five different rhythms, easy to conflate because they all touch this directory
or what it feeds:

| | Rhythm | Automated? |
|---|---|---|
| **Sweep** (threat roadmap) | Roughly weekly, by hand | No |
| **Probe** | Event-triggered — see below | No |
| **Sweep brief** | Weekly, Monday ~07:30 AEST (an hour before the sweep routine) | **Yes** |
| **Source check** | Weekly, Tuesday ~07:00 AEST | **Yes** |
| **Promotion freshness** | Weekly, Tuesday ~08:00 AEST | **Yes** |

The source-check and promotion crons check *bookkeeping*, never research. The source check verifies that
citation links still resolve; promotion freshness flags a merged sweep whose
findings never reached `/radar` or `/calendar` (step 5 below). Neither decides a
sweep is due, and two green runs say nothing about whether the research is
current — only that nothing has visibly rotted.

Promotion freshness reports two separate things, because a region can be current
and stale at once. A **surface** falling behind the newest sweep gates the check
(on AU). A **season** nobody has re-read in over 30 days is reported but never
gates: a region's "as at" date is its *newest* season, so one promoted season
makes the whole region look current — which is how twelve AU seasons aged to 44
days behind a green check. Which stale season deserves attention is the same
editorial call as promotion itself, so the check names them and stops there.

**The sweep cadence is a habit, not a schedule.** Nothing enforces it and
nothing will chase a missed week — the ~7-day spacing is visible in the
filenames and that is the whole of it. Worth knowing before reading a gap in the
dates as a system failure.

**A probe never discharges a sweep, or the reverse.** They answer opposite
questions — outward from sources, inward by attack — and running one leaves the
other exactly as outstanding as it was.

---

## Adversarial probes

A **probe** is the inward-looking counterpart to a sweep. A sweep asks *"what
are scammers doing that we don't detect?"* and answers it from sourced
advisories. A probe asks *"can our existing rules be evaded?"* and answers it by
attacking them.

This archive holds sweeps. Probing is a working practice rather than a
published one, and what follows is the method — when to run one, and why the
trigger matters more than a schedule. Same workflow as a sweep: research first,
then implementation in a separate PR with tests, then a Status block. Two
differences:

- **No sources.** The evidence is a reproduction measured against the live
  detector, so `sources.yml` is not involved.
- **The negative results are most of the value.** As with a sweep's watchlist,
  recording what was ruled out is what stops the next run re-covering it.

### When to run one

Probes are **event-triggered, not scheduled** — but they are *recurring*, and
those two things are easy to confuse. A timer would have you probing quiet code
on a due date; the trigger points you at code that just moved, which is where
the defects have actually been. Run one when:

- **a parser changes** — anything that reads untrusted input and decides what it
  is;
- **a new input form is accepted** — a new surface, or an existing one starting
  to receive a different *shape* of input;
- **a run of false positives** suggests the rules were never pushed on;
- **a phase is about to widen the surface** — probe before, not after. This is
  the one the ecosystem roadmap cares about: breadth multiplies whatever the
  engine already gets wrong across every new client.

**Why the trigger beats a schedule.** A due date sends you at whatever is
quiet; a trigger sends you at what just moved, which is where defects are. Aim
at the machinery the new code *uses*, not only at the lines it changed — a
change's blind spots are inherited by anything scoped to its diff.

The honest limit: **a probe only finds what the person running it thought to
try.** A record of attempts is never a clean bill of health.

---

## The source registry

[`sources.yml`](sources.yml) is the curated list of sources this research draws
on, tiered by how much weight a claim from each carries: **1** authoritative
(government / regulator), **2** reputable vendor and press, **3** low-trust,
cited once and unvetted.

Research should read **from the registry** rather than from open web search. The
citation census that built it turned up `scamwatchhq.com` — not the ACCC, an
unaffiliated lookalike — cited beside `asic.gov.au` with nothing marking the
difference. Open search will keep finding sites like that. Adding a source is a
deliberate, reviewed act; tier 3 exists so a source that has already been looked
at and found wanting is not silently rediscovered next cycle.

Tier 2 holds two different kinds of source, and the distinction matters when
you are justifying a number. Most of it is vendor and press reporting —
commercially interested, so corroborate before it carries a score alone. The
rest is **measurement**: peer-reviewed venues (APWG eCrime, USENIX, NDSS, IMC)
and independent measurement bodies (Interisle, ICANN DAAR). Those have no
product to sell and publish their methodology, so for a *base rate* — TLD abuse
percentage, typosquat prevalence, URL lifetime — they are the strongest evidence
in the file and the intended corroborator for vendor-measured magic numbers like
the `cscdbs.com` figure behind the `.monster` score.

They stay in tier 2 rather than tier 1 because tier 1 means authority over a
*live AU threat*, sufficient on its own for a rule; a measurement paper is not
that however rigorous. Two limits travel with them: publication lags the threat
by 6-18 months, so they calibrate a score but never source a new pattern; and
their sampling is overwhelmingly US/EU, so an AU-specific claim still needs an
AU tier 1 source.

Two conventions matter:

- **`indicators:`** at the bottom of the file is *not* a source list. Those are
  scam domains quoted as evidence in the roadmaps. They are never fetched, and
  the checker fails the run if one is ever moved into a source tier.
- **`retired: true`** marks a source that is known-gone and kept as a record.
  Retired sources are skipped by the checker but stay in the file, because a
  roadmap claim resting on a dead citation is a claim that needs re-sourcing.
  Gone means a confirmed 404/410, a host that no longer resolves, or a move.
  A refusal is not rot: a server that answers 403/429/451 to every probe from
  CI is reported **UNVERIFIED**, never DEAD, and never counts towards
  reopening the digest issue. A host that still resolves but never answers
  looks the same from CI as a server that is gone, so it stays rot unless the
  entry carries **`expect: geofenced`** — set it only once the source is
  confirmed live from its own country, and say how in the note. Check a source
  in a browser before retiring it.

`scripts/check-sources.mjs` verifies every source URL still resolves:

```bash
node scripts/check-sources.mjs             # human-readable report
node scripts/check-sources.mjs --validate  # structure only, no network
node scripts/check-sources.mjs --stale     # is the `updated:` header behind the file?
node scripts/check-sources.mjs --markdown  # issue-body format
node scripts/check-sources.mjs --auto-bump # bump `updated:` if content changed
```

**The registry's `updated:` header is checked, not trusted.** Every report
prints it — *"Registry v1, updated …"* — so a change that forgets the date
publishes a freshness claim the file does not support. `--validate` asserts the
header's shape (and rejects a future date, which would make the comparison
meaningless); `--stale` compares the declared date against the file's last
commit and runs on any PR touching the registry. It warns rather than blocks,
because whether the *content* changed is a judgement — a comment reflow
legitimately leaves the date alone.

`--auto-bump` is that judgement automated, one step later. It parses the
registry at the previous commit and at the current one and compares
everything except the header itself (`version`, `updated`) and the parser's
own error list — a comment reflow parses identically and is left alone, while
a source added, retired, re-URLed or re-tiered is not. Run on a PR, it would
only ever confirm what `--stale` already warned about; it runs instead on a
push to `main`, after the human judgement in review has already happened, so
a merge that landed without the date being bumped still ends up with an
accurate one.

[`.github/workflows/source-check.yml`](../../.github/workflows/source-check.yml)
runs the reachability check weekly (Tuesday ~07:00 AEST) and refreshes a
single **🔗 Threat-intel source check** issue. That check is *reachability
only* — whether a source has published anything new is research, not a cron
job — and it flags rather than edits the registry. The one exception is the
`bump-updated` job in the same workflow: on a push to `main` that touches
`sources.yml`, it runs `--auto-bump` and commits the result directly, because
a date bump carries none of the judgement a reachability fix would — there is
no "is this source really dead" call to get wrong, only whether the content
moved.

Link rot is the quiet failure here. When a citation 404s, the evidence for a
hardcoded score in the engine is gone and only the magic number is left — the
exact decay the archive exists to prevent.

---

## Verify against the live engine before filing

**Every proposed phrase is measured against the live detector before it reaches
an issue.** Same before/after discipline a probe uses — a sweep looks outward
for threats, but a proposal is a claim about *our code*, and that claim is
checked the same way either direction.

The region word lists are not the whole detector. `packages/detect/src/scamDetector.ts`
carries composite signals — `jobSignals`, `investmentGroupSignals`, the quishing
regex — that already cover patterns a word-list grep reports as missing. Grep
both, or the proposal describes a gap that isn't there.

For each candidate phrase, record the current verdict and score, then:

- **Already ≥ `suspicious` on the phrase alone** — drop it, or state in the
  proposal what the addition buys beyond the existing signal. It may still be
  worth adding to sharpen a generic hit into a specific one; that is an argument
  to make explicitly, not to leave implied.
- **Substring of an existing entry** — drop it. Lists are substring-matched and
  `checkCustom` sums every hit, so an overlapping entry scores one phrase twice
  and can move a verdict on its own. The engine records three prior instances of
  exactly this bug: `mygovid` and `new bsb` (`regions/au.ts`), and `updated bank
  details` (`regions/base.ts`, with the fix in `scamDetector.ts`) — all under
  `packages/detect/src/`.
- **Covered by a composite** — propose extending the composite, not the word
  list. A phrase bolted onto a list to catch something a composite nearly
  catches will usually double-score against the composite's own regex.

**Acceptance criteria must assert a verdict the engine does not already return.**
A criterion of "→ `suspicious` or `likely_scam`" on a phrase that already scores
24 passes before anyone writes a line of code, which makes the issue unfalsifiable
and the eventual PR unreviewable. Name the target verdict, the score, or the
specific signal that must fire.

### Why this is a gate and not a review note

This check already exists in this archive as a *correction*. The 2026-07-26
roadmap proposed two QR patterns; testing them against the live regex on
2026-08-02 found one already caught and one a genuine gap — "half right", as the
correction puts it. That is the useful shape of the result, and it arrived
during implementation, after the proposal was written and filed. Running the
same test before the issue is opened costs one scratch test file instead of a
wasted implementation PR, and files an issue scoped to the half that is real.

The audit of the 2026-08-31 cycle is the argument for the move: of three HIGH
proposals, one was already fully caught by `jobSignals`, one was half-caught by
the quishing regex, and both carried a phrase that would have double-scored.
None of that was visible from the word lists alone.

---

## Standing gaps: an old source, a live miss

A sweep researches roughly the last one to two months. Sometimes it turns up a
tactic whose newest credible source is older than that, and the engine still
misses it. That is a **standing gap**. An undated page counts as old: record it
as undated, with the date you read it.

**Rate a standing gap as if its source were published this week.** Age alone
neither lowers the priority nor raises it. The window decides what counts as
news, not what is worth fixing. So a standing gap can rate HIGH, and then gets
an issue like any other HIGH proposal.

Only the age of the source is waived. To rate HIGH, a standing gap needs all of
these, recorded in the roadmap:

- **A credible source, with its date if it has one**, on the same terms as any other proposal
  (see [The source registry](#the-source-registry)).
- **A search for a newer source**, saying where you looked and what you found.
  If a credible, dated source inside the window reports this tactic, cite it:
  the finding is then an ordinary one. General scam figures, or an unsourced
  "ongoing", do not count.
- **A tactic that does not expire.** An impersonated agency or a payment script
  can be reused for years. A domain, a phone number, a named fake platform or a
  one-off event cannot be assumed to be, so an old source is not enough for
  those. They need evidence of recent use: a dated report inside the window, or,
  for a named platform, a place on a regulator's current warning list.
- **A measured miss** on the current engine, as
  [above](#verify-against-the-live-engine-before-filing): a representative lure
  that does not reach the verdict the proposal targets. Name that verdict.
- **A measured false-positive check.** Score ordinary messages that contain the
  proposed term, including its other meanings, before and after the change.
  "Not a dictionary word" is not a check.
- **A fix that is ready to implement.** If the gating or the design is still
  open, hold the proposal, as for any other finding.

**Label it.** Put "(standing gap)" in the issue title, and give the source's
date in the issue body and the roadmap. Someone who opens only the issue should
not take it for a new campaign. In the roadmap, keep it out of the week's new
findings.

**It is not evidence that a campaign is running now.** If a standing gap is
promoted to the radar, enter it as `watchlist`. Its `lastSeen` is the sweep that
measured the miss, and that date does not count as confirmation for `active`.

Two examples:

- **CISA impersonation (#587)** cites a June 2024 alert, and the miss was
  measured in December 2026. The issue rated the false-positive risk LOW because
  "cisa" is not an English word. It is also the name of an auditor
  certification. Implementation found that the bare word moved genuine exam
  notices from safe (15) to suspicious (40), and the rule had to be narrowed.
- **FSCL impersonation (NZ-D1, 2026-11-02)** was rated MEDIUM, with no issue
  filed, because its advisory was about a year old. Under this rule that is not
  a reason to lower it.

Earlier roadmaps keep the ratings they were given. A later sweep can propose
such a finding again, after measuring it again.

---

## Fetch discipline during research

**Search before you fetch a full page, and never fetch the same URL twice in
one sweep.** A 2026-10-18 sweep audit found 30 page fetches for a 10-region
cycle, of which 12 were exact duplicates — the same ten source URLs fetched
twice in a row with nothing between them — and zero scoped searches were used
at all; every source, including rotation regions with a single alert page,
was fetched as a full page. That pattern wastes tokens in direct proportion to
how many regions a cycle covers, which is the opposite of what the rotation in
[Region coverage](#the-region-coverage-table-and-the-rotation) is for.

- **Before fetching a source's page, search for it first** — a query scoped to
  the source's domain and a date window (e.g. `site:fi.se varningslista 2026`)
  returns ranked snippets for a fraction of a full-page fetch. Only fetch the
  page itself once a snippet looks dated inside the region's freshness window.
- **Track what you've already fetched this run, and don't fetch it again.** If
  a source's page has already been read this sweep, reuse that read rather
  than re-requesting it — re-verifying a finding is a reason to re-read your
  own notes, not the source.
- **A registered `feed:` is fetched once per sweep, not once per claim it
  supports.** If a feed confirms three separate items, that is one fetch, read
  once.
- **A `minimal`-tier region in rotation gets a search-first pass, not a full
  research pass.** Full-page fetches are for sources that pass the search
  filter, or for `full`/`partial` tier regions where deeper reading is the
  point.

This is a research-method rule, same footing as
[Verify against the live engine](#verify-against-the-live-engine-before-filing):
cheap to follow, and the failure mode is invisible in the roadmap itself — a
duplicated fetch leaves no trace in the finished file, only in the token bill.

---

## Workflow

1. Branch `threat-intel/YYYY-MM-DD`, write the roadmap, open a docs PR.
   Every proposed phrase carries a measured before-score — see
   [Verify against the live engine](#verify-against-the-live-engine-before-filing).
2. Open one issue per HIGH-priority proposal, tagged `[threat-intel]`, each
   linking back to the roadmap file and its D-number.
   A finding with an old source is rated and labelled as in
   [Standing gaps](#standing-gaps-an-old-source-a-live-miss).
3. Implement in a **separate** PR, with tests in `__tests__/` — detection
   changes must ship with coverage.
4. Add or update the Status block on the roadmap, then **merge the docs PR**.
5. **Promote the cycle into the user-facing surfaces**, with test coverage:
   - `lib/threatRadar.ts` — add the cycle's *consumer-facing* campaigns (the
     ones a member of the public could actually meet; infrastructure findings
     stay in docs), set their `lastSeen`/`roadmap` to this sweep, and re-check
     every entry's `status` against the authoring rule in `threatRadar.ts`:
     `active` means a sweep in the last fortnight confirmed it, so an entry
     whose `lastSeen` is older than the two most recent sweeps becomes
     `watchlist`.

     **Nothing is removed or replaced by a promotion.** Entries are added to
     the existing set, and `watchlist` is not a demotion or a statement that a
     threat has stopped — the entry stays on the page with its content and
     provenance intact. The status records *how recently a sweep confirmed
     it*, not how dangerous it is; an entry is still relevant simply by being
     listed. Keeping entries `active` because they still feel current is the
     one thing the rule exists to prevent: `active` stops carrying information
     the moment it covers everything ever recorded. Standing tactics that run
     continuously rather than in waves are the documented exception — see the
     `RadarStatus` authoring rule for what earns it.
   - `lib/scamCalendar.ts` — re-review the seasons against the fresh intel and
     bump their `reviewed` date. Only add a season for a genuinely *seasonal*
     spike; a year-round campaign belongs on the radar, not the calendar.

     **Bump `reviewed` only on a season you actually re-read.** The date claims
     someone checked that season against its sources, so stamping a region
     wholesale is the one way to make the field lie — and the per-season
     staleness report above is what makes an unreviewed season visible instead
     of letting it hide behind a fresher sibling. A season that stands unchanged
     is a real outcome: bump it and record what you confirmed.

   This is the step that feeds the public `/radar` and `/calendar` pages. It is
   an editorial call (what a member of the public can act on), so it stays a
   human step rather than being auto-generated — but it is **not optional**, and
   [`promotion-freshness.yml`](../../.github/workflows/promotion-freshness.yml)
   now flags a sweep that has merged without it (see below).

Steps 4 and 5 are the ones that get skipped. See below.

---

## Reviewing this file

*Last reviewed: 2026-10-18.*

**This file describes a moving target, so it rots differently from the sweeps
it sits beside.** A sweep is a dated snapshot and is correct forever — the
research was what it was on the day. This README makes claims in the present
tense about paths, scripts, schedules and counts, and every one of them is a
hostage to the next refactor. The two must not be maintained the same way:
never rewrite a sweep to match the present, and never let this file describe
the past.

Re-read it when a sweep cycle turns over, and check the claims that reference
something outside this directory, because those are the ones that break
silently:

- **Paths and filenames** — the detection engine has moved once already; this
  file still said `lib/` for weeks afterwards.
- **Scripts, npm commands and workflows** — run them, don't skim them.
- **Counts and regions** — "all five regions" was true when written and wrong
  three region packs later. Prefer a claim that stays true (*"every supported
  region"*) or one an automated check enforces.
- **Cron schedules** — compare against the workflow files, in UTC.
- **Anything phrased "now" or "currently"** — the words are a reliable marker
  for a sentence that has stopped being either.

Update the date above when you have actually checked, not when you have edited
something nearby.

---

## Known gaps in this archive

**The 2026-07-05 and 2026-07-12 roadmaps are missing.** Their detection code
shipped to main (issues #73–#85, implemented in #87), but both docs PRs (#79,
#86) were closed unmerged, so the research files never landed. Thirteen shipped
detection rules currently have no evidence trail on main. The files still exist
on `origin/threat-intel/2026-07-05` and `origin/threat-intel/2026-07-12` and
could be recovered.

This is exactly the failure the Status-block convention is meant to prevent:
the code shipped, the research was treated as disposable once it had served its
purpose, and the provenance was lost. **Merge the docs PR — it is not
optional.**

The 2026-06-21 and 2026-07-01 roadmaps predate this convention and have no
Status block. Their header notes record implementation status in prose
("all D1–D17 from that run are now implemented"), which is weaker but adequate;
they have not been backfilled.

**"No new threats identified" has meant "no sources registered."** Until
2026-09-09 the registry held tier-1 sources for AU (17) and US (1) and none at
all for GB, NZ, CA, IE or SG. Because the research reads *from* `sources.yml`
rather than from open search, a region with no registered authority could only
ever yield no findings — and several sweeps then recorded "no new materially
distinct threats identified" for NZ, CA and IE. Read those lines as *not
researched to the same depth*, never as *nothing is happening*: they are an
artifact of an empty source list, not an observation about those countries.

The 2026-09-06 NZ section names CERT NZ and Netsafe as checked while neither was
in the registry, which is the clearest symptom — and CERT NZ had by then been
folded into NZ's NCSC, so the body named in the prose no longer published under
that name.

Tier-1 sources for the then-supported regions were registered on 2026-09-09,
and [`check-source-coverage.ts`](../../scripts/check-source-coverage.ts) now
reports any supported region with none (`npm run check-source-coverage`). It is
wired into the build, so a new region pack cannot ship without at least one
tier-1 source — the coupling is deliberate, and it is what keeps this section
from going stale again as coverage grows.

What that does **not** do is backfill the cycles already written: the NZ, CA and
IE sections of sweeps before 2026-09-09 remain unevidenced, and the surfaces
promoted from them should not be treated as reviewed for those regions. The
affected calendars are deliberately left showing their real, older `reviewed`
dates rather than being bumped forward — a visibly stale date is the honest
signal when the review did not happen.

**Registered is not the same as read.** Every supported region now has a tier-1
source, but the registry is mostly a citation list rather than a feed: 12 of 71
tier-1 sources publish one the brief can poll, and the rest are checked by hand
with reachability the only thing automated. A region showing tier-1 coverage
here has an authority worth citing — unless that authority carries a `feed:`,
it does not mean anything has been read from it this cycle.

Three ways a feed can be registered and still read nothing, all of them found
in this registry rather than imagined: it can sit on a third-party host (every
consumer drops it, and `--validate` now refuses it); it can answer and parse
while every item links somewhere unprintable, which the brief now reports as a
failure rather than as a quiet week; and it can simply be the wrong stream for
this project, which only reading the output catches. **A feed is registered
once it has been polled and seen to produce usable rows — not once a URL that
looks like a feed has been written down.**

# Store listing copy

Text to paste into the Chrome Web Store, Firefox AMO and App Store Connect
dashboards. Kept here because a listing is the one piece of user-facing writing
with no home in the codebase, and rewriting it from memory each submission is
how two stores end up describing the same extension differently.

**Every factual claim below is enforced by a test.** If one of these sentences
stops being true, `__tests__/extensionBundle.test.ts` fails before the listing
does. Do not add a claim here that nothing checks.

Privacy policy URL, required by all three stores:
`https://veriguard.app/about#extension`

---

## Name

```
Veriguard — scam check
```

Chrome allows 75 characters, AMO 50. This fits both.

---

## Summary / short description

Chrome calls this the "short description" (132 char limit). AMO calls it the
"summary" (250). One sentence works for both:

```
Check a suspicious message, link, email or number for scam signals. Runs entirely on your device — nothing is sent anywhere.
```

124 characters. Identical to the manifest's `description`, deliberately: the
browser shows that string in the extensions list, and a listing that describes
the extension differently from the extension itself is a discrepancy a reviewer
will notice. A test pins the two together, so changing one means changing both.

It names no entry point, which is also deliberate. The right-click menu is the
desktop way in and the obvious thing to lead with, but no mobile surface has
one — Firefox for Android implements no `menus` API, and the Safari build is
macOS-only for the same reason. Copy built on "right-click" would be wrong the
moment a mobile target ships, and this string is the hardest one to change,
since it appears in the manifest, in three dashboards, and in the browser's own
extensions list.

---

## Full description

For Chrome's "Detailed description" and AMO's "About this extension".

```
Paste a suspicious text, link, email or phone number — or, on desktop, select it on any page and right-click — and get an instant verdict explaining what's wrong with it.

HOW IT'S DIFFERENT

The detection engine is built into the extension. Your message is scored on your own machine, by rules you can read, and it never travels anywhere. Turn off your internet connection and it still works.

That's unusual enough to be worth stating precisely: the extension makes exactly one network request, and it isn't about you. It downloads a list of known malicious websites and keeps it for six hours, so it can recognise them offline. The request carries no query and no body — every copy asks for the same list the same way. There is deliberately no "is this site dangerous?" lookup, because answering that would mean telling us which sites you're checking.

WHAT IT CHECKS

· Links — lookalike domains, suspicious top-level domains, tracking parameters, known malicious hosts
· Messages — urgency and threat patterns, payment demands, impersonation of banks and government services
· Senders — mismatched reply-to addresses, failed authentication
· Phone numbers — number ranges and formats used by scam operations

Every verdict shows its working: the rules that fired, what each one contributed, and a score that adds up to the number shown. You can check our arithmetic.

WHAT IT WON'T DO

It won't follow shortened links. Resolving one would tell the scammer's link shortener your IP address, so it says the destination is unchecked instead of quietly guessing.

It won't pretend a quiet result is a clean one. If detection for your region is limited, or a check couldn't run, the verdict says so.

It won't ask to read the pages you visit. No host permissions, no content scripts. The only text it sees is text you give it.

PERMISSIONS

Three, all minimal. None of them can read the pages you visit:
· contextMenus — adds the right-click entry (desktop; Firefox for Android has no extension context menu, so there the toolbar button is the way in)
· storage — remembers your region, caches the malicious-site list, and holds a right-click result until you open the popup to read it
· notifications — tells you the verdict when a right-click check finishes, so you aren't left wondering whether anything happened

REPORTING

On a suspicious verdict you can report the scam to the public database. The extension opens the report form on veriguard.app with the link or number filled in, and a note of which browser's version sent you — it never submits anything itself. You review it and send it.

OPEN SOURCE

The detection rules are public, because obscuring a keyword list wouldn't stop a sophisticated scammer — it would only stop you checking our work. The extension ships unminified so you can read what you installed. It is licensed MPL-2.0, and the detection engine inside it Apache-2.0.

github.com/alekslinde/veriguard

REGIONS

Scam patterns are local — the brands impersonated, the number formats, the agencies named. Veriguard ships rule packs for 27 countries across Europe, Asia, Africa, the Americas and Oceania, with the deepest coverage for Australia.

Anywhere else still works: the universal checks — lookalike domains, shorteners, tracking parameters, known malicious hosts, requests for personal details — run everywhere, and the verdict tells you when regional rules for your country aren't there yet rather than quietly scoring you as safe.
```

---

## Category

- **Chrome:** Productivity (no security/privacy category; Productivity is where
  comparable tools sit)
- **AMO:** Privacy & Security
- **Safari:** Utilities

Platforms, since two of these differ from what a store's default assumes:

- **Chrome, Edge, Firefox desktop, Safari** — the full experience, both entry
  points.
- **Firefox for Android** (142+) — popup only; that runtime implements no
  `menus` API. Declared by `gecko_android` in the manifest.
- **iOS Safari** — not shipped. The Safari build is `--macos-only`, because the
  interaction model differs and it cannot be tested from this repo. Turning it
  on is a product decision, not a build flag.

---

## Chrome Web Store: single purpose

Chrome requires one narrow purpose, and rejects a description that reads as a
bundle of features. The dashboard field sits above the permission
justifications below.

```
Veriguard checks text the user gives it — a message, link, email address or phone number — against a built-in set of scam-detection rules, and shows a verdict with the rules that matched and what each contributed to the score. That is the extension's only function. Text reaches it two ways, both user-initiated: pasted into the popup, or selected on a page and sent via the right-click menu. A right-click check shows the verdict on the toolbar icon and in a notification; the full breakdown is in the popup. Scoring happens on the user's device.
```

Chrome is a desktop target, so the right-click sentence is accurate there and
worth keeping — it is the second entry point, and omitting it would make the
`contextMenus` justification below read as unexplained.

---

## Chrome Web Store: permission justifications

Chrome requires a written justification per permission, and rejects vague ones.
These are the answers to give.

**contextMenus**
```
Adds a single right-click menu item, "Check this with Veriguard", shown only when text is selected. It is the extension's primary entry point: it passes the selected text to the popup to be checked.
```

**storage**
```
Stores three things locally, none of them transmitted: the user's chosen region, so it persists between sessions; a cached copy of a public malicious-host list, so checks work offline; and, between a right-click check and the next time the popup is opened, the selected text and its result, so the popup can display the verdict the user was just notified about. That last item is a hand-off, not a history — it is written when a check runs, cleared as soon as the popup reads it, and holds only the most recent check. No log of what was checked is kept.
```

**notifications**
```
Shows one notification when a check started from the right-click menu finishes, giving the verdict. Without it the check completes with no visible indication, and the user has to open the toolbar popup to discover a result is waiting. The notification states the verdict only; it never quotes the text that was checked.
```

**Remote code**
```
No. All code is contained in the package. The single network request retrieves a JSON list of hostname hashes, which is data, never executed.
```

**Data usage disclosures** — tick nothing. The extension collects no personally
identifiable information, health, financial, authentication, personal
communications, location, web history or user activity. The single request
carries no query and no body, so nothing about the user is transmitted.

**On the report link, which is the one thing that looks like an exception.**
The full description above says a report opens the website with "a note of
which browser's version sent you" — a `source=ext-chromium` (or `ext-firefox`)
parameter on a `veriguard.app/report` URL. That is not data collection, and the
declarations here stand unchanged:

- The extension transmits nothing. It opens a tab; the *browser* makes the
  request, because the user clicked a button asking it to. A disclosure covers
  what the add-on sends, not every navigation it can start.
- The value names a build, never a user. It is one of three fixed strings
  compiled in at build time — no id, no session, no timestamp, nothing derived
  from the person or the machine. Two installs of the same build are
  indistinguishable.
- It is validated against a closed allowlist at both ends (`lib/reportPrefill.ts`),
  so it cannot be made to carry anything else, and
  `__tests__/extensionBundle.test.ts` fails if a generated id is ever added
  beside it.
- The user sees the URL, and the form, before anything is submitted.

Stated here because the description and these declarations are read together by
a reviewer, and the reconciling argument should not live only in the repo.

---

## AMO: data collection declaration

Firefox takes this disclosure in the **manifest** rather than a dashboard form,
and AMO rejects a new add-on that omits it:

> The "/browser_specific_settings/gecko/data_collection_permissions" property is
> required for all new Firefox extensions.

The build emits it, so there is nothing to fill in at submission time:

```json
"data_collection_permissions": { "required": ["none"] }
```

`none` means the add-on collects and transmits no data. It is exclusive by
specification — it cannot be listed alongside any other data type — so it is the
whole declaration, and it matches what the Chrome form above says by ticking
nothing.

Two consequences worth knowing before changing it. An add-on that has used these
keys must keep using them in every later version. And because `none` is
exclusive, starting to collect anything means *removing* `none`, which makes
Firefox prompt every existing user for data consent on update.

The key also sets the minimum versions: it arrived in Firefox 140 on desktop and
142 on Android, and AMO warns per key when `strict_min_version` predates the keys
declared alongside it. Hence `gecko.strict_min_version: "140.0"` and
`gecko_android.strict_min_version: "142.0"`. This costs no real users — ESR 115
went end-of-life in March 2026, so everything still receiving security updates is
past both floors.

Verify a build against AMO's own linter before submitting, which catches this
class of thing without spending a review cycle:

```bash
npm run ext:lint
```

---

## AMO: source code submission

AMO asks whether the extension is built with a generator, bundler, template
engine or similar. **The answer is yes** — Vite bundles the popup and background
entries — so every Firefox upload must be accompanied by source.

What to upload: an archive of the repository at the tag or commit being
submitted, **excluding `node_modules` and `dist/`**. `package-lock.json` must be
in it; that is what lets a reviewer install the exact tool versions.

The build instructions live in `extension/README.md` under *Reproducing the
submitted bundle*, which is written for a reviewer rather than a contributor.
Nothing needs to be written fresh at submission time.

```bash
git archive --format=zip -o veriguard-source.zip extension-vX.Y.Z
```

`git archive` is the reliable way to produce this: it takes only tracked files,
so `node_modules`, `dist/`, `local.db` and `.env.local` cannot be swept in by a
stray glob, and it adds no macOS metadata.

Two properties this submission depends on, both worth re-checking before upload
rather than assuming:

- **The build is reproducible.** A clean clone, `npm ci`, `npm run icons`, `npm run ext:firefox`
  reproduces the uploaded bundle byte for byte, apart from `Icon.png`, which
  only the Safari build uses and packing removes. A reviewer diffs the two; if
  they differ, the submission is rejected.
- **The default env vars are the shipped ones.** `GECKO_ID` and `API_BASE` fall
  back to production values, so a reviewer who sets nothing gets exactly the
  submitted manifest.

---

## AMO: notes for reviewers

AMO reviews source, so tell them how to verify the central claim quickly.

```
The extension is unminified by design so it can be read directly.

Build (Node 22.12+): `npm ci`, `npm run icons`, `npm run ext:firefox` → extension/dist/firefox. The icons are generated, not committed, so the second step is required. The output has one file the upload does not, Icon.png, which only the Safari build uses.

The submitted archive is produced by `npm run ext:pack`, which zips that directory from inside it, so manifest.json is at the archive root and no editor or filesystem metadata is included. The extension is desktop-first: on Firefox for Android there is no menus API, so the toolbar popup is the only entry point and the context-menu code is skipped rather than failing.

The privacy claim is that the extension makes exactly one network request — a GET of /api/blocklist with no query string and no body — and that no checked content is ever transmitted. It is enforced by tests that grep the built bundle: see __tests__/extensionBundle.test.ts, which fails if a second fetch appears, if the one call gains a query or body, or if any other network primitive (XMLHttpRequest, sendBeacon, WebSocket, EventSource) reaches the bundle.

The manifest's content_security_policy restricts connect-src to one origin, so the browser enforces the same bound independently.

Rendering uses textContent and createElement throughout, never innerHTML. A test fails if a markup-execution sink reaches the bundle — the content rendered is a scam message the user pasted, so this is treated as hostile input.

Source: github.com/alekslinde/veriguard
```

---

## Screenshots

Chrome wants 1280×800 or 640×400; AMO accepts any size. Four, in this order —
the sequence is the argument, so keep it:

1. **A scam SMS, verdict likely_scam, evidence rows visible.** The core value,
   and the rows showing their weights are what distinguishes this from a
   black-box checker.
2. **The right-click menu on selected text.** The desktop entry point; not
   obvious from the popup alone. Shoot it on a desktop build — it does not
   exist on Firefox for Android, and a screenshot of a menu the viewer's
   browser cannot produce is worse than one fewer screenshot.
3. **A limited-coverage or unchecked-shortener notice.** Shows the extension
   admitting a gap. This is the honesty the listing claims, made visible.
4. **A clean verdict.** Demonstrates it is not a scaremonger, and that "looks
   good" still carries a caveat about new scams.

Do not screenshot a real person's message. Use the samples in the test suite.

AMO takes a caption per screenshot and uses it as the alt text, so each one
says what is on screen rather than restating the pitch:

1. A phishing text scored as likely a scam, with the rules that flagged it and
   what each one added.
2. Checking selected text from the right-click menu, without leaving the page.
3. A verdict saying plainly what it could not check — match this one to
   whichever gap you shot.
4. A link that raised nothing, with the reminder that a new scam won't match
   the rules either.

These echo the verdict wording in `messages/en.json` rather than
inventing labels for it — "likely a scam" and the caveat in (4) are the
product's own words. A caption promising a verdict the screen does not show is
the kind of mismatch a reviewer opens the image to check.

### The generated one

`npm run screenshot` produces the headline panel — suitable as the first
screenshot, or as the marketing image on the site — at each store's size:

| File | Size | Store |
| --- | --- | --- |
| `screenshot-verdict.png` | 1280×800 | Chrome Web Store |
| `screenshot-verdict-amo.png` | 2400×1800 | AMO (its maximum and recommended size) |

The two frames are different shapes, 16:10 against 4:3, so the second is not
the first upscaled: the wide one sets the copy beside the panel, the tall one
stacks it above. Both are drawn from one set of measurements and rendered at a
2× device scale factor, so the type is rasterised at full density rather than
resampled.

The tall frame drops the three feature points the wide one carries down its
left column. Stacked, the panel needs the height, and the points restate what
the panel is already showing — the signal rows and their weights are the
"shows its rules" claim demonstrated rather than asserted.

The panel is a mock, but its content is not written by hand. The verdict, the
score and every signal row come from calling the engine at build time, and the
verdict wording is read from `messages/en.json`. So a retuned weight or
a reworded string moves the image on the next run, instead of leaving it
claiming something the product stopped doing. It fails rather than redraws if
the sample stops scoring `likely_scam`, or if a verdict string it needs is
missing.

It also refuses to write a frame whose content does not clear its edges: the
page measures itself before each render, and a composition that would be
cropped fails the run instead of being saved with its first line shaved. That
check exists because the first version of the tall frame did exactly that, and
a PNG of the right dimensions gives nothing away about what is inside it.

**Caption**, for AMO's per-screenshot field:

> A link impersonating a bank, scored as likely a scam, with the rules that
> got it there and what each one added.

AMO shows this beneath the image and uses it as the alt text, so it describes
what is on screen rather than selling the product — someone reading it instead
of seeing it should learn the same thing. It names no score and no individual
rule: those are drawn from the engine at render time, and a caption repeating
them would be a second copy to keep in step, which is the drift the generated
image exists to avoid.

It says the link impersonates a bank, not that it is a "fake" or "sample" one.
In listing copy those words attach to the wrong noun — they read as a caveat
about the screenshot rather than a description of the link inside it, which
inverts the claim the image is making.

The remaining four are real captures and stay manual — a mock of the
right-click menu would be a picture of something that does not exist.

---

## Promotional tiles

Chrome only. AMO has no equivalent, and App Store Connect takes its own
assets.

Generated — run `npm run promo`, then upload from `store/`:

| File | Size | Where it appears |
| --- | --- | --- |
| `promo-small.png` | 440×280 | Search results and category listings |
| `promo-marquee.png` | 1400×560 | Editorial placement, if ever featured |

The small tile is the one that matters: **without it the store renders the
128px icon on a white card**, which puts an emerald-on-ink mark in the middle
of white space and shows none of the product.

They are typeset in the site's own faces, which the app loads through
`next/font` and never installs system-wide, so the generator reads the woff2
files out of the build and renders through a browser. It needs `.next/dev`
present — run `npm run dev` once first, or it exits telling you so.

The chip repeats the on-device claim because that is the listing's
load-bearing promise, and a tile is read before any description. Keep it
consistent with the short description above; if one changes, change both.

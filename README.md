# Veriguard

A no-nonsense scam detector. Paste a suspicious link, text message, phishing email, or scam phone number and get an instant verdict — no account required, check content kept nowhere, no data sold.

Detection is region-aware: local government domains, banks, phone number formats, and the scams actually in circulation, with full coverage for Australia, the UK, US, New Zealand and Ireland.

*Last reviewed: 2026-12-28.*

---

## What it does

### Scam Checker
Paste in anything that looks off — a link, a text, a whole email, a phone number, or a screenshot — and get back a verdict (safe / suspicious / likely scam — or unknown where there is no local coverage to give a clean bill of health) with a plain-English breakdown of every red flag found.

There's no input-type picker to fuss with. **The app works out what you gave it** and runs the right checks, tagging each thing it finds as a link 🔗, email 📧, phone 📞, or message 💬. Paste a blob with several of these in it and it'll analyse each one.

Under the hood it runs:

- **Links** — checks URLs against a live malware/phishing blocklist ([URLhaus](https://urlhaus.abuse.ch), from abuse.ch), URL-shortener expansion, suspicious TLDs, IP-address hosting, typosquatted brand domains, and phishing keywords. Defanged links (`hxxp://evil[.]tk`) and schemeless ones (`evil.tk/login`) are recognised too, so sharing a link safely doesn't cost you the check. The blocklist needs an abuse.ch Auth-Key (see [Running locally](#running-locally)), and it does not match on hosts that serve files for anyone, such as `github.com` or `drive.google.com` ([`lib/sharedHosts.ts`](lib/sharedHosts.ts)).
- **Text messages** — urgency language, reward bait, requests for sensitive info, embedded suspicious links, and government-agency impersonation.
- **Emails** — all the message checks plus sender-domain analysis, generic greetings, and **email authentication** (SPF / DKIM / DMARC) parsed straight from the raw headers. Forwarded emails are unwrapped back to the original scam, encoded and HTML bodies are read as the recipient would see them, and the worst result counts. **Tracking pixels** are detected and flagged. All of that happens in the app pipeline around the scorer.
- **Phone numbers** — line-type detection (mobile / fixed / VoIP / premium / free-call), region-specific premium-rate ranges, wangiri (one-ring) and premium-rate country risk, and spoofing-risk notes.

**Screenshots and QR codes:** drop or upload an image and it'll try to decode a QR code first (client-side via jsQR), then fall back to OCR (Tesseract.js) to pull out the text — then run all the checks above on whatever it finds. **Both run on your own device** — the image never leaves it. A server-side OCR fallback exists for browsers that can't run the WASM engine — or when on-device processing fails or times out.

**Forward it in:** on your phone? Forward a suspicious email to the app's inbox and it emails you back a plain verdict — including *why*, signal by signal, so you know what to look for next time. It's read on arrival and no copy is kept. (Available where inbound mail is enabled.)

### Region-aware detection

Detection is country-aware. A **region pack** ([`packages/detect/src/regions/`](packages/detect/src/regions/)) layers national signals — agencies, banks and brands, number-plan semantics, legitimate-domain allowlists, local campaigns — on top of a universal base set (generic urgency, "Hi Mum" voice-clone lures, URL shorteners, abused TLDs, phishing hosting).

| Region | Coverage |
| --- | --- |
| 🇦🇺 Australia, 🇬🇧 United Kingdom, 🇺🇸 United States, 🇳🇿 New Zealand, 🇮🇪 Ireland | `full` |
| 🇨🇦 Canada | `partial` |
| 21 further packs (see [`packages/detect/src/regions/`](packages/detect/src/regions/)) | `minimal` — agencies + reporting body |
| Everywhere else | `none` — base signals only |

The region comes from an explicit choice first, then a coarse country code from the edge, then a default; the IP itself is never read for region resolution. **Coverage is stated honestly:** where a pack is `partial`, `minimal` or `none`, a clean result is downgraded from "safe" to "unknown" and a notice explains that nothing matched *because no local rule exists* — plus the patterns to judge it yourself. If the geo guess is wrong (roaming, VPN), you can correct the region right there and re-run.

A region pack is **data, not logic** — the scoring engine is shared, only the signals change.

### Threat Radar

[`/radar`](app/radar/page.tsx) — campaigns actually circulating in the last few weeks: what the message looks like, what the tell is, and **whether we catch it yet** (`covered` / `partial` / `none` / `n/a`). Entries are promoted by hand from the weekly intel sweeps in [`docs/threat-intel/`](docs/), not auto-polled from vendor feeds, and only campaigns a person could plausibly *receive* qualify — infrastructure research stays in `docs/`. (Currently AU-authored; other regions fall back to empty.)

### Scam Calendar

[`/calendar`](app/calendar/page.tsx) — which scams spike and when: tax season from July 1, the Black Friday rush, Christmas parcel lures running into January. Each window is labelled `fixed`, `floating` or `elevated` so a soft seasonal trend never reads as a hard deadline.

Both the radar and the calendar are **strictly educational — neither touches scoring**. Seasonality raises a campaign's base rate, which is useful for a person to know and dangerous for a scorer to assume: a tax scam in March is still a scam, and a legitimate ATO email in July is still legitimate.

### Report a Scam
Seen something suspicious? Lodge a report so others can be warned. Submissions are protected against bots with rate limiting, a honeypot field, timing checks, and duplicate detection. Reports that score too low on our own detector (i.e. the content looks legit) are flagged for review rather than published.

### Learn
A [`/learn`](app/learn/page.tsx) guide covering how to spot scams, how email authentication (SPF/DKIM/DMARC) works, common tactics, what to do if you've been caught, and where to report.

### Interface language
The interface ships one neutral English voice. Strings follow the [next-intl](https://next-intl.dev) layout: one bundle per locale in [`messages/`](messages/), named by its language tag. `en.json` is the complete base bundle, and every other locale falls back to it key by key.

`en-simple.json` is a plain-language version of the check results, with shorter words and the next steps first. "Use simpler words" on the results switches to it, and the choice is saved on the device. The findings themselves come from the engine and read the same in both.

---

## Latest submissions

The [/submissions](app/submissions/page.tsx) page shows a live feed of the most recent community-reported scams. Contact emails, IP addresses, and any other structured PII are automatically stripped from descriptions before display.

The same data is available as same-origin JSON at `GET /api/reports?limit=25` (max 100).

---

## Running locally

```bash
npm install
npm run dev
```

No database setup needed for local dev — the app falls back to a local SQLite file (`local.db`) automatically.

For a persistent database (staging or production), create a free database at [turso.tech](https://turso.tech), then:

```bash
cp .env.local.example .env.local
# fill in TURSO_DATABASE_URL and TURSO_AUTH_TOKEN
```

The schema is created automatically on first run — no migration runner (small inline `ALTER`s handle older dev databases).

Open [http://localhost:3000](http://localhost:3000).

### URLhaus blocklist (`URLHAUS_AUTH_KEY`)

The blocklist export needs a free Auth-Key from [auth.abuse.ch](https://auth.abuse.ch), set as `URLHAUS_AUTH_KEY` in `.env.local`. Without it checks still run, without this one signal, and a clean result says so.

### Cross-origin access (`CORS_ALLOWED_ORIGINS`)

Two routes answer cross-origin requests:

- `/api/blocklist` answers any origin. It is the same public list for everyone,
  takes no input, and is what the browser extension downloads. Firefox gives an
  extension a different origin on every install, so an allowlist cannot name it.
- `/api/check` answers only origins named in `CORS_ALLOWED_ORIGINS`
  (comma-separated). The site's own origin is always allowed and does not need
  listing. Leave it unset unless another web client needs to call this route; the
  extension does not, because it scores on the device.

```bash
CORS_ALLOWED_ORIGINS=https://app.example
```

Two things `/api/check` deliberately will not do, both in [`lib/cors.ts`](lib/cors.ts):
there is **no wildcard and no scheme-only matching** — allowing "any
`chrome-extension://`" would let every extension on a user's machine call the
API with that user's IP and rate budget — and **credentials are never allowed**,
since the API is unauthenticated and should not imply otherwise.

The write paths (`/api/report`, `/api/bug`, `/api/ocr`) stay same-origin.

### Versioning

Each shippable part — app, engine, MCP server, extension, email worker — carries
its own version, and none is edited by hand: the type of your commit decides the
bump, and `npm run release` writes the version, tag and changelog. See
[`docs/versioning.md`](docs/versioning.md) — the rule is framed around what a
*user* would notice, not what would break a build, since the consumers here are
people relying on a verdict — and [`docs/releases.md`](docs/releases.md) for how
a release ships.

### Handy commands

```bash
npm test           # run the Vitest suite
npm run typecheck  # check the types
npm run lint       # ESLint (Next core-web-vitals + TypeScript)
npm run eval       # score the example corpus (see eval/README.md)
npm run seed       # seed the database with sample reports
npm run build      # production build
```

---

## Tech stack

- [Next.js 16](https://nextjs.org) (App Router) + [React 19](https://react.dev)
- TypeScript (strict) + [Tailwind CSS v4](https://tailwindcss.com)
- [Vitest](https://vitest.dev) for tests
- [libSQL / Turso](https://turso.tech) in prod, local SQLite fallback in dev
- [libphonenumber-js](https://github.com/catamphetamine/libphonenumber-js) — number parsing and line-type lookup (a static table, not a model)
- [jsQR](https://github.com/cozmo/jsQR) — client-side QR code decoding
- [Tesseract.js](https://tesseract.projectnaptha.com) — client-side OCR for screenshot uploads
- [URLhaus](https://urlhaus.abuse.ch) (abuse.ch) — live malware/phishing URL blocklist

---

## Detection logic

All scam detection is **rule-based** and runs in [`packages/detect/`](packages/detect/) — chiefly [`scamDetector.ts`](packages/detect/src/scamDetector.ts), with [`phoneIntel.ts`](packages/detect/src/phoneIntel.ts), [`emailHeaders.ts`](packages/detect/src/emailHeaders.ts), [`urlSanitizer.ts`](packages/detect/src/urlSanitizer.ts), and the per-country signal data in [`packages/detect/src/regions/`](packages/detect/src/regions/). It uses keyword lists, domain allowlists/denylists, regex patterns, and a weighted scoring system. **No models in the scoring path today** — and no user content sent to any third party for scoring. ML, NLP or LLM help is on the table wherever it can meet that same privacy bar.

The educational modules — [`threatRadar.ts`](lib/threatRadar.ts) and [`scamCalendar.ts`](lib/scamCalendar.ts) — are deliberately kept out of that path. Neither is imported by the scorer.

A check on the website is scored on Veriguard's own server and not kept; the browser extension scores on your device. The only outbound calls scoring makes are to fixed, trusted infrastructure — the URLhaus blocklist (abuse.ch) and HEAD requests to a whitelist of known URL-shortener hosts to expand short links. Neither sends what you paste to anyone for analysis: the blocklist is downloaded whole, and a shortener is asked only about its own link.

**That promise is enforced, not just stated.** [`__tests__/privacyInvariant.test.ts`](__tests__/privacyInvariant.test.ts) runs the real engine over real scam inputs with the network intercepted and fails the build if any host from the submitted content, other than an allowlisted URL shortener, is contacted; a lint rule bans Node's network modules from the detector entirely, covering the DNS and socket paths the test can't see. The engine takes its network transport as an argument, so with none supplied it cannot reach the network at all.

Because the logic is heuristic and transparent, it's intentionally open source — obscuring the keyword lists wouldn't stop sophisticated scammers (who already know what triggers spam filters), but it would make it harder for the community to contribute improvements.

---

## Licence

Veriguard is open source, in parts, so each part can be reused the way that suits it:

| Part | Licence |
| --- | --- |
| Web app, inbound-email worker, scripts and tests | [AGPL-3.0-or-later](LICENSES/AGPL-3.0-or-later.txt) |
| Detection engine and MCP server ([`packages/`](packages/), published to npm) | [Apache-2.0](LICENSES/Apache-2.0.txt) |
| Browser extension ([`extension/`](extension/)) | [MPL-2.0](LICENSES/MPL-2.0.txt) |
| Threat-intel sweeps, scam-calendar notes and interface copy ([`docs/`](docs/), [`messages/`](messages/)) | [CC BY-SA 4.0](LICENSES/CC-BY-SA-4.0.txt) |
| The Veriguard name, logo and icons | Not open source; see [TRADEMARKS.md](TRADEMARKS.md) |

The engine is permissive so anyone can build on it. The app is AGPL so a modified copy run as a public service shares its changes too. Every source file states its licence in an SPDX header, and [`REUSE.toml`](REUSE.toml) covers the rest. Third-party material (the Public Suffix List, Tesseract language data, libphonenumber-js) is credited in [`NOTICE`](NOTICE).

Releases before 2 October 2026 (up to app v0.36.0) were licensed under Apache-2.0 as a whole, and remain licensed under it. The licences above apply to everything released since.

Copyright 2026 Aleksandr Linde. Contributions are accepted under the licence of the part they change, with a [DCO sign-off](CONTRIBUTING.md#licensing-and-sign-off).

---

## Disclaimer

This tool gives a best-effort check — it does not guarantee 100% detection of every scam, and scammers constantly change their tactics. **Never rely solely on this tool.** When in doubt: don't click, don't call back, don't share.

For authoritative reporting:
- [Scamwatch (ACCC)](https://www.scamwatch.gov.au)
- [ReportCyber (ASD)](https://www.cyber.gov.au/report)
- [IDCARE (identity theft)](https://www.idcare.org)

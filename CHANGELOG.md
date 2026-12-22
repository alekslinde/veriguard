# Changelog

## [0.42.0](https://github.com/alekslinde/veriguard/compare/app-v0.41.0...app-v0.42.0) (2026-12-22)


### Features

* **detector:** note brands on foreign endings ([#605](https://github.com/alekslinde/veriguard/pull/605)) ([a0bc93f](https://github.com/alekslinde/veriguard/commit/a0bc93f52a82df3be787235d2d81fb67672b6de8))
* **detector:** flag fees to release held funds ([#604](https://github.com/alekslinde/veriguard/pull/604)) ([74b25f1](https://github.com/alekslinde/veriguard/commit/74b25f1e2648943b6d29f718bc673ad1a981ac64))
* **detector:** flag Arbitrox and Arbivex ([#603](https://github.com/alekslinde/veriguard/pull/603)) ([1ef0a3c](https://github.com/alekslinde/veriguard/commit/1ef0a3cd8be90e9355fe08d08c6c7dfa08a235c6))
* **detector:** flag ASIC-listed fake AI platforms ([#601](https://github.com/alekslinde/veriguard/pull/601)) ([7e3445e](https://github.com/alekslinde/veriguard/commit/7e3445e3028ed8d4429b3ad8402b93646f38924b))
* **detector:** flag cloned stores and CISA scams ([#600](https://github.com/alekslinde/veriguard/pull/600)) ([42c6f17](https://github.com/alekslinde/veriguard/commit/42c6f175ea6bc48694bf0d4d99904782734128a9))
* **detector:** cite TH's no-link policy ([#581](https://github.com/alekslinde/veriguard/pull/581)) ([2429ad0](https://github.com/alekslinde/veriguard/commit/2429ad01189dd0016cf69c8a1bafb78535524cbe))
* **detector:** flag wallet-update and endorsement scams ([#580](https://github.com/alekslinde/veriguard/pull/580)) ([99d277a](https://github.com/alekslinde/veriguard/commit/99d277a8097044de4899e050922f5192c72f9b59))
* **detector:** flag IC3 impersonation, fix dead case-sensitive authorities (#495, #496) ([#500](https://github.com/alekslinde/veriguard/pull/500)) ([6e8b2b5](https://github.com/alekslinde/veriguard/commit/6e8b2b516dd4650520bb4b157c70c5979b0d4f33))
* **config:** register tier-1 feeds, and fail an unreadable one ([#490](https://github.com/alekslinde/veriguard/pull/490)) ([095462e](https://github.com/alekslinde/veriguard/commit/095462e3cca074c31a243e053cd40e58629659dc))

### Fixes

* **detector:** trim bare links in linear time ([#606](https://github.com/alekslinde/veriguard/pull/606)) ([f9a42aa](https://github.com/alekslinde/veriguard/commit/f9a42aa99c7757100eef25761388d4581a2262ca))
* **config:** review roadmap PRs once, not per push ([#596](https://github.com/alekslinde/veriguard/pull/596)) ([30915b3](https://github.com/alekslinde/veriguard/commit/30915b38f52e9b044fc00cb538fdd70c291868a4))
* **config:** surface failed roadmap reviews ([#595](https://github.com/alekslinde/veriguard/pull/595)) ([62623a3](https://github.com/alekslinde/veriguard/commit/62623a30d05b3eeebeab21fd69611708cd0e372c))
* **detector:** stop flagging Thailand Post's own links ([#582](https://github.com/alekslinde/veriguard/pull/582)) ([b24f6e5](https://github.com/alekslinde/veriguard/commit/b24f6e5dbeef74d4c629999c72ba0e778e6d67b4))
* **detector:** score invoice redirects without IDs ([#579](https://github.com/alekslinde/veriguard/pull/579)) ([e386043](https://github.com/alekslinde/veriguard/commit/e386043f10cf0becd464a2773598f8f6fdc17896))
* **detector:** decode punycode before script check ([#578](https://github.com/alekslinde/veriguard/pull/578)) ([84a13a4](https://github.com/alekslinde/veriguard/commit/84a13a4bde43390e447eec2ef490125e722979b3))
* **detector:** close Dec 6 sweep brand gaps ([#577](https://github.com/alekslinde/veriguard/pull/577)) ([8c3d997](https://github.com/alekslinde/veriguard/commit/8c3d9975fdccb6780ac58c2c5c19d0e288dfd605))
* **detector:** read a link's host without the punctuation after it ([#560](https://github.com/alekslinde/veriguard/pull/560)) ([34f5ae5](https://github.com/alekslinde/veriguard/commit/34f5ae5c7936cd4f73d4fe66f00b32c6d68f230b))
* **detector:** stop a short brand entry reading a longer one's site as a squat ([#559](https://github.com/alekslinde/veriguard/pull/559)) ([81477b5](https://github.com/alekslinde/veriguard/commit/81477b5d295d5fb970a99d0dcf09b17431cb234d))
* **detector:** stop a brand's own-site link corroborating its mention ([#558](https://github.com/alekslinde/veriguard/pull/558)) ([85363fc](https://github.com/alekslinde/veriguard/commit/85363fc9d547cb9abb4b58cbab3cc33b66532337))
* **detector:** treat government-only suffixes as official SMS links ([#557](https://github.com/alekslinde/veriguard/pull/557)) ([360c518](https://github.com/alekslinde/veriguard/commit/360c5183452d5e03d5fa50cbd46857d1368d52d4))
* **detector:** close six Nov 2026 sweep word-list gaps ([#556](https://github.com/alekslinde/veriguard/pull/556)) ([a0acedb](https://github.com/alekslinde/veriguard/commit/a0acedb34484acee04353c05a7984c02aecd8a1a))
* **detector:** close four Nov 2026 sweep gaps (3 TLDs, 2 AU platforms) ([#555](https://github.com/alekslinde/veriguard/pull/555)) ([5d9855e](https://github.com/alekslinde/veriguard/commit/5d9855e03eb2d5bc0d86a31bea120914cb163ed8))
* **deps:** bump cross-spawn to 7.1.2 for GHSA-ghv9-86vm-4v8m ([#554](https://github.com/alekslinde/veriguard/pull/554)) ([035fedb](https://github.com/alekslinde/veriguard/commit/035fedb16bee6f623ca2fc5365ee0409b543d319))
* **detector:** score property-settlement payment redirection ([#527](https://github.com/alekslinde/veriguard/pull/527)) ([571aa25](https://github.com/alekslinde/veriguard/commit/571aa25d92bcb60fe88a80b793f6103a7afb055a))
* **detector:** close three GB/US/CA gaps from the Nov 8 sweep ([#524](https://github.com/alekslinde/veriguard/pull/524)) ([5ae7e9c](https://github.com/alekslinde/veriguard/commit/5ae7e9c86c041b4bcf3e3d0d810bd8d5a6be5a19))
* **detector:** close three AU/IE detection gaps from the Nov 2 sweep ([#513](https://github.com/alekslinde/veriguard/pull/513)) ([285c39e](https://github.com/alekslinde/veriguard/commit/285c39e5f0d87e640e3e032fbc3d416ab9c7677b))
* **detector:** point TH and NG reporting links at live official pages ([#505](https://github.com/alekslinde/veriguard/pull/505)) ([9cc668a](https://github.com/alekslinde/veriguard/commit/9cc668a8c3dfb1955c2c036594453fdee5fd651f))
* **config:** deploy from the tag's commit, and push releases one at a time ([#484](https://github.com/alekslinde/veriguard/pull/484)) ([5f404f9](https://github.com/alekslinde/veriguard/commit/5f404f92ab5acdb1520aa9597d9b453752901612))

### Performance

* **detector:** find .svg filenames in linear time ([#573](https://github.com/alekslinde/veriguard/pull/573)) ([50d50a3](https://github.com/alekslinde/veriguard/commit/50d50a307cb0a3b78e20efa6b943b78611684031))

## [0.41.0](https://github.com/alekslinde/veriguard/compare/app-v0.40.0...app-v0.41.0) (2026-10-18)


### Features

* **ui:** promote 2026-10-18 sweep to radar and calendar ([#480](https://github.com/alekslinde/veriguard/pull/480)) ([84e85a2](https://github.com/alekslinde/veriguard/commit/84e85a29632fd506187ab33e5df47ac8b276cd40))
* **ui:** promote 2026-10-16 sweep to radar and calendar ([#474](https://github.com/alekslinde/veriguard/pull/474)) ([c5e18d1](https://github.com/alekslinde/veriguard/commit/c5e18d149c14e0f35a03d7435993a6f2456eb962))
* **detector:** score the callback-SMS composite (#463) ([#468](https://github.com/alekslinde/veriguard/pull/468)) ([b721e6f](https://github.com/alekslinde/veriguard/commit/b721e6fbd8eab1e420595f72dd617b01be2c68be))
* **detector:** catch netbank lookalike logon domains ([#466](https://github.com/alekslinde/veriguard/pull/466)) ([6b2c2f4](https://github.com/alekslinde/veriguard/commit/6b2c2f432c8b7e53dbc5eac56e14cb5bf5f4a099))
* **detector:** separate language coverage from pack depth ([#461](https://github.com/alekslinde/veriguard/pull/461)) ([523721f](https://github.com/alekslinde/veriguard/commit/523721f4ab537111940905d51fd5e1fd8f399a29))
* **detector:** three NLP-assessment items — confusables, language ID, stemmer ([#441](https://github.com/alekslinde/veriguard/pull/441)) ([04dbf6f](https://github.com/alekslinde/veriguard/commit/04dbf6f9f833eb07c83273e19906b7d37e18a144))
* **detector:** flag NCSC impersonation (NZ) ([#436](https://github.com/alekslinde/veriguard/pull/436)) ([1cb4d03](https://github.com/alekslinde/veriguard/commit/1cb4d031332f5ba2fb93d821663390bbb034cf41))
* **detector:** flag recovered funds held for a release fee ([#435](https://github.com/alekslinde/veriguard/pull/435)) ([a590e2b](https://github.com/alekslinde/veriguard/commit/a590e2bc1114c6766721b9f729ef144ce084aba8))
* **detector:** flag scam coaching and "money laundering case" wording ([#434](https://github.com/alekslinde/veriguard/pull/434)) ([80f2761](https://github.com/alekslinde/veriguard/commit/80f2761d237f1b5d613a21d1fb5d456a42270fb7))
* **detector:** flag AUSTRAC impersonation and agency WhatsApp hand-offs (AU) ([#433](https://github.com/alekslinde/veriguard/pull/433)) ([8f1ec11](https://github.com/alekslinde/veriguard/commit/8f1ec11d0a14fb06061ca7d8a8212ebf038b8bc7))

### Fixes

* **detector:** add .info/.works to SUSPICIOUS_TLDS ([#479](https://github.com/alekslinde/veriguard/pull/479)) ([e12fa47](https://github.com/alekslinde/veriguard/commit/e12fa47ce6c91f26ec2659db4ecfa18a77ac0f59))
* **detector:** stop a corroborated deferred row escaping the email discount ([#473](https://github.com/alekslinde/veriguard/pull/473)) ([9c386e7](https://github.com/alekslinde/veriguard/commit/9c386e750332fd8e608b479b4d85a4586bb61d96))
* **docs:** update dead CTM360 reports URL ([#462](https://github.com/alekslinde/veriguard/pull/462)) ([e036f2d](https://github.com/alekslinde/veriguard/commit/e036f2de3072b665fea9867a4a32b9e9f614b19b))
* **ui:** make the email guide tabs keyboard-operable ([#451](https://github.com/alekslinde/veriguard/pull/451)) ([7282756](https://github.com/alekslinde/veriguard/commit/7282756347dbeaba690dc8b44c6b59e9b5e589f9))
* **deps:** bump sharp to ^0.35.5 for GHSA-wq5f-xc86-pv6w ([#449](https://github.com/alekslinde/veriguard/pull/449)) ([189be20](https://github.com/alekslinde/veriguard/commit/189be207e04f1a8449ea399853b78124db3005c4))
* **detector:** flag AE agency WhatsApp hand-off ([#448](https://github.com/alekslinde/veriguard/pull/448)) ([133c146](https://github.com/alekslinde/veriguard/commit/133c146bcdc320bbca3979332a214955606cf621))
* **detector:** point NZ reporting copy at the NCSC, not CERT NZ ([#440](https://github.com/alekslinde/veriguard/pull/440)) ([b1c3b5f](https://github.com/alekslinde/veriguard/commit/b1c3b5fbc8939d6bcc9f553c186d45e872c88b10))
* **threat-intel:** close gaps in the sweep brief and source checks ([#437](https://github.com/alekslinde/veriguard/pull/437)) ([de30c6f](https://github.com/alekslinde/veriguard/commit/de30c6f6c0c346df277fd0afcdf3c2114da3392f))

## [0.40.0](https://github.com/alekslinde/veriguard/compare/app-v0.39.3...app-v0.40.0) (2026-10-06)


### Features

* **threat-intel:** sweep brief and region research rotation ([#430](https://github.com/alekslinde/veriguard/issues/430)) ([f65a878](https://github.com/alekslinde/veriguard/commit/f65a878d49be2226311cbd97643b0d763338b118))


### Fixes

* **threat-intel:** share the source checker's rot rule with the calendar check ([#431](https://github.com/alekslinde/veriguard/issues/431)) ([260f5ef](https://github.com/alekslinde/veriguard/commit/260f5efe6d2e57fbcfb3a1402bb1d9ff40b7c44d))

## [0.39.3](https://github.com/alekslinde/veriguard/compare/app-v0.39.2...app-v0.39.3) (2026-10-06)


### Fixes

* **config:** ship mcp's bundled lib code as Apache-2.0, link package docs ([#418](https://github.com/alekslinde/veriguard/issues/418)) ([4bdb288](https://github.com/alekslinde/veriguard/commit/4bdb2880ae64981f9ba887362e8032a437708b35))
* **threat-intel:** stop reporting live sources as dead in the source check ([#422](https://github.com/alekslinde/veriguard/issues/422)) ([9179e16](https://github.com/alekslinde/veriguard/commit/9179e16097e74e3117820993db78e83769637468))

## [0.39.2](https://github.com/alekslinde/veriguard/compare/app-v0.39.1...app-v0.39.2) (2026-10-06)


### Fixes

* **config:** bump source-map-js to 1.2.2 for GHSA-68fv-2mgg-jv7q ([#408](https://github.com/alekslinde/veriguard/issues/408)) ([23b56d8](https://github.com/alekslinde/veriguard/commit/23b56d83f61aebd25d4484cd19587399f4c185d7))
* **config:** generate extension icons before packing the store zips ([#409](https://github.com/alekslinde/veriguard/issues/409)) ([b0a9ff0](https://github.com/alekslinde/veriguard/commit/b0a9ff03a97f2050b7157a767c86004bfa52dfb0))

## [0.39.1](https://github.com/alekslinde/veriguard/compare/app-v0.39.0...app-v0.39.1) (2026-10-03)


### Fixes

* **ui:** stop every page's column taking its width from its content ([#400](https://github.com/alekslinde/veriguard/issues/400)) ([f9b367e](https://github.com/alekslinde/veriguard/commit/f9b367e18a5216d8cb5beecdf8ca355ddf5a42f1))

## [0.39.0](https://github.com/alekslinde/veriguard/compare/app-v0.38.0...app-v0.39.0) (2026-10-02)


### Features

* **config:** adopt release-please for all five parts ([293d8d5](https://github.com/alekslinde/veriguard/commit/293d8d5320be53dc50f109d52f39afe0c88e1ca6), [0deb91c](https://github.com/alekslinde/veriguard/commit/0deb91c88ce1dbe22417b0f5f9d53bfe26d1c6d3))

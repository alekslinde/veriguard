# Changelog

## [0.4.0](https://github.com/alekslinde/veriguard/compare/engine-v0.3.0...engine-v0.4.0) (2026-12-22)


### Features

* **detector:** note brands on foreign endings ([#605](https://github.com/alekslinde/veriguard/pull/605)) ([a0bc93f](https://github.com/alekslinde/veriguard/commit/a0bc93f52a82df3be787235d2d81fb67672b6de8))
* **detector:** flag fees to release held funds ([#604](https://github.com/alekslinde/veriguard/pull/604)) ([74b25f1](https://github.com/alekslinde/veriguard/commit/74b25f1e2648943b6d29f718bc673ad1a981ac64))
* **detector:** flag Arbitrox and Arbivex ([#603](https://github.com/alekslinde/veriguard/pull/603)) ([1ef0a3c](https://github.com/alekslinde/veriguard/commit/1ef0a3cd8be90e9355fe08d08c6c7dfa08a235c6))
* **detector:** flag ASIC-listed fake AI platforms ([#601](https://github.com/alekslinde/veriguard/pull/601)) ([7e3445e](https://github.com/alekslinde/veriguard/commit/7e3445e3028ed8d4429b3ad8402b93646f38924b))
* **detector:** flag cloned stores and CISA scams ([#600](https://github.com/alekslinde/veriguard/pull/600)) ([42c6f17](https://github.com/alekslinde/veriguard/commit/42c6f175ea6bc48694bf0d4d99904782734128a9))
* **detector:** cite TH's no-link policy ([#581](https://github.com/alekslinde/veriguard/pull/581)) ([2429ad0](https://github.com/alekslinde/veriguard/commit/2429ad01189dd0016cf69c8a1bafb78535524cbe))
* **detector:** flag wallet-update and endorsement scams ([#580](https://github.com/alekslinde/veriguard/pull/580)) ([99d277a](https://github.com/alekslinde/veriguard/commit/99d277a8097044de4899e050922f5192c72f9b59))
* **detector:** flag IC3 impersonation, fix dead case-sensitive authorities (#495, #496) ([#500](https://github.com/alekslinde/veriguard/pull/500)) ([6e8b2b5](https://github.com/alekslinde/veriguard/commit/6e8b2b516dd4650520bb4b157c70c5979b0d4f33))

### Fixes

* **detector:** trim bare links in linear time ([#606](https://github.com/alekslinde/veriguard/pull/606)) ([f9a42aa](https://github.com/alekslinde/veriguard/commit/f9a42aa99c7757100eef25761388d4581a2262ca))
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
* **detector:** score property-settlement payment redirection ([#527](https://github.com/alekslinde/veriguard/pull/527)) ([571aa25](https://github.com/alekslinde/veriguard/commit/571aa25d92bcb60fe88a80b793f6103a7afb055a))
* **detector:** close three GB/US/CA gaps from the Nov 8 sweep ([#524](https://github.com/alekslinde/veriguard/pull/524)) ([5ae7e9c](https://github.com/alekslinde/veriguard/commit/5ae7e9c86c041b4bcf3e3d0d810bd8d5a6be5a19))
* **detector:** close three AU/IE detection gaps from the Nov 2 sweep ([#513](https://github.com/alekslinde/veriguard/pull/513)) ([285c39e](https://github.com/alekslinde/veriguard/commit/285c39e5f0d87e640e3e032fbc3d416ab9c7677b))
* **detector:** point TH and NG reporting links at live official pages ([#505](https://github.com/alekslinde/veriguard/pull/505)) ([9cc668a](https://github.com/alekslinde/veriguard/commit/9cc668a8c3dfb1955c2c036594453fdee5fd651f))

### Performance

* **detector:** find .svg filenames in linear time ([#573](https://github.com/alekslinde/veriguard/pull/573)) ([50d50a3](https://github.com/alekslinde/veriguard/commit/50d50a307cb0a3b78e20efa6b943b78611684031))

## [0.3.0](https://github.com/alekslinde/veriguard/compare/engine-v0.2.1...engine-v0.3.0) (2026-10-18)


### Features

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
* **detector:** flag AE agency WhatsApp hand-off ([#448](https://github.com/alekslinde/veriguard/pull/448)) ([133c146](https://github.com/alekslinde/veriguard/commit/133c146bcdc320bbca3979332a214955606cf621))
* **detector:** point NZ reporting copy at the NCSC, not CERT NZ ([#440](https://github.com/alekslinde/veriguard/pull/440)) ([b1c3b5f](https://github.com/alekslinde/veriguard/commit/b1c3b5fbc8939d6bcc9f553c186d45e872c88b10))

## [0.2.1](https://github.com/alekslinde/veriguard/compare/engine-v0.2.0...engine-v0.2.1) (2026-10-06)


### Fixes

* **config:** ship mcp's bundled lib code as Apache-2.0, link package docs ([#418](https://github.com/alekslinde/veriguard/issues/418)) ([4bdb288](https://github.com/alekslinde/veriguard/commit/4bdb2880ae64981f9ba887362e8032a437708b35))

## [0.2.0](https://github.com/alekslinde/veriguard/compare/engine-v0.1.1...engine-v0.2.0) (2026-10-06)


### Features

* **api:** publish @veriguard/detect and @veriguard/mcp ([8c89eb9](https://github.com/alekslinde/veriguard/commit/8c89eb9301ebc100016f163280df0fdfa952c7e3))


### Fixes

* **detector:** remove backtracking blowup in four message patterns, and anchor the digit run in the counted voicemail rule ([049bf2c](https://github.com/alekslinde/veriguard/commit/049bf2ceb9364c1bea141ad39cd5d25c6fa5b600), [cb75715](https://github.com/alekslinde/veriguard/commit/cb757150b849bc184b06736d3d447c2660ff0205), [d80de5c](https://github.com/alekslinde/veriguard/commit/d80de5c35d369023f0dbfc8823f87353ebf258f9))

# Changelog

## [0.43.1](https://github.com/alekslinde/veriguard/compare/app-v0.43.0...app-v0.43.1) (2027-01-02)


### Fixes

* **api:** don't hold a check up for the blocklist ([#684](https://github.com/alekslinde/veriguard/pull/684)) ([c9b233a](https://github.com/alekslinde/veriguard/commit/c9b233a5595ff67f8679c32c845d6e1912756c6b))

## [0.43.0](https://github.com/alekslinde/veriguard/compare/app-v0.42.0...app-v0.43.0) (2027-01-02)


### Features

* **detector:** catch story scams in new words ([#679](https://github.com/alekslinde/veriguard/pull/679)) ([1cdbb87](https://github.com/alekslinde/veriguard/commit/1cdbb876dad3d0034b592b178c46279e2e6a506d))
* **detector:** flag fake BancoPosta texts ([#673](https://github.com/alekslinde/veriguard/pull/673)) ([a4968e7](https://github.com/alekslinde/veriguard/commit/a4968e7028c6456311b8906f0c6e2abdac85775e))
* **email:** fill in the whole report form ([#672](https://github.com/alekslinde/veriguard/pull/672)) ([2116912](https://github.com/alekslinde/veriguard/commit/2116912724d557e60c4a5c51bf73d9a21db6bea4))
* **email:** make the verdict reply readable ([#671](https://github.com/alekslinde/veriguard/pull/671)) ([7f59ad8](https://github.com/alekslinde/veriguard/commit/7f59ad8032f0ae0c1884783b8d8796c01f7c351d))
* **detector:** flag fake charity appeals and US WhatsApp handoffs ([#668](https://github.com/alekslinde/veriguard/pull/668)) ([5c4a14b](https://github.com/alekslinde/veriguard/commit/5c4a14b14b9779b8750a1a274a84d7fc4888913d))
* **detector:** flag jobs you have to pay for ([#667](https://github.com/alekslinde/veriguard/pull/667)) ([d85cb93](https://github.com/alekslinde/veriguard/commit/d85cb932fb231869ebde6ec799a07752e7607b82))
* **detector:** reword findings in plain words ([#638](https://github.com/alekslinde/veriguard/pull/638)) ([fd5c1e4](https://github.com/alekslinde/veriguard/commit/fd5c1e4d53912c9497a9fa93e227d648be4fe7bd))
* **ui:** add plain-language verdicts ([#637](https://github.com/alekslinde/veriguard/pull/637)) ([3e4dbbb](https://github.com/alekslinde/veriguard/commit/3e4dbbb8eae9336e7aa20f891aa2fcd93dd586da))
* **detector:** catch five pressure scripts ([#627](https://github.com/alekslinde/veriguard/pull/627)) ([3699945](https://github.com/alekslinde/veriguard/commit/3699945c2e1be3cd985b90c08750454e493a5f88))
* **detector:** flag fees paid up front ([#626](https://github.com/alekslinde/veriguard/pull/626)) ([683078c](https://github.com/alekslinde/veriguard/commit/683078c36d6f053395b26cd9af5eecd5a53f95bb))
* **detector:** warn on easy-money offers ([#625](https://github.com/alekslinde/veriguard/pull/625)) ([4ae82a8](https://github.com/alekslinde/veriguard/commit/4ae82a8a362a07e8086efc56bbe6325dd7bd5488))
* **detector:** add four coercion scripts ([#623](https://github.com/alekslinde/veriguard/pull/623)) ([ca0f72e](https://github.com/alekslinde/veriguard/commit/ca0f72e2e7724765b7a090bdfd7befe7d9fd8360))
* **detector:** add sweep gaps that passed FP tests ([#620](https://github.com/alekslinde/veriguard/pull/620)) ([45bef80](https://github.com/alekslinde/veriguard/commit/45bef80c6e9591fe7c10c07604bffb2f991283c2))
* **detector:** close smaller sweep gaps ([#617](https://github.com/alekslinde/veriguard/pull/617)) ([e7c86a3](https://github.com/alekslinde/veriguard/commit/e7c86a359caa17bc6f404c2337acbc2aed3c82ad))

### Fixes

* **detector:** leave prize news and advice alone ([#680](https://github.com/alekslinde/veriguard/pull/680)) ([ea07e50](https://github.com/alekslinde/veriguard/commit/ea07e50422dfbb59e48a9b5002e44ada17a98a67))
* **detector:** don't call unlisted numbers made up ([#678](https://github.com/alekslinde/veriguard/pull/678)) ([06c600d](https://github.com/alekslinde/veriguard/commit/06c600d75de4a7ed636a6e3e163e6027283073ce))
* **detector:** leave everyday messages alone ([#674](https://github.com/alekslinde/veriguard/pull/674)) ([9e7fcd8](https://github.com/alekslinde/veriguard/commit/9e7fcd88419f2cc35fb763c620c1b671d4dfeed0))
* **email:** show links whole in the reply ([#670](https://github.com/alekslinde/veriguard/pull/670)) ([a5c1d5c](https://github.com/alekslinde/veriguard/commit/a5c1d5ca85ac7bea68dd54f38ba1f41e5d156699))
* **detector:** allow replies to the same company ([#664](https://github.com/alekslinde/veriguard/pull/664)) ([0401016](https://github.com/alekslinde/veriguard/commit/0401016a0b2b16c38ecac70d5a6e1bc796a39a3c))
* **detector:** show each header check's points ([#663](https://github.com/alekslinde/veriguard/pull/663)) ([5f2e227](https://github.com/alekslinde/veriguard/commit/5f2e227c38574c94eb3cb3c8e6db04fee33d212f))
* **detector:** read inner links as browsers do ([#662](https://github.com/alekslinde/veriguard/pull/662)) ([416b407](https://github.com/alekslinde/veriguard/commit/416b407c3101087e2817e681cf9109f6a43474ec))
* **detector:** read IPFS and IPv6 hosts ([#661](https://github.com/alekslinde/veriguard/pull/661)) ([da31494](https://github.com/alekslinde/veriguard/commit/da31494fba75d5a55fdcfb6e30f6f6a5841709e6))
* **detector:** read fake-bill amounts as written ([#657](https://github.com/alekslinde/veriguard/pull/657)) ([8469006](https://github.com/alekslinde/veriguard/commit/84690062aed4d886cec21b6d713d4372b726d17b))
* **detector:** end two false alarms ([#648](https://github.com/alekslinde/veriguard/pull/648)) ([0ea5090](https://github.com/alekslinde/veriguard/commit/0ea50902259595a410270abbbf5ddee82ed65ba6))
* **detector:** judge demands beside a warning ([#647](https://github.com/alekslinde/veriguard/pull/647)) ([b2ca6b7](https://github.com/alekslinde/veriguard/commit/b2ca6b7acaeec77c78d72658c07da6dd59f69314))
* **detector:** end two call-prompt false alarms ([#645](https://github.com/alekslinde/veriguard/pull/645)) ([942830e](https://github.com/alekslinde/veriguard/commit/942830ee5f44f9aa53a15fc1a43843da8a640687))
* **detector:** read fee amounts and account no ([#642](https://github.com/alekslinde/veriguard/pull/642)) ([8b07232](https://github.com/alekslinde/veriguard/commit/8b0723237471818e4333b3112f06a557fcc29323))
* **email:** score the email inside another ([#635](https://github.com/alekslinde/veriguard/pull/635)) ([25eae76](https://github.com/alekslinde/veriguard/commit/25eae7666b17a2699c20519d3f7dda804dc70db2))
* **email:** drop a false "nothing matched" line ([#634](https://github.com/alekslinde/veriguard/pull/634)) ([3ea0bac](https://github.com/alekslinde/veriguard/commit/3ea0bacbb4528f97b198c5f56ba5561376c5c9cf))
* **ui:** keep pages working on iOS 15 ([#633](https://github.com/alekslinde/veriguard/pull/633)) ([8e24705](https://github.com/alekslinde/veriguard/commit/8e24705c8c5f1c8a21c3e1b68a3fff842a1ff711))
* **detector:** read runs of whitespace once ([#632](https://github.com/alekslinde/veriguard/pull/632)) ([c8a5eb7](https://github.com/alekslinde/veriguard/commit/c8a5eb757e32f0ef58329851a8c2a53320b7e9fe))
* **email:** tell a reply from a forward ([#631](https://github.com/alekslinde/veriguard/pull/631)) ([4b47f26](https://github.com/alekslinde/veriguard/commit/4b47f26db36b56fd031e57d26da410989ccb8cb3))
* **api:** redact more ways to write a number ([#630](https://github.com/alekslinde/veriguard/pull/630)) ([94731ad](https://github.com/alekslinde/veriguard/commit/94731ade668288346e3bc3e86662b1ebdc98751a))
* **detector:** narrow the routine-notice rule ([#629](https://github.com/alekslinde/veriguard/pull/629)) ([45055fb](https://github.com/alekslinde/veriguard/commit/45055fbbb164210311037981da3563df73ebd2b4))
* **detector:** read links however they're written ([#628](https://github.com/alekslinde/veriguard/pull/628)) ([2f03208](https://github.com/alekslinde/veriguard/commit/2f0320805e15907bc148cb066d237ebb9208ea6c))
* **detector:** allow everyday payment talk ([#624](https://github.com/alekslinde/veriguard/pull/624)) ([e8ee519](https://github.com/alekslinde/veriguard/commit/e8ee519e48a3dcefb42807584873c71e10d2181b))
* **detector:** stop flagging genuine account mail ([#621](https://github.com/alekslinde/veriguard/pull/621)) ([a57d8da](https://github.com/alekslinde/veriguard/commit/a57d8dae39d3003c18882a9d52b884c7fa88ae59))
* **detector:** stop accusing companies' own mail ([#619](https://github.com/alekslinde/veriguard/pull/619)) ([422d2fb](https://github.com/alekslinde/veriguard/commit/422d2fb0790600f37d5fbb936c8e396fee8948e8))
* **detector:** allow query numbers on notices ([#616](https://github.com/alekslinde/veriguard/pull/616)) ([b737055](https://github.com/alekslinde/veriguard/commit/b737055db55eb961780919f8c4cfe7186dac6c87))
* **api:** let any origin read the blocklist ([#615](https://github.com/alekslinde/veriguard/pull/615)) ([f11183a](https://github.com/alekslinde/veriguard/commit/f11183a77b42aa0de08aad13475ee793efaaee1f))
* **api:** close end-to-end audit findings ([#613](https://github.com/alekslinde/veriguard/pull/613)) ([71d2581](https://github.com/alekslinde/veriguard/commit/71d2581cb559de39440c7e6c1e4b8fbfd41d013a))
* **detector:** stop calling short codes fabricated ([#612](https://github.com/alekslinde/veriguard/pull/612)) ([fd84982](https://github.com/alekslinde/veriguard/commit/fd84982e031b1b69f7b75dc13be07d51d092e620))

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

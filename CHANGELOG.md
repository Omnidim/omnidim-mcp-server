# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.37.0](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.36.4...v0.37.0) (2026-12-16)


### ⚠ BREAKING CHANGES

* connect your own number through a dashboard link ([#174](https://github.com/Omnidim/omnidim-mcp-server/issues/174))
* serve the 14 workflow operations as two merged tools, workflow and workflowActions ([#143](https://github.com/Omnidim/omnidim-mcp-server/issues/143))
* serve 98 MCP tools, folding 24 operations into 9 tools with an action field ([#136](https://github.com/Omnidim/omnidim-mcp-server/issues/136))

### Added

* add a read-only mode with OMNIDIM_READONLY=1 ([#110](https://github.com/Omnidim/omnidim-mcp-server/issues/110)) ([c32a94e](https://github.com/Omnidim/omnidim-mcp-server/commit/c32a94e2f79e975be8ce0777abc62f5147234b56))
* add agent version-history tools, versioning guide resource, and restore prompt ([f3b71d2](https://github.com/Omnidim/omnidim-mcp-server/commit/f3b71d23aef82c7bdf81c8d4043f3a41cf4fd602))
* add agent version-history tools, versioning guide resource, and restore prompt ([#22](https://github.com/Omnidim/omnidim-mcp-server/issues/22)) ([31650b0](https://github.com/Omnidim/omnidim-mcp-server/commit/31650b09d03ddb58fee1cbc94f7260702b85a3ca))
* add audit_calls prompt to the MCP procedure layer ([65f08da](https://github.com/Omnidim/omnidim-mcp-server/commit/65f08daae7a4a25307df50f9c634ca5f6788eb30))
* add interactive setup with credentials file ([566538c](https://github.com/Omnidim/omnidim-mcp-server/commit/566538cc9b269129551280a74d4962739b03c539))
* add language-aware provider reference resources ([5ba565d](https://github.com/Omnidim/omnidim-mcp-server/commit/5ba565d77681e67fb818f6ae99e3c7635b0d49cc))
* add MCP procedure layer (provision_agent prompt + routing resource) ([b29eacc](https://github.com/Omnidim/omnidim-mcp-server/commit/b29eacc6da23dc1b3afb4ea1dbbf4e848ee79bec))
* add mcp server with 49 tools generated from openapi spec ([b4451f8](https://github.com/Omnidim/omnidim-mcp-server/commit/b4451f854819d8f971190e7e07a3f0ce9753c393))
* add MCP tool annotations (read-only/destructive/open-world + titles) ([bdbcee4](https://github.com/Omnidim/omnidim-mcp-server/commit/bdbcee4033347db456751a13a5115f0cf8156b6a))
* add searchDocs and readDoc tools that answer from docs.omnidim.io ([#111](https://github.com/Omnidim/omnidim-mcp-server/issues/111)) ([0d6273d](https://github.com/Omnidim/omnidim-mcp-server/commit/0d6273d800b3c615c718a7b0aa420fc81890d7bc))
* add timezone field to createAgent and updateAgent schemas ([ef3095b](https://github.com/Omnidim/omnidim-mcp-server/commit/ef3095b302a78cf319cf411f9e57d8e187167518))
* add WhatsApp, agent integration, number rotation and auto-renew tools ([#104](https://github.com/Omnidim/omnidim-mcp-server/issues/104)) ([709a584](https://github.com/Omnidim/omnidim-mcp-server/commit/709a58409ffef10dea456a7d5f6e857ad62215f4))
* add workflow builder and post-call action MCP tools ([#64](https://github.com/Omnidim/omnidim-mcp-server/issues/64)) ([66625ea](https://github.com/Omnidim/omnidim-mcp-server/commit/66625ea1de561a701fb1116b11e779e61d89a591))
* annotate the new phone-number tools, drop reseller titles ([3c9c0ad](https://github.com/Omnidim/omnidim-mcp-server/commit/3c9c0adb562e5613ed8b50ee789d1631f3f336d3))
* anonymous telemetry with subcommand opt-out ([be04657](https://github.com/Omnidim/omnidim-mcp-server/commit/be04657f401cfeb93f0898bdacf6684436cf3a28))
* call the API at omnidim.io/api/v1 ([a0f021e](https://github.com/Omnidim/omnidim-mcp-server/commit/a0f021e15dd5ccd0c178f60849b07d8c5b118318))
* **config:** let the exposure config strip a parameter, and drop user_id ([c06310c](https://github.com/Omnidim/omnidim-mcp-server/commit/c06310cc38997c5a56a77c03b091d5ed369de61a))
* connect your own number through a dashboard link ([#174](https://github.com/Omnidim/omnidim-mcp-server/issues/174)) ([9b35204](https://github.com/Omnidim/omnidim-mcp-server/commit/9b352046780cece5f62001ce214a900f2666dd7f))
* connectIntegration links to an app's connect dialog ([#187](https://github.com/Omnidim/omnidim-mcp-server/issues/187)) ([ae0af5e](https://github.com/Omnidim/omnidim-mcp-server/commit/ae0af5ea0991dd9b9768f66d6eaf835521bc4159))
* diagnostic setup/crash telemetry, app-detected installs across clients and OSes, branded banner ([d25fe18](https://github.com/Omnidim/omnidim-mcp-server/commit/d25fe1811b131a3dfe0206eb668bbe3b26ab5257))
* doctor command + local diagnostics log for clean bug reports ([b6ab412](https://github.com/Omnidim/omnidim-mcp-server/commit/b6ab4120b7efe0594bb9266a1dc2795f7450ea6b))
* explain OmniDimension, cost and the first call to a newcomer's AI ([#184](https://github.com/Omnidim/omnidim-mcp-server/issues/184)) ([a0ea063](https://github.com/Omnidim/omnidim-mcp-server/commit/a0ea063fda4a35be1cae9d8cf4453e8d379b26c4))
* expose the campaign lifecycle tools from the regenerated catalogue ([f54bda2](https://github.com/Omnidim/omnidim-mcp-server/commit/f54bda2e9d2dcfe88549a5ef7e0ad2146e011818))
* getCallEvents shows what happened on a call; account reads for support cases, payments, balance history, plan, referrals and released numbers ([#150](https://github.com/Omnidim/omnidim-mcp-server/issues/150)) ([0769a1f](https://github.com/Omnidim/omnidim-mcp-server/commit/0769a1fae28673d84aa2d12865c52f478e17e22f))
* give every tool all four MCP hints ([#194](https://github.com/Omnidim/omnidim-mcp-server/issues/194)) ([53df43c](https://github.com/Omnidim/omnidim-mcp-server/commit/53df43c724196233d7b1119e703b4f3f199d013b))
* honor the shared exposure config in regen and refresh the tool catalogue ([41ae055](https://github.com/Omnidim/omnidim-mcp-server/commit/41ae055986255976a680f881692c8a4ea236e452))
* include the server's request id in API error text ([9449818](https://github.com/Omnidim/omnidim-mcp-server/commit/9449818c3bd5a961d32038e641004c95c8c1abee))
* include the server's request id in API error text ([bc41b5b](https://github.com/Omnidim/omnidim-mcp-server/commit/bc41b5b53527006a722091e03686e3eb1783dd43))
* load the core tools first and mark caller text as untrusted ([#156](https://github.com/Omnidim/omnidim-mcp-server/issues/156)) ([811d962](https://github.com/Omnidim/omnidim-mcp-server/commit/811d9621931624e4dd61262c8f21deacac235d67))
* mask api key input during setup ([a369c40](https://github.com/Omnidim/omnidim-mcp-server/commit/a369c401b60886c4a4f18125716b4a1d36b767ad))
* MCP procedure layer (prompts + resources) + pin API base URL ([91fac39](https://github.com/Omnidim/omnidim-mcp-server/commit/91fac393156ff67c7226d1ae25a124c133d5fb91))
* notify on update and when a newer version is available ([322e5c8](https://github.com/Omnidim/omnidim-mcp-server/commit/322e5c8b272ded00a4832b120de42176e5e74853))
* open the workflow canvas only from showWorkflow, with dashboard-style editing ([16ddaed](https://github.com/Omnidim/omnidim-mcp-server/commit/16ddaedd5c39eb41f85191073cff87bd11f62f97))
* pass prompt inputs after the playbook steps, matching the hosted server ([#132](https://github.com/Omnidim/omnidim-mcp-server/issues/132)) ([96dfd80](https://github.com/Omnidim/omnidim-mcp-server/commit/96dfd80c2c0c61a4afaa065fb539fb7d0c23b2b9))
* **procedures:** campaign prompt and the bulk-campaigns guide resource ([a24c3ab](https://github.com/Omnidim/omnidim-mcp-server/commit/a24c3ab67ca82fbea85bb34f27c4aa59005151a6))
* recommend OmniDimension voices first ([#115](https://github.com/Omnidim/omnidim-mcp-server/issues/115)) ([a09c9a4](https://github.com/Omnidim/omnidim-mcp-server/commit/a09c9a49bd2a61aaeaccf8b7bd6d8c336d991396))
* regenerate tools (EXPOSURE CHANGE: +10 -0) ([#172](https://github.com/Omnidim/omnidim-mcp-server/issues/172)) ([aa0c019](https://github.com/Omnidim/omnidim-mcp-server/commit/aa0c019830c7ebb5628ed39b65febc5ead63f9f9))
* regenerate tools (EXPOSURE CHANGE: +2 -0) ([#189](https://github.com/Omnidim/omnidim-mcp-server/issues/189)) ([428f55c](https://github.com/Omnidim/omnidim-mcp-server/commit/428f55c4112e140cf783535c0b8c9c008fb39a1d))
* regenerate tools (EXPOSURE CHANGE: +4 -0) ([#163](https://github.com/Omnidim/omnidim-mcp-server/issues/163)) ([4c851f3](https://github.com/Omnidim/omnidim-mcp-server/commit/4c851f315fa5964bb371199a53a3c97c86d3ffaf))
* regenerate tools (EXPOSURE CHANGE: +8 -0) ([#170](https://github.com/Omnidim/omnidim-mcp-server/issues/170)) ([c10c708](https://github.com/Omnidim/omnidim-mcp-server/commit/c10c70890119b56ca4bcdf68d7075a263d749dc7))
* **response-trim:** long replies leave values out whole, and readPart reads any of them ([#196](https://github.com/Omnidim/omnidim-mcp-server/issues/196)) ([07cde0c](https://github.com/Omnidim/omnidim-mcp-server/commit/07cde0c9c79cd6d63b223bdf392c2092929b01a1))
* rotating closing line in setup, plus binary dispatch test ([a8b4923](https://github.com/Omnidim/omnidim-mcp-server/commit/a8b4923c950388c7ce8f663c84dfa86783434314))
* send initialize instructions to orient mcp clients ([d696324](https://github.com/Omnidim/omnidim-mcp-server/commit/d696324069c9c397eb655897b045f3e0511ba1ce))
* serve 98 MCP tools, folding 24 operations into 9 tools with an action field ([#136](https://github.com/Omnidim/omnidim-mcp-server/issues/136)) ([92e4709](https://github.com/Omnidim/omnidim-mcp-server/commit/92e4709c249afa337a4887e0f967c978b1eca987))
* serve one MCP tool for operations the spec marks as merged ([#134](https://github.com/Omnidim/omnidim-mcp-server/issues/134)) ([b1b494a](https://github.com/Omnidim/omnidim-mcp-server/commit/b1b494ae92353ed8173783eee623971a4e371ef1))
* serve the 14 workflow operations as two merged tools, workflow and workflowActions ([#143](https://github.com/Omnidim/omnidim-mcp-server/issues/143)) ([8b67585](https://github.com/Omnidim/omnidim-mcp-server/commit/8b67585d9116ec9c8ad761c34a3aab76e0bbc5e4))
* serve the hosted playbooks, add readGuide, and take flat tool arguments like the hosted server ([#124](https://github.com/Omnidim/omnidim-mcp-server/issues/124)) ([4ebba00](https://github.com/Omnidim/omnidim-mcp-server/commit/4ebba0011d2301403a7c00f2707472d7dcbc64ae))
* serve the OmniDimension skills over MCP on SDK v2, for Claude Code ([#137](https://github.com/Omnidim/omnidim-mcp-server/issues/137)) ([7af65fc](https://github.com/Omnidim/omnidim-mcp-server/commit/7af65fcda1e5e7f7f3716a2da7648e42334a2c2d))
* **setup:** reuse saved key; fix Claude Code scope on remove ([6a63ec7](https://github.com/Omnidim/omnidim-mcp-server/commit/6a63ec747dc3b4bd815fd651d71b129bd2892906))
* show install guide on direct run, brand the startup banner ([193b0d3](https://github.com/Omnidim/omnidim-mcp-server/commit/193b0d3b32f6bed49b101d608f48cd35d3aa06e4))
* show workflow drafts as a canvas in MCP Apps clients ([fcb7250](https://github.com/Omnidim/omnidim-mcp-server/commit/fcb725067d07d3af63a2ceca1293b848f0e08d7b))
* showWorkflow canvas with dashboard-style editing ([87fee0d](https://github.com/Omnidim/omnidim-mcp-server/commit/87fee0d5291bb87d5ddb73437b0962d28bdaabbc))
* shrink large repeated schemas in tool inputs with the spec's x-mcp-brief mark ([#113](https://github.com/Omnidim/omnidim-mcp-server/issues/113)) ([838523e](https://github.com/Omnidim/omnidim-mcp-server/commit/838523e655fdddd93d6aaca5c1d53ec80867a80f))
* wire setup subcommand and credentials fallback into server ([3bf98fb](https://github.com/Omnidim/omnidim-mcp-server/commit/3bf98fb9b440d1d2af7a34e4be6cac97ed02039f))


### Fixed

* accept provider=featured in listVoices ([#117](https://github.com/Omnidim/omnidim-mcp-server/issues/117)) ([8c90072](https://github.com/Omnidim/omnidim-mcp-server/commit/8c90072a43364ccca11b981639aca20eea4b79f0))
* actually wire setup subcommand into entrypoint ([c4a1e98](https://github.com/Omnidim/omnidim-mcp-server/commit/c4a1e9803ec0895019d9338325fa51fd8f437bb0))
* **annotations:** ask before bulkCallActions resumes paid calls ([#101](https://github.com/Omnidim/omnidim-mcp-server/issues/101)) ([4376b56](https://github.com/Omnidim/omnidim-mcp-server/commit/4376b565b72b5e16f52ec30a99890687a4cb3aa7))
* avoid check-then-act file races in logger and telemetry ([#10](https://github.com/Omnidim/omnidim-mcp-server/issues/10)) ([dedb5d6](https://github.com/Omnidim/omnidim-mcp-server/commit/dedb5d6856239827bab46871a2792b6731f110f5))
* call Cursor by its new name, Grok Build, in setup ([#192](https://github.com/Omnidim/omnidim-mcp-server/issues/192)) ([873be1a](https://github.com/Omnidim/omnidim-mcp-server/commit/873be1ac3da0279c3d808fb7e4ea4cd9adf94c36))
* call each workflow tool by its own name in the canvas, README and workflow guide ([#146](https://github.com/Omnidim/omnidim-mcp-server/issues/146)) ([c69fe69](https://github.com/Omnidim/omnidim-mcp-server/commit/c69fe69ba24cb6c7dcd34ab8311a5d5f967d550f))
* content-hashed canvas address (0.16.1) ([32ebb16](https://github.com/Omnidim/omnidim-mcp-server/commit/32ebb164291ffbea38d499e211f7f930a068e7cd))
* correct api key management url and link license file ([7953a32](https://github.com/Omnidim/omnidim-mcp-server/commit/7953a3244c4c4c505c3616bc2f60f9648f55bf45))
* correct daily window timezone source in build and guide ([05871b4](https://github.com/Omnidim/omnidim-mcp-server/commit/05871b48c9ca7115bdaad3d4d7f602041d1327d3))
* drop stale reseller line from the server instructions banner ([97c6328](https://github.com/Omnidim/omnidim-mcp-server/commit/97c6328cb27efbf528aafb98680adb84b6bc8217))
* drop vartaloop from the listVoices provider enum ([#176](https://github.com/Omnidim/omnidim-mcp-server/issues/176)) ([ae8894f](https://github.com/Omnidim/omnidim-mcp-server/commit/ae8894fcfae51ceb7614db548325b2ef38033097))
* friendlier message for rejected api key ([bdb30b0](https://github.com/Omnidim/omnidim-mcp-server/commit/bdb30b01f6c124a84685aa185b12322e6fab215c))
* give the canvas a content-hashed address so chat apps fetch the new page ([7717e88](https://github.com/Omnidim/omnidim-mcp-server/commit/7717e88b569ae697c6451c687402c2d959cb4ac3))
* keep createCalIntegration off MCP so a Cal.com API key never goes into a chat ([d733855](https://github.com/Omnidim/omnidim-mcp-server/commit/d733855a105f4e82367898e300fd08f2667f1260))
* keep long call logs as valid JSON with transcript, recording and cost ([#109](https://github.com/Omnidim/omnidim-mcp-server/issues/109)) ([6f4862b](https://github.com/Omnidim/omnidim-mcp-server/commit/6f4862b748dcf1aee13e4bb9ea251e4426fde860))
* lead the registry listing with voice AI agents, calls and workflows ([#120](https://github.com/Omnidim/omnidim-mcp-server/issues/120)) ([e0368f5](https://github.com/Omnidim/omnidim-mcp-server/commit/e0368f521879083cf987347207f1a80eef049df4))
* link the MCP docs from npm and add call and WhatsApp keywords ([#201](https://github.com/Omnidim/omnidim-mcp-server/issues/201)) ([0a31dad](https://github.com/Omnidim/omnidim-mcp-server/commit/0a31dad4266d9cf5bc04740b5452388412655c1c))
* make no-credentials patch survive generator output changes ([8ec48a3](https://github.com/Omnidim/omnidim-mcp-server/commit/8ec48a37323f75ebfde2cae8cce705dba3499add))
* match the regen output for the zod 4 error message line ([7448722](https://github.com/Omnidim/omnidim-mcp-server/commit/744872288452a0798da2e90a510e864b7f220846))
* move to zod 4 and MCP SDK 1.32, and check arguments of oneOf tools instead of skipping validation ([0f652e6](https://github.com/Omnidim/omnidim-mcp-server/commit/0f652e6d243dd902be6e397ac9e82e41f3d6d79d))
* name Claude, Codex and Grok in the npm description ([#182](https://github.com/Omnidim/omnidim-mcp-server/issues/182)) ([5a43842](https://github.com/Omnidim/omnidim-mcp-server/commit/5a4384237882dd125da855a748d8b7af689d8f73))
* name the full product in the listing descriptions ([#181](https://github.com/Omnidim/omnidim-mcp-server/issues/181)) ([48189ad](https://github.com/Omnidim/omnidim-mcp-server/commit/48189adc25177b907a52bfd3410446e83cecfafc))
* name the merged tool where a tool description names a folded operation ([#138](https://github.com/Omnidim/omnidim-mcp-server/issues/138)) ([87611d9](https://github.com/Omnidim/omnidim-mcp-server/commit/87611d91eab21683cba7860e37f58f85d825b323))
* pass mcp server name before variadic -e flag ([bca6362](https://github.com/Omnidim/omnidim-mcp-server/commit/bca636204f0eb4a6907dcd9aad6a615edca770e5))
* pin API base URL to production, remove env override ([45df676](https://github.com/Omnidim/omnidim-mcp-server/commit/45df67605a3f36c69c948bc973ced9213219d7c5))
* **procedures:** keep the campaign prompt to the common flow ([2e543a6](https://github.com/Omnidim/omnidim-mcp-server/commit/2e543a642d56d1c4f63c49b10de7d951fc04bced))
* **procedures:** the prompts did not know a number can be bought ([6e7f714](https://github.com/Omnidim/omnidim-mcp-server/commit/6e7f71444e3ad7574f0c53951ac471f4671d2533))
* refresh tool descriptions from the updated API spec ([#114](https://github.com/Omnidim/omnidim-mcp-server/issues/114)) ([3e044e2](https://github.com/Omnidim/omnidim-mcp-server/commit/3e044e218c84beb68c517c14d61bbba3d4675f5b))
* refresh tool descriptions from the updated API spec ([#125](https://github.com/Omnidim/omnidim-mcp-server/issues/125)) ([8c3785b](https://github.com/Omnidim/omnidim-mcp-server/commit/8c3785b0a78491a463a9d1a94bdc029c42f2cfbe))
* refresh tool descriptions from the updated API spec ([#127](https://github.com/Omnidim/omnidim-mcp-server/issues/127)) ([e9c0809](https://github.com/Omnidim/omnidim-mcp-server/commit/e9c0809f1b4093c91ee837716f09b77d9897ac88))
* refresh tool descriptions from the updated API spec ([#129](https://github.com/Omnidim/omnidim-mcp-server/issues/129)) ([8983722](https://github.com/Omnidim/omnidim-mcp-server/commit/89837227b1072dc41636abe691ce7f472a948771))
* refresh tool descriptions from the updated API spec ([#144](https://github.com/Omnidim/omnidim-mcp-server/issues/144)) ([1ba850f](https://github.com/Omnidim/omnidim-mcp-server/commit/1ba850f52a438b764a539cddbeb75fb3087ef920))
* refresh tool descriptions from the updated API spec ([#157](https://github.com/Omnidim/omnidim-mcp-server/issues/157)) ([51edbfb](https://github.com/Omnidim/omnidim-mcp-server/commit/51edbfba5e53d1ad84fde079a47b4a1e28446a7c))
* refresh tool descriptions from the updated API spec ([#159](https://github.com/Omnidim/omnidim-mcp-server/issues/159)) ([03655a0](https://github.com/Omnidim/omnidim-mcp-server/commit/03655a0df7bad22a3e04963964cf95d11f2d6549))
* refresh tool descriptions from the updated API spec ([#161](https://github.com/Omnidim/omnidim-mcp-server/issues/161)) ([fd511e8](https://github.com/Omnidim/omnidim-mcp-server/commit/fd511e8208205629f9acc06e74140c8d5a200cda))
* refresh tool descriptions from the updated API spec ([#165](https://github.com/Omnidim/omnidim-mcp-server/issues/165)) ([d7ec577](https://github.com/Omnidim/omnidim-mcp-server/commit/d7ec5773b153ce51fd1b6f093d071ab41dbbd799))
* refresh tool descriptions from the updated API spec ([#195](https://github.com/Omnidim/omnidim-mcp-server/issues/195)) ([11c45ae](https://github.com/Omnidim/omnidim-mcp-server/commit/11c45ae62ecdf56f208b0c3570f9a6ac12b28fa2))
* refresh tool descriptions from the updated API spec ([#199](https://github.com/Omnidim/omnidim-mcp-server/issues/199)) ([5c5a87d](https://github.com/Omnidim/omnidim-mcp-server/commit/5c5a87de008516c8527261e91b630efbc91eef01))
* refresh tool descriptions from the updated API spec ([#207](https://github.com/Omnidim/omnidim-mcp-server/issues/207)) ([d2c367f](https://github.com/Omnidim/omnidim-mcp-server/commit/d2c367fd9aba2919f2ac46ab47036eb3423d3b0c))
* refresh tools from the updated API spec (getIntegration, listPhoneNumbers include_whatsapp_only) ([#183](https://github.com/Omnidim/omnidim-mcp-server/issues/183)) ([5d565f3](https://github.com/Omnidim/omnidim-mcp-server/commit/5d565f32222045e151ba3801455f79f96afc9002))
* report setup stopped at the key prompt and stop waiting when nothing is piped in ([#167](https://github.com/Omnidim/omnidim-mcp-server/issues/167)) ([c811c4b](https://github.com/Omnidim/omnidim-mcp-server/commit/c811c4b81219146329c6de3d1d23fabf80613b49))
* rewrite the listing descriptions so they read like a person wrote them ([#179](https://github.com/Omnidim/omnidim-mcp-server/issues/179)) ([8ec0ee2](https://github.com/Omnidim/omnidim-mcp-server/commit/8ec0ee21f72f8d8349117751b070ea4f25576dc1))
* **scripts:** pin the tool generator and fail regen when a patch misses ([0278881](https://github.com/Omnidim/omnidim-mcp-server/commit/027888126cbea867a4e60a47818d945580029783))
* **scripts:** restore js-yaml import so spec regen runs again ([#50](https://github.com/Omnidim/omnidim-mcp-server/issues/50)) ([59307be](https://github.com/Omnidim/omnidim-mcp-server/commit/59307bea90dee675ab20ca4c72e38b2a302c5be0))
* send the User-Agent and 60s timeout on every API request again ([ca52f33](https://github.com/Omnidim/omnidim-mcp-server/commit/ca52f3355779d6eca21083c3c54b15ec26b7b555))
* send the User-Agent and 60s timeout on every API request again ([be0a6d9](https://github.com/Omnidim/omnidim-mcp-server/commit/be0a6d948b606b857cdb67e7e0b831ab6a4fbf66))
* set isError on tool execution error returns ([30e6289](https://github.com/Omnidim/omnidim-mcp-server/commit/30e6289007c87efcd9c57803bc22a61ca35b124e))
* stop serving omnidim-onboard-client over MCP, since no MCP tool reaches the Reseller API ([#141](https://github.com/Omnidim/omnidim-mcp-server/issues/141)) ([c9b251c](https://github.com/Omnidim/omnidim-mcp-server/commit/c9b251c417a9da1c118c3f95b1c5aea830418ed6))
* surface real claude mcp add error and drop redundant restart hint ([ac36101](https://github.com/Omnidim/omnidim-mcp-server/commit/ac3610188d3c9f6fd78773a12d515555d5a9674a))
* sync the skills from mcp-cloud, so served skills point at the MCP setup docs ([#140](https://github.com/Omnidim/omnidim-mcp-server/issues/140)) ([ee81a40](https://github.com/Omnidim/omnidim-mcp-server/commit/ee81a402ba5a94ec35288525f6af2e9eef9ae7e7))
* **telemetry:** consent line uses npx -y @omnidim-ai/mcp-server ([bb48522](https://github.com/Omnidim/omnidim-mcp-server/commit/bb48522f8563a4dff5ebe9f52eb6ad70c42eda2b))
* title and annotate the new WhatsApp and integration tools ([d08b70f](https://github.com/Omnidim/omnidim-mcp-server/commit/d08b70fcd27b6a47b410dee99f36f6fb1c985d26))
* title and annotate the new WhatsApp and integration tools, exclude uploadWhatsappMedia ([4ea85e9](https://github.com/Omnidim/omnidim-mcp-server/commit/4ea85e94e90a51fd6f5d3101a1efb3299ebafa6c))
* use one set of tool titles and hints, read from the API spec ([#107](https://github.com/Omnidim/omnidim-mcp-server/issues/107)) ([e5d4a6a](https://github.com/Omnidim/omnidim-mcp-server/commit/e5d4a6a8a09290f16bef0ced74975b32ea66cea4))
* wait for setup telemetry before exit so install events arrive ([#85](https://github.com/Omnidim/omnidim-mcp-server/issues/85)) ([707efb9](https://github.com/Omnidim/omnidim-mcp-server/commit/707efb95d935f6bbe59d6575cb07da89f9302d93))
* zod 4, MCP SDK 1.32, and argument checks for oneOf tools ([412aac6](https://github.com/Omnidim/omnidim-mcp-server/commit/412aac67d313aa0551f757f1c788c17997216bd5))

## [0.36.4](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.36.3...v0.36.4) (2026-12-16)


### Fixed

* refresh tool descriptions from the updated API spec ([#207](https://github.com/Omnidim/omnidim-mcp-server/issues/207)) ([d2c367f](https://github.com/Omnidim/omnidim-mcp-server/commit/d2c367fd9aba2919f2ac46ab47036eb3423d3b0c))

## [0.36.3](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.36.2...v0.36.3) (2026-12-16)


### Fixed

* refresh tool descriptions from the updated API spec ([#199](https://github.com/Omnidim/omnidim-mcp-server/issues/199)) ([5c5a87d](https://github.com/Omnidim/omnidim-mcp-server/commit/5c5a87de008516c8527261e91b630efbc91eef01))

## [0.36.2](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.36.1...v0.36.2) (2026-12-11)


### Fixed

* link the MCP docs from npm and add call and WhatsApp keywords ([#201](https://github.com/Omnidim/omnidim-mcp-server/issues/201)) ([0a31dad](https://github.com/Omnidim/omnidim-mcp-server/commit/0a31dad4266d9cf5bc04740b5452388412655c1c))

## [0.36.1](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.36.0...v0.36.1) (2026-12-10)


### Fixed

* refresh tool descriptions from the updated API spec ([#195](https://github.com/Omnidim/omnidim-mcp-server/issues/195)) ([11c45ae](https://github.com/Omnidim/omnidim-mcp-server/commit/11c45ae62ecdf56f208b0c3570f9a6ac12b28fa2))

## [0.36.0](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.35.0...v0.36.0) (2026-12-10)


### Added

* **response-trim:** long replies leave values out whole, and readPart reads any of them ([#196](https://github.com/Omnidim/omnidim-mcp-server/issues/196)) ([07cde0c](https://github.com/Omnidim/omnidim-mcp-server/commit/07cde0c9c79cd6d63b223bdf392c2092929b01a1))

## [0.35.0](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.34.0...v0.35.0) (2026-12-07)


### Added

* give every tool all four MCP hints ([#194](https://github.com/Omnidim/omnidim-mcp-server/issues/194)) ([53df43c](https://github.com/Omnidim/omnidim-mcp-server/commit/53df43c724196233d7b1119e703b4f3f199d013b))


### Fixed

* call Cursor by its new name, Grok Build, in setup ([#192](https://github.com/Omnidim/omnidim-mcp-server/issues/192)) ([873be1a](https://github.com/Omnidim/omnidim-mcp-server/commit/873be1ac3da0279c3d808fb7e4ea4cd9adf94c36))

## [0.34.0](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.33.0...v0.34.0) (2026-12-05)


### Added

* regenerate tools (EXPOSURE CHANGE: +2 -0) ([#189](https://github.com/Omnidim/omnidim-mcp-server/issues/189)) ([428f55c](https://github.com/Omnidim/omnidim-mcp-server/commit/428f55c4112e140cf783535c0b8c9c008fb39a1d))

## [0.33.0](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.32.0...v0.33.0) (2026-12-04)


### Added

* connectIntegration links to an app's connect dialog ([#187](https://github.com/Omnidim/omnidim-mcp-server/issues/187)) ([ae0af5e](https://github.com/Omnidim/omnidim-mcp-server/commit/ae0af5ea0991dd9b9768f66d6eaf835521bc4159))

## [0.32.0](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.31.1...v0.32.0) (2026-12-04)


### Added

* explain OmniDimension, cost and the first call to a newcomer's AI ([#184](https://github.com/Omnidim/omnidim-mcp-server/issues/184)) ([a0ea063](https://github.com/Omnidim/omnidim-mcp-server/commit/a0ea063fda4a35be1cae9d8cf4453e8d379b26c4))


### Fixed

* name Claude, Codex and Grok in the npm description ([#182](https://github.com/Omnidim/omnidim-mcp-server/issues/182)) ([5a43842](https://github.com/Omnidim/omnidim-mcp-server/commit/5a4384237882dd125da855a748d8b7af689d8f73))
* name the full product in the listing descriptions ([#181](https://github.com/Omnidim/omnidim-mcp-server/issues/181)) ([48189ad](https://github.com/Omnidim/omnidim-mcp-server/commit/48189adc25177b907a52bfd3410446e83cecfafc))
* refresh tools from the updated API spec (getIntegration, listPhoneNumbers include_whatsapp_only) ([#183](https://github.com/Omnidim/omnidim-mcp-server/issues/183)) ([5d565f3](https://github.com/Omnidim/omnidim-mcp-server/commit/5d565f32222045e151ba3801455f79f96afc9002))
* rewrite the listing descriptions so they read like a person wrote them ([#179](https://github.com/Omnidim/omnidim-mcp-server/issues/179)) ([8ec0ee2](https://github.com/Omnidim/omnidim-mcp-server/commit/8ec0ee21f72f8d8349117751b070ea4f25576dc1))

## [0.31.1](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.31.0...v0.31.1) (2026-12-04)


### Fixed

* drop vartaloop from the listVoices provider enum ([#176](https://github.com/Omnidim/omnidim-mcp-server/issues/176)) ([ae8894f](https://github.com/Omnidim/omnidim-mcp-server/commit/ae8894fcfae51ceb7614db548325b2ef38033097))

## [0.31.0](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.30.0...v0.31.0) (2026-12-03)


### ⚠ BREAKING CHANGES

* connect your own number through a dashboard link ([#174](https://github.com/Omnidim/omnidim-mcp-server/issues/174))

### Added

* connect your own number through a dashboard link ([#174](https://github.com/Omnidim/omnidim-mcp-server/issues/174)) ([9b35204](https://github.com/Omnidim/omnidim-mcp-server/commit/9b352046780cece5f62001ce214a900f2666dd7f))

## [0.30.0](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.29.0...v0.30.0) (2026-12-01)


### Added

* regenerate tools (EXPOSURE CHANGE: +10 -0) ([#172](https://github.com/Omnidim/omnidim-mcp-server/issues/172)) ([aa0c019](https://github.com/Omnidim/omnidim-mcp-server/commit/aa0c019830c7ebb5628ed39b65febc5ead63f9f9))

## [0.29.0](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.28.2...v0.29.0) (2026-12-01)


### Added

* regenerate tools (EXPOSURE CHANGE: +8 -0) ([#170](https://github.com/Omnidim/omnidim-mcp-server/issues/170)) ([c10c708](https://github.com/Omnidim/omnidim-mcp-server/commit/c10c70890119b56ca4bcdf68d7075a263d749dc7))

## [0.28.2](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.28.1...v0.28.2) (2026-12-01)


### Fixed

* report setup stopped at the key prompt and stop waiting when nothing is piped in ([#167](https://github.com/Omnidim/omnidim-mcp-server/issues/167)) ([c811c4b](https://github.com/Omnidim/omnidim-mcp-server/commit/c811c4b81219146329c6de3d1d23fabf80613b49))

## [0.28.1](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.28.0...v0.28.1) (2026-11-30)


### Fixed

* refresh tool descriptions from the updated API spec ([#165](https://github.com/Omnidim/omnidim-mcp-server/issues/165)) ([d7ec577](https://github.com/Omnidim/omnidim-mcp-server/commit/d7ec5773b153ce51fd1b6f093d071ab41dbbd799))

## [0.28.0](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.27.2...v0.28.0) (2026-11-30)


### Added

* regenerate tools (EXPOSURE CHANGE: +4 -0) ([#163](https://github.com/Omnidim/omnidim-mcp-server/issues/163)) ([4c851f3](https://github.com/Omnidim/omnidim-mcp-server/commit/4c851f315fa5964bb371199a53a3c97c86d3ffaf))

## [0.27.2](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.27.1...v0.27.2) (2026-11-30)


### Fixed

* refresh tool descriptions from the updated API spec ([#161](https://github.com/Omnidim/omnidim-mcp-server/issues/161)) ([fd511e8](https://github.com/Omnidim/omnidim-mcp-server/commit/fd511e8208205629f9acc06e74140c8d5a200cda))

## [0.27.1](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.27.0...v0.27.1) (2026-11-30)


### Fixed

* refresh tool descriptions from the updated API spec ([#159](https://github.com/Omnidim/omnidim-mcp-server/issues/159)) ([03655a0](https://github.com/Omnidim/omnidim-mcp-server/commit/03655a0df7bad22a3e04963964cf95d11f2d6549))

## [0.27.0](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.26.0...v0.27.0) (2026-11-30)


### Added

* load the core tools first and mark caller text as untrusted ([#156](https://github.com/Omnidim/omnidim-mcp-server/issues/156)) ([811d962](https://github.com/Omnidim/omnidim-mcp-server/commit/811d9621931624e4dd61262c8f21deacac235d67))

## [0.26.0](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.25.1...v0.26.0) (2026-11-27)


### Added

* getCallEvents shows what happened on a call; account reads for support cases, payments, balance history, plan, referrals and released numbers ([#150](https://github.com/Omnidim/omnidim-mcp-server/issues/150)) ([0769a1f](https://github.com/Omnidim/omnidim-mcp-server/commit/0769a1fae28673d84aa2d12865c52f478e17e22f))

## [0.25.1](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.25.0...v0.25.1) (2026-11-25)


### Fixed

* call each workflow tool by its own name in the canvas, README and workflow guide ([#146](https://github.com/Omnidim/omnidim-mcp-server/issues/146)) ([c69fe69](https://github.com/Omnidim/omnidim-mcp-server/commit/c69fe69ba24cb6c7dcd34ab8311a5d5f967d550f))
* refresh tool descriptions from the updated API spec ([#144](https://github.com/Omnidim/omnidim-mcp-server/issues/144)) ([1ba850f](https://github.com/Omnidim/omnidim-mcp-server/commit/1ba850f52a438b764a539cddbeb75fb3087ef920))

## [0.25.0](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.24.1...v0.25.0) (2026-11-25)


### ⚠ BREAKING CHANGES

* serve the 14 workflow operations as two merged tools, workflow and workflowActions ([#143](https://github.com/Omnidim/omnidim-mcp-server/issues/143))

### Added

* serve the 14 workflow operations as two merged tools, workflow and workflowActions ([#143](https://github.com/Omnidim/omnidim-mcp-server/issues/143)) ([8b67585](https://github.com/Omnidim/omnidim-mcp-server/commit/8b67585d9116ec9c8ad761c34a3aab76e0bbc5e4))

## [0.24.1](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.24.0...v0.24.1) (2026-11-25)


### Fixed

* stop serving omnidim-onboard-client over MCP, since no MCP tool reaches the Reseller API ([#141](https://github.com/Omnidim/omnidim-mcp-server/issues/141)) ([c9b251c](https://github.com/Omnidim/omnidim-mcp-server/commit/c9b251c417a9da1c118c3f95b1c5aea830418ed6))

## [0.24.0](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.23.0...v0.24.0) (2026-11-25)


### Added

* serve the OmniDimension skills over MCP on SDK v2, for Claude Code ([#137](https://github.com/Omnidim/omnidim-mcp-server/issues/137)) ([7af65fc](https://github.com/Omnidim/omnidim-mcp-server/commit/7af65fcda1e5e7f7f3716a2da7648e42334a2c2d))


### Fixed

* name the merged tool where a tool description names a folded operation ([#138](https://github.com/Omnidim/omnidim-mcp-server/issues/138)) ([87611d9](https://github.com/Omnidim/omnidim-mcp-server/commit/87611d91eab21683cba7860e37f58f85d825b323))
* sync the skills from mcp-cloud, so served skills point at the MCP setup docs ([#140](https://github.com/Omnidim/omnidim-mcp-server/issues/140)) ([ee81a40](https://github.com/Omnidim/omnidim-mcp-server/commit/ee81a402ba5a94ec35288525f6af2e9eef9ae7e7))

## [0.23.0](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.22.0...v0.23.0) (2026-11-24)


### ⚠ BREAKING CHANGES

* serve 98 MCP tools, folding 24 operations into 9 tools with an action field ([#136](https://github.com/Omnidim/omnidim-mcp-server/issues/136))

### Added

* serve 98 MCP tools, folding 24 operations into 9 tools with an action field ([#136](https://github.com/Omnidim/omnidim-mcp-server/issues/136)) ([92e4709](https://github.com/Omnidim/omnidim-mcp-server/commit/92e4709c249afa337a4887e0f967c978b1eca987))
* serve one MCP tool for operations the spec marks as merged ([#134](https://github.com/Omnidim/omnidim-mcp-server/issues/134)) ([b1b494a](https://github.com/Omnidim/omnidim-mcp-server/commit/b1b494ae92353ed8173783eee623971a4e371ef1))

## [0.22.0](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.21.1...v0.22.0) (2026-11-24)


### Added

* pass prompt inputs after the playbook steps, matching the hosted server ([#132](https://github.com/Omnidim/omnidim-mcp-server/issues/132)) ([96dfd80](https://github.com/Omnidim/omnidim-mcp-server/commit/96dfd80c2c0c61a4afaa065fb539fb7d0c23b2b9))

## [0.21.1](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.21.0...v0.21.1) (2026-11-24)


### Fixed

* refresh tool descriptions from the updated API spec ([#129](https://github.com/Omnidim/omnidim-mcp-server/issues/129)) ([8983722](https://github.com/Omnidim/omnidim-mcp-server/commit/89837227b1072dc41636abe691ce7f472a948771))

## [0.21.0](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.20.1...v0.21.0) (2026-11-23)


### Added

* serve the hosted playbooks, add readGuide, and take flat tool arguments like the hosted server ([#124](https://github.com/Omnidim/omnidim-mcp-server/issues/124)) ([4ebba00](https://github.com/Omnidim/omnidim-mcp-server/commit/4ebba0011d2301403a7c00f2707472d7dcbc64ae))


### Fixed

* refresh tool descriptions from the updated API spec ([#125](https://github.com/Omnidim/omnidim-mcp-server/issues/125)) ([8c3785b](https://github.com/Omnidim/omnidim-mcp-server/commit/8c3785b0a78491a463a9d1a94bdc029c42f2cfbe))

## [0.20.1](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.20.0...v0.20.1) (2026-11-22)


### Fixed

* lead the registry listing with voice AI agents, calls and workflows ([#120](https://github.com/Omnidim/omnidim-mcp-server/issues/120)) ([e0368f5](https://github.com/Omnidim/omnidim-mcp-server/commit/e0368f521879083cf987347207f1a80eef049df4))

## [0.20.0](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.19.0...v0.20.0) (2026-11-22)


### Added

* recommend OmniDimension voices first ([#115](https://github.com/Omnidim/omnidim-mcp-server/issues/115)) ([a09c9a4](https://github.com/Omnidim/omnidim-mcp-server/commit/a09c9a49bd2a61aaeaccf8b7bd6d8c336d991396))

## [0.19.0](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.18.2...v0.19.0) (2026-11-20)


### Added

* add a read-only mode with OMNIDIM_READONLY=1 ([#110](https://github.com/Omnidim/omnidim-mcp-server/issues/110)) ([c32a94e](https://github.com/Omnidim/omnidim-mcp-server/commit/c32a94e2f79e975be8ce0777abc62f5147234b56))
* add searchDocs and readDoc tools that answer from docs.omnidim.io ([#111](https://github.com/Omnidim/omnidim-mcp-server/issues/111)) ([0d6273d](https://github.com/Omnidim/omnidim-mcp-server/commit/0d6273d800b3c615c718a7b0aa420fc81890d7bc))
* shrink large repeated schemas in tool inputs with the spec's x-mcp-brief mark ([#113](https://github.com/Omnidim/omnidim-mcp-server/issues/113)) ([838523e](https://github.com/Omnidim/omnidim-mcp-server/commit/838523e655fdddd93d6aaca5c1d53ec80867a80f))


### Fixed

* keep long call logs as valid JSON with transcript, recording and cost ([#109](https://github.com/Omnidim/omnidim-mcp-server/issues/109)) ([6f4862b](https://github.com/Omnidim/omnidim-mcp-server/commit/6f4862b748dcf1aee13e4bb9ea251e4426fde860))
* wait for setup telemetry before exit so install events arrive ([#85](https://github.com/Omnidim/omnidim-mcp-server/issues/85)) ([707efb9](https://github.com/Omnidim/omnidim-mcp-server/commit/707efb95d935f6bbe59d6575cb07da89f9302d93))

## [0.18.2](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.18.1...v0.18.2) (2026-11-20)


### Fixed

* use one set of tool titles and hints, read from the API spec ([#107](https://github.com/Omnidim/omnidim-mcp-server/issues/107)) ([e5d4a6a](https://github.com/Omnidim/omnidim-mcp-server/commit/e5d4a6a8a09290f16bef0ced74975b32ea66cea4))

## [0.18.1](https://github.com/Omnidim/omnidim-mcp-server/compare/v0.18.0...v0.18.1) (2026-11-20)


### Added

- Tools for WhatsApp numbers, templates, conversations, opt-outs and campaigns, for agent integrations, for campaign number rotation, and for phone number auto-renew. Clients that support confirmations ask before a tool sends a WhatsApp message, launches or resumes a campaign, lifts an opt-out, or connects an agent to an outside URL.

### Removed

- `createClonedVoice`. A model cannot send a real voice recording in a tool call. Upload a clip at https://omnidim.io/clone-voice instead.

### Fixed

* **annotations:** ask before bulkCallActions resumes paid calls ([#101](https://github.com/Omnidim/omnidim-mcp-server/issues/101)) ([4376b56](https://github.com/Omnidim/omnidim-mcp-server/commit/4376b565b72b5e16f52ec30a99890687a4cb3aa7))

## [0.18.0] - 2026-11-19

### Fixed

- API requests send `User-Agent: omnidim-mcp-server/<version>` and time out after 60 seconds again.
- `dispatchCall` and `createSession` check their arguments again. A call with a missing or wrong-type argument now fails before it reaches the API.

### Security

- Updated zod to 4 and the MCP SDK to 1.32. This fixes a memory exhaustion bug in zod 3 and the advisories that `npm audit` reported.
- The server no longer offers to connect Cal.com, so a Cal.com API key never goes into a chat.

## [0.17.0] - 2026-11-06

### Added

- API errors include the request id. Quote it to support to have that exact request looked up.

### Fixed

- `setup` now waits for its usage events to send before it exits. The install, per-client and finished events were being dropped.
- The server now sends `session_end` when the client closes stdin or hangs up (SIGHUP). Before, only SIGINT and SIGTERM did.

## [0.16.1] - 2026-10-26

### Fixed

- Chat apps show the current workflow canvas after an update, instead of a copy they saved from an older version.

## [0.16.0] - 2026-10-26

### Changed

- The workflow canvas now opens only from a new `showWorkflow` tool, so building or editing a workflow no longer posts a canvas at every step.
- The canvas looks like the dashboard's workflow editor: node cards, arrows that follow a node while you drag it, and problem nodes marked in red.
- You can rename a node, change its settings and delete it from the canvas. If Claude changed the same setting while you were typing, the canvas refuses the save instead of overwriting either change.

### Fixed

- The canvas loads even when the chat app hands over the workflow late, and Full screen no longer fails before it loads.
- Moving a node saves, instead of failing with "revision is required".
- The bar under the canvas shows only when something failed, with a one-line message instead of raw JSON.

## [0.15.0] - 2026-10-26

### Added

- Workflow canvas: in clients that support MCP Apps (such as Claude and ChatGPT), reading, creating or editing a workflow shows the draft as a canvas in the chat. You can select a node to see its settings, drag nodes to move them, ask about a node, and open the workflow in the dashboard.

## [0.14.0] - 2026-10-18

### Added

- Workflow builder tools: list node types and field choices, create, read, edit, validate, publish, turn on and off, test and delete workflows, and read a run. A new `omnidim://guide/workflows` resource and a `build_workflow` prompt guide the model, including asking before a test run, which sends real messages.
- Post-call action tools (`listPostCallActions`, `addPostCallAction`, `updatePostCallAction`, `deletePostCallAction`) and `listIntegrations`.
- Cloned voice tools (list, create, get, update, delete, get and regenerate a sample) and `getAccountBalance`.

### Security

- The reseller `user_id` ("act as one of your clients") is removed from every tool, as a query parameter and as a body property, so a model cannot pick a client account. Regen strips it for all operations.

## [0.13.1] - 2026-09-09

### Fixed

- An agent on this server had no way to learn a carrier value. `carrier` is required on `searchPhoneNumbers` and `purchasePhoneNumber` and has no enum, and the server validates the tool schema before the call leaves, so the `409 carrier_required` body that lists the valid carriers is never reached. 0.13.0 covered that by naming the carriers in the tool descriptions, and the spec regen on 09 September reworded those descriptions to point at the 409 instead. A new `omnidim://reference/carriers` resource holds the list, the routing guide points at it, and a test fails if either goes away.

## [0.13.0] - 2026-09-09

### Fixed

- The phone number tools described `carrier` as optional until a region held two, and left it out of the required list on `purchasePhoneNumber` and `searchPhoneNumbers`. Region `IN` has had two carriers since 08 September, so an agent following the catalogue omitted `carrier` and got a `409 carrier_required` the catalogue said would not happen. The tools now require it and say what each carrier stocks.

## [0.12.0] - 2026-09-03

### Added

- `createAgent` and `updateAgent` accept a `timezone` field (IANA name, e.g. `Asia/Kolkata`) that sets the local date and time the agent works with during calls. Unset, the account timezone applies.

### Fixed

- The campaign prompt and bulk-campaigns guide described daily calling windows as following the agent's timezone; they follow the window's own `daily_stop_timezone`/`daily_start_timezone`, falling back to the campaign timezone. Both now say so and point at the agent's new `timezone` field for on-call local time.

## [0.11.1] - 2026-08-28

### Changed

- The campaign prompt sticks to the common flow: contact filtering is no longer suggested in the step list (it stays available on createBulkCall for the rare list that needs it).

## [0.11.0] - 2026-08-28

### Added

- Campaign lifecycle tools: `startBulkCall`, `setBulkCallConcurrency`, `retryBulkCall`, `addBulkCallContacts` (up to 1000 contacts per request), `listBulkCallLines` (per-contact results with cursor paging), `listBulkCallNumbers`, `addBulkCallNumber`, `setBulkCallNumberActive` (rotation pool), and `setBulkCallDailyTimeControl` (calling hours). Start, retry, and batch add place real calls and are marked destructive and open-world.
- `createBulkCall` now supports `bot_id`, `save_as_draft`, `call_conditions`, and `rotation`.
- A `build_outbound_campaign` prompt that drafts a campaign, batches contacts in, sizes concurrency from the goal's numbers, checks calling hours and the agent timezone, and requires explicit approval before starting.
- An `omnidim://guide/bulk-campaigns` resource with the campaign rules: the two contact shapes, draft-first building, concurrency arithmetic, rotation, calling hours, and cursor-paged results.

## [0.10.1] - 2026-08-26

### Removed

- Reseller tools are no longer exposed: `listChildOrganizations`, `addUser`, `setUserAccessControl`, `setUserExpiry`, `setChildConcurrency`, `calculateCreditOperation`, `transferCreditsToChild`, `revertCreditsFromChild`, `getResellerCreditLogs`. These act on other people's accounts, several move money, and they are not safe behind a model. Use the REST API or an SDK for them.

### Added

- Phone number provisioning: `searchPhoneNumbers`, `purchasePhoneNumber`, `releasePhoneNumber`. Purchase and release are marked destructive and open-world, so a client can confirm before either runs.
- `provision_agent` and the routing guide now tell you a number can be bought, not only imported, and to confirm the price with the user first.

### Security

- The phone number tools no longer accept `user_id`, the reseller "act on a client" switch. They only ever act on the account the key belongs to, so a reseller key cannot spend a client's balance or release their number from a model.

## [0.9.2] - 2026-08-20

### Changed
- The `createAgent` and `updateAgent` tools now spell out how `transfer_options` behaves on an update: sending the list replaces every saved transfer option, omitting it leaves them as they are, and an empty array clears them. A client that sent a single option to add one could previously drop the rest without warning.
- `voice.provider` and `voice.voice_id` are now marked as a pair. A provider sent on its own is rejected, and a voice id on its own leaves the voice unchanged.

## [0.9.1] - 2026-08-12

### Security
- Updated dependencies. Clears every known advisory in the dependency tree, including three rated high.

### Fixed
- The agent-version tools and `createSession` now report a display title, and restoring or deleting a version is flagged as destructive so clients confirm before overwriting or removing a saved configuration.
- The server reports its own version again. 0.9.0 identified itself as 0.8.0 on connect, in the startup banner, and to the MCP registry.

## [0.9.0] - 2026-07-29

### Added
- Agent version-history tools: list, save, diff, restore, rename, and delete an agent's configuration snapshots (generated from the OpenAPI spec).
- `omnidim://guide/agent-versioning` resource and `restore_agent_version` prompt: when to snapshot, how to read a version diff (the `against` modes), and how to safely preview-then-restore an earlier version.

## [0.8.0] - 2026-06-28

### Added

- Reference resources for building agents: `omnidim://reference/recommended-stack` (which transcriber, voice, and model to choose by caller language), `omnidim://reference/voices` (choosing and verifying a voice), and `omnidim://reference/agent-config` (the createAgent field shape with copy-ready examples).

## [0.7.0] - 2026-06-27

### Added

- Tool annotations. Each tool now reports a display title and read-only / destructive / open-world hints. Clients can run read-only tools (listing, fetching) in parallel and prompt for confirmation before destructive actions (deletes) or actions that place real outbound calls (dispatch and bulk campaigns).

### Fixed

- Tool calls that fail now set `isError` on the result, so MCP clients can tell a failed call from a successful one. This covers invalid arguments, a missing API key, and backend errors.

## [0.6.0] - 2026-06-21

### Added

- MCP prompts and resources. A `provision_agent` prompt walks a client through creating a working voice agent end to end (configure, attach a number, verify it can place a call and speak), an `audit_calls` prompt walks through reviewing and summarizing call logs, and an `omnidim://guide/routing` resource documents which tool to call when and the rules that are easy to get wrong.
- Startup update notice. The server tells you when it has just updated (with a link to the release notes) and when a newer version is available. Set `OMNIDIM_NO_UPDATE_CHECK` to turn off the version check.

### Security

- The API base URL is pinned to production and can no longer be overridden by the `API_BASE_URL` environment variable, so the bearer key is never sent to a different host.

## [0.5.1] - 2026-06-19

### Fixed

- Avoid check-then-act file races when trimming the log file and reading the install id.

### Changed

- The type-regeneration script fetches the spec from the public docs site, so it runs from a clean checkout.
- Updated dependencies (axios and dev tooling).

## [0.5.0] - 2026-06-11

### Changed

- Simulation tools are removed from the catalogue.
- Model and voice provider options match the live catalog, so current models are selectable and stale entries are gone.
- Voice selection documents that `voice_id` is the `name` value from the voices list, and language names follow the dashboard's language picker.
- Server instructions explain how an outbound call picks the number it is placed from.

## [0.4.2] - 2026-06-07

### Fixed

- MCP Registry name corrected to `io.github.Omnidim/omnidim-mcp-server` (capital O, matching the GitHub org login).

## [0.4.1] - 2026-06-07

### Added

- Listed on the official MCP Registry as `io.github.omnidim/omnidim-mcp-server`, covering both this npm package and the hosted server at `mcp.omnidim.io`.

## [0.4.0] - 2026-05-27

### Added

- `doctor` command (`npx -y @omnidim-ai/mcp-server doctor`) that prints a paste-ready diagnostics report — package/Node/OS versions, detected MCP clients, backend reachability, and recent errors — for bug reports. It never prints your API key.
- A local diagnostics log at `~/.config/omnidim/logs/mcp.log` recording tool-call errors, setup failures, and crashes. It stays on your machine, is never transmitted, and redacts anything token-shaped.

## [0.3.1] - 2026-05-27

### Added

- `setup` now detects and installs for VS Code, alongside Claude Code, Claude Desktop, Cursor, and Windsurf.
- `setup` resolves the correct config path per operating system (macOS, Windows, Linux).
- `setup` shows the OmniDimension wordmark on wide terminals, falling back to a compact banner on narrow ones.

### Fixed

- `setup` now detects an installed app directly and creates its MCP config file if one doesn't exist yet. Previously it only configured clients that already had a config file, so Claude Desktop was skipped on a machine that had never set up an MCP server before.
- `setup` treats an empty or whitespace-only client config file as a fresh config instead of failing with "Unexpected end of JSON input".

### Changed

- Anonymous telemetry now records setup-step and crash outcomes as short error *categories* (e.g. `config_write_error`, `http_500`), never error messages or file paths, so failed installs and tool calls are diagnosable. Full field list in [TELEMETRY.md](./TELEMETRY.md).

## [0.2.9] - 2026-05-25

### Changed

- `setup` detects a saved key at `~/.config/omnidim/credentials`, validates it, and offers to reuse instead of asking again every time.

### Fixed

- `claude mcp remove omnidim` now passes `--scope user` to match the scope `claude mcp add` uses, preventing the "already exists in user config" error on re-running setup.

## [0.2.8] - 2026-05-25

### Changed

- Telemetry consent line now shows the `npx -y @omnidim-ai/mcp-server` form so users can copy-paste the exact command they'd run.

## [0.2.7] - 2026-05-25

### Added

- Anonymous usage telemetry: `install`, `session_start`, `session_end` events with package version, Node version, OS family + arch, and per-tool counts. Full field list in [TELEMETRY.md](./TELEMETRY.md).
- `omnidim-mcp-server telemetry {enable | disable | status}` subcommand. `DO_NOT_TRACK=1` and `OMNIDIM_TELEMETRY=0` are also respected silently.

## [0.2.5] - 2026-05-23

### Changed

- `setup` masks the API key as you type or paste it. Each character renders as `*` so the key never appears in terminal scrollback.

## [0.2.4] - 2026-05-23

### Added

- A small rotating closing line at the end of `setup`, shown in faded italic. Picked from a short curated list each run.

## [0.2.3] - 2026-05-23

### Fixed

- Auto-install for Claude Code. The server name was placed after the `-e` flag, which made Claude Code's CLI parser treat it as a second env-var value (`Invalid environment variable format: omnidim`). Name is now passed immediately after `mcp add`, before any flags, so the variadic `-e` no longer swallows it.

## [0.2.2] - 2026-05-23

### Changed

- `setup` shows the real error from `claude mcp add` when the install step fails, and prints the exact manual command to run instead. Previously the failure surfaced as a generic "Command failed" line.
- Dropped the "restart your MCP client" trailing line. The setup runs in its own terminal; the next time the user opens their MCP client they will pick up the new server.

## [0.2.1] - 2026-05-23

### Fixed

- `setup` subcommand is now wired into the binary entrypoint. In 0.2.0 the regeneration pipeline silently skipped the wiring patch and `npx -y @omnidim-ai/mcp-server setup` fell through to the help screen instead of running the interactive flow.

## [0.2.0] - 2026-05-23

### Added

- `npx @omnidim-ai/mcp-server setup` interactive command. Prompts for an API key, validates it against the OmniDimension API, saves it to `~/.config/omnidim/credentials` (mode 0600), then offers to install the server in any detected MCP client (Claude Code, Claude Desktop, Cursor, Windsurf).
- Credentials file fallback. The server now reads the API key from `~/.config/omnidim/credentials` when `OMNIDIM_API_KEY` is not set in the env block, so customers no longer need to paste a key into every client's config separately.

## [0.1.2] - 2026-05-22

### Added

- Setup help on direct run. Running `npx -y @omnidim-ai/mcp-server` from a terminal now prints install instructions for Claude Code, Claude Desktop, Cursor, and Windsurf, instead of waiting silently for input.
- Branded startup banner that identifies the server as OmniDimension Voice AI along with the version and tool count.

## [0.1.1] - 2026-05-22

### Added

- Server identifies itself to MCP clients via an `instructions` field on initialize. The text orients the LLM to which tool surfaces exist, the conventions for pagination, and the authentication setup, so tool selection on the first request is better-informed.

### Changed

- Extracted response trim and redaction helpers to `src/helpers.ts` so they can be unit-tested independently of the generated tool table. `scripts/regen.mjs` now imports them instead of inlining.

### Build

- Added vitest with 18 unit tests covering `redactSensitive`, `findList`, and `trimLargeResponse`. CI gates the publish on tests passing.
- Forced GitHub Actions to run on Node.js 24 to silence the Node.js 20 deprecation warning.

## [0.1.0] - 2026-05-22

### Added

- Initial release.
- 49 tools across agents, calls, bulk calls, knowledge base, phone numbers, providers, simulations, and reseller surfaces.
- Stdio transport for Claude Desktop, Cursor, Windsurf, and other MCP clients.
- Bearer token auth via `OMNIDIM_API_KEY`.
- Response trimming for list endpoints to keep payloads within model context budgets. Single-resource responses pass through unchanged.
- Redaction of `api_key` field values anywhere in any response, so reseller list endpoints can't surface child orgs' plaintext keys to the LLM.
- Pagination input validation: `pageno` and `pagesize` are typed as integer with `minimum: 1`. Invalid values rejected by Zod before any HTTP call.
- HTML-response detection: requests that hit the backend's frontend 404 surface as a clean error rather than dumping HTML.
- Friendly missing-key error when `OMNIDIM_API_KEY` is unset.
- 60-second axios timeout on every backend call.
- `User-Agent: OmniDimension-mcp-server/<version>` on every backend request.
- Cached, scoped Zod schema construction (no `eval`).
- Per-request and per-auth-apply stderr logs gated behind `OMNIDIM_DEBUG=1`.

### Security

- No `dotenv` autoload. `OMNIDIM_API_KEY` must be set via the MCP client's `env` block, never read from `.env` in the caller's working directory.

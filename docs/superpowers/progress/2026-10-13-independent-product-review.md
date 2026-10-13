# Independent product remediation review

**Ready: Yes for the bounded product remediation at `c212ecc50c4ee1c9de442c623b674e7342bab99b`.** Previous R1–R4 and R6, returned-outcome uncertainty R8, and the subsequently reproduced pending/remount finding R9 are cleared on the exact supplied final composition. No Critical or Important finding remains in this reviewed scope; deferred #45/#46 and the original partial-wave limits remain open. Final coordinator validation and promotion are separate responsibilities. No Critical finding is established in this scope.

## Authority and reviewed objects

Task `task_5606f38646ab`, dispatch `ctx_bb7c4afb0516`, coordinator `term_51163faf-7b86-48dd-8244-fd48c2b53231`. This is a read-only review except this assigned report; the coordinator owns all integration, fixes, validation, promotion and cleanup. Every application/test source read uses pinned git objects, never moving HEAD.

Baseline: `0e35929fa26d5bbcaffd14084f65898feb429489`, resolved with `git rev-parse`. Independently verified no source differences for the three Panel/Summary/client paths against `3f539b94960f3cc4e3de40bb40f15530ee8a40c5`, parent/middleware/import-ui/parent-test paths against `3d74a82c29452a804026030515c31d1e06cf92e7`, and five normalized client paths against `13107b85976bc3b2757f8cb2c760c88120667b2b`. Guide remediation `d69a52f7e340b10165cf9224b219592d8493f5cc` remains the exact-tag/order/date reference cleared in the original review.

Read `/tmp/rosharan-orca-wave1/review-product.md`, `review-backend-remediation.md`, relevant committed progress and fixtures, AGENTS.md, the requesting-code-review rubric and Orca worker contract. Nested delegation is excluded by the task and reviewer rubric. Consulted official [Astro routing](https://docs.astro.build/en/guides/routing/), [components](https://docs.astro.build/en/basics/astro-components/) and [framework components](https://docs.astro.build/en/guides/framework-components/); findings rest on pinned executable behavior.

## Strengths and clearance

- **R1 cleared:** `WarReport.tsx:124–144,642–644` retains accepted, confirmed and corrected server plans in a parent cache and forwards updates through `WarReportSummary.tsx:49–50`. `PayoutPanel.tsx:194,218` notifies the origin before checking whether its old view still exists. Raw/Summary genuinely unmounts the child, yet authoritative payout state and reload locks survive. Opening Torn remains separate from confirmation.
- **R2 cleared:** cache keys combine verified user ID, report faction and encoded saved name (`WarReport.tsx:126–134`). The functional visible-identity guard prevents late A updates from overwriting B; Summary/Panel keys and the panel mount/generation guard suppress old-view success/error/finally updates. Tests hold A accept, confirm and correct while selecting B with the same member ID and a different amount, and verify B's links and announcements remain correct. Origin callbacks still update A after unmount.
- **Monotonic revisions and sticky conflict lock:** `WarReport.tsx:15–22,139–143` merges higher per-member revisions and ORs reload locks. A delayed success cannot erase a 409 lock or regress a newer paid revision. `:315–329` clears a preexisting lock on successful saved-report reload, while retaining a lock raised after that request began. Saved payment actions remain locked while parent scope is unverified.
- **R3 cleared:** `middleware.ts:36–75` preserves intended error status and bounded numeric Retry-After; only authenticated, correlated import responses retain validated safe counters/source/range/resume. Unmarked server details are redacted. `WarReport.tsx:196–244` keeps completed attacks when revives fail, never starts revives after attack failure, and displays confirmed lower-bound counts, the unconfirmed batch, replay range and backoff. Failed COMMIT acknowledgement is explicitly described as unconfirmed writes, not proof of no persistence. Recovery remains manual bounded replay rather than a background job.
- **R4 cleared:** AuthGate, ApiKeyManager, UserProfile, GuideControls and GuideEditor use the existing `warControlsUrl` helper for login/logout, profile, guide creation and navigation. All fifteen actual-client callbacks pass at root, nontrailing and trailing subpaths. The base fixture starts without a JWT, mounts the actual AuthGate, routes through actual middleware/login/logout handlers and checks real HttpOnly session issuance; only Torn is aliased. Public login SSR withholds private navigation/content. Production smoke now explicitly distinguishes anonymous login from signed private pages.
- **R6 cleared:** `WarReport.tsx:146–169,403–407` tracks permission loading/error/ready, guards stale requests and offers in-place retry. The independently executed parent test verifies retry preserves the loaded report object and restores verified identity without enabling untracked payment actions during failure.

## Findings

### Critical

None established.

### Important — baseline R8, resolved in task19

**R8: ambiguous payout outcomes leave old external payment links usable in baseline 0e35929.** Exact baseline locations: `src/lib/payout-client.ts:16–21`, `src/components/war/PayoutPanel.tsx:198–205,223–230,234–240`. An independently executed actual-client probe yields HTTP500 → `PayoutMutationError.requiresReload=false`, network rejection → ordinary `Error` without a reload lock, while malformed success already locks. After confirmation actually commits but its response is lost, the panel catches these first two errors, restores its nonbusy unpaid view and leaves Open payment enabled; a user can initiate a duplicate external transfer before another status write detects conflict. The DB wrapper explicitly recognizes failed COMMIT may be durable (`db-transaction.ts:21–22,69–84`), and supplied live-PG tests establish unknown acknowledgement; revision protection cannot retract an external transfer.

This issue was already reproduced by the coordinator and assigned to `audit-19-payout-uncertainty`, dispatch `ctx_a9dffd42f34a`; no duplicate edit or nested worker is created. Required clearance: review coordinator-supplied final19 exact commit and mapping; ambiguous network/5xx/unverifiable success must disable payment links through the actual parent cache until authoritative reconciliation, retain honest drafts/known-refusal recovery, isolate delayed A from B, and avoid definitive “not saved” wording for unknown outcomes. Task19 has now been reviewed below and clears this returned-error finding; the separate pre-acknowledgement remount finding R9 was blocking at that checkpoint and is resolved by final20 below.

### Minor / explicitly deferred

Previous malformed roster render-field validation (R5 / #46) and private return-target loss (R7 / #45) remain deferred by task instruction. They are not silently cleared and do not block this bounded wave. No additional Minor defect is established in the reviewed remediation.

## Independent evidence and limits

**63 tests passed, 0 failed, 0 skipped**, host Node v24.15.0, from pinned objects using a read-only in-memory TypeScript loader: base clients15, actual parent4, actual parent/Summary/Panel integration9, payout-client2, actual import UI4, actual middleware10, payout service/client8, guide state11. The loader intercepts source reads and local imports with `git show`, substitutes compile-time import.meta via an AST transformer, and executes hook fixtures without writing source/build output. It shares host prototypes for fixture VM execution; this is controlled component/contract evidence, not React DOM/browser or live SQL verification. An initial loader attempt stopped at an ESM .mjs transpilation mismatch after34 passing tests; the file-name handling was corrected before the clean63-test run. That harness failure is not a product defect.

`git diff --check 1dda919..0e35929` passed. Additional actual-client probes reproduce baseline HTTP500/network uncertainty; no real network was contacted. Exact baseline mapping checks above passed.

**Supplied evidence, inspected rather than rerun:** committed payout progress reports focused11/11 and separately real React browser1/1, zero page errors, on joined parent source; native lifecycle checks accept/confirm/correct Raw/Summary, held A confirm/correct vs B, and sticky409. Its real browser does not hold acceptance across B; the actual handler integration does. Base progress reports fifteen client tests and real login/logout at all three bases with no preinstalled session. Core progress reports production root/trailing smoke1/1 each, actual HTTP gates/recovery, actual throttle headers, and real report/payout concurrency. Backend review independently matched supplied DB fingerprints and records13/13 live PG, including actual lost COMMIT acknowledgement; those tests were not run by this reviewer. Earlier worker full suites had explicitly pending join failures; those logs alone are not final integration green. Final Node22, full root/subpath, DB/runtime, production/image scans and main promotion remain coordinator-owned.

No installs, build output, checkout/index/branch changes, real environment/credential/DB/container/server/browser mutations, pushes/merges/issues/external posts or nested workers occurred. Only this report is written. No real Torn transfer or production deployment is tested. This review does not claim completion of all41 issues.

## Declined to judge / coverage boundaries

- Deferred #45 return-target and #46 malformed roster: explicitly retained backlog, no new remediation claim.
- Full accessibility/theme/mobile safe areas, keyboard/screen-reader behavior and all populated screens: original wave remains partial; payout links are inspected for href/disabled semantics only.
- CSV/roster/theme/a11y: inspect only join context; no unrelated revisions or full re-audit is certified.
- Durable report provenance, global purge ownership, session revocation and key storage: explicitly out of this bounded wave.
- Unknown arbitrary stored-report payload schemas and resource limits: no general schema closure inferred from payout-response checks.
- Final validation, tag/squash/order/main push and cleanup: coordinator-owned, not authorized by this review.

## Baseline reviewed source blob manifest

All entries below are selected from the exact baseline object; later task19 inputs require their own manifest.

| Path | Git blob | SHA-256 |
| --- | --- | --- |
| `src/components/WarReport.tsx` | `d8f3aee6f4bd42bff0267036e34191f3e61cd29d` | `e3c49b64563224aff6bfcd24b30e8df50a177b2dd1b1c22ef2531c8c500aaa8b` |
| `src/components/war/WarReportSummary.tsx` | `5c69cebe6559f3a60a848809601b77461e18fe3a` | `a7a4eb193ed9108ed0822126f41f9a4333f928aed437f92eb8070bfa3c75373f` |
| `src/components/war/PayoutPanel.tsx` | `66e7872ef15822f14a2c8f677b4ca1fdb0eb9150` | `5a22d788d3bbf9795a5fb891d01e6d54bc85f714826cf2a0589600c8be1be624` |
| `src/lib/payout-client.ts` | `326bd8632dc4dc620e0307620b914483caa43fc3` | `551aca40a3258b835c88eed96c4df18eee4e2a27da61ffe93a3c36fa9559ca76` |
| `src/lib/payout-service.ts` | `f47bb290942b5a3a6b88f8fb01fad065a200f9d8` | `8eefd8f302baf2f40924d2ca51dc4754af8dd7fbf2352eccad2a6cad26b851b2` |
| `src/lib/payout-handler.ts` | `215bee3f870c2f653acaa6e1301d9f0a281938ff` | `44fa70ac55677338c852f3f698b907b9118b9baaafdc496b670b5633baa029b2` |
| `src/lib/payout-store.ts` | `68b29390075c7ebaf8b9c48d5b2e7314b9c38610` | `c3b9d617f398f27c03a9dc4b4f751c51996a198c7dbf5cc555d14dca7991da3e` |
| `src/lib/db-transaction.ts` | `e7f789b11a4437cbe6cc12828688114e844ab871` | `11e03395a4fded0bcb1c241995ce43e617f1aa5908d0b498c11e107c3473e3d2` |
| `src/middleware.ts` | `6425063027da9e58ace69a519e5f0e2aa6d02e44` | `7f800f72ebe2c63c0531f95b8b812cbee106645d1d4a8576731d586f6d969a6e` |
| `src/lib/permissions.ts` | `da0bdb234c5eb1bcd558e67e2a22ce4a1ac04bda` | `7415a9c856525400dfddfc0892f469e34b047f3b2093a3a5c6118d9eaa35bc71` |
| `src/lib/auth.ts` | `4b0ac9a74b59cce08d01208efed088819c4b7867` | `464d676541ab81c21607275c6751860066ab8330eab72b35deee0f4a329d998b` |
| `src/lib/jwt.ts` | `dbd51200320d4a7b3cfa01a6bf242a827d30baa6` | `ee0ff744f4a68cce5df5c8f9f1b2ce1ee5dbc4805da68b5301844da03149117d` |
| `src/lib/schema.ts` | `76f4bedc5d475ff395ed759f48b514e182981be4` | `6ed7a7cd33373a7e308ae8bde4bdc134ba7210bc744f51b5a9f89d4fc37a0faf` |
| `scripts/deployment-config.mjs` | `5199da91548d40dbf89edfe5a3407668faa219d2` | `2d0377cf3326514f6b134c383ea3ce67ac2e039d76dc422c8699debf3d565ede` |
| `src/lib/import-handler.ts` | `5f4690f41b1ccf72b6ffc6967392d40c3471f763` | `164189402f80070c2fe6e8ac2bdc4a5c89ea722e8f4a6c034dd268fbd8c216a3` |
| `src/lib/api-client.ts` | `bea3cd25086905e2013951db4c5f56830b79fa9c` | `e23b98c8a7eedd2b1635a233e208f5398494c0ecbeb7f9da42689ae3d5f37569` |
| `src/lib/war-controls-state.ts` | `f3873a509dde0620fef44cb2e5e4dae30705881c` | `6a60c400840817804b66e5ca4d20d501cc57771880269dc4092a49489fc2a07a` |
| `src/lib/guide-discovery-state.ts` | `baf0e8582e37642b55509aa0185dd5ba9dad9592` | `35a9108e19368d13b8a5d879b32d76dc9797c72684ab99f991b07db76e83bfcc` |
| `src/components/AuthGate.tsx` | `ba93f99f9106a55f87f839634efc53a54f011f38` | `57485a31da9c892ad32064b98234aa5008c48d169e85c57b421a56eaed7f45dd` |
| `src/components/ApiKeyManager.tsx` | `0654f1a9215656e3126526272b4448db805609ad` | `418893679107e88d4fffb4f48ad5b3d706689ac3236bec0137ba835614e5c106` |
| `src/components/UserProfile.tsx` | `2729c12d883e3814397c4338824ebdd55d4b01ea` | `a601990ff3bcb4361793a0ba5a8700d4cf19d3b940f2b5038e051dc63b4c1c0b` |
| `src/components/GuideControls.tsx` | `ae765f80762b43001fa768db3babc2c0a706b965` | `60834c173ec49c29f84fc30b3bb2a88b8cecb92ab6bbb7ff017bda3568fb1a26` |
| `src/components/GuideEditor.tsx` | `aa63bde09b04448a025e5a77ac040f681665074c` | `51631967a7d93fca05f8a56f5fdbc83eed27019ca017843159cabbe904835a46` |
| `src/pages/login.astro` | `bdddc63529272a19dd00acb55552a2f349254fbf` | `d4e3d6e1f66dbcd50cb931fdcbda7a61ccc6924b2282859157f6148ac50a2b58` |
| `src/layouts/BaseLayout.astro` | `1b2a5171ec07e05b2b62431d754ee436e9418940` | `2ed69d8474a72f42ce907209ea5cf2c6321fcc937f2f22545eac01e4af2efd90` |
| `src/pages/api/war/payouts.ts` | `37db1b6f825d1d8561745f12cb4efa38fdfbef4b` | `6c2099ed26aa73020b97524202ed43fd13e9bdd523976d8f3e7bdd4cf70d3fa9` |
| `src/pages/api/war/reports/index.ts` | `ead0210ee96def222d22799b35764a6748b3b238` | `20f05403e9b8244ef544f3735171e38138f7d7064728ac89a72aec1ce85f5509` |
| `src/pages/api/war/reports/[name].ts` | `e7c6410c225aa455a2c7734d19e16a2211d8fce6` | `79a3df0a308f16986a138f2e5a7c43637a29e6dee72263187798803c05bf268b` |
| `tests/base-client-review/client.test.ts` | `a1c70fe8cbf84544348f8b28c7402206aa699b45` | `6114f5a1489df81b304e5103cdb2d6af1b5afe61786b0ee5c515a6a418757825` |
| `tests/base-client-review/browser-check.mjs` | `83b9070926917fdfb04056c7259fc0516c0bd628` | `07866a9fc2eebe813d6c90fd6d7b1d9d198b231e156d0aea6bccfe2e25732ecb` |
| `tests/base-client-review/fixture/src/pages/login.astro` | `af8908ee3b69ef27ceff8181f64de1a0abe125fd` | `15a976e9042afc740a96f48891f90442d6ddcf2c925c4293fe2afb35bd23548a` |
| `tests/base-client-review/fixture/astro.config.mjs` | `20f1fe8642389f019400f3f6a38b3e3c4f3a57bc` | `81b7d297d2f5e40b675d03e6c73b92e3b8ef67e03da2a566b3a9c9788e905f2d` |
| `tests/ci/browser-smoke.test.ts` | `4f2e7a9e02ba37eb8d86a3cecd1c0b9d7feea47e` | `ba96c0b596b12e22eccfda03c63f1e558725a4a05e4d5e4a3c10074a4146f8cf` |
| `tests/integration/payout-parent.test.ts` | `47c47e2d6d42bf11f1e5376a24fc2d1ea9fc0f4f` | `5e95a27644c1050e9cf4116ea04f6c8d25a029c7d84f66ea5eb78efbfaa838ca` |
| `tests/integration/import-ui.test.ts` | `e09765756bd446747bd5773fc9fcff88f4a50eed` | `b721c4dffb933a97285590bb2b93b66953893aa7652383506d3cdff5ab887097` |
| `tests/integration/middleware-contracts.test.ts` | `27159b1d2323664e8ead7ca1a52ac7acc245bbe2` | `d94a3cdfe6d324bb12ec183e895bec4b8dd5e69e79ff09a4923502315f20fc3e` |
| `tests/integration/http-contracts.ts` | `c3c29a766042ef360d5e82ad213cbc3efde879cd` | `763fa6fa7612b103b77b6977f74c669f9e1358a47814fc7d6d05ae4e7e842b43` |
| `tests/payout-ui-review/integration.test.ts` | `65c3e6affb6d1dad18aaf9a34ad8cad24178caf0` | `496c76e5357f50be0ab774bfbb1d0266a89e6a2a8e8b16d177bcd8025b545682` |
| `tests/payout-ui-review/client.test.ts` | `1b827f1143f7ba42fc55a9f7d48f3ad607a58449` | `4664d3907a110ae7a7d3d369eb18b734e3876d66b8d4fa1e8938ddf338be4323` |
| `tests/payout-ui-review/browser.test.ts` | `df4437e8ab79e11319d6f6d0fd0eb85966c462cd` | `85952bc0ed0b93441903aa46a090f08e3f0c2bcda223f8414613bd406f808cf7` |
| `tests/payout-ui-review/fixture/astro.config.mjs` | `2843d991742e6827f1cbe5e93d2b64dbd617fd0c` | `477ccae1921eac71e153733c5d346e57b1eb08ff1769da98ba6679144e19f36d` |
| `tests/payouts/payouts.test.ts` | `532e42d97732414c15a995c6ff0dd85d2b40f5ff` | `d63c920374cf5fc4c0b0047b4b7b89858ea13708f23c573b6e98297b22bdc818` |
| `tests/guide-discovery/state.test.ts` | `b83241aac86a71718d85ffcd20509a1b384d54ce` | `65fe46f1e8ad241417e4c28636de78335162f0ec2def6c8e423b9f834abb6afa` |
| `docs/superpowers/progress/2026-10-13-payout-ui-review.md` | `333b19731d134da7d1a545344f14204bf716123c` | `b578cc0a3345ebc614fa317606f6365b3d20be4c0282c538c8699904968e39c1` |
| `docs/superpowers/progress/2026-10-13-base-client-review.md` | `4fdd51d79128a6b21ca349a9d61dda7d8e13b0dd` | `fb1dd1d1d3cae71ca749ac76c726df5854f68d3714558c8d7e3f8b08ad78a364` |
| `docs/superpowers/progress/2026-10-13-integration-contracts.md` | `7837b1ab739b8d854e44fec7dbfb4acbebf8735d` | `54522de1b2df0d4911f8dfae197795bf252a131b7a05057cecf38bf821ea612e` |
| `astro.config.mjs` | `e5ddbb5782e5e1a86b2662f2a5eba39c960d7457` | `8c1c102cbcf1e3b1fb547384be5854823fa66fa93803fa7b1f8df77eb58987e0` |
| `package.json` | `af3e728e3ad6bfd2add67d69d0243bd006f279d7` | `38fb0881016c0531dc4e2799e02961beba7d512a2e6692d6cabbc6846100eeca` |
| `scripts/run-tests.mjs` | `95e6055df531fe8db3762dd81f2f376e165d50a5` | `a53e661a9058424fccb8e3dc8dbd8d0958e20a380154599840ea1f8729e60983` |

## Final19 exact-object review and new finding

Coordinator reply to `msg_7809c0b7db0e` supplied final source `de6e8b563136d0eaaa714f1ac0dc52df04b8c40d` and assembled integration `7dd7c783bdc6c9121cc2a0b43d856c3db3c8808f`. Independently verified supplied `/tmp/rosharan-orca-wave1/final19-source-mapping.json` against actual git objects:9/9 source/integration blobs match, and those nine paths are the complete `0e35929..7dd7c78` changed-path set. All other product inputs remain byte-identical to the pinned baseline. Read the complete narrow diff, final changed client and panel boundary bodies, unchanged parent cache/Summary/middleware/payout service/API context and actual new client/integration/browser tests.

**R8 cleared at final19:** `payout-client.ts:16–29` maps send/abort/body/JSON failures, malformed declared-success envelopes,5xx,408,499 to a typed reload-required unknown outcome. Generic text suppresses unsafe/error-body claims; the original cause is retained without rendering it. Known validation/refusal handling and409 remain distinct. Actual parent callbacks carry returned ambiguity locks across unmounts; same-ID/different-allocation B remains unaffected. `PayoutPanel.tsx:100–132` preserves budget/manual amount edits through same-identity, unchanged metadata/eligible snapshot reconciliation finding no accepted server plan; changed eligibility, identity or a returned accepted plan resets/freezes safely. Payment failure copy at236 says the server may have recorded the change. No automatic mutation retry is introduced. README smoke wording matches the existing restricted runtime-role fixture.

**Important R9 reproduced at7dd7c78 — resolved atc212ecc below: a committed confirmation with its response still pending regained an external payment link on Raw → Summary.**

- Exact assembled7dd7c78 locations: `src/components/WarReport.tsx:124–144,642–644`; `src/components/war/WarReportSummary.tsx:49–50`; `src/components/war/PayoutPanel.tsx:78–88,109,220–247`.
- Repro: load A's accepted unpaid$10 plan; start Confirm paid; commit that confirmation but hold the acknowledgement; switch Raw Data then immediately Summary before letting the response complete. The keyed remount creates a new panel whose busy/gate state is empty and restores the parent's unpaid plan, because the parent tracks acknowledged payouts/reload errors but no pending barrier.
- Independent evidence: used final committed actual-parent/Summary/Panel lifecycle harness with only its simulated API hold moved from before mutation to after updating the server fixture, plus a new in-memory observation. It asserts the server has paid=true while the acknowledgement is held, then reports two active `$10` Open payment hrefs, aria-disabled=false, Confirm paid disabled=false after the real Raw/Summary handler flow. Releasing the held500 response correctly locks afterward. All23 existing scenarios still pass under this stricter after-commit hold, as does the observation probe; those green existing cases release the response before returning Summary and therefore miss the exposed interval. This is simulated committed state and withheld acknowledgement, not an independent live DB/browser run.
- Impact: the administrator can initiate a duplicate external transfer while the original confirmation outcome is still outstanding. Per-member SQL revisions reject a later duplicate status write but cannot undo the external transfer. This is the same money-state/navigation boundary as R1/task19, not a broader schema or session request.
- Direction: retain an origin-scoped pending/reconciliation barrier across panel unmounts and release it only under a correctly associated completed outcome, without locking unrelated B or clearing a sticky uncertainty/409 lock. Add a regression that remounts Summary BEFORE the held post-COMMIT response resolves, and verify both success and unknown outcomes plus reconciliation while a mutation remains pending. Coordinator owns fixes and any parent-contract change.
- Escalated promptly as `msg_922555440712`; readiness was held With fixes until the exact final20 correction described below was reviewed.

**Final19 independent verification:**96 pinned in-memory tests passed,0 failed,0 skipped on Node v24.15.0: base15,parent4,parent/Summary/Panel23,payout-client2,uncertainty-client19,import UI4,middleware10,payout service/client8,guide11. Separately24 executions passed with the after-commit hold (23 existing scenarios plus the new observation), establishing the R9 evidence above. `git diff --check 0e35929..7dd7c78` passed. Supplied final19 evidence is focused44 pass, browser1/1 zero errors, full352 total/339 pass/13 skips, check0 errors/0 warnings/14 hints and buildexit0; these were inspected from its pinned progress, not rerun as native browser/SQL/full Node22 checks here.

### Final19 source-to-integration manifest

| Path | Source and integration git blob | SHA-256 |
| --- | --- | --- |
| `README.md` | `b529506bc75496dff2217b07ddd8598a57afd91b` | `2dfc36bf98949c52574ccb022779373c6460b5214fec935f42891fc74a88d362` |
| `docs/superpowers/progress/2026-10-13-payout-uncertainty.md` | `58c0b65270fe615242c2f1ec49192995bff01cc3` | `434675450b0fb8c8876aec3301fce90a5fbc7077a17ce5baf50ac97247a82dfa` |
| `src/components/war/PayoutPanel.tsx` | `a7387556ca667e0023af73b2838eb3afe74bb526` | `37924c58df32bebe8d919fb495386bbf9a9fb000d9965cffd66ba2bd60c75046` |
| `src/lib/payout-client.ts` | `cbb85afa51214a3bb7fef640a53b1ed206e9699f` | `9563d83e5f70bded23b396f2ad048c35f96268db5a9cbd0db734433d5e04b90a` |
| `tests/payout-ui-review/browser.test.ts` | `618cbccb6c753f99468d556e7006339625fcdfff` | `2e65a8b80503fc40decd2731d058e43b06cefb5febb0301295899e83b77b2279` |
| `tests/payout-ui-review/client.test.ts` | `8a43624968daac098c68115ef4ed166178eaf03b` | `c74ad4f02899638ad22674412b2b6c0b5c102a9c81d33411abf22b7fb0dd5c45` |
| `tests/payout-ui-review/integration.test.ts` | `4ab975562f7e0a1f7a1ff1198f0c9c5dbff08908` | `3eb4d41849aad754a950819c72dbdff734141380725ac10625024b4761a6e6e1` |
| `tests/payout-uncertainty/client.test.ts` | `5a9ad67c62aa48f58f56426b0e91b9400fc276c8` | `bd2d8df07f9d59c8a513af0648aa1055d6eef75bf8bb1ad33d44244ade98c90b` |
| `tests/payouts/payouts.test.ts` | `ff5d1192329402cdb2c53309990fa955f3d474c4` | `89905578465f3d87efcbef549442dbdf05cc6ad0ec8cd6635851e5dee45b6093` |

### Additional unchanged helpers consumed by the pinned test loader

| Path | Git blob in assembled7dd7c78 | SHA-256 |
| --- | --- | --- |
| `src/lib/csv-export.ts` | `034b37b026e3307a66b68810b47ef4f8e76f1d17` | `097c659a402284db7d99819ecb6e6e93106a8fbd342ec7963527e635e1bbadeb` |
| `src/lib/csv-war-report.ts` | `9d7dbd790da84e5c7eedfb070eebf7d4f9ff661d` | `3347d84b6e281a6cd14375cef03cf3f8e4129a860910714bb05925421bce1602` |
| `src/lib/import-credential.ts` | `68d6958185e6daf71380a9a217dea6ae676300f5` | `4a8837ff01666ba5d411b0e88482c2e6db52ecaa4a4bbf3a3f04c622bd96f734` |
| `src/lib/request-limits.ts` | `b2b2a3c1158d6c1a4ac48481259e53b0ac3e529e` | `bb41482452b218116f4b18074697c5bb80be794f8d0a6a8b46ad3ffae93c9f4d` |
| `src/lib/torn-api.ts` | `67f1117bf2d69b318b1055a4f9cc1517f612781f` | `8c1632bd12ab72b71460cb7da416536619ac63732baae783d9cef5a47c216963` |
| `src/lib/torn-pagination.ts` | `e807584db10fece66faad3f26011ab926b4fc4b9` | `0bcf79b274937af8837d062259226d5a8c93d380fdfb856858a29e85f8063af5` |
| `src/lib/upstream-budget.ts` | `960c8cba007f17c34d59489d78c3e612b6056e09` | `856b541e3a128d1af9e83f5d79cda137a4f579f114a524bea445fe2ef8a9a8b2` |
| `src/lib/upstream-client.ts` | `8ad2fd02d8dbde9fb277f5f18a8677fc5b2618da` | `cac44a9d642e8daa6fd2c4d19a2068bab3d895bf3fb9afc8182d08a826b17107` |
| `src/lib/upstream-fetch.ts` | `da262d3e63d15d42522e568110046408c9086c86` | `0cf0ba872b5a225bf8240cf87890ee687b6bc5581f91d662c904f087622f2ecb` |
| `src/lib/upstream-policy.ts` | `94526bd95b4ea47f600c71d3e859e79441a4057b` | `4c808260343ff0adde2fd89b93232f1e03a0a3ce5055b3997a212c5792d4f4f9` |

## Final20 clearance and final assessment

Coordinator reply to pending question `msg_96cab938bdc5` supplied correction source `c7404a783ba32efb4a3abd45c05b075fee5e0988`, integrated at `c212ecc50c4ee1c9de442c623b674e7342bab99b`, and disjoint CI diagnostics source `bc7ec13dedd9b6352cba3403988bdc046fefe594`. The exact ancestry is0e35929 →7dd7c78 →4d1f99e7beab9d1f58ec143204455b70767c68c7 →c212ecc;4d1f99e is the diagnostics-only parent, not the final product tree. Independently verified `/tmp/rosharan-orca-wave1/final20-source-mapping.json`8/8 against actual source/integration git blobs and its entire changed-path set against4d1f99e. Both CI diagnostic paths matchbc7ec13 at finalc212ecc,2/2. All other final inputs are byte-identical to the previously reviewed compositions. Read these manifests in baseline →final19 →CI →final20 order; later rows supersede earlier blobs for changed paths.

**R9 cleared:** `WarReport.tsx:124–158` retains an origin-scoped operation token in the verified user/faction/name cache. Begin validates the visible verified origin and sets pending synchronously before HTTP dispatch; duplicate/stale begin calls cannot bypass it. Only the matching token settles the operation, merges monotonic acknowledged payout state and releases pending. Known400/403 failures now notify settlement too, preventing a permanent pending lock; unknown/409 transitions retain the sticky reload requirement. Late A settlement updates only A, while B can complete its own mutation.

`WarReport.tsx:329–343` preserves pending on authoritative reload and retains locks created after that reload began. Summary forwards pending/begin/change (`WarReportSummary.tsx:18–20,51–52`), and Panel combines parent pending with local busy (`PayoutPanel.tsx:93–96`) plus origin/mount checks. All accept/confirm/correct handlers notify every returned outcome using its operation token (`:204–251`). Raw/Summary and A/B/A cannot restore actionable old links while acknowledgement is outstanding. The post-ACK passive-effect gap is also closed: parent-managed Panel renders rows/budget/freeze directly from the authoritative payout in the same render that releases pending (`:78–88`), rather than briefly restoring its old local unpaid rows. Same-snapshot unaccepted draft reconciliation and known-refusal retry remain intact. The standalone Panel fallback retains its earlier local contract; the actual production parent always supplies the new begin handler.

**Independent final verification:**118 pinned tests passed,0 failed,0 skipped, no cancellations, exit0, on host Node v24.15.0 using the same read-only in-memory loader. Counts: base clients15,parent4,actual parent/Summary/Panel45,payout-client2,uncertainty-client19,actual import UI4,actual middleware10,payout service/client8,guide11. The22 added boundary scenarios cover every action before/after simulated COMMIT, immediate remount before ACK, same-report reload/A/B/A, synchronous duplicate/token guards, B completing independently, matching success, known400/403 settlement, held409, unknown500/network settlement and sticky locks, reload/outcome ordering, per-render post-ACK href capture and higher revisions found by reload. This executes the original R9 symptom as a disabling regression and checks all captured renders after ACK; no browser or live SQL run is claimed. Fresh mapping checks8/8 and CI2/2, plus `git diff --check 7dd7c78..c212ecc`, passed.

**CI supplement inspected:** the diagnostics diff changes no product code, navigation/readiness behavior, timeout, retry or substantive assertion. An independent TypeScript AST comparison verifies all39 `assert.*` call texts are byte-identical before/after. Diagnostic capture is bounded and rethrows the original failure before existing cleanup; URL queries/credentials/fragments and request headers/bodies/cookies are excluded. The historical login-load stall has no proven cause and is not claimed fixed; supplied fresh controlled root/trailing passes support current acceptance only.

**Supplied final20 evidence, not independently rerun:** pinned progress records70 scoped passes plus one explicit browser opt-in skip, separately real React browser1/1 with zero page errors and a MutationObserver checking transient post-ACK hrefs, full374 total/361 pass/13 skips, check0 errors/0 warnings/14 hints, and buildexit0 on Node22.23.3. The CI diagnostic progress records controlled root/trailing production smoke passes and a controlled CSS-hold failure validating diagnostics, not attribution of the historical stall. No final coordinator runtime/DB/image/main result is inferred from those worker runs.

### Final20 and CI reviewed blob manifest

| Source | Final path | Git blob atc212ecc | SHA-256 |
| --- | --- | --- | --- |
| `c7404a7` | `docs/superpowers/progress/2026-10-13-payout-pending.md` | `91c03fa024f8eebd3261dde7a3a4fac6cf8c3841` | `da9f6df20248db371c24d84a54a18db7b10583676fe1e6c0271008b062f5d493` |
| `c7404a7` | `src/components/WarReport.tsx` | `4f6ca01a81e64bad7c82ac0a35b532daee2ebd15` | `f8a0eea6c4996024d5a88df97a5342f878542c8663ed7cd8f645d7c6679edfbd` |
| `c7404a7` | `src/components/war/PayoutPanel.tsx` | `1d194fdb2db9df7781d40970fd4b09051cb1c61c` | `69917bfb967f4b26fd4e5e996fbb5f43788fcfe0cad7ba2c6c98cd64a167b0ad` |
| `c7404a7` | `src/components/war/WarReportSummary.tsx` | `4ea00aadcefe9022abeb8e9e80024e3e3575a1f1` | `32fe55eb1cc017db5048baf945220cafc123326dc84d74d5cf627276a0cecb6f` |
| `c7404a7` | `src/lib/payout-client.ts` | `2b1e85c866af68385e25c1d64e0b4e70e9cafb36` | `d22d7f5816372fc1a25f351bc2ccf691c836886790a29fb57bbf86dff00b1056` |
| `c7404a7` | `tests/integration/payout-parent.test.ts` | `e7770325837a8ea2fff7b808f718a9a02c90afa2` | `68625802a8782b9e03d1c7263bf51623cf749ff15e2f8bf1cb79635301f07dd8` |
| `c7404a7` | `tests/payout-ui-review/browser.test.ts` | `56405babebdf371797a186e6e083021aae59579b` | `89d8d696ec1ed06273d317d61f17d3186c978f5045c9d14ceb10afb94afdbab3` |
| `c7404a7` | `tests/payout-ui-review/integration.test.ts` | `fea5cfb36b70140a936c1805165b26ba67dc0c5e` | `fe88633c05f0ebfe141b0a2e29b9fb9a1c04b7763a25b127496fa91899d0e7c6` |
| `bc7ec13` | `tests/ci/browser-smoke.test.ts` | `2be28e157692aac6e9c86cc74403869c05f75135` | `8dd632b7395dda799ed8afbdd8f118a2db68e2ca78c7dab460b33a9e0d2620c9` |
| `bc7ec13` | `docs/superpowers/progress/2026-10-13-ci-smoke-debug.md` | `d998523e37fb3a2322078e0c2617ef3cdd47e649` | `59c85bf04bbf31ed414aed0e6872341933246b21d5ff0e7bb12ba6e8980d4083` |

**Final Critical: none. Final Important: none. Final Minor: no new blocking defect established; deferred #45 return-target and #46 malformed roster remain open by instruction. Ready: Yes for the bounded reviewed product wave.** Final Node22/full root/subpath/livePG/runtime/scans, validated tag/squash/main push and cleanup remain coordinator-owned. Original partial accessibility/theme/mobile/provenance/global-purge/session/key-storage limits and full-page/tab pending persistence remain explicitly outside this clearance. No completion of all41 issues is claimed.

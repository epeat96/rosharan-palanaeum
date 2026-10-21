# API contracts — review fixes, round 1

Base/original delivery: `e1c5ffc71dfc764c3831b410eb48250be1da1091`.
Independent review supplied by coordinator: `59a4be69e8e916e575f870ee5a6c5ee60039406b`, copied to `/tmp/rosharan-audit-completion/reviews/api-contracts-review.md`.
Task `task_b8b7bea3dc2e`, Dispatch `ctx_fddb48878f94`, terminal `term_9e94d5c2-2fea-4887-a534-dd72c8f67b38`.

## Delivered commits

- `6b59387cf04e8b74334087f650ed734442c7bc5b` — payout-only finite body bound and maximum-supported full-distribution handler/service regressions.
- `0a4dfdccacce6ee30f474b393d519aa6bd838116` — authoritative permission confirmation callback, AdminPanel adoption, store regressions and offline real-panel integration test.
- This report is committed separately after those implementation commits; the final Orca completion receipt supplies the documentation commit/head.

## R1 — maximum supported payout acceptance

The shared 16,384-byte small-mutation bound rejected valid full draft rows before the payout service could validate them. PayoutPanel builds and submits `memberId`, redundant `member`, `shares`, `amount`, `enabled`, and `paid` for every eligible member. The report owner's exact `d206a04` deep read boundary supports 1,000 members and names of 200 UTF-16 code units.

Added `PAYOUT_MUTATION_MAX_BYTES = 1000 * (200 * 6 + 256) + 2048`, or **1,458,048 bytes**, used only by the payout handler. At most six JSON wire bytes per UTF-16 unit covers escaped controls and unpaired surrogates; ordinary three-byte BMP Unicode and four-byte surrogate pairs are smaller. Each row has another 256 bytes reserved for fixed field names/punctuation, two at-most-16-digit safe integers, a finite shares number (well below 32 serialized characters), and boolean flags. The 2,048-byte envelope reserve covers a 200-unit escaped report name (1,200 bytes), action, budget/remainder safe integers and fixed JSON overhead. This bounds the existing JSON.stringify caller contract; arbitrary whitespace, extra fields or excessively escaped equivalent documents need not fit. Other endpoints retain the shared 16 KiB limit, and the payout read still has its five-second deadline.

Committed tests send the complete actual panel row shape through **createPayoutHandler and its real applyPayoutMutation**, with 1,000 recipients, 200-unit CJK or JSON-escaped surrogate names, safe-integer maximum IDs/budget, large amounts and long finite shares. They check the response/published plan, all recipients, trusted actor, default unpaid revision/history, and frozen-plan rejection without a second publication. Oversize tests add full recipient rows rather than arbitrary padding and require 413 before a transaction with absent, dishonest and correct Content-Length. Anonymous, non-leader and non-family callers leave stalled bodies unread. Existing targeted service/handler tests continue checking server-derived names and eligibility, faction scope, frozen plans, revision conflicts, audited corrections and invalid legacy allocations.

No payout service, store, route wrapper or PayoutPanel was changed. In particular, transaction/locking/history behavior is preserved; these synthetic update-boundary tests are not live database atomicity evidence.

## R2 — publish after authoritative Recheck confirmation

PermissionStore now owns a single confirmation callback. Immediate matching authoritative reads invoke it after reconciliation, including when the POST response was lost after commit. Failed immediate reads retain the requested value privately alongside existing uncertainty. A successful Recheck compares the authoritative result with those outstanding requested values, settles the attempts, publishes the authoritative state, and invokes the callback once if any recovered write matches. Repeated refreshes cannot publish those attempts again; matching multiple recovered attempts in one reload produces one shared capability refresh.

AdminPanel supplies `notifySessionChanged('permissions')` through that callback and removes its separate update-completion notification. Initial loads, optimistic values, POST acknowledgment alone, pending/failed Rechecks and authoritative mismatches do not notify. A successful mismatching Recheck settles the attempt without notification, so a later unrelated server change cannot revive it. Existing per-member synchronous locks, last-confirmed fallback and protection of other members' pending optimistic state remain intact.

Committed store tests cover a committed POST followed by failed immediate GET, failed Recheck, pending Recheck, matching successful Recheck and repeated refresh; immediate confirmation with successful/lost POST response; and mismatched immediate/Recheck results followed by unrelated refreshes. The offline integration test bundles the **real AdminPanel, PermissionStore and roster client/state**, injects them into about:blank, and exercises actual controls for both immediate and recovered success. Only HTTP and the shared-session notification sink are substituted; it asserts exactly one notification, one POST, confirmed checkbox state, and **zero browser network requests**. No server, external network, screenshots or image generation are used.

## RED evidence (before each minimal fix)

1. `npm test -- tests/contracts/payout-body.test.ts` → **2 passed, 3 failed**. Both maximum-supported cases returned `413 !== 200`; the payout-specific cap assertion failed because that export did not yet exist.
2. `npm test -- tests/roster-admin/permissions.test.ts` → **12 passed, 2 failed**. Recovered and immediate confirmation callbacks each remained `0 !== 1` with the original store. Mismatch cases already passed.
3. Original AdminPanel/PermissionStore contents were temporarily restored from `git show HEAD:<path>` in a Python `try/finally` (before the fix commits), then `PERMISSION_UI_CONTRACT=1 npm test -- tests/roster-admin/permission-notifications.test.ts` → **0 passed, 1 failed**, expected 3-second wait for the missing recovered notification. The finally block restored the fixed files, and the final green command below reran this same regression.

## GREEN commands and output

Final focused run:

```sh
PERMISSION_UI_CONTRACT=1 npm test -- tests/contracts/payout-body.test.ts tests/contracts/api-validation.test.ts tests/contracts/admin-permissions.test.ts tests/roster-admin/permissions.test.ts tests/roster-admin/permission-notifications.test.ts tests/roster-admin/roster.test.ts tests/payouts/handler.test.ts tests/payouts/payouts.test.ts
```

Output: **62 tests, 62 passed, 0 failed, 0 skipped**, exit 0, about 2.5 seconds. The sanitized `Update member permissions failed` stderr line is intentional coverage of the existing simulated database-error handler. Earlier focused green runs were 17/17 payout tests, 32/32 permissions/roster tests, 61/61 combined tests before the additional panel integration, and 1/1 offline panel test.

Scoped TypeScript validation:

```sh
node_modules/.bin/tsc --ignoreConfig --noEmit --target ES2022 --module ESNext --moduleResolution bundler --jsx react-jsx --allowImportingTsExtensions --allowJs --checkJs false --skipLibCheck --types node,vite/client src/lib/api-validation.ts src/lib/payout-handler.ts src/lib/roster-permissions.ts tests/contracts/payout-body.test.ts tests/roster-admin/permissions.test.ts tests/roster-admin/permission-notifications.test.ts
```

Output: **exit 0, no diagnostics**. This is scoped validation, not a full Astro check; the panel is compiled/exercised by the offline integration. Initial ad hoc TypeScript attempts encountered TS6's required `--ignoreConfig`, missing Vite ambient types/deployment-config JS declarations, and an owned optional-plan assertion diagnostic. Added the assertion and supplied the correct Vite/Node/JS context in the final command; no ambient production code was changed.

Supplemental pure report composition (temporary, no application DB/network): materialized exact `d206a04` report-snapshot/warMetrics/warConfig/accolades/payout-service modules from the independent review fixture, bundled the current owned handler with esbuild (`bundle`, `platform:node`, `format:esm`, `packages:external`, `external:['./db']`), and used a local dependency symlink. `node /tmp/api-contracts-fix1/composed.mjs` → exit 0:

```text
UTF-8 BMP: generated + deep-read exact report-owner d206a04 snapshot; 1000 eligible recipients, 200 UTF-16 units each, 694087 wire bytes; real handler and both payout services agree (200).
escaped surrogate: generated + deep-read exact report-owner d206a04 snapshot; 1000 eligible recipients, 200 UTF-16 units each, 1294087 wire bytes; real handler and both payout services agree (200).
```

Those plans use actual generated Recruit eligibility and the full PayoutPanel row shape; expected payouts come from the exact peer service and match the owned handler response. This supplements the durable committed maximum-handler regression, not final merged routing/persistence evidence. Setup-only attempts using tsx against the peer's adjacent .ts/.js materialization and an output outside its dependency-resolution directory failed module interop/resolution; the final plain ESM bundle and local dependency link resolved both without installing or fetching anything.

`git diff --check` → exit 0, no output.

## Scope and remaining integration

Both requested findings are addressed within the assigned product files and focused tests. No other product files, global themes, schema, raw-body reader, dependencies, environment files, credentials, application database or network service were changed or used. No nested workers, full suites, migrations, image builds, pushes or issue changes were performed. Existing Astro guidance was not fetched because this dispatch expressly forbids network; no Astro component/routing/styling source was edited.

The coordinator retains independent re-review and integration ownership. Preserve the session owner's **requireFreshUserAuth** payout route wrapper when integrating: this baseline branch still has its original peer-owned getUserAuth route, while the handler continues to authenticate and check leadership before any body read. Final merged session/shared notification behavior, deep persisted report boundaries and actual PostgreSQL locking/atomicity remain integration gates; this fix does not close whole-branch #15 by itself. The earlier route ledger's payout 16 KiB entry is superseded by the payout-only bound above, and the independent review already confirmed that the import owner's bounded compatibility wrapper and primitive retry-stage fixes exist in `676177f873d7836c5253dcd509c9e595da300ab4`.

Orca inbox checks were empty at every natural checkpoint through verification; heartbeats used the live Task and Dispatch IDs. One final inbox check precedes the required single worker_done.

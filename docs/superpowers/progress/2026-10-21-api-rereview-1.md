# Independent API fixes re-review — round 1

**Verdict: CLEAR for the scoped R1/R2 fixes.** The prior R1 Important/P2 payout acceptance regression and R2 Minor/P3 recovered-confirmation notification gap are addressed. No new actionable defect was established in this diff; there is no outstanding severity/location/reproducer finding. This verdict does not clear candidate integration or whole-app production behavior.

## Immutable sources and scope

- Original: `e1c5ffc71dfc764c3831b410eb48250be1da1091`.
- R1 fix: `6b59387cf04e8b74334087f650ed734442c7bc5b`.
- R2 fix: `0a4dfdccacce6ee30f474b393d519aa6bd838116`.
- Owner report/head reviewed: `202ba7372b803980bdbeccf59a083848ff80ea5a`, including `docs/superpowers/progress/2026-10-21-api-contracts-fix1.md`.
- Original independent review: `59a4be69e8e916e575f870ee5a6c5ee60039406b`, `docs/superpowers/progress/2026-10-21-api-contracts-review.md`. Its blob exactly matches the supplied `/tmp/rosharan-audit-completion/reviews/api-contracts-review.md` (SHA-256 `6fccf4629fb2c12b2fcf579d18e2d5da9b5cf0c96cb908310727cc5af7b0a366`).
- Pinned report peer used solely for pure composition: `d206a042ac20a450c891d9f3585754ca7c19506b`, the same supported report contract cited by the original review.
- Live review Task `task_d42e1dd84823`, Dispatch `ctx_35b8984ffaff`.

Inspected the complete original-to-head diff and relevant unchanged consumers. Production changes are limited to `src/lib/api-validation.ts`, `src/lib/payout-handler.ts`, `src/lib/roster-permissions.ts` and `src/components/AdminPanel.tsx`; three focused test files and the owner report account for the remaining diff. An exact path diff confirms no change to payout service/store, PayoutPanel, payout route/session wrapper or shared body reader. Read applicable AGENTS and Orca/verification skills; no Astro routes, Astro components or styles were edited.

## R1 — CLEAR: supported payouts fit a bounded, payout-only reader

**Source:** `src/lib/api-validation.ts:9–15`, `src/lib/payout-handler.ts:17–22`; unchanged panel row construction/submission at `src/components/war/PayoutPanel.tsx:125` and `:211`.

The new `1,458,048`-byte bound is payout-specific. The shared constant remains `16,384`, authorization still precedes the reader, and the handler still explicitly supplies `timeoutMs: 5000`. The allowance reserves six bytes per UTF-16 name unit, 256 additional bytes per row, and 2,048 envelope bytes. Six covers JSON-escaped code units, including lone surrogates; the row reserve covers the panel's fixed keys, safe-integer ID/amount, finite shares and flags. The envelope covers the 200-unit report name, action, safe-integer budget/remainder and punctuation. The scope is the existing serialized panel contract, not arbitrary equivalent JSON with unlimited whitespace/extra properties.

Independent probes materialized all inputs directly from the named Git objects in `/tmp/api-rereview-1-independent/`. Each case generates and deep-reads the exact report peer's server-generated snapshot with 1,000 eligible Recruit members. It constructs the full actual panel shape (`memberId`, `member`, `shares`, `amount`, `enabled`, `paid`), with 200-unit recipient/report names, maximum safe IDs/budget, 9,007,199,254,740 per recipient, remainder 991 and long finite shares. The real fixed handler invokes its real mutation service through an injected update boundary; the entire response payout must equal the exact peer service's output.

| Name encoding | Actual streamed bytes | Original handler | Fixed handler/service |
| --- | ---: | --- | --- |
| 200 CJK BMP units | 728,288 | 413, no update | 200, all 1,000 rows equal peer output |
| 200 JSON-escaped lone surrogates | 1,328,288 | 413, no update | 200, all rows equal peer output |
| CJK encoded explicitly as Unicode escapes | 1,328,288 | 413, no update | 200, all rows equal peer output |
| Mixed control/quote/backslash/surrogate escapes | 928,288 | 413, no update | 200, all rows equal peer output |

These requests use a dishonest `Content-Length: 2` and split UTF-8 byte chunks; acceptance therefore exercises streamed byte accounting. The explicit-escape variant supplements the panel's normal JSON.stringify forms.

Additional independent boundary checks passed:

- Pad a valid complete plan with JSON whitespace to exactly 1,458,048 actual bytes: 200 through the real service. Append one byte: 413 before any update, with absent, dishonest and accurate Content-Length; error remains private/no-store.
- Anonymous, member-role and non-family actors: 401/403, zero body `getReader()` acquisitions, `bodyUsed === false`, no update.
- Shared reader using the unchanged 16 KiB bound rejects an over-limit small mutation with 413.
- A real stalled authorized payout body returns 408 after approximately 5,006 ms, with no update. Reader stress/fairness suites were not repeated.

The durable owner maximum-distribution tests were source-inspected: they call the real handler/service, assert complete published plans, frozen-plan rejection and no second publication; over-cap inputs use extra full recipient rows and check all three Content-Length forms. They are substantive compatibility tests, not padding-only acceptance checks. Pure peer composition above independently supplies the deep valid-report boundary that their smaller synthetic report fixture omits.

## R2 — CLEAR: one notification after matching authority, including recovery

**Source:** `src/lib/roster-permissions.ts:20–24`, `:36–55`, `:59–84`; actual adoption at `src/components/AdminPanel.tsx:20–34`.

The store records the requested value when immediate authority cannot be read. Successful Recheck compares those outstanding attempts with authoritative values, clears them even on mismatch, publishes reconciled state, clears the reading lock, then emits one callback when any attempt matches. Immediate confirmation emits after matching authority and pending-lock release. AdminPanel supplies the shared-session notifier through this callback and removes its old separate completion notification. Thus the panel has one emission path; neither optimism nor POST acknowledgment emits independently.

Independent probes cover immediate enable and disable, successful and lost POST acknowledgment, deferred confirmation, immediate mismatch, failed immediate read, failed/pending/duplicate Recheck, and a mismatching Recheck followed by a later unrelated matching server change. All assertions passed: no early or mismatched emission, one on matching confirmation, no repeat on refresh. Three concurrent uncertain attempts (two matching and one mismatching) reconcile with one shared callback; the mismatching attempt cannot later revive. Callback assertions inspect already-reconciled values, cleared uncertainty and released locks. The original store reproduces zero callbacks after successful recovered confirmation.

The committed `tests/roster-admin/permission-notifications.test.ts` was inspected and independently executed against the immutable fixed tree. It bundles the real AdminPanel, PermissionStore and roster adapters, substitutes only HTTP and the notification sink, and clicks the actual checkbox/Recheck controls. Both immediate success and failed-read/recovered-success paths assert one POST, one notification, confirmed checkbox state and no repeated notification after refresh. It aborts browser network routes and asserts zero browser requests; this is a real component fixture, not an exported predicate test.

Negative control: run that exact fixed test file with the original archived tree as its working directory (the fixture resolves the component from `resolve('.')`). It fails at the expected 3-second wait for the missing Recheck notification, exit 1. The fixed tree's run passes 1/1 tests, zero skipped, exit 0. This directly distinguishes original and corrected panel adoption.

## Execution evidence and limits

Node `v24.15.0`; existing sibling esbuild/tsx/React/Playwright dependencies were accessed read-only via temporary symlinks, with no installation. The builder and probes were written independently for this review; source archives/bundles and probe code remain outside the repository.

```sh
# cwd /tmp/api-rereview-1-independent; archives extracted from the exact SHAs above
node build.mjs
node probes.mjs
# exit 0; all four supported-plan comparisons and boundary/notification probes pass

# cwd /tmp/api-rereview-1-independent/fixed
PERMISSION_UI_CONTRACT=1 node --import tsx --test tests/roster-admin/permission-notifications.test.ts
# exit 0; 1 passed, 0 failed, 0 skipped, both fixture paths exercised

# cwd /tmp/api-rereview-1-independent/original — expected negative control
PERMISSION_UI_CONTRACT=1 node --import tsx --test ../fixed/tests/roster-admin/permission-notifications.test.ts
# exit 1; missing recovered notification at fixture line 68
```

Probe SHA-256: `a4d877d2696c994eb03e5fff895790102ced6c9912fb8733f5add1b0e60a5e15`; builder SHA-256: `ac30b84a2c8db1df9fdefcf1ddbe89d645dd8ae9a5e604761315f0b8ed8f1850`. To reproduce the core probes without temporary files: generate the pinned report with 1,000 `{id: MAX_SAFE_INTEGER-i, name, role: 'Recruit'}` roster entries and no events; submit the full panel row shape/amounts above through `createPayoutHandler`, invoking `mutate(report)` at the update boundary; compare its response to the peer `applyPayoutMutation`. For notifications, fail the post-write read, retain the requested value, then resolve reload with matching or mismatching authority and count callbacks across repeated reloads.

No full owner suite, full Astro check/build, dev server, live session wrapper, application database, user environment/keys, external request/recipient, nested worker, push or issue operation was used. All payout URLs are synthetic Request objects; the browser fixture stays on about:blank with local doubles. The initial builder invocation selected a not-yet-created temporary working directory and did not run; creating the archive directory and rerunning resolved setup without changing repository inputs.

The owner report is consistent with source and these scoped observations; its 62-test/scoped-TypeScript results remain owner-attributed rather than independently rerun. The baseline still depends on peer session/client-session integration; retain the independently owned fresh-auth payout wrapper when composing the final candidate. These probes deliberately replace persistence and the shared-session notification sink, so they do not prove PostgreSQL locking/atomicity, real cross-tab delivery, merged route wiring or whole-branch #15 closure. Candidate integration and whole-app production tests remain separate.

Only this report is changed by the re-review; the Orca completion receipt supplies its commit ID.

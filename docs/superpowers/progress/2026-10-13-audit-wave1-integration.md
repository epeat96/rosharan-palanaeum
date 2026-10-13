# Audit wave 1 integration and validation — 2026-10-13

The first bounded audit wave is assembled and independently reviewed at `c212ecc50c4ee1c9de442c623b674e7342bab99b`. It addresses security, authorization, import truth, payout safety, guide discovery, roster recovery, exports, charts, UTC/base routing, readable theme/table primitives, deployment and project documentation. This is not completion of the entire backlog.

## Baseline and integration

The annotated, pushed tag `pre-audit-fixes-2026-10-13` preserves `01cebd035f44531e229feb36491a5759eaacaa05` before main promotion. Twelve disjoint Orca implementation streams launched before the first wait; follow-up fixes and validation produced **21 accepted implementation streams and 5 independent review Tasks**. All 26 Tasks completed. One accessibility Dispatch failed before readiness, was safely released and retried on the same Task. Heavy installs/checks/builds were limited to 3 shared slots.

Each accepted source HEAD was pinned and squashed separately in the integration branch. The original main checkout and origin/main remained clean at the baseline through final validation. Main promotion uses fast-forward only to this reviewed linear squash history, followed by a normal push. The accompanying report/ledger commit changes documentation only; validated executable source remains byte-identical to `c212ecc50c4ee1c9de442c623b674e7342bab99b`. Worktrees are preserved. Reclaimable worker count is 0; user-taken-over terminals were retained without forced closure. Exact Tasks, Dispatches, source/squash commits, scoped outcomes and partial criteria are in [the accounting ledger](2026-10-13-orca-accounting.json).

## Final evidence

| Check | Result |
| --- | --- |
| Node 22.23.3 full suite, with disposable transaction tests explicitly enabled | 386 total; **374 passed, 0 failed, 12 opt-in skipped** |
| Astro check | **0 errors, 0 warnings, 14 existing hints** |
| Matching production build | Root and `/palanaeum/` builds passed with production React |
| Disposable committed migrations and report/payout contracts | Passed; guarded admin fixture and separate DML-only runtime role |
| Production Chromium smoke | Root 1/1 and trailing-subpath 1/1 passed; auth, icons/charts, canonical links, malformedHost,410 migration tombstone, quota/error/cache headers and DDL denial |
| Real React payout parent browser | Passed; before-ACK remount/reload/A-B-A barriers, acknowledged and unknown outcomes, preserved drafts and MutationObserver check for transient old links |
| Live PostgreSQL transaction regressions | 13/13 passed; held locks, read/rollback timeout cleanup, unknownCOMMIT/replay and clean replacement |
| Production dependency audit | **0 vulnerabilities**;4 development-only moderate tooling findings remain under the documented time-limited exception |
| Runtime and migration image scans | **0 HIGH/CRITICAL findings** in both scanned targets |
| Disposable deployment drills | Clean/older history, fail-closed adoption, failedSQL rollback/retry, backup/empty-target restore, restricted migration image, nonroot/read-only runtime, startup rejection and DB-outage503 passed |
| Independent backend/product reviews | Ready yes; **no remaining Critical/Important finding in the bounded scope** |

Final runtime image: `sha256:b9d8f349eef941a893a6b9dc3ee4f0f89f58fb8d145257da31223f77e31391d7`. Migration image: `sha256:6ac8940900b07b0bc49ec1c871322f9dfe8b66db66ec4cf3bc24afd383287679`. Migration inputs (Dockerfile, package/lock, committed SQL and deployment scripts) are unchanged from its reviewed build. Scanner results are severity-filtered, not an all-vulnerability guarantee. Full command logs and source mappings remain under `/tmp/rosharan-orca-wave1/`; durable [backend](2026-10-13-independent-backend-review.md) and [product](2026-10-13-independent-product-review.md) reviews distinguish independent probes from supplied live evidence.

The coordinator's two earlier root smoke failures were caused by building with development React and serving in production mode: failure diagnostics identified `jsxDEV is not a function` and incomplete HTML. Rebuilding the same source with `NODE_ENV=production` made both bases pass. Development fixtures use `NODE_ENV=development`; production artifacts use production mode. No application workaround, weakened assertion or longer timeout was introduced.

## Issue disposition

**22 issues satisfy this wave's acceptance criteria and are eligible for closure after verified main publication:** #6, #7, #8, #9, #10, #13, #14, #16, #18, #20, #21, #22, #23, #24, #26, #27, #35, #37, #41, #42, #43, #44.

**19 issues remain open, including partial improvements:** #11, #12, #15, #17, #19, #25, #28, #29, #30, #31, #32, #33, #34, #36, #38, #39, #40, #45, #46. These include session revocation/refresh, key persistence, payload/resource schemas, strict CSP, faction-owned purge, trusted provenance/archive history, background imports, indexing/pagination, complete accessibility/visual/mobile work, editor drafts, verified client lifecycle, live dashboard, broader continuous test coverage and the two minor review follow-ups. In particular the current leadership clear action still affects shared family raw data; this wave does not implement faction-owned deletion. Payment confirmations are recorded manual confirmations, not execution or verification of Torn transfers. Pending protection here covers the mounted report application; full-page/tab persistence is outside this clearance.

Operator provisioning/secret rotation, existing-volume/manual schema adoption, Traefik/TLS configuration, monitored backup schedules/off-host retention and real deployment remain operator work. Only disposable local data and dummy credentials were used; no real keys/environment files or production data were read or changed, and no production deployment was performed.

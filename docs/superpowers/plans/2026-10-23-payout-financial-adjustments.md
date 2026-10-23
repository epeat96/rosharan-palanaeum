# Payout Financial Adjustments Implementation Plan

> **For agentic workers:** Execute inline under task_869cd0b6dd40; no nested agents. The coordinator owns review and integration into main.

**Goal:** Accept and display frozen, reconciled cash-sale deductions and per-member bonuses while preserving historical payouts and authority gates.

**Architecture:** A pure calculation module validates authoritative roster inputs and uses BigInt intermediates for cash and share allocation. Financial acceptance stores its versioned inputs and breakdown inside the existing payout JSON; existing direct-budget acceptance remains a compatibility path pending coordinator approval.

**Tech Stack:** TypeScript, React, Astro, node:test, PostgreSQL.

**Spec:** The approved dispatched task in task_869cd0b6dd40; coordinator confirmed compatibility/manual overrides and the post-expense preferred faction base on 2026-10-23.

## Global Constraints

- Start from main e9d0fdf in this supervised worktree. Do not touch protected services, data, environment files, or other worktrees.
- Initially create only independent calculation/input helpers, new dedicated tests, and task docs. Await both worker commits and explicit integration authorization before shared edits.
- Report faction 55523 has RA percentage zero, enforced from authoritative report identity at server boundary.
- Money is nonnegative safe integer dollars. Percentages have at most two decimal places and use integer basis points. No invented default policies.
- Disabled members receive zero; zero-share authoritative roster members may receive enabled bonuses. Accepted/legacy plans remain frozen.

## Review Focus

- Floating point cash overflow or percentage rounding must not alter conservation.
- Zero shares must retain the cash pool as remainder and still allow explicit bonuses.
- Client faction/name/recipient claims must never replace authoritative roster identity.
- Frozen financial records reload identically; legacy records retain their original anomalies.
- Authority, report revision and payment revision fences survive integration.

## Tasks

1. Write failing parser and exact share allocation tests, run them, implement independent helpers, and verify focused tests. Include invalid numeric forms, overflow, duplicates, unknown recipients, disabled bonus rows, and zero-share bonuses.
2. After explicit percentage basis decision, test and implement the financial calculation: cuts, expenses, bonus reservation, base allocations, final totals and exact remainder. Record versioned semantics and hand-calculated examples.
3. After both worker commits and authorization, integrate the calculation into acceptance and the permission-aware payout UI. Preserve direct-budget compatibility and supported overrides as coordinated. Show financial inputs and live/frozen breakdowns on desktop/mobile; hide RA input from faction 55523.
4. Verify new acceptance/reload with disposable PostgreSQL and guarded fixtures, legacy/role/revision invariants, root/subpath browser behavior, npm test/check/build. Fix any discovered regressions, commit and push, open a PR, and report exact evidence through the live dispatch.

## Confirmed formula

Net before cuts = gross minus expenses. RA is floor(net before cuts × RA basis points / 10,000), with faction 55523 always zero. Prefer faction cut floor(net before cuts × faction basis points / 10,000) only if the balance after RA, that cut and bonuses remains strictly positive; otherwise retry faction cut on the after-RA balance. Reject when fallback still leaves a zero or negative share pool. Every percentage cut rounds down to dollars; bonuses are reserved once and added once to final member cash.

Example: gross $100m, expenses $10m, RA 10%, faction 20%, bonus $5m produces RA $9m, faction $18m, share pool $58m and final member budget $63m.

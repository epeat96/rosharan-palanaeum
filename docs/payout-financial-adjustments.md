# Payout financial calculation, version 1

New financial plans record gross cache-sale cash, total war expenses/reimbursements, two percentage deductions, explicit member bonuses, share allocations and leader base-amount overrides. This records a plan and payment acknowledgements; it performs no transfers.

All cash values are nonnegative safe integer Torn dollars, up to 9,007,199,254,740,991. Percentages have at most two decimal places and are sent as integer basis points from 0 to 10,000. The calculation uses BigInt intermediates and rounds every percentage deduction and every share allocation down to whole dollars. Default deductions, expenses and bonuses are zero.

Cash inputs automatically show comma thousands separators while typing and when displaying a saved plan. Typing into a default zero replaces it; leading zeros are removed from cash and percentage drafts. Commas are presentation only: calculations and acceptance payloads keep exact unformatted numbers. Empty and invalid drafts remain visible for validation.

## Confirmed order and faction fallback

1. Subtract expenses/reimbursements from gross sales to get the post-expense total.
2. Calculate RA deduction from that post-expense total. The authoritative saved report faction, not the viewer's faction, controls exemption: faction 55523 must submit zero RA basis points; nonzero is rejected.
3. Prefer the faction percentage calculated from the same post-expense total. Use this only when subtracting it, RA and enabled bonuses leaves a strictly positive share pool.
4. Otherwise automatically calculate the same faction percentage from the remaining balance after RA. Reject if this still leaves a zero or negative share pool.
5. Reserve enabled bonuses and distribute the remaining share pool proportionally by enabled shares. Add each member's reserved bonus once to their base amount.

The saved breakdown records both the preferred base and the base actually used, its exact cash value and resulting deduction. The UI explains automatic fallback. The server fixes this version's preferred base to post-expense cash; a supplied client base or mode cannot change it.

| Stage | Confirmed example |
| --- | ---: |
| Gross sale | $100,000,000 |
| Expenses | $10,000,000 |
| Post-expense total | $90,000,000 |
| RA, 10% | $9,000,000 |
| Faction, 20% preferred | $18,000,000 |
| Member budget including bonuses | $63,000,000 |
| Reserved bonuses | $5,000,000 |
| Pool distributed by shares | $58,000,000 |

Fallback example: gross $1,000, expenses $100, RA 50%, faction 50%, bonuses $10. The preferred $450 faction cut would exhaust available cash, so the faction cut becomes $225 from the $450 after-RA balance; the share pool is $215 and the member budget is $225.

## Recipients and overrides

Recipients must be unique members of the authoritative saved report roster. Names are derived server-side. A roster member with zero performance/shares may receive an enabled bonus. Disabled members receive neither base cash nor bonuses, and inconsistent bonus flags are rejected.

Leaders may edit shares within the existing 0–2 range and supply an explicit whole-dollar base amount override. The bonus is added after that base; all bases together must fit in the share pool. Recalculate removes explicit base overrides. Final member cash plus the explicit unallocated remainder always equals the member budget, which includes bonuses. The automatic share rounding remainder is displayed separately from the actual unallocated remainder after overrides. With no enabled shares, the positive pool stays unallocated and only explicit bonuses are paid; the rounding remainder is zero.

## Acceptance and history

The new acceptance payload has `financial: { version: 1, grossCash, expensesCash, raBasisPoints, factionBasisPoints }` plus recipient rows containing `memberId`, `shares`, `enabled`, `receivesBonus`, `bonusCash` and optional `baseAmountOverrideCash`. If a final `amount`, `budget` or `remainder` is also submitted, it must match the server's calculation. Drafts cannot mark recipients paid. The browser sends only these recipient input fields, keeping a maximum 1,000-member financial request below the existing API body limit; names and calculated metadata stay server-derived. The accepted plan includes a frozen `financial` breakdown and initialized payment history.

Acceptance remains bound to a trusted saved report UUID, report revision, tenant faction and fresh authorized role. Existing payment revisions and confirmation/correction history remain independent of report revisions. A payment status change retains the frozen financial breakdown.

Existing direct-budget acceptance remains available for trusted snapshots as a compatibility path; it does not invent financial metadata. Existing accepted plans reload as stored. Every unverified historical legacy report remains immutable regardless of viewer role, including old over-budget anomalies; see [legacy archive migration](legacy-war-archive-migration.md).

## Verification

- `npm test -- tests/payout-financial` runs pure calculation, strict parsing, static field/breakdown and service acceptance contracts.
- `PAYOUT_FINANCIAL_REAL_PG=1 npm test -- tests/payout-financial/postgres.test.ts` starts and removes its own Docker Postgres container on an ephemeral loopback port with dummy credentials and no volume. It does not consume production database configuration.
- `PAYOUT_FINANCIAL_BROWSER=1 node --import tsx --test tests/payout-financial/browser.test.mjs` starts/stops its own synthetic Astro fixture using `dev --background`, on dynamic ports at root and a subpath. It checks desktop/mobile inputs, zero-share bonus eligibility, fallback, errors, acceptance and read-only views.
- `PAYOUT_FINANCIAL_BROWSER=1 node --import tsx --test tests/payout-financial/cash-mask.browser.test.mjs` checks desktop/mobile comma formatting, zero replacement, caret edits, deletion across separators, validation and exact numeric acceptance payloads.
- Run `npm test`, `npm run check` and `npm run build` before delivery.

## Verified on 2026-10-23

Full verification: 1,025 tests passed, 106 opt-in tests skipped; Astro check reported zero errors and zero warnings, with existing hints; the production build passed. The dedicated financial Postgres route test and five existing real-Postgres payout/archive tests passed using disposable containers. Four financial browser combinations (desktop/mobile, root/subpath) passed, plus nine existing responsive/accessibility/payment-browser compatibility tests.

Visual evidence: [desktop](payout-financial-adjustments/evidence/financial-desktop.png), [mobile subpath](payout-financial-adjustments/evidence/financial-mobile-subpath.png). Background fixture servers and disposable databases are stopped/removed by their owning test lifecycle. Existing Astro build notices about CSP syntax highlighting and the missing optional local icon directory remain outside this change.

# War report mobile flow implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Make War ID, saved reports and accolades easy to find on mobile, with advanced options disclosed on demand.

**Architecture:** Retain the existing React parent and backend operations. Use native details/summary panels, a wrapping sticky report navigation bar, stable section anchors, and a motion-aware navigation helper. No scoring, persistence, import, payout or authorization changes.

**Tech Stack:** Astro, React, TypeScript, existing Tailwind/theme CSS, Node tests and Playwright.

**Spec:** User approved the inline mobile layout and delegated implementation choices. Primary workflow: War ID → import if needed → load → results. Keep the current manual-range fallback but visibly summarize it beside War ID. Save and payout configuration stay prominent. Manual date inputs/presets, raw inspection, provenance, revision regeneration and destructive cleanup live behind labeled disclosures. Saved history stays directly accessible and defaults open for read-only members. Accolades remains a separate page with a prominent trophy action. Smooth navigation respects Effects and reduced motion; background refresh never scrolls. Do not unmount the summary/payout when using section navigation or closing disclosures.

## Global constraints

- Existing backend endpoints, snapshot accolades semantics and command-rank guards remain unchanged.
- Preserve saved report revision/base-path links, draft state and revalidation fences.
- No new dependencies; use the current brass/gunmetal theme.
- At 320px every primary action and Advanced disclosure remains reachable without page overflow.
- Effects off or reduced motion uses immediate scrolling; focus moves to the selected section.

## Review focus

- Delayed/failed loads and permission refresh must not steal scroll or clear drafts.
- Unknown/legacy report trust must continue to hide mutation actions.
- Accolades must target the loaded report revision, not edited source inputs.
- Hidden source controls must not make the active fallback range ambiguous.
- Keyboard and narrow/mobile navigation must reach all sections without sticky controls obscuring headings.

### Task 1: Mobile report workflow and intentional navigation

**Files:** `src/components/WarReport.tsx`, `src/components/war/WarReportSummary.tsx`, `src/components/war/report-navigation.ts`, `src/styles/global.css`, `tests/war-ui/mobile-flow.test.ts`, `tests/war-ui/report-navigation.test.ts`, `tests/war-ui/mobile-flow.browser.mjs`, affected browser fixtures.

**Interfaces:** Keep parent callbacks and summary props; add stable, focusable IDs `war-report-overview`, `war-report-members`, `war-report-payouts`, `war-report-revives`, `war-report-history`. `navigateWarSection(id: string): boolean` opens a disclosure if needed, focuses the target and scrolls it into view using Effects/reduced-motion state. A parent navigation request changes only after successful user-initiated loads, not background permission refresh, deep links or save reconciliation.

- [ ] Write failing component tests for closed manual controls, clear fallback source summary, prominent accolades, advanced raw/revision/cleanup placement, read-only history, stable navigation and draft preservation; write motion helper tests for Effects on/off, reduced motion and missing anchors.
- [ ] Run new tests and observe their intended failures.
- [ ] Implement compact source controls, labeled native disclosures, wrapping report navigation, stable summary sections, deliberate scroll/focus behavior and scoped styles.
- [ ] Run focused war UI, controls and payout-parent suites; update selectors only where intentional disclosure changes require it.
- [ ] Add/run real browser checks at root/subpath and 320/375/1440px: keyboard disclosures, no overflow, accolade destination, payout draft preserved, no background scroll, selected target focused and visible. Capture loaded screenshots.
- [ ] Run `npm run verify`; commit the completed workflow and evidence.

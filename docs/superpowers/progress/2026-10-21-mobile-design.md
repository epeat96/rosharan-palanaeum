# Mobile design delivery — issues #31, #32, #33, #34

Owned implementation and focused verification are complete. Whole-issue closure still requires the cross-track production-route and physical assistive-technology checks below; this report does not claim those were run.

## Commits and scope

- Base: `13519c71ee07f1a414746042faf461d87af26904`.
- Shared implementation: `cb3138c` (`feat(ui): complete safe-area shell and accessible themed controls`).
- Verified code/test head: `b03f0039181ef9cd7db1e7021f3b90e09456934f` (`test(ui): verify mobile reflow keyboard access and composited contrast`). The subsequent report-only commit is the final delivery head in the Orca completion receipt.
- Product files: `src/styles/global.css`, `src/layouts/BaseLayout.astro`, `src/components/{Sidebar,MobileNav}.astro`, `src/components/RosterView.tsx`, `src/components/ui/{Icon.astro,Icon.tsx,icon-paths.ts}`, and `src/components/war/{AttacksTable,RevivesTable,KpiTile,DeviationChart,LossesChart,PayoutPanel}.tsx`.
- Tests: `tests/mobile-design/` includes the actual-component synthetic fixture, keyboard/AX/contrast/geometry checks and reproduction instructions. Evidence is in [the adjacent directory](./2026-10-21-mobile-design/). Checklist: [mobile-design plan](../plans/2026-10-21-mobile-design.md).

No AuthGate, UserProfile, ApiKeyManager, GuideControls, GuideEditor, WarReport, WarReportSummary, AdminPanel, dashboard or accolades product files were edited. Payout arithmetic, mutation gates, accepted history, permissions, uncertain-outcome locks and external-payment dataflow are unchanged. No dependencies, lockfile, production DB or credential files were changed; no push, merge, deployment or issue mutation occurred.

## Implementation decisions

The shell has a first-focusable skip link, focusable `main#main-content`, a wrapping compact brand/profile header and shared safe-area variables. Mobile dock sizing and content/scroll clearance share a height contract. At heights up to 480px the mobile dock enters document flow, because a fixed enlarged dock leaves insufficient room for a focused enlarged input; this was reproduced at 320×256 with 200% text and a simulated 34px bottom inset. There is no global overflow hiding. Important buttons/inputs/selects/disclosures have 44px minimum height, checkbox labels are touch-sized, native focus outlines remain visible, and reduced motion is retained.

Astro/React use the same decorative stroke SVG path registry; visible action labels supply accessible names. Panels, raised surfaces, wrapping actions and statuses use actual shared classes, adopted in owned tables/charts/payout/roster and requested from peer owners. Brown/gold/teal identity remains, UI/data use system fonts and tabular figures, dense metadata is at least 12px, and chart text tables are preserved. Google-hosted identity/prose fonts remain optional with local fallbacks; no font dependency/download was introduced.

Payout budget, member inclusion, shares, amounts and correction controls now have explicit names/associations; repeated payment actions identify the member, saving remains named/live, errors associate with inputs, and correction/error actions wrap. This changes accessibility/presentation only.

## Acceptance accounting

| Original criterion | Result and evidence |
| --- | --- |
| #31: login background cannot receive focus while modal active | Actual peer AuthGate component is standalone: one main/h1, no modal and no background navigation. Keyboard visibility toggle and 401 error recovery pass. Final production standalone login route/middleware remains integration validation. |
| #31: all inputs/actions named; sort/view state announced | Owned payout inputs/actions are named/described; native table sorts announce `aria-sort`/pressed state and live summaries. Chromium AX audit finds **78 named mobile / 100 named desktop controls**, with no unnamed exposed interactive controls. WarReport/Summary view controls remain their owner's integration check. |
| #31: sorting/report controls keyboard-only | Actual Enter/Space/ArrowDown/Tab events operate mobile/desktop sorts, payout edits/recalculate, payment confirmation/correction and uncertain-error recovery. Top-level report/import/view workflows are war-ui integration work. |
| #31: skip/focus at desktop/mobile | Skip activation focuses main; visible outlines and last-control/input clearance pass at every tested size, including 200% text and short viewport. |
| #31: automated audit plus keyboard/screen-reader smoke | Custom browser compositing + Chromium AX audit and real keyboard smoke pass. **No screen reader was run**; axe is not installed and no package was added. Coordinator must retain the screen-reader acceptance check. |
| #32: normal text 4.5:1; applicable controls 3:1 | Browser-resolved alpha-composited visible text/control-border audit passes at 320/1440, including chart tooltip/legend/SVG text. Token tests cover every brown surface and chart series/grid/focus palette. Lowest opaque title-gradient stop on header is 5.60:1. |
| #32: secondary/error badges and alerts actual backgrounds | Populated roster statuses, filled badges/alerts, translucent payout-error surface and disabled controls pass. Traveling/Federal hardcoded colors were replaced by theme roles; disabled checkbox opacity previously produced **1.28:1** and is now solid. |
| #32: essential timestamps/evidence legible | Owned metadata uses solid muted color and minimum 12px; no disabled payout row/subtree dimming. Accolades owner reports its evidence minimum 12px/solid text adoption; full page remains integration verification. |
| #32: status understandable without color | Roster status/activity labels, paid/unpaid/history/correction text and live error/saving messages remain explicit. |
| #33: consistent labelled navigation/action icons | Owned navigation, KPI/report headings, export and payout actions use shared decorative SVG plus visible text. Guides/dashboard owners report emoji-free action adoption; final WarReport adoption requested. |
| #33: chart theme/legend legibility | Shared chart colors/surfaces retained, axes readable, legends/tooltip text measured, chart data tables preserved. |
| #33: numeric alignment/tabular figures; readable dense UI | Existing right-aligned numeric columns retained; shared data/UI font and tabular figures applied. |
| #33: shared panels/actions without identity loss | Shared classes are used in owned report/roster/payout screens; API AdminPanel, guides, dashboard and accolades owners confirmed adoption. No unused-token-only delivery. |
| #34: no clipping at 320, landscape, 200% | Full matrix passes with populated data and visible overflow; each size also passes 200% root text. Wide data tables keep local scrolling. 320×256 supplies the 400% effective-reflow substitute. |
| #34: dock above safe area/last control | Simulated bottom inset 34px increases padding/height; last control and enlarged budget input stay clear. Short layouts use document flow. Actual notch/OS keyboard still untested. |
| #34: comfortable touch/focus | Every visible important button measured at least 44×44; input/disclosure heights, label targets and focus clearance verified. |
| #34: reduced motion | Browser context requests reduced motion; computed button transitions are `1e-05s`, asserted by the test. Global animation/transition suppression remains. |

## Verification and evidence

- `npm ci --include=dev --no-fund --no-audit`: 415 packages installed in this worktree; no package changes.
- `node --import tsx --test tests/table-accessibility/tables.test.ts tests/exports-charts/chart-render.test.ts tests/payout-ui-review/client.test.ts tests/payout-uncertainty/client.test.ts tests/theme/contrast.test.mjs`: **48 passed, 0 failed/skipped**. [Output](./2026-10-21-mobile-design/focused-output.txt).
- `node --test --test-force-exit tests/mobile-design/browser.test.mjs`: **6 passed, 0 failed/skipped**. [Output](./2026-10-21-mobile-design/browser-output.txt), [metrics](./2026-10-21-mobile-design/metrics.json), [320 shell](./2026-10-21-mobile-design/shell-320.png), [desktop shell](./2026-10-21-mobile-design/shell-1440.png), [login component](./2026-10-21-mobile-design/login-320.png), [payout error](./2026-10-21-mobile-design/payout-error.png).
- Matrix: 320×740, 390×844, 430×932, 768×1024, 1440×1000, 844×390, 320×256 CSS pixels; every width has equal document scroll width. All also checked at 200% root text; 320×256 represents 1280×1024 at 400% effective reflow, **not a browser UI zoom claim**.
- `npm run check`: **0 errors, 0 warnings, 14 existing hints** across 190 files. [Output](./2026-10-21-mobile-design/check-output.txt). `git diff --check` clean.
- Real owned components were joined to published sessions AuthGate/UserProfile/client helpers and API AdminPanel/cookie-only roster adapter through fixture-only aliases. [Composition heads and source SHA-256 values](./2026-10-21-mobile-design/composition.json). All browser APIs were intercepted, external requests aborted, SSR auth synthetic. No DB/Torn behavior is claimed.
- Regression tests were observed failing before fixes for missing skip/budget names, Traveling/Federal composited contrast, disabled checkbox border contrast and enlarged-input obstruction. Fixture setup errors were corrected before acceptance runs.
- Server used only `astro dev --background` on 4606, and was stopped with `astro dev stop`. DB port 5466 was unused. No full suite, image build or heavy test was run.
- Consulted official Astro [components](https://docs.astro.build/en/basics/astro-components/), [styling](https://docs.astro.build/en/guides/styling/), and [framework components](https://docs.astro.build/en/guides/framework-components/) guides before related changes.

## Integration and remaining risks

Coordinator has the peer adoption requests and confirmations through Orca. Dashboard owner independently composed `cb3138c` and reported 320/390 checks at `6d9db6359d43e257a6496faa23eed32f1f8e2b89`; API AdminPanel and sessions AuthGate/UserProfile were directly exercised here. Guides confirmed shared patterns/44px actions/h1s. Reports supplied accolades styled source (initial `d206a04`); war-ui owns remaining parent/view/date-time/report controls and received explicit 320px/200%/keyboard/error/state requests.

Before closing the four issues, run the integrated production app under the final CSP at root/subpath, including real standalone login route, dashboard, guide reading/editor, accolades and complete WarReport/import/payout/view flows. Physical iOS/Android keyboard/notch behavior, VoiceOver/NVDA/TalkBack and actual 200% browser UI zoom were unavailable; coordinator was notified and requested accurate documentation of substitutes; these remain review evidence rather than device evidence. The custom contrast audit is focused and does not model arbitrary background images/shadows/translucent ancestor groups or forced-color mode. Essential fonts fall back locally when Google Fonts is blocked, as in these screenshots.

Late peer confirmation (Orca `msg_5975d4b716a3`, 2026-10-21 15:37:37 UTC): war-ui reports actual parent API-contract Chromium at 320px/200% text/844px landscape, labelled inputs, Enter import, Summary/Raw pressed/live state, emoji removal and shared patterns. It also reports **47 parent/summary/panel regressions passing with this worktree’s actual PayoutPanel**, including pending/unknown acknowledgement/revision/late-response isolation and archive guards. This is peer evidence, not a test run performed by mobile-design; its immutable owned commit and final shared-shell integration remain coordinator evidence.

# Table accessibility implementation outcome

Outcome: **succeeded for the bounded table-accessibility stream; GitHub #31 remains partial**.

Implementation commit: `e17f49723e887f7a1ddddf98b4279a026b7c5911` on `epeat96/audit-11-table-accessibility`, based on `01cebd035f44531e229feb36491a5759eaacaa05`. This report is committed separately after the implementation; the worker_done receipt supplies both commit hashes. No push, PR, merge, issue mutation or deployment was performed.

## What changed

- AttacksTable and RevivesTable use real `type="button"` sort actions within `scope="col"` headers, `aria-sort` only on the active column, named table captions and `scope="row"` member headers.
- Mobile cards retain their existing data and gain associated-label sort selects and named ascending/descending buttons with `aria-pressed`. They share the desktop sort state and display a polite atomic live order/member-count status.
- Attacks column disclosure stays visible and operable at either breakpoint, has a named fieldset and larger checkbox-label targets, and announces visible column count. Member is protected as always shown, so hiding every optional field leaves identifiable rows/cards and a valid one-column table.
- Sort, export, select, disclosure and checkbox-label targets render at least 44px high; buttons/selects and labels checked in the fixture also meet 44px width. Controls have explicit focus-visible styling and CSV buttons distinguish attacks from revives while preserving callbacks.
- KpiTile uses a semantic description list and native metric-definition disclosure. Table definitions and KPI formula describe the current warConfig/warMetrics behavior, including the positive-score-only faction mean, successful revive classification, weighted score, rank floor and incoming-war-hit count. Existing values and the Rosharan theme remain intact.

## Changed files

Product:

- `src/components/war/AttacksTable.tsx`
- `src/components/war/RevivesTable.tsx`
- `src/components/war/KpiTile.tsx`
- `src/lib/table-accessibility-controls.tsx`

Tests and fixture:

- `tests/table-accessibility/tables.test.ts`
- `tests/table-accessibility/browser-smoke.mjs`
- `tests/table-accessibility/README.md`
- `tests/table-accessibility/fixture/.gitignore`
- `tests/table-accessibility/fixture/Fixture.tsx`
- `tests/table-accessibility/fixture/astro.config.mjs`
- `tests/table-accessibility/fixture/fixture.css`
- `tests/table-accessibility/fixture/pages/index.astro`
- `tests/table-accessibility/fixture/pages/viewport/[width].astro`

Documentation:

- `docs/superpowers/plans/2026-10-13-table-accessibility.md`
- `docs/superpowers/progress/2026-10-13-table-accessibility.md`

## Verification evidence

All heavy checks and background startup used `python3 /tmp/rosharan-orca-wave1/run-check.py --cwd <directory> -- <command>`.

| Exact command after the wrapper | Result |
| --- | --- |
| `npm ci --include=dev --no-fund --no-audit` from repository root | PASS, 458 packages; baseline deprecated esbuild-kit warnings |
| `node --import tsx --test tests/table-accessibility/*.test.ts` | PASS, 6/6; all six failed against baseline before product edits for the missing semantic/control contracts |
| `npx astro check` from repository root | PASS, final result 67 files, 0 errors, 0 warnings, 26 baseline hints |
| `npm run build` from repository root | PASS; baseline astro-icon warning that `src/icons` does not exist |
| `npx astro dev --background --port 4511` from `tests/table-accessibility/fixture` | PASS, dedicated fixture server, no API/database/auth imports |
| `node tests/table-accessibility/browser-smoke.mjs 85a396e0-76c1-414b-be32-aae205f0af39` | PASS at 1280/390/320px: real rendered sort order/state, native DOM disclosure/checkbox activation, select change events, mobile card order, live regions, associated input names, member preservation, computed focus outline, target dimensions, callback exports and empty states |
| `git diff --check` | PASS |
| `npx astro dev status`, `npx astro dev stop`, `npx astro dev status` from fixture directory | Running PID 15510 confirmed, stopped, then no server running |

The fixture screenshot was visually inspected with the real theme at narrow size; its 320px frame had a 320px document scroll width and retained readable KPI labels, visible disclosures, export button, select/direction controls and status. The standalone fixture explicitly scans the real component sources for Tailwind, leaving global styles unchanged.

Failed attempts, corrected or limited:

- Initial Astro check caught two overload errors in the heterogeneous test harness; render closures fixed them before the final successful check.
- Initial background startup with relative `--root tests/table-accessibility/fixture` timed out because Astro's daemon resolved it again under its new cwd. Starting from the fixture directory fixed startup; the failed process stopped and its nested generated fixture directories were removed.
- The browser harness initially used query parameters for static Astro viewport routes; static path parameters fixed the width selection.
- The browser target selector initially included the non-interactive Sort by text label; it now checks actual buttons/selects/disclosures and checkbox activation labels.
- **Keyboard probe remains unverified:** Orca embedded `keypress` returned success without reliably invoking native defaults on focused buttons, disclosures or checkboxes, advancing Tab, or reaching iframe controls. A transient top-level Enter sort result did not reproduce; the failed probe showed unchanged Report order. The optional `--keyboard` probe preserves strict Enter assertions for a capable runtime, and README has a manual Tab/Enter/Space plus screen-reader checklist. Rendered behavior smoke uses native DOM actions and select change events; it is not presented as a manual keyboard pass or an axe scan.

## Issue accounting and remaining criteria

Fully resolved issues: **none**, because the sole issue is broader than this ownership.

Partially addressed: **[#31](https://github.com/epeat96/rosharan-palanaeum/issues/31)**. Its owned sortable-table actions now have native keyboard-capable semantics, accessible names, scoped headers, sort state, live statuses, labelled mobile controls and visible focus treatments; report KPI definitions are understandable text.

Remaining #31 criteria: login modal focus containment/background inertness; labels/errors and keyboard behavior in other report/payout/auth forms/actions; semantic report view controls outside these tables; global skip navigation; chart text/table equivalents; integrated automated accessibility audit and real keyboard/screen-reader smoke for login and war flows. None of AuthGate, WarReport, PayoutPanel, BaseLayout, shared types, global styles, package files or API/metric code was modified.

## Risks and limits

Native controls rely on normal browser default keyboard behavior and existing React hydration. Actual Tab/Space and assistive-technology announcements require manual/integration validation due the observed automation limit. Definitions reflect today's warMetrics rules and will need updating if classification policy changes; weights read current WAR_CONFIG. Member identity is deliberately mandatory while all optional columns remain togglable. Tests use disposable fixture members only; no real database connection, real Torn key, .env edit or production mutation occurred. The baseline has no npm test script, so the explicit node:test stream suite, Astro check/build and fixture smoke are the available verification commands.

Official guides consulted before edits: [Astro framework components](https://docs.astro.build/en/guides/framework-components/), [styling](https://docs.astro.build/en/guides/styling/), [routing](https://docs.astro.build/en/guides/routing/), [Astro components](https://docs.astro.build/en/basics/astro-components/), and [WAI sortable-table example](https://www.w3.org/WAI/ARIA/apg/patterns/table/examples/sortable-table/).

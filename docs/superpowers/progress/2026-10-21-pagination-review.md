# Narrow pagination regression review — 2026-10-21

CLEAR at source20d1b154d7b7ba1449a7a8e647c78248c2dbf358 plus regressione83bd4975ca9731564f9456375a7ca678fe9d4d8, based on canonicalddaea53. Scope: RawEventsPanel and ReportHistory initial/equivalent normalized search debounce only.

Parent inspected both components, effect dependencies, abort/continuation handling and complete new real React/Chromium regression. Mount previously always scheduled a300ms callback which reset cursor/offset even if empty normalized query was already active. The minimal guard suppresses unchanged queries and query dependency preserves cleanup when applied query changes. Genuine changed queries still reset to first page in the same timer callback. No authority, CAS, lifecycle ownership, data fetching or rendering policy changes.

Owner reproduced original raw RED and all three selected-page RED cases before source change. Parent independently ran `RAW_PAGINATION_BROWSER=1 node --import tsx --test tests/integration-final/raw-pagination.test.ts` at immutable20d1b154:3passed,0failed,0skipped,3.03seconds. Assertions preserve selected page after mount/whitespace/equivalent applied search; genuine changed query waits for debounce and resets page; superseded query and unmount cancel callbacks. Owner additional focused existing races:88passed,0failed,1explicit optional PG skip.

No further source review requested. Integrator must adopt exact owned commits and run the final canonical acceptance/build/release gates. Synthetic transport only, no DB or real Torn call.

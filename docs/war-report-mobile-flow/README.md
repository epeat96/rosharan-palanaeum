# Mobile war report flow

War ID leads report creation. The selected UTC fallback range remains visible when the War ID is blank; manual date/time inputs and presets are behind Advanced source options. Importing and loading remain separate explicit actions so existing imported data and partial reports can still be reviewed.

Saved reports sit above creation in a native disclosure. It starts expanded for read-only members. A loaded report has a wrapping sticky navigation bar for Overview, Members, Payouts and Revives, plus a prominent trophy/Accolades action bound to its snapshot or saved revision.

Technical identity, raw inspection and version regeneration live behind Advanced report tools. Source-data deletion has a separate Advanced data tools disclosure. Saving and the ordinary payout form remain visible. Raw inspection and section navigation retain the mounted payout draft. All existing authorization, frozen snapshot and financial calculation rules are unchanged.

Successful explicit loads focus and scroll to the overview after React commits. Section links focus their target without changing the report or form state. Permission refresh, polling, failed loads, initial deep links and save reconciliation do not trigger automatic scrolling. Section clearance is measured from the rendered sticky bar, including enlarged text. Smooth scrolling requires Effects motion on and no reduced-motion preference; other cases jump immediately.

The war loading skeleton follows the collapsed controls and report layout, including the desktop two-column faction identity and current financial input shapes. The KPI explanation now correctly describes the existing mean across every reported faction member, including zero-point members.

## Verification

- `npm run verify`: 1062 passing tests, 107 opt-in skipped; Astro check 0 errors/0 warnings; production build successful.
- `node --import tsx tests/war-ui/mobile-flow.browser.mjs`: root/subpath at 320, 375 and 1440px; keyboard disclosures, target focus/clearance (including 320/640px at 200% text), motion preferences, draft retention, revision links, member restrictions and no page overflow.
- `node --import tsx tests/war-ranks/run-browser.mjs`: 36 actual route rank/viewport cases across root/subpath, including legacy accolades and denied live access.
- `node --import tsx tests/war-ui/focus-draft.browser.mjs`: root/subpath desktop/mobile revalidation, account/faction/demotion/error and trusted-conflict coverage.
- Existing `tests/war-ui/browser-check.mjs`: root/subpath import reconnect/retry/cancel, bounded raw pagination, archive/restore, save conflict/version and destructive scope-preview guards.
- `node --import tsx tests/page-readiness/run-geometry.mjs`: root/subpath, all routes at desktop/mobile, skeleton geometry, 200% text reflow and Effects/reduced-motion behavior.

Synthetic screenshots from the actual hydrated parent and payout components:

- [Mobile source controls](mobile-source.png)
- [Mobile loaded report](mobile-report.png)

No real Torn credentials or production database operations are used by the browser fixtures.

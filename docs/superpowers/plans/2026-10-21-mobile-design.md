# Mobile design implementation checklist

Approved scope: issues #31–#34; base `13519c71ee07f1a414746042faf461d87af26904`. Preserve authentication, payout state/history and chart text equivalents. No business-logic changes.

- [x] Add regression coverage first for shell skip/main semantics, dock clearance, narrow/landscape/reflow geometry, keyboard focus, native view/sort controls and composited contrast.
- [x] Make the shell wrap at 320px, use safe-area-aware dock/content/footer spacing, 44px important controls and scroll clearance; preserve reduced motion and visible overflow.
- [x] Replace navigation/action emoji in owned components with a shared decorative SVG treatment and labelled actions; provide the same primitive/adoption contract to other owners.
- [x] Adopt shared panel/action/status/data patterns in owned screens; retain Cinzel identity and system UI/tabular report data; theme chart surfaces and all status states.
- [x] Complete owned payout input/error/live/view semantics without changing dataflow; preserve accessible table/chart alternatives.
- [x] Request concrete adoption in AuthGate/UserProfile/WarReport/guides/dashboard/accolades from their owners and account for integration-only criteria.
- [x] Verify 320/390/430/768/desktop/landscape, 200% text, 400% reflow, reduced motion, actual keyboard operation and focus clearance using Playwright; run installed audit tooling if available. Report physical-device/screen-reader limits honestly to coordinator.
- [x] Run focused checks, commit owned code/tests and final evidence report; report exact acceptance mapping and remaining integration/device risks.

Design decisions: dock height is shared by the dock and content scroll clearance, with extra safe-area inset; use normal document flow for header/profile and narrow landscape. Shared CSS classes provide panels/actions/statuses, and a common path registry serves Astro and React SVG icons. Minimum metadata is 12px; normal content contrast is measured after browser compositing, including translucent statuses and disabled states.

Verification: completed owned changes and focused synthetic/browser checks; peer adoption confirmed via Orca. Whole-branch route integration and physical device/screen-reader acceptance are coordinator follow-ups documented in the final report.

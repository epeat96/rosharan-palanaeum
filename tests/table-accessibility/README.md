# Table accessibility checks

Run SSR regressions with `node --import tsx --test tests/table-accessibility/*.test.ts`.
They render real components and check accessible table names, scoped native sort buttons,
mobile names/state, protected identity and semantic metric labels/definitions.

Start the standalone disposable fixture from its own directory (relative `--root` is
resolved twice by Astro 7.1.4 background startup):

```sh
python3 /tmp/rosharan-orca-wave1/run-check.py --cwd "$PWD/tests/table-accessibility/fixture" -- npx astro dev --background --port 4511
orca tab create --url http://localhost:4511 --json
node tests/table-accessibility/browser-smoke.mjs <returned-browserPageId>
```

The browser smoke uses real React event handlers, native DOM control activation and
native select change events at fixed frame widths of 1280, 390 and 320px. It checks
rendered desktop/mobile order, sort announcements/pressed state, column visibility,
member identity after hiding all optional fields, focus outlines, 44px button/select/
checkbox-label targets, accessible form names, exports and empty results. It does not
provide an axe audit or emulate a screen reader.

The optional `--keyboard` probe checks top-level Enter activation. On this run Orca's
embedded `keypress` returned success without reliably activating focused native buttons,
disclosures or checkboxes, moving Tab focus, or reaching iframe controls. A transient
Enter success could not be reproduced; no manual keyboard pass is claimed.

Manual verification in a browser with real keyboard input remains required:

1. At desktop width, Tab to each table's headers; Enter and Space should sort and toggle
   ascending/descending without losing focus. One active header should announce aria-sort.
2. At mobile width, Tab to the named Sort by select, change with arrow keys, and activate
   ascending/descending buttons; their pressed state and the live status should agree.
3. Toggle the column disclosure using Enter/Space at both sizes; toggle checkboxes with
   Space. Member identity remains visible when every optional column is off.
4. Tab through CSV and metric disclosures; confirm visible focus and read the definitions.
   Resize from mobile to desktop with columns collapsed; the disclosure stays available.
5. With a screen reader, confirm table captions, scoped row/column headers, named controls,
   sort state and polite status updates. Login, forms and navigation require other streams.

Manage the fixture from `tests/table-accessibility/fixture` using `npx astro dev status`,
`npx astro dev logs`, and `npx astro dev stop`. No authentication, API or database is loaded.

# Mobile design regression fixture

Uses actual BaseLayout, navigation, report tables/charts/payout panel and roster/admin components. Only SSR authentication and browser API responses are synthetic; external requests are aborted. No database or real Torn credentials are required. The `synthetic-key` storage value supports the pre-integration roster adapter and is never a real credential.

From the workspace root, start with an **absolute** fixture root (Astro background mode changes working directory):

```sh
npx astro dev --root "$PWD/tests/mobile-design/fixture" --host 127.0.0.1 --port 4606 --background
MOBILE_BASE_URL=http://127.0.0.1:4606 node --test tests/mobile-design/browser.test.mjs
npx astro dev stop --root "$PWD/tests/mobile-design/fixture"
```

For the payout label-in-name regression and pending/correction/error keyboard recovery only, run `MOBILE_BASE_URL=http://127.0.0.1:4606 node --test --test-name-pattern='ready payout AX names|payout pending' tests/mobile-design/browser.test.mjs` against the same fixture. At 320px and 1440px the actual component's Chromium AX names must contain each complete normalized ready-action phrase and member; held synthetic mutations check polite saving, disabled actions, correction cancel/Tab/Enter, uncertain errors and keyboard reload recovery. Leave `MOBILE_EVIDENCE_DIR` unset to avoid generating images.

On the final integrated branch the default sources are sufficient. Before integration, optional `MOBILE_SESSION_SOURCE` (peer `src` directory), `MOBILE_ADMIN_SOURCE` (peer AdminPanel path) and comma-separated `MOBILE_PEER_ROOTS` compose published peer components and the cookie-only roster adapter without copying or changing them. The fixture aliases both server and browser island imports, deduplicates React, and uses the real client session helpers. `composition.json` records the source heads and SHA-256 values used in this worker's run. Login tests verify the actual AuthGate component with the fixture shell; the final production standalone login page/middleware still needs integrated verification.

`MOBILE_EVIDENCE_DIR` saves screenshots and metrics. `MOBILE_BASE_URL` explicitly opts into the running fixture; the unit job skips these seven browser checks. The serial browser CI launcher starts/stops the fixture and runs them explicitly. Browser keyboard events exercise skip, sorts, payout edits/corrections/uncertain failures and login visibility/error recovery. The Chromium accessibility tree checks every exposed interactive control has a name; this is a focused audit, not axe or a screen reader. No axe package is installed, and this task adds no package dependencies.

Composited contrast uses browser-resolved colors converted to sRGB with canvas, alpha layering over actual ancestor surfaces, visible text including tooltip/legend/SVG text, disabled controls and borders (including opacity). Token tests cover series/grid/focus palette; the gradient title uses opaque gold stops. It is not a pixel-perfect paint audit of arbitrary images, shadows, translucent ancestor groups or forced-color modes.

The matrix is 320×740, 390×844, 430×932, 768×1024, 1440×1000, 844×390 and 320×256 CSS pixels. Each size is also tested at 200% root text with a simulated 34px safe-area inset and actual keyboard focus clearance. The 320×256 case represents the effective CSS viewport of 1280×1024 at 400% reflow; this does not claim browser UI zoom, an actual mobile keyboard, a physical notch or a physical device test. Short mobile viewports use a document-flow dock so it cannot consume the editing viewport.

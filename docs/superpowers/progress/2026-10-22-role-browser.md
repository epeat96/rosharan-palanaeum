# Isolated local role browser verification

Implemented `tests/dev-role/browser.mjs`, `tests/dev-role/run-browser.mjs` and a dedicated `tests/dev-role/fixture/`. No product/auth/layout source, another worker's fixture, user environment file, Docker resource, port 4321 server, or user browser was changed. No subagents or new dependencies were used.

Tests and the initial report are committed in `1602e54` (the coordinator's shared-index commit also includes its README update). Verified that all ten worker-owned files were captured intact; no history was rewritten.

## Fixture boundary

Astro-injected routes load the actual `/dev/roles` page, `/api/dev/role`, `/api/users/me`, `/admin` page and `/api/guides` POST handler. The actual middleware, auth accessors, effective-role helper, permissions, BaseLayout, sidebar, mobile navigation, role notice and React islands execute. The shell follows the live integration source; it is not a copied mock.

Only JWT verification, session resolution and database access are module-aliased to synthetic boundaries. The account is ID 123, faction 55523, name Synthetic Commander, actual position Commander, with no delegated guide permission. The test token is deliberately not a JWT and the returned placeholder key is not a Torn credential. Database writes throw. Invalid `{}` guide mutations test real fresh-auth gates without writing: Leader reaches body validation (400), while Member/actual Commander are denied (403).

The runner passes only a small operating-system environment allowlist, never application credentials, to fixture processes. Browser contexts are disposable Chromium profiles; off-origin browser requests are aborted. Development servers bind ephemeral loopback ports using the existing isolated-dev-server helper and `astro dev --background`; production builds and their node_modules link live in a private temporary tree. Every owned server stops in `finally`; temporary builds are removed. The fixture adds a Tailwind source-scanner directive for the actual component tree because its Astro root is separate; application CSS and security configuration remain unchanged.

## Command and final results

```sh
mkdir -p /tmp/living-archive-role-browser-evidence
ROLE_BROWSER_EVIDENCE=/tmp/living-archive-role-browser-evidence node tests/dev-role/run-browser.mjs > /tmp/living-archive-role-browser-evidence/run.log 2>&1
```

Exit **0**. Final output:

```text
PASS role browser development root: 4 contexts
PASS role browser production root: 2 contexts
PASS role browser development subpath: 4 contexts
PASS role browser production subpath: 2 contexts
PASS all role browser fixtures; screenshots: /tmp/living-archive-role-browser-evidence
```

This covers 12 isolated contexts across `/` and `/palanaeum/`:

- Desktop 1440 and mobile 320: default effective Leader with actual Commander; actual Admin page 200 and fresh guide gate 400; sidebar or header entry opens real role tools.
- Native form Member selection receives 303 with the correct base-aware Location; actual/effective display, notice, client capability endpoint, and visible Admin navigation update consistently. Actual Admin page and fresh guide gate return 403. The dev screen remains reachable through the notice.
- Member cookie is HttpOnly, SameSite Strict, scoped to `/` or `/palanaeum/`, and expires more than 29 days ahead. Reload preserves Member; subsequent actual reset restores Commander (with protected routes denied), and Leader restore re-enables capabilities and gates. Leader persists on reload.
- No-JavaScript native forms support Member, actual Commander, and Leader restoration under both bases.
- Anonymous development requests retain screen redirect/API 401. HTTP requests with remote Host `192.0.2.1` reach the real middleware and receive dev screen/API 404; an authenticated remote capability request ignores a Leader override cookie and retains Commander without devRole metadata.
- Both built production fixtures return dev screen/API 404 before auth redirects for anonymous and synthetic authenticated requests, including trailing slashes and native POST. A Leader override cookie leaves real Commander capabilities denied, Admin/fresh guide gates return 403, and the normal shell exposes neither notice nor Dev tools link.
- No page errors; no horizontal overflow at either width; responsive sidebar/mobile-dock visibility and 44px apply-button target are asserted.

Additional commands passed:

```sh
git diff --check
node --check tests/dev-role/browser.mjs
node --check tests/dev-role/run-browser.mjs
node --check tests/dev-role/fixture/astro.config.mjs
node node_modules/astro/bin/astro.mjs dev status --root tests/dev-role/fixture
```

The status command reported `No dev server is running.` Production child processes were awaited after termination. Full Node suites, the application check, and application production build were deliberately not rerun; prior role-focused 17-pass and full-suite/check/build evidence remains in the original local-role report.

## Screenshots and log

Visually inspected final desktop and mobile captures. These are full-page captures; the fixed mobile dock appears at the original viewport position within the tall screenshot.

- `/tmp/living-archive-role-browser-evidence/root-1440-roles.png`
- `/tmp/living-archive-role-browser-evidence/root-320-roles.png`
- `/tmp/living-archive-role-browser-evidence/subpath-1440-roles.png`
- `/tmp/living-archive-role-browser-evidence/subpath-320-roles.png`
- `/tmp/living-archive-role-browser-evidence/run.log`
- `/tmp/living-archive-role-browser-evidence/result.txt`

## Harness corrections and limitations

The first root development browser pass succeeded, but its production launch failed because externalized packages could not resolve from the temporary build directory. The runner now links the existing node_modules directory into its own temporary parent. Visual inspection then caught missing utility CSS from the fixture's separate Tailwind scan root; the fixture now scans the actual application source and tests responsive shell visibility and touch-target height. Final results above include both corrections and the remote-host/capability and Admin-navigation assertions.

Both fixture production builds passed with existing Astro warnings about Shiki inline styles and script-src-attr precedence; no security setting was weakened. The fixture isolates cryptographic/session persistence and upstream credential validation rather than proving those external boundaries; their prior focused auth tests remain the relevant evidence. No product defect or remaining role-browser blocker was found.

The coordinator subsequently identified compatibility work for its pending PageLoading integration: the synthetic root omits GuideControls, so it must call `markPageReady('guide-controls')` from `src/lib/page-readiness.ts` once that module is merged. The coordinator explicitly retained that fixture adaptation and the browser-matrix rerun against the combined source; this worker's final matrix above covers the completed role and then-current shell integration. No missing-module import was added ahead of that merge.

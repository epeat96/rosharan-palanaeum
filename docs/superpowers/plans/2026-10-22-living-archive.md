# Living archive implementation plan

> **For agentic workers:** Use the assigned brief and implement only your workstream. The user selected supervised parallel worktrees; this instruction takes precedence over sequential execution defaults. Do not delegate further.

**Goal:** Add safe local role testing, background appreciation, reactive atmosphere, and coordinated responsive skeleton loading.

**Architecture:** Keep authentication and permission decisions server-owned. Add isolated presentation and loading controllers to the existing Astro shell and React islands. Merge three independent workstreams into one integration branch, then review and verify together.

**Tech Stack:** Astro 7, React 19, TypeScript, CSS, existing Playwright and Node tests.

**Spec:** `docs/superpowers/specs/2026-10-22-living-archive-design.md`

## Global constraints

- Production requests must ignore role overrides; require development mode plus loopback request host.
- Keep real user/faction/credential/session scope intact; overrides never authenticate anonymous users.
- All decorative motion follows saved Effects and reduced-motion preferences.
- Keep root/subpath navigation, CSP, mobile, keyboard navigation, and no-JavaScript rendering usable.
- No global fetch monkey-patch or unbounded network-idle gate. Initial failures reveal recoverable UI.
- Use `astro dev --background` for every dev-server start; stop owned fixture servers after use.
- Preserve `audit-completion`, `audit2-linux-scanner`, the user's environment files, and Docker data.

## Review focus

- Dev override cookie on a production or remote request cannot elevate permissions.
- Switching role changes protected APIs and server-rendered navigation consistently.
- Effects off/reduced motion or JS failure never leaves content invisible.
- Failed, aborted, and stale initial requests settle without revealing another user's data.
- Background viewing cannot trap focus or leave hidden actionable controls reachable.

### Task 1: Local role testing

**Owner:** `local-role-tools` worker.
**Files:** `src/lib/auth.ts`, new `src/lib/dev-role.ts`, `src/pages/api/users/me.ts`, new local dev routes/components, focused auth tests/docs.
**Boundary:** Do not edit `BaseLayout.astro`, shared effects/loading files, or existing session authority storage. Supply exact shell/navigation integration instructions.

- [ ] Read auth/session/fresh-auth paths and add behavioral tests for default Leader, explicit roles, actual-role reset, anonymous, non-loopback, and production rejection.
- [ ] Implement one server-owned effective-role helper, dev-only role API and dev screen. Use a validated same-origin cookie and same-origin mutation protection.
- [ ] Verify capability responses and protected endpoint checks use the effective auth; preserve real identity and credential boundaries.
- [ ] Run focused tests and type checks, commit, and report commit IDs, tests, constraints, and integration instructions.

### Task 2: Background view and reactive effects

**Owner:** `reactive-atmosphere` worker.
**Files:** Existing effects components/styles, new background-view component/controller/styles, focused browser tests.
**Boundary:** Do not edit `BaseLayout.astro`, auth, data components, or loading files. Root integrates exported components into both shell and login.

- [ ] Inspect existing head preference initialization and effects lifecycle; preserve flicker fix.
- [ ] Add eye/restore control with Escape, focus restoration, inert hidden chrome, and full-art viewing mode.
- [ ] Add scroll, hover, press, and pointer feedback under the existing effects attributes; clean up observers/listeners/frames and respect mobile/reduced motion/off.
- [ ] Browser-test focus/keyboard, Effects states, responsiveness, and navigation cleanup; commit and report integration instructions.

### Task 3: Page readiness, skeletons, screenshot references

**Owner:** `page-readiness` worker.
**Files:** New loading components/styles/helpers/hooks, page-specific React data components/clients and focused tests/screenshots.
**Boundary:** Do not edit `BaseLayout.astro`, auth/session authority, Effects components, or background-view files. Supply exact shell/login integration instructions; coordinate with role worker only via coordinator.

- [ ] Inventory every route/page type and finite initial requests. Capture fully loaded page views at desktop/mobile using isolated real-shell fixtures with safe request data.
- [ ] Create responsive route-specific skeleton structures and explicit initial-readiness registration with recovery/error settlement; integrate relevant React islands and initial requests.
- [ ] Parallelize independent initial loads without coupling later actions or streams; preserve cancellation and session fences.
- [ ] Browser-test delayed/failure states, reduced motion/off, root/subpath, loaded/skeleton screenshots; commit code and a screenshot manifest, report evidence.

### Task 4: Integration and final validation

**Owner:** Coordinator, then independent reviewer/fixer.

- [ ] Merge each committed workstream into `feat/living-archive-dev-tools`, resolve shell integration and review focused tests.
- [ ] Add shell imports/components, local dev navigation entry and notice, and route skeleton metadata as required by stable worker interfaces.
- [ ] Run type checks, full Node suite, production build, and integrated desktop/mobile browser checks covering all page types.
- [ ] Dispatch independent review of the complete diff, route real findings to fixes, and validate amended behavior.
- [ ] Settle/release all workers and report completed behavior, verification, screenshot evidence, and material limitations. Keep source changes on the feature branch for review.

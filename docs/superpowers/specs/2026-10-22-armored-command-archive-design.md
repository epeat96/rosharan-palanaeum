# Armored command archive: UI and atmospheric effects

Date: 2026-10-22

Status: approved and implemented on 2026-10-22 using supervised parallel Orca worktrees; merged into local main as `dbb404a`. See [implementation evidence](../progress/2026-10-22-armored-command-archive.md).

## Intent and approved direction

The Rosharan Palanaeum is a Torn faction command archive: a military library for intelligence, doctrine, war analysis, faction records, and payout planning. Torn is the primary identity. Roshar contributes heraldry and restrained traces of magic. The user's direction is “we still have magic but we use bullets first.”

The user approved the armored war-room proposal after supplying eight visual references. The references establish dark armor, worn metal, blue stone, brass lettering, cyan energy, and sparse embers. The existing brown-dominant theme shifts to carbon, gunmetal, steel, and tactical brass. The supplied images guide art direction; this scope does not add character profiles, faction benefits, or other content from the images.

The original request remains in scope: improve padding, usability, readability, contrast, responsive layout, and modern visual hierarchy, beginning with the war workflow and carrying the shared treatment through the app. The new shared subsystem adds opt-in atmospheric motion, particles, and a targeting cursor with a persistent global switch.

## Evidence from the current UI

Two read-only Orca worktree reviews examined the shared theme and war workflow. A rendered inspection of `/war` independently confirmed these findings:

- Selection has 24px padding, import and review have 0px, and saved history has 16px.
- `.theme-panel` defines border and background without a content inset. Some callers are intentional edge-to-edge wrappers, so padding cannot be added indiscriminately.
- Unlayered shared CSS overrides layered utility backgrounds and gaps. Intended raised panels currently resolve to the ordinary panel surface.
- Boundaries are visually faint. Palette-level contrast checks pass all 17 current tests, but do not establish the usability of surface separation or every composited state.
- The stages are numbered selection 1, unnumbered import, and review 2. An empty status region renders a bordered blank block.
- Existing mobile/theme fixtures cover tables, charts, and payouts but do not cover the entire top-level war workflow. The war fixture mounts the actual `WarReport` parent.
- `src/pages/login.astro` has its own document shell. Integration only in `BaseLayout.astro` would omit sign-in.

## Visual system

### Palette

| Semantic role | Starting value | Use |
| --- | --- | --- |
| Carbon | `#0C1015` | Document canvas |
| Gunmetal | `#171F28` | Primary panels and navigation |
| Armor plate | `#243240` | Raised surfaces, inputs, secondary controls |
| Steel | `#91A4B5` | Control outlines, structural detail |
| Field parchment | `#ECE8DE` | Body text and essential values |
| Tactical brass | `#D6B16B` | Primary actions and active navigation |
| Stormlight cyan | `#79D8ED` | Focus indicators and small magical details |

These are design tokens, not permission to use one color for unrelated semantic roles. Provide separate muted-text, decorative-separator, control-border, focus, and status tokens. Preserve distinct labelled success, warning, and error states. Filled controls use an explicitly tested foreground/background pairing. Chart series retain stable identities and legible tooltip/grid colors.

Normal text must achieve at least 4.5:1 against its actual surface; large text at least 3:1. Necessary control boundaries and focus indicators must achieve at least 3:1 against adjacent surfaces. Decorative seams may be subtler but must not be the sole indication of a control, selection, or error. Validate composited colors as well as tokens. Prefer opaque readable metadata and disabled values over opacity on entire groups.

### Materials, typography, and spacing

- Use crisp armor-like framing, fine seams, restrained bevels, and subtle wear around the shell and major page headers. Define these with local CSS and small vector details. Keep data/form surfaces solid and quiet.
- Use Cinzel for the wordmark and major page titles. Use clean system sans-serif for workflow headings, controls, navigation, tables, and operational status. Preserve readable guide prose and tabular numeric glyphs.
- Use a spacing scale of 4, 8, 12, 16, 24, and 32px. Standard content panels receive 16px padding on mobile and 24px at wider widths. Peer sections have 24px gaps; grouped content 16px; label/control gaps 8px; wrapping actions 12px.
- Separate panel chrome from a content-inset modifier/body primitive. Leave table scroll wrappers and cards with existing inner bodies edge-to-edge where appropriate. Avoid double padding.
- Put overridable primitives in an appropriate CSS layer or expose explicit semantic modifiers. Resolve current background/gap precedence deliberately and inspect affected callers.
- Use responsive page gutters with safe-area support: 16px mobile and up to 32px desktop. Preserve sidebar width, content max-width, dock clearance, landscape behavior, and minimum-width safeguards.
- Preserve 44px effective control targets, 16px editable-field text, visible keyboard focus, clear selected states, and readable wrapping labels. Decorative treatments must not reduce content area or touch targets.

## Page and workflow treatment

### War

Present three peer sections in the existing DOM order, each with a visible `h2`:

1. Select a war or UTC range.
2. Import data if needed.
3. Review the report.

Keep UTC inclusivity, the 31-day bound, War ID override, and incomplete-import guidance visible. Group start/end date-time fields clearly; retain a single-column arrangement when width requires it. Disabled fields keep useful values readable.

Use one primary action per stage, with reconnect/cancel/retry actions secondary. Show a clear connected/no-job idle explanation without claiming the cache is empty. Group attack/revive progress into labelled rows; retain textual state, persisted/duplicate/page counts, partial results, and failure/recovery information.

Keep the status live region mounted for announcements, but apply a bordered status treatment only when it contains a message. Saved reports form a separate clearly titled section. Emphasize the report name, then revision/outcome/archive state, then readable timestamps and the full ID. Keep confirmation within its report row and allow long names to wrap naturally.

Retain summary/KPI definitions, chart/table data, raw-cache versus saved-snapshot distinctions, focusable table scrolling, range/provenance handling, permissions, cancellation/retry state barriers, revision conflicts, delete previews, and payout acceptance/payment/correction semantics.

### Shared pages

Apply the shared palette and surface/type/spacing roles to the dashboard, roster, guides, administration, sign-in, and war subpages. Guides should feel like field manuals and the dashboard like a faction briefing while retaining their established names and behavior. Add persistent visible labels where controls currently rely on placeholders alone. Keep sortable tables semantic, labelled, keyboard operable, and usable through horizontal scrolling or their existing mobile cards.

## Global effects preference

### State and persistence contract

Use a small shared client-side preference controller, independent of authentication, with three states: `unknown`, `on`, and `off`. SSR and the initial document are always still with the native cursor. Read browser storage before starting decorative effects; there must be no flash of unapproved particles or cursor replacement.

Store only `on` or `off` at `rosharan-effects:v1:<normalized-base>`, where the root base is `/` and a subpath has one leading slash and no trailing slash. This scopes the preference per installation on the same origin. No identity, credential, or API request participates in this preference. Login, logout, and session replacement leave it intact.

| Condition/action | Required behavior |
| --- | --- |
| Saved `on` | Enable the eligible effects; do not show the first-visit modal |
| Saved `off` | Keep effects off; do not show the first-visit modal |
| Missing, empty, or unrecognized value | Stay still and show the first-visit modal |
| Enable in the modal | Update immediately and persist `on` |
| Keep off, close, or Escape in the modal | Update immediately and persist `off` |
| Global switch changed | Apply immediately, persist, and announce the new state concisely |
| Storage read/write throws | Keep the app usable; allow a choice for the current document without crashing or reopening the modal during that document lifetime |
| Valid cross-tab storage change | Apply that preference locally; dismiss an obsolete first-visit prompt |
| Storage key removed or becomes invalid in another tab | Return to still/unknown and request a choice |

When storage is blocked, persistence across full document navigations cannot be guaranteed; a subsequent document may ask again. Explain failed persistence in concise settings feedback when a write fails. Never loop prompts within the same mounted document.

### Entry points and modal

Expose a visibly labelled **Effects: On / Off** switch in the authenticated header and an equivalent reachable control on sign-in. Keep it accessible at mobile widths without adding a navigation destination or colliding with the profile controls.

With no recognized saved preference, present the modal after the shared controller initializes. Keep at most one active modal instance; an explicit cross-tab removal or invalidation of the preference may request a new choice. A storage exception alone must never repeat a dismissed prompt in the current document. Both the actual sign-in document and `BaseLayout` must mount the same shared integration exactly once. Use a native modal dialog with labelled title/description, inert background, keyboard containment, Escape support, and predictable focus restoration. Initial focus goes to **Keep effects off**. The modal uses the native cursor and remains still. Dismissal counts as choosing off.

Approved copy:

> **Enable atmospheric effects?**
>
> Add subtle dust, embers, interface motion, and a custom targeting cursor. Change this anytime.
>
> **Enable effects** · **Keep effects off**

If reduced motion is requested, add a brief note that movement is suppressed by the device preference. Display the saved switch state accurately; do not silently rewrite an `on` preference to `off` when an environment setting suppresses motion.

## Atmospheric rendering and cursor

Use one lightweight, local renderer shared by both shells, with bounded Canvas 2D particles and CSS for short interface transitions. Add no animation framework or remote effect assets.

- Atmosphere consists of sparse dust and occasional warm ember flecks at the page margins, plus a faint cyan seam pulse on selected decorative shell details. Any war-header embellishment remains sparse and uses the same global preference.
- Keep the decorative layer beneath content, without pointer events or accessibility-tree content. Contain clipping to the effect layer; never change document overflow to hide layout defects. Avoid fixed attachments that break viewport/dock behavior.
- Start with caps of 32 ambient particles on desktop and 12 on mobile, at most 24 frames per second and a canvas pixel ratio capped at 1.5. Caps include ambient particles; the renderer separately bounds transient cursor marks to 12 and replaces oldest marks. Expired marks are removed promptly. Reduce density rather than compromise interaction responsiveness.
- Stop rendering when effects are off, reduced motion is requested, or the document is hidden. Restart without catch-up bursts. Resize safely and release listeners, animation frames, and drawing resources on teardown.
- All newly introduced decorative transitions require both `on` preference and an eligible motion environment. Normal hover/focus/pressed feedback remains immediate when effects are off. Loading/status information stays available as text.

The desktop cursor is a compact weapon sight with four steel brackets, a brass center point, and a small cyan detail. Use a local vector cursor asset with an accurate center hotspot and native fallback. The browser positions the cursor directly; a trailing DOM pointer must not introduce input lag.

Only replace the ordinary pointer on devices matching fine-pointer and hover capabilities. Preserve native text, resize, drag, and disabled cursors and the native cursor within dialogs. Restore the native cursor immediately when effects are off; use it for touch/coarse-pointer and forced-color environments. Reduced motion suppresses trails, click sparks, pulses, and transitions while permitting the static sight on eligible devices.

With eligible motion enabled, a short dust trace and brief click spark/pulse may decorate pointer movement. Draw these behind content, keep them small and bounded, and never add recoil, screen shake, flashing, sound, or effects over the point of interaction that hide labels/values. Pointer leave clears transient marks.

## Integration boundaries

- Shared theme work owns `src/styles/global.css`, shared style primitives, and corresponding palette/contrast verification. It publishes the agreed token/modifier interface.
- War workflow work owns `WarReport` and the relevant `src/components/war` presentation, using those primitives. It does not edit shared CSS or change request/state contracts.
- Effects work owns the new preference controller, effects renderer, cursor asset, effect-specific styles, and focused preference/dialog tests. It does not change auth/session behavior.
- One shell/integration owner adds the effects mount and global controls to `BaseLayout` and the standalone login document, coordinates navigation/dashboard/roster/guide presentation adjustments, and performs cross-page review. Only that owner edits the shell files.
- Sequence dependent integration after the shared contracts are published. Use Orca-managed child worktrees as requested, with clear file ownership and an independent final browser/accessibility review. These are work boundaries, not the implementation task plan.
- Preserve root and configured subpath deployment behavior, existing CSP restrictions, same-origin asset loading, and the established Astro background-server lifecycle. Reuse the compiled-script path; no inline handler strings or policy relaxation.
- No database migration, secret regeneration, container reset, API change, dependency upgrade, or backend feature change is required by this design.

## Verification and acceptance

### Preference and effects behavior

Verify fresh, saved-on, saved-off, invalid, and throwing storage; both modal decisions and Escape/close; switch persistence after navigation/reload; cross-tab changes; reduced-motion changes while running; fine/coarse pointer and forced-color fallback; hidden-tab pause/resume; immediate cleanup after switching off; and safe behavior when rendering resources are unavailable. A rendering failure retains a usable native cursor and still page.

Use unit tests for preference parsing/state and bounded lifecycle behavior, plus rendered browser tests for the real modal, keyboard focus/restoration, storage, cursor styles, and effects gating. Existing mobile fixtures must be taught an explicit effects choice except in first-visit scenarios so their interaction tests remain deterministic. Test the actual login document as well as the authenticated shell.

### UI and regression checks

- Verify palette and composited text/control/focus contrast, including muted text, disabled groups, status fills, charts, hover, and active states.
- Verify equal peer-panel insets, no blank status chrome, three-stage heading hierarchy, labelled controls, readable history, and no clipped actions.
- Inspect 320, 390, 430, 768, and 1440px widths, landscape, 200% text, and the existing 320x256 reflow case. Preserve safe-area/dock clearance, document scrolling, touch targets, keyboard order, and focus visibility.
- Exercise idle/loading/partial/error/saved/archive war states and the existing import/payout uncertainty and confirmation regressions. Contrast/spacing checks must cover the actual top-level war workflow, not only isolated tiles/tables.
- Review representative dashboard, roster, guide library/detail, admin, accolades, and login screens with effects on and off. Use synthetic fixtures for automated mutation scenarios; preserve the user's running database and session.
- Run the repository type check, relevant theme/war/table/session/payout/CSP tests, the supported browser fixtures, and a production build. Test root and a configured subpath for the new preference and asset integration. Record executed commands and results in the implementation report.
- Confirm each owned background fixture stops cleanly. Follow `astro dev --background`, `astro dev status`, `astro dev logs`, and `astro dev stop`; do not take over the user's server.

The implementation is accepted when the approved armored identity and original spacing cleanup are visible across the shared UI, first-visit consent and persistent controls behave as specified, all effects can be disabled immediately, readability and interaction remain intact, and the relevant automated and rendered checks pass.

## Review checkpoint

The user approved this written specification on 2026-10-22 and requested implementation using supervised parallel worktrees with coordinated merging. The implementation plan preserves that execution method and defines the shared interfaces and merge gates.

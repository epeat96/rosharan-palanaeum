# Living archive and local development tools

The user requested implementation with supervised parallel worktrees. This extends the approved armored war-room identity: Torn and military utility remain primary, with atmospheric magic in the details.

## Local role testing

Only authenticated development requests on loopback may override the effective faction position. Default to Leader. A local-only development screen offers Leader, Co-leader, Member, and the actual session role, persists the selection in a same-origin cookie, and shows actual versus effective authority. Production requests must ignore override cookies and expose neither the screen nor its API. Preserve identity, faction, credential checks, database records, audit ownership, and session validation. Role testing must affect server authorization and client capability responses consistently, including fresh-auth paths. Overrides must never create an anonymous authenticated user.

## Background viewing

An eye icon in the global header opens a background-only view: hide the sidebar, header, content, footer, navigation, and decorative interface layers. Keep the scene image visible with less dimming. Provide a small accessible restore button and Escape to return, restoring focus and scroll position. Make hidden controls inert and unavailable to keyboard and assistive technology. Treat this as transient per-document viewing state, not a stored preference.

## Responsive atmosphere

Enrich the existing Effects experience with restrained scroll entrances, brass/cyan hover feedback, click feedback, and pointer-reactive light/parallax. Every new decorative animation follows the saved Effects preference, reduced-motion setting, hidden-tab state, and pointer capability. Do not move text while it is being read or compromise tables, forms, or dialogs. No new animation dependency; use CSS, browser observers, and bounded animation frames. Effects off is immediate and leaves content fully visible. Prevent accumulated listeners on navigation or rerender.

## Coordinated page loading

Capture fully loaded desktop and mobile views of every page type to guide responsive skeleton layouts. Skeletons represent actual structure, not screenshot bitmaps: translucent panels, text lines, fields, cards, charts, and table rows on the page background. Breathing opacity follows Effects and reduced-motion; disabled motion produces static skeletons.

Coordinate each page's finite initial readiness (React hydration, session verification, and initial data requests). Reveal completed content together when required work settles, with usable error/empty states when requests fail. Parallelize independent requests with Promise.all/allSettled where appropriate. Exclude imports, event streams, polling, user-triggered requests, lazy offscreen images, and timers from initial readiness. Use abort/stale-request protections and a recovery path for stalled loading. Never monkey-patch global fetch or wait for indefinite network idle. Keep navigation, Effects, and background viewing accessible during loading. Already server-rendered content and no-JavaScript users must remain usable.

## Validation

Test production and non-loopback rejection of dev overrides, default Leader and role reset, real capability changes, backdrop-mode keyboard/focus behavior, Effects on/off and reduced motion, delayed/failed loading, and responsive loaded/skeleton states. Verify root and subpath URLs and CSP compatibility. Run type checks, applicable tests, and production build after integration. Preserve the two paused smoke-test worktrees and existing Docker data.

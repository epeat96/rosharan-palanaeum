# Local role tools — Task 1

Implemented Task 1 only from the living archive plan and design, including the Global constraints. The coordinator granted narrow middleware ownership to hide the two development routes before generic authentication. No other worktree, existing navigation/layout, effects/loading/data component, user environment, Docker resource, or running server was changed.

## Commits and integration

- Shared plan/spec prerequisite: `2efb046` (cherry-picked coordinator commit `502c6d4`; coordinator already has this content).
- Implementation and behavioral tests: `30efbcbc7a4fb9403b3c3bee99e92ac07347f07d`.
- Cherry-pick the implementation commit and the subsequent report commit on this branch; do not cherry-pick the duplicate plan/spec prerequisite.

## Result

Authenticated development requests on `localhost`, `127.0.0.1`, and `[::1]` default to effective Leader. `/dev/roles` offers Leader, Co-leader, Member, and actual-session-role reset, displaying actual and effective positions. The actual option supports any real position, including Commander. The native POST form works without JavaScript and returns a 303 to the base-aware screen, which remains accessible after selecting Member.

The one server-owned role helper runs after JWT, session identity/faction, and live credential validation; ordinary and fresh auth share it. Only a request-scoped copy of `auth.position` changes. Session storage, user ID/name, faction, key, session handle, upstream authority, worker credential access, and audit ownership stay unchanged. Member/actual guide-edit delegation remains database-owned.

The host-only `rosharan_dev_role` cookie has HttpOnly, SameSite=Strict, a base-scoped Path, 30-day persistence, and Secure on HTTPS. Exact supported choices are validated; malformed/duplicate cookies fall back to the local Leader default. Cookie presence, forwarded host headers, and anonymous requests cannot enable the tool. Production build/runtime guards and non-loopback requests ignore the cookie; middleware and handlers return 404 for the dev screen/API before auth resolution outside local development.

`POST /api/dev/role` requires exact same Origin (scheme, host, and port), rejects cross-site/same-site Fetch Metadata, requires fresh authenticated authority, and accepts only one supported role. JSON and native form bodies are limited to 1024 bytes and two seconds; malformed/oversized/stalled input never sets a cookie. JSON returns `{ role }`; a native form redirects. `GET /api/dev/role` returns the role state. Both are private/no-store.

## Exact shell and navigation instructions

No shell/navigation edits were made here. In `src/layouts/BaseLayout.astro` frontmatter, add:

```astro
import DevRoleNotice from '../components/DevRoleNotice.astro';
import { isLocalDevelopment } from '../lib/dev-role';
// After isAuthenticated is initialized:
const showDevTools = isAuthenticated && isLocalDevelopment(Astro.request);
```

In the authenticated header, render the following (no client directive) next to the existing header controls; it supplies both the badge and an accessible mobile/desktop link:

```astro
<DevRoleNotice request={Astro.request} />
```

Pass the local-development boolean to the desktop sidebar:

```astro
<Sidebar activeNav={activeNav} isAdmin={isAdmin} showDevTools={showDevTools} />
```

In `src/components/Sidebar.astro`, extend `Props` with `showDevTools?: boolean`, destructure it with default `false`, and add this array spread to `navLinks`:

```ts
...(showDevTools ? [
  { href: `${base}/dev/roles`, label: 'Dev tools', icon: 'settings' as const },
] : []),
```

Do not mark this link `adminOnly`: Member must retain access to reset. The existing sidebar active-path logic accepts `/dev/roles`. The header badge supplies mobile access without changing the bottom navigation. The screen already uses the unchanged `BaseLayout` with `activeNav="/dev/roles"`.

Stable helper/data contracts:

```ts
isLocalDevelopment(request: Request): boolean
getRequestSession(request, fresh?): Promise<{
  id: string; key: string; auth: UserAuth; actualAuth: UserAuth;
} | null>
getDevRoleState(request: Request, actualAuth: UserAuth): {
  selection: 'Leader' | 'Co-leader' | 'Member' | 'actual';
  actualPosition: string;
  effectivePosition: string;
} | null
```

`/api/users/me` retains existing capability fields and adds `devRole` with this state only for authenticated loopback development. Do not expose the session object, key, or handle to a client. `DevRoleNotice` accepts `request: Request` and optional `basePath: string`; it emits no link outside authenticated loopback development.

## Verification

- Tests preceded implementation. Initial auth tests failed because actual Recruit remained effective; local Leader, explicit/actual roles, and capability tests turned green after the helper. The middleware regression reproduced 302 instead of required 404 before the narrow guard. A malformed-form regression reproduced 500 before safe 400 handling.
- `npm test -- tests/dev-role tests/authorization tests/sessions tests/reports/middleware.test.ts tests/csp/middleware.test.ts`: 130 total, 128 passed, 2 environment-gated skips, 0 failures.
- Final `npm test`: 1055 total, 961 passed, 94 environment-gated skips, 0 failures, approximately 15 seconds. This includes 17 new behavioral tests covering local defaults, explicit/actual persistence, identity/key/session preservation, ordinary/fresh auth, production/remote rejection, proxy headers, invalid/revoked/anonymous auth, real guide mutation permission gates, capability payloads, delegated guides, origin protection, body bounds, native forms, and root/subpath middleware behavior.
- An earlier concurrent full run hit the existing `stalled stderr bounds bytes, drops overload and resumes after drain (default sink)` subprocess's 8-second SIGKILL deadline. `npm test -- tests/security-events/adversarial.test.ts` then passed 4/4, and the final full rerun passed. No security-event code was modified.
- Final `npm run check`: 0 errors, 0 warnings, 24 existing hints across 434 files.
- `npm run build`: passed. Existing astro-icon warning reports missing optional `src/icons` directory.
- `git diff --check`: clean. Reviewed the full task diff without subagents, per dispatch instructions.

## Risks and remaining integration work

The coordinator still needs to apply the header/sidebar integration above and run integrated browser checks of default Leader, Member, actual Commander, persisted reload, mobile, root/subpath, and production 404. This worker did not launch a fixture server or take a separate screenshot; the coordinator explicitly retained the integrated screen/browser check. DB/browser environment-gated suites were skipped as reported, and no Docker or existing server was used.

The override intentionally changes real protected-route permissions against the development installation's configured data. It is a browser-installation preference, not an account setting; selecting actual restores the current account's actual position. Cookies are scoped by path, not port, as browser cookies normally are. Unsupported loopback aliases/custom local domains are treated as remote; use one of the three documented hosts. Production background-worker authority and stored session roles are unaffected.

# Sessions fix round 1 — S1/S2

Starting source: `4dec048dd84682104cbe84c22ad5d3b3278b6e01`. Review: immutable `6ceeb2bf63015e2a3780df93f532555b8d2883b0`, supplied as `/tmp/rosharan-audit-completion/reviews/sessions-review.md`. Task `task_5d789f1c2cb3`, dispatch `ctx_af40e425b409`. The fix commit is the commit containing this report (`git log -1 --format=%H -- docs/superpowers/progress/2026-10-21-sessions-fix1.md`), also supplied in worker_done.

## Changes and protocol

Logout reserves its operation generation before publishing, clears local legacy credentials/drafts immediately as before, and checks ownership when the HTTP operation settles. Current settlement advances generation and discards pending loads before publication, fencing `/me` requests started during revocation. Older success, HTTP failure and network failure cannot overwrite a newer login, same-account reauthentication, or a separately verified different account. Older refresh `finally` remains generation guarded. Notification ownership is checked after synchronous subscribers run.

`logoutSession()` now returns `LogoutResult { success, isCurrent() }`. `success` describes only the captured server operation, including a superseded successful revocation; `isCurrent()` dynamically checks ownership immediately before a consumer acts. Both UserProfile navigation and ApiKeyManager success/failure messages use that check. A newer login between settlement and consumer continuation also suppresses these effects. Ordinary failure retains the original truthful retry message and ordinary success retains navigation/status behavior.

`apiFetch` captures a credential-free context before dispatch: operation generation plus the verified user object reference. Denial invalidation requires both to match. The reference changes on each verified response, covering focus-only account switches; the generation also changes for login as the same user, logout and permission events. Current-context 401/403 still invalidate immediately. Cookie-only credentials and stripping injected key/faction headers are unchanged.

The coordinator granted the narrow logout-route/component scope in `msg_e410b7baa739` and accepted the following protocol in `msg_e930812a20e8`: **logout revokes the captured DB session and deletes its stored credential, but emits no Set-Cookie mutation**. Deleting the fixed cookie from a delayed response would otherwise erase a newer login cookie before JavaScript can fence anything. The residual HttpOnly bearer is inert because every authenticated use requires its live DB session; it is overwritten by the next login or removed by its existing expiry. Failed revocation still returns 503 without changing the cookie. No additional cookie-clear endpoint is introduced, because its response would have the same ordering problem.

This protocol supersedes the older delivery report's description of cookie deletion after logout. No auth helper, server session service/repository, schema, middleware, encryption or authorization policy changed. Earlier F1/R1 clearance at `81d317c` is carried forward. Audit cross-layer callsites and composed application gates G1–G5 remain coordinator/candidate-integrator responsibilities.

## Exact final source

Git blob IDs from `git hash-object` identify the tested files independently of the report's containing commit:

| File | Blob |
|---|---|
| `src/lib/client-session-store.ts` | `acd4358fa9fdba0f61406d2f9fafd294c797af6d` |
| `src/lib/client-session.ts` | `4c1ad488637c2ba5b00c7a87041384535726cca3` |
| `src/lib/api-client.ts` | `f125864e11b84b5e66cb4885a7226447aa635d95` |
| `src/pages/api/auth/logout.ts` | `5ea033f366cd714de05fbc5e7cbeda2badf5efc4` |
| `src/components/UserProfile.tsx` | `30f274039e0ba32b2de0d8e0bc9a20fc5ceff139` |
| `src/components/ApiKeyManager.tsx` | `ef319716e9db7f114a2df5cc091e1a23cd1541ef` |
| `tests/sessions/client-state.test.ts` | `43a8de3306f39ebc6203c23454c14f4f663eb3ff` |
| `tests/sessions/api-client.test.ts` | `357d2eeabb5ab91f8076fb3d56ce3aa2135fdd07` |
| `tests/sessions/logout-ui.test.ts` | `75f29ec7bc75d4f8c5a18621624f0025a78c1aef` |
| `tests/sessions/logout-cookie.test.ts` | `c7d6a9072f7df39f329382967c11de68bca985e9` |
| `tests/sessions/routes.test.ts` | `75503462c668011f81395dc52b3346bb049ea003` |

## RED evidence

Node version: `v24.15.0`. Before production edits, ran:

```sh
npm test -- tests/sessions/client-state.test.ts tests/sessions/api-client.test.ts
```

Captured output `/tmp/sessions-fix1-red.log`:

```text
ℹ tests 21
ℹ pass 10
ℹ fail 11
ℹ cancelled 0
ℹ skipped 0
```

The failures were logout-pending `/me` resurrection; old logout success/HTTP failure/network failure against each of another-account login and same-account reauthentication; and delayed 401/403 against each identity. Observed incorrect states were `authenticated` after successful logout, `anonymous` after newer verification, and `unavailable` after newer verification when old logout failed.

Expanded reverse-order/focus/notification tests were also run against the original three client files. The exact source-restoration command used Python `try/finally` to restore the candidate even when the baseline command failed:

```python
from pathlib import Path
import subprocess
paths = [Path('src/lib/client-session-store.ts'), Path('src/lib/client-session.ts'), Path('src/lib/api-client.ts')]
saved = {p: p.read_bytes() for p in paths}
try:
    for p in paths:
        p.write_bytes(subprocess.check_output(['git', 'show', '4dec048dd84682104cbe84c22ad5d3b3278b6e01:' + str(p)]))
    result = subprocess.run(['npm', 'test', '--', 'tests/sessions/client-state.test.ts', 'tests/sessions/api-client.test.ts'], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    Path('/tmp/sessions-fix1-final-red.log').write_text(result.stdout)
    print(result.stdout)
    print('Baseline regression exit code:', result.returncode)
finally:
    for p, data in saved.items():
        p.write_bytes(data)
```

At that stage the tests still consumed the original boolean logout interface. Output: `tests 27`, `pass 12`, `fail 15`, `skipped 0`, `Baseline regression exit code: 1`. The additional failures were old logout over focus-verified B, stale notification after synchronous login, and delayed 401/403 after focus verification.

Two intermediate candidate failures were also corrected: reverse settlement with no initially verified identity incorrectly treated the first `/me` result as an account switch (`26 pass, 1 fail`); and a subscriber starting same-account login during initial logout publication exposed reservation after publication (`19 pass, 1 fail`). The final code requires a known prior identity for inferred switching and reserves the operation generation before publication.

After the review expanded ownership to consumers, ran:

```sh
npm test -- tests/sessions/logout-ui.test.ts tests/sessions/client-state.test.ts
```

Output `/tmp/sessions-fix1-ownership-red.log`: `29 tests`, `15 pass`, `14 fail`. Ten failures represented the intentional new result-interface assertions against the old boolean return; four were behavioral failures in the existing handlers: UserProfile navigated on superseded success and displayed a stale failure message, while ApiKeyManager displayed stale success/failure messages. Those four tests exercise actual component handlers with the real store, replacing only hook scheduling/transport.

Before removing server cookie mutation, ran:

```sh
npm test -- tests/sessions/logout-cookie.test.ts
```

Output `/tmp/sessions-fix1-cookie-red.log`: `1 test`, `0 pass`, `1 fail`, exit 1. Real Chromium lost B's cookie (`actual: undefined`) after applying the delayed A logout response. This is separate evidence from JavaScript store fencing.

## GREEN verification

Final command:

```sh
SESSION_COOKIE_BROWSER=1 npm test -- tests/sessions tests/war-controls/api-client.test.ts
```

Output `/tmp/sessions-fix1-final-green.log`, exit 0:

```text
ℹ tests 71
ℹ suites 0
ℹ pass 70
ℹ fail 0
ℹ cancelled 0
ℹ skipped 1
ℹ todo 0
ℹ duration_ms 3771.516291
```

The one skip is `disposable PostgreSQL enforces hash lookup, revocation race, expiry purge and encrypted key rotation`; no disposable database URL was supplied. No new actual PostgreSQL claim is made.

The new Chromium test uses the actual login/logout/me routes, JWT verification and Astro cookie serialization, with synthetic session persistence/upstream transport. Every browser URL is intercepted and fulfilled in-process: no HTTP server, network request, Torn service or DB. It applies actual response cookies in adversarial order, verifies B remains authenticated after A's delayed logout, rejects copied revoked A, verifies failed B logout retains B for retry, then rejects B after successful logout. No full browser/base/device matrix was repeated. The final test opts in with `SESSION_COOKIE_BROWSER=1`, matching the repository's browser-test convention because the default Node CI job does not install Chromium; the earlier RED command predated that opt-in guard.

The other focused cases cover current and stale 401/403 across account switches, same-account reauthentication, permission changes and logout; logout HTTP/network failures; pending-refresh cleanup; synchronous notification ownership; reverse settlement; and actual profile/key-manager effects for current/superseded success/failure. Existing session lifecycle and injected-header tests remain green.

```sh
npm run check
```

Output `/tmp/sessions-fix1-final-check.log`, exit 0:

```text
Result (230 files):
- 0 errors
- 0 warnings
- 14 hints
```

The hints are existing deprecation/unused-import hints in content configuration, GuideEditor, war tables/charts and schema. `git diff --check` also exited 0 with no output.

No nested worker, real key, user DB, dependency install, full suite, external network, dev server, push, issue change, or deployment was used. Remaining work is independent S1/S2 re-review and candidate integration; this patch does not claim G1–G5 or final issue closure.

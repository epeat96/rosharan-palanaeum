# Synthetic local review preview — 2026-10-21

Ready for local review: [http://palanaeum-preview.localhost:4630](http://palanaeum-preview.localhost:4630). This is disposable synthetic data running the actual application and auth boundaries; no real credentials, Torn data or transfers are involved. Native screenreader issue31 and physical-phone issue34 evidence remain **PENDING**; this report does not close either acceptance item.

## Coordinator handoff update

Use the distinct hostname in the links above/below. It avoids sharing the application's cookie with another local app on a different port: cookie scope does not include ports. A fresh coordinator-owned Chromium context independently resolved the alias, signed in with the dummy Leader key, reached `/war` without page errors, and verified the HttpOnly cookie belongs only to `palanaeum-preview.localhost` (not localhost or127.0.0.1). No system hosts/DNS setting or user browser context was changed. Evidence: [alias check](local-preview-evidence/alias-check.json). The server still binds only127.0.0.1; original worker probes/health commands using that address below are historical/administrative evidence.

Cleanup correction: use normal worktree removal without force, and preserve any notes or manual evidence added during review. If removal refuses, inspect the local state rather than discarding it. The underlying worker report is `b5626da`; this handoff addition does not modify the served application.

## Open and sign in

Open [synthetic sign-in](http://palanaeum-preview.localhost:4630/login?reauth=1). These are deliberately public dummy keys, accepted only by the private synthetic preload:

| Account | Dummy key | Verified identity / faction |
| --- | --- | --- |
| Leader | `aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa` | FAKE Preview Leader,710001,Leader,55523 |
| Member | `bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb` | FAKE Preview Member,710002,Member,53765 |
| Optional second-faction seed leader | `cccccccccccccccccccccccccccccccc` | FAKE Preview Other Leader,710007,Leader,53765 |

Use Verify & Enter. Switch accounts with the reauth link above or sign out first; the Member has no delegated guide-edit permission. Never enter a real key. Every identity and activity name starts FAKE; guides/reports start SYNTHETIC.

Useful routes after signing in:

- [Guides library](http://palanaeum-preview.localhost:4630/) and [review guide](http://palanaeum-preview.localhost:4630/guides/synthetic-review-start): two real persisted guide examples, rendered through the genuine sanitizer, revision/CAS updates exercised. Leader sees Add New Guide and named Edit links.
- [Roster](http://palanaeum-preview.localhost:4630/roster): seven synthetic people across all three allowed family factions, with online/offline/hospital examples.
- [Dashboard](http://palanaeum-preview.localhost:4630/tools/dashboard): real roster summary plus saved-report and guide links.
- [Leader frozen payout](http://palanaeum-preview.localhost:4630/war?reportId=787fb5ce-216d-4860-a331-aaa25de41f23): three eligible recipients, FAKE Synthetic Healer paid, FAKE Preview Leader and FAKE Synthetic Vanguard unpaid. Named Correct status / Confirm paid controls and persisted payment history.
- [Leader current forms](http://palanaeum-preview.localhost:4630/war?reportId=49db78f5-1fc7-47d4-a5ce-cfe07e41c9fb): unaccepted current revision2 with historical revision1. Payout fields and Accept Payout remain available; confirmation is disabled until acceptance.
- [Member-faction frozen report](http://palanaeum-preview.localhost:4630/war?reportId=2240ec31-511a-4154-967b-ae1177ab4880) and [current report](http://palanaeum-preview.localhost:4630/war?reportId=cf212d5a-d3ef-4598-a599-1198f698cb86): visible in that faction after Member sign-in; payout mutation controls restricted. Cross-faction Leader reports return404.

Synthetic war987654 covers **2026-10-20 00:00:00–23:59:59 UTC**, epoch `1792454400`–`1792540799`. Each faction has24 attacks and6 revives, imported by the actual durable processor; the Raw Data view reads real DB rows with bounded pagination. The committed ReportStore and payout APIs generated/froze all snapshots, verified roster/outcome provenance, eligibility, revisions and payment history. Two completed import jobs,48 attacks,12 revives,2 guides and4 reports exist. Importing another interval truthfully returns no synthetic rows when it falls outside this fixture interval.

**Do not activate Open payment / external Torn links.** No transfer is required for QA. Confirm paid and Correct status only record synthetic local state in this disposable DB; manual users can inspect names, focus and dialogs without following any payment link.

## Five-minute manual31 / manual34 checklist

1. **0:00–1:00, keyboard + native screen reader:** user starts their chosen screen reader, signs in as Leader, follows skip/navigation links, checks one main and page heading, then opens Add New Guide and an existing Edit link. Check focus visibility, field labels, Preview announcement and return focus; avoid publishing incidental drafts.
2. **1:00–2:00, populated table:** open the Leader frozen report, Tab to Member sort and toggle ascending/descending. Check accessible sort state, row/column associations, mobile sort controls, horizontal table region and keyboard reachability.
3. **2:00–3:00, raw/payout:** select Raw Data, inspect attacks/revives and search; return Summary. Hear recipient-specific Confirm paid / Correct status names and paid history. Optionally open a correction dialog and cancel; do not open external payment links. Open current forms and verify budget/include/shares labels and disabled draft confirmation.
4. **3:00–4:00, Member:** sign in with the dummy Member key; verify guide Add/Edit are absent, own-faction reports are readable, leadership payout actions are unavailable, and Dashboard/Roster remain useful.
5. **4:00–5:00, physical phone after transport is agreed:** repeat key routes at portrait/landscape, increase text size/zoom, check no page-wide horizontal overflow, touch targets, table scroll, keyboard focus and local session recovery. Record device, OS/browser, screen-reader/version, route, action, expected/actual, pass/fail and blocker. Headless emulation does not replace this evidence.

No VoiceOver activation, user-app operation, physical phone access or LAN exposure was performed. The available provider cannot expose this worker's own browser window. Manual31 and34 remain explicitly unverified until the human records those observations.

## Exact immutable source and local isolation

- Served source HEAD: `6f12a095b0e610ddc251b7e0927b3060024e675c`. No production modules were changed.
- Dedicated Orca child: `24edd6da-095b-4999-b7e9-3373288f3bac::/Users/epeat/orca/workspaces/rosharan-palanaeum/audit2-preview-snapshot`; instance `69bfcdd8-f607-434d-92f7-e167107db4d9`; branch `epeat96/audit2-preview-snapshot`.
- Parent/report workspace: `/Users/epeat/orca/workspaces/rosharan-palanaeum/audit2-local-preview`. This report is committed here; the served child remains clean at the exact candidate commit.
- Source/root: `/Users/epeat/orca/workspaces/rosharan-palanaeum/audit2-preview-snapshot`. The separate root and output/cache state protect it from integration root/subpath builds.
- Dependencies reused without install/mutation from `/Users/epeat/orca/workspaces/rosharan-palanaeum/audit2-integration/node_modules`. Child `node_modules/` is an ignored local directory containing links to installed entries, excluding shared cache directories. Private config directs Astro/Vite caches to the private directory and permits serving only the child and dependency directory.
- `package-lock.json` SHA256: `5c3ab8bf1e0df2a052949779ff6751067eee9842794f55e61e6901ba51783d4a`.
- At final bounded-delta inquiry integration HEAD was `bcaf0e1d018877466cc605e9ec9a71eda7d1c5e0`; only `scripts/deployment-validate.mjs` differed among src/scripts/packages/config/migrations. Coordinator confirmed the final bounded comparison through `8ae7bfb`: no served application/processor/startup/config/build-helper/package/lock/migration delta; later changes are tests/validator/docs only. Preview remains the pinned candidate and has not adopted later commits.
- Five committed Drizzle migration entries applied (applied ledger count and every checksum independently matched committed files) using `scripts/deployment-migrate.mjs`. No schema push, existing DB or peer5459 was used.
- Private support directory: `/tmp/audit2-local-preview-x4lcqs6d` (mode0700). Runtime settings/secrets: `/tmp/audit2-local-preview-x4lcqs6d/runtime.env.json` (0600); migration settings: `migration.env.json` (0600); initial PG credentials: `postgres.env` (0600). Values are never printed here. Independent JWT/encryption and distinct DB passwords were randomly generated. No user env files, `.envBU`, credentials or browser sessions were read/copied; empty private envDir prevents dotenv loading.
- Server preload `upstream.mjs` replaces only recognized Torn profile/faction/roster/attacks/revives/war operations for the three fake keys and rejects all other external fetches. Negative probes independently confirmed unknown Torn keys and unknown external origins reject before transport. Only the exact preview loopback origin may reach real server fetch transport. Server and processor share that preload and synthetic source state; no auth bypass or fixture persistence adapter is installed.
- Private config preserves application integrations and uses Astro dev mode, so this is local interactive review evidence, not a production-build/CSP certification. `ASTRO_DISABLE_UPDATE_CHECK=true`, `ASTRO_TELEMETRY_DISABLED=1`, unique processor health file, explicitly empty alert webhook URL/token, audit directory, prior encryption keys and TLS paths; no migration/owner URL/passwords in runtime settings. No production build, image build/pull, push, issue or deployment ran.

## Browser and database evidence

Final `control.mjs run smoke.mjs` exited0 on `2026-10-21T17:18:58.141Z`: **11 behavior checks**, **12 layout samples**, zero page errors and zero console errors. It used a newly launched headless Chromium `156.0.8078.4` via Playwright1.64.1 in owned contexts; all contexts/browser were closed. No other browser session was accessed. Every browser request outside `http://127.0.0.1:4630` was intercepted; Google font CSS attempts were fulfilled with empty local CSS (no external network sent), so smoke uses fallback fonts. Ordinary human browser font loading was not reconfigured.

Verified actual UI sign-in and verified profile; library Add/Edit visibility, working editor/preview; populated roster/dashboard; frozen named payout controls; attack sort aria-sort transitions;24 actual raw rows; unaccepted forms with disabled draft confirmation; Member UI/API403 restrictions and cross-faction404; encrypted DB sessions. Twelve library/roster/dashboard/report samples at320×780,390×844 and667×320 each had one main, one h1 and document width equal to viewport. Earlier private setup/smoke mistakes (initial PG restart race, Vite linked-dependency allowlist, dynamic sort locator and hydration timing) were corrected in support only; final green assertions were retained against real behavior.

Runtime `preview_runtime` has no superuser, CREATEDB, CREATEROLE, replication or bypass-RLS privileges. Actual CREATE TABLE and migration-ledger SELECT attempts both returned PostgreSQL42501. Runtime has application DML; migrations used separate `preview_owner`. Current reports retain a historical revision via genuine replace/CAS; each frozen payout has one paid row with payment history and two unpaid rows. No Torn payment link was opened.

Private evidence/reproduction files: `smoke-evidence.json`, `seed-evidence.json`, `resource-evidence.json`, `migration-evidence.json`, `network-evidence.json`, `resources.json`, `synthetic-operations.log`, processor health/logs and support modules below. They contain synthetic IDs/state; secret env files are separate and must not be staged. The seed-only create script is for a **fresh** owned DB, not for rerunning against this populated instance. `smoke.mjs` safely rechecks the existing instance and closes its own browser. No fragile support fixtures were added to the product PR.

| Installed package | Exact version |
| --- | --- |
| `@astrojs/node` | `11.1.8` |
| `@astrojs/react` | `7.1.0` |
| `@tailwindcss/vite` | `4.3.3` |
| `@types/react` | `19.3.0` |
| `@types/react-dom` | `19.3.0` |
| `astro` | `7.4.0` |
| `daisyui` | `5.7.50` |
| `drizzle-orm` | `0.45.4` |
| `jose` | `6.2.12` |
| `marked` | `18.1.1` |
| `pg` | `8.23.1` |
| `react` | `19.3.1` |
| `react-dom` | `19.3.1` |
| `recharts` | `3.10.1` |
| `sanitize-html` | `2.18.1` |
| `tailwindcss` | `4.3.3` |
| `@astrojs/check` | `0.9.10` |
| `@iconify-json/game-icons` | `1.2.4` |
| `@types/pg` | `8.23.1` |
| `@types/sanitize-html` | `2.16.2` |
| `astro-icon` | `1.2.0` |
| `dotenv` | `18.0.8` |
| `drizzle-kit` | `0.31.11` |
| `playwright` | `1.64.1` |
| `tsx` | `4.23.15` |
| `typescript` | `6.0.3` |
| `vite` | `8.3.4` |
| `playwright-core` | `1.64.1` |

Runtime: Node `v24.15.0`, PostgreSQL16.13, postgres image local ID `sha256:d394728dee24b7791f1969c683f8b8410fe57450713a1db2aff5a500f0f98ab0` (`postgres:16-alpine`, used with `--pull never`).

## Intentional resources, health and cleanup

These resources intentionally outlive the worker terminal. Coordinator can release only terminal `term_16924b05-f5a9-4249-9e5c-e1d0e7b2f7da` after accepting the handoff; no agent-terminal retention is needed. Both runtime PIDs are detached with PPID1.

| Resource | Exact owner/address |
| --- | --- |
| Astro background dev | PID34084; `127.0.0.1:4630`; child root above; `.astro/dev.log` / `.astro/dev.lock` lifecycle files |
| Actual source import processor | PID34760; `node --import <child>/node_modules/tsx/dist/loader.mjs <child>/scripts/import-job-runner.ts`; log `/tmp/audit2-local-preview-x4lcqs6d/processor.log`; health `/tmp/audit2-local-preview-x4lcqs6d/processor-health.json` |
| Disposable PostgreSQL | container `audit2-local-preview-pg-20261021`, ID `7ae46348cc410d83f832ee20836dc937370516c3468be03b184467f041069868`; host `127.0.0.1:32790` → container5432; database `preview_synthetic`; freshly created anonymous Docker volume `ab3891ffb522493c6c487913623196f8f0cc2a2eb9bd46a6d79e095d01d5c4eb` at `/var/lib/postgresql/data` (removed by cleanup `--volumes`), no host bind mount |
| Private support | `/tmp/audit2-local-preview-x4lcqs6d` plus pointer `/tmp/audit2-local-preview-path`; ignored child `.astro/` and linked dependency directory |

Health/lifecycle commands load only this preview's generated settings without printing secret values:

```sh
node /tmp/audit2-local-preview-x4lcqs6d/control.mjs status
node /tmp/audit2-local-preview-x4lcqs6d/control.mjs logs
node /tmp/audit2-local-preview-x4lcqs6d/control.mjs processor-health
curl --fail http://127.0.0.1:4630/api/health
docker inspect audit2-local-preview-pg-20261021 --format '{{.State.Status}} {{json .NetworkSettings.Ports}}'
node /tmp/audit2-local-preview-x4lcqs6d/control.mjs run /tmp/audit2-local-preview-x4lcqs6d/smoke.mjs
```

`control.mjs start/status/logs/stop` invokes the installed **astro dev --background/status/logs/stop** CLI with the isolated config/root ([Astro CLI reference](https://docs.astro.build/en/reference/cli-reference/#astro-dev)); restart after a deliberate stop is `node /tmp/audit2-local-preview-x4lcqs6d/control.mjs start`. Do not start another processor while34760 is healthy. After its deliberate stop, `processor-start` starts a replacement and records its new PID; health and cleanup controller read that owned marker.

Precise cleanup, only when the human no longer needs review:

```sh
node /tmp/audit2-local-preview-x4lcqs6d/control.mjs stop
node /tmp/audit2-local-preview-x4lcqs6d/control.mjs processor-stop
# Wait for the reported owned processor PID to exit before removing its DB.
ps -p 34760 -o pid=,command=
docker rm --force --volumes audit2-local-preview-pg-20261021
orca worktree rm --worktree 'id:24edd6da-095b-4999-b7e9-3373288f3bac::/Users/epeat/orca/workspaces/rosharan-palanaeum/audit2-preview-snapshot' --json
rm -rf /tmp/audit2-local-preview-x4lcqs6d
rm -f /tmp/audit2-local-preview-path
```

`processor-stop` validates its recorded PID against its own health marker before SIGTERM. If the health marker is unavailable, verify the exact source-runner command with `ps -p 34760 -o pid=,command=` before manually sending `kill -TERM 34760`. Never target another process or the reused dependency directory. Worktree removal removes local links, not their installed targets; do not recursively follow symlinks. Optional preservation/reproduction: keep the private support modules before cleanup, recreate the Orca child at the same commit with setup skipped, run `setup.mjs` against a fresh missing owned container, start server/processor, run `seed-smoke.mjs`, `guide-refine.mjs`, then `smoke.mjs`; setup allocates a fresh loopback PG port and generates new secrets. Adjust absolute support paths if moved; no original user env is needed. The support is deliberately local and ephemeral, so the committed report documents it rather than packaging it into production.

Network remains loopback-only. After the human answers phone-QA transport, Android USB forwarding can use `adb reverse tcp:4630 tcp:4630`, visit `http://127.0.0.1:4630` on the device, and later remove it with `adb reverse --remove tcp:4630` (instructions only, not executed; requires authorized connected Android). For a trusted LAN instead, first agree the private interface/IP, stop this dev server, change only the private controller's `--host 127.0.0.1` argument to that exact trusted IP (actual argument tokens are `--host`, `127.0.0.1`), restart, and use that IP on phone; do not bind all interfaces. Restore loopback afterward. No network binding was changed for this task.

Support checksums, excluding generated secret files:

| Private support file | SHA256 |
| --- | --- |
| `astro.config.mjs` | `9793df2b17f5e1a78be912a0a2e24647e44265182a9cb23ab9d9ebbcbd4b0fae` |
| `control.mjs` | `e3b44477497ef9e17ffb24563ad53bcdad37c54d209b9810f8e309117b07459c` |
| `guide-refine.mjs` | `d318a7754b5e7a18b0a933863904c34dbaf5fdd2a29e65715fb1fe928c2035cb` |
| `inspect.mjs` | `a782dfb839ac34c9c36028573f742b84e7632fcce64ae67517b52c05de3ec2b1` |
| `seed-smoke.mjs` | `d0488bfcb9468d50ca331ad8bfe1ec2dce004d3538791cf5c6a0762ab0087c53` |
| `setup.mjs` | `4bac2e94fee7ea740d9a5280508233e9fd3efdcccbd085ff3e997667413459ab` |
| `smoke.mjs` | `3adf83936c70312bdb8c9234d7ae98e24aedb630b994b6eb79fead1fb47c4ab0` |
| `upstream.mjs` | `8f4ed53b937e9848bc41375b5ce0f680f55309b4ff09fe7e9614b7eac42b46a2` |

# Rosharan Palanaeum

A private Torn.com faction portal for the Rosharan family: shared strategy guides, alliance rosters, war reporting, accolades, and payout planning. It serves **Rosharan Alliance (55523)**, **Rosharan Vanguard (53765)**, and **Rosharan Citadel (56416)**.

## Features and permissions

- Family members can browse/search/filter/sort guides, view family rosters, import attacks/revives, and read their faction's live/saved war reports and accolades. War controls use UTC, accept a War ID or an ordered interval of at most 31 days, and provide CSV exports and score charts.
- Leaders and Co-leaders manage their faction's reports/payouts and administer guide-edit permissions across the family. Delegated editors need a database permission matching their user ID and current session faction; guides themselves are family-wide.
- Payouts are plans and recorded confirmations, **not automated Torn transfers**. Opening a Torn payment link does not confirm payment. Accepted plans are frozen; explicit confirmations/corrections record the authenticated actor and server time, with revision conflicts requiring reload.
- The dashboard shows verified faction status, roster freshness/retry state, recent faction reports and shared guide links. It does not claim active war or chain monitoring.

Authorization resolves a revocable database session on every private request. Membership/role refresh is bounded to five minutes and sensitive writes require fresh authority; refresh failure denies access. Imports run as durable jobs with checkpoints, lease recovery, explicit cancellation and retry. Clearing data requires leadership, a faction/range preview and confirmation; it removes only that faction's associations and orphaned raw rows, preserving other factions' rows and conservatively retained legacy data. Saved reports and accepted payouts are separate from this cache.

## Architecture and credential handling

```text
Browser → Astro SSR + React islands → private API/auth guards
                                    ├→ bounded Torn API client → api.torn.com
                                    └→ Drizzle + pg → PostgreSQL 16
One-shot deployment migrator → committed drizzle/ SQL → same database
Traefik (HTTPS) → production Node standalone server → app sign-in and role checks
```

Pages live in `src/pages`, UI in `src/components`, and auth, imports, metrics and persistence in `src/lib`. PostgreSQL stores family guides/editor permissions, encrypted sessions, durable import jobs, raw events with faction ownership/legacy-retention ledgers, shared upstream reservations and faction-scoped versioned report snapshots. New snapshots freeze source/range/roster/scoring provenance; live and saved accolades use the same metrics. Stable report IDs distinguish identity from display names, and revision checks protect replacement/archive/restore. Legacy JSON remains explicitly unverified and cannot acquire payout trust by supplying a provenance field.

Login verifies a Torn key's user `basic,faction` data, then stores the credential encrypted with AES-256-GCM, bound to its random session ID and owner. The browser receives an **HS256-signed JWT**, not an encrypted token, in `rosharan_jwt`: HttpOnly, SameSite=Lax, Secure in production, path `/`, seven-day absolute lifetime and twelve-hour idle limit. JWT identity claims are never sufficient authority; the live database session and bearer nonce hash must match. Logout/replacement revokes that session and removes its ciphertext, including for jobs and copied cookies. It does not revoke the key at Torn.

Raw Torn keys are never stored in browser storage, JWT/cookie payloads, job rows or logs. API clients use same-origin cookies; legacy browser key entries are removed defensively. Browser storage is optional for authentication; private guide drafts may be stored locally per verified account/faction and are cleared on explicit logout/account switch. Drafts contain guide text and should be treated as private on shared devices. Expired session credentials are denied immediately and purged in bounded maintenance batches; encrypted copies may remain in backups under operator retention.

Use a dedicated Torn key with the selections required by the features you use: user `basic,faction` for authentication/owner checks; faction `members` for rosters/administration/report enrichment; faction `attacks`, `revives`, and `rankedwarreport` for the corresponding war tools. Check [Torn's official selection/access documentation and Custom Key Builder](https://www.torn.com/api.html) and [API v2 Swagger](https://www.torn.com/swagger/index.html); access also depends on Torn faction permissions. Choose access for the features you use rather than assuming one minimum level covers every tool. Never submit a Torn password.

## Prerequisites and a new development environment

Use **Node.js >=22.12.0**, npm, and PostgreSQL 16. Docker with Compose v2 supplies the development database or the full stack. Browser integration tests additionally need Playwright Chromium. Run commands from the repository root.

```sh
npm ci --include=dev --no-fund --no-audit
npm run env:generate
```

Run the generator **only for a new environment without an existing `.env`**. It creates a mode-0600 file with independent random owner/runtime database passwords and independent random JWT signing and session encryption keys. It leaves an existing file alone; that exit is not proof its contents are valid. Do not use `--force` to repair or rotate an existing installation: generation changes credentials in the file, not existing PostgreSQL roles. Keep secrets outside version control and backups of source; `.env.example` contains intentionally invalid placeholders.

| Variable | Contract |
| --- | --- |
| `POSTGRES_PASSWORD` | Raw owner password; Compose owner is `rosharan`, database is `rosharan_db`. |
| `POSTGRES_RUNTIME_USER`, `POSTGRES_RUNTIME_PASSWORD` | Distinct DML-only role (generated name `rosharan_runtime`) and distinct raw password (both DB passwords must be non-placeholder, at least 16 characters). |
| `DATABASE_URL` | Complete PostgreSQL URL for the runtime role. |
| `MIGRATION_DATABASE_URL` | Same host/port/database, owner role; deployment tooling only, never app runtime. |
| `JWT_SECRET` | Random signing secret; production rejects placeholders/development fallback and values shorter than 32 characters. Generate at least 32 random bytes. |
| `SESSION_ENCRYPTION_KEY` | Independent 32 random bytes in canonical base64; required in production web and worker processes. |
| `SESSION_ENCRYPTION_PREVIOUS_KEYS` | Rotation only: at most three comma-separated prior keys; remove within the seven-day session horizon. |
| `CSP_MODE` | Runtime `enforce` default; exact `report-only` enables bounded canary observation. |
| `BASE_PATH` | Astro build/dev base; defaults to `/` outside Docker. Docker builds `/rosharan-palanaeum`. |
| `TRAEFIK_NETWORK` | Existing Docker network shared with Traefik (default `proxy`). |

Percent-encode the URL username and password **separately** with `encodeURIComponent`; keep `POSTGRES_*_PASSWORD` raw. Generated hexadecimal passwords already work without extra escaping. Migration validation requires matching raw/decoded URL passwords, distinct roles/passwords, a safe lowercase runtime role name, and owner/runtime URLs targeting the same database. URL query options are restricted to supported TLS settings; credentials/host overrides there are rejected.

### Native app with a Compose database

For this path, edit only the host in **both** generated database URLs from `db` to `127.0.0.1` (port 5432). Preserve the generated credentials. The database service uses the raw passwords independently of these URLs.

```sh
docker compose up -d --wait db
node --env-file=.env scripts/deployment-migrate.mjs
NODE_ENV=development node --env-file=.env --import tsx seed.ts
NODE_ENV=development npm run dev -- --background
```

Manage the running server when needed:

```sh
npm run astro -- dev status
npm run astro -- dev logs
npm run astro -- dev stop
```

Open `http://localhost:4321/login` and authenticate with an allowed-family Torn key. The seed upserts the OC primer only; it does not create fake members, war data, or login bypasses. Verify it prints `Seeded oc-primer successfully.`: the current seed logs caught errors without reliably setting a failing exit code. `npm run db:migrate` is the same migrator, but needs an already-loaded process environment; Node scripts do not automatically load `.env`.

These npm commands invoke the exact `astro dev --background`, `astro dev status`, `astro dev logs`, and `astro dev stop` lifecycle required by [AGENTS.md](AGENTS.md). Explicit `NODE_ENV=development` also prevents an inherited production environment from breaking development React hydration (`_jsxDEV`). To pause the database without deleting data, use `docker compose stop db`.

### Full development Compose stack

Use generated URLs with host **`db`**, not `127.0.0.1`, because these commands run inside the containers. Choose this path instead of running the native app on the same port.

```sh
docker compose up -d --build
docker compose logs migrate
# Follow app logs until Astro is ready, then Ctrl-C (leaves the app running):
docker compose logs -f app
docker compose exec app node --import tsx seed.ts
```

Manage the server/containers when needed:

```sh
docker compose exec app npx astro dev status
docker compose exec app npx astro dev logs
docker compose exec app npx astro dev stop
docker compose stop app db
```

Compose installs dev dependencies, sets `NODE_ENV=development`, waits for healthy Postgres and a successful one-shot migration, then starts Astro in background mode at port 4321. After stopping Astro, restart the existing container's server with `docker compose exec app npx astro dev --background --host 0.0.0.0`. Named volume `pgdata-dev` preserves data; stopping/restarting never pushes a schema or reseeds. If a migration changes, stop `app`, run `docker compose run --rm migrate`, then use `docker compose up -d --no-deps app` only after success.

Both setup paths assume a **new/disposable database**. Existing volumes never rerun `scripts/deployment-init-db.sh` or update passwords automatically; follow the adoption/role procedure below instead of deleting volumes.

Authenticated local development defaults to effective **Leader**. Open **Local dev · Leader** in the header or **Dev tools** in the desktop sidebar to choose Leader, Co-leader, Member, or your actual Torn position at `/dev/roles`. The choice persists for 30 days and applies to server permissions as well as the interface. The screen remains accessible after selecting Member. Your actual account, faction, credential, and stored session role stay intact. This override is available only in development on `localhost`, `127.0.0.1`, or `::1`; production and other hosts ignore it and return 404 for the dev tools.

The armored command archive includes optional atmospheric particles, a targeting cursor, pointer-reactive light and background movement, scroll entrances, and hover/click feedback. A first-visit prompt asks whether to enable them; **Keep effects off**, Escape, or closing the prompt keeps the page still. The visible **Effects** switch on login and authenticated pages changes the choice immediately and remembers it in browser localStorage for that installation. Reduced-motion settings suppress decorative movement. The **eye icon** beside Effects hides the interface to view the current background; use the restore button or Escape to return with your form values and scroll position intact. This UI update needs no environment reset or database migration.

Initial page content appears together after its session, data, background, and font checks settle. Translucent skeletons follow each page's layout; their breathing animation follows Effects and reduced-motion settings. Navigation, Effects, and the eye remain usable during loading. **Show available content** bypasses the wait; a stalled startup automatically reveals available content after 15 seconds and offers **Reload page**. Errors retain their normal retry controls. Later refreshes, imports, and polling do not hide the page again.

## Checks and schema development

```sh
npm run check
npm test
npm test -- tests/war-controls
npm run build
npm run audit:prod
npm run verify
```

`verify` runs check, discovered tests, then build; it does not include the audit or opt-in database/browser suites. `npm test` discovers `*.test.*` files and normally skips DB/browser integrations. Build/check use your configured development environment; `BASE_PATH=/palanaeum npm run build` checks an alternative base. CI covers root and subpath builds, Postgres migrations and Chromium smoke. `npm audit` also reports development tooling findings; see the [dependency report](docs/superpowers/progress/2026-10-13-dependencies.md) for the time-limited drizzle-kit/esbuild exception, distinct from the production audit gate.

For opt-in integration checks, create a **separate disposable** fixture (the literal credentials below are test-only), never reuse development/production data:

```sh
docker run -d --rm --name rosharan-ci-readme -p 127.0.0.1:54515:5432 \
  -e POSTGRES_USER=rosharan_ci -e POSTGRES_PASSWORD=ci-only \
  -e POSTGRES_DB=rosharan_ci postgres:16-alpine
# Wait until this succeeds before running tests:
docker exec rosharan-ci-readme pg_isready -U rosharan_ci -d rosharan_ci
NODE_ENV=development CI_TEST_DATABASE_URL=postgresql://rosharan_ci:ci-only@127.0.0.1:54515/rosharan_ci npm run test:db
npx playwright install chromium
BASE_PATH=/ npm run build
NODE_ENV=development CI_TEST_DATABASE_URL=postgresql://rosharan_ci:ci-only@127.0.0.1:54515/rosharan_ci \
  CI_SMOKE_PORT=4515 BASE_PATH=/ npm run test:smoke
docker stop rosharan-ci-readme
```

The guard accepts only loopback `rosharan_ci` URLs with exactly `rosharan_ci:ci-only` and no query/fragment. The smoke harness requires an existing matching build, starts/stops its own production server and creates real encrypted disposable database sessions; no real Torn key is needed. The smoke harness provisions a separate DML-only runtime role, verifies that it cannot create tables, and starts the production server with explicit `TORN_LIMIT_MODE=single-instance` and `TORN_CLIENT_IP_MODE=shared` settings. It then automatically runs the seven mobile fixture cases on the next port, followed by offline Chromium checks for delayed logout cookie ordering and recovered permission notifications. The mobile fixture uses Astro's background lifecycle and refuses an existing fixture lock. Rebuild and rerun with `BASE_PATH=/palanaeum` for subpath coverage. Optional deployment/role/backup/restore drills use `node scripts/deployment-validate.mjs`, which creates and cleans its own disposable Docker resources; inspect its source before running. Set `DEPLOYMENT_VALIDATION_PORT` to reserve a different loopback port for optional image probes.

For schema changes, edit `src/lib/schema.ts`, run `npm run db:generate`, review and commit the SQL plus `drizzle/meta`, and validate on fresh and restored disposable databases. `drizzle/pending/*.sql` are owner proposals, never applied migrations. Only the reviewed journaled SQL is deployable; `0004_audit_completion.sql` includes legacy-retention and report-trust backfills. Do not use `db:push` for adoption, upgrades or recovery. `npm run db:studio` is optional local tooling. Runtime API `/api/war/init-db` is retired (410); migration is never an HTTP operation.

## Production Docker and Traefik

Prepare a protected environment using the contracts above. Traefik provides HTTPS; the app’s Torn sign-in and server-side role checks protect private pages and APIs. No proxy password or htpasswd file is required. The checked-in router targets `projects.epeat.com.py` and `/rosharan-palanaeum`; review the router and Astro `site` configuration for another host. Traefik must preserve this prefix rather than stripping it. Its existing Docker network must match `TRAEFIK_NETWORK` (default `proxy`). Production sets `NODE_ENV=production`, so local role overrides and `/dev/roles` are disabled.

Docker's builder fixes `BASE_PATH=/rosharan-palanaeum`; changing a runtime variable alone cannot relocate compiled URLs. A different prefix requires a matching reviewed build configuration, runtime healthcheck base, and Traefik rule. The runtime image runs the web service on port 4321 and the separate `import-worker` service from the same image, contains production dependencies/`dist`, and excludes source, secrets, migration tools and package managers. The separate `migration` image contains committed SQL and PostgreSQL client tooling.

### Clean first production deployment

This path is for an **intentional database reset**. Migration 0005 restores the five selected Rosharan Vanguard war reports, including four saved payout plans, as read-only history. It does not restore guides, sessions, raw attacks/revives, or anything created after that backup. The import is bundled into the migration image; no manual `backup.sql` import or `seed.ts` command is needed.

Run from the checkout on the production server. Docker with Compose v2 and an existing HTTPS Traefik setup are required. The environment generator uses Node.js 22.12 or newer on the host.

1. Stop the old stack using the same Compose file and project name used to start it. If that was the production file:

   ```sh
   docker compose -f compose.prod.yml down -v
   ```

   If the old stack used `compose.yml`, use `docker compose down -v` instead. Do this **before** replacing the old environment file. Allow at least 60 seconds without old web/worker Torn traffic before starting the new services. This is the one-time reset; later updates should keep their database volume.

2. Pull the reviewed release:

   ```sh
   git switch main
   git pull --ff-only
   ```

3. With the old database removed, generate a fresh production environment:

   ```sh
   node scripts/generate-env.mjs --force
   printf '%s\n' 'COMPOSE_FILE=compose.prod.yml' >> .env
   ```

   This replaces `.env` with new database passwords and separate signing/encryption keys, with file permissions 0600. It is appropriate for this empty-database reset, not for rotating secrets on an existing installation. Keep both generated database hosts as `db`. If Traefik uses a network other than `proxy`, set `TRAEFIK_NETWORK` in `.env` to that existing network name. An old `TRAEFIK_BASIC_AUTH_USERSFILE` setting is no longer used. Reuse the old Compose project name if one was set explicitly. Run from a shell without old exported database or signing/encryption values overriding `.env`.

4. Check the production setup and start:

   ```sh
   docker compose config -q
   docker compose up -d --build
   ```

   `COMPOSE_FILE=compose.prod.yml` in the server’s `.env` makes plain `docker compose` commands use the production file, including in later shells. No host `npm install` or development server is required. Compose builds the production images, initializes the database, runs every committed migration, then starts the web app and import worker.

5. Check the result:

   ```sh
   docker compose ps -a
   docker compose logs --tail=100 migrate rosharan-palanaeum import-worker
   docker compose exec -T db psql -U rosharan -d rosharan_db -c 'SELECT count(*) AS saved_reports FROM reports;'
   ```

   `migrate` should show **Exited (0)**; that is normal for a one-time job. The database, web app and worker should become healthy. The new database should have **5** restored reports before any new reports are saved. If migration fails, keep the app stopped and inspect the migration log; do not bypass it with `--no-deps`.

6. Check HTTPS and sign-in:

   ```sh
   curl -fsS https://projects.epeat.com.py/rosharan-palanaeum/api/health
   curl -sS -o /dev/null -w '%{http_code}\n' https://projects.epeat.com.py/rosharan-palanaeum/api/users/me
   ```

   Health should report `status: ok`; the signed-out user check should return **401**. Open `https://projects.epeat.com.py/rosharan-palanaeum/` in a private browser window: it should send you to the app sign-in, without a separate proxy password prompt. Sign in with your Torn key and check saved reports, accolades and the actions allowed for your real faction role. The restored reports belong to Rosharan Vanguard; the other factions’ saved report lists start empty. `/dev/roles` should return **404** in production. If Traefik separately attaches a shared basic-auth middleware to its entrypoint/router, remove that app-specific attachment in the Traefik configuration too; changing this Compose file does not edit a separate Traefik stack.

### Later production updates

Keep the database volume and existing `.env`; do not repeat the reset or regenerate its secrets. First verify a recoverable backup, stop writes, build the new images, then apply migrations explicitly:

```sh
docker compose -f compose.prod.yml build
# Stop app traffic, then allow a full minute without old-process Torn requests.
docker compose -f compose.prod.yml stop rosharan-palanaeum import-worker
docker compose -f compose.prod.yml up -d --wait db
docker compose -f compose.prod.yml run --rm migrate
# Only after migration succeeds:
docker compose -f compose.prod.yml up -d --no-deps rosharan-palanaeum import-worker
```

Check authenticated access through Traefik and `/rosharan-palanaeum/api/health` (200 when ready; generic 503 on DB outage). Startup validates the effective runtime role before listening: administrative roles, schema/table owners and CREATE privileges are forbidden. Monitor container health; Docker health failure alone does not restart a running process.

Production supports **one web process plus one import worker**, `TORN_LIMIT_MODE=single-instance` and `TORN_CLIENT_IP_MODE=shared` (set in Compose). PostgreSQL reservations coordinate the shared upstream window across these two processes; other caches, inbound budgets and alert cooldowns remain local. Do not scale replicas or run overlapping releases. Stop both services and allow a full minute without Torn traffic before restart. `direct` client-IP mode is only for a direct socket deployment with no forwarding headers.

The supported worker command is `node dist/import-worker/runner.mjs` after `node scripts/build-import-worker.mjs`; Compose starts it automatically after migration. It uses the same restricted `DATABASE_URL` and encryption-key ring as the web service, never migration credentials. Its heartbeat healthcheck is `node dist/import-worker/runner.mjs --healthcheck`; graceful stop drains a bounded page for up to 45 seconds, while lease expiry recovers interrupted work. A queued job without a healthy worker cannot progress. Authentication loss preserves confirmed progress and requires explicit reconnect/retry; it does not authorize cached credentials.

Production script CSP uses Astro's compiled script/island hashes without `unsafe-inline` or `unsafe-eval`. The default is enforcement. Follow the [CSP observation and promotion procedure](docs/superpowers/progress/2026-10-21-csp.md) for a restricted canary: runtime `CSP_MODE=report-only`, inspect redacted reports, then restart the same build with `CSP_MODE=enforce`. Do not add a competing proxy CSP or log raw violation reports. Style allowances remain separately documented.

Security events go to bounded stderr by default. Provision collector retention/access and optional receiver delivery using [security-event operations](docs/operations/security-events.md). Optional JSONL needs a canonical private persistent directory and one process per directory; configure separate web/worker mounts rather than sharing one directory. The read-only Compose services do not create a persistent audit volume automatically. Run the recipient-free synthetic adapter with `node --import tsx scripts/security-alert-test.ts --dry-run`; real recipient delivery is an operator action. Backpressure/storage failure can lose events and does not change committed outcomes; this is not an atomic audit outbox.

The release workflow builds and scans both `runtime` and `migration` OCI targets with exact source/image identity and maximum provenance. Each `release-reports-<target>-<sha>` artifact retains only build metadata, identity (including the archive SHA-256), bound provenance, CycloneDX SBOM, full vulnerability JSON and policy results for **seven days**. Redacted secret-scan reports and build-input update patch/JSON reports also use seven days. Report uploads run after failures to capture whatever evidence was produced; missing all reports still fails the upload. HIGH/CRITICAL findings block either image; `.github/image-security-exceptions.json` is empty by default and permits only reviewed exact package/CVE/image exceptions expiring within 30 days. No permanent waiver is supported.

Full OCI archives stay in the job for provenance extraction and scanning; automatic PR, main/master push and weekly runs never upload them. For a specific investigation, open **Actions → Release image security → Run workflow**, select the ref and enable **include_image_archives**, or run `gh workflow run release-security.yml -f include_image_archives=true`. The boolean defaults to false, including manual runs; opting in adds separate `release-image-<target>-<sha>` artifacts containing `image.tar` for **one day**, alongside the seven-day reports. Download needed archives before they expire and verify against the matching identity report. Superseded automatic runs cancel only within the same workflow/event/ref; manual runs are isolated from automatic runs and from one another.

This is a hobby faction management tool: future features and infrastructure must fit existing GitHub included usage, with **no paid allowance**. These workflow choices reduce retained storage and avoid redundant automatic runs; repository code cannot guarantee account billing limits, which depend on account settings and total usage. The 2026-10-28 audit found 53 runtime plus 53 migration archives totaling **12.96 GiB**, while 53 other reports totaled about **42 KB**. New retention settings do not shorten existing artifacts' retention; existing archive cleanup remains an explicit coordinator/operator decision. No live artifacts are deleted by this change. GitHub documents [artifact upload paths and retention](https://github.com/actions/upload-artifact/tree/b7c566a772e6b6bfb58ed0dc250532a479d7789f) and [non-retroactive retention settings](https://docs.github.com/en/organizations/managing-organization-settings/configuring-the-retention-period-for-github-actions-artifacts-and-logs-in-your-organization).

`scripts/release-image.mjs` drives the same local build/scan procedure with `RELEASE_TARGET=runtime` or `migration`; use the pinned BuildKit input in `.github/build-inputs.json`. Preliminary or older image evidence does not approve the final source. Scheduled reviewed PRs update immutable Actions/container pins; enable Renovate for `.github/renovate.json`, with no automatic merging. History secret scans use exact reviewed synthetic fingerprints only; never blanket-allow test paths or secret values.

## Existing databases and failed migrations

Empty-volume initialization creates the restricted runtime role. An existing volume requires administrator provisioning of a distinct login with `NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`, CONNECT access, and matching protected credentials. The migrator refreshes runtime DML/sequence grants; it does not create missing roles or rotate passwords.

**Old `db:push` databases require guarded manual adoption.** Stop writes, back up and restore-test, then run `node --env-file=/secure/deployment.env scripts/deployment-fingerprint.mjs` and preserve its catalog/SHA256. Apply this exact committed history to an independent empty database and fingerprint it too. The fingerprint covers public-table columns/defaults/nullability, constraints and indexes; it does **not** prove data compatibility, grants, ownership, triggers/functions or all other database objects. Review those separately. If schemas differ, test an explicit reconciliation on a restored clone. If they match, an administrator must review/archive one-off adoption SQL using the committed hashes/timestamps from Drizzle `readMigrationFiles`; **there is no automatic adoption/stamping command**.

The migrator rejects public tables with no recorded history, applied ledger entries absent from committed files, and nonempty legacy reports without mapped `faction_id`. It does not fingerprint the whole schema or prove a manually stamped ledger is correct. For old tracked reports, an operator must add the nullable faction column and backfill every row from trusted records, checking NULLs and duplicate `(name,faction_id)` pairs before retrying; never invent a default faction or discard reports.

Leave the app stopped after migration failure. Pending migrations run transactionally under an advisory lock; failed SQL rolls back, although the ledger schema/table may already exist. Inspect the sanitized error code and protected DB logs, repair/retest the reviewed preconditions on disposable clones, and rerun the migrator. Never recover with `db:push`, edited history/checksums, a casually stamped ledger, or volume deletion. Restore into a new database for rollback and switch URLs/traffic only after verification. See the [deployment report](docs/superpowers/progress/2026-10-13-deployment.md) for the validated recovery drill and limitations.

## Backups, restore and rotation

Provide secrets via a protected environment/file; Node deployment scripts do not implicitly load `.env`. Already-exported process variables take precedence over `--env-file`, so use a controlled environment with the intended target URLs. Backup/restore require PostgreSQL 16 client binaries (included in the migration image). Use a dedicated backup login able to read application tables **and the migration ledger**, without exposing its URL to the app.

```sh
node --env-file=/secure/backup.env scripts/deployment-backup.mjs /secure/backups
node --env-file=/secure/restore.env scripts/deployment-restore.mjs /secure/backups/chosen.dump \
  --confirm-empty-target=rosharan_restore
```

The first file supplies `BACKUP_DATABASE_URL` and optional `BACKUP_RETENTION_DAYS` (default 14); the second supplies `RESTORE_DATABASE_URL` targeting the separately created empty `rosharan_restore`. Archives are custom-format, mode 0600; partial dumps are removed, and only this script's completed old archives are pruned **after** a successful new dump. Schedule/monitor at least daily backups and encrypted off-host copies; these are operator tasks, not configured jobs.

Restore refuses nonempty targets and uses a single transaction. It excludes owner/ACL restoration: provision the restricted role, rerun migration against the restored target with matching owner/runtime URLs to verify history and refresh grants, and check report contents, row counts and health before switching traffic. Keep the prior verified database/backup until the replacement is accepted.

Rotate secrets individually, never by overwriting an existing environment with `env:generate`:

- **JWT:** stop both web and worker, replace only `JWT_SECRET` with a new random secret in the secret store, observe the restart quiet period, and restart. Test fresh login and rejection of an old token; no old-key grace period exists.
- **Database:** stop both web and worker, have an administrator change the intended role password, update its raw password and separately encoded URL together, then validate migration/runtime access before restarting. Environment changes do not modify existing DB roles.
- **Session encryption:** deploy a new independent current key with the prior key(s) in `SESSION_ENCRYPTION_PREVIOUS_KEYS` on both web and worker. Reads reencrypt under the current key. Remove retired keys within seven days; removing a needed key invalidates that session. For emergency revocation, an authorized operator sets `revoked_at` and NULLs `credential` on affected sessions; preserve audit/backup policy.
- **Torn key:** revoke/replace it in Torn, then log in again to replace the server session. Upstream revocation/membership checks fail closed; copied cookies are unusable after the app session is revoked.

## Troubleshooting

| Symptom | Check/action |
| --- | --- |
| Native DB connection fails / hostname `db` unknown | Host commands need `127.0.0.1`; containers need `db`. Check Postgres health, port conflicts and both encoded URLs without printing credentials. |
| Migration refuses runtime role or untracked schema | Existing volumes do not run initialization again. Follow the administrator/adoption procedure; preserve data and credentials. |
| Login 401/403 or missing Torn selection | Check key validity, allowed-family membership and the feature selections/faction permissions in the official Torn docs. Clearing browser permission flags cannot grant access. |
| 429 / incomplete import | Respect `Retry-After`; other tools share Torn's allowance. Inspect the durable job stage/checkpoint and worker health; reconnect if authority expired, then explicitly retry. Confirmed batches remain and duplicates reconcile safely. |
| Torn access 503 in production | Verify explicit single-instance mode and absence of cluster/process fanout; check the one-process/replica deployment contract. |
| Report/payout 409 | Reload current revision; explicitly choose create, replacement or version after a duplicate-name conflict. Accepted payouts cannot be replaced through report overwrite. |
| `_jsxDEV` hydration error in native dev | Stop background Astro, restart with `NODE_ENV=development`; do not carry a production parent environment into dev fixtures. |
| Subpath 404 / assets fail | Match compiled `BASE_PATH`, Traefik prefix and healthcheck; rebuilding is required to change the production base. |
| Health 503 | Check protected DB/service logs and runtime role access; leave the app stopped after migration failure. |
| `src/icons` build notice | Optional local icon directory is absent; bundled game-icons remain available. Check actual build exit status. |

Implementation evidence and deferred work are recorded in [dated audit reports](docs/superpowers/progress/). No production actions are implied by these documentation examples.

# Deployment hardening: operating procedure and validation report

## Scope and status

The deployment stream addresses #6, #41 and #42 against baseline `01cebd035f44531e229feb36491a5759eaacaa05`. Coordinator expanded ownership to the broken committed migration `drizzle/0001_adorable_malice.sql`; snapshots and the intended final schema remain unchanged. All database exercises used disposable Postgres 16 and generated dummy credentials; no production database, Torn key, real environment file, or deployed service was accessed.

Implementation commit: `af48965431da13eeeaa96213b49ef7de28a77b8c`. This report is committed separately after the implementation and contains the final validation/runbook evidence. #6 code/configuration criteria are implemented; external live secret rotation cannot be claimed. #41 is implemented with a successful disposable migration/backup/restore drill; an existing push-created production schema still requires the manual adoption procedure below. #42 container hardening works, but scan findings require dependency/base remediation and a combined-image rescan before issue closure.

## New production deployment

1. Run `node scripts/generate-env.mjs` only for a NEW installation, outside a tracked secrets location, and store the mode-0600 result securely. Never use `--force` for routine deployment or rotation: it regenerates both database passwords and does not alter existing database roles. Values in `.env.example` intentionally fail production validation.
2. Set `DATABASE_URL` to the DML runtime role and `MIGRATION_DATABASE_URL` to the schema/deployment owner. Construct URLs with `encodeURIComponent(username)` and `encodeURIComponent(password)` independently, retaining raw passwords for Postgres configuration. Both URLs must target the same host, port and database, the runtime role must differ, and the two non-placeholder raw passwords must match their URI-encoded URLs without being reused. For direct CLI use, pass a protected environment (or `node --env-file=/secure/env-file scripts/deployment-migrate.mjs`); the command does not implicitly read a checkout .env. The migration service alone receives the deployment URL; the app receives only runtime URL and JWT key.
3. Create a NEW Basic Auth htpasswd file in your secret store outside the checkout; replace any reused credential from the former checked-in hash. Mount it read-only in the existing Traefik container at the `TRAEFIK_BASIC_AUTH_USERSFILE` path. This is a Traefik filesystem path, not an app path; Compose no longer embeds credentials. Set `TRAEFIK_NETWORK` to that proxy's external network.
4. Build the runtime and migration targets, then use `docker compose -f compose.prod.yml up -d --build`. Postgres must be healthy and the one-shot migration service must exit 0 before Compose starts the application. A plain application container restart never generates, pushes or applies schema. For an explicit maintenance deployment: stop the app, bring up healthy `db`, run `docker compose -f compose.prod.yml run --rm migrate`, and start the app with `up -d --no-deps rosharan-palanaeum` ONLY after that command succeeds.
5. Confirm `/rosharan-palanaeum/api/health` returns 200 and the proxy uses port 4321. It returns a generic 503 during database outage, without database details. Startup validates secrets and the effective DB role before loading the listening Astro adapter. The Node process runs as UID1000 with a read-only root filesystem, no Linux capabilities, and bounded resources; `/tmp` is writable.

Production is explicitly one Node process and one replica: `TORN_LIMIT_MODE=single-instance` and `TORN_CLIENT_IP_MODE=shared`. The Torn budgets are held in memory, reset on restart, and are not shared across replicas; no multi-instance claim is made. Keep this configuration until the upstream limiter has a durable shared backend. Development Compose also uses a separate migration service and health gate; manage its background Astro server through `docker compose exec app npx astro dev status`, `logs`, and `stop`.

## Existing volumes, legacy reports and untracked schemas

Postgres initialization provisions the separate runtime role only on an EMPTY volume. Existing volumes need an administrator to explicitly create a NOSUPERUSER/NOCREATEDB/NOCREATEROLE/NOREPLICATION/NOBYPASSRLS login with a reviewed password, grant CONNECT, and update the encoded runtime URL; restarting Postgres never rewrites a password. The deployment command refreshes DML grants after applying migrations and the application refuses administrative, schema-owner or CREATE-capable roles.

A database previously managed by `drizzle-kit push` may contain the latest tables without a migration ledger. Deployment deliberately refuses to stamp or adopt that history. Before adoption: stop writes, take and restore-test a backup, run `MIGRATION_DATABASE_URL` from a protected environment with `node scripts/deployment-fingerprint.mjs` (read-only), and preserve the JSON/SHA256; create a separate empty database and apply this exact committed history, then fingerprint it with the same command. Review the full catalogs (tables, types, nullability, defaults, constraints and indexes), data compatibility, grants and any extras, rather than trusting only a hash. If they differ, write and test an explicit reconciliation migration on a restored clone. If they match exactly, an administrator may approve a one-off SQL adoption that creates `drizzle.__drizzle_migrations` and records the hashes/timestamps from `readMigrationFiles({ migrationsFolder: './drizzle' })`; review and archive that SQL and both fingerprints before executing it manually. The application/deploy commands do not perform this adoption and never remove existing data.

For an older TRACKED schema with reports lacking `faction_id`, deployment rejects nonempty unmapped rows. An operator must add the nullable bigint column, backfill EVERY report with its known faction from trusted records, and check for NULLs/duplicate `(name,faction_id)` pairs before retrying. No default faction is invented. The repaired 0001 migration adds the column before replacing the old primary key, supports that deliberate pre-backfill via IF NOT EXISTS, and preserves mapped report data. Applied migration checksums are compared with committed files; drift stops deployment and requires review, not a rewritten ledger.

## Failed migration and recovery

Leave the application stopped on any migration failure. The migrator holds a database advisory lock and applies the pending Drizzle history in a transaction, so failed SQL leaves pending table/data changes rolled back; Drizzle's ledger schema/table may already exist, but no failed migration is recorded. Never replace failure with `db:push`, delete/stamp the ledger, or remove a production volume. Retain the last verified backup, inspect the reported error code plus protected database logs, correct the reviewed migration/preconditions in source, exercise both fresh and restored-clone paths, then rerun the one-shot migration. DML grant failures also stop deployment and can be retried after repairing role configuration. For committed schema changes that need rollback, restore into a new database and verify it before a deliberate URL/traffic switch; do not overwrite the active database.

## Backup retention and restore drill

Provide `BACKUP_DATABASE_URL` to a protected process environment and run `node scripts/deployment-backup.mjs /secure/backup-directory` with PostgreSQL 16 client tools or the migration image. Use a dedicated read-only backup login with access to application tables AND the migration ledger; never give the runtime application the backup/deployment secret. The script writes mode-0600 custom-format archives, discards partial failures, and prunes only its completed regular archives older than `BACKUP_RETENTION_DAYS` (default 14) AFTER a successful new dump. Schedule at least daily backups, monitor nonzero exits, retain an encrypted off-host copy, and select longer retention to suit recovery requirements. No schedule/off-host storage was configured in this task.

Restore only into a newly created isolated empty database: set `RESTORE_DATABASE_URL` in a protected environment and run `node scripts/deployment-restore.mjs /secure/archive.dump --confirm-empty-target=<exact_database_name>`. This requires explicit target confirmation, refuses nonempty targets, and uses a single pg_restore transaction with exit-on-error. It restores data/schema/history but excludes owner/ACL restoration; run the migration command with the new target URLs to verify checksums and restore DML grants. Verify report contents, migration ledger, representative counts and health before switching any traffic. PostgreSQL 16 client binaries are included in the separate migration image, never the runtime.

Reproduce the actual isolated drill with `node scripts/deployment-validate.mjs`: it creates its own randomly named container/network/databases and credentials, uses only loopback-mapped Postgres, exercises clean and older history, preserved fixture data, failed migration rollback, checksum/untracked-schema refusal, role restrictions, pg_dump/restore and nonempty-restore refusal, and removes the containers/anonymous volume/network/archives in finally. It never consumes a caller's DATABASE_URL. Add `--image=rosharan-deployment-validation:runtime` after building that local image to exercise the non-root read-only server on assigned port 4501, fallback rejection, subpath health and outage behavior.

## JWT and Basic Auth rotation

Generate a fresh >=32-byte random JWT key in the deployment secret store. Stop all application instances, replace ONLY JWT_SECRET, restart with the new configuration, and verify a fresh login plus rejection of a previously signed token. Existing sessions become invalid immediately; there is deliberately no old-key grace period. Never rotate by rerunning the full environment generator against a live database. If the fallback or previous secret was exposed, do not roll back to it. Basic Auth rotation is separate: generate a new htpasswd credential, replace/reload the Traefik usersfile secret, verify the new credential works and the former one fails. No live rotation was attempted here.

## Container and image scan

The builder retains build-time icon tooling and npm; runtime copies only dist, production dependencies and the startup/probe helpers. Final stages remove npm/npx/yarn/corepack and their bundled dependency trees because every command invokes Node directly. All stages use supported Alpine OpenSSL package upgrades, verified here from 3.5.7-r0 to 3.5.9-r0; this addresses stale locally cached Node layers. Rebuild against current supported package repositories before release. Runtime contains no source tree, Drizzle migrations/config/CLI, astro-icon, git metadata or root .env. `.dockerignore` excludes root/nested environment files, key files, npm/netrc credentials, htpasswd, secrets directories, caches, backups and local artifacts before COPY.

Run `sh scripts/deployment-scan.sh <local-image> <report.json>` before release. It scans an exported archive without mounting the Docker socket and rejects HIGH/CRITICAL vulnerabilities. The pinned scanner digest used here is `aquasec/trivy@sha256:af6acf9a6b85dfe389a1941505c0ce9efef52a4719635e1a962f022a3d855daa` (Trivy 0.75); vulnerability database updates remain live. The baseline-lock image scan executed successfully but found **27 HIGH / 2 CRITICAL** entries, including Astro/Node adapter, tar/devalue/transitives and two OpenSSL base entries; raw evidence is `/tmp/rosharan-deployment-trivy.json`. Do not treat this scan execution as a clean release gate; package remediation belongs to the dependencies worker, and refreshed base layers/combined dependencies require a new build and scan.

## Exact validation evidence

- `python3 /tmp/rosharan-orca-wave1/run-check.py --cwd "$PWD" -- npm ci --include=dev --no-fund --no-audit`: exit 0, 458 host packages installed; no package files changed.
- `node --import tsx --test tests/deployment/secrets.test.ts`: baseline 3 pass / 15 fail; after fixes 18 pass / 0 fail.
- `node --import tsx --test tests/deployment/operations.test.ts`: new backup/restore regressions initially failed for absent tools, then 3 pass / 0 fail.
- `python3 /tmp/rosharan-orca-wave1/run-check.py --cwd "$PWD" -- npx astro check`: initial two test typing errors fixed; repeat exit 0, 0 errors / 0 warnings / 26 existing hints.
- `node scripts/deployment-validate.mjs`: exit 0, clean/older/repeat committed migrations, DML-only role, failed-SQL rollback, checksum/untracked refusal and actual pg_dump/empty-target pg_restore data/history round trip all passed. The dependency worker independently verified the repaired history against disposable Postgres16.
- `python3 /tmp/rosharan-orca-wave1/run-check.py --cwd "$PWD" -- docker build --target runtime -t rosharan-deployment-validation:runtime .`: exit 0; npm ci/prune and production Astro build passed without build secrets. Existing missing src/icons warning is non-fatal.
- Runtime inspection: UID1000; `.env`, `.git`, migrations, drizzle-kit, astro-icon and migration scripts absent.
- Container outage drill initially exposed an unhandled idle pg pool error; fixed with a sanitized pool error listener. The final outage drill passed: the live server returns a generic 503 and stays running after the disposable database stops.

## Changed files and limitations

Owned changes: `src/lib/jwt.ts`, `src/lib/db.ts`, `src/pages/api/health.ts`, `Dockerfile`, `compose.yml`, `compose.prod.yml`, `.dockerignore`, `.env.example`, `scripts/generate-env.mjs`, `scripts/deployment-*`, `tests/deployment/*`, this report and the deployment plan. Explicitly expanded ownership: `drizzle/0001_adorable_malice.sql`. No package/schema/source UI/shared API edits.

Production DB adoption, administrator provisioning, credential rotation, Traefik secret mounting, backup scheduling/off-host retention, full production load sizing, and dependency/base vulnerability remediation remain operator/coordinator tasks. This drill uses small fixtures, not production-sized data or a live restore. Container health does not independently prove every schema object is correct; successful migration plus checksum/precondition checks provide the deployment gate. Docker marks health failures but does not automatically restart an unhealthy running process; hosting monitoring must react.

- Final host suite: `DEPLOYMENT_RUN_DOCKER_TESTS=1 node --import tsx --test tests/deployment/*.test.ts`: 25 pass / 0 fail / 0 skipped, including actual synthetic-secret Docker COPY exclusions and disposable database integration.
- `docker build --target migration -t rosharan-deployment-validation:migration .` under the wave check limiter: exit 0; PostgreSQL16 client tools available separately from runtime.
- `node scripts/deployment-validate.mjs --image=rosharan-deployment-validation:runtime --migration-image=rosharan-deployment-validation:migration`: exit 0; restricted one-shot migration image, non-root read-only runtime, fallback/admin-role startup rejection, subpath health HTTP200, and DB outage HTTP503 passed; all disposable containers/networks/anonymous volumes were removed.
- `sh scripts/deployment-scan.sh rosharan-deployment-validation:runtime /tmp/rosharan-deployment-trivy-final.json`: scanner execution succeeded and deliberately returned exit 1 for the 27 HIGH / 2 CRITICAL findings before the OS/package-manager hardening. Final rescan result is recorded below; combined updated dependency scan remains coordinator-owned.

## Final patched-image evidence

Final runtime image: `sha256:521e47b1af6cfb1fb7e44a064edc519295b035198b6c17f19ee6c492654bd86d`; separate migration image: `sha256:71e93565d10997f22accb2bfbbf106a71933a9486edf838282e917c80ddd9222`. Both final targets built successfully under the wave limiter, and the full disposable container drill was rerun against these exact tags and passed, including admin-role/fallback rejection and outage survival. The final source Astro check again reports 0 errors / 0 warnings / 26 existing hints. All 25 tests pass with Docker integration enabled, including npm credential exclusions from COPY. No background Astro dev server was started; every runtime/database container and validation network was stopped/removed.

`sh scripts/deployment-scan.sh rosharan-deployment-validation:runtime /tmp/rosharan-deployment-trivy-patched.json` completed scanning and returned the intended release-gate exit 1 for **12 HIGH / 1 CRITICAL application dependency findings**. Alpine has **0 HIGH / 0 CRITICAL** findings after the supported OpenSSL update; the remaining packages are the baseline Astro/adapter, devalue, http-cache-semantics, js-yaml, nanoid, sharp and source-map-js. The coordinator has updated dependencies on the integration branch and will build/rescan the combined image; this worker did not copy or modify package files.

Issue accounting: #6 is resolved within source/config/documentation scope (fail-closed production startup, encoded complete URL, rejected fallback tokens, restrictive generation, Basic Auth secret removal and rotation procedures). #41 is resolved within source/deployment/documentation scope (repaired committed history, clean and older tracked schema upgrades, explicit deployment gate/DDL separation, tested rollback and actual isolated backup/restore, retention/adoption/recovery procedure). #42 is partially resolved: non-root minimal runtime, secret-free context, health/resource hardening and functioning scan gate are complete, but the combined dependency image must satisfy the vulnerability policy before closure. Live secret replacement, production legacy adoption, scheduling and a production-scale restore remain unperformed operator actions. The existing runtime migration API `/api/war/init-db` is incompatible with restricted runtime credentials/absent migration files; no UI caller was found and the coordinator was notified to reconcile it with the authorization stream.

Exact changed files:

- `.dockerignore`
- `.env.example`
- `Dockerfile`
- `compose.prod.yml`
- `compose.yml`
- `docs/superpowers/plans/2026-10-13-deployment.md`
- `docs/superpowers/progress/2026-10-13-deployment.md`
- `drizzle/0001_adorable_malice.sql`
- `scripts/deployment-backup.mjs`
- `scripts/deployment-config.mjs`
- `scripts/deployment-db-role.mjs`
- `scripts/deployment-fingerprint.mjs`
- `scripts/deployment-healthcheck.mjs`
- `scripts/deployment-init-db.sh`
- `scripts/deployment-migrate.mjs`
- `scripts/deployment-pg-tools.mjs`
- `scripts/deployment-restore.mjs`
- `scripts/deployment-scan.sh`
- `scripts/deployment-start.mjs`
- `scripts/deployment-validate.mjs`
- `scripts/generate-env.mjs`
- `src/lib/db.ts`
- `src/lib/jwt.ts`
- `src/pages/api/health.ts`
- `tests/deployment/compose.test.ts`
- `tests/deployment/context.test.ts`
- `tests/deployment/disposable.test.ts`
- `tests/deployment/operations.test.ts`
- `tests/deployment/secrets.test.ts`

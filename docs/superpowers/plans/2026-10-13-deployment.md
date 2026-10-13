# Deployment hardening implementation plan

**Goal:** Fail closed on production configuration, separate migrations from the runtime, and provide isolated recovery validation for issues #6, #41 and #42.

**Architecture:** Shared `scripts/deployment-config.mjs` validates secrets and encoded PostgreSQL URLs without exposing their values. A startup wrapper validates before loading the Astro server; a separate migration image/command receives DDL credentials. Compose waits for healthy Postgres and completed migrations; the application receives only runtime credentials.

**Constraints:** Existing JWT signatures remain unchanged. No production connections, .env edits, schema/migration edits, package edits, pushes, or deployments. Disposable Docker databases and dummy secrets only. Heavy checks use the wave semaphore.

**Root causes:** JWT silently falls back; DB URL lacks validation; Compose embeds secrets and runs push; image copies all dependencies as root; forced environment regeneration preserves an existing permissive mode. Committed migration 0001 is invalid and needs the coordinator's schema ownership resolution.

- [x] Add subprocess regressions for production JWT/DB validation and old-token rejection, plus restrictive generator overwrite checks; observe baseline failures.
- [x] Implement shared validation, production module checks, encoded generator output with separate runtime credentials, and pre-listen startup wrapper.
- [x] Add one-shot committed-history migration with runtime role checks/grants, Postgres bootstrap, and separate migration Compose service/stage; remove automatic generate/push from development startup.
- [x] Harden Docker context/runtime and add database-aware health endpoint/probes, readiness gates and resource limits.
- [x] Add backup/restore and disposable validation scripts, documenting retention, rollback, JWT rotation and the migration blocker.
- [x] Run regression suite, Compose configuration, Astro check/build, disposable migration/backup drill and container/scan checks where available; record exact evidence and gaps, commit owned files, report once.

**Review focus:** URI-sensitive passwords, missing/placeholder production values, old JWT fallback, backup failure cleanup, runtime DDL prohibition, committed-history failure preventing traffic, non-root image and secret-free build context. Official references consulted: [Astro routing](https://docs.astro.build/en/guides/routing/), [Astro endpoints](https://docs.astro.build/en/guides/endpoints/), [Drizzle migrations](https://orm.drizzle.team/docs/migrations), [Compose readiness](https://docs.docker.com/compose/how-tos/startup-order/), [Docker build practices](https://docs.docker.com/build/building/best-practices/).

Coordinator expanded migration ownership and approved supported Alpine OpenSSL patches. Repaired 0001 and validated clean/older/data-preserving upgrades plus rollback and restore. Vulnerability scanning runs, but the baseline-lock release gate remains red pending the combined dependency image scan; see the progress report for exact findings.

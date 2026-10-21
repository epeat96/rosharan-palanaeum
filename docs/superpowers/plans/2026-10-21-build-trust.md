# Build trust design and implementation checklist

Base: `13519c71ee07f1a414746042faf461d87af26904`. Scope: #58, #60, #40; approved audit completion plan and original contracts govern this work.

- [ ] #58: Git and Docker exclude `.env*` at every depth except exact `.env.example`; synthetic temporary repositories prove Git behavior and a disposable Docker context proves actual COPY behavior. Never open or alter existing credential files.
- [ ] #58: CI scans tracked repository/history using a pinned secret scanner, redacts findings, retains safe reports, and tests new synthetic secrets and scanner failure behavior.
- [ ] #60: Resolve Actions commit IDs and image manifest digests from upstream repositories/registries; record provenance of pins and enable weekly automated Docker/Actions updates.
- [ ] #60: Build runtime and migration OCI release artifacts independently; retain archive identity, BuildKit provenance, SBOM, vulnerability JSON, and explicit HIGH/CRITICAL policy results even when policy fails.
- [ ] #60: No active exceptions by default; exceptions require exact image/CVE/package, rationale, owner and expiry within 30 days. Invalid/expired/stale exceptions fail closed. Production npm audit remains moderate-or-higher without bypass.
- [ ] #40: Preserve clean install/check/build and disposable root/subpath Postgres/browser CI; continuously execute pure chain bonus/rank floor/empty/accolade fixtures and existing authorization/duplicate import/failed payout/stale revision regressions.
- [ ] #40: Enable transaction regressions using isolated containers with fixed dummy credentials, without using ambient DATABASE_URL. Request image-build resources before heavy validation.
- [ ] Integrate sessions CREDENTIAL_ENCRYPTION_KEY and jobs lifecycle only after owners supply their interfaces; do not edit application modules/schema/dependencies or coordinator README.
- [ ] Validate focused tests, actual workflow syntax/runtime support, and granted image scans; report exact evidence, unexecuted checks and operator risks; commit owned code/tests/report and report base/head.

Design: minimal Node test helpers and repository scripts; immutable upstream actions/containers with Renovate digest updates plus Dependabot actions/npm updates. Release outputs use OCI archives so provenance remains attached without publishing; scanning consumes archives without Docker socket access. Policy reads complete JSON (no scanner ignore list), ensuring expiring exceptions remain visible and auditable.

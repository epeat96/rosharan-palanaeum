# Actions budget simplification completion report

Base: `b802e4dce6798cc78422e48fa83723bd58d6b65c`. Branch: `epeat96/actions-budget-simplification`. Final head SHA is supplied in the worker completion message after committing this report.

Implemented default-off boolean `include_image_archives` for manual release-security runs. Automatic runs and ordinary manual runs upload six explicit JSON reports per target for seven days; explicit manual true additionally uploads only `image.tar` in separate one-day artifacts. Secret scan and build-input update reports also retain seven days. Event/ref/workflow concurrency cancels superseded automatic runs while uniquely isolating manual run IDs, including pending runs.

All release build/identity/provenance/SBOM/vulnerability/policy and secret checks remain, with `always()` report capture and fail-closed jobs. CI, dependency audit, app/schema/dependencies and existing action/container pins are unchanged. README documents operation, included-usage/no-paid-allowance policy, billing limitations and the coordinator-owned cleanup decision for the audited 106 archives/12.96 GiB; this work deletes no live artifacts.

## Reproduction and results

Prerequisite: `npm ci --include=dev --no-fund --no-audit` (exit 0; no lockfile changes). Local Node: v24.15.0; workflows retain Node 22.

1. **RED:** `node --test tests/ci/artifact-policy.test.mjs` before workflow edits: 7 tests, 1 pass, 6 expected failures (missing input/concurrency, unsafe directory upload, missing opt-in upload, old retention), exit 1.
2. **GREEN:** same command after workflow edits: 7 tests, 7 pass, 0 fail/skip, exit 0.
3. **Focused final regressions:**

   ```sh
   node --import tsx --test --test-skip-pattern 'retained complete runtime' \
     tests/ci/artifact-policy.test.mjs tests/ci/runner.test.ts tests/ci/database-safety.test.ts \
     tests/build-trust/policy.test.mjs tests/build-trust/provenance.test.mjs \
     tests/build-trust/secret-scan.test.mjs tests/build-trust/scanner-permissions.test.mjs
   ```

   36 tests, **33 pass, 0 fail, 3 skip**, exit 0. The three skips require opt-in Docker scanner execution. The retained real-report test is explicitly excluded; synthetic OCI hashes/attestations, scan/policy failures, scanner faults and CI discovery/database safety execute locally. A preliminary negative-lookahead name filter unexpectedly also ran the existing archived-report test (37 tests, 34 pass, 3 skip); the command above corrects that selection and is the final reproducible result.

4. **Actions semantics:** `actionlint .github/workflows/*.yml` with **actionlint 1.7.12**: all four workflows, no diagnostics, exit 0. Downloaded official darwin/arm64 release and verified the published SHA-256 checksum `aba9ced2dee8d27fecca3dc7feb1a7f9a52caefa1eb46f3271ea66b6e0e6953f`; binary used locally at `/tmp/actions-budget-tools/actionlint`. No shell scripts changed.
5. **Whitespace:** `git diff --check`: exit 0.

The new tests parse actual YAML using the existing lockfile's `yaml` package (no dependency change). They evaluate the workflow's small boolean/property expression subset over automatic/default/false/true/manual and success/failure fixtures, expand explicit paths against synthetic files, verify partial failure-report selection, and exercise concurrency group collisions. This is focused local contract coverage, not a hosted Actions emulator.

## Remaining work and risk

- Coordinator owns independent review, hosted full CI/release-security validation, integration and any live artifact cleanup. No push, PR, merge, billing mutation, dev server or application/Docker build was performed here.
- Runtime export reuse is deferred with coordinator agreement: the current attested OCI export and Docker-loaded smoke image need a separate narrow Docker identity/provenance/smoke validation before replacing the cached second export.
- Seven-day reports and one-day opt-in images apply to new artifacts only. Existing retained artifacts still require expiration or operator cleanup; aggregate GitHub account usage/billing cannot be guaranteed by repository code.

Official references consulted: [workflow inputs and boolean types](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-syntax#onworkflow_dispatchinputs), [concurrency isolation/cancellation](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency), [pinned upload action inputs](https://github.com/actions/upload-artifact/blob/b7c566a772e6b6bfb58ed0dc250532a479d7789f/action.yml), [non-retroactive retention](https://docs.github.com/en/organizations/managing-organization-settings/configuring-the-retention-period-for-github-actions-artifacts-and-logs-in-your-organization).

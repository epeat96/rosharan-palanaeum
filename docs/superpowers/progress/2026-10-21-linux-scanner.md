# Linux scanner execution boundary

Base: `50161f26f84126d849d4d77756e7377617b08d13`. Scope: scanner execution permissions only; no application builds, image vulnerability scans, real credentials, user databases, or publication.

## Gitleaks

- GitHub workflow `39646137111`, job `119382090795`: the first clean synthetic scan failed with the existing value-free execution error; both failure guards passed.
- The immutable pinned image runs as root. Its existing root Git configuration trusts all directories; no new Git trust setting was added. A Linux synthetic repository owned by UID 1001 scanned successfully when reports were root-owned, disproving dubious ownership as the reproduced cause.
- With the Linux reports directory also owned by UID 1001 and mode 0755, root with all capabilities dropped exited 1 with category `permission-denied`. Dropping DAC override prevents root from writing runner-owned mounts; Desktop bind ownership translation masked this locally.
- Fix: run the scanner as the invoking host UID:GID, which owns both the freshly cloned committed-object fixture and reports. The immutable image, network isolation, capability drop, read-only root/repository, absence of socket/checkout mounts, HEAD ancestry, full committed history, finding thresholds, baseline and value-free failure handling remain unchanged.
- Added a real pinned-container regression using a disposable Linux named volume. It captures the production command and maps only fixture paths and the invoking UID:GID to synthetic UID:GID 1001:1001; no scanner behavior is mocked. Only fixture initialization receives CHOWN; the scanner retains all original restrictions.
- RED: `SECRET_SCAN_DOCKER=1 node --test --test-name-pattern='Linux runner-owned' tests/build-trust/secret-scan.test.mjs` failed with scanner exit 1 before the fix. GREEN: `SECRET_SCAN_DOCKER=1 node --test tests/build-trust/secret-scan.test.mjs` passed 4/4, including all three existing cases and the ownership regression; no skips.
- All synthetic containers use `--rm`; the test removes its named volume and temporary source/capture directories in `finally`. Diagnostics retained here contain only controlled exit codes/categories.

## Trivy

- The coordinator expanded ownership to `scripts/release-image.mjs` and a focused build-trust regression after workflow `39646137111`, jobs `119382091455` / `119382091561`, built OCI images successfully but failed to create Trivy's database cache with a permission error.
- The pinned Trivy image also defaults to root. The original cache bind mount was the runner-owned directory at `/root/.cache/`; all capabilities were dropped. Synthetic Linux UID 1001 cache ownership reproduced category `permission-denied` while opening Trivy's scan cache.
- Fix: run Trivy with the host UID:GID, mount the owned cache at `/cache`, and explicitly select `--cache-dir /cache`. This also avoids traversing root's private home as a nonroot user. Image input remains read-only; network behavior, pinned image, complete vulnerability inventory, provenance binding, policy thresholds and exceptions are unchanged.
- `tests/build-trust/scanner-permissions.test.mjs` executes the real release script through a synthetic buildx adapter with a correctly hashed OCI/provenance fixture, captures the emitted scan command, and replays it against a disposable Linux volume owned by UID 1001. Only the test changes the scanner to `secret`, disables networking and supplies a missing synthetic archive, so Trivy can initialize its real scan-cache database without downloading a vulnerability DB or inspecting an image. Production retains `--scanners vuln` and both complete report formats.
- RED: `SECRET_SCAN_DOCKER=1 node --test tests/build-trust/scanner-permissions.test.mjs` failed at the controlled cache-permission assertion with the original production command. GREEN after the fix reached category `input-missing` (exit 1 as required), with no permission category, and confirmed a real `fanal/fanal.db` owned by the synthetic runner. A first cache-file verification also needed the synthetic UID because root without DAC override cannot traverse Trivy's private cache directory; the final assertion uses that UID.
- Final focused verification: `SECRET_SCAN_DOCKER=1 node --test tests/build-trust/*.test.mjs` passed 24/24, no skips or failures, covering both real-container regressions, original three secret cases, policy, provenance, immutable inputs, ignore behavior and generator checks. No full application/CI suite or build was run under this narrow task.
- Both new tests clean up their disposable named volumes and host fixture directories in `finally`; no daemon sockets are mounted, no diagnostic text or credential values are retained.

## Commits and limits

`f75a0fbd35fc21adb86911f5b05ea72493084789` contains the Gitleaks UID fix, its RED/GREEN regression, and the initial report; it was sent promptly to the parent and integrator. The follow-up commit contains the Trivy UID/cache-path fix, its regression, cleanup ordering and this completed report.

The reproduction uses Linux arm64 containers on Docker Desktop, with real Linux volume DAC rather than Desktop bind translation. The original remote Linux amd64 jobs remain the final integration checks; an attempted amd64 pull returned Docker's `cannot overwrite digest` error, so no amd64 success is claimed. The release workflow currently invokes only the secret test file, so the integrator should include the new Trivy regression in its focused validation command; workflow edits remain outside this worker's ownership. Parent narrow review and actual release-image validation remain with the integrator; no push, deployment, issue or external publication was performed.

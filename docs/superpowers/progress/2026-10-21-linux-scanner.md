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

## Limits and follow-up

The reproduction uses Linux arm64 containers on Docker Desktop, with real Linux volume DAC rather than Desktop bind translation. The original remote Linux amd64 job remains the final integration check; an attempted amd64 pull returned Docker's `cannot overwrite digest` error, so no amd64 success is claimed. The coordinator additionally assigned the Trivy cache boundary in `scripts/release-image.mjs`; that investigation continues in a follow-up commit.

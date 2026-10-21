# Independent build-trust review — 2026-10-21

**Verdict: CHANGES_REQUIRED.** Two important validation defects reproduced below; no critical defect established. This is an infrastructure review, not final release approval.

Reviewed base `13519c71ee07f1a414746042faf461d87af26904` through `bbd12ccd397c2008123a500dad87ff98483662bd`, comprising only `70b73ad`, `30b60e9`, `4c08e20`, `9ad5e13`, `0625e57`, `cd9768e`, `bbd12cc`. Sources of acceptance: frozen #58/#60/#40 bodies in `docs/superpowers/specs/2026-10-21-issue-contracts.json`, task brief `docs/superpowers/specs/2026-10-21-tasks/build-trust.md`, approved audit-completion plan, and implementation report `docs/superpowers/progress/2026-10-21-build-trust.md`. Findings refer to the reviewed head's line numbers.

## Important defects

### R1 — Expected OCI identity can borrow unrelated image provenance

Source: `scripts/release-provenance.mjs:13-30`; caller `scripts/release-image.mjs:17`.

The expected metadata digest need only occur among top-level descriptors. The verifier then traverses **all** descriptors and accepts a statement whose subject matches **any** discovered image manifest. Thus an expected nested index containing an unattested image passes when an unrelated sibling index contains another image and its valid attestation. Hashing those descriptors does not establish that the returned provenance belongs to the requested release image. The existing provenance test covers nesting and an absent expected digest, but not this mismatch.

Exact reproduction from repository root (temporary, synthetic OCI archive; no image build):

```sh
node --input-type=module <<'JS'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readProvenance } from './scripts/release-provenance.mjs';
const dir = mkdtempSync(join(tmpdir(), 'independent-provenance-review-'));
try {
  const blob = value => {
    const text = JSON.stringify(value);
    const digest = createHash('sha256').update(text).digest('hex');
    mkdirSync(join(dir, 'blobs/sha256'), { recursive: true });
    writeFileSync(join(dir, 'blobs/sha256', digest), text);
    return { digest: `sha256:${digest}`, size: Buffer.byteLength(text),
      mediaType: 'application/vnd.oci.image.manifest.v1+json' };
  };
  const expectedImage = blob({ schemaVersion: 2,
    annotations: { name: 'expected-unattested-image' }, layers: [] });
  const otherImage = blob({ schemaVersion: 2,
    annotations: { name: 'unrelated-image' }, layers: [] });
  const statement = { _type: 'https://in-toto.io/Statement/v0.1',
    subject: [{ name: 'other', digest: { sha256: otherImage.digest.slice(7) } }],
    predicateType: 'https://slsa.dev/provenance/v0.2',
    predicate: { builder: { id: 'synthetic' } } };
  const attestation = blob({ schemaVersion: 2, layers: [{ ...blob(statement),
    mediaType: 'application/vnd.in-toto+json' }] });
  const index = manifests => ({ ...blob({ schemaVersion: 2, manifests }),
    mediaType: 'application/vnd.oci.image.index.v1+json' });
  const expectedIndex = index([expectedImage]);
  writeFileSync(join(dir, 'index.json'), JSON.stringify({ schemaVersion: 2,
    manifests: [expectedIndex, index([otherImage, attestation])] }));
  const archive = join(dir, 'image.tar');
  execFileSync('tar', ['-cf', archive, 'index.json', 'blobs'], { cwd: dir });
  const result = readProvenance(archive, expectedIndex.digest);
  console.log('accepted unrelated provenance:', result.length === 1);
  console.log('subject matches expected image:',
    result[0].subject[0].digest.sha256 === expectedImage.digest.slice(7));
} finally { rmSync(dir, { recursive: true, force: true }); }
JS
```

Observed: `accepted unrelated provenance: true`, `subject matches expected image: false`. Expected: reject because the selected release image has no bound provenance. Restrict verification to the expected descriptor's reachable subtree (handling a direct manifest and nested indexes), and require provenance for the actual release platform image; add a negative sibling-index regression. This demonstrates a verifier gap, not that the preliminary artifacts contain substituted provenance.

### R2 — Empty/content-free image scan reports produce release approval

Source: `scripts/release-policy.mjs:5,15-17,26`; release gate caller `scripts/release-image.mjs:27-28`.

The policy accepts any `Results` array, including zero entries or entries with no target, class, packages, or vulnerability information. It converts absence of scan coverage into a successful HIGH/CRITICAL policy result. Docker/scanner execution failures already throw, but syntactically valid incomplete scanner output still fails open. The test named “missing or malformed scan results fail closed” omits these cases and explicitly uses an empty result only to test stale exceptions.

Exact reproduction:

```sh
node --input-type=module <<'JS'
import { evaluateScan } from './scripts/release-policy.mjs';
for (const Results of [[], [{}]]) {
  console.log(JSON.stringify(Results),
    evaluateScan({ SchemaVersion: 2, Results }, [], 'runtime').passed);
}
JS
```

Observed: `[] true` and `[{}] true`; the CLI likewise emits a passing policy and exits zero for these inputs. Expected for these Alpine/Node release images: reject missing scan coverage. Validate recognizable container-image metadata and expected populated scan/package coverage, while allowing a genuine complete report with zero vulnerabilities. Add empty/content-free report regressions; retain rejection of scanner failures and missing/malformed JSON. Both real preliminary scans contain OS and language results, so this is not a claim that those particular scans were empty.

## Criteria reviewed and positive evidence

| Area | Sources and assessment |
| --- | --- |
| #58 actual ignore/context behavior | `.gitignore:17-18`, `.dockerignore:8-11`, `tests/build-trust/ignore.test.mjs`, `tests/deployment/context.test.ts`. Temporary Git fixtures exercised root, nested and deeper `.envBU`, `.env.backup`, `.env.local`, `.env.example.backup`; actual scratch COPY/local export excluded credential variants and retained root/nested `.env.example`. Both probes passed. No real checkout environment file was accessed. |
| #58 committed ancestry and safe output | `scripts/scan-secrets.mjs:12-26`. A single-branch, no-local bare clone feeds `git /repo --log-opts=HEAD`; container receives only committed objects and a temporary report directory, no checkout or Docker socket. Network is disabled. Status 0/10 and report cardinality must agree; missing/malformed output fails; diagnostics are suppressed. Reports project only rule/file/line/commit and reviewed-synthetic status. Actual pinned Gitleaks fixture passed: clean ancestry, unrelated secret-bearing branch excluded, new synthetic secret blocked, deletion still blocked historical exposure, and secret absent from retained report. |
| Exact secret exceptions | `.github/secret-scan-baseline.json`, scanner line 23. Equality is rule + file + line + full commit, with an explicit review reason; no broad test-directory/value exclusion. Inline scanner allow comments are disabled. Commit-changing integration requires a fresh exact-fingerprint review, as the owner correctly states. |
| #60 immutable inputs and updates | All workflow Actions use full commit SHAs; Dockerfile/Compose/Postgres fixtures and `.github/build-inputs.json` use SHA256 digests. Weekly `build-input-updates.yml` runs `scripts/update-build-inputs.mjs`, resolves upstream tags/registry digests, and uploads a patch/identity report for human review under read-only permissions. Dependabot remains; optional Renovate disables automerge. Independent immutable-reference tests passed. Official pinned Action metadata was fetched and all four declare Node 24; links below. This review did not rerun the entire live registry updater. |
| Workflow permissions / PR safety | All workflows declare only `contents: read`; PR code runs on `pull_request`, with no `pull_request_target`, secret expressions, arbitrary recipient, publish/login, or write token. New release/update jobs disable checkout credential persistence. Existing CI checkouts retain their preexisting default; their token remains read-only. CI DB/JWT values are disposable and session encryption is freshly generated per job. No new privileged PR-to-release workflow chain was found. |
| #60 runtime AND migration evidence | `release-security.yml:33-63` has a two-target matrix and always-uploaded 14-day artifacts; `release-image.mjs` checks clean source, records source/image/archive identity, emits max provenance, CycloneDX SBOM, complete vulnerability JSON, and enforcing policy. R1/R2 limit the verifier/policy assurance. Read-only ZIP inspection independently matched all 12 evidence-file hashes and the ZIP hash to `build-trust-evidence/summary.json`; both provenance VCS revisions match their own identity sources. Runtime SBOM has 332 components; migration 340; both scans have OS and language package results. These are preliminary images at **different source commits**, before final zlib/integration changes, not final-source approval. |
| Threshold and exception expiry | `release-policy.mjs:9-25`, `.github/image-security-exceptions.json`, policy tests. HIGH/CRITICAL blocks regardless of fixed-version presence. Empty active exception list. Exceptions require exact runtime/migration + CVE + package, owner/reason, valid UTC dates, no future creation, positive lifetime of at most 30 days, unexpired expiry; unused relevant exceptions fail. Production `npm audit --omit=dev --audit-level=moderate` remains a separate unchanged gate. Focused policy tests passed, subject to R2. |
| #40 continuous clean install/base paths/DB | `ci.yml:31-37,46,75-83`, `tests/helpers/dependencies-integration.ts:5-20`, `tests/helpers/dependencies-database.ts`, `tests/ci/migrations.test.ts`, `tests/db-transactions/disposable-postgres.ts`. Clean npm install/check/default tests/build remain; integration matrix retains `/` and `/palanaeum/`. DB launcher validates fixed local disposable credentials, applies committed migrations first, then runs real jobs/shared-budget/runtime/payout contracts serially. Transaction tests use their own loopback ephemeral container and committed migration journal, not ambient DATABASE_URL. No enabling flag was removed from CI. Combined execution requires other owners' absent files/migrations and remains a coordinator gate. |
| #40 metrics/auth/import/payout regressions | `tests/build-trust/metrics.test.ts` covers chain-group isolation, floor/tier edges, empty finite metrics and accolades. Auth fixture uses session cipher/service/JWT with synthetic unit persistence/authority; browser fixture uses real PostgreSQL sessions. `tests/helpers/session-fixture.ts:15-16` mocks shared admission only when the unit fixture is installed; database fixture does not install it, and spawned browser preloads only bounded synthetic upstream responses. Existing local concurrency assertions (`tests/upstream/baseline.test.ts`, owner/key/session limits) remain. The old report SQL-shape assertions were replaced by signed-snapshot route contracts; real payout concurrency remains enabled in the DB launcher, but its adapted reports-owner version and real shared-quota suites are absent here, so their final preservation is **not independently verified**. Transaction faults now target the real insert/transaction boundary through `createImportHandler`, without pretending the async enqueue route is synchronous. |
| Worker runtime wiring / key separation | `compose.prod.yml:43-80`, `compose.yml`, generator and Compose tests. Worker runs the bundled real runner, restart unless-stopped, 10-second DB/heartbeat health mode, 45-second drain, shared runtime DB and independently generated session key plus rotation keys. Production worker has no proxy labels/ports or migration credentials, reduced capabilities/read-only root and separate egress. Synthetic rendered production/development Compose checks and generator independence/mode check passed. Shared-quota implementation and actual health/recovery require imports/session integration; the `single-instance` setting alone does not prove cross-process quotas. |

## Commands and results from this review

- `node --test tests/build-trust/ignore.test.mjs tests/build-trust/policy.test.mjs tests/build-trust/provenance.test.mjs tests/build-trust/secret-scan.test.mjs tests/build-trust/generator.test.mjs tests/build-trust/update-inputs.test.mjs`: **10 passed, 0 failed, 1 opt-in scanner skipped**.
- `DEPLOYMENT_RUN_DOCKER_TESTS=1 node --experimental-strip-types --test tests/deployment/context.test.ts tests/deployment/compose.test.ts`: **3 passed, 0 failed, 0 skipped**; actual scratch build/export only, no heavy image builds.
- `SECRET_SCAN_DOCKER=1 node --test --test-name-pattern='pinned scanner catches' tests/build-trust/secret-scan.test.mjs`: **1 passed, 0 failed** using the already-cached pinned scanner. This fills the opt-in actual-engine gap above without scanning developer files.
- R1 and R2 independent synthetic negative probes: reproduced incorrect acceptance as documented. No product fixes were made.
- Preliminary evidence ZIP SHA256, all 12 JSON hashes, provenance source equality, SBOM component counts and scan classes: independently checked with Python standard library, no image extraction/build/scan.
- `git diff --check`: clean before report creation; report-only diff is checked again before commit. Review runtime: Node `v24.15.0`, Docker `29.8.2`; remote CI uses Node 22, not claimed executed here.

## Primary upstream verification

The exact pinned upstream metadata exists and declares `node24`: [checkout](https://raw.githubusercontent.com/actions/checkout/3d3c42e5aac5ba805825da76410c181273ba90b1/action.yml), [setup-node](https://raw.githubusercontent.com/actions/setup-node/949feb2413d6458794dcd2491c4babbbce0c15c1/action.yml), [upload-artifact](https://raw.githubusercontent.com/actions/upload-artifact/b7c566a772e6b6bfb58ed0dc250532a479d7789f/action.yml), [setup-buildx](https://raw.githubusercontent.com/docker/setup-buildx-action/f87e5991a6d7451dcb8d9637bfbc97413f497069/action.yml). No secondary sources used.

## Limitations and remaining gates

No heavy runtime/migration image builds, full suites, install, developer DB, live external game requests/recipients, deployment, push, issue changes, nested workers or GUI actions were performed. Existing user environment/backup/key material was never read, copied, staged, changed or deleted. Temporary fixtures were cleaned. Only this report is committed.

The owned-only worktree lacks the other tracks' session/report/shared-budget/worker modules and their final migrations. Their absence is an explicit integration dependency, not reported as a new build-trust defect. I inspected enabled tests and boundaries but did not claim to execute combined auth/import/payout/metrics/browser suites or actual worker/shared-quota lifecycle. Owner-reported private-composition passes are useful context, not independent review evidence.

Coordinator must obtain fixes/re-review for R1/R2; consolidate migrations; verify the adapted report/payout concurrency tests, real shared quotas and actual worker lifecycle remain enabled; run combined clean-install/check/tests/root/subpath browser gates; and produce both final release images/SBOMs/scans/provenance for the final combined source. Recheck the zlib update and every source/image/archive binding then. Rescan final committed ancestry and review only exact changed synthetic fingerprints after cherry-picks. Neither preliminary scan approvals nor this review authorize release or issue closure.

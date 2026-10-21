# Build-trust review round 1 fixes

Source: `bbd12ccd397c2008123a500dad87ff98483662bd` (clean starting worktree).
Independent review: `5617257d9fd14c4fea215a8d099b0c59d078471f:docs/superpowers/progress/2026-10-21-build-trust-review.md`.
Task `task_e392c7beb9cd`, dispatch `ctx_34ff0f648f04`.

Implementation checklist recorded before product edits:

- [x] Reproduce R1 with separately hashed expected and sibling nested OCI indexes; reject missing coverage of the selected graph and retain valid nested/direct-manifest controls.
- [x] Reproduce R2 through API and CLI; require recognizable Alpine container metadata and populated OS/Node package coverage, while accepting complete zero-findings reports.
- [x] Preserve exact subject/blob hashes, HIGH/CRITICAL thresholds and strict exceptions; retain policy failure evidence.
- [x] Run only focused offline tests and record red/green commands and limitations; the delivery commit contains this report and the four owned source/test files, with its exact head sent through Orca to the coordinator and integrator.

No workflows, Dockerfiles, immutable inputs, source-cleanliness gates, shared fixtures, dependencies, environment files or credentials are in this fix's edit scope. Final combined images and release evidence belong to integrator `ctx_33758696b70d`; independent scoped re-review follows.

## Changes and acceptance

R1 root cause was traversal of every layout root after merely checking membership of the expected digest. The reader now traverses the selected expected index's reachable graph, validates the same SHA256-addressed blobs, returns only statements matching that graph's image subjects, and requires bound provenance for every selected image manifest. A direct expected image may obtain its matching attestation from sibling proof containers while its subject set remains fixed. Regressions cover an unattested expected index beside an attested unrelated index, foreign-proof exclusion, several nested index levels, partial multi-image coverage, direct-image binding and image/statement hash tampering. Existing missing-identity and nested-index controls remain.

R2 root cause was treating absent `Vulnerabilities` as zero findings without establishing scan coverage. Schema v2 now additionally requires a container artifact name/type, SHA256 image identity, identifiable Alpine OS metadata, populated result targets/classes/types and package inventories (nonempty package names and versions), including both Alpine OS and Node package results. Vulnerability arrays may be omitted or empty after coverage is established; malformed entries fail closed. Successful policy evidence includes image/OS identity and per-result package counts; the CLI exits 1 and overwrites its policy output with `passed:false` and a safe reason on invalid/incomplete input. Existing HIGH/CRITICAL thresholds and exact image/CVE/package, owner/reason, expiry and unused-exception rejection remain exercised.

## Red and green evidence

Before either product file changed, added independent-shaped adversarial regressions and upgraded the old policy fixtures to complete scan-shaped data, then ran:

```sh
node --test tests/build-trust/provenance.test.mjs tests/build-trust/policy.test.mjs
```

**RED: exit 1, 7 passed / 9 failed.** Expected failures: empty/content-free reports; missing container/package coverage; new coverage evidence; malformed finding diagnostics; actual policy CLI incorrectly exiting zero; unattested expected nested index borrowing sibling proof; foreign proofs returned for selected nested graph; partial multi-image coverage accepted; direct-image selection returning unrelated proof. Both reviewer reproductions failed for incorrect acceptance, with no production edits present.

The same command after the minimal fixes: **GREEN: exit 0, 16 passed / 0 failed / 0 skipped.** This includes actual CLI execution against temporary JSON files, legitimate complete zero-findings reports with omitted and empty finding arrays for runtime/migration, and both retained complete Trivy reports read from the committed preliminary evidence ZIP. No scanner, image build, DB or real network was used. `node --check scripts/release-policy.mjs`, `node --check scripts/release-provenance.mjs` and `git diff --check` also exit 0.

Additional read-only compatibility verification (exit 0 for both images):

```sh
node --input-type=module <<'JS'
import assert from 'node:assert/strict';
import {readProvenance} from './scripts/release-provenance.mjs';
import {readFileSync,createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
const summary=JSON.parse(readFileSync('docs/superpowers/progress/build-trust-evidence/summary.json','utf8'));
for(const image of ['runtime','migration']){
 const {identity,localOciArchive}=summary.images[image];
 const hash=createHash('sha256');for await(const chunk of createReadStream(localOciArchive))hash.update(chunk);
 assert.equal(hash.digest('hex'),identity.archiveSha256);
 const proof=readProvenance(localOciArchive,identity.imageDigest);
 assert.equal(proof.length,1);
 assert.equal(proof[0].predicate.runDetails.metadata.buildkit_metadata.vcs.revision,identity.source);
 assert.deepEqual(proof,JSON.parse(readFileSync(localOciArchive.replace('image.tar','provenance.json'),'utf8')));
 console.log(`${image}: archive SHA256, exact image digest, retained provenance and source ${identity.source} verified`);
}
JS
```

This preserves exact preliminary artifact/source binding: runtime source `bf582d38bb9711a591ee60b8c2981d0c5c2902eb`, image `sha256:76df3896e7d2ceb47b476439652194cf0520a9fa6acc3e65a993243965a45eca`, archive SHA256 `9c91f52908a0f464535821aabddc42327e21737e38d1e32455155e09d24b3612`; migration source `f4c17a616befb6fcff3f23438a6f298dba8c2a01`, image `sha256:cdee9890bf4d4f727e93e812d4501d68a4fa2ec56192c9c6103c440836a37260`, archive SHA256 `264bd3573d3cfd9ec4eadd9775adee19497421d6afec90b7af2e0a376f7bca2b`. Both proof arrays are structurally identical to their retained JSON originals, including VCS revisions; this does not assert those old sources are the final combined source.

## Limitations and remaining gates

Only the two scripts, their focused tests and this report changed. No full suites, new image builds/scans, live network, nested agents, dependency installs, user environment/key/DB access, workflow/Dockerfile/fixture changes, push, issue mutation or deployment occurred. Temporary adversarial archives and CLI files are cleaned by the tests. The scan coverage contract intentionally targets the current Alpine/Node runtime and migration images; changing their OS/package ecosystem requires an explicit corresponding policy change. Report content alone cannot independently authenticate the scanner or establish that every installed package was enumerated.

The integrator must apply the committed fix before final combined-source image generation and retain that clean source's identity, OCI hashes/provenance, complete SBOM/Trivy output and enforcing policy evidence for both targets. Immutable inputs and the existing committed-clean-source gate are unchanged. Independent scoped re-review, combined suites and final image/source verification remain coordinator/integrator gates; this fix does not approve release or close issues.

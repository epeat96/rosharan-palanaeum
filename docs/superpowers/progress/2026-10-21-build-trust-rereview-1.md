# Independent build-trust scoped re-review — round 1

**Verdict: CLEAR for R1 and R2.** No remaining in-scope defect established. This is a scoped fix review, not final combined-source release approval.

## Exact source and scope

Reviewed head `c68abf3fe77d2d1d99ec9f3b6c3c17487359e120` against base `bbd12ccd397c2008123a500dad87ff98483662bd`; clean review checkout initially at that exact head. Original findings read from `5617257d9fd14c4fea215a8d099b0c59d078471f:docs/superpowers/progress/2026-10-21-build-trust-review.md`. Owner evidence read from the reviewed head's `docs/superpowers/progress/2026-10-21-build-trust-fix1.md`. The coordinator workspace label `coordinator291527b` is not a Git ref here; the exact original-review commit was available and used directly.

Inspected the complete diff of `scripts/release-provenance.mjs`, `scripts/release-policy.mjs` and their two focused test files. The only other base-to-head change is the owner's fix report. Read the unchanged `scripts/release-image.mjs` caller to verify it supplies the expected metadata digest and propagates the policy CLI's nonzero status. Only this re-review report is changed by this task. Task `task_b8fa47a23fd3`, dispatch `ctx_26b811cf7d4f`.

## Assessment

| Requirement | Independent evidence and result |
| --- | --- |
| R1: expected graph cannot borrow unrelated sibling provenance | `release-provenance.mjs:13-25` resolves the expected root and traverses only its hash-validated reachable graph. Both an unattested selected graph and a partially attested two-image graph beside a fully attested foreign graph are rejected. The same independently generated archives are incorrectly accepted by the base revision, confirming the probe exercises the original gap. |
| R1: every selected image has subject-bound validated proof | Lines 26-40 fix the selected image set before optional direct-manifest sibling traversal, match statement subjects to that set and require coverage of every member. Independent controls cover two separately attested images, a repeated image descriptor in a DAG, one statement covering both selected images, missing direct-image proof, an empty selected graph and a corrupt selected attestation manifest. Owner tests independently rerun also reject selected image and statement hash tampering. |
| R1: nested/direct graphs retained, foreign proofs excluded | A multi-level selected graph returns exactly its two matching statements; a direct selected image finds its proof inside a sibling nested container and returns only that statement. A corrupt foreign statement outside a selected index is never traversed and cannot invalidate the valid selected graph. Existing focused tests also preserve the original nested/direct controls and reject missing expected identity. |
| R2: incomplete/malformed reports fail closed through API/CLI | Metadata-free empty/content-free scans, whitespace identity fields, wrong OS family, malformed image digest, missing OS or Node result, empty/invalid package inventories, malformed vulnerability containers and invalid findings all reject through both API and CLI for runtime and migration. Each CLI negative starts with a stale `passed:true` file and overwrites it with `passed:false`, exiting 1. Malformed JSON and JSON null also exit 1 with failure evidence. The base API incorrectly accepts the original two empty/content-free counterexamples. |
| R2: meaningful container identity and populated OS+Node coverage | Lines 4-15 require container artifact type/name, SHA256 image ID, Alpine family/name, target/class/type and nonempty package names/versions in populated inventories, including Alpine OS and Node results. Fresh evaluation of both retained preliminary reports passes; their raw scan hashes match the committed summary. Runtime has 19 OS + 312 Node packages; migration has 27 OS + 312 Node packages, both Alpine 3.24.2. |
| R2: complete zero-vulnerability reports remain valid | Independent API/CLI positives pass for both targets with omitted and explicitly empty vulnerability arrays after complete coverage is supplied. Focused tests separately exercise these controls and actual retained reports. |
| Thresholds and dated exact exceptions unchanged | Inspected unchanged exception matching/validation and HIGH/CRITICAL blocking logic; the fresh focused run passes HIGH/CRITICAL negatives, MEDIUM positive, exact target/CVE/package matching, owner/reason, expiry, creation/lifetime and unused-exception checks. New coverage validation runs before authorization. |

## Fresh verification

Runtime: Node `v24.15.0`; offline local commands only.

```sh
git diff bbd12ccd397c2008123a500dad87ff98483662bd c68abf3fe77d2d1d99ec9f3b6c3c17487359e120 -- scripts/release-provenance.mjs scripts/release-policy.mjs tests/build-trust/provenance.test.mjs tests/build-trust/policy.test.mjs
node --test tests/build-trust/provenance.test.mjs tests/build-trust/policy.test.mjs
node /tmp/build-trust-rereview1-probe.mjs
node --check scripts/release-policy.mjs
node --check scripts/release-provenance.mjs
git diff --check
```

All exited 0. Focused tests: **16 passed, 0 failed, 0 skipped**. Independently authored probe output:

```text
R1: 9 graph cases passed; base incorrectly accepted both sibling/partial counterexamples
R2: 32 API/CLI cases passed; base incorrectly accepted empty/content-free reports
```

The 32 cases comprise 13 invalid scan shapes × two targets, two malformed JSON/null CLI cases, and four complete zero-findings API/CLI controls. Complete probe source is retained below so evidence does not depend on a temporary file surviving. Each fixture archive has independently SHA256-addressed JSON blobs; temporary data are removed in `finally`. Base scripts are loaded into temporary modules using `git show`, without changing the review checkout.

Additionally extracted only each `vulnerabilities.json` from the committed preliminary ZIP, matched its SHA256 to `summary.json`, and freshly invoked `evaluateScan` for its own image target at `2026-10-21T00:00:00Z`; both returned `passed:true` with the inventory counts above. This verifies report compatibility independently of the owner's 16-pass claim. The owner's actual retained OCI archive/hash/source compatibility verification remains owner evidence; this review did not rerun those large archive reads.

## Remaining limits

No product changes, nested workers, full scans, image generation/builds, full suites, dependency installs, user environment/key/DB access, external traffic/recipients, pushes, issues or deployments. No Astro pages/components/styles were changed. Report shape cannot independently authenticate the scanner or prove exhaustive enumeration of installed packages; that is an explicit parser limit, not an additional R2 demand. The present policy intentionally targets Alpine/Node containers.

Preliminary evidence belongs to its recorded older runtime/migration sources, not to the reviewed fix head or the final combined source. The coordinator/integrator still owns final clean combined-source images, provenance/source/archive binding, SBOMs, complete scans and enforcing policy evidence plus combined validation. This CLEAR verdict closes only the two scoped parser findings; it makes no claim about final image completion, unrelated audit tracks or release approval.

## Reproducible independent probe

Save the following as `/tmp/build-trust-rereview1-probe.mjs` and run from the reviewed repository root with `node /tmp/build-trust-rereview1-probe.mjs`:

```js
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {execFileSync,spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const base='bbd12ccd397c2008123a500dad87ff98483662bd';
const dir=mkdtempSync(join(tmpdir(),'independent-rereview1-'));
const sha=x=>createHash('sha256').update(x).digest('hex');
try {
 const load=async(name,old=false)=>{
  const file=old?join(dir,name):resolve('scripts',name);
  if(old)writeFileSync(file,execFileSync('git',['show',`${base}:scripts/${name}`]));
  return import(pathToFileURL(file).href);
 };
 const {readProvenance:p}=await load('release-provenance.mjs');
 const {readProvenance:oldP}=await load('release-provenance.mjs',true);
 const {evaluateScan:e}=await load('release-policy.mjs');
 const {evaluateScan:oldE}=await load('release-policy.mjs',true);
 const blob=(value,mediaType='application/vnd.oci.image.manifest.v1+json')=>{
  const text=JSON.stringify(value),digest=sha(text);
  mkdirSync(join(dir,'blobs/sha256'),{recursive:true});
  writeFileSync(join(dir,'blobs/sha256',digest),text);
  return {digest:`sha256:${digest}`,mediaType,size:Buffer.byteLength(text)};
 };
 const image=name=>blob({schemaVersion:2,annotations:{name},layers:[]});
 const index=manifests=>blob({schemaVersion:2,manifests},'application/vnd.oci.image.index.v1+json');
 const proof=subjects=>{
  const statement={_type:'https://in-toto.io/Statement/v0.1',subject:subjects.map(s=>({name:'image',digest:{sha256:s.digest.slice(7)}})),predicateType:'https://slsa.dev/provenance/v0.2',predicate:{builder:{id:'independent-rereview'}}};
  const layer=blob(statement,'application/vnd.in-toto+json');
  return {statement,layer,descriptor:blob({schemaVersion:2,layers:[layer]})};
 };
 const archive=manifests=>{
  writeFileSync(join(dir,'index.json'),JSON.stringify({schemaVersion:2,manifests}));
  const file=join(dir,'image.tar');execFileSync('tar',['-cf',file,'index.json','blobs'],{cwd:dir});return file;
 };
 const a=image('a'),b=image('b'),c=image('foreign'),pa=proof([a]),pb=proof([b]),pc=proof([c]);
 const selected=index([index([a,pa.descriptor]),index([b,pb.descriptor]),a]);
 assert.deepEqual(p(archive([selected,index([c,pc.descriptor])]),selected.digest),[pa.statement,pb.statement]);
 assert.deepEqual(p(archive([a,index([pa.descriptor,c,pc.descriptor])]),a.digest),[pa.statement]);
 const joint=proof([a,b]),shared=index([index([a]),index([b]),joint.descriptor]);
 assert.deepEqual(p(archive([shared]),shared.digest),[joint.statement]);
 for(const expected of [index([a]),index([a,pa.descriptor,b])]) {
  const file=archive([expected,index([c,pc.descriptor])]);
  assert.ok(oldP(file,expected.digest).length);
  assert.throws(()=>p(file,expected.digest),/provenance/i);
 }
 assert.throws(()=>p(archive([a,c,pc.descriptor]),a.digest),/provenance/i);
 assert.throws(()=>p(archive([index([]),index([c,pc.descriptor])]),index([]).digest),/provenance/i);
 // A corrupt foreign proof outside an expected index is never visited.
 writeFileSync(join(dir,'blobs/sha256',pc.layer.digest.slice(7)),'{}');
 assert.deepEqual(p(archive([selected,index([c,pc.descriptor])]),selected.digest),[pa.statement,pb.statement]);
 // A corrupt selected attestation container must fail, even with a valid statement.
 writeFileSync(join(dir,'blobs/sha256',pa.descriptor.digest.slice(7)),'{}');
 assert.throws(()=>p(archive([selected]),selected.digest),/digest mismatch/i);
 console.log('R1: 9 graph cases passed; base incorrectly accepted both sibling/partial counterexamples');
 const scan=()=>({SchemaVersion:2,ArtifactType:'container_image',ArtifactName:'review/image',Metadata:{ImageID:'sha256:'+'1'.repeat(64),OS:{Family:'alpine',Name:'3.24.2'}},Results:[{Target:'review/image (alpine 3.24.2)',Class:'os-pkgs',Type:'alpine',Packages:[{Name:'musl',Version:'1.2.5-r0'}]},{Target:'Node.js',Class:'lang-pkgs',Type:'node-pkg',Packages:[{Name:'astro',Version:'7.3.8'}]}]});
 const invalid=[{SchemaVersion:2,Results:[]},{SchemaVersion:2,Results:[{}]}];
 for(const mutate of [s=>s.ArtifactName=' ',s=>s.Metadata.OS.Family='debian',s=>s.Metadata.OS.Name=' ',s=>s.Metadata.ImageID='sha256:bad',s=>s.Results.pop(),s=>s.Results.shift(),s=>s.Results[1].Packages=[],s=>s.Results[1].Packages[0].Version=' ',s=>s.Results[1].Vulnerabilities={},s=>s.Results[1].Vulnerabilities=[null],s=>s.Results[1].Vulnerabilities=[{VulnerabilityID:'',PkgName:'astro',Severity:'HIGH'}]]) {
  const s=scan();mutate(s);invalid.push(s);
 }
 writeFileSync(join(dir,'exceptions.json'),'[]');
 let checks=0;
 for(const target of ['runtime','migration'])for(const s of invalid){
  assert.throws(()=>e(s,[],target));
  writeFileSync(join(dir,'scan.json'),JSON.stringify(s));
  writeFileSync(join(dir,'policy.json'),JSON.stringify({passed:true}));
  const cli=spawnSync(process.execPath,['scripts/release-policy.mjs',join(dir,'scan.json'),join(dir,'exceptions.json'),target,join(dir,'policy.json')],{encoding:'utf8'});
  assert.equal(cli.status,1);assert.equal(JSON.parse(readFileSync(join(dir,'policy.json'))).passed,false);checks++;
 }
 for(const s of invalid.slice(0,2))assert.equal(oldE(s,[],'runtime').passed,true);
 for(const raw of ['{','null']){
  writeFileSync(join(dir,'scan.json'),raw);
  const cli=spawnSync(process.execPath,['scripts/release-policy.mjs',join(dir,'scan.json'),join(dir,'exceptions.json'),'runtime',join(dir,'policy.json')],{encoding:'utf8'});
  assert.equal(cli.status,1);assert.equal(JSON.parse(readFileSync(join(dir,'policy.json'))).passed,false);checks++;
 }
 for(const target of ['runtime','migration'])for(const empty of [false,true]){
  const s=scan();if(empty)for(const r of s.Results)r.Vulnerabilities=[];
  assert.equal(e(s,[],target).passed,true);
  writeFileSync(join(dir,'scan.json'),JSON.stringify(s));
  const cli=spawnSync(process.execPath,['scripts/release-policy.mjs',join(dir,'scan.json'),join(dir,'exceptions.json'),target,join(dir,'policy.json')],{encoding:'utf8'});
  assert.equal(cli.status,0);assert.equal(JSON.parse(readFileSync(join(dir,'policy.json'))).passed,true);checks++;
 }
 console.log(`R2: ${checks} API/CLI cases passed; base incorrectly accepted empty/content-free reports`);
} finally {rmSync(dir,{recursive:true,force:true});}
```

# Integrated history secret-scan classification

The coordinator independently inspected the six unique unreviewed finding identities from the committed-history scan at candidate `8a44ddf`. Seven matches share six commit/file/rule/line fingerprints. No developer environment, backup or untracked working file was opened. Matching secret values are omitted here.

| Historical source | Lines | Classification |
| --- | --- | --- |
| `9eb3587`, `.github/workflows/ci.yml` | 22, 62 | Explicit fixed cryptographic test settings in disposable localhost-only CI jobs. Both immutable file blobs match original owned `70b73ad`; these are not production credentials. Current CI additionally generates independent random session encryption material. |
| `9eb3587`, `tests/deployment/compose.test.ts` | 20 | Deliberately dummy Compose-rendering fixture environment. The immutable blob matches original owned `70b73ad`; no production service is contacted. |
| `c48f31c`, `docs/superpowers/progress/2026-10-21-mobile-design/composition.json` | 6 | **Public Git object reference**, not a JWT or API credential. JSON field `heads.api` resolves through `git cat-file -t` to a real commit object. The blob matches original owned `b03f003`. This corrects the integrator's initial classification of the whole fixture file as synthetic JWT evidence. |
| `a473eec`, `tests/integration/payout-report.test.ts` | 10 | Explicit test-only signing literal assigned in the disposable CI integration fixture. The test opts in through the guarded disposable database URL, sets development mode and replaces its signing environment locally. The blob matches original owned `e62f916`. |
| `4dae96c`, `tests/sessions/fixture/torn-fixture.ts` | 7 | Two deliberately synthetic identity keys in the isolated browser fixture's replacement upstream function. Only the two fixture strings are accepted and map to synthetic users; no live upstream request is made. The blob matches original owned `20a0905`. |

Verification used redacted scanner identity output, `git show <exact historical commit>:<path>`, byte-for-byte comparison with each original owned file, and `git cat-file -t` for the public object reference. Classification rests on immutable source and fixture execution boundaries, not filename alone. The displayed source context was redacted; no matching credential value or user environment was printed.

Approved narrowly: add only these six exact commit/file/rule/line identities to the reviewed false-positive/synthetic baseline. Do not add path-wide, value-wide or inline-comment exclusions. Deleting or changing a fixture does not excuse scanning its committed history. Re-run the pinned scanner over the final integrated HEAD ancestry; a new finding requires separate review. This classification does not establish that the final source scan or remote CI has passed.

## Final CI follow-up at0545449

Remote Linuxamd64 scanner permission regressions5/5 pass and actual committed-history scan exposes exactly two additional fingerprints: generic-api-key, tests/base-client-review/client.test.ts, commit3420848f35a12ba7cb53617262fb83db53143a70, lines15 and73. Parent independently inspected the immutable source, full VM/HTTP harness and3420848 diff; both values are the same deliberately public ascending sixteen-hex-character sentinel already reviewed at8767bbe source lines16 and79 (also input75). Exact literal membership/comparison passed. The first initializes in-memory browser storage; the second asserts the submitted fixture key. The VM substitutes all HTTP transport with synthetic responses and records requests; these literals do not contact Torn or configure a production process.

Approved only those two exact commit/file/rule/line identities, with reason identifying the existing synthetic sentinel and mocked transport. No path/value-wide exclusion or gate weakening. Correctly functioning final scanner found20 historical matches:18already independently baselined,2reviewed here. Actual final clean history scan and remote rerun remain required.

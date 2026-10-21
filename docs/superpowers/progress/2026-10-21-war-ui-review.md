# Independent war UI review — 2026-10-21

**Verdict: CHANGES_REQUIRED.** Four actual defects: one P1 and three P2. No product changes; this commit contains only the review report.

## Immutable scope and method

Base: `13519c71ee07f1a414746042faf461d87af26904`.
Reviewed owned sequence:

- `99798a8b3c66d84188d16c766fbeacf804464143`
- `9b95c4f552f19093489fd1f892e6f9b285875942`
- `042be8c6217cbd905e8c3f8b8823911d76eba4e6`

Read the owner report `2026-10-21-war-ui.md`, frozen issue #30 and frontend #19/#25/#28/#29 contracts, applicable AGENTS.md, orchestration, systematic-debugging and verification skills. Dependency contracts were read with `git show`, not taken from temporary owner fixtures: sessions `4dec048dd84682104cbe84c22ad5d3b3278b6e01`, imports `944a4e5cc93a406f3cf541c4dbd7581e728c25a5`, reports `851ae2e2031053d6d6c9bdd6c2835ec7112fb932`, from `docs/superpowers/specs/2026-10-21-integration-candidates.json` in audit-completion (observed coordinator head `1abc95a973a9cba2168609d67ecf69af34340fd2`). Mobile `43e2fbdffed26aef46469f469a5f5f4eb9b73b7f` and separate label correction `3e2d411` remain separate deliveries; no label finding is reopened.

Focused probes executed actual production component handlers through the existing VM/hook harness, with independent race schedules and synthetic intercepted responses. The import probe uses a small separate harness and executes the production unmount cleanup. These are deterministic handler/state counterexamples, not a real browser/session/database integration claim. No network to Torn, payment link activation, server, database, user environment, keys, nested workers, push or issue mutation was used.

## W1 — P1: permission recovery adopts a new identity without clearing the old report

**Location:** `src/components/WarReport.tsx:221–244`, especially 230–242; the preservation exception at 258–260; identity construction at 139–155.

**Trigger/reproducer:**

1. User 12345/faction 55523 loads saved report A with recipient 1 unpaid at payment revision 0.
2. A permissions notification leads to `/api/users/me` returning 503; the loaded report is retained, as intended for a temporary outage.
3. The cookie changes to user 67890/faction 53765 without this component receiving a login event (e.g. a missed cross-tab notification). Retry permissions returns the new verified identity and management capability.
4. The component sets only its user ID and capability; it never compares returned faction/identity with the report owner. It seeds a new cache entry from the old report and reopens payout controls. Click Confirm paid.

**Observed actual-handler output:**

```text
before 12345:55523:A
after 67890:55523:A stale report visible true reportFaction 55523
payout writes after switch [{"action":"confirm","name":"A","memberId":1,"expectedRevision":0}]
```

The probe's verified response at step 3 contains `id:67890,factionId:53765`. The identity incorrectly uses the *loaded report's* faction 55523. The production session client also refreshes on focus and publishes store identity changes without dispatching this component's DOM event; WarReport does not subscribe to that store, so relying exclusively on the notification reason does not establish unchanged identity.

**Impact and limits:** stale old-account data and payment links become actionable under the new account. The payout endpoint scopes by the current server faction and resolves the supplied **name**, not the displayed saved-report ID. If faction 53765 has A with member 1 and revision 0, this request can confirm that different faction's payout using the previous report's UI. The handler probe proves emission; actual cross-faction DB mutation was not attempted. It does not bypass server faction authorization. Different users within the same faction also lose the old user's pending/uncertain barrier because the new cache entry is seeded unlocked. Same-user/same-faction permission outages should retain and reconcile their existing barriers; an identity mismatch must invalidate account-specific report/job/history state before restoring actions.

## W2 — P2: a held import start dispatches after session-switch unmount

**Location:** `src/components/war/ImportJobsPanel.tsx:154–181`, specifically the await at 160 followed by unconditional POST at 165. Parent remount: `WarReport.tsx:734–736` (`key` uses sessionEpoch).

**Trigger/reproducer:** connect import history under session A; choose a War ID and click Fetch Data; hold `resolveSource()` while its War ID lookup is pending; switch sessions so the parent unmounts the old panel and mounts session B's panel; then release A's lookup. The old panel's real cleanup sets `alive.current=false`, but that flag is checked only *after* the POST.

**Observed output:**

```text
import requests [
 {"session":"A","endpoint":"/api/war/import-jobs","method":"GET"},
 {"session":"B","endpoint":"/api/war/import-jobs","method":"POST","body":"{\"from\":100,\"to\":200}"}
]
```

**Impact and limits:** an abandoned A action starts a durable job under B's cookie/credential/faction for A's selected interval, without a B click. Its acknowledgment is discarded because A's panel is unmounted, and B's history lookup can already have completed before the late creation. The immutable imports contract derives the owner at POST time and reuses an active job only for the exact current session/user/faction; that is not an origin guard for this continuation. Same-session active-job deduplication remains intact. Guard the captured session/mount generation after source resolution and before dispatch; do not merely suppress the response UI.

## W3 — P2: a current payout acknowledgment overwrites a historical revision's displayed payout

**Location:** `src/components/WarReport.tsx:197–217`, especially 214–216; historical loads at 392–410 skip cache merging but share the same user/faction/name identity.

**Trigger/reproducer:** open current A; begin Confirm paid and hold its response; use history to open revision 1 of A while the request is pending; observe its historical unpaid payout; release the current confirmation. The late acknowledgment correctly belongs in the current-report cache, but `onPayoutChange` also updates whichever visible report has the same identity, including the historical revision.

**Observed output:**

```text
historical before ACK {"memberId":1,"member":"Same member","shares":1,"amount":10,"enabled":true,"paid":false,"paymentRevision":0}
historical after ACK {"memberId":1,"member":"Same member","shares":1,"amount":10,"enabled":true,"paid":true,"paymentRevision":1} historicalLabel true
```

The page still labels the report “read-only revision 1”. The immutable report store loads historical `data` independently from the current row; a later current payout must not rewrite that historical display. **This is a client display/snapshot defect, not an assertion that history was mutated in PostgreSQL or that historical mutation buttons bypass their guard.** Keep updating the current cache while preventing that update from replacing the historical visible snapshot. Check the acknowledgment path both after the revision is visible and while its load is pending.

## W4 — P2: refreshed outcome diverges from the live Accolades snapshot

**Location:** `src/components/WarReport.tsx:567–575` and 816–821.

**Trigger/reproducer:** load a trusted live report for War ID 46631 with outcome victory and a snapshotId; let Fetch Data resolve that same War ID/range with outcome defeat; inspect the report, Accolades URL and Save As request. `resolveImportSource` updates only `warResult`, preserving the victory report object, signed token and Accolades snapshot ID.

**Observed output:**

```text
displayedDefeat true snapshotOutcome victory snapshotId fixture-snapshot accoladesLinkUnchanged true
save [ '{"name":"Outcome probe","snapshotToken":"trusted-fixture-token","operation":"create","warResult":"defeat"}' ]
```

The reports contract applies the explicit outcome on save, so this becomes a saved defeat report, while the existing live Accolades link still reads the cached victory snapshot. At reports head `851ae2e`, `src/pages/war/accolades.astro` selects the frozen victory/defeat awards from `metricsResult.warResult`; `SnapshotCache` returns the original immutable snapshot. The changed value therefore affects actual award selection, not just the label. Preserve the outcome-only save acceptance while acquiring a consistent trusted live snapshot/reference (or explicitly requiring its refresh) for the displayed report and Accolades.

## Verification and retained reproducers

- `npm ci --include=dev --no-fund --no-audit`: installed local dependencies, package files unchanged.
- `node --import tsx --test tests/war-ui/raw-events.test.ts tests/war-ui/raw-handler.test.ts`: **5 passed, 0 failed**. This focused boundary check verifies authenticated/validated-before-DB behavior, bound cursor/filter inputs, bounded lookahead and stable timestamp/ID order; it is not a whole owner suite rerun.
- All four focused probes observed the outputs above against the owned head. Identity/history reuse only the existing integration harness definition before its first test; outcome reuses only the component harness definition before its first test. The independent schedules are described per finding, rather than treating the owner suites' pass counts as proof.
- Reproducer files are retained locally in `/Users/epeat/orca/workspaces/rosharan-palanaeum/audit2-war-ui-review/node_modules/.cache/war-ui-review/`: `identity.mts`, `import.mts`, `history.mts`, `outcome.mts`. From this worktree run `node --import tsx node_modules/.cache/war-ui-review/<name>.mts`. They are ignored scratch evidence, not product changes or committed test dependencies. The `.mts` extension is necessary under node_modules; an intermediate `.ts` relocation failed on ESM top-level await and was corrected before the final executions.

## Coverage disposition and boundaries

Static review found raw requests keep faction/range predicates independent of caller cursor contents, escaped literal search, maximum 100 API rows/50 UI rows, one lookahead and timestamp/ID ordering. The raw panel cancels stale requests, debounces 300ms, uses a single table, and is keyed by loaded range in the parent. Charts are deferred behind the requested view. History collection and revision pages are bounded; saves send server tokens, explicit operations and expected revisions; archive actions have explicit confirmation. Purge requires a server preview token and typed DELETE, invalidates its preview on changed source scope, and is capability-gated; the immutable backend binds confirmation to current ownership/session/range. No additional important defect is asserted in those paths.

Participant-authorized shared-cache READ versus ingestion ownership/retention is intentional and was not reopened. Existing fixture benchmark limits were not treated as defects or rerun. Current payout origin, monotonic recipient merge, pending and uncertainty guards were traced; W1/W3 identify concrete interaction gaps while the same-identity outage ACK reconciliation in `9b95c4f` remains valuable. No claim is made that the original payout regression suites fail.

Actual production integration, consolidated migrations, combined middleware/session/job/report browser acceptance, physical device/accessibility coverage and deployment remain coordinator-owned. No dev server or PostgreSQL resource was started for this review. Route W1–W4 to the feature owner and re-review their fixes before accepting this track.

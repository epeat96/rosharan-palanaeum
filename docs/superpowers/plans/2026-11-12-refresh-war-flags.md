# Refresh ranked-war flags implementation plan

**Goal:** Re-fetching war data credits assists and losses whose stored ranked-war flag is stale.

**Design:** Promote `is_ranked_war` to true only when a fresh Torn attack has the same ID, players, factions, start and end times and involves the importing faction. Keep the existing page transaction, session fence, ownership, duplicate counters and frozen reports/payouts. Never replace entire historical rows or demote a confirmed flag on a later false/missing value. This is the narrow repair the user authorized after the read-only investigation of war 52144.

**Tech stack:** TypeScript, PostgreSQL, existing durable import worker.

**Alternatives:** Deleting/reimporting raw history risks shared ownership; overwriting complete rows changes unrelated historical fields; report-only opponent guessing leaves stored evidence stale. Refresh only the confirmed flag instead.

## Steps

- [x] Add a real PostgreSQL regression covering stale Assist/Lost flags, null flags, identity/faction mismatches, non-demotion, replay counts and transactional rollback. Observed stale flags remain false/null before product edits.
- [x] Promote matching flags inside `ImportJobStore.commitPage`; register the database regression in CI.
- [x] Run database import/session suites (35/35), application verification (1103 passed; optional integration tests skipped) and independent code review (no blockers). Added direct revoked-session coverage after the full verification run and reran the real database suites.
- [ ] Commit, push, open and merge PR; back up and deploy only this Compose project's web/worker, keeping other apps unchanged.
- [ ] Refresh war 52144 using the authorized key and verify a fresh production report: Harman 4, Jvnee 125, CrazyPanda 59. Do not save reports or accept payouts.

## Review focus

Identity mismatches must never update another attack. An importing faction cannot refresh unrelated factions. Missing/false flags cannot remove positive evidence. Replay must keep one row and existing insertion/duplicate meanings. A failed or unauthorized page must roll back the flag along with its checkpoint and ownership.

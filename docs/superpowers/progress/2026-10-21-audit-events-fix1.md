# Security-event core fix round 1

Base source: `99dd96a22f7f42bad549afa405b13126fba7c526`. Independent review: `25fa638c749db08e527e1b906fe3210628c95016`, findings F4 (stalled stderr) and F5 (FIFO open). Runtime used here: Node `v24.15.0`, macOS. This report accompanies the source/tests/operator-documentation commit; obtain its immutable commit ID with `git log -1 --format=%H -- docs/superpowers/progress/2026-10-21-audit-events-fix1.md`.

Final source SHA-256:

| File | SHA-256 |
| --- | --- |
| `src/lib/security-events.ts` | `997acd8bd04ec6c9b885f040ddfbd9245f074b76f1325c3e6d7742c0e702e389` |
| `src/lib/security-event-sink.ts` | `9b01f858d2f86ae05a4772f613ae4cbda9a620a857e5ec0961f143a5e05bf9ef` |

## Changes and preserved boundaries

- Default/fallback stderr has no application queue. It stops accepting writes after Writable backpressure until `drain`, refuses a write that would exceed 64 KiB of stream-buffered UTF-8 bytes, and drops overload without recursive diagnostics or request waits. The existing permanent asynchronous-error handler still consumes EPIPE. Other application writers to stderr are outside this writer's buffer guarantee.
- JSONL admission now bounds both payload bytes (1 MiB) and active/queued events (256), with a 64 KiB individual-line limit. Rejection retains the fixed safe error; recorder fallback remains sanitized and fail open. Admission capacity is returned after success/failure. Daily cap, ordering, fsync, mode 0700/0600, canonical/private UID ownership, no-follow, single-hardlink checks and retention behavior remain intact.
- Daily file open uses `O_NONBLOCK` alongside the existing flags, then validates the opened descriptor before any write. A FIFO without a reader rejects immediately rather than blocking open; a FIFO with a reader reaches the descriptor check and receives no event bytes. No pre-open path check is treated as sufficient against substitution races.
- At the integrator's explicit request, the typed/runtime schema adds fixed `auth/access` and `permission/guide_edit_change` actions. Tests show body-free denied/failure auth records and permission denial without invented grant/revoke intent or unknown target identity. Actual middleware/session/route adoption remains owned by the integrator. `recordSecurityEvent(event): Promise<void>` and the HTTPS alert adapter behavior remain unchanged.
- Operator documentation now states byte/event limits, FIFO protection, stderr drop/recovery/loss policy, external collector responsibilities and the absence of a regular-filesystem I/O deadline.

## RED evidence

Before production changes:

```sh
node --import tsx --test tests/security-events/adversarial.test.ts tests/security-events/sink.test.ts
node --import tsx --test --test-name-pattern='stalled stderr' tests/security-events/adversarial.test.ts
```

The first command exited 1: 6 passed and 4 failed, covering a deadline-killed unread-pipe child, a deadline-killed FIFO child, 130 accepted 8192-byte lines instead of 128, and missing oversized-line rejection. The isolated pipe run then exited 1 with **4,518,715 retained stderr bytes** after the first 30,000 events. These failures preceded the byte-bound/nonblocking production edits.

Each requested enum was separately observed RED before addition:

```sh
node --import tsx --test --test-name-pattern='fixed auth access' tests/security-events/events.test.ts
node --import tsx --test --test-name-pattern='permission change boundary' tests/security-events/events.test.ts
```

The first emitted `invalid_event` instead of the two auth records; the second lacked `guide_edit_change`. Both commands exited 1 before their corresponding schema changes.

The final adversarial tests were additionally copied into a disposable fixture containing **only the three security modules pinned with `git show 99dd96a22f7f42bad549afa405b13126fba7c526:src/lib/<module>`**, a minimal ESM package and a symlink to existing dependencies. Running `node --import tsx --test tests/security-events/adversarial.test.ts` there with an empty environment exited 1: **1 passed, 3 failed**. The default-pipe child hit its 8-second deadline; durable failure/overflow fallback retained **994,626 bytes** after its first 5,000 events; the readerless FIFO hit its deadline. The FIFO-with-reader check already passed on baseline, confirming the preserved descriptor guard rather than claiming a new defect there. Fixture modules/tests and temp FIFOs were removed afterward; no working source was reverted for this check.

## GREEN evidence

Final commands, all exit 0:

```sh
npm test -- tests/security-events
npx tsc --ignoreConfig --noEmit --target ES2022 --module ESNext --moduleResolution Bundler --strict --skipLibCheck --types node src/lib/security-events.ts src/lib/security-event-sink.ts src/lib/security-alerts.ts scripts/security-alert-test.ts tests/security-events/events.test.ts tests/security-events/sink.test.ts tests/security-events/alerts.test.ts tests/security-events/cli.test.ts tests/security-events/stderr.test.ts tests/security-events/adversarial.test.ts
git diff --check
shasum -a 256 src/lib/security-events.ts src/lib/security-event-sink.ts
```

Focused suite: **38 tests, 38 passed, 0 failed/cancelled/skipped**, including the original EPIPE, sanitizer/coercion/accessor, retention/mode/link/cap/order and mock-only alert/CLI tests. TypeScript emitted no diagnostics.

Final pipe tests use 5,000-event floods twice with stderr unread, then resume collection and verify a newly recorded success UUID. The durable variant uses the actual configured JSONL sink with a one-byte daily cap and concurrent overflow; it sets only the real pipe fixture's high-water mark to 1024 bytes, asserting that Writable actually reported backpressure. No write/drain methods are mocked. Both variants assert pending bytes at or below 65,536, observable overload drops, recovery and secret/body stripping. FIFO tests cover reader absent/present; the latter reads the FIFO afterward to prove zero event bytes entered it. Every adversarial child has a parent-enforced 8-second kill deadline and a 10-second test timeout; `mkfifo` has a 1-second deadline, and child environments are empty.

While developing the harness, early runs intermittently hit their child deadline and one recovery assertion ran before the buffered pipe had flushed. These runs were not counted as success. Final harness parsing uses complete stdout protocol lines, a start handshake, and a zero-byte flush fence before the recovery assertion; 5,000-event floods avoid unnecessary transient work while still reproducing baseline growth. The final adversarial file passed three consecutive runs with `for attempt in 1 2 3; do node --import tsx --test tests/security-events/adversarial.test.ts || exit 1; done`, followed by the final 38-test suite above.

## Remaining risks and ownership

Stalled/unavailable stderr can intentionally lose events and diagnostics; drops are not replayed or counted in a guaranteed loss message. Pending stream bytes can remain until the collector drains. Regular filesystem operations and fsync have no deadline, so a stalled filesystem remains an operational boundary distinct from the fixed FIFO-open defect. The sink remains single-process per directory; cross-process append/cap/retention coordination is not added. Process/power loss can still lose post-commit events or leave an incomplete JSONL tail; file fsync does not establish directory-entry power-loss durability. This is not a transactional outbox or tamper-evident ledger.

F1 middleware denial/correlation, F2 scheduled post-commit revocation, F3 reservation failure adoption, peer composition, scoped independent re-review and integrated acceptance remain coordinator/integrator work. No middleware, session or route files were edited. No nested workers, real recipients/network, keys, dotenv/user configuration, application database, heavy/full suites, builds, dev server, push or issue mutation were used. Existing alert tests use mock transports only. Broad verification was intentionally omitted under the explicit task constraint.

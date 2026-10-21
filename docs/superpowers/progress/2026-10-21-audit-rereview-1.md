# Independent security-event re-review 1

**Verdict: CLEAR for the scoped helper fixes.** Original P2 findings F4 (stalled stderr) and F5 (readerless FIFO open) are closed at `db6a2b8fbefb0b2a88d337326a60531ff9ae29ca`; no new in-scope defect was found. JSONL byte/event/line admission and the preserved invariants below are also clear within the stated evidence limits. This is not whole-issue or whole-application acceptance: F1–F3, peer adoption, candidate composition and production/integration testing remain separate.

## Immutable scope and method

- Compared base `99dd96a22f7f42bad549afa405b13126fba7c526` with candidate `db6a2b8fbefb0b2a88d337326a60531ff9ae29ca`.
- Read original review `25fa638c749db08e527e1b906fe3210628c95016`, supplied as `/tmp/rosharan-audit-completion/reviews/audit-events-review.md`, and candidate report `docs/superpowers/progress/2026-10-21-audit-events-fix1.md`.
- Inspected the complete seven-file delta, the three complete security modules, affected tests, the unchanged alert-test CLI and operator documentation. All source line references below are at the candidate commit.
- Independent probes extracted modules with `git show <commit>:src/lib/<module>.ts` into disposable fixtures, stripped types with Node's `stripTypeScriptTypes`, and changed only local import extensions. They did not load mutable product source, application configuration, dependencies or the database. Runtime: Node `v24.15.0`, macOS.
- Used real child-process pipes and private temporary FIFOs/files. Every child had a parent-enforced 12-second kill deadline; child environments were empty. The configured-recorder alert probe injected a mock fetch and never contacted its `.invalid` destination.

The extracted candidate source hashes match the owner's report for both changed modules:

| Source | SHA-256 |
| --- | --- |
| `src/lib/security-events.ts` | `997acd8bd04ec6c9b885f040ddfbd9245f074b76f1325c3e6d7742c0e702e389` |
| `src/lib/security-event-sink.ts` | `9b01f858d2f86ae05a4772f613ae4cbda9a620a857e5ec0961f143a5e05bf9ef` |
| `src/lib/security-alerts.ts` | `212e6529c3f27f16ebe8d0b1c79a310ed8be263b682e73b4cb95470a25f00775` |

## F4 — CLEAR: bounded stderr, overload loss and drain recovery

**Location:** `src/lib/security-events.ts:26`–`:42`; shared default/fallback use at `:82`–`:94`.

The writer retains no separate application queue. It checks the stream's current buffered byte length plus the next line's UTF-8 size against 65,536 bytes, drops while backpressured/unavailable/destroyed, latches a false `write()` return and clears that latch on `drain`. This bounds this writer's additions and avoids a request wait or recursive diagnostic for drops. Other application stderr writers remain outside its guarantee, as documented.

The independent harness left child stderr unread during two floods, while collecting metrics through a separate IPC channel. Default and low-high-water cases each awaited 15,000 events twice; the durable-failure case issued two concurrent 6,000-event bursts through the actual configured JSONL sink with a one-byte daily cap, exercising both file failure and admission overflow. Then the parent resumed collection, the child awaited a zero-byte flush fence and recorded a new success UUID.

| Pipe case | Pending bytes after first / second flood | `writableNeedDrain` | Received auth events, including recovery |
| --- | --- | --- | --- |
| Default, natural 65,536-byte high-water mark | 65,410 / 65,410 | false | 1,270 of 30,001 |
| Default, real pipe high-water mark set to 1,024 bytes | 1,085 / 1,085 | true | 861 of 30,001 |
| Actual JSONL failure/overflow fallback, natural high-water mark | 65,469 / 65,469 | false | 926 of 12,001 |

All three children exited 0, all collected lines parsed as JSON, overload visibly dropped events, and the final event carried the new success UUID. The natural-high-water cases cover byte-budget refusal before `write(false)`; the reduced-high-water fixture independently covers the actual false/drain latch without replacing write or drain methods. Fixed `audit_sink_failed` diagnostics were present in the durable case, and supplied secret/body/token fields were absent throughout.

**Baseline counterexample:** the same default-pipe harness against `99dd96a` exited 1 on the byte-bound assertion, reporting 2,193,870 pending bytes after 15,000 events and 4,518,870 after 30,000, with `writableNeedDrain: true`. This establishes that the independent probe detects the original defect. Candidate event receive counts are observations from the final run, not fixed delivery guarantees.

## F5 — CLEAR: nonblocking open with descriptor validation

**Location:** `src/lib/security-event-sink.ts:36`–`:43`.

`O_NONBLOCK` is added to `O_APPEND | O_CREAT | O_WRONLY | O_NOFOLLOW`; `file.stat()` still validates regular-file type, single link, current UID, exact private mode and daily size before `writeFile`, and the handle closes in `finally`. The change therefore preserves opened-descriptor protection rather than relying on an earlier pathname check.

Independent cases created mode-0600 FIFOs at the actual daily filename in canonical mode-0700 temporary directories and invoked the real configured recorder. With no reader, recording returned with fixed failure diagnostic and sanitized fallback in approximately **3.88 ms**. With a reader opened `O_RDONLY | O_NONBLOCK`, it returned with the same fallback in approximately **3.44 ms**, and reading the FIFO afterward returned **zero bytes**. Both children exited 0; these times demonstrate prompt completion in this experiment, not a general filesystem deadline.

**Baseline counterexample:** the same readerless case against `99dd96a` did not settle before the parent killed its child at 12 seconds (`SIGKILL`, no fallback). The reader-present check confirms preservation of the pre-existing descriptor guard; it is not presented as a second newly fixed baseline defect.

## JSONL admission — CLEAR

**Location:** `src/lib/security-event-sink.ts:7`–`:8`, `:19`–`:21`, `:46`–`:53`.

Admission checks and reservations execute synchronously before scheduling an append. Both active and queued lines count against the 256-event and 1,048,576-byte limits; each line is at most 65,536 UTF-8 bytes. The serialized promise chain retains its catch and returns reserved counts/bytes through `finally` on success or failure.

Independent boundary probes established:

- A line of 16,383 astral Unicode characters plus `abc\n` is exactly 65,536 UTF-8 bytes. Of 18 simultaneous lines, exactly 16 succeeded and two rejected; the file was exactly 1,048,576 bytes. One additional newline made the line reject with the fixed safe error. A later small append succeeded.
- Of 260 simultaneous small lines, exactly 256 succeeded and four rejected. File contents exactly matched admitted input order `0` through `255`, and a subsequent append succeeded.
- With the directory temporarily made permissive, 16 full-size admitted lines all failed. Restoring mode 0700 allowed another complete 16-line/1-MiB burst to succeed, demonstrating byte-capacity release after append failure rather than only after successful writes.

These are direct sink-input probes; the actual recorder additionally supplies its bounded, sanitized event schema. The queue limit is a payload/admission bound, not a claim about all memory retained by arbitrary callers or a deadline on regular filesystem operations.

## Preserved invariants and limits

| Invariant | Independent evidence and source assessment |
| --- | --- |
| Sanitizer and correlation | Real configured recorder stored verified numeric identity and the supplied UUID, read a changing actor getter once, and stripped arbitrary body/token/cookie fields from both JSONL and mock-alert payloads. A coercible event-name object produced only `invalid_event`. Primitive reconstruction in `security-events.ts:54`–`:73` is unchanged. |
| EPIPE and fail-open fallback | A separate child recorded 100 events after its parent closed the stderr collector, survived the asynchronous error interval and exited 0. FIFO/durable-overflow cases independently observed fixed diagnostics and sanitized fallback. The permanent error handler is retained. |
| No-follow, hardlinks and private modes | At the altered open site, daily symlink and hardlink targets were refused without changing the target. A mode-0644 daily file and mode-0755 directory were refused. Existing contents remained unchanged after rejection. Current-UID and canonical-directory checks are unchanged by source comparison; no foreign-owner experiment was needed or performed. |
| Retention and cap | On October 21, the October 14 regular file was removed, October 15 boundary file retained, and expired symlink/target preserved. A cap-rejected append preserved existing bytes. Filename selection, private ownership/mode predicates and seven-UTC-day calculation remain unchanged. |
| Durable/configured adapter | Actual configured JSONL success plus sanitized mock-alert delivery passed. File append serialization, `file.sync()` and handle close remain in the unchanged order; alert module and synthetic CLI have no source delta. Mock delivery retained `redirect: error` and an aborted signal on completion. Existing URL/deadline/cooldown/response-discard/recipient-free CLI guarantees were inspected, not represented as freshly rerun exhaustive adapter tests. |
| Fixed enums | The additions are fixed strings in both type and runtime tables. Their presence does not establish middleware/session/permission adoption; **no verdict is issued here on F1–F3**. |

The revised operator documentation accurately states the accepted overload/drop policy, no replay/guaranteed loss diagnostic, collector responsibilities, queue limits and FIFO protection. Intentional drop/loss under stalled stderr is permitted by this scoped fix; no outbox, tamperproofing, retry or new loss-accounting requirement is introduced. Regular-filesystem I/O/fsync may still stall, and process/power loss may lose a post-commit event or leave an incomplete JSONL tail; file fsync alone does not establish directory-entry power-loss durability. Single-process-per-directory and external collector retention limits remain explicit.

## Reproduction and verification record

Independent harness and raw logs remain under `/tmp/rosharan-audit-completion/reviews/` for coordinator inspection. Only this report is committed.

```sh
env -i PATH=/usr/bin:/bin /Users/epeat/.nvm/versions/node/v24.15.0/bin/node --disable-warning=ExperimentalWarning /tmp/rosharan-audit-completion/reviews/audit-events-rereview1-probe.mjs db6a2b8fbefb0b2a88d337326a60531ff9ae29ca
env -i PATH=/usr/bin:/bin /Users/epeat/.nvm/versions/node/v24.15.0/bin/node --disable-warning=ExperimentalWarning /tmp/rosharan-audit-completion/reviews/audit-events-rereview1-probe.mjs 99dd96a22f7f42bad549afa405b13126fba7c526 pipes
env -i PATH=/usr/bin:/bin /Users/epeat/.nvm/versions/node/v24.15.0/bin/node --disable-warning=ExperimentalWarning /tmp/rosharan-audit-completion/reviews/audit-events-rereview1-probe.mjs 99dd96a22f7f42bad549afa405b13126fba7c526 fifo
```

The candidate command exited 0 with all **10 independent check groups** passing. The two baseline commands each exited 1 for the original counterexample described above. An initial launch using a nonexistent `/usr/local/bin/node` returned 127 before any probe ran; it was corrected to the installed Node path and is not counted as evidence. The final candidate run used the final harness including its baseline selectors.

| Artifact | SHA-256 |
| --- | --- |
| `audit-events-rereview1-probe.mjs` | `053c593df47fcb1d3ccbe32bfb7801c7029556894788d9bd2b8bc0ba252b538e` |
| `audit-events-rereview1-probe.log` | `0cc61a4bb7719de097dfd66627e0da4efc6e7653b797a06aa583bda0a87ffd37` |
| `audit-events-rereview1-baseline-pipe.log` | `fa854e43549f325462ce8eaf284d4e061a5e2cf3ca86ab47ec977d09ce50d6c0` |
| `audit-events-rereview1-baseline-fifo.log` | `5217df9641b089faff49bd48e993a4ec85889f3ea4f3cf13f8c5b761c31cd6d4` |

Owner-attributed 38/38 focused tests and strict TypeScript results remain attributed evidence; this review did not repeat that suite, run a build/dev server or claim whole-app results. No product code, nested agents, user keys/configuration/database, real network/recipients, push or issue mutation was used. Final report-only verification consists of `git diff --check` and confirmation that the report is the only changed/committed path.

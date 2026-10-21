# Security event execution checklist — #59

Approved execution brief: `../specs/2026-10-21-tasks/audit-events.md`; base `13519c71ee07f1a414746042faf461d87af26904`.

Design: one server-only recorder reconstructs a small schema from trusted numeric actor/faction IDs, UUID correlation, enumerated event/action/outcome and numeric scope/counts. It never spreads caller data or serializes exceptions. Default JSON lines go to stderr; an optional owner-only absolute JSONL directory retains seven UTC daily files, enforces a daily size bound, fsyncs writes, and prunes only owned date files. Logging failures fail open with a safe stderr fallback so a committed mutation cannot falsely appear failed. The app's external stderr collector must independently enforce its retention policy.

Alerts: optional operator-configured generic HTTPS POST JSON webhook, redirects disabled, response bodies discarded, timeout at most five seconds. Repeated denials use a five-minute window and threshold five; successful destructive purges alert immediately; permission changes alert immediately. A global one-minute cooldown and bounded aggregate state avoid recipient flooding/cardinality growth. Delivery/config/sink errors emit only fixed diagnostic codes, never URL/path/error values. Dry-run CLI uses this actual adapter with injected mock fetch, synthetic IDs and fixed synthetic URL; it never loads recipient configuration.

- [x] Write failing behavioral tests for field stripping, IDs/correlation and invalid event suppression, then implement `src/lib/security-events.ts`.
- [x] Write failing real-temp-directory tests for owner-only JSONL, UTC retention, daily cap, symlink/permission refusal, safe failure fallback, then implement `src/lib/security-event-sink.ts`.
- [x] Write failing network-mock tests for threshold/window/cooldown, bounded timeout, redirects, non-2xx, thrown secret-bearing errors, then implement `src/lib/security-alerts.ts`.
- [x] Add and execute `scripts/security-alert-test.ts --dry-run`; verify no network path and safe synthetic payload, plus operation guidance in `docs/operations/security-events.md`.
- [x] Publish exact callsite instructions to sessions, API contracts and imports owners; inspect their adopted route changes and report adoption/test evidence individually. No route edits in this worktree.
- [x] Run targeted tests and type checking of owned modules (no whole-suite/build without coordinator grant), inspect diff, commit owned code/tests/docs and a report.

Review focus: untrusted UUID/header text; arbitrary nested credential values; permissive/symlink sink paths; retention boundary; sink loss after successful writes; webhook hangs/errors leaking URLs; concurrent threshold bypass; correlation returned by routes; revoked identities and rollback counts. Existing payout history is untouched. No production credentials, DBs, browser sessions or real recipients are used.

Implementation head `c6c445f372ca4785f5ee64eebe05ffc8c93ee420`; 30 focused tests pass. Real route adoption is inspected and tracked individually in the progress report; all required owner callsites now have immutable adoption/test evidence; final coordinator composition and review remain. Additional coordinator scope includes fixed guide/report mutation enums. Coercion/accessor and real asynchronous stderr-pipe regressions were reproduced and fixed before delivery.

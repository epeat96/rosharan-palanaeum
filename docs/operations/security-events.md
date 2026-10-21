# Security events and operator alerts

`recordSecurityEvent(event): Promise<void>` is the server-only API in `src/lib/security-events.ts`. Await it at the route boundary, generate one UUID with `securityRequestId()` per operation, and reuse that UUID in `X-Request-Id`/JSON errors. Only verified numeric actor/faction IDs belong in identity fields; unauthenticated outcomes omit unknown identity. Do not copy request headers, cookies, URLs, exceptions, upstream objects, names, report contents or bodies into events. The recorder reconstructs its own schema, drops unknown properties, rejects invalid event/action/outcome combinations, strips invalid numeric fields and replaces malformed correlation IDs.

Supported combinations:

| Event | Actions | Outcomes |
| --- | --- | --- |
| `auth` | `login`, `refresh`, `revoke`, `logout`, `access` | `success`, `denied`, `failure` |
| `permission` | `guide_edit_grant`, `guide_edit_revoke`, `guide_edit_change` | `success`, `denied`, `failure` |
| `purge` | `raw_data_purge` | `success`, `denied`, `failure` |
| `guide` | `guide_create`, `guide_update`, `guide_delete` | `success`, `denied`, `failure` |
| `report` | `report_create`, `report_replace`, `report_version`, `report_archive`, `report_restore` | `success`, `denied`, `failure` |

Optional `scope` contains only `type: session|faction|family`, `from`, `to` (nonnegative Unix seconds), `targetActorId` (positive integer), and `attacks`/`revives` (nonnegative counts). IDs/counters are safe integers. Record actual committed purge counts after the transaction resolves; for shared imports `attacks`/`revives` count removed faction ownership associations, which can exceed physical raw-row deletion because another faction retains those rows; omit counts for failed/rolled-back operations. A permission event records verified administrator ID/faction, family scope and schema-validated attempted target actor ID (with membership verified before successful changes), without the target's name or roster. Existing payout history is independent and remains intact.

`auth/access` denotes authorization rejected or failed at a request boundary. `permission/guide_edit_change` denotes a permission-management rejection/failure before reading its body, when grant/revoke intent and target identity are unknown. These boundary records omit paths, bodies, cookies and unknown target IDs; reuse the response UUID for event correlation.

## Storage and retention

Configuration is read lazily at the first event; restart the process after changing settings. The default sink attempts one structured JSON line on stderr per event, subject to the bounded overload/drop policy below. Configure your log collector to retain security events for **seven days** (or your approved policy), restrict operator access, protect transport/storage, and expire backups consistently. The application cannot delete logs retained by an external stderr collector; absent collector retention is an operator configuration gap.

For local durable JSONL, configure these **server-side** environment variables:

| Variable | Default and bounds |
| --- | --- |
| `SECURITY_AUDIT_DIR` | Unset: stderr. Otherwise an absolute canonical directory owned by the runtime UID with mode `0700`; newly created directory is `0700`. Parent symlink aliases are rejected; use the canonical path. Keep outside the web root and mount a private persistent volume. |
| `SECURITY_AUDIT_RETENTION_DAYS` | `7`; integer `1..365` UTC calendar days including today. |
| `SECURITY_AUDIT_MAX_BYTES` | `10485760`; integer `1..1073741824` bytes per UTC day. |

Files are named `security-YYYY-MM-DD.jsonl`, opened with no symlink following and nonblocking special-file protection, mode `0600`, current UID ownership, regular-file and single-hardlink checks on the opened descriptor. A daily filename replaced by a FIFO is rejected without waiting for a reader or writing event bytes. Existing permissive files/directories are refused, never silently chmodded. Appends are serialized and file-fsynced. Retention runs on every append and deletes only matching, privately owned regular single-link files older than the retention boundary; unrelated files are preserved. Cleanup requires traffic; an idle service needs an operator retention job using the same policy. The daily size cap preserves prior records and routes further events to stderr. Pending JSONL writes, including the active append, are limited to 256 events and 1 MiB of UTF-8 payload, with a 64 KiB per-line limit; exceeding any bound rejects the write into stderr fallback. Capacity is released on success or failure. Run one application instance per directory; cross-process coordination is delegated to your collector if you scale out. Nonblocking open protects against special-file blocking; it does not impose a deadline on regular-filesystem I/O or fsync.

Failure behavior is **fail open**: invalid sink configuration attempts `audit_config_invalid` on stderr; write/retention/permissions/full-disk/daily-cap/queue-limit failures attempt `audit_sink_failed` and the sanitized event on stderr. No exception text, configured path, SQL, URL or body is emitted. The default stderr writer has no application queue: once `write()` reports backpressure, further events and diagnostics are dropped until `drain`; it also refuses writes that would raise the stream's buffered UTF-8 bytes above 64 KiB. It never waits for collector recovery or recursively logs dropped events. Already accepted stream bytes remain pending until the collector drains; dropped events are not replayed and no per-event loss diagnostic is guaranteed. Unrelated application stderr writers must manage their own buffering. Asynchronous stderr pipe errors are consumed so a disconnected collector cannot crash the request process; a committed operation must retain its true success result. If stderr is unavailable or stalled, an event can be lost, including during simultaneous JSONL failure/overflow. This is an operational audit trail, not a transactional outbox or tamper-evident ledger. Monitor collector health, fixed diagnostics and storage capacity externally. No production request-body logger is enabled by this feature.

## Supported alert adapter

The implemented adapter is a **generic HTTPS JSON POST webhook** to an operator-owned receiver, which can forward to email, Slack or an incident service. There is no direct SMTP or Slack-specific message adapter. Configure the receiver to accept the documented JSON schema and return HTTP `2xx`; the endpoint URL may carry an operator-managed secret and must remain server-side. Redirects are forbidden; response bodies and all delivery exception values are discarded. Never use a user-supplied destination. Restrict outbound access to the receiver at your infrastructure boundary when appropriate.

| Variable | Default and bounds |
| --- | --- |
| `SECURITY_ALERT_WEBHOOK_URL` | Unset: alerts disabled. HTTPS only; no URL userinfo or fragment. |
| `SECURITY_ALERT_DENIAL_THRESHOLD` | `5`; integer `1..1000`. |
| `SECURITY_ALERT_WINDOW_MS` | `300000`; integer `1..3600000`. |
| `SECURITY_ALERT_COOLDOWN_MS` | `60000`; integer `1..86400000`. |
| `SECURITY_ALERT_TIMEOUT_MS` | `2000`; integer `1..5000`. A deadline races fetch and aborts it, including a nonresponsive adapter. |

The process aggregates all `denied` outcomes in one bounded counter/window. A threshold crossing emits `repeated_denials`; successful purge, guide deletion, report replacement or report archive emits `destructive_operation`; successful permission changes emit `permission_change`. A **global** cooldown reserves delivery before awaiting network I/O, limiting concurrent requests and failures to one attempt per cooldown. This can suppress distinct high-severity events during the cooldown; every event still reaches the audit sink. Counts saturate at the threshold. State is memory-only and resets on process restart; for multi-instance global alerting use your external collector/receiver. No automatic retry queue is implemented. A failed/timeout/non-2xx delivery produces only `alert_failed`, retains cooldown, and never changes the application response. Invalid destination/limits produce `alert_config_invalid`, disabling alerts while audit logging continues.

Example safe webhook body (IDs illustrate the schema, never names or event bodies):

```json
{"version":1,"event":"security_alert","reason":"destructive_operation","count":1,"source":{"event":"purge","action":"raw_data_purge","outcome":"success","requestId":"11111111-1111-4111-8111-111111111111","actorId":42,"factionId":55523,"scope":{"type":"faction","from":1,"to":2,"attacks":3,"revives":4}}}
```

## Synthetic exercise

From a source checkout with development dependencies installed:

```sh
node --import tsx scripts/security-alert-test.ts --dry-run
```

This is also the default with no arguments. It ignores the configured recipient URL, uses a fixed `.invalid` URL with an in-process mock transport, and executes the **same real webhook adapter**. Output contains `mode: dry-run`, `delivered: false` and the safe synthetic payload. It contacts no recipients, reads no application database, loads no dotenv files and performs no authentication, health-check or application mutation. Tests only use mocked network, including the `--send` branch.

For an operator-approved delivery check, set `SECURITY_ALERT_WEBHOOK_URL` securely in the process environment and run:

```sh
node --import tsx scripts/security-alert-test.ts --send
```

This mode actually contacts the configured receiver once; do not use it in development against real recipients. It sends `synthetic: true`, reason `synthetic_test`, an auth-denial-shaped source with a fresh UUID, no actor IDs, and session scope. It does not create a false audit event or alter application state. Success prints only `mode: send`, `synthetic: true`, `delivered: true`; error returns exit code `1` and a fixed safe code. Receiver routing should label synthetic messages clearly. The CLI uses the optional alert timeout setting and otherwise fixed safe defaults. No real delivery or recipient setup is claimed by repository tests.

## Route adoption contract

Sessions owner: login success only after session creation/cookie setup; rejected credentials/wrong faction/rate denial use `denied`; upstream/DB/validation processing errors use appropriate `failure`; logout and durable session revocation/refresh use verified stored identity. Share route correlation with lifecycle helpers where feasible; background revocations generate their own UUID. Never log a session ID/token or encrypted credential.

API-contracts owner: admin permission mutation success after DB upsert; denied actor/target checks and processing failure share the request UUID. Use neutral `guide_edit_change` until schema validation establishes the boolean, including fresh-auth denial/failure and malformed input; only then select `guide_edit_grant` or `guide_edit_revoke`. Never read the body before authorization or infer intent from unvalidated fields. Verify target ID before placing it in scope.

Imports owner: scoped raw-data clear permission denial, successful transaction and failure must all emit `purge/raw_data_purge`; successful events include only committed counts and the validated selected range/faction. Return the same UUID. Preview reads need no destructive-success event. No success event on rollback.

The per-track completion report records adopted callsites and outstanding integration explicitly; the coordinator owns final composition and release verification.

Guides/reports owners: emit the corresponding fixed mutation action on create/update/delete or save/replace/version/archive/restore, with success only after commit and denied/failure on other outcomes. Use family scope for guides and faction scope for reports; never log titles, slugs, snapshots or user-provided report names. The response UUID must match the event.

# API contracts implementation checklist

Approved scope: #15 / #46 under the audit-completion plan; base `13519c71ee07f1a414746042faf461d87af26904`.

Design: stream request bytes with a fixed total deadline and abort race; reject invalid UTF-8/JSON with safe typed errors and cancel/release the reader without waiting for hostile stream cancellation. Treat Content-Length only as an early rejection hint, never as the bound. Pure reusable schemas reject unsafe IDs, unbounded/invalid text, guide metadata/tags, unsupported outcomes and unsafe/reversed/excessive ranges. Snapshot owners deeply validate versioned reports; server snapshots keep save requests small. Reject incomplete upstream roster members before committing a faction replacement, preserving each last successful snapshot independently.

- [x] Add failing bounded-reader tests: chunking, false/absent Content-Length, exact limit, multi-byte bytes, malformed JSON/UTF-8, deadline, abort, stream failure, cancellation and option bounds.
- [x] Implement `readJsonBody(request,{maxBytes,timeoutMs?}):Promise<unknown>` and safe `RequestBodyError` (400/408/413/499).
- [x] Add failing reusable schema tests, then implement IDs, permission mutation, guide fields, time ranges, report name/outcome validation.
- [x] Add failing malformed roster validator and real renderer regression; reject all consumed invalid text/IDs/numerics/flags and test independent stale recovery plus preserved filters.
- [x] Publish contracts/limits and collect route-owner adoption evidence for every mutation; coordinate shared admin/users ownership. Do not edit other workers' routes.
- [x] Run targeted tests/type checks; no heavy suite, Docker or real DB required. Use synthetic fixture browser only if needed at port 4604; do not claim physical-device or live upstream evidence.
- [x] Commit owned implementation/tests/report with criterion accounting and explicit integration gaps; check coordinator inbox before completion.

Final evidence and explicit cross-owner integration gates: [delivery report](../progress/2026-10-21-api-contracts.md). #15 whole-branch closure remains a coordinator integration gate; all owned work and mutation-route accounting are delivered.

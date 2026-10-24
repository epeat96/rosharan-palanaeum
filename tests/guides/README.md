# Guide workflow checks

Run the small pure tests with `npm test -- tests/guides/drafts.test.ts tests/guides/markdown.test.ts`.

Run the focused PostgreSQL checks (each owns a fresh container and dynamic loopback port):

```sh
RUN_GUIDES_POSTGRES=1 npm test -- tests/guides/postgres.test.ts
RUN_GUIDES_ROUTES=1 npm test -- tests/guides/routes.test.ts
```

Each uses `tests/db-transactions/disposable-postgres.ts`: a new UUID-named, pinned PostgreSQL container with synthetic credentials, no volume, a Docker-assigned loopback port, and every committed migration in `drizzle/meta/_journal.json`. They ignore preexisting database URLs and remove their container in `finally`. Route checks require the actual integrated session, bounded-body, validation and audit helpers; no production stubs are supplied. The route test uses `databaseSessionToken` from the existing session fixture and stubs only the external Torn HTTP response; session encryption, JWT verification, repository queries, shared admission, guide handlers and writes remain real. Without the flags, discovery reports explicit skips; a skip is not PG evidence.

Use an **absolute** fixture root with Astro's background lifecycle (relative roots are reapplied by the background process):

```sh
npx astro dev --root "$PWD/tests/guides/fixture" --port 4605 --host 127.0.0.1 --background
GUIDES_BROWSER_ORIGIN=http://127.0.0.1:4605 npm test -- tests/guides/browser.test.ts
GUIDES_BROWSER_ORIGIN=http://127.0.0.1:4605 npm test -- tests/guides/delete-browser.test.ts
npx astro dev stop --root "$PWD/tests/guides/fixture"
```

The browser fixture hydrates the real GuideEditor and calls the real shared Markdown renderer through a fixture-only preview endpoint. Identity and mutation responses are intercepted deliberately to exercise expiry, account changes, conflicts and successful navigation; these are DOM/editor checks, not evidence of a deployed server or live Torn. Published rendering imports the same renderer and CSS. The route/PostgreSQL checks exercise actual server capabilities, sessions, body bounds, collisions, stale writes, attribution and audit correlation separately.

Edits and deletion compare the immutable guide UUID, slug and revision in one database predicate. Edits also check UUID before reporting an unchanged save. Drafts retain the original UUID through recovery and warn when a reopened guide has another UUID, even at the same revision; legacy drafts without identity remain readable but cannot authorize a mutation. Migration `0006_guide_incarnation.sql` adds a generated, non-null unique UUID to existing and future guide rows without changing their content or revisions; it uses PostgreSQL's built-in `gen_random_uuid()` and needs no extension. Apply it before running the updated app. Old editors without a UUID receive a validation rejection and must reopen the guide. The opt-in PostgreSQL suite checks the upgrade with existing synthetic rows, stale edits/deletion after same-slug recreation, and replacement between edit read and write. Delete browser cases retain drafts and a check-library warning for fetch rejection, malformed/unconfirmed replies and JSON server errors; explicit API rejection proof settles only that attempt. An earlier uncertain deletion remains unresolved across a rejected retry unless the target is confirmed gone or deletion succeeds. A retry whose preflight identity verification returns 401 or 503 preserves the earlier deletion warning without sending another DELETE.

The regression cases cover native beforeunload warnings, cancelled discard, recovery after reload/navigation/401, preserving the old draft revision when publication advances, no API key header/storage dependency, blocked storage, logout cleanup, immutable slugs, external-link protections and script/event-handler removal from the real preview DOM. Full application CSP/subpath/browser and physical-device verification belongs to coordinator integration.

Round-one editor regressions hold identity or mutation responses to control completion order: account A's old verification cannot send a create, edit or preview after account B is verified; late save success/failure cannot navigate, relock or clear the new identity's state. Already-sent mutations retain a visible uncertain-outcome notice because ignoring a response cannot undo a server commit. Cases also cover stale mount checks, initial 401 followed by same-account login without reload, obsolete preview errors/loading, clearing during verification, and manual return to the published baseline both before and after recovery. Initial mounting preserves any offered, unrecovered draft.

# Guide workflow checks

Run the small pure tests with `npm test -- tests/guides/drafts.test.ts tests/guides/markdown.test.ts`.

Run the PostgreSQL checks **sequentially** because this track owns fixture port 5465:

```sh
RUN_GUIDES_POSTGRES=1 npm test -- tests/guides/postgres.test.ts
RUN_GUIDES_ROUTES=1 npm test -- tests/guides/routes.test.ts
```

Each creates and removes its own loopback-only disposable `postgres:16-alpine` container with synthetic credentials and no volume. They ignore any preexisting `DATABASE_URL`, create a minimal fixture schema and apply only the pending guide/session proposals inside that fixture. Route checks require the actual integrated session, bounded-body, validation and audit helpers; no production stubs are supplied. The route test stubs the external Torn network response, while session encryption, JWT verification, repository queries, guide handlers and guide writes remain real.

Use an **absolute** fixture root with Astro's background lifecycle (relative roots are reapplied by the background process):

```sh
npx astro dev --root "$PWD/tests/guides/fixture" --port 4605 --host 127.0.0.1 --background
GUIDES_BROWSER_ORIGIN=http://127.0.0.1:4605 npm test -- tests/guides/browser.test.ts
npx astro dev stop --root "$PWD/tests/guides/fixture"
```

The browser fixture hydrates the real GuideEditor and calls the real shared Markdown renderer through a fixture-only preview endpoint. Identity and mutation responses are intercepted deliberately to exercise expiry, account changes, conflicts and successful navigation; these are DOM/editor checks, not evidence of a deployed server or live Torn. Published rendering imports the same renderer and CSS. The route/PostgreSQL checks exercise actual server capabilities, sessions, body bounds, collisions, stale writes, attribution and audit correlation separately.

The regression cases cover native beforeunload warnings, cancelled discard, recovery after reload/navigation/401, preserving the old draft revision when publication advances, no API key header/storage dependency, blocked storage, logout cleanup, immutable slugs, external-link protections and script/event-handler removal from the real preview DOM. Full application CSP/subpath/browser and physical-device verification belongs to coordinator integration.

Round-one editor regressions hold identity or mutation responses to control completion order: account A's old verification cannot send a create, edit or preview after account B is verified; late save success/failure cannot navigate, relock or clear the new identity's state. Already-sent mutations retain a visible uncertain-outcome notice because ignoring a response cannot undo a server commit. Cases also cover stale mount checks, initial 401 followed by same-account login without reload, obsolete preview errors/loading, clearing during verification, and manual return to the published baseline both before and after recovery. Initial mounting preserves any offered, unrecovered draft.

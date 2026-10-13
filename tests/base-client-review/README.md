# Retained client base regressions

Run the component contract matrix:

```sh
python3 /tmp/rosharan-orca-wave1/run-check.py -- env NODE_ENV=development npm test -- tests/base-client-review
```

Run real browser login at root, nontrailing subpath and trailing subpath:

```sh
python3 /tmp/rosharan-orca-wave1/run-check.py -- node tests/base-client-review/run-browser.mjs
```

The disposable Astro fixture on port 4518 imports production AuthGate, UserProfile, login/logout handlers and middleware. Its only external-service replacement is the Torn module alias in its own config; it validates the dummy key and upstream URL and returns a fixture family member. Each browser starts without a JWT or cached verification, submits the real form, checks the successful endpoint response and HttpOnly cookie, then waits for an authenticated server reload. It then uses UserProfile's Leave button and checks the real logout response, session removal and returning login form. The runner starts each dev server with `astro dev --background` and stops it in `finally`. No database, `.env`, deployment or Torn network call is involved.

The component tests execute the actual retained client handlers for login/key replacement, both logout callers, profile permission checks, guide creation and saved-guide navigation. Literal expected URLs cover all three base forms independently of the helper.

# Mobile design fix round 1 — payout label in name

## Scope and cause

Delivery baseline: `43e2fbdffed26aef46469f469a5f5f4eb9b73b7f`. Independent review: `f4d196bc79b24bfb0ea06fc170a05d416abcb50c`, supplied locally at `/tmp/rosharan-audit-completion/reviews/mobile-design-review.md`, finding F1/P2.

The shared `PayoutPanel.paymentActions` helper replaced the visible button names with member-specific ARIA names that interrupted the complete visible phrases. The only product changes are two `aria-label` strings: `Confirm paid for ${row.member}` and `Correct status for ${row.member}`. Handlers, disabled conditions, payout arithmetic, parent state, mutation guards, errors and announcements are unchanged.

Used Orca orchestration, systematic debugging, test-driven development and verification before completion. Existing repository framework-component guidance and the current React island/fixture were inspected locally; no external documentation or network service was contacted. No nested workers were used.

## Exact red/green evidence

The new test renders the actual `PayoutPanel` in the existing synthetic Astro fixture, with no source-extracted replacement buttons. It checks enabled ready actions, reads their visible text, normalizes whitespace/case, and reads exposed button names through Chromium `Accessibility.getFullAXTree`; each name must contain the complete visible phrase and `Kaladin Stormblessed`. It also requires exactly one exposed member action per responsive presentation, excluding the CSS-hidden counterpart.

Started the unique, previously unused 4606 fixture with:

```sh
./node_modules/.bin/astro dev --root "$PWD/tests/mobile-design/fixture" --host 127.0.0.1 --port 4606 --background
```

**RED, before either production edit:**

```sh
node --test --test-force-exit --test-name-pattern='ready payout AX names' tests/mobile-design/browser.test.mjs
```

Result: **0 passed, 1 failed** at the intended assertion, `each ready payment AX name must contain its complete visible phrase and member`. All four recorded mismatches were:

| Width | Visible normalized phrase | Actual AX name before fix |
| --- | --- | --- |
| 320 | confirm paid | Confirm Kaladin Stormblessed paid |
| 320 | correct status | Correct payment status for Kaladin Stormblessed |
| 1440 | confirm paid | Confirm Kaladin Stormblessed paid |
| 1440 | correct status | Correct payment status for Kaladin Stormblessed |

After changing only the two production labels, the same AX test passed with `Confirm paid for Kaladin Stormblessed` and `Correct status for Kaladin Stormblessed` at both widths. The first combined run also exposed a test-only strict-locator error in the expanded pending check: the payment link matched both responsive DOM copies. Adding the existing visible-element filter corrected that harness error; no product change was needed. The subsequent isolated pending/correction/error test passed at both widths. A later combined verification was invalidated when the fixture was stopped before the test process finished, causing a reload timeout; the fixture was restarted and that verification was repeated to completion without product/test changes.

**Final focused GREEN:**

```sh
node --test --test-force-exit --test-name-pattern='ready payout AX names|payout pending' tests/mobile-design/browser.test.mjs
```

Result: **2 passed, 0 failed/skipped**. The AX checks cover accepted/unpaid confirmation and paid correction at 320×900 and 1440×900. Held synthetic 503 responses verify the existing polite `Saving payout change…` status, `Saving…` confirmation text, disabled actions/inputs, removed pending payment href, no duplicate keyboard submission, associated reload/error text, correction cancel and reason Tab/Enter, and keyboard activation of `Reload report` after both confirmation and correction uncertainty. Reload restores ready synthetic report actions without submitting another mutation.

Additional focused verification:

```sh
node --import tsx --test tests/payout-ui-review/client.test.ts tests/payout-uncertainty/client.test.ts
node --check tests/mobile-design/browser.test.mjs
git diff --check
```

Mutation-client result: **21 passed, 0 failed/skipped**. JavaScript syntax and whitespace checks passed. No full suite, build, database test, image generation or screenshot capture was run for this bounded correction. Raw execution output was retained locally as `/tmp/mobile-design-fix1-red.log`, `/tmp/mobile-design-fix1-green.log` (initial combined run including the harness error), `/tmp/mobile-design-fix1-keyboard.log`, `/tmp/mobile-design-fix1-interrupted.log` (premature server-stop timeout), `/tmp/mobile-design-fix1-final.log` and `/tmp/mobile-design-fix1-client.log`; the tables and outcomes above are the durable evidence.

## Lifecycle and limits

`astro dev status` verified the fixture at `http://127.0.0.1:4606`, initial PID 62045, and `astro dev logs` showed successful fixture requests. The verification restart used the same background command and unique port, PID 78948. The fixture was finally stopped with `astro dev stop --root "$PWD/tests/mobile-design/fixture"`, followed by a stopped status check. Browser requests outside the fixture origin were aborted and APIs were synthetic/intercepted; no real keys, user database, external service, dependency installation, push or issue changes were involved.

This closes the reviewed F1 mismatch within the actual component's mobile/desktop Chromium fixture. It does not add physical-device, speech-input-product or screen-reader evidence, and the independent review's broader integration/assistive-technology gates remain coordinator-owned.

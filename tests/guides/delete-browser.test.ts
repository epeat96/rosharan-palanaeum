import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const origin = process.env.GUIDES_BROWSER_ORIGIN;

test('guide deletion is editor-only, confirms before sending, preserves conflicts and clears draft after success', { skip: !origin, timeout: 30000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext();
    await context.route('**/*', route => new URL(route.request().url()).origin === new URL(origin!).origin ? route.continue() : route.abort());
    const page = await context.newPage();
    await page.route('**/api/users/me', route => route.fulfill({ json: { id: 123, factionId: 55523, can_edit_guides: true } }));
    let deletes = 0, conflict = true;
    await page.route('**/api/guides', route => {
      assert.equal(route.request().method(), 'DELETE');
      assert.deepEqual(route.request().postDataJSON(), { originalSlug: 'stable', expectedRevision: 3, guideId: 'e168a609-c7ec-46ae-a7e4-f600717622b4' });
      assert.equal(route.request().headers()['x-torn-apikey'], undefined);
      deletes++;
      return conflict ? route.fulfill({ status: 409, json: { error: 'This guide changed. Open the latest guide before deleting it.', deletionRejected: true } }) : route.fulfill({ json: { success: true } });
    });
    await page.goto(origin!);
    assert.equal(await page.getByRole('button', { name: 'Delete guide', exact: true }).count(), 0);
    await page.goto(origin! + '/edit');
    const button = page.getByRole('button', { name: 'Delete guide', exact: true });
    await button.waitFor();
    page.once('dialog', dialog => { assert.match(dialog.message(), /cannot be undone/i); void dialog.dismiss(); });
    await button.click(); assert.equal(deletes, 0, 'cancel must not send deletion');
    await page.getByLabel('Content (Markdown)').fill('Unsaved private draft');
    await page.waitForFunction(() => Object.values(localStorage).some(value => value.includes('Unsaved private draft')));
    page.once('dialog', dialog => void dialog.accept());
    await button.click();
    await page.getByRole('alert').filter({ hasText: /guide changed/i }).waitFor();
    assert.equal(await page.getByLabel('Content (Markdown)').inputValue(), 'Unsaved private draft');
    assert.equal(deletes, 1); assert.ok(page.url().endsWith('/edit'));
    assert.equal(await page.getByRole('alert').filter({ hasText: /guide may have been deleted/i }).count(), 0, 'a conflict proves rejection');
    conflict = false;
    page.once('dialog', dialog => void dialog.accept());
    await button.click();
    await page.waitForURL(origin! + '/');
    assert.equal(deletes, 2);
    assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('rosharan-guide-draft:')).length), 0);
    await context.close();
  } finally { await browser.close(); }
});

for (const failure of ['fetch rejection', 'malformed JSON', 'unconfirmed success', 'JSON 500', 'JSON 502', 'unexpected rejection', 'unmarked conflict'] as const) {
  test(`uncertain deletion retains warning and draft after ${failure}`, { skip: !origin, timeout: 30000 }, async () => {
    const browser = await chromium.launch({ headless: true });
    try {
      const context = await browser.newContext();
      await context.route('**/*', route => new URL(route.request().url()).origin === new URL(origin!).origin ? route.continue() : route.abort());
      const page = await context.newPage();
      await page.route('**/api/users/me', route => route.fulfill({ json: { id: 123, factionId: 55523, can_edit_guides: true } }));
      await page.route('**/api/guides', route => {
        if (failure === 'fetch rejection') return route.abort('connectionreset');
        if (failure === 'malformed JSON') return route.fulfill({ status: 200, contentType: 'application/json', body: '{' });
        if (failure === 'unconfirmed success') return route.fulfill({ json: { success: false } });
        return route.fulfill({ status: failure === 'JSON 500' ? 500 : failure === 'JSON 502' ? 502 : failure === 'unmarked conflict' ? 409 : 418, json: { error: 'Unable to complete request' } });
      });
      await page.goto(origin! + '/edit');
      const content = page.getByLabel('Content (Markdown)');
      await content.fill('Draft retained after uncertain deletion');
      await page.waitForFunction(() => Object.values(localStorage).some(value => value.includes('Draft retained after uncertain deletion')));
      const sent = page.waitForRequest('**/api/guides');
      page.once('dialog', dialog => void dialog.accept());
      await page.getByRole('button', { name: 'Delete guide', exact: true }).click();
      await sent;
      await page.waitForFunction(() => !document.querySelector<HTMLButtonElement>('[data-delete-guide]')?.disabled);
      const warning = page.getByRole('alert').filter({ hasText: /guide may have been deleted/i });
      assert.equal(await warning.count(), 1, 'an unconfirmed deletion must show the uncertainty warning');
      assert.match(await warning.innerText(), /check the guide library before trying again/i);
      assert.equal(await content.inputValue(), 'Draft retained after uncertain deletion');
      assert.ok(page.url().endsWith('/edit'));
      assert.ok(await page.evaluate(() => Object.values(localStorage).some(value => value.includes('Draft retained after uncertain deletion'))));
      // A subsequent verifier must not erase an unresolved outcome notice.
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await page.waitForFunction(() => !document.querySelector<HTMLButtonElement>('[data-delete-guide]')?.disabled);
      assert.equal(await warning.count(), 1);
      await context.close();
    } finally { await browser.close(); }
  });
}

for (const status of [400, 401, 403, 404, 408, 409, 413, 499]) {
  test(`a proven deletion rejection (${status}) retains the draft without an uncertain outcome`, { skip: !origin, timeout: 30000 }, async () => {
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage();
      await page.route('**/api/users/me', route => route.fulfill({ json: { id: 123, factionId: 55523, can_edit_guides: true } }));
      await page.route('**/api/guides', route => route.fulfill({ status, json: { error: 'Deletion rejected before mutation', deletionRejected: true } }));
      await page.goto(origin! + '/edit');
      await page.getByLabel('Content (Markdown)').fill('Kept draft after rejection');
      await page.waitForFunction(() => Object.values(localStorage).some(value => value.includes('Kept draft after rejection')));
      page.once('dialog', dialog => void dialog.accept());
      await page.getByRole('button', { name: 'Delete guide', exact: true }).click();
      await page.getByRole('alert').filter({ hasText: 'Deletion rejected before mutation' }).waitFor();
      assert.equal(await page.getByRole('alert').filter({ hasText: /guide may have been deleted/i }).count(), 0);
      assert.equal(await page.getByLabel('Content (Markdown)').inputValue(), 'Kept draft after rejection');
      assert.ok(await page.evaluate(() => Object.values(localStorage).some(value => value.includes('Kept draft after rejection'))));
      assert.ok(page.url().endsWith('/edit'));
      // A focus verification would expose a wrongly retained pending delete.
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await page.waitForFunction(() => !document.querySelector<HTMLButtonElement>('[data-delete-guide]')?.disabled);
      assert.equal(await page.getByRole('alert').filter({ hasText: /guide may have been deleted/i }).count(), 0);
    } finally { await browser.close(); }
  });
}

test('read-only and changed accounts cannot send guide deletion', { skip: !origin, timeout: 30000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    let allowed = false, changed = false, deletes = 0;
    await page.route('**/api/users/me', route => route.fulfill({ json: { id: changed ? 999 : 123, factionId: 55523, can_edit_guides: allowed } }));
    await page.route('**/api/guides', route => { deletes++; return route.fulfill({ json: { success: true } }); });
    await page.goto(origin! + '/edit');
    await page.getByRole('alert').filter({ hasText: /no longer have permission/i }).waitFor();
    const button = page.getByRole('button', { name: 'Delete guide', exact: true });
    assert.ok(await button.count() === 0 || await button.isDisabled());
    allowed = true; await page.reload();
    await button.waitFor(); await page.waitForFunction(() => !document.querySelector<HTMLButtonElement>('[data-delete-guide]')?.disabled);
    changed = true;
    page.once('dialog', dialog => void dialog.accept());
    await button.click();
    await page.getByRole('alert').filter({ hasText: /different account/i }).waitFor();
    assert.equal(deletes, 0, 'fresh identity check must reject an account switch before DELETE');
  } finally { await browser.close(); }
});

test('a late deletion response cannot navigate after the signed-in account changes', { skip: !origin, timeout: 30000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  let release!: () => Promise<void>;
  try {
    const page = await browser.newPage();
    let changed = false;
    await page.route('**/api/users/me', route => route.fulfill({ json: { id: changed ? 999 : 123, factionId: 55523, can_edit_guides: true } }));
    let received!: () => void;
    const pending = new Promise<void>(resolve => { received = resolve; });
    await page.route('**/api/guides', route => { release = () => route.fulfill({ json: { success: true } }); received(); });
    await page.goto(origin! + '/edit');
    page.once('dialog', dialog => void dialog.accept());
    await page.getByRole('button', { name: 'Delete guide', exact: true }).click();
    await pending;
    changed = true;
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('rosharan_session_changed', { detail: { reason: 'login' } })));
    await page.getByRole('alert').filter({ hasText: /different account/i }).waitFor();
    await page.getByRole('alert').filter({ hasText: /guide may have been deleted/i }).waitFor();
    await release();
    await page.waitForLoadState('networkidle');
    assert.ok(page.url().endsWith('/edit'), 'late success belongs to the previous account and cannot navigate');
    assert.equal(await page.getByLabel('Title', { exact: true }).isDisabled(), true);
  } finally { await release?.().catch(() => {}); await browser.close(); }
});

for (const status of [401, 503]) {
  test(`delete retry preserves unresolved warning when verification returns ${status}`, { skip: !origin, timeout: 30000 }, async () => {
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage();
      let verificationStatus = 200, deletes = 0;
      await page.route('**/api/users/me', route => route.fulfill({ status: verificationStatus,
        json: verificationStatus === 200 ? { id: 123, factionId: 55523, can_edit_guides: true } : { error: 'Verification failed' } }));
      await page.route('**/api/guides', route => { deletes++; return route.fulfill({ status: 500, json: { error: 'Unconfirmed deletion' } }); });
      await page.goto(origin! + '/edit');
      await page.getByLabel('Content (Markdown)').fill('Keep retry draft');
      page.once('dialog', dialog => void dialog.accept());
      const button = page.getByRole('button', { name: 'Delete guide', exact: true });
      await button.click();
      const warning = page.getByRole('alert').filter({ hasText: /guide may have been deleted/i });
      await warning.waitFor();
      verificationStatus = status;
      page.once('dialog', dialog => void dialog.accept());
      await button.click();
      await page.getByRole('alert').filter({ hasText: status === 401 ? /Sign in again with the same account/ : /Cannot check your sign-in/ }).waitFor();
      assert.equal(deletes, 1, 'failed verification must not send another DELETE');
      assert.equal(await warning.count(), 1, 'preflight failure cannot resolve the earlier uncertain deletion');
      assert.equal(await page.getByLabel('Content (Markdown)').inputValue(), 'Keep retry draft');
      assert.ok(await page.evaluate(() => Object.values(localStorage).some(value => value.includes('Keep retry draft'))));
    } finally { await browser.close(); }
  });
}

for (const status of [200, 404]) {
  test(`confirmed retry result (${status}) resolves earlier deletion uncertainty`, { skip: !origin, timeout: 30000 }, async () => {
    const browser = await chromium.launch({ headless: true });
    try {
      const page = await browser.newPage();
      await page.route('**/api/users/me', route => route.fulfill({ json: { id:123, factionId:55523, can_edit_guides:true } }));
      let deletes = 0;
      await page.route('**/api/guides', route => {
        deletes++;
        return deletes === 1 ? route.fulfill({ status:500, json: { error:'Unconfirmed deletion' } })
          : status === 200 ? route.fulfill({ json: { success:true } })
          : route.fulfill({ status, json: { error:'Known rejection', deletionRejected:true } });
      });
      await page.goto(origin! + '/edit');
      await page.getByLabel('Content (Markdown)').fill('Retry draft');
      const button = page.getByRole('button', { name:'Delete guide', exact:true });
      page.once('dialog', dialog => void dialog.accept());
      await button.click();
      await page.getByRole('alert').filter({ hasText:/guide may have been deleted/i }).waitFor();
      page.once('dialog', dialog => void dialog.accept());
      await button.click();
      if (status === 200) {
        await page.waitForURL(origin! + '/');
        assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('rosharan-guide-draft:')).length), 0);
      } else {
        await page.getByRole('alert').filter({ hasText:'Known rejection' }).waitFor();
        assert.equal(await page.getByRole('alert').filter({ hasText:/guide may have been deleted/i }).count(), 0);
        assert.equal(await page.getByLabel('Content (Markdown)').inputValue(), 'Retry draft');
        await page.evaluate(() => window.dispatchEvent(new Event('focus')));
        await page.waitForFunction(() => !document.querySelector<HTMLButtonElement>('[data-delete-guide]')?.disabled);
        assert.equal(await page.getByRole('alert').filter({ hasText:/guide may have been deleted/i }).count(), 0);
      }
      assert.equal(deletes, 2);
    } finally { await browser.close(); }
  });
}

for (const status of [400, 401, 403, 409]) {
  test(`a proven retry rejection (${status}) cannot settle an earlier unknown deletion`, { skip: !origin, timeout: 30000 }, async () => {
    const browser = await chromium.launch({ headless:true });
    try {
      const page = await browser.newPage();
      await page.route('**/api/users/me', route => route.fulfill({ json: { id:123, factionId:55523, can_edit_guides:true } }));
      let deletes = 0;
      await page.route('**/api/guides', route => {
        deletes++;
        return deletes === 1 ? route.fulfill({ status:500, json: { error:'Unconfirmed deletion' } })
          : route.fulfill({ status, json: { error:'Retry rejected', deletionRejected:true } });
      });
      await page.goto(origin! + '/edit');
      const button = page.getByRole('button', { name:'Delete guide', exact:true });
      page.once('dialog', dialog => void dialog.accept()); await button.click();
      const warning = page.getByRole('alert').filter({ hasText:/guide may have been deleted/i });
      await warning.waitFor();
      page.once('dialog', dialog => void dialog.accept()); await button.click();
      await page.getByRole('alert').filter({ hasText:'Retry rejected' }).waitFor();
      assert.equal(deletes, 2);
      assert.equal(await warning.count(), 1, 'rejecting this retry does not prove the earlier request failed');
      await page.evaluate(() => window.dispatchEvent(new Event('focus')));
      await page.waitForFunction(() => !document.querySelector<HTMLButtonElement>('[data-delete-guide]')?.disabled);
      assert.equal(await warning.count(), 1);
    } finally { await browser.close(); }
  });
}

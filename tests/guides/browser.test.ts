import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const origin = process.env.GUIDES_BROWSER_ORIGIN;

// Resolve a response only after a later identity event has completed. These
// schedules exercise the real editor; only the HTTP boundary is controlled.
for (const path of ['', '/edit']) {
  for (const action of ['save', 'preview']) {
    test(`late account-A verification cannot ${action} after account B is verified (${path || 'create'})`, { skip: !origin, timeout: 30000 }, async () => {
      const browser = await chromium.launch({ headless: true });
      try {
        const page = await browser.newPage();
        let hold = false;
        let release!: () => Promise<void>;
        let received!: () => void;
        const pending = new Promise<void>(resolve => { received = resolve; });
        const writes: string[] = [];
        await page.route('**/api/users/me', async route => {
          if (hold) {
            hold = false;
            release = () => route.fulfill({ json: { id:123, factionId:55523, can_edit_guides:true } });
            received();
          } else await route.fulfill({ json: { id:123, factionId:55523, can_edit_guides:true } });
        });
        await page.route(/\/api\/guides(?:\/preview)?$/, route => {
          writes.push(route.request().url());
          return route.fulfill({ status:409, json: { error:'Unexpected stale operation' } });
        });
        await page.goto(origin! + path);
        await page.getByLabel('Title', { exact:true }).fill('Account A private draft');
        await page.getByLabel('Description', { exact:true }).fill('Private summary');
        await page.getByLabel('Content (Markdown)').fill('Private body');
        hold = true;
        await page.getByRole('button', { name:action === 'preview' ? 'Preview' : path ? 'Save Changes' : 'Publish Guide', exact:true }).click();
        await pending;
        assert.equal(await page.getByLabel('Title', { exact:true }).isDisabled(), true, 'fresh identity verification locks editing immediately');
        // This later verifier wins before the submit/preview verifier returns A.
        await page.route('**/api/users/me', route => route.fulfill({ json: { id:999, factionId:55523, can_edit_guides:true } }));
        await page.evaluate(() => window.dispatchEvent(new CustomEvent('rosharan_session_changed', { detail:{ reason:'login' } })));
        await page.getByRole('alert').filter({ hasText:/different account/i }).waitFor();
        await release();
        await page.waitForLoadState('networkidle');
        assert.deepEqual(writes, [], 'stale account-A continuation must never send content under the current cookie');
        assert.equal(await page.getByLabel('Title', { exact:true }).inputValue(), path ? 'Published title' : '');
        assert.equal(await page.getByLabel('Title', { exact:true }).isDisabled(), true);
        assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('rosharan-guide-draft:')).length), 0);
      } finally { await browser.close(); }
    });
  }
}

test('returning to the published baseline removes autosave while initial recovery survives mounting', { skip: !origin, timeout: 30000 }, async () => {
  const browser = await chromium.launch({ headless:true });
  try {
    const page = await browser.newPage();
    page.on('dialog', dialog => void dialog.accept());
    await page.route('**/api/users/me', route => route.fulfill({ json: { id:123, factionId:55523, can_edit_guides:true } }));
    await page.goto(origin! + '/edit');
    await page.getByLabel('Content (Markdown)').fill('Obsolete autosave');
    await page.waitForFunction(() => Object.values(localStorage).some(raw => raw.includes('Obsolete autosave')));
    await page.getByLabel('Content (Markdown)').fill('Original content');
    await page.waitForLoadState('networkidle');
    assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('rosharan-guide-draft:')).length), 0, 'direct reversion must remove obsolete recovery content');
    await page.reload();
    await page.waitForLoadState('networkidle');
    assert.equal(await page.getByRole('button', { name:'Recover draft', exact:true }).count(), 0);
    await page.getByLabel('Content (Markdown)').fill('Obsolete autosave');
    await page.waitForFunction(() => Object.values(localStorage).some(raw => raw.includes('Obsolete autosave')));
    await page.reload();
    await page.getByRole('button', { name:'Recover draft', exact:true }).waitFor();
    assert.equal(await page.evaluate(() => Object.values(localStorage).some(raw => raw.includes('Obsolete autosave'))), true, 'mount must preserve the offered draft before recovery');
    await page.getByRole('button', { name:'Recover draft', exact:true }).click();
    await page.getByLabel('Content (Markdown)').fill('Original content');
    await page.waitForLoadState('networkidle');
    assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('rosharan-guide-draft:')).length), 0, 'explicit reversion must remove obsolete recovery content');
    await page.reload();
    await page.waitForLoadState('networkidle');
    assert.equal(await page.getByRole('button', { name:'Recover draft', exact:true }).count(), 0);
    assert.equal(await page.getByLabel('Content (Markdown)').inputValue(), 'Original content');
  } finally { await browser.close(); }
});

for (const staleStatus of [401, 200]) {
  test(`a superseded mount verifier cannot erase recovery or replace a current session (${staleStatus})`, { skip: !origin, timeout:30000 }, async () => {
    const browser = await chromium.launch({ headless:true });
    try {
      const page = await browser.newPage();
      page.on('dialog', dialog => void dialog.accept());
      let hold = false;
      let release!: () => Promise<void>;
      let received!: () => void;
      const pending = new Promise<void>(resolve => { received = resolve; });
      await page.route('**/api/users/me', route => {
        if (hold) {
          hold = false;
          release = () => route.fulfill({ status:staleStatus, json:{ id:999, factionId:55523, can_edit_guides:true } });
          received();
        } else return route.fulfill({ json:{ id:123, factionId:55523, can_edit_guides:true } });
      });
      await page.goto(origin! + '/edit');
      await page.getByLabel('Content (Markdown)').fill('Recovery must survive stale verification');
      await page.waitForFunction(() => Object.values(localStorage).some(raw => raw.includes('Recovery must survive stale verification')));
      hold = true;
      await page.reload();
      await pending;
      const currentResponse = page.waitForResponse('**/api/users/me');
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('rosharan_session_changed', { detail:{ reason:'login' } })));
      await (await currentResponse).finished();
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await page.getByRole('button', { name:'Recover draft', exact:true }).count(), 1, 'the current verifier must initialize recovery even while the mount verifier is pending');
      await release();
      await page.waitForLoadState('networkidle');
      assert.equal(await page.getByRole('alert').count(), 0);
      assert.equal(await page.getByRole('button', { name:'Recover draft', exact:true }).count(), 1);
      await page.getByRole('button', { name:'Recover draft', exact:true }).click();
      assert.equal(await page.getByLabel('Content (Markdown)').inputValue(), 'Recovery must survive stale verification');
      assert.equal(await page.getByLabel('Title', { exact:true }).isDisabled(), false);
    } finally { await browser.close(); }
  });
}

test('an obsolete preview cannot clear the newer preview loading state', { skip: !origin, timeout:30000 }, async () => {
  const browser = await chromium.launch({ headless:true });
  try {
    const page = await browser.newPage();
    const releases: (() => Promise<void>)[] = [];
    await page.route('**/api/users/me', route => route.fulfill({ json:{ id:123, factionId:55523, can_edit_guides:true } }));
    await page.route('**/api/guides/preview', route => {
      const first = releases.length === 0;
      releases.push(() => route.fulfill({ status:first ? 401 : 200, json:first ? { error:'Old preview' } : { html:'<h2>Current preview</h2>' } }));
    });
    await page.goto(origin! + '/edit');
    await page.getByRole('button', { name:'Preview', exact:true }).click();
    await assertEventually(() => releases.length === 1);
    await page.getByLabel('Content (Markdown)').fill('Newer preview');
    assert.equal(await page.getByRole('button', { name:/preview/i }).isDisabled(), false);
    await page.getByRole('button', { name:'Preview', exact:true }).click();
    await assertEventually(() => releases.length === 2);
    const oldResponse = page.waitForResponse('**/api/guides/preview');
    await releases[0]();
    await (await oldResponse).finished();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await page.getByRole('button', { name:'Preparing preview…', exact:true }).isDisabled(), true);
    assert.equal(await page.getByRole('alert').count(), 0);
    await releases[1]();
    await page.getByRole('region', { name:'Guide preview' }).getByRole('heading', { name:'Current preview' }).waitFor();
  } finally { await browser.close(); }
});

async function assertEventually(condition: () => boolean) {
  // Node-side request interception has no DOM locator to await.
  for (let i = 0; i < 100 && !condition(); i++) await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(condition(), true, 'expected controlled browser request');
}

for (const hasDraft of [false, true]) {
  test(`initial 401 then same-account login initializes the mounted editor without reload (draft=${hasDraft})`, { skip: !origin, timeout:30000 }, async () => {
    const browser = await chromium.launch({ headless:true });
    try {
      const page = await browser.newPage();
      page.on('dialog', dialog => void dialog.accept());
      let authenticated = hasDraft;
      await page.route('**/api/users/me', route => route.fulfill({ status:authenticated ? 200 : 401,
        json:authenticated ? { id:123, factionId:55523, can_edit_guides:true } : { error:'Unauthorized' } }));
      await page.goto(origin! + '/edit');
      if (hasDraft) {
        await page.getByLabel('Content (Markdown)').fill('Draft from the expired session');
        await page.waitForFunction(() => Object.values(localStorage).some(raw => raw.includes('Draft from the expired session')));
        authenticated = false;
        await page.reload();
      }
      await page.getByRole('link', { name:'Sign in to continue', exact:true }).waitFor();
      authenticated = true;
      const verified = page.waitForResponse('**/api/users/me');
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('rosharan_session_changed', { detail:{ reason:'login' } })));
      await (await verified).finished();
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.equal(await page.getByRole('alert').count(), 0);
      assert.equal(await page.getByRole('button', { name:'Recover draft', exact:true }).count(), hasDraft ? 1 : 0);
      if (hasDraft) {
        await page.getByRole('button', { name:'Recover draft', exact:true }).click();
        assert.equal(await page.getByLabel('Content (Markdown)').inputValue(), 'Draft from the expired session');
      }
      assert.equal(await page.getByRole('button', { name:'Save Changes', exact:true }).isDisabled(), false, 'same-account reauthentication must unlock the editor');
    } finally { await browser.close(); }
  });
}

test('clearing drafts during save verification cancels the operation and lets verification unlock the clean editor', { skip: !origin, timeout:30000 }, async () => {
  const browser = await chromium.launch({ headless:true });
  try {
    const page = await browser.newPage();
    page.on('dialog', dialog => void dialog.accept());
    let hold = false;
    let release!: () => Promise<void>;
    let received!: () => void;
    const pending = new Promise<void>(resolve => { received = resolve; });
    const writes: string[] = [];
    await page.route('**/api/users/me', route => {
      if (hold) {
        release = () => route.fulfill({ json:{ id:123, factionId:55523, can_edit_guides:true } }); received();
      } else return route.fulfill({ json:{ id:123, factionId:55523, can_edit_guides:true } });
    });
    await page.route('**/api/guides', route => { writes.push(route.request().postData()!); return route.fulfill({ status:409, json:{ error:'Cancelled save dispatched' } }); });
    await page.goto(origin! + '/edit');
    await page.getByLabel('Title', { exact:true }).fill('Discarded while checking');
    hold = true;
    await page.getByRole('button', { name:'Save Changes', exact:true }).click();
    await pending;
    await page.getByRole('button', { name:'Clear browser drafts', exact:true }).click();
    await release();
    await page.waitForLoadState('networkidle');
    assert.deepEqual(writes, []);
    assert.equal(await page.getByLabel('Title', { exact:true }).inputValue(), 'Published title');
    assert.equal(await page.getByLabel('Title', { exact:true }).isDisabled(), false);
    assert.equal(await page.getByRole('alert').count(), 0);
  } finally { await browser.close(); }
});

for (const status of [201, 401, 409]) {
  test(`already-sent save keeps uncertainty and ignores a late ${status} after account switch`, { skip: !origin, timeout: 30000 }, async () => {
    const browser = await chromium.launch({ headless:true });
    try {
      const page = await browser.newPage();
      let id = 123;
      let release!: () => Promise<void>;
      let received!: () => void;
      const pending = new Promise<void>(resolve => { received = resolve; });
      await page.route('**/api/users/me', route => route.fulfill({ json:{ id, factionId:55523, can_edit_guides:true } }));
      await page.route('**/api/guides', route => {
        release = () => route.fulfill({ status, json:{ slug:'late-success', error:'Late save failure' } });
        received();
      });
      await page.goto(origin! + '/edit');
      await page.getByLabel('Title', { exact:true }).fill('Account A mutation already dispatched');
      await page.getByRole('button', { name:'Save Changes', exact:true }).click();
      await pending;
      id = 999;
      await page.evaluate(() => window.dispatchEvent(new CustomEvent('rosharan_session_changed', { detail:{ reason:'login' } })));
      await page.getByRole('alert').filter({ hasText:/different account/i }).waitFor();
      await release();
      await page.waitForLoadState('networkidle');
      assert.equal(page.url(), origin! + '/edit', 'late success must not navigate the new identity');
      assert.equal(await page.getByLabel('Title', { exact:true }).isDisabled(), true);
      assert.equal(await page.getByRole('alert').filter({ hasText:'Late save failure' }).count(), 0);
      assert.equal(await page.getByRole('link', { name:'Sign in to continue', exact:true }).count(), 0);
      assert.equal(await page.getByRole('alert').filter({ hasText:/guide may have been saved/i }).count(), 1, 'an already-sent write has an uncertain server outcome');
      assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('rosharan-guide-draft:')).length), 0);
    } finally { await browser.close(); }
  });
}

test('discarding while a preview is in flight suppresses its late error', { skip: !origin, timeout:30000 }, async () => {
  const browser = await chromium.launch({ headless:true });
  try {
    const page = await browser.newPage();
    page.on('dialog', dialog => void dialog.accept());
    let release!: () => Promise<void>;
    let received!: () => void;
    const pending = new Promise<void>(resolve => { received = resolve; });
    await page.route('**/api/users/me', route => route.fulfill({ json:{ id:123, factionId:55523, can_edit_guides:true } }));
    await page.route('**/api/guides/preview', route => {
      release = () => route.fulfill({ status:401, json:{ error:'Obsolete preview failure' } }); received();
    });
    await page.goto(origin! + '/edit');
    await page.getByLabel('Content (Markdown)').fill('Unfinished preview');
    await page.getByRole('button', { name:'Preview', exact:true }).click();
    await pending;
    await page.getByRole('button', { name:'Discard changes', exact:true }).click();
    await release();
    await page.waitForLoadState('networkidle');
    assert.equal(await page.getByLabel('Content (Markdown)').inputValue(), 'Original content');
    assert.equal(await page.getByLabel('Title', { exact:true }).isDisabled(), false);
    assert.equal(await page.getByRole('alert').count(), 0, 'discard invalidates preview errors and expiry effects');
  } finally { await browser.close(); }
});
test('real React editor: safe DOM preview, draft reload/navigation/reauth, identity isolation, rename and conflict protection', { skip: !origin, timeout: 90000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();
  let id = 123, authenticated = true, saveStatus = 401;
  const writes: { method: string; body: any; headers: Record<string,string> }[] = [];
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const dialogTypes: string[] = [];
  page.on('dialog', dialog => { dialogTypes.push(dialog.type()); void dialog.accept(); });
  await context.route('**/api/users/me', route => route.fulfill({ status: authenticated ? 200 : 401,
    json: authenticated ? { id, factionId: 55523, can_edit_guides: true } : { error:'Unauthorized' } }));
  await context.route('**/api/guides', route => {
    writes.push({ method: route.request().method(), body: route.request().postDataJSON(), headers: route.request().headers() });
    return route.fulfill({ status: saveStatus, json: { error: saveStatus === 401 ? 'Unauthorized' : 'Guide changed. Reload before saving.' } });
  });
  try {
    await page.goto(origin!);
    await page.getByRole('heading', { name:'Create Guide', exact:true }).waitFor();
    await page.getByLabel('Title', { exact:true }).fill('Draft title');
    await page.getByLabel('Description', { exact:true }).fill('Draft summary');
    const hostile = '## Safe heading\n\n**Bold** and [external](https://example.test)\n\n<script>window.guidePwned=1</script><img src="x" onerror="window.guidePwned=1"><a href="javascript:alert(1)" onclick="window.guidePwned=1">bad</a>';
    await page.getByLabel('Content (Markdown)').fill(hostile);
    await page.getByRole('button', { name:'Preview', exact:true }).click();
    const preview = page.getByRole('region', { name:'Guide preview' });
    await preview.getByRole('heading', { name:'Safe heading' }).waitFor();
    assert.equal(await preview.locator('script,iframe,[onerror],[onclick],[href^="javascript:"]').count(),0);
    assert.equal(await page.evaluate(() => (window as any).guidePwned), undefined);
    assert.equal(await preview.getByRole('link', { name:'external' }).getAttribute('rel'),'noopener noreferrer');
    await page.reload();
    await page.getByRole('button', { name:'Recover draft', exact:true }).click();
    assert.equal(await page.getByLabel('Title', { exact:true }).inputValue(),'Draft title');
    assert.equal(await page.getByLabel('Content (Markdown)').inputValue(),hostile);
    await page.getByRole('button', { name:'Publish Guide', exact:true }).click();
    await page.getByRole('link', { name:'Sign in to continue', exact:true }).waitFor();
    assert.equal(writes[0].method,'POST');
    assert.equal(writes[0].headers['x-torn-apikey'],undefined);
    const stored = await page.evaluate(() => JSON.stringify(Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('rosharan-guide-draft:')))));
    assert.doesNotMatch(stored,/apiKey|rosharan_torn_api_key|cookie|token/);
    await page.getByRole('link', { name:'Leave editor' }).click();
    await page.getByRole('link', { name:'Return to editor' }).click();
    await page.getByRole('button', { name:'Recover draft', exact:true }).click();
    assert.equal(await page.getByLabel('Title', { exact:true }).inputValue(),'Draft title');
    await page.reload();
    authenticated = false;
    await page.reload();
    await page.getByRole('link', { name:'Sign in to continue', exact:true }).waitFor();
    assert.equal(await page.getByRole('button', { name:'Recover draft', exact:true }).count(),0);
    authenticated = true;
    await page.reload();
    await page.getByRole('button', { name:'Recover draft', exact:true }).click();
    assert.equal(await page.getByLabel('Content (Markdown)').inputValue(),hostile);
    // A different verified user cannot recover the previous user's content.
    id = 999;
    await page.reload();
    await page.getByRole('alert').filter({ hasText:/different account/i }).waitFor();
    assert.equal(await page.getByRole('button', { name:'Recover draft', exact:true }).count(),0);
    assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('rosharan-guide-draft:')).length),0);
    id = 123;
    await page.goto(origin! + '/edit');
    await page.getByRole('heading', { name:'Edit Guide', exact:true }).waitFor();
    assert.equal(await page.getByLabel('Guide address').evaluate((input: HTMLInputElement) => input.readOnly),true);
    await page.getByText(/address stays the same/i).waitFor();
    await page.getByLabel('Title', { exact:true }).fill('Changed title');
    saveStatus = 409;
    await page.getByRole('button', { name:'Save Changes', exact:true }).click();
    await page.getByRole('alert').filter({ hasText:/changed/i }).waitFor();
    assert.deepEqual({ method:writes.at(-1)!.method, originalSlug:writes.at(-1)!.body.originalSlug, revision:writes.at(-1)!.body.expectedRevision, guideId:writes.at(-1)!.body.guideId, slug:writes.at(-1)!.body.slug },
      { method:'PATCH', originalSlug:'stable', revision:3, guideId:'e168a609-c7ec-46ae-a7e4-f600717622b4', slug:'stable' });
    await page.goto(origin! + '/edit?revision=4');
    await page.getByText(/Check the latest guide before saving your draft/i).waitFor();
    await page.getByRole('button', { name:'Recover draft', exact:true }).click();
    assert.equal(await page.getByLabel('Title', { exact:true }).inputValue(),'Changed title');
    await page.getByRole('button', { name:'Save Changes', exact:true }).click();
    await page.getByRole('alert').filter({ hasText:/changed/i }).waitFor();
    assert.equal(writes.at(-1)!.body.expectedRevision,3, 'recovery must never silently rebase old draft onto current revision');
    page.removeAllListeners('dialog');
    page.once('dialog', dialog => dialog.dismiss());
    await page.getByRole('button', { name:'Discard changes', exact:true }).click();
    assert.equal(await page.getByLabel('Title', { exact:true }).inputValue(),'Changed title', 'cancel discard preserves work');
    page.on('dialog', dialog => { dialogTypes.push(dialog.type()); void dialog.accept(); });
    await page.getByRole('button', { name:'Discard changes', exact:true }).click();
    assert.equal(await page.getByLabel('Title', { exact:true }).inputValue(),'Published title');
    assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('rosharan-guide-draft:')).length),0);
    assert.ok(dialogTypes.includes('beforeunload'), 'native refresh/navigation warns before leaving unsaved edits');
    assert.ok(dialogTypes.includes('confirm'), 'discard requires explicit confirmation');
    assert.deepEqual(errors,[]);
  } finally { await browser.close(); }
});


test('editor keeps working with blocked storage and clears explicit logout in the live DOM', { skip: !origin, timeout: 30000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.route('**/api/users/me', route => route.fulfill({ json: { id:123, factionId:55523, can_edit_guides:true } }));
    await page.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('Storage blocked'); } }); });
    await page.goto(origin!);
    await page.getByLabel('Title', { exact:true }).fill('Work stays in memory');
    await page.getByRole('alert').filter({ hasText:/Cannot save your draft in this browser/i }).waitFor();
    assert.equal(await page.getByLabel('Title', { exact:true }).inputValue(),'Work stays in memory');
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('rosharan_session_changed', { detail:{ reason:'logout' } })));
    assert.equal(await page.getByLabel('Title', { exact:true }).inputValue(),'');
    assert.equal(await page.getByRole('button', { name:'Publish Guide', exact:true }).isDisabled(),true);
  } finally { await browser.close(); }
});


test('successful cookie-only publication clears draft and navigates to server identity', { skip: !origin, timeout: 30000 }, async () => {
  const browser = await chromium.launch({ headless:true });
  try {
    const page = await browser.newPage();
    await page.route('**/api/users/me', route => route.fulfill({ json: { id:123, factionId:55523, can_edit_guides:true } }));
    await page.route('**/api/guides', route => route.fulfill({ status:201, json: { success:true, slug:'server-identity', revision:1 } }));
    await page.goto(origin!);
    await page.getByLabel('Title', { exact:true }).fill('Ready to publish');
    await page.getByLabel('Description', { exact:true }).fill('Summary');
    await page.getByLabel('Content (Markdown)').fill('Body');
    await page.getByRole('button', { name:'Publish Guide', exact:true }).click();
    await page.waitForURL('**/guides/server-identity');
    assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('rosharan-guide-draft:')).length),0);
  } finally { await browser.close(); }
});

for (const legacy of [false, true]) {
test(`recovered ${legacy ? 'legacy draft stays unbound' : 'draft sends original UUID'} after same-slug same-revision recreation`, { skip: !origin, timeout: 30000 }, async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    page.on('dialog', dialog => void dialog.accept());
    await page.route('**/api/users/me', route => route.fulfill({ json: { id:123, factionId:55523, can_edit_guides:true } }));
    let sent: any;
    await page.route('**/api/guides', route => { sent = route.request().postDataJSON(); return route.fulfill({ status:409, json: { error:'Guide changed' } }); });
    await page.goto(origin! + '/edit?revision=1');
    await page.getByLabel('Content (Markdown)').fill('Old incarnation private draft');
    await page.waitForFunction(() => Object.values(localStorage).some(raw => raw.includes('Old incarnation private draft')));
    if (legacy) await page.addInitScript(() => {
      for (const key of Object.keys(localStorage).filter(key => key.startsWith('rosharan-guide-draft:'))) {
        const draft = JSON.parse(localStorage.getItem(key)!); delete draft.guideId;
        localStorage.setItem(key, JSON.stringify(draft));
      }
    });
    await page.goto(origin! + '/edit?revision=1&replacement=1');
    await page.getByText(/Check the latest guide before saving your draft/i).waitFor();
    await page.getByRole('button', { name:'Recover draft', exact:true }).click();
    await page.getByRole('button', { name:'Save Changes', exact:true }).click();
    await page.getByRole('alert').filter({ hasText:'Guide changed' }).waitFor();
    assert.equal(sent.guideId, legacy ? null : 'e168a609-c7ec-46ae-a7e4-f600717622b4');
    assert.equal(sent.expectedRevision, 1);
    assert.equal(sent.content, 'Old incarnation private draft');
    await page.getByRole('button', { name:'Delete guide', exact:true }).click();
    await page.getByRole('alert').filter({ hasText:/guide may have been deleted/i }).waitFor();
    assert.equal(sent.guideId, legacy ? null : 'e168a609-c7ec-46ae-a7e4-f600717622b4', 'recovered deletion must also retain the draft identity');
  } finally { await browser.close(); }
});
}

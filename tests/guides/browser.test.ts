import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const origin = process.env.GUIDES_BROWSER_ORIGIN;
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
    assert.equal(await page.getByLabel('URL Slug').evaluate((input: HTMLInputElement) => input.readOnly),true);
    await page.getByText(/permanent.*existing links/i).waitFor();
    await page.getByLabel('Title', { exact:true }).fill('Changed title');
    saveStatus = 409;
    await page.getByRole('button', { name:'Save Changes', exact:true }).click();
    await page.getByRole('alert').filter({ hasText:/changed/i }).waitFor();
    assert.deepEqual({ method:writes.at(-1)!.method, originalSlug:writes.at(-1)!.body.originalSlug, revision:writes.at(-1)!.body.expectedRevision, slug:writes.at(-1)!.body.slug },
      { method:'PATCH', originalSlug:'stable', revision:3, slug:'stable' });
    await page.goto(origin! + '/edit?revision=4');
    await page.getByText(/recovery keeps the old revision/i).waitFor();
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
    await page.getByRole('alert').filter({ hasText:/storage is unavailable/i }).waitFor();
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

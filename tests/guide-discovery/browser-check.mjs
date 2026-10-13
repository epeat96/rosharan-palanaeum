import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const origin = process.env.GUIDE_FIXTURE_ORIGIN || 'http://localhost:4513';
const base = (process.env.BASE_PATH || '/').replace(/\/+$/, '') + '/';
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(origin + base);
  assert.equal(await page.locator('article').count(), 12);
  assert.equal(await page.locator('img').count(), 0, 'hostile tags must remain text');
  const longBadge = page.locator('article span').filter({ hasText: 'x'.repeat(81) });
  assert.equal(await longBadge.count(), 1);
  assert.match(await longBadge.innerText(), /filter unavailable/i);
  assert.equal(await longBadge.locator('a').count(), 0);
  assert.equal(await page.locator('#guide-tag option').filter({ hasText: 'x'.repeat(81) }).count(), 0);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no narrow overflow');

  // A real card click and browser back exercise encoded identity and native navigation.
  await page.locator('a[aria-label="Filter guides by  war "]').click();
  await page.waitForURL(url => url.searchParams.get('tag') === ' war ');
  assert.equal(await page.locator('#guide-tag').inputValue(), ' war ');
  assert.equal(await page.locator('article').count(), 1);
  assert.equal(await page.locator('article h3').innerText(), 'Archive guide 26');
  assert.equal(new URL(page.url()).pathname, base);
  await page.goBack();
  assert.equal(await page.locator('article').count(), 12);

  // Native form submission must retain spaces, without carrying old pagination.
  await page.locator('#guide-tag').selectOption(' war ');
  await page.locator('#guide-query').fill('Archive');
  await page.locator('#guide-query').press('Enter');
  await page.waitForURL(url => url.searchParams.get('q') === 'Archive');
  assert.equal(new URL(page.url()).searchParams.get('tag'), ' war ');
  assert.equal(new URL(page.url()).searchParams.has('page'), false);
  assert.equal(await page.locator('article').count(), 1);
  await page.getByRole('link', { name: 'Reset library', exact: true }).click();
  await page.waitForURL(origin + base);

  // The supported boundary matches; both oversized variants remain active no-match selections.
  await page.locator('#guide-tag').selectOption('x'.repeat(80));
  await page.getByRole('button', { name: 'Search guides' }).click();
  await page.waitForURL(url => url.searchParams.get('tag') === 'x'.repeat(80));
  assert.equal(await page.locator('article').count(), 1);
  assert.equal(await page.locator('article h3').innerText(), 'Archive guide 1');
  for (const tag of ['x'.repeat(80) + 'different', 'x'.repeat(81)]) {
    await page.goto(origin + base + '?' + new URLSearchParams({ tag }));
    assert.equal(await page.locator('article').count(), 0);
    assert.equal(await page.locator('#guide-tag').inputValue(), tag);
    assert.match(await page.locator('#guide-tag option:checked').innerText(), /filter unavailable/i);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.getByRole('button', { name: 'Search guides' }).click();
    await page.waitForLoadState('networkidle');
    assert.equal(new URL(page.url()).searchParams.get('tag'), tag);
    assert.equal(await page.locator('article').count(), 0);
  }
  await page.getByRole('link', { name: 'Reset library', exact: true }).first().click();
  await page.waitForURL(origin + base);
  assert.equal(await page.locator('article').count(), 12);
  await page.getByRole('link', { name: 'Next', exact: true }).click();
  await page.waitForURL(url => url.searchParams.get('page') === '2');
  assert.equal(new URL(page.url()).pathname, base);
  assert.equal(await page.locator('article').count(), 12);
  assert.deepEqual(errors, []);
  console.log(`Browser boundary checks passed at ${base}: exact card/form tags, 80/81 prefix rejection, legacy escaped metadata, back/reset/paging, 390px overflow.`);
} finally {
  await browser.close();
}

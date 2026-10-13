// Optional browser QA using an already-installed Playwright; no app dependency.
import { build } from 'esbuild';
import { rm } from 'node:fs/promises';
const { chromium } = await import(process.env.PAYOUT_PLAYWRIGHT_MODULE || 'playwright');
await build({ entryPoints: ['tests/payouts/browser-fixture.tsx'], outfile: 'tests/payouts/browser-fixture.bundle.js', bundle: true, format: 'esm', jsx: 'automatic', define: { 'import.meta.env.BASE_URL': JSON.stringify('/'), 'process.env.NODE_ENV': JSON.stringify('development') } });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
  await page.goto('http://localhost:4506/war');
  const results = await page.evaluate(async () => {
    await import('/tests/payouts/browser-fixture.bundle.js');
    return window.payoutFixture.run();
  });
  console.log(JSON.stringify(results, null, 2));
  await page.locator('details').evaluateAll(details => details.forEach(el => { el.open = true; }));
  await page.screenshot({ path: 'tests/payouts/desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  console.log('Mobile:', JSON.stringify(await page.evaluate(() => window.payoutFixture.run())));
  await page.locator('details').evaluateAll(details => details.forEach(el => { el.open = true; }));
  await page.screenshot({ path: 'tests/payouts/mobile.png', fullPage: true });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  if (overflow) throw new Error('Mobile payout fixture overflows viewport');
  console.log('Desktop/mobile screenshots captured; mobile has no horizontal overflow.');
} finally { await browser.close(); await rm('tests/payouts/browser-fixture.bundle.js', { force: true }); }

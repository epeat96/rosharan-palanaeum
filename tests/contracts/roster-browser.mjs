import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new Error('storage blocked'); } });
  });
  const member = { id: 100, name: 'Kaladin', level: 50, position: 'Knight', days_in_faction: 20,
    status: { state: 'Okay', description: 'Okay', color: 'green' },
    last_action: { status: 'Online', relative: 'Now', timestamp: 1 },
    is_revivable: true, is_on_wall: false, is_in_oc: false, has_early_discharge: false };
  let patch;
  let otherRefresh = false;
  await page.route('**/api/torn/faction/*/members', async route => {
    assert.equal(route.request().headers()['x-torn-apikey'], undefined);
    const faction = Number(route.request().url().match(/faction\/(\d+)/)[1]);
    const value = faction === 55523 ? { ...member, ...patch } : faction === 53765
      ? { ...member, id: 200, name: otherRefresh ? 'Adolin refreshed' : 'Adolin' } : null;
    await route.fulfill({ json: { members: value ? [value] : [] } });
  });
  await page.goto('http://127.0.0.1:4604/');
  await page.getByText('Kaladin', { exact: true }).waitFor({ timeout: 5000 });
  await page.getByRole('textbox', { name: 'Search members' }).fill('kal');
  const faction = page.getByRole('combobox', { name: 'Filter by faction' });
  await faction.selectOption('55523');
  await page.getByRole('button', { name: /Name/ }).click();
  for (const malformed of [
    { status: { state: 'Okay', color: 'green' } },
    { status: { ...member.status, description: 7 } },
    { last_action: { status: 'Online', timestamp: 1 } },
    { last_action: { ...member.last_action, relative: {} } },
  ]) {
    patch = malformed;
    otherRefresh = true;
    await page.getByRole('button', { name: /Refresh$/ }).click();
    await page.getByRole('button', { name: 'Retry Rosharan Alliance roster' }).waitFor();
    assert.equal(await page.getByText('Kaladin', { exact: true }).count(), 1);
    assert.equal(await faction.inputValue(), '55523');
    assert.equal(await page.getByRole('textbox', { name: 'Search members' }).inputValue(), 'kal');
    assert.equal(await page.getByRole('button', { name: /Name/ }).getAttribute('aria-pressed'), 'true');
  }
  await page.getByRole('textbox', { name: 'Search members' }).fill('');
  await faction.selectOption('53765');
  await page.getByText('Adolin refreshed', { exact: true }).waitFor();
  patch = undefined;
  await page.getByRole('button', { name: 'Retry Rosharan Alliance roster' }).click();
  await page.getByText(/Counts reflect the last successful roster/).waitFor();
  await faction.selectOption('55523');
  assert.equal(await page.getByText('Kaladin', { exact: true }).count(), 1);
  assert.deepEqual(errors, []);
  console.log('PASS: actual RosterView/MemberCard rejects four malformed refreshes, retains prior cards and filters, refreshes other faction, retries, and works with blocked localStorage.');
} finally { await browser.close(); }

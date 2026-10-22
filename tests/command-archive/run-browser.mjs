import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isolatedDevServer } from '../helpers/isolated-dev-server.mjs';

const scopes = new Set(process.argv.slice(2));
for (const scope of scopes) if (!['mobile-design', 'war-ui', 'effects'].includes(scope)) throw new Error(`Unknown fixture scope: ${scope}`);
const selected = kind => !scopes.size || scopes.has(kind);

const root = fileURLToPath(new URL('../mobile-design/fixture/', import.meta.url));
if (selected('mobile-design')) for (const base of ['/', '/palanaeum/']) {
  const server = await isolatedDevServer(root, { ...process.env, MOBILE_BASE_PATH: base });
  try {
    await server.start();
    const url = server.origin + base;
    const env = { ...process.env, ARCHIVE_BASE_URL: url, MOBILE_BASE_URL: url, RUN_THEME_BROWSER: '1', RUN_PAYOUT_BROWSER: '1' };
    execFileSync(process.execPath, ['--test', '--test-concurrency=1', 'tests/command-archive/integration-browser.mjs', 'tests/mobile-design/browser.test.mjs', 'tests/payouts/browser.test.mjs', 'tests/theme/browser-check.mjs'], { env, stdio: 'inherit', timeout: 240000 });
  } finally { await server.close(); }
}

for (const kind of ['war-ui', 'effects'].filter(selected)) for (const base of ['/', '/palanaeum/']) {
  const root = fileURLToPath(new URL(`../${kind}/fixture/`, import.meta.url));
  const server = await isolatedDevServer(root, { ...process.env, BASE_PATH: base });
  const output = process.env.ARCHIVE_EVIDENCE_DIR || mkdtempSync(join(tmpdir(), 'archive-probes-'));
  mkdirSync(output, { recursive: true });
  try {
    await server.start();
    const url = server.origin + base;
    if (kind === 'effects') execFileSync(process.execPath, ['--test', 'tests/effects/browser.mjs'], { env: { ...process.env, EFFECTS_BASE_URL: url }, stdio: 'inherit', timeout: 120000 });
    else for (const probe of ['browser-check', 'layout-browser']) execFileSync(process.execPath, [fileURLToPath(new URL(`../war-ui/${probe}.mjs`, import.meta.url))], { cwd: output, env: { ...process.env, WAR_UI_BASE_URL: url, WAR_UI_EVIDENCE_PATH: process.env.ARCHIVE_EVIDENCE_DIR ? `${process.env.ARCHIVE_EVIDENCE_DIR}/war-${base === '/' ? 'root' : 'subpath'}-${probe}.json` : '' }, stdio: 'inherit', timeout: 120000 });
  } finally {
    try { await server.close(); } finally { if (!process.env.ARCHIVE_EVIDENCE_DIR) rmSync(output, { recursive: true, force: true }); }
  }
}

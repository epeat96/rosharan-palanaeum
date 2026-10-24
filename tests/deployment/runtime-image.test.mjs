import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';

const image = process.env.DEPLOYMENT_RUNTIME_IMAGE;

test('production image can load the awards route without development dependencies', { skip: !image, timeout: 60000 }, () => {
  // Import the actual built route in the final image. A source/dev-server check
  // cannot catch runtime imports that npm prune removes from the shipped image.
  const probe = `
    import { readdir } from 'node:fs/promises';
    import { pathToFileURL } from 'node:url';
    const directory = '/app/dist/server/chunks';
    const routes = (await readdir(directory)).filter(name => /^accolades_.+\\.mjs$/.test(name));
    if (routes.length !== 1) throw new Error('Expected one built awards route');
    await import(pathToFileURL(directory + '/' + routes[0]).href);
    console.log('Built awards route loaded successfully');
  `;
  const result = spawnSync('docker', [
    'run', '--rm', '--network', 'none', '--read-only', '--tmpfs', '/tmp',
    '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true',
    '-e', 'NODE_ENV=production', '-e', 'DATABASE_URL', '-e', 'JWT_SECRET', '-e', 'SESSION_ENCRYPTION_KEY',
    '--entrypoint', 'node', image, '--input-type=module', '-e', probe,
  ], { encoding: 'utf8', timeout: 45000, env: {
    ...process.env,
    DATABASE_URL: 'postgresql://runtime:disposable-runtime-probe-2026@127.0.0.1:1/probe',
    JWT_SECRET: randomBytes(32).toString('hex'),
    SESSION_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
  } });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Built awards route loaded successfully/);
});

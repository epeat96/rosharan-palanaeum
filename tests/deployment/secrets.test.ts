import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, statSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const fallback = 'rosharan-palanaeum-fallback-dev-secret-42';
const strong = 'a7e298c6d5f402b831e09acddfb45560c2817084a92f5de130bf4702e9c823ad';
function run(code: string, overrides: Record<string, string | undefined>) {
  const env: NodeJS.ProcessEnv = { ...process.env, NODE_ENV: 'production', JWT_SECRET: strong, ...overrides };
  delete env.DATABASE_URL;
  if (overrides.DATABASE_URL) env.DATABASE_URL = overrides.DATABASE_URL;
  return spawnSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code], { env, encoding: 'utf8' });
}

for (const secret of [undefined, '', fallback, 'replace_with_secure_random_jwt_secret', 'short', 'secret_pass'.repeat(4)]) {
  test(`production JWT module rejects ${secret ? 'an unsafe secret' : 'a missing secret'} before signing`, () => {
    const result = run("await import('./src/lib/jwt.ts')", { JWT_SECRET: secret });
    assert.notEqual(result.status, 0, 'module must fail during startup');
    assert.match(result.stderr, /JWT_SECRET/);
  });
}

test('production rejects old fallback token while valid tokens still round-trip', () => {
  const result = run(`
    import assert from 'node:assert/strict';
    import { SignJWT } from 'jose';
    const { signJwt, verifyJwt } = await import('./src/lib/jwt.ts');
    const payload = { id: 1, name: 'Kaladin', factionId: 55523, position: 'Leader', sid:'11111111-1111-4111-8111-111111111111', jti:'x'.repeat(43) };
    const old = await new SignJWT(payload).setProtectedHeader({alg: 'HS256'}).sign(new TextEncoder().encode('${fallback}'));
    assert.equal(await verifyJwt(old), null);
    const bare={...payload};delete bare.sid;delete bare.jti;
    assert.equal(await verifyJwt(await signJwt(bare)),null,'legacy bare JWT cannot authenticate');
    assert.equal((await verifyJwt(await signJwt(payload))).id, 1);
  `, {});
  assert.equal(result.status, 0, result.stderr);
});

for (const url of [undefined, 'postgresql://runtime:secret_pass@db/app', 'postgresql://runtime:replace_with_secure_password@db/app', 'postgresql://runtime:p@ss@db/app', 'postgresql://runtime:pass@db', 'postgresql://runtime@db/app', 'postgresql://runtime:password@db/app', 'postgresql://runtime:bad%ZZ@db/app', 'https://runtime:validlongpassword@db/app']) {
  test('production DB module rejects incomplete, unsafe or unencoded URLs', () => {
    const result = run("await import('./src/lib/db.ts')", { DATABASE_URL: url });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /DATABASE_URL/);
    if (url) assert.ok(!result.stderr.includes(url), 'error must not expose credentials');
  });
}

test('production DB accepts a complete URL with URI-sensitive password encoded', () => {
  const result = run("const {getPool} = await import('./src/lib/db.ts'); await getPool().end();", { DATABASE_URL: 'postgresql://runtime:p%40ss%3Aword%2F%25%23%24%3Fwith-long-suffix@127.0.0.1:1/app' });
  assert.equal(result.status, 0, result.stderr);
});

test('generator force replacement restricts an existing file and separates DB roles', () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'deployment-env-'));
  try {
    writeFileSync(resolve(dir, '.env'), 'fixture', { mode: 0o644 });
    const result = spawnSync(process.execPath, [resolve('scripts/generate-env.mjs'), '--force'], { cwd: dir, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(statSync(resolve(dir, '.env')).mode & 0o777, 0o600);
    const output = readFileSync(resolve(dir, '.env'), 'utf8');
    assert.match(output, /MIGRATION_DATABASE_URL=postgresql:\/\/rosharan:/);
    assert.match(output, /DATABASE_URL=postgresql:\/\/rosharan_runtime:/);
    assert.doesNotMatch(output, /BASIC_AUTH|htpasswd/i);
    assert.match(output, /^TRAEFIK_NETWORK=proxy$/m);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

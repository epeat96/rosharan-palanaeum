import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';

const available = spawnSync('docker', ['compose', 'version'], { encoding: 'utf8' }).status === 0;
test('production Compose requires secrets and preserves encoded URI-sensitive credentials', { skip: !available }, () => {
  const dir = mkdtempSync(resolve(tmpdir(), 'deployment-compose-'));
  const empty = resolve(dir, 'empty.env');
  writeFileSync(empty, '');
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const name of ['SESSION_ENCRYPTION_KEY','SESSION_ENCRYPTION_PREVIOUS_KEYS','JWT_SECRET', 'DATABASE_URL', 'POSTGRES_PASSWORD', 'MIGRATION_DATABASE_URL', 'POSTGRES_RUNTIME_USER', 'POSTGRES_RUNTIME_PASSWORD', 'TRAEFIK_BASIC_AUTH_USERSFILE', 'COMPOSE_FILE']) delete env[name];
  const args = ['compose', '--env-file', empty, '-f', 'compose.prod.yml', 'config', '--format', 'json'];
  try {
    assert.notEqual(spawnSync('docker', args, { env, encoding: 'utf8' }).status, 0);
    const password = 'dummy-strong-credential@:/%#$?';
    const databaseUrl = `postgresql://rosharan_runtime:${encodeURIComponent(password)}@db:5432/rosharan_db`;
    Object.assign(env, { SESSION_ENCRYPTION_KEY: Buffer.from(Array.from({length:32},(_,i)=>i)).toString('base64'), JWT_SECRET: 'dummy-signing-key-with-more-than-32-characters', DATABASE_URL: databaseUrl,
      MIGRATION_DATABASE_URL: 'postgresql://rosharan:dummy-migration-secret@db:5432/rosharan_db', POSTGRES_PASSWORD: 'dummy-migration-secret',
      POSTGRES_RUNTIME_USER: 'rosharan_runtime', POSTGRES_RUNTIME_PASSWORD: password });
    const result = spawnSync('docker', args, { env, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    const config = JSON.parse(result.stdout);
    const app = config.services['rosharan-palanaeum'];
    assert.equal(app.environment.DATABASE_URL, databaseUrl);
    assert.equal(app.environment.NODE_ENV, 'production');
    assert.equal(app.ports, undefined, 'web traffic goes through the TLS proxy');
    assert.equal(app.labels['traefik.http.routers.rosharan-palanaeum.tls'], 'true');
    assert.equal(app.labels['traefik.http.routers.rosharan-palanaeum.middlewares'], undefined);
    assert.doesNotMatch(JSON.stringify(app.labels), /basicauth|rosharan-auth/i);
    // The production runbook saves this choice in the server's env file so a
    // later shell cannot accidentally start the default development stack.
    writeFileSync(empty, 'COMPOSE_FILE=compose.prod.yml\n');
    const selected = spawnSync('docker', ['compose', '--env-file', empty, 'config', '--format', 'json'], { env, encoding: 'utf8' });
    assert.equal(selected.status, 0, selected.stderr);
    const selectedApp = JSON.parse(selected.stdout).services['rosharan-palanaeum'];
    assert.equal(selectedApp.environment.NODE_ENV, 'production');
    assert.equal(selectedApp.labels['traefik.http.routers.rosharan-palanaeum.tls'], 'true');
    assert.doesNotMatch(JSON.stringify(selectedApp.labels), /basicauth|rosharan-auth/i);
    // Compose's rendered config doubles literal dollars for round-trip escaping.
    assert.equal(config.services.db.environment.POSTGRES_RUNTIME_PASSWORD.replaceAll('$$', '$'), password);
    assert.equal(app.depends_on.db.condition, 'service_healthy');
    assert.equal(app.depends_on.migrate.condition, 'service_completed_successfully');
    assert.equal(app.environment.MIGRATION_DATABASE_URL, undefined);
    assert.equal(app.environment.SESSION_ENCRYPTION_KEY,env.SESSION_ENCRYPTION_KEY);
    assert.equal(app.environment.TORN_LIMIT_MODE, 'single-instance');
    const worker=config.services['import-worker'];
    assert.deepEqual(worker.command,['node','dist/import-worker/runner.mjs']);
    assert.equal(worker.environment.SESSION_ENCRYPTION_KEY,env.SESSION_ENCRYPTION_KEY);
    assert.equal(worker.environment.DATABASE_URL,databaseUrl);
    assert.equal(worker.environment.MIGRATION_DATABASE_URL,undefined);
    assert.equal(worker.restart,'unless-stopped');
    assert.equal(worker.stop_grace_period,'45s');
    assert.equal(worker.ports,undefined);assert.equal(worker.labels,undefined);
    assert.ok(Object.hasOwn(worker.networks,'worker-egress'));
    assert.deepEqual(worker.healthcheck.test,['CMD','node','dist/import-worker/runner.mjs','--healthcheck']);
    assert.equal(app.read_only, true);
    assert.ok(!JSON.stringify(config).includes('basicauth.users='));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('development Compose wires the real bundled worker with generated independent credentials', {skip:!available},()=>{
 const dir=mkdtempSync(resolve(tmpdir(),'build-trust-dev-compose-'));
 try{
  const generated=spawnSync(process.execPath,[resolve('scripts/generate-env.mjs')],{cwd:dir,encoding:'utf8'});
  assert.equal(generated.status,0,generated.stderr);
  const result=spawnSync('docker',['compose','--env-file',resolve(dir,'.env'),'-f','compose.yml','config','--format','json'],{encoding:'utf8',env:{PATH:process.env.PATH,HOME:process.env.HOME}});
  assert.equal(result.status,0,result.stderr);const config=JSON.parse(result.stdout);
  const worker=config.services['import-worker'];assert.deepEqual(worker.command,['node','dist/import-worker/runner.mjs']);
  assert.deepEqual(worker.healthcheck.test,['CMD','node','dist/import-worker/runner.mjs','--healthcheck']);
  assert.equal(worker.environment.SESSION_ENCRYPTION_KEY,config.services.app.environment.SESSION_ENCRYPTION_KEY);
  assert.notEqual(worker.environment.SESSION_ENCRYPTION_KEY,worker.environment.JWT_SECRET);
  assert.equal(worker.environment.MIGRATION_DATABASE_URL,undefined);assert.equal(worker.stop_grace_period,'45s');
 }finally{rmSync(dir,{recursive:true,force:true});}
});

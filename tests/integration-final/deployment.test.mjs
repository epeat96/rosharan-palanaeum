import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';

test('production Compose adopts independent session keys, strict CSP, separate audit mounts and DML-only worker credentials',()=>{
  const env={...process.env,POSTGRES_PASSWORD:'ci-owner-only-disposable-2026',POSTGRES_RUNTIME_USER:'rosharan_runtime',POSTGRES_RUNTIME_PASSWORD:'ci-runtime-only-disposable-2026',
    DATABASE_URL:'postgresql://rosharan_runtime:ci-runtime-only-disposable-2026@db:5432/rosharan_db',MIGRATION_DATABASE_URL:'postgresql://rosharan:ci-owner-only-disposable-2026@db:5432/rosharan_db',
    JWT_SECRET:randomBytes(40).toString('hex'),SESSION_ENCRYPTION_KEY:randomBytes(32).toString('base64'),SESSION_ENCRYPTION_PREVIOUS_KEYS:'',
    TRAEFIK_BASIC_AUTH_USERSFILE:'/run/secrets/ci-disposable',CSP_MODE:'enforce',WEB_SECURITY_AUDIT_DIR:'/private/web-audit',WORKER_SECURITY_AUDIT_DIR:'/private/worker-audit',SECURITY_ALERT_WEBHOOK_URL:''};
  const result=spawnSync('docker',['compose','--env-file','/dev/null','-f','compose.prod.yml','config','--format','json'],{encoding:'utf8',env});
  assert.equal(result.status,0,'Compose renders without reading ambient environment files');
  const config=JSON.parse(result.stdout);const web=config.services['rosharan-palanaeum'],worker=config.services['import-worker'];
  for(const service of [web,worker]){
    assert.equal(service.environment.DATABASE_URL,env.DATABASE_URL);assert.equal(service.environment.SESSION_ENCRYPTION_KEY,env.SESSION_ENCRYPTION_KEY);
    assert.equal(service.environment.MIGRATION_DATABASE_URL,undefined);assert.equal(service.environment.POSTGRES_PASSWORD,undefined);
    assert.equal(service.environment.SECURITY_ALERT_WEBHOOK_URL,'');assert.equal(service.read_only,true);
  }
  assert.equal(web.environment.CSP_MODE,'enforce');assert.equal(web.environment.SECURITY_AUDIT_DIR,'/private/web-audit');assert.equal(worker.environment.SECURITY_AUDIT_DIR,'/private/worker-audit');
  assert.deepEqual(worker.command,['node','dist/import-worker/runner.mjs']);
  assert.equal(config.services.migrate.environment.SESSION_ENCRYPTION_KEY,undefined);
});

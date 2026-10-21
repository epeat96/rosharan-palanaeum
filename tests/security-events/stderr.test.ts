import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

test('closed stderr collector cannot crash a request through asynchronous EPIPE', { timeout: 5000 }, async () => {
  const child = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', `
    import { recordSecurityEvent } from './src/lib/security-events.ts';
    delete process.env.SECURITY_AUDIT_DIR;
    delete process.env.SECURITY_ALERT_WEBHOOK_URL;
    process.stdin.once('data', async () => {
      await recordSecurityEvent({event:'auth',action:'login',outcome:'denied'});
      setTimeout(() => { process.stdout.write('survived'); process.exit(0); }, 40);
    });
    process.stdout.write('ready');
  `], { stdio: ['pipe', 'pipe', 'pipe'] });
  let output = '';
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', chunk => {
    output += chunk;
    if (output === 'ready') { child.stderr.destroy(); child.stdin.end('record'); }
  });
  const code = await new Promise<number | null>((resolve, reject) => { child.on('error', reject); child.on('close', resolve); });
  assert.equal(code, 0, output);
  assert.equal(output, 'readysurvived');
});

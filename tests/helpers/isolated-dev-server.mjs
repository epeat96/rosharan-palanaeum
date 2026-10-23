// Lifecycle only for existing synthetic browser fixtures. No app build or dist.
import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile, access, realpath } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'node:net';

export async function isolatedDevServer(root, env) {
  env = { ...env, SESSION_ENCRYPTION_PREVIOUS_KEYS: '', SECURITY_AUDIT_DIR: '', SECURITY_ALERT_WEBHOOK_URL: '', SECURITY_ALERT_WEBHOOK_TOKEN: '' };
  const lock = join(root, '.astro/dev.json');
  try { await access(lock); throw new Error('Refusing an existing fixture dev-server lock'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const temporary = await mkdtemp(join(tmpdir(), 'legacy-browser-'));
  const config = join(temporary, 'astro.config.mjs');
  const cli = fileURLToPath(new URL('../../node_modules/astro/bin/astro.mjs', import.meta.url));
  const dependencies = await realpath(new URL('../../node_modules', import.meta.url));
  await writeFile(config, `import config from ${JSON.stringify(pathToFileURL(join(root, 'astro.config.mjs')).href)}; export default {...config,vite:{...config.vite,cacheDir:${JSON.stringify(join(temporary,'vite'))},server:{...config.vite?.server,fs:{allow:[${JSON.stringify(root)},${JSON.stringify(fileURLToPath(new URL('../../',import.meta.url)))},${JSON.stringify(dependencies)}]}}}};\n`);
  const socket = createServer();
  await new Promise(resolve => socket.listen(0, '127.0.0.1', resolve));
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  const run = (...args) => execFileSync(process.execPath, [cli, 'dev', ...args, '--root', root], { env, encoding: 'utf8', timeout: 45000 });
  let attempted = false;
  return { origin: `http://127.0.0.1:${port}`, async start() {
    attempted = true;
    return run('--background', '--config', relative(root, config), '--host', '127.0.0.1', '--port', String(port));
  }, status() { return run('status'); }, logs() { return run('logs'); }, async close() {
    try { if (attempted) run('stop'); } finally { await rm(temporary, { recursive: true, force: true }); }
  } };
}

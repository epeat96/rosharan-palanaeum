import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile, symlink } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isolatedDevServer } from '../helpers/isolated-dev-server.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const root = fileURLToPath(new URL('./fixture/', import.meta.url));
const astro = fileURLToPath(new URL('../../node_modules/astro/bin/astro.mjs', import.meta.url));
const probe = fileURLToPath(new URL('./browser.mjs', import.meta.url));
const temporary = await mkdtemp(join(tmpdir(), 'role-browser-'));
// Externalized production dependencies resolve from the private build tree.
await symlink(join(repo, 'node_modules'), join(temporary, 'node_modules'), 'dir');
const evidence = process.env.ROLE_BROWSER_EVIDENCE || join(temporary, 'screenshots');
// Never inherit configured DB/Torn/JWT/audit credentials or repository .env files.
const clean = Object.fromEntries(['PATH', 'HOME', 'TMPDIR', 'USER', 'SHELL'].filter(key => process.env[key]).map(key => [key, process.env[key]]));
function run(args, env, timeout = 180000) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: repo, env, stdio: 'inherit' });
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error(`Command timed out: ${args.join(' ')}`)); }, timeout);
    child.once('error', error => { clearTimeout(timer); reject(error); });
    child.once('exit', code => { clearTimeout(timer); code === 0 ? resolve() : reject(new Error(`Command exited ${code}: ${args.join(' ')}`)); });
  });
}
async function port() {
  const socket = createServer();
  await new Promise(resolve => socket.listen(0, '127.0.0.1', resolve));
  const result = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  return result;
}
async function ready(origin, path, child) {
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`Production fixture exited ${child.exitCode}`);
    try { const response = await fetch(origin + path + 'login', { signal: AbortSignal.timeout(1000) }); if (response.ok) return; } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error('Production fixture readiness timed out');
}
try {
  for (const base of ['/', '/palanaeum/']) {
    const env = { ...clean, NODE_ENV: 'development', ROLE_FIXTURE_BASE: base };
    const server = await isolatedDevServer(root, env);
    try {
      await server.start();
      await run([probe], { ...env, ROLE_BROWSER_URL: server.origin + base, ROLE_BROWSER_EVIDENCE: evidence });
    } finally { await server.close(); }
    const output = join(temporary, base === '/' ? 'root' : 'subpath');
    const production = { ...clean, NODE_ENV: 'production', ROLE_FIXTURE_BASE: base, ROLE_FIXTURE_OUTPUT: output };
    await run([astro, 'build', '--root', root], production);
    const assignedPort = await port();
    const origin = `http://127.0.0.1:${assignedPort}`;
    const child = spawn(process.execPath, [join(output, 'server/entry.mjs')], {
      cwd: root, env: { ...production, HOST: '127.0.0.1', PORT: String(assignedPort) }, stdio: 'inherit',
    });
    try {
      await ready(origin, base, child);
      await run([probe], { ...production, ROLE_BROWSER_URL: origin + base, ROLE_BROWSER_PRODUCTION: '1' });
    } finally {
      if (child.exitCode === null) {
        const exited = new Promise(resolve => child.once('exit', resolve));
        child.kill('SIGTERM');
        const force = setTimeout(() => child.kill('SIGKILL'), 5000);
        await exited; clearTimeout(force);
      }
    }
  }
  console.log(`PASS all role browser fixtures; screenshots: ${evidence}`);
  await writeFile(join(evidence, 'result.txt'), 'PASS development root/subpath desktop1440/mobile320/no-JavaScript; production root/subpath anonymous/authenticated\n');
} finally {
  // Screenshots are retained only when an explicit evidence destination is given.
  await rm(temporary, { recursive: true, force: true });
}

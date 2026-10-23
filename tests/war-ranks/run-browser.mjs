import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isolatedDevServer } from '../helpers/isolated-dev-server.mjs';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const root = fileURLToPath(new URL('./fixture/', import.meta.url));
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

try {
  for (const base of ['/', '/palanaeum/']) {
    const env = { ...clean, NODE_ENV: 'development', ROLE_FIXTURE_BASE: base };
    const server = await isolatedDevServer(root, env);
    try {
      await server.start();
      console.log(server.status());
      await run([probe], { ...env, ROLE_BROWSER_URL: server.origin + base, ROLE_BROWSER_EVIDENCE: evidence });
    } catch(error) { console.error(server.logs()); throw error; } finally { await server.close(); }

  }
  console.log(`PASS war rank browser fixtures; screenshots: ${evidence}`);
  await writeFile(join(evidence, 'result.txt'), 'PASS saved-only and Commander war UX root/subpath desktop1440/mobile320 all ranks\n');
} finally {
  // Screenshots are retained only when an explicit evidence destination is given.
  await rm(temporary, { recursive: true, force: true });
}

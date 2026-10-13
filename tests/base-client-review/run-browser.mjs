import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const root = fileURLToPath(new URL('./fixture/', import.meta.url));
const astro = fileURLToPath(new URL('../../node_modules/astro/bin/astro.mjs', import.meta.url));
const check = fileURLToPath(new URL('./browser-check.mjs', import.meta.url));
function run(args, env) {
  const result = spawnSync(process.execPath, args, { cwd: repo, env, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Command failed (${result.status}): ${args.join(' ')}`);
}

// Invoke this runner through the shared heavy-check limiter; never nest limiter acquisitions.
for (const base of ['/', '/rosharan-palanaeum', '/rosharan-palanaeum/']) {
  const env = { ...process.env, NODE_ENV: 'development', BASE_PATH: base };
  try {
    run([astro, 'dev', '--root', root, '--host', '127.0.0.1', '--port', '4518', '--background'], env);
    run([check], env);
  } finally {
    run([astro, 'dev', 'stop', '--root', root], env);
  }
}

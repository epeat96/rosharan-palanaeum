import { mkdirSync, openSync, closeSync, renameSync, unlinkSync, existsSync, readdirSync, lstatSync } from 'node:fs';
import { resolve } from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { databaseUrl } from './deployment-config.mjs';
import { runPgTool } from './deployment-pg-tools.mjs';

export async function backupDatabase(directory, connectionString, retentionDays = 14) {
  databaseUrl(connectionString, 'BACKUP_DATABASE_URL', true);
  if (!Number.isInteger(retentionDays) || retentionDays < 1) throw new Error('Retention must be a positive integer number of days');
  const folder = resolve(directory);
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const file = resolve(folder, `rosharan-${new Date().toISOString().replace(/[:.]/g, '-')}-${randomBytes(4).toString('hex')}.dump`);
  const partial = `${file}.partial`;
  const fd = openSync(partial, 'wx', 0o600);
  try {
    await runPgTool('pg_dump', ['--format=custom', '--no-owner', '--no-acl', '--no-password'], connectionString, ['ignore', fd, 'ignore']);
    if (lstatSync(partial).size === 0) throw new Error('pg_dump produced an empty archive');
    closeSync(fd);
    renameSync(partial, file);
  } catch (error) {
    try { closeSync(fd); } catch { /* already closed */ }
    if (existsSync(partial)) unlinkSync(partial);
    throw error;
  }
  // Prune only our completed regular archives, only after a successful new dump.
  const cutoff = Date.now() - retentionDays * 86400000;
  for (const name of readdirSync(folder)) {
    if (!/^rosharan-\d{4}-\d{2}-\d{2}T[\d-]+Z-[a-f\d]{8}\.dump$/.test(name)) continue;
    const candidate = resolve(folder, name);
    const stat = lstatSync(candidate);
    if (stat.isFile() && stat.mtimeMs < cutoff) unlinkSync(candidate);
  }
  return file;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const file = await backupDatabase(process.argv[2] || './backups', process.env.BACKUP_DATABASE_URL, Number(process.env.BACKUP_RETENTION_DAYS || 14));
    console.log(`Backup complete: ${file}`);
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}

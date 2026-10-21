import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

// Never consume DATABASE_URL or a production compose service. Docker assigns a
// unique loopback port; the container has no volume and only dummy credentials.
export async function disposablePostgres() {
  const name = `rosharan-db-transactions-${randomUUID()}`;
  const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8', timeout: 30000 }).trim();
  let admin: pg.Pool | undefined;
  try {
    docker('run', '--detach', '--name', name, '--publish', '127.0.0.1::5432',
      '--env', 'POSTGRES_PASSWORD=transaction_fixture_dummy_password',
      '--env', 'POSTGRES_DB=transaction_fixture', 'postgres:16-alpine@sha256:721873c34ceb9f8d8fc265984940dc982404c105f19ad51be9fdc5970a6080ea');
    const port = docker('port', name, '5432/tcp').match(/^127\.0\.0\.1:(\d+)$/)?.[1];
    if (!port) throw new Error('Expected an ephemeral loopback-only Postgres port');
    const url = `postgresql://postgres:transaction_fixture_dummy_password@127.0.0.1:${port}/transaction_fixture`;
    admin = new pg.Pool({ connectionString: url, connectionTimeoutMillis: 1000, query_timeout: 3000 });
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      try { await admin.query('SELECT 1'); ready = true; break; }
      catch { await new Promise(resolve => setTimeout(resolve, 100)); }
    }
    if (!ready) throw new Error('Disposable Postgres did not become ready');
    const journal=JSON.parse(await readFile(new URL('../../drizzle/meta/_journal.json',import.meta.url),'utf8'));
    for (const {tag:migration} of journal.entries) {
      if(!/^\d{4}_[a-z0-9_]+$/.test(migration))throw new Error('Invalid committed fixture migration tag');
      await admin.query(await readFile(new URL(`../../drizzle/${migration}.sql`, import.meta.url), 'utf8'));
    }
    const fixtureAdmin = admin;
    return { url, admin: fixtureAdmin, name, async close() {
      try { await fixtureAdmin.end(); } finally { docker('rm', '--force', name); }
    } };
  } catch (error) {
    try { await admin?.end(); } finally { docker('rm', '--force', name); }
    throw error;
  }
}

export async function eventually(check: () => Promise<boolean>, description: string, timeoutMs = 2000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await check()) return;
    await new Promise(resolve => setTimeout(resolve, 20));
  }
  throw new Error(description);
}

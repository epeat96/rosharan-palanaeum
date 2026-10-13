import { spawn } from 'node:child_process';
import { databaseUrl } from './deployment-config.mjs';

export function runPgTool(tool, args, connectionString, stdio) {
  const url = new URL(databaseUrl(connectionString));
  const env = { ...process.env, PGHOST: url.hostname, PGPORT: url.port || '5432', PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password), PGDATABASE: decodeURIComponent(url.pathname.slice(1)), PGCONNECT_TIMEOUT: '10' };
  // Avoid inherited libpq settings silently overriding the validated target.
  for (const key of ['PGSERVICE', 'PGSERVICEFILE', 'PGOPTIONS', 'PGHOSTADDR']) delete env[key];
  for (const key of ['PGSSLMODE', 'PGSSLCERT', 'PGSSLKEY', 'PGSSLROOTCERT']) delete env[key];
  for (const [query, variable] of [['sslmode', 'PGSSLMODE'], ['sslcert', 'PGSSLCERT'], ['sslkey', 'PGSSLKEY'], ['sslrootcert', 'PGSSLROOTCERT']]) {
    if (url.searchParams.has(query)) env[variable] = url.searchParams.get(query);
  }
  // Disposable validation can use tools already in its Postgres container.
  // Only variable NAMES occur in argv; passwords stay in the child environment.
  const container = process.env.DEPLOYMENT_PG_CLIENT_CONTAINER;
  if (container) env.PGHOST = '127.0.0.1', env.PGPORT = '5432';
  const command = container ? 'docker' : tool;
  const argv = container ? ['exec', '-i', ...Object.keys(env).filter((key) => /^PG/.test(key)).flatMap((key) => ['-e', key]), container, tool, ...args] : args;
  return new Promise((resolve, reject) => {
    const child = spawn(command, argv, { env, stdio });
    child.once('error', () => reject(new Error(`${tool} could not start; install PostgreSQL 16 client tools or use the migration image`)));
    child.once('exit', (code) => code === 0 ? resolve(undefined) : reject(new Error(`${tool} failed; inspect the isolated target and retain the last verified backup`)));
  });
}

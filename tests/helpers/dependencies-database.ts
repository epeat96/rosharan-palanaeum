/** Only CI's explicitly named local disposable database may be used by these fixtures. */
export function disposableDatabaseUrl(value: string | undefined): string {
  const message = 'Set CI_TEST_DATABASE_URL to the local disposable rosharan_ci database with dummy rosharan_ci:ci-only credentials.';
  if (!value) throw new Error(message);
  let url: URL;
  try { url = new URL(value); } catch { throw new Error(message); }
  if (!['postgres:', 'postgresql:'].includes(url.protocol) ||
      !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      url.pathname !== '/rosharan_ci' || url.username !== 'rosharan_ci' ||
      url.password !== 'ci-only' || url.search || url.hash) throw new Error(message);
  return value;
}

/** Fixed runtime credentials never come from DATABASE_URL or another arbitrary override. */
export function disposableRuntimeDatabaseUrl(adminUrl: string | undefined): string {
  const url = new URL(disposableDatabaseUrl(adminUrl));
  url.username = 'rosharan_ci_runtime';
  url.password = 'ci-runtime-only-disposable-2026';
  return url.toString();
}

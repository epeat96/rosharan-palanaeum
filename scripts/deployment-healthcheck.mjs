const port = process.env.PORT || '4321';
const base = (process.env.BASE_PATH || '/rosharan-palanaeum').replace(/\/$/, '');
try {
  const response = await fetch(`http://127.0.0.1:${port}${base}/api/health`, { signal: AbortSignal.timeout(7000) });
  const body = await response.json();
  process.exitCode = response.ok && body.status === 'ok' ? 0 : 1;
} catch { process.exitCode = 1; }

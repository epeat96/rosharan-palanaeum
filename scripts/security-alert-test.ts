import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createSecurityAlerts } from '../src/lib/security-alerts';
import { securityIntegerSetting, securityRequestId, type SafeSecurityEvent, type SecurityEnvironment } from '../src/lib/security-events';

/** Dry-run is recipient-free even when production destination configuration is present. */
export async function runSecurityAlertTest(args: string[], env: SecurityEnvironment,
  dependencies: { write?: (line: string) => void; fetch?: typeof globalThis.fetch } = {}): Promise<number> {
  const write = dependencies.write ?? (line => { process.stdout.write(line + '\n'); });
  const send = args.length === 1 && args[0] === '--send';
  if (!(send || args.length === 0 || (args.length === 1 && args[0] === '--dry-run'))) {
    write(JSON.stringify({ code: 'invalid_arguments', usage: 'security-alert-test.ts [--dry-run|--send]' }));
    return 1;
  }
  try {
    if (send && !env.SECURITY_ALERT_WEBHOOK_URL) throw new Error('Missing alert configuration');
    let payload: unknown;
    const mockFetch: typeof globalThis.fetch = async (_input, init) => {
      payload = JSON.parse(String(init?.body));
      return new Response(null, { status: 204 });
    };
    const alert = createSecurityAlerts({ url: send ? env.SECURITY_ALERT_WEBHOOK_URL! : 'https://synthetic.invalid/security-test',
      synthetic: true, fetch: send ? dependencies.fetch : mockFetch,
      timeoutMs: send ? securityIntegerSetting(env.SECURITY_ALERT_TIMEOUT_MS) : undefined });
    const event: SafeSecurityEvent = { version: 1, timestamp: new Date().toISOString(), event: 'auth', action: 'login',
      outcome: 'denied', requestId: securityRequestId(), scope: { type: 'session' } };
    await alert(event);
    write(JSON.stringify(send ? { mode: 'send', synthetic: true, delivered: true } : { mode: 'dry-run', delivered: false, payload }));
    return 0;
  } catch {
    write(JSON.stringify({ mode: send ? 'send' : 'dry-run', synthetic: true, delivered: false, code: 'synthetic_alert_failed' }));
    return 1;
  }
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  process.exitCode = await runSecurityAlertTest(process.argv.slice(2), process.env);
}

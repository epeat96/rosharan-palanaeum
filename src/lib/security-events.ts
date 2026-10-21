import { randomUUID } from 'node:crypto';
import { createJsonlSecuritySink } from './security-event-sink';
import { createSecurityAlerts } from './security-alerts';

export interface SecurityEvent {
  event: 'auth' | 'permission' | 'purge' | 'guide' | 'report';
  action: 'login' | 'refresh' | 'revoke' | 'logout' | 'access' | 'guide_edit_grant' | 'guide_edit_revoke' | 'guide_edit_change' | 'raw_data_purge'
    | 'guide_create' | 'guide_update' | 'guide_delete'
    | 'report_create' | 'report_replace' | 'report_version' | 'report_archive' | 'report_restore';
  outcome: 'success' | 'denied' | 'failure';
  actorId?: number;
  factionId?: number;
  requestId?: string;
  scope?: { type: 'session' | 'faction' | 'family'; from?: number; to?: number; targetActorId?: number; attacks?: number; revives?: number };
}
export interface SafeSecurityEvent extends SecurityEvent {
  version: 1;
  timestamp: string;
  requestId: string;
}
export type SecurityDiagnostic = 'invalid_event' | 'audit_sink_failed' | 'alert_failed' | 'audit_config_invalid' | 'alert_config_invalid';
export function securityRequestId(value?: string | null): string {
  return typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value)
    ? value.toLowerCase() : randomUUID();
}
let stderrInitialized = false;
let stderrUnavailable = false;
let stderrBackpressured = false;
const maxStderrPendingBytes = 64 * 1024;
export function securityStderr(line: string): void {
  if (!stderrInitialized) {
    stderrInitialized = true;
    // Writable pipe failures arrive as asynchronous events, outside a write() try/catch.
    process.stderr.on('error', () => { stderrUnavailable = true; });
    process.stderr.on('drain', () => { stderrBackpressured = false; });
  }
  // Best effort: retain no application queue and drop while the collector is stalled.
  // Bound even a single caller's line and account for other users of the same stream.
  if (stderrUnavailable || stderrBackpressured || process.stderr.destroyed
    || process.stderr.writableLength + Buffer.byteLength(line) > maxStderrPendingBytes) return;
  if (!process.stderr.write(line)) stderrBackpressured = true;
}
export function securityDiagnostic(code: SecurityDiagnostic, stderr = securityStderr): void {
  try { stderr(JSON.stringify({ version: 1, event: 'security_diagnostic', code }) + '\n'); } catch { /* Logging must not change mutation outcomes. */ }
}
const actions = {
  auth: ['login', 'refresh', 'revoke', 'logout', 'access'],
  permission: ['guide_edit_grant', 'guide_edit_revoke', 'guide_edit_change'],
  purge: ['raw_data_purge'],
  guide: ['guide_create', 'guide_update', 'guide_delete'],
  report: ['report_create', 'report_replace', 'report_version', 'report_archive', 'report_restore'],
};
const integer = (value: unknown, minimum: number): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum;
function sanitize(event: SecurityEvent, timestamp: number): SafeSecurityEvent | null {
  if (!event || typeof event !== 'object') return null;
  // Read once: even accessor-bearing caller objects cannot change primitives after validation.
  const { event: kind, action, outcome, requestId, actorId, factionId, scope } = event;
  if (typeof kind !== 'string' || !Object.hasOwn(actions, kind) || !actions[kind].includes(action) || !['success', 'denied', 'failure'].includes(outcome)) return null;
  // Construct from primitives only. Never serialize caller objects, exceptions or arbitrary metadata.
  const safe: SafeSecurityEvent = { version: 1, timestamp: new Date(timestamp).toISOString(), event: kind,
    action, outcome, requestId: securityRequestId(requestId) };
  if (integer(actorId, 1)) safe.actorId = actorId;
  if (integer(factionId, 1)) safe.factionId = factionId;
  const scopeType = scope?.type;
  if (scope && (scopeType === 'session' || scopeType === 'faction' || scopeType === 'family')) {
    const safeScope: NonNullable<SecurityEvent['scope']> = { type: scopeType };
    for (const key of ['from', 'to', 'targetActorId', 'attacks', 'revives'] as const) {
      const value = scope[key];
      if (integer(value, key === 'targetActorId' ? 1 : 0)) safeScope[key] = value;
    }
    safe.scope = safeScope;
  }
  return safe;
}

interface RecorderOptions {
  sink?: (line: string) => Promise<void>;
  stderr?: (line: string) => void;
  now?: () => number;
  alert?: (event: SafeSecurityEvent) => Promise<void>;
}
export function createSecurityEventRecorder(options: RecorderOptions = {}): (event: SecurityEvent) => Promise<void> {
  const stderr = options.stderr ?? securityStderr;
  const sink = options.sink ?? (async (line: string) => { stderr(line); });
  return async (event) => {
    let safe: SafeSecurityEvent | null;
    try { safe = sanitize(event, (options.now ?? Date.now)()); } catch { safe = null; }
    if (!safe) { securityDiagnostic('invalid_event', stderr); return; }
    const line = JSON.stringify(safe) + '\n';
    try { await sink(line); } catch {
      securityDiagnostic('audit_sink_failed', stderr);
      try { stderr(line); } catch { /* Best effort if both audit destinations are unavailable. */ }
    }
    try { await options.alert?.(safe); } catch { securityDiagnostic('alert_failed', stderr); }
  };
}
export type SecurityEnvironment = Readonly<Record<string, string | undefined>>;
export function securityIntegerSetting(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  if (!/^\d+$/.test(value)) throw new Error('Invalid security setting');
  return Number(value);
}
/** Pass explicit configuration in tests; production reads only these named settings lazily. */
export function createConfiguredSecurityRecorder(env: SecurityEnvironment,
  dependencies: { stderr?: (line: string) => void; fetch?: typeof globalThis.fetch; now?: () => number } = {}) {
  const stderr = dependencies.stderr ?? securityStderr;
  let sink: RecorderOptions['sink'];
  let alert: RecorderOptions['alert'];
  if (env.SECURITY_AUDIT_DIR) {
    try {
      sink = createJsonlSecuritySink({ directory: env.SECURITY_AUDIT_DIR, now: dependencies.now,
        retentionDays: securityIntegerSetting(env.SECURITY_AUDIT_RETENTION_DAYS),
        maxBytes: securityIntegerSetting(env.SECURITY_AUDIT_MAX_BYTES) });
    } catch { securityDiagnostic('audit_config_invalid', stderr); }
  }
  if (env.SECURITY_ALERT_WEBHOOK_URL) {
    try {
      alert = createSecurityAlerts({ url: env.SECURITY_ALERT_WEBHOOK_URL, fetch: dependencies.fetch, now: dependencies.now,
        denialThreshold: securityIntegerSetting(env.SECURITY_ALERT_DENIAL_THRESHOLD),
        windowMs: securityIntegerSetting(env.SECURITY_ALERT_WINDOW_MS), cooldownMs: securityIntegerSetting(env.SECURITY_ALERT_COOLDOWN_MS),
        timeoutMs: securityIntegerSetting(env.SECURITY_ALERT_TIMEOUT_MS) });
    } catch { securityDiagnostic('alert_config_invalid', stderr); }
  }
  return createSecurityEventRecorder({ sink, alert, stderr, now: dependencies.now });
}
let defaultRecorder: ReturnType<typeof createSecurityEventRecorder> | undefined;
export async function recordSecurityEvent(event: SecurityEvent): Promise<void> {
  defaultRecorder ??= createConfiguredSecurityRecorder(process.env);
  await defaultRecorder(event);
}

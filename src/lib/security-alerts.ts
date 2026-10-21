import type { SafeSecurityEvent } from './security-events';

interface AlertOptions {
  url: string;
  fetch?: typeof globalThis.fetch;
  now?: () => number;
  denialThreshold?: number;
  windowMs?: number;
  cooldownMs?: number;
  timeoutMs?: number;
  synthetic?: boolean;
}
/** Generic operator-owned HTTPS JSON webhook. Only the recorder's safe schema crosses this boundary. */
export function createSecurityAlerts(options: AlertOptions): (event: SafeSecurityEvent) => Promise<void> {
  const failure = () => new Error('Security alert unavailable');
  let destination: URL;
  try { destination = new URL(options.url); } catch { throw failure(); }
  if (destination.protocol !== 'https:' || destination.username || destination.password || destination.hash) throw failure();
  const threshold = options.denialThreshold ?? 5;
  const windowMs = options.windowMs ?? 300000;
  const cooldownMs = options.cooldownMs ?? 60000;
  const timeoutMs = options.timeoutMs ?? 2000;
  for (const [value, maximum] of [[threshold, 1000], [windowMs, 3600000], [cooldownMs, 86400000], [timeoutMs, 5000]]) {
    if (!Number.isSafeInteger(value) || value < 1 || value > maximum) throw failure();
  }
  const clock = options.now ?? Date.now;
  const fetch = options.fetch ?? globalThis.fetch;
  let windowStart = clock();
  let denials = 0;
  let nextDeliveryAt = -Infinity;
  return async (event) => {
    const now = clock();
    if (now - windowStart >= windowMs || now < windowStart) { denials = 0; windowStart = now; }
    let reason: 'repeated_denials' | 'destructive_operation' | 'permission_change' | 'synthetic_test' | undefined;
    if (event.outcome === 'denied') {
      denials = Math.min(threshold, denials + 1);
      if (denials >= threshold) reason = 'repeated_denials';
    } else if (event.outcome === 'success') {
      if (event.event === 'purge' || ['guide_delete', 'report_replace', 'report_archive'].includes(event.action)) reason = 'destructive_operation';
      if (event.event === 'permission') reason = 'permission_change';
    }
    if (options.synthetic) reason = 'synthetic_test';
    if (!reason || now < nextDeliveryAt) return;
    // Reserve synchronously before awaiting: concurrent requests cannot bypass the global cooldown.
    nextDeliveryAt = now + cooldownMs;
    const count = reason === 'repeated_denials' ? denials : 1;
    if (reason === 'repeated_denials') { denials = 0; windowStart = now; }
    const source = { event: event.event, action: event.action, outcome: event.outcome, requestId: event.requestId,
      ...(event.actorId !== undefined ? { actorId: event.actorId } : {}),
      ...(event.factionId !== undefined ? { factionId: event.factionId } : {}),
      ...(event.scope ? { scope: event.scope } : {}) };
    const body = JSON.stringify({ version: 1, event: 'security_alert', reason, count, ...(options.synthetic ? { synthetic: true } : {}), source });
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(failure()); }, timeoutMs);
      });
      await Promise.race([timeout, (async () => {
        const response = await fetch(destination, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body, signal: controller.signal, redirect: 'error' });
        // Never read or log operator responses; cancel bodies to release connections.
        void response.body?.cancel().catch(() => {});
        if (!response.ok) throw failure();
      })()]);
    } catch { throw failure(); }
    finally { if (timer !== undefined) clearTimeout(timer); controller.abort(); }
  };
}

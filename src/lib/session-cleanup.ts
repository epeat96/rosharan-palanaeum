import { recordSecurityEvent, securityRequestId, type SecurityEvent } from './security-events';
export interface ExpiredSessionSweep {
  cleaned: number;
  revoked: Array<{ actorId?: number; factionId?: number }>;
}
/** The bounded store statement has committed before any successful event is emitted. */
export async function runSessionExpiryCleanup(store: { purgeExpired(now: number): Promise<ExpiredSessionSweep> },
  now: number, record: (event: SecurityEvent) => Promise<void> = recordSecurityEvent): Promise<number> {
  let result: ExpiredSessionSweep;
  try { result = await store.purgeExpired(now); }
  catch (error) {
    await record({ event: 'auth', action: 'revoke', outcome: 'failure', requestId: securityRequestId(), scope: { type: 'session' } });
    throw error;
  }
  for (const identity of result.revoked) {
    await record({ event: 'auth', action: 'revoke', outcome: 'success', requestId: securityRequestId(),
      actorId: identity.actorId, factionId: identity.factionId, scope: { type: 'session' } });
  }
  return result.cleaned;
}

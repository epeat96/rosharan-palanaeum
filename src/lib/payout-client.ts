import type { PayoutPlan } from '../components/war/types';
import { isPayoutInteger } from './payout-service';

// Results belong to the originating saved report, including after its view unmounts.
export interface PayoutChange {
  reportIdentity: string;
  reportName: string;
  payout?: PayoutPlan;
  requiresReload: boolean;
}

export class PayoutMutationError extends Error {
  constructor(message: string, public readonly requiresReload: boolean) { super(message); }
}

export async function submitPayoutMutation(send: (body: unknown) => Promise<Response>, body: unknown): Promise<PayoutPlan> {
  const response = await send(body);
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new PayoutMutationError(result?.error || `Payout request failed (${response.status}). Retry or reload the report.`, response.status === 409);
  const plan = result?.payout;
  if (result?.ok !== true || !plan || !isPayoutInteger(plan.budget) || !Array.isArray(plan.distribution)) throw new PayoutMutationError('Invalid payout response. Reload the report before retrying.', true);
  return plan;
}

// The synchronous guard also covers duplicate clicks before React re-renders.
export function createPayoutMutationGate() {
  const pending = new Set<string>();
  return {
    async run<T>(key: string, operation: () => Promise<T>): Promise<T | undefined> {
      if (pending.has(key)) return;
      pending.add(key);
      try { return await operation(); } finally { pending.delete(key); }
    },
  };
}

export async function loadPayoutCapability(send: () => Promise<Response>): Promise<boolean> {
  const response = await send();
  if (!response.ok) throw new Error('Payout permissions could not be verified.');
  const result = await response.json();
  return result?.can_manage_payouts === true;
}

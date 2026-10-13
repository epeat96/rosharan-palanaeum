import type { PayoutPlan } from '../components/war/types';
import { isPayoutInteger } from './payout-service';

export interface PayoutOrigin {
  reportIdentity: string;
  reportName: string;
}

// Results belong to the originating saved report, including after its view unmounts.
export interface PayoutChange extends PayoutOrigin {
  operationId?: number;
  payout?: PayoutPlan;
  requiresReload: boolean;
}

export class PayoutMutationError extends Error {
  constructor(message: string, public readonly requiresReload: boolean, options?: ErrorOptions) { super(message, options); }
}

export async function submitPayoutMutation(send: (body: unknown) => Promise<Response>, body: unknown): Promise<PayoutPlan> {
  // A rejected request or missing acknowledgement does not prove rollback.
  // Never retry money mutations against the previous client snapshot.
  const unknownOutcome = (cause?: unknown) => new PayoutMutationError(
    'Payout outcome could not be verified. Reload the saved report before continuing.', true, { cause },
  );
  let response: Response;
  try { response = await send(body); } catch (cause) { throw unknownOutcome(cause); }
  if (response.status >= 500 || response.status === 408 || response.status === 499) throw unknownOutcome();
  let result;
  try { result = await response.json(); } catch (cause) { throw unknownOutcome(cause); }
  if (!response.ok) throw new PayoutMutationError(typeof result?.error === 'string' ? result.error : `Payout request refused (${response.status}).`, response.status === 409);
  const plan = result?.payout;
  if (result?.ok !== true || !plan || !isPayoutInteger(plan.budget) || !Array.isArray(plan.distribution)) throw unknownOutcome();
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

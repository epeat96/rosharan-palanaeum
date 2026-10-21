import { createUpstreamFetcher } from './upstream-fetch';
import { createTornClient } from './upstream-client';
import { enforceLimitDeployment } from './upstream-policy';

import { createSharedTornFetcher } from './shared-torn-fetcher';
import { SharedTornBudget } from './shared-torn-budget';

let sharedBudget: SharedTornBudget | undefined;
async function budget() {
  if (!sharedBudget) sharedBudget = new SharedTornBudget((await import('./db')).getPool());
  return sharedBudget;
}
const client = createTornClient(createSharedTornFetcher(createUpstreamFetcher(), budget));

/** One process owns each key budget; overload rejects immediately instead of queuing. */
export async function fetchTornApi(url: string, apiKey?: string): Promise<Response> {
  enforceLimitDeployment();
  return client.fetch(url, apiKey);
}

/** Request-bound variant shares the exact same budgets while propagating client disconnects. */
export async function fetchTornApiForRequest(url: string, apiKey: string, signal: AbortSignal): Promise<Response> {
  enforceLimitDeployment();
  return client.fetch(url, apiKey, signal);
}

/** Call only after Torn has returned a successful profile proving this key's owner ID. */
export function registerTornKeyOwner(apiKey: string, userId: number): void {
  client.registerKeyOwner(apiKey, userId);
}

/** Invalid/revoked credentials lose their association; outstanding owner quota is retained. */
export function forgetTornKeyOwner(apiKey: string): void {
  client.forgetKeyOwner(apiKey);
}

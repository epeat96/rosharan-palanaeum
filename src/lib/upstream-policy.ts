import { isIP } from 'node:net';
import { limitIdentity, RollingWindowLimiter } from './request-limits';

export const FAMILY_FACTION_IDS = [55523, 53765, 56416] as const;
export class UpstreamPolicyError extends Error {
  constructor(message: string, public readonly status: number) { super(message); }
}

/** This is deployment attestation, not discovery of other replicas. No shared backend exists. */
export function enforceLimitDeployment(env = process.env, production = Boolean(import.meta.env?.PROD) || env.NODE_ENV === 'production') {
  if (!production) return;
  if (env.TORN_LIMIT_MODE !== 'single-instance' || env.NODE_UNIQUE_ID !== undefined ||
      [env.WEB_CONCURRENCY, env.PM2_INSTANCES].some(n => n !== undefined && n !== '1')) {
    throw new UpstreamPolicyError('Torn requests require a single-instance limiter deployment', 503);
  }
}

const windowMs = 60_000;
const globalLogin = new RollingWindowLimiter({ limit: 300, windowMs, maxEntries: 1 });
const globalProxy = new RollingWindowLimiter({ limit: 600, windowMs, maxEntries: 1 });
const loginClients = new RollingWindowLimiter({ limit: 10, windowMs, maxEntries: 2048 });
const loginKeys = new RollingWindowLimiter({ limit: 10, windowMs, maxEntries: 2048 });
const proxyClients = new RollingWindowLimiter({ limit: 120, windowMs, maxEntries: 2048 });
const proxySessions = new RollingWindowLimiter({ limit: 60, windowMs, maxEntries: 2048 });

/** Never parse forwarding headers. Default shared mode works behind Traefik without a faction-wide client cap. */
export function directClientIdentity(request: Request, clientAddress: () => string, env = process.env): string | null {
  if (env.TORN_CLIENT_IP_MODE !== 'direct') return null;
  if (['forwarded', 'x-forwarded-for', 'x-real-ip'].some(header => request.headers.has(header))) {
    throw new UpstreamPolicyError('Forwarded client identity is not permitted in direct-IP mode', 400);
  }
  try {
    const ip = clientAddress();
    return isIP(ip) ? limitIdentity(ip) : null;
  } catch { return null; }
}

export function reserveInbound(kind: 'login' | 'proxy', request: Request, clientAddress: () => string): string | null {
  enforceLimitDeployment();
  const identity = directClientIdentity(request, clientAddress);
  (kind === 'login' ? globalLogin : globalProxy).reserve('aggregate');
  if (identity) (kind === 'login' ? loginClients : proxyClients).reserve(identity);
  return identity;
}

export function reserveLoginKey(apiKey: string, client: string | null) {
  // The key budget is independent of IP, so changing addresses does not reset it.
  loginKeys.reserve(limitIdentity(apiKey));
  if (client) loginKeys.reserve(limitIdentity(`${client}:${apiKey}`));
}

export function reserveProxySession(memberId: number) {
  // Key to verified user ID, not raw JWT: signing in again cannot reset the quota.
  proxySessions.reserve(limitIdentity(String(memberId)));
}

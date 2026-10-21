// Real migrated PG, encrypted revocable sessions, JWT and admission budgets.
// Only the Torn HTTP response is synthetic; no unit persistence/admission mocks.
import type { TestContext } from 'node:test';
import { randomBytes } from 'node:crypto';
import type { UserAuth } from '../../src/lib/permissions';
import { disposablePostgres } from '../db-transactions/disposable-postgres';

export async function legacyRouteFixture(t: TestContext) {
  const fixture = await disposablePostgres();
  const optional = ['SESSION_ENCRYPTION_PREVIOUS_KEYS', 'SECURITY_AUDIT_DIR', 'SECURITY_ALERT_WEBHOOK_URL', 'SECURITY_ALERT_WEBHOOK_TOKEN'] as const;
  const names = ['NODE_ENV', 'DATABASE_URL', 'JWT_SECRET', 'SESSION_ENCRYPTION_KEY', ...optional] as const;
  const previous = new Map(names.map(name => [name, process.env[name]]));
  for (const name of optional) process.env[name] = '';
  process.env.NODE_ENV = 'development';
  process.env.DATABASE_URL = fixture.url;
  process.env.JWT_SECRET = randomBytes(32).toString('hex');
  process.env.SESSION_ENCRYPTION_KEY = randomBytes(32).toString('base64');
  let appPool: import('pg').Pool | undefined;
  try {
    const authority = new Map<string, UserAuth>();
    t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (url.origin !== 'https://api.torn.com' || url.pathname !== '/v2/user') {
        throw new Error('Unexpected upstream request in route fixture');
      }
      const actor = authority.get(url.searchParams.get('key') ?? '');
      if (!actor) throw new Error('Unknown synthetic fixture credential');
      return Response.json({ profile: { id: actor.id, name: actor.name }, faction: { id: actor.factionId, position: actor.position } });
    });
    const { databaseSessionToken } = await import('./session-fixture');
    const { getPool } = await import('../../src/lib/db');
    appPool = getPool();
    return { ...fixture, authority, async session(actor: UserAuth) {
      const session = await databaseSessionToken(fixture.admin, actor, process.env.SESSION_ENCRYPTION_KEY!, process.env.JWT_SECRET!);
      authority.set(session.key, actor);
      return session;
    }, async close() {
      try { await appPool?.end(); } finally {
        try { await fixture.close(); } finally {
          for (const name of names) {
            const value = previous.get(name);
            if (value === undefined) delete process.env[name]; else process.env[name] = value;
          }
        }
      }
    } };
  } catch (error) {
    try { await appPool?.end(); } finally {
      try { await fixture.close(); } finally {
        for (const name of names) {
          const value = previous.get(name);
          if (value === undefined) delete process.env[name]; else process.env[name] = value;
        }
      }
    }
    throw error;
  }
}

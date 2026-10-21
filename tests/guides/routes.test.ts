import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { randomBytes } from 'node:crypto';

// Runs only with committed session/body helpers composed by the coordinator.
// The URL is fixed to a new loopback-only fixture container, never DATABASE_URL.
const enabled = process.env.RUN_GUIDES_ROUTES === '1';
test('guide HTTP handlers with real sessions/Postgres: auth, bounded typed bodies, create collision, stale edits, immutable slug and shared preview', { skip: !enabled, timeout: 60000 }, async t => {
  const name = `rosharan-guide-route-fixture-${process.pid}`;
  const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8', timeout: 30000 }).trim();
  let pool: pg.Pool | undefined;
  let appPool: pg.Pool | undefined;
  const logs: string[] = [];
  t.mock.method(process.stderr, 'write', ((chunk: string) => { logs.push(String(chunk)); return true; }) as any);
  try {
    docker('run', '--detach', '--name', name, '--publish', '127.0.0.1:5465:5432', '--env', 'POSTGRES_PASSWORD=guide_route_dummy', '--env', 'POSTGRES_DB=guide_route_fixture', 'postgres:16-alpine');
    const url = 'postgresql://postgres:guide_route_dummy@127.0.0.1:5465/guide_route_fixture';
    pool = new pg.Pool({ connectionString: url, connectionTimeoutMillis: 500, query_timeout: 3000 });
    for (let i = 0; ; i++) { try { await pool.query('SELECT 1'); break; } catch (error) { if (i > 300) throw error; await new Promise(r => setTimeout(r, 100)); } }
    process.env.NODE_ENV = 'development'; process.env.DATABASE_URL = url;
    process.env.JWT_SECRET = 'guide-test-only-jwt-secret-never-production';
    process.env.SESSION_ENCRYPTION_KEY = randomBytes(32).toString('base64');
    await pool.query('CREATE TABLE guides (slug text PRIMARY KEY, title text NOT NULL, description text NOT NULL, author text NOT NULL, "pubDate" bigint NOT NULL, tags jsonb DEFAULT \'[]\', featured boolean DEFAULT false, content text NOT NULL)');
    await pool.query('CREATE TABLE users (id bigint PRIMARY KEY, faction_id bigint, name text, can_edit_guides boolean DEFAULT false)');
    await pool.query(await readFile(new URL('../../drizzle/pending/guides.sql', import.meta.url), 'utf8'));
    await pool.query(await readFile(new URL('../../drizzle/pending/sessions.sql', import.meta.url), 'utf8'));
    const { sessionService } = await import('../../src/lib/sessions');
    const { signJwt } = await import('../../src/lib/jwt');
    const { getPool } = await import('../../src/lib/db'); appPool = getPool();
    const { POST, PATCH } = await import('../../src/pages/api/guides');
    const preview = await import('../../src/pages/api/guides/preview');
    const { renderGuideMarkdown } = await import('../../src/lib/guide-markdown');
    let upstream = { id: 123, name: 'Verified author', factionId: 55523, position: 'Leader' };
    t.mock.method(globalThis, 'fetch', async () => Response.json({ profile: { id: upstream.id, name: upstream.name }, faction: { id: upstream.factionId, position: upstream.position } }));
    const auth = { ...upstream };
    const session = await sessionService.create(auth, 'synthetic-guide-key');
    const token = await signJwt({ ...auth, sid: session.id, jti: session.tokenId });
    const fields = { slug: 'stable', title: 'Title', description: 'Summary', content: '## Safe\n\n<script>window.guidePwned=1</script><img src=x onerror="alert(1)">', tags: ['war'], featured: false };
    const call = (handler: any, body: unknown, method = 'POST', cookie: string | null = token, headers: Record<string,string> = {}) => handler({ request: new Request('https://example.test/api/guides', {
      method, headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: `rosharan_jwt=${cookie}` } : {}), ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body),
    }) });
    assert.equal((await call(POST, '{', 'POST', null)).status, 401, 'auth runs before malformed body');
    assert.equal((await call(preview.POST, { content: fields.content }, 'POST', null)).status, 401);
    assert.equal((await call(POST, fields, 'POST', token, { 'Content-Length': '1100001' })).status, 413);
    assert.equal((await call(POST, '{')).status, 400);
    assert.equal((await call(POST, { ...fields, content:'x'.repeat(1100001) })).status,413, 'actual streamed bytes are bounded without Content-Length');
    assert.equal((await call(preview.POST, { content:'x'.repeat(1100001) })).status,413);
    assert.equal((await call(preview.POST, { content:42 })).status,400);
    for (const patch of [{ title: 5 }, { featured:'yes' }, { tags:[{}] }, { content:'\u0000' }, { slug:'preview' }]) {
      assert.equal((await call(POST, { ...fields, ...patch })).status, 400);
    }
    const created = await call(POST, { ...fields, author:'Forged', pubDate:1, updatedBy:999 });
    assert.equal(created.status, 201);
    const createdBody = await created.json();
    assert.equal(createdBody.success,true); assert.equal(createdBody.slug,'stable'); assert.equal(createdBody.revision,1);
    const creationEvent = logs.map(line => { try { return JSON.parse(line); } catch { return null; } }).find(event => event?.event === 'guide' && event.action === 'guide_create' && event.outcome === 'success');
    assert.equal(creationEvent?.actorId,123, 'successful guide create must be audited from verified actor');
    assert.equal(creationEvent?.requestId,created.headers.get('X-Request-Id'));
    assert.doesNotMatch(JSON.stringify(creationEvent), /stable|Title|Summary|content|synthetic-guide-key/);
    assert.equal((await call(POST, { ...fields, title:'Collision' })).status, 409);
    assert.equal((await call(POST, { ...fields, originalSlug:'stable', expectedRevision:1 })).status, 400);
    const envelope = { ...fields, originalSlug:'stable', expectedRevision:1 };
    for (const revision of [null, '1', 0, -1, Number.MAX_SAFE_INTEGER]) assert.equal((await call(PATCH, { ...envelope, expectedRevision:revision }, 'PATCH')).status,400);
    assert.equal((await call(PATCH, { ...envelope, slug:'copy' }, 'PATCH')).status, 400);
    assert.equal((await call(PATCH, { ...envelope, title:'Updated' }, 'PATCH')).status, 200);
    assert.equal((await call(PATCH, { ...envelope, title:'Stale overwrite' }, 'PATCH')).status, 409);
    const row = (await pool.query('SELECT * FROM guides')).rows[0];
    assert.equal(row.title,'Updated'); assert.equal(row.author,'Verified author'); assert.notEqual(Number(row.pubDate),1);
    assert.equal(Number(row.updated_by),123); assert.equal(row.updated_by_name,'Verified author'); assert.equal(row.revision,2);
    const html = await (await call(preview.POST, { content: fields.content })).json();
    assert.equal(html.html,renderGuideMarkdown(fields.content));
    assert.doesNotMatch(html.html,/script|onerror|guidePwned/);
    // Fresh authority removes leadership and scoped delegation is checked by the route.
    upstream.position = 'Member';
    assert.equal((await call(PATCH, { ...envelope, expectedRevision:2, title:'Demoted' }, 'PATCH')).status,403);
    await pool.query('INSERT INTO users VALUES (123,53765,\'Old faction delegation\',true)');
    assert.equal((await call(POST, { ...fields, slug:'wrong-faction' })).status,403);
    await pool.query('UPDATE users SET faction_id=55523');
    assert.equal((await call(POST, { ...fields, slug:'delegated' })).status,201);
    await pool.query('ALTER TABLE guides RENAME TO guides_unavailable');
    const unavailable = await call(POST, { ...fields, slug:'db-failure' });
    await pool.query('ALTER TABLE guides_unavailable RENAME TO guides');
    assert.equal(unavailable.status,500); assert.doesNotMatch(await unavailable.text(), /SQL|postgres|relation|guide_route_dummy/);
    upstream.factionId = 53765;
    assert.equal((await call(POST, { ...fields, slug:'moved-faction' })).status,401);
    assert.equal(Number((await pool.query('SELECT count(*) FROM guides')).rows[0].count),2);
    const expired = await call(POST, fields);
    assert.equal(expired.status,401);
    assert.equal(expired.headers.get('Cache-Control'),'private, no-store');
    const events = logs.flatMap(line => { try { return [JSON.parse(line)]; } catch { return []; } });
    assert.ok(events.some(event => event.event === 'guide' && event.action === 'guide_update' && event.outcome === 'success'));
    assert.ok(events.some(event => event.event === 'guide' && event.action === 'guide_update' && event.outcome === 'denied'));
    assert.ok(events.some(event => event.event === 'guide' && event.action === 'guide_create' && event.outcome === 'denied'));
    assert.ok(events.some(event => event.event === 'guide' && event.action === 'guide_create' && event.outcome === 'failure' && event.requestId === unavailable.headers.get('X-Request-Id')));
  } finally { await appPool?.end(); await pool?.end(); docker('rm', '--force', name); }
});

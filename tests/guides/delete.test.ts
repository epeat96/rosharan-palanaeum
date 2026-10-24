import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import { PgDialect } from 'drizzle-orm/pg-core';
import { randomUUID } from 'node:crypto';
import * as store from '../../src/lib/guide-store';
import * as validation from '../../src/lib/api-validation';
import * as bodyReader from '../../src/lib/request-body';

function handler(options: { authenticated?: boolean; allowed?: boolean; result?: string; fail?: boolean; method?: 'DELETE' | 'PATCH' } = {}) {
  const calls: unknown[][] = [], events: any[] = [];
  const actor = { id: 123, name: 'Editor', factionId: 55523 };
  const module = { exports: {} as any }, localRequire = createRequire(import.meta.url);
  const source = readFileSync(new URL('../../src/pages/api/guides.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const response = (data: unknown, status = 200, id = 'request-fixture') => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store', 'X-Request-Id': id } });
  vm.runInNewContext(compiled, { module, exports: module.exports, Response, Request, console,
    require: (path: string) => path === '../../lib/auth' ? {
      authRequestId: () => 'request-fixture', requireFreshUserAuth: async () => options.authenticated === false ? null : actor,
    } : path === '../../lib/db' ? { db: 'synthetic-db' } : path === '../../lib/permissions' ? {
      getCanEditGuides: async (user: unknown) => { assert.equal(user, actor); return options.allowed !== false; },
      apiError: (error: string, status: number, id: string) => response({ error }, status, id),
      jsonResponse: response, serverError: (_operation: string, id: string) => response({ error: 'Please try again.' }, 500, id),
    } : path === '../../lib/request-body' ? bodyReader : path === '../../lib/api-validation' ? validation : path === '../../lib/guide-store' ? {
      updateGuide: async (...args: unknown[]) => { calls.push(args); return { kind: options.result ?? 'saved', guide: { slug: 'shared-guide', revision: 4 } }; },
      deleteGuide: async (...args: unknown[]) => { calls.push(args); if (options.fail) throw new Error('private database details'); return { kind: options.result ?? 'deleted' }; },
    } : path === '../../lib/security-events' ? { recordSecurityEvent: async (event: unknown) => { events.push(event); } } : localRequire(path),
  });
  const run = async (payload: unknown, headers: Record<string, string> = {}) => {
    assert.equal(typeof module.exports.DELETE, 'function', 'guides must expose DELETE');
    return module.exports[options.method ?? 'DELETE']({ request: new Request('https://fixture.test/api/guides', {
      method: options.method ?? 'DELETE', headers: { 'Content-Type': 'application/json', ...headers }, body: typeof payload === 'string' ? payload : JSON.stringify(payload),
    }) });
  };
  return { run, calls, events };
}
const payload = { originalSlug: 'shared-guide', expectedRevision: 3, guideId: 'e168a609-c7ec-46ae-a7e4-f600717622b4' };
test('guide deletion requires fresh sign-in and guide-edit permission before reading the body', async () => {
  for (const [options, status] of [[{ authenticated: false }, 401], [{ allowed: false }, 403]] as const) {
    const h = handler(options), response = await h.run('{');
    assert.equal(response.status, status); assert.equal(h.calls.length, 0);
    assert.equal((await response.json()).deletionRejected, true);
    assert.equal(h.events[0].action, 'guide_delete'); assert.equal(h.events[0].outcome, 'denied');
  }
});
test('guide deletion validates and bounds the exact guide and version before any delete', async () => {
  for (const value of ['{', null, [], {}, { ...payload, originalSlug: '../other' }, { ...payload, originalSlug: '' },
    ...[undefined, null, '', 123, 'not-a-uuid'].map(guideId => ({ ...payload, guideId })),
    ...[null, '3', 0, -1, 1.5, Number.MAX_SAFE_INTEGER].map(expectedRevision => ({ ...payload, expectedRevision }))]) {
    const h = handler(); assert.equal((await h.run(value)).status, 400); assert.equal(h.calls.length, 0);
  }
  const h = handler(); assert.equal((await h.run(payload, { 'Content-Length': '20000' })).status, 413); assert.equal(h.calls.length, 0);
});
test('authorized deletion passes only validated identity/version and records the verified actor', async () => {
  const h = handler(), response = await h.run({ ...payload, actorId: 999, factionId: 1 });
  assert.equal(response.status, 200); assert.equal((await response.json()).success, true);
  assert.deepEqual(h.calls, [['synthetic-db', 'shared-guide', 3, payload.guideId]]);
  assert.equal(h.events[0].actorId, 123); assert.equal(h.events[0].factionId, 55523); assert.equal(h.events[0].scope.type, 'family');
  assert.equal(h.events[0].outcome, 'success'); assert.equal(h.events[0].requestId, response.headers.get('X-Request-Id'));
});
test('changed and missing guides are not reported as deleted; database errors stay private', async () => {
  for (const [options, status] of [[{ result: 'conflict' }, 409], [{ result: 'missing' }, 404], [{ fail: true }, 500]] as const) {
    const h = handler(options), response = await h.run(payload);
    assert.equal(response.status, status);
    const result = await response.json();
    assert.doesNotMatch(JSON.stringify(result), /private database/);
    assert.equal(result.deletionRejected, status === 500 ? undefined : true, 'only known rejection/conflict responses prove no deletion');
    assert.equal(h.events[0].outcome, status === 500 ? 'failure' : 'denied');
  }
});
test('store deletes only the requested guide version and classifies concurrent changes safely', async () => {
  const remove = (store as any).deleteGuide;
  assert.equal(typeof remove, 'function', 'store must provide revision-checked deletion');
  const dialect = new PgDialect();
  for (const [deleted, existing, expected] of [[true, null, 'deleted'], [false, { revision: 4 }, 'conflict'], [false, null, 'missing']] as const) {
    const statements: any[] = [];
    const db = {
      delete: () => ({ where: (condition: any) => { statements.push(dialect.sqlToQuery(condition)); return { returning: async () => deleted ? [{ slug: 'shared-guide' }] : [] }; } }),
      select: () => ({ from: () => ({ where: () => ({ limit: async () => existing ? [existing] : [] }) }) }),
    };
    assert.equal((await remove(db, 'shared-guide', 3, payload.guideId)).kind, expected);
    assert.deepEqual(statements[0].params, ['shared-guide', 3, payload.guideId]);
    assert.match(statements[0].sql, /"guides"\."slug".*and.*"guides"\."revision".*and.*"guides"\."id"/);
  }
});

test('a stale deletion cannot remove a replacement created at the same slug and revision', async () => {
  // Evaluate the real Drizzle predicate against synthetic rows, including any
  // identity clauses. Omitting incarnation identity must remove the replacement
  // and fail this regression, even if slug and revision validation still pass.
  let row: any = null;
  const dialect = new PgDialect();
  const db = {
    insert: () => ({ values: (value: any) => ({ onConflictDoNothing: () => ({ returning: async () => row ? [] : [row = { ...value, id: randomUUID() }] }) }) }),
    delete: () => ({ where: (condition: any) => ({ returning: async () => {
      const { sql, params } = dialect.sqlToQuery(condition);
      const clauses = [...sql.matchAll(/"guides"\."(\w+)" = \$(\d+)/g)];
      assert.ok(clauses.length >= 2, 'evaluate actual column equality clauses');
      if (!row || !clauses.every(([, column, parameter]) => row[column] === params[Number(parameter) - 1])) return [];
      const deleted = row; row = null; return [deleted];
    } }) }),
    select: () => ({ from: () => ({ where: () => ({ limit: async () => row ? [row] : [] }) }) }),
  } as any;
  const fields = { slug: 'shared-guide', title: 'Original', description: 'Summary', content: 'Original', tags: [], featured: false };
  const actor = { id: 123, name: 'Editor' };
  const original = (await store.createGuide(db, fields, actor))!;
  const remove = store.deleteGuide as any;
  assert.equal((await remove(db, fields.slug, original.revision, original.id)).kind, 'deleted');
  const replacement = (await store.createGuide(db, { ...fields, title: 'Replacement' }, actor))!;
  assert.equal(replacement.revision, original.revision);
  assert.notEqual(replacement.id, original.id);
  assert.equal((await remove(db, fields.slug, original.revision, original.id)).kind, 'conflict');
  assert.equal(row.title, 'Replacement');
  assert.equal((await remove(db, fields.slug, replacement.revision, replacement.id)).kind, 'deleted');
});

const editFields = { slug: 'shared-guide', title: 'Original', description: 'Summary', content: 'Original', tags: [], featured: false };
test('PATCH requires a valid guide incarnation and forwards it to the store', async () => {
  for (const guideId of [undefined, null, '', 123, 'not-a-uuid']) {
    const h = handler({ method: 'PATCH' });
    assert.equal((await h.run({ ...payload, ...editFields, guideId })).status, 400);
    assert.equal(h.calls.length, 0);
  }
  const h = handler({ method: 'PATCH' });
  assert.equal((await h.run({ ...payload, ...editFields })).status, 200);
  assert.equal(h.calls[0][5], payload.guideId);
});

for (const boundary of ['initial read', 'no-op read', 'atomic write'] as const) {
  test(`stale PATCH cannot overwrite a replacement at the ${boundary} boundary`, async () => {
    const oldId = payload.guideId, newId = randomUUID();
    let row = { ...editFields, title: boundary === 'initial read' ? 'Replacement' : 'Original', id: boundary === 'atomic write' ? oldId : newId, revision: 3 };
    const dialect = new PgDialect();
    const replacement = { ...editFields, title: boundary === 'no-op read' ? 'Original' : 'Replacement', id: newId, revision: 3 };
    const db = {
      select: () => ({ from: () => ({ where: () => ({ limit: async () => [row] }) }) }),
      update: () => ({ set: (changes: any) => ({ where: (condition: any) => ({ returning: async () => {
        row = replacement;
        const { sql, params } = dialect.sqlToQuery(condition);
        const clauses = [...sql.matchAll(/"guides"\."(\w+)" = \$(\d+)/g)];
        assert.ok(clauses.length >= 2);
        if (!clauses.every(([, column, parameter]) => (row as any)[column] === params[Number(parameter) - 1])) return [];
        row = { ...row, ...changes, revision: 4 }; return [row];
      } }) }) }),
    } as any;
    const fields = { ...editFields, title: boundary === 'no-op read' ? 'Original' : 'Stale overwrite' };
    assert.equal((await (store.updateGuide as any)(db, 'shared-guide', 3, fields, { id: 123, name: 'Editor' }, oldId)).kind, 'conflict');
    assert.equal(row.id, newId);
    assert.equal(row.title, replacement.title);
    assert.equal(row.revision, 3);
  });
}

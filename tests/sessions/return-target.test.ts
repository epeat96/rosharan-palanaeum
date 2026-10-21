import test from 'node:test';
import assert from 'node:assert/strict';
import { safeReturnTarget } from '../../src/lib/return-target';
test('root and subpath return targets preserve deep links and query', () => {
  for (const base of ['', '/']) assert.equal(safeReturnTarget('/war/accolades?name=Named%20War&from=1', base), '/war/accolades?name=Named%20War&from=1');
  for (const base of ['/library', '/library/']) {
    assert.equal(safeReturnTarget('/library/guides/rules?section=one', base), '/library/guides/rules?section=one');
    assert.equal(safeReturnTarget(null, base), '/library/');
    assert.equal(safeReturnTarget('/outside', base), '/library/');
    assert.equal(safeReturnTarget('/library-other', base), '/library/');
  }
});
test('untrusted targets cannot escape the application or create login/API loops', () => {
  for (const value of ['https://evil.test/', '//evil.test/', '/\\evil.test', '/foo//bar', '/%2f%2fevil.test', '/%5cevil', '/a/../outside', '/a/%2e%2e/outside', '/foo\nbar', '/login?returnTo=/foo', '/api/auth/logout', '/%252f%252fevil.test', '/x#fragment', '/foo?x=%0d%0aLocation:evil']) {
    assert.equal(safeReturnTarget(value, '/'), '/', value);
  }
});

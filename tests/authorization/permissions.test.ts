import test from 'node:test';
import assert from 'node:assert/strict';
import { canManageReports, canManagePayouts, canManagePermissions, canEditGuides, parseReportRange, routePath, isPublicRoute } from '../../src/lib/permissions';

const member = { id: 123, name: 'Archivist', factionId: 55523, position: 'Member' };

test('management capability matrix is restricted to family leadership', () => {
  for (const capability of [canManageReports, canManagePayouts, canManagePermissions]) {
    assert.equal(capability(null), false);
    assert.equal(capability(member), false);
    assert.equal(capability({ ...member, position: 'Leader' }), true);
    assert.equal(capability({ ...member, position: 'Co-leader', factionId: 53765 }), true);
    assert.equal(capability({ ...member, position: 'Leader', factionId: 999 }), false);
  }
});

test('guide permission is family shared but delegation matches trusted identity and faction', () => {
  assert.equal(canEditGuides({ ...member, position: 'Leader' }), true);
  assert.equal(canEditGuides(member, { id: 123, faction_id: 55523, can_edit_guides: true }), true);
  assert.equal(canEditGuides(member, { id: 456, faction_id: 55523, can_edit_guides: true }), false);
  assert.equal(canEditGuides(member, { id: 123, faction_id: 53765, can_edit_guides: true }), false);
  assert.equal(canEditGuides(member, { id: 123, faction_id: 55523, can_edit_guides: false }), false);
});

test('report range requires safe integers in order and caps work at 31 days', () => {
  assert.deepEqual(parseReportRange('1', '2'), { from: 1, to: 2 });
  assert.deepEqual(parseReportRange('0', String(31 * 86400)), { from: 0, to: 31 * 86400 });
  for (const [from, to] of [[null, null], ['1junk', '2'], ['1.5', '2'], ['-1', '2'], ['2', '1'], ['0', String(31 * 86400 + 1)], ['1', '9007199254740992']]) {
    assert.equal(parseReportRange(from, to), null);
  }
});

test('public allowlist handles configured base and does not exempt API-shaped assets', () => {
  assert.equal(routePath('/palanaeum/api/war/report/', '/palanaeum/'), '/api/war/report');
  assert.equal(routePath('/palanaeum/', '/palanaeum'), '/');
  for (const path of ['/login', '/api/auth/login', '/api/auth/logout', '/api/health', '/favicon.svg', '/_astro/client.js']) assert.equal(isPublicRoute(path), true);
  for (const path of ['/', '/guides/example', '/api/war/report.js', '/api/admin/users', '/src/secrets.ts']) assert.equal(isPublicRoute(path), false);
  assert.equal(isPublicRoute('/@vite/client', true), true);
});

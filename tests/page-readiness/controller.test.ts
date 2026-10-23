import test from 'node:test';
import assert from 'node:assert/strict';
import { createPageReadiness, pageLoadingRoute } from '../../src/lib/page-readiness';

test('a page waits for every finite initial participant and ignores later action work', () => {
  const page = createPageReadiness(['session', 'dashboard']);
  page.settle('dashboard');
  assert.equal(page.getSnapshot().ready, false);
  assert.deepEqual(page.getSnapshot().pending, ['session']);
  page.settle('polling');
  assert.equal(page.getSnapshot().ready, false);
  page.settle('session');
  assert.equal(page.getSnapshot().ready, true);
  page.settle('dashboard');
  assert.equal(page.getSnapshot().ready, true);
});

test('failure settlement reveals recoverable content', () => {
  const page = createPageReadiness(['session', 'roster']);
  page.settle('session');
  page.settle('roster'); // Settled means usable success, empty, denied, or error UI.
  assert.equal(page.getSnapshot().ready, true);
});

test('route registration is base-aware and never misidentifies lookalike prefixes', () => {
  assert.equal(pageLoadingRoute('/palanaeum/guides/new', '/palanaeum/').kind, 'editor');
  assert.equal(pageLoadingRoute('/palanaeum/guides/field/edit/', '/palanaeum/').kind, 'editor');
  assert.equal(pageLoadingRoute('/palanaeum/guides/field', '/palanaeum/').kind, 'reading');
  assert.deepEqual(pageLoadingRoute('/palanaeum/tools/dashboard', '/palanaeum/').expected, ['session', 'assets', 'dashboard']);
  assert.deepEqual(pageLoadingRoute('/war', '/').expected, ['session', 'assets', 'war-permissions', 'war-source', 'war-history', 'war-imports']);
  assert.deepEqual(pageLoadingRoute('/palanaeum-other/war', '/palanaeum/').expected, []);
  assert.deepEqual(pageLoadingRoute('/login', '/').expected, ['login', 'assets']);
  assert.deepEqual(pageLoadingRoute('/war/accolades', '/').expected, ['session', 'assets']);
});

test('non-browser consumers can settle readiness without a DOM', async () => {
  const { markPageReady } = await import('../../src/lib/page-readiness');
  assert.doesNotThrow(() => markPageReady('war-source'));
});

import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
const source = readFileSync(new URL('../../src/components/loading/loading-presentation.js', import.meta.url), 'utf8');
function presentation() {
  const root = new EventTarget();
  root.dataset = { expected: 'session' };
  const attributes = new Map();
  root.setAttribute = (key, value) => attributes.set(key, value);
  root.removeAttribute = key => attributes.delete(key);
  const document = new EventTarget(), window = new EventTarget();
  document.currentScript = { parentElement: root };
  let timeout, cleared = false;
  vm.runInNewContext(source, { document, window, Event, setTimeout(fn) { timeout = fn; return 1; }, clearTimeout() { cleared = true; } });
  return { root, attributes, document, window, timeout, cleared: () => cleared };
}
test('prepaint opt-in is synchronous and bounded fallback reveals with busy state removed', () => {
  const page = presentation();
  assert.equal(page.root.dataset.state, 'loading');
  assert.equal(page.attributes.get('aria-busy'), 'true');
  page.timeout();
  assert.equal(page.root.dataset.state, 'recovered');
  assert.equal(page.attributes.has('aria-busy'), false);
});
test('leaving a pending page reveals before caching it so back navigation cannot retain a dead gate', () => {
  const page = presentation();
  page.window.dispatchEvent(new Event('pagehide'));
  assert.equal(page.cleared(), true);
  assert.equal(page.root.dataset.state, 'recovered');
  assert.equal(page.attributes.has('aria-busy'), false);
});

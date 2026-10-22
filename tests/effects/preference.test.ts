import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeEffectsBase, effectsStorageKey, parseEffectsChoice, createEffectsPreferenceStore } from '../../src/lib/effects-preference';

test('installation bases normalize and isolate preferences', () => {
  assert.equal(normalizeEffectsBase(''), '/');
  assert.equal(normalizeEffectsBase('///'), '/');
  assert.equal(normalizeEffectsBase('palanaeum///'), '/palanaeum');
  assert.equal(effectsStorageKey('/'), 'rosharan-effects:v1:/');
  assert.equal(effectsStorageKey('/palanaeum/'), 'rosharan-effects:v1:/palanaeum');
  assert.notEqual(effectsStorageKey('/'), effectsStorageKey('/palanaeum'));
});

test('only exact on and off are recognized', () => {
  for (const value of [null, '', 'enabled', 'ON', ' off ', 'junk']) assert.equal(parseEffectsChoice(value), 'unknown');
  assert.equal(parseEffectsChoice('on'), 'on');
  assert.equal(parseEffectsChoice('off'), 'off');
});

test('initial snapshot is still/unknown and initialization reads once', () => {
  let reads = 0;
  const store = createEffectsPreferenceStore({ basePath: '/', getStorage: () => ({ getItem() { reads++; return 'on'; }, setItem() {} }) });
  assert.deepEqual(store.getSnapshot(), { choice: 'unknown', persistenceError: false });
  store.initialize(); store.initialize();
  assert.equal(reads, 1);
  assert.deepEqual(store.getSnapshot(), { choice: 'on', persistenceError: false });
});

test('choices persist exactly with installation key and notify subscribers', () => {
  const writes: string[][] = [];
  const store = createEffectsPreferenceStore({ basePath: '/palanaeum/', getStorage: () => ({ getItem: () => null, setItem: (key, value) => { writes.push([key, value]); } }) });
  let notifications = 0;
  const unsubscribe = store.subscribe(() => notifications++);
  store.initialize(); store.choose('on'); store.choose('off');
  assert.deepEqual(writes, [['rosharan-effects:v1:/palanaeum', 'on'], ['rosharan-effects:v1:/palanaeum', 'off']]);
  assert.equal(notifications, 2);
  unsubscribe(); store.choose('on');
  assert.equal(notifications, 2);
});

test('blocked getters/readers/writers and missing storage stay usable', () => {
  const cases = [
    () => { throw new Error('blocked getter'); },
    () => null,
    () => ({ getItem() { throw new Error('blocked reader'); }, setItem() { throw new Error('blocked writer'); } }),
    () => ({ getItem: () => null, setItem() { throw new Error('quota'); } }),
  ];
  for (const getStorage of cases) {
    const store = createEffectsPreferenceStore({ basePath: '/', getStorage });
    store.initialize(); store.choose('off'); store.initialize();
    assert.deepEqual(store.getSnapshot(), { choice: 'off', persistenceError: true });
  }
});

test('external values notify without echo writes, and errors clear after a successful choice', () => {
  let blocked = true; let writes = 0; let notifications = 0;
  const store = createEffectsPreferenceStore({ basePath: '/', getStorage: () => ({ getItem: () => null, setItem() { if (blocked) throw Error('quota'); writes++; } }) });
  store.subscribe(() => notifications++);
  store.choose('on');
  assert.equal(store.getSnapshot().persistenceError, true);
  blocked = false; store.choose('off');
  assert.equal(store.getSnapshot().persistenceError, false);
  for (const value of ['on', 'off', 'invalid', 'on', null]) {
    store.receiveStorageValue(value);
    assert.equal(store.getSnapshot().choice, parseEffectsChoice(value));
  }
  assert.equal(writes, 1);
  assert.equal(notifications, 7);
  const snapshot = store.getSnapshot();
  store.receiveStorageValue(null);
  assert.equal(store.getSnapshot(), snapshot, 'unchanged snapshots remain referentially stable');
});

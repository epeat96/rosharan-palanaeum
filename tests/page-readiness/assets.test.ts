import test from 'node:test';
import assert from 'node:assert/strict';
import { waitForPageAssets } from '../../src/lib/page-assets';
const tick = () => new Promise(resolve => setImmediate(resolve));
function fixture() {
  const image = Object.assign(new EventTarget(), { complete: false, decode: async () => {} });
  let fontsReady!: () => void;
  const fonts = { ready: new Promise<void>(resolve => { fontsReady = resolve; }) };
  const doc = { querySelector: () => image, fonts } as unknown as Document;
  return { image, doc, fontsReady };
}
test('critical scene and initial fonts start independently and both settle before reveal', async () => {
  const { image, doc, fontsReady } = fixture();
  let done = false;
  const pending = waitForPageAssets(doc, new AbortController().signal).then(() => { done = true; });
  fontsReady(); await tick(); assert.equal(done, false);
  image.dispatchEvent(new Event('load')); await pending;
  assert.equal(done, true);
});
test('scene failure is recoverable while fonts still participate', async () => {
  const { image, doc, fontsReady } = fixture();
  let done = false;
  const pending = waitForPageAssets(doc, new AbortController().signal).then(() => { done = true; });
  image.dispatchEvent(new Event('error')); await tick(); assert.equal(done, false);
  fontsReady(); await pending; assert.equal(done, true);
});
test('abort releases pending scene listeners and fonts without waiting indefinitely', async () => {
  const { doc } = fixture(); const controller = new AbortController();
  const pending = waitForPageAssets(doc, controller.signal);
  controller.abort(); await pending;
});
test('a cached scene still waits for decode completion', async () => {
  const { image, doc, fontsReady } = fixture();
  let decoded!: () => void;
  image.complete = true;
  image.decode = () => new Promise<void>(resolve => { decoded = resolve; });
  let done = false;
  const pending = waitForPageAssets(doc, new AbortController().signal).then(() => { done = true; });
  fontsReady(); await tick(); assert.equal(done, false);
  decoded(); await pending; assert.equal(done, true);
});

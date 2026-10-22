import test from 'node:test';
import assert from 'node:assert/strict';
import { startAtmosphere } from '../../src/components/effects/atmosphere';

// Fake only platform scheduling/drawing: exercise the real renderer's owned resources.
function platform(width = 1280, broken = false) {
  const listeners = new Map<EventTarget, Map<string, Set<EventListenerOrEventListenerObject>>>();
  function target() {
    const value = new EventTarget(); const types = new Map<string, Set<EventListenerOrEventListenerObject>>();
    listeners.set(value, types);
    const add = value.addEventListener.bind(value); const remove = value.removeEventListener.bind(value);
    value.addEventListener = (type, listener, options) => {
      if (listener) { const set = types.get(type) ?? new Set(); set.add(listener); types.set(type, set); }
      add(type, listener, options);
    };
    value.removeEventListener = (type, listener, options) => { if (listener) types.get(type)?.delete(listener); remove(type, listener, options); };
    return value;
  }
  const doc = target() as EventTarget & { hidden: boolean; defaultView: unknown };
  doc.hidden = false;
  const media = Object.assign(target(), { matches: false });
  let sequence = 0; let arcs = 0; let clears = 0; let scale = 0;
  const queue = new Map<number, FrameRequestCallback>();
  const win = Object.assign(target(), {
    innerWidth: width, innerHeight: 800, devicePixelRatio: 3,
    matchMedia: () => media,
    getComputedStyle: () => ({ getPropertyValue: () => '#91A4B5' }),
    requestAnimationFrame(callback: FrameRequestCallback) { const id = ++sequence; queue.set(id, callback); return id; },
    cancelAnimationFrame(id: number) { queue.delete(id); },
  });
  doc.defaultView = win;
  const context = {
    setTransform(value: number) { scale = value; },
    clearRect() { clears++; }, beginPath() {}, fill() {}, save() {}, restore() {}, rect() {}, clip() {},
    arc() { arcs++; }, fillStyle: '', globalAlpha: 1,
  };
  const canvas = Object.assign(target(), { ownerDocument: doc, width: 0, height: 0, getContext: () => broken ? null : context });
  function frame(time: number) { arcs = 0; const callbacks = [...queue.values()]; queue.clear(); callbacks.forEach(cb => cb(time)); return arcs; }
  return { listenerCount: () => [...listeners.values()].reduce((total, types) => total + [...types.values()].reduce((n, set) => n + set.size, 0), 0), doc, media, win, canvas: canvas as unknown as HTMLCanvasElement, context, queue, frame, get clears() { return clears; }, get scale() { return scale; } };
}

test('ambient budget, resolution cap and 24 FPS hold across desktop/mobile resize', () => {
  const p = platform(); const stop = startAtmosphere(p.canvas);
  assert.equal(p.scale, 1.5); assert.equal(p.canvas.width, 1920);
  assert.equal(p.queue.size, 1);
  assert.equal(p.frame(0), 32);
  assert.equal(p.frame(16), 0); assert.equal(p.frame(32), 0);
  assert.equal(p.frame(42), 32);
  p.win.innerWidth = 390; p.win.dispatchEvent(new Event('resize'));
  assert.equal(p.frame(84), 12); assert.equal(p.canvas.width, 585);
  stop(); assert.equal(p.queue.size, 0); assert.equal(p.canvas.width, 0);
});

test('transient marks replace oldest at 12, expire, and clear on pointer leave', () => {
  const p = platform(); const stop = startAtmosphere(p.canvas); p.frame(0);
  for (let i = 0; i < 30; i++) p.win.dispatchEvent(Object.assign(new Event('pointermove'), { clientX: 10, clientY: 100, pointerType: 'mouse' }));
  assert.equal(p.frame(42), 44);
  p.doc.dispatchEvent(new Event('pointerleave')); assert.equal(p.frame(84), 32);
  p.win.dispatchEvent(Object.assign(new Event('click'), { clientX: 10, clientY: 100, pointerType: 'mouse' }));
  assert.equal(p.frame(126), 33); assert.equal(p.frame(1200), 32);
  stop();
});

test('hidden/reduced motion pause without queued work or catch-up; teardown removes listeners', () => {
  const p = platform(); const stop = startAtmosphere(p.canvas); p.frame(0);
  p.doc.hidden = true; p.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(p.queue.size, 0);
  p.doc.hidden = false; p.doc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(p.queue.size, 1); assert.equal(p.frame(100000), 32);
  p.media.matches = true; p.media.dispatchEvent(new Event('change')); assert.equal(p.queue.size, 0);
  p.media.matches = false; p.media.dispatchEvent(new Event('change')); assert.equal(p.queue.size, 1);
  stop(); stop();
  const clears = p.clears;
  p.win.dispatchEvent(new Event('resize')); p.doc.dispatchEvent(new Event('visibilitychange')); p.media.dispatchEvent(new Event('change'));
  assert.equal(p.queue.size, 0); assert.equal(p.clears, clears); assert.equal(p.listenerCount(), 0);
});

test('context acquisition failure throws safely; drawing failure tears down and signals once', () => {
  assert.throws(() => startAtmosphere(platform(1280, true).canvas), /context/i);
  const p = platform(); let errors = 0; p.canvas.addEventListener('atmosphereerror', () => errors++);
  const stop = startAtmosphere(p.canvas);
  p.context.arc = () => { throw Error('lost'); };
  p.frame(0); assert.equal(p.queue.size, 0); assert.equal(errors, 1); assert.equal(p.canvas.width, 0);
  p.win.dispatchEvent(new Event('resize')); assert.equal(p.queue.size, 0); stop();
});

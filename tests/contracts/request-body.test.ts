import assert from 'node:assert/strict';
import { test } from 'node:test';

// Dynamic import lets a missing contract produce an explicit failing assertion in RED.
async function contract() {
  const module = await import('../../src/lib/request-body').catch(() => null);
  assert.ok(module, 'shared bounded JSON reader must exist');
  return module;
}
function request(stream: ReadableStream<Uint8Array>, options: RequestInit = {}) {
  return new Request('http://fixture.test', { method: 'POST', body: stream, duplex: 'half', ...options } as RequestInit);
}
const bytes = (value: string) => new TextEncoder().encode(value);
async function rejectsStatus(work: Promise<unknown>, status: number) {
  const { RequestBodyError } = await contract();
  await assert.rejects(work, (error: unknown) => {
    assert.ok(error instanceof RequestBodyError);
    assert.equal(error.status, status);
    assert.doesNotMatch(error.message, /private-fixture|SyntaxError|stack/);
    return true;
  });
}

test('reads chunked JSON exactly at the byte limit, including split UTF-8', async () => {
  const { readJsonBody } = await contract();
  const chunks = bytes('{"text":"é"}');
  const stream = new ReadableStream<Uint8Array>({ start(c) { for (const byte of chunks) c.enqueue(Uint8Array.of(byte)); c.close(); } });
  assert.deepEqual(await readJsonBody(request(stream), { maxBytes: 13 }), { text: 'é' });
});

for (const length of [undefined, '1', '9999999999999999999999999']) {
  test(`rejects oversize streamed bytes and cancels with Content-Length ${length}`, async () => {
    const { readJsonBody } = await contract();
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(bytes('"123456789"')); }, cancel() { cancelled = true; } });
    await rejectsStatus(readJsonBody(request(stream, { headers: length ? { 'Content-Length': length } : {} }), { maxBytes: 10 }), 413);
    assert.equal(cancelled, true);
  });
}

test('deadline bounds a stalled read even when cancellation itself never settles', async () => {
  const { readJsonBody } = await contract();
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({ cancel() { cancelled = true; return new Promise(() => {}); } });
  await rejectsStatus(readJsonBody(request(stream), { maxBytes: 100, timeoutMs: 20 }), 408);
  assert.equal(cancelled, true);
});

test('deadline is total elapsed time rather than resetting for each chunk', async () => {
  const { readJsonBody } = await contract();
  let timer: ReturnType<typeof setInterval>;
  const stream = new ReadableStream<Uint8Array>({
    start(c) { timer = setInterval(() => c.enqueue(bytes(' ')), 5); },
    cancel() { clearInterval(timer); },
  });
  await rejectsStatus(readJsonBody(request(stream), { maxBytes: 10000, timeoutMs: 30 }), 408);
});

for (const preAborted of [true, false]) {
  test(`client cancellation rejects safely (already aborted: ${preAborted})`, async () => {
    const { readJsonBody } = await contract();
    const abort = new AbortController();
    let cancelled = false;
    const stream = new ReadableStream<Uint8Array>({ cancel() { cancelled = true; } });
    if (preAborted) abort.abort('private-fixture');
    const work = readJsonBody(request(stream, { signal: abort.signal }), { maxBytes: 100, timeoutMs: 100 });
    if (!preAborted) abort.abort('private-fixture');
    await rejectsStatus(work, 499);
    assert.equal(cancelled, true);
  });
}

for (const input of ['', '{"private-fixture":', Uint8Array.of(34, 255, 34)]) {
  test(`invalid JSON or encoding is a safe 400 (${typeof input === 'string' ? input.length : 'utf8'})`, async () => {
    const { readJsonBody } = await contract();
    const stream = new ReadableStream<Uint8Array>({ start(c) { c.enqueue(typeof input === 'string' ? bytes(input) : input); c.close(); } });
    await rejectsStatus(readJsonBody(request(stream), { maxBytes: 100 }), 400);
  });
}

test('stream failures and already consumed bodies become safe 400 errors', async () => {
  const { readJsonBody } = await contract();
  const stream = new ReadableStream<Uint8Array>({ start(c) { c.error(new Error('private-fixture')); } });
  await rejectsStatus(readJsonBody(request(stream), { maxBytes: 100 }), 400);
  const used = new Request('http://fixture.test', { method: 'POST', body: '{}' });
  await used.text();
  await rejectsStatus(readJsonBody(used, { maxBytes: 100 }), 400);
});

test('invalid programmer limits are rejected before reading', async () => {
  const { readJsonBody } = await contract();
  for (const options of [{ maxBytes: 0 }, { maxBytes: Infinity }, { maxBytes: 1.1 }, { maxBytes: 100, timeoutMs: 0 }, { maxBytes: 100, timeoutMs: Infinity }]) {
    await assert.rejects(readJsonBody(new Request('http://fixture.test'), options), RangeError);
  }
});

test('endless immediately available empty chunks yield so a client abort can run', async () => {
  const { readJsonBody } = await contract();
  const abort = new AbortController();
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({ pull(c) { c.enqueue(new Uint8Array(0)); }, cancel() { cancelled = true; } });
  const timer = setTimeout(() => abort.abort(), 5);
  try {
    await rejectsStatus(readJsonBody(request(stream, { signal: abort.signal }), { maxBytes: 100, timeoutMs: 200 }), 499);
    assert.equal(cancelled, true);
  } finally { clearTimeout(timer); }
});

test('endless empty chunks remain bounded by the wall-clock deadline', async () => {
  const { readJsonBody } = await contract();
  let cancelled = false;
  const stream = new ReadableStream<Uint8Array>({ pull(c) { c.enqueue(new Uint8Array(0)); }, cancel() { cancelled = true; } });
  await rejectsStatus(readJsonBody(request(stream), { maxBytes: 100, timeoutMs: 20 }), 408);
  assert.equal(cancelled, true);
});

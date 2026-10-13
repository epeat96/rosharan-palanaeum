import assert from 'node:assert/strict';
import test from 'node:test';
import { RollingWindowLimiter, RequestLimitError } from '../../src/lib/request-limits.ts';
import { createUpstreamFetcher, UpstreamError } from '../../src/lib/upstream-fetch.ts';

const url = 'https://api.torn.com/v2/user?key=dummy-key';
test('atomic window budget, Retry-After, hard identity capacity and idle eviction', () => {
  let now = 0;
  const limiter = new RollingWindowLimiter({ limit: 3, windowMs: 1000, maxEntries: 2, now: () => now });
  for (let i = 0; i < 3; i++) limiter.reserve('a');
  assert.throws(() => limiter.reserve('a'), (e: unknown) => e instanceof RequestLimitError && e.retryAfter === 1);
  limiter.reserve('b');
  assert.throws(() => limiter.reserve('c'), RequestLimitError);
  assert.equal(limiter.size, 2);
  now = 1000;
  limiter.reserve('c');
  assert.equal(limiter.size, 1);
});

test('concurrent burst reserves every actual attempt before fetch; no wait queue', async () => {
  let sent = 0;
  const fetcher = createUpstreamFetcher({ limit: 3, maxConcurrent: 20, maxConcurrentPerKey: 20,
    fetch: async () => { sent++; return new Response('{}'); } });
  const results = await Promise.allSettled(Array.from({ length: 20 }, () => fetcher(url)));
  assert.equal(sent, 3);
  assert.equal(results.filter(r => r.status === 'rejected').length, 17);
  assert.ok(results.filter(r => r.status === 'rejected').every(r => r.reason instanceof RequestLimitError));
});

test('per-key and global in-flight slots bound hangs and release after completion', async () => {
  let complete!: () => void;
  const gate = new Promise<void>(r => { complete = r; });
  const fetcher = createUpstreamFetcher({ maxConcurrent: 2, maxConcurrentPerKey: 1,
    fetch: async () => { await gate; return new Response('{}'); } });
  const first = fetcher(url);
  await assert.rejects(fetcher(url), RequestLimitError);
  const second = fetcher('https://api.torn.com/v2/user?key=second');
  await assert.rejects(fetcher('https://api.torn.com/v2/user?key=third'), RequestLimitError);
  complete();
  await Promise.all([first, second]);
  assert.equal((await fetcher(url)).status, 200);
});

test('deadline aborts stalled headers and body; caller abort releases slots', async () => {
  let aborted = false;
  const fetcher = createUpstreamFetcher({ timeoutMs: 20, fetch: async (_url, init) =>
    new Promise((_resolve, reject) => init!.signal!.addEventListener('abort', () => { aborted = true; reject(init!.signal!.reason); })) });
  await assert.rejects(fetcher(url), (e: unknown) => e instanceof UpstreamError && e.status === 504);
  assert.equal(aborted, true);
  const stalledBody = createUpstreamFetcher({ timeoutMs: 20, fetch: async () => new Response(new ReadableStream({ start() {} })) });
  await assert.rejects(stalledBody(url), (e: unknown) => e instanceof UpstreamError && e.status === 504);
  const controller = new AbortController();
  const pending = stalledBody(url, undefined, controller.signal);
  controller.abort();
  await assert.rejects(pending, (e: unknown) => e instanceof UpstreamError && e.status === 499);
});

test('caps response bytes, rejects unsafe URLs and missing keys before fetch', async () => {
  let sent = 0;
  const fetcher = createUpstreamFetcher({ maxResponseBytes: 3, fetch: async () => { sent++; return new Response('1234'); } });
  await assert.rejects(fetcher(url), UpstreamError);
  for (const unsafe of ['https://evil.invalid/?key=x', 'http://api.torn.com/?key=x', 'https://api.torn.com/v2/user']) {
    await assert.rejects(fetcher(unsafe), UpstreamError);
  }
  assert.equal(sent, 1);
});

test('does not retry HTTP errors or network failures; every retry is caller controlled', async () => {
  let attempts = 0;
  const fetcher = createUpstreamFetcher({ fetch: async (_url, init) => {
    assert.equal(init?.redirect, 'error'); attempts++; return new Response('{}', { status: 503 });
  } });
  assert.equal((await fetcher(url)).status, 503);
  assert.equal(attempts, 1);
  const failure = createUpstreamFetcher({ fetch: async () => { attempts++; throw new Error('network'); } });
  await assert.rejects(failure(url), UpstreamError);
  assert.equal(attempts, 2);
});

test('idle identities expire without requiring later traffic', async () => {
  const limiter = new RollingWindowLimiter({ limit: 1, windowMs: 20, maxEntries: 1 });
  limiter.reserve('idle');
  assert.equal(limiter.size, 1);
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.equal(limiter.size, 0);
});

test('two verified keys for one owner share one quota, including bootstrap attempts', async () => {
  let sent = 0;
  const fetcher = createUpstreamFetcher({ ownerLimit: 3, fetch: async () => { sent++; return new Response('{}'); } });
  await fetcher(url);
  fetcher.registerKeyOwner('dummy-key', 777);
  fetcher.registerKeyOwner('dummy-other', 777);
  await fetcher(url);
  await fetcher('https://api.torn.com/v2/user?key=dummy-other');
  await assert.rejects(fetcher(url), RequestLimitError);
  await assert.rejects(fetcher('https://api.torn.com/v2/user?key=dummy-other'), RequestLimitError);
  assert.equal(sent, 3);
});

test('unknown-key rotation cannot exceed finite aggregate bootstrap allowance', async () => {
  let sent = 0;
  const fetcher = createUpstreamFetcher({ bootstrapLimit: 3, maxConcurrent: 100, fetch: async () => { sent++; return new Response('{}'); } });
  await Promise.allSettled(Array.from({ length: 30 }, (_, i) => fetcher(`https://api.torn.com/v2/user?key=unknown-${i}`)));
  assert.equal(sent, 3);
});

test('upstream throttles back off all verified owner keys and invalid keys lose association without resetting owner quota', async () => {
  let now = 0;
  let code = 5;
  let sent = 0;
  const fetcher = createUpstreamFetcher({ now: () => now, ownerLimit: 3, fetch: async () => {
    sent++; return Response.json(code ? { error: { code, error: 'fixture' } } : {});
  } });
  fetcher.registerKeyOwner('dummy-key', 777);
  fetcher.registerKeyOwner('dummy-other', 777);
  await fetcher(url);
  await assert.rejects(fetcher('https://api.torn.com/v2/user?key=dummy-other'), (e: unknown) => e instanceof RequestLimitError && e.retryAfter === 60);
  assert.equal(sent, 1);
  now = 60_000; code = 2;
  await fetcher(url);
  assert.equal(fetcher.isKeyOwnerKnown('dummy-key'), false);
  code = 0;
  await fetcher('https://api.torn.com/v2/user?key=dummy-other');
  await fetcher('https://api.torn.com/v2/user?key=dummy-other');
  await assert.rejects(fetcher('https://api.torn.com/v2/user?key=dummy-other'), RequestLimitError);
});

test('known plus unknown keys cannot exceed 80 app requests for an owner in a window', async () => {
  let sent = 0;
  const fetcher = createUpstreamFetcher({ maxConcurrent: 200, maxConcurrentPerKey: 200,
    fetch: async () => { sent++; return Response.json({}); } });
  fetcher.registerKeyOwner('known-a', 777);
  fetcher.registerKeyOwner('known-b', 777);
  const known = await Promise.allSettled(Array.from({ length: 100 }, (_, i) => fetcher(`https://api.torn.com/v2/user?key=known-${i % 2 ? 'a' : 'b'}`)));
  assert.equal(known.filter(r => r.status === 'fulfilled').length, 60);
  const unknown = await Promise.allSettled(Array.from({ length: 100 }, (_, i) => fetcher(`https://api.torn.com/v2/user?key=rotating-${i}`)));
  assert.equal(unknown.filter(r => r.status === 'fulfilled').length, 20);
  assert.equal(sent, 80);
  fetcher.registerKeyOwner('rotating-0', 777);
  await assert.rejects(fetcher('https://api.torn.com/v2/user?key=rotating-0'), RequestLimitError);
});

test('owner associations have hard capacity and short idle retention', async () => {
  const fetcher = createUpstreamFetcher({ maxEntries: 2, ownerTtlMs: 20 });
  fetcher.registerKeyOwner('one', 1);
  fetcher.registerKeyOwner('two', 2);
  assert.throws(() => fetcher.registerKeyOwner('three', 3), RequestLimitError);
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.equal(fetcher.isKeyOwnerKnown('one'), false);
  assert.doesNotThrow(() => fetcher.registerKeyOwner('three', 3));
});

test('HTTP 429 Retry-After establishes a bounded owner-wide cooldown', async () => {
  let now = 0;
  let sent = 0;
  const fetcher = createUpstreamFetcher({ now: () => now, fetch: async () => {
    sent++; return Response.json({}, { status: sent === 1 ? 429 : 200, headers: { 'Retry-After': '5' } });
  } });
  fetcher.registerKeyOwner('one', 1);
  fetcher.registerKeyOwner('two', 1);
  await fetcher('https://api.torn.com/v2/user?key=one');
  await assert.rejects(fetcher('https://api.torn.com/v2/user?key=two'), (e: unknown) => e instanceof RequestLimitError && e.retryAfter === 5);
  now = 5000;
  assert.equal((await fetcher('https://api.torn.com/v2/user?key=two')).status, 200);
  assert.equal(sent, 2);
});

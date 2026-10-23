import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { constants } from 'node:fs';
import { mkdtemp, open, realpath, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Parent-enforced deadlines also kill children blocked in native filesystem I/O.
function childProcess(t: TestContext, source: string, args: string[] = []) {
  const child = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', source, ...args],
    { env: {}, stdio: ['pipe', 'pipe', 'pipe'] });
  const deadline = setTimeout(() => child.kill('SIGKILL'), 8000);
  t.after(() => { clearTimeout(deadline); child.kill('SIGKILL'); });
  const closed = new Promise<{ code: number | null; signal: string | null }>((resolve, reject) => {
    child.once('error', reject);
    child.once('close', (code, signal) => { clearTimeout(deadline); resolve({ code, signal }); });
  });
  return { child, closed };
}

for (const durableFailure of [false, true]) {
  test(`stalled stderr bounds bytes, drops overload and resumes after drain (${durableFailure ? 'durable failure/overflow fallback' : 'default sink'})`, { timeout: 10000 }, async t => {
    const directory = durableFailure ? await realpath(await mkdtemp(join(tmpdir(), 'audit-stalled-'))) : '';
    if (directory) t.after(() => rm(directory, { recursive: true, force: true }));
    const { child, closed } = childProcess(t, `
      import { once } from 'node:events';
      import { recordSecurityEvent, createConfiguredSecurityRecorder } from './src/lib/security-events.ts';
      // Exercise a real Writable false/drain boundary as well as the default byte cap.
      // Set only the real pipe fixture's threshold; no write/drain methods are mocked.
      if (process.argv[1]) process.stderr._writableState.highWaterMark = 1024;
      process.stdout.write(JSON.stringify({ ready: true, highWaterMark: process.stderr.writableHighWaterMark }) + '\\n');
      await once(process.stdin, 'data');
      // Explicitly use a nonblocking descriptor for this asynchronous pipe fixture;
      // inherited descriptor flags can be changed by loaders or their subprocesses.
      process.stderr._handle.setBlocking(false);
      process.stdout.write(JSON.stringify({ started: true }) + '\\n');
      const record = process.argv[1] ? createConfiguredSecurityRecorder({ SECURITY_AUDIT_DIR: process.argv[1],
        SECURITY_AUDIT_MAX_BYTES: '1' }) : recordSecurityEvent;
      const event = { event: 'auth', action: 'login', outcome: 'denied',
        requestId: '11111111-1111-4111-8111-111111111111', body: { token: 'SECRET_BODY' } };
      // File I/O can let early overflow writes drain into the OS pipe buffer.
      // Fill across event-loop turns until the unread collector really stalls,
      // rather than assuming one flood exceeds every platform's pipe capacity.
      let attempts = 0;
      do {
        await Promise.all(Array.from({ length: 5000 }, () => record(event)));
        attempts += 5000;
        await new Promise(resolve => setImmediate(resolve));
      } while ((process.stderr.writableLength === 0 || (process.argv[1] && !process.stderr.writableNeedDrain)) && attempts < 100000);
      const first = process.stderr.writableLength;
      const needsDrain = process.stderr.writableNeedDrain;
      await Promise.all(Array.from({ length: 5000 }, () => record(event)));
      // A zero-byte flush fence observes recovery even when the byte budget drops
      // before the stream's high-water mark (and therefore no drain is needed).
      const flushed = new Promise(resolve => process.stderr.write('', resolve));
      process.stdout.write(JSON.stringify({ first, second: process.stderr.writableLength, needsDrain, attempts }) + '\\n');
      await once(process.stdin, 'data');
      await flushed;
      await record({ ...event, outcome: 'success', requestId: '22222222-2222-4222-8222-222222222222' });
      process.stdin.destroy();
    `, [directory]);
    let output = '';
    let started = false;
    let sizes: { first: number; second: number; needsDrain: boolean; attempts: number } | undefined;
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      output += chunk;
      const completeLines = output.split('\n').slice(0, -1);
      if (!started && completeLines.some(line => line.includes('"ready"'))) {
        started = true;
        child.stdin.write('start');
      }
      const metrics = completeLines.find(line => line.includes('"first"'));
      if (metrics && !sizes) {
        sizes = JSON.parse(metrics);
        // Leave the stderr pipe completely unread until both floods have finished.
        child.stderr.setEncoding('utf8');
        child.stderr.on('data', chunk => { stderr += chunk; });
        child.stdin.end('drain');
      }
    });
    assert.deepEqual(await closed, { code: 0, signal: null }, output);
    assert.ok(sizes, output);
    assert.ok(sizes.first > 0, 'the collector must actually stall with pending bytes');
    if (durableFailure) {
      assert.equal(JSON.parse(output.split('\n')[0]).highWaterMark, 1024);
      assert.equal(sizes.needsDrain, true, 'real stderr write must report backpressure');
    }
    assert.ok(sizes.first <= 65536, `first pending stderr bytes: ${sizes.first}`);
    assert.ok(sizes.second <= 65536, `second pending stderr bytes: ${sizes.second}`);
    const events = stderr.trim().split('\n').map(line => JSON.parse(line));
    assert.ok(events.length > 1 && events.length < sizes.attempts + 5000, 'stalled events must be dropped');
    assert.equal(events.at(-1).outcome, 'success');
    assert.equal(events.at(-1).requestId, '22222222-2222-4222-8222-222222222222');
    assert.doesNotMatch(stderr, /SECRET|body|token/);
  });
}

for (const withReader of [false, true]) {
  test(`daily JSONL FIFO ${withReader ? 'with' : 'without'} a reader fails open promptly without writing`, { timeout: 10000 }, async t => {
    const directory = await realpath(await mkdtemp(join(tmpdir(), 'audit-fifo-')));
    t.after(() => rm(directory, { recursive: true, force: true }));
    const file = join(directory, 'security-2026-10-21.jsonl');
    execFileSync('/usr/bin/mkfifo', ['-m', '600', file], { env: {}, timeout: 1000 });
    const reader = withReader ? await open(file, constants.O_RDONLY | constants.O_NONBLOCK) : undefined;
    if (reader) t.after(() => reader.close());
    const { child, closed } = childProcess(t, `
      import { createConfiguredSecurityRecorder } from './src/lib/security-events.ts';
      const record = createConfiguredSecurityRecorder({ SECURITY_AUDIT_DIR: process.argv[1] },
        { now: () => Date.UTC(2026, 9, 21) });
      await record({ event: 'auth', action: 'login', outcome: 'denied',
        requestId: '11111111-1111-4111-8111-111111111111', token: 'SECRET_TOKEN' });
      process.stdout.write('completed');
    `, [directory]);
    let output = '';
    let stderr = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    assert.deepEqual(await closed, { code: 0, signal: null }, 'FIFO open must not block until the parent deadline');
    assert.equal(output, 'completed');
    const lines = stderr.trim().split('\n').map(line => JSON.parse(line));
    assert.equal(lines[0].code, 'audit_sink_failed');
    assert.equal(lines[1].requestId, '11111111-1111-4111-8111-111111111111');
    assert.doesNotMatch(stderr, /SECRET|audit-fifo|token/);
    assert.equal((await stat(file)).isFIFO(), true);
    if (reader) assert.equal((await reader.read(Buffer.alloc(1024))).bytesRead, 0, 'nonregular descriptor must never receive event bytes');
  });
}

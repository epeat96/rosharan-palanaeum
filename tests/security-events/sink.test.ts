import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, stat, chmod, writeFile, symlink, realpath, rm, link } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createJsonlSecuritySink } from '../../src/lib/security-event-sink';

async function fixture(t: { after(fn: () => Promise<void>): void }) {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'audit-events-')));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test('JSONL sink creates private files and retains seven UTC calendar days, preserving unrelated files', async t => {
  const root = await fixture(t);
  const directory = join(root, 'private');
  let now = Date.UTC(2026, 9, 14, 23, 59);
  const sink = createJsonlSecuritySink({ directory, now: () => now });
  await sink('{"old":true}\n');
  now = Date.UTC(2026, 9, 15);
  await sink('{"boundary":true}\n');
  await writeFile(join(directory, 'operator-notes.txt'), 'keep');
  now = Date.UTC(2026, 9, 21);
  await sink('{"current":true}\n');
  assert.deepEqual((await readdir(directory)).sort(), ['operator-notes.txt', 'security-2026-10-15.jsonl', 'security-2026-10-21.jsonl']);
  assert.equal(await readFile(join(directory, 'security-2026-10-21.jsonl'), 'utf8'), '{"current":true}\n');
  assert.equal((await stat(directory)).mode & 0o777, 0o700);
  assert.equal((await stat(join(directory, 'security-2026-10-21.jsonl'))).mode & 0o777, 0o600);
});

test('daily cap rejects additional writes without truncating prior records, including concurrent writes', async t => {
  const root = await fixture(t);
  const directory = join(root, 'private');
  const sink = createJsonlSecuritySink({ directory, now: () => Date.UTC(2026, 9, 21), maxBytes: 8 });
  const result = await Promise.allSettled([sink('1234'), sink('5678'), sink('overflow')]);
  assert.deepEqual(result.map(r => r.status), ['fulfilled', 'fulfilled', 'rejected']);
  assert.equal(await readFile(join(directory, 'security-2026-10-21.jsonl'), 'utf8'), '12345678');
});

test('sink refuses permissive or symlink directories and symlink/hardlink files without writing targets', async t => {
  const root = await fixture(t);
  const directory = join(root, 'private');
  const sink = createJsonlSecuritySink({ directory, now: () => Date.UTC(2026, 9, 21) });
  await sink('safe\n');
  await chmod(directory, 0o755);
  await assert.rejects(sink('bad\n'));
  await chmod(directory, 0o700);
  const alias = join(root, 'alias');
  await symlink(directory, alias);
  await assert.rejects(createJsonlSecuritySink({ directory: alias })('bad\n'));
  const file = join(directory, 'security-2026-10-21.jsonl');
  await chmod(file, 0o644);
  await assert.rejects(sink('bad\n'));
  await rm(file);
  const target = join(root, 'target');
  await writeFile(target, 'unchanged', { mode: 0o600 });
  await symlink(target, file);
  await assert.rejects(sink('bad\n'));
  await rm(file);
  await link(target, file);
  await assert.rejects(sink('bad\n'));
  assert.equal(await readFile(target, 'utf8'), 'unchanged');
});

test('invalid sink configuration fails without exposing configured path', () => {
  for (const options of [{ directory: 'SECRET_PATH' }, { directory: '/private/SECRET', retentionDays: 0 },
    { directory: '/private/SECRET', maxBytes: -1 }]) {
    assert.throws(() => createJsonlSecuritySink(options), error => error instanceof Error && !error.message.includes('SECRET'));
  }
});

test('retention never follows an expired filename symlink to delete or alter its target', async t => {
  const root = await fixture(t);
  const directory = join(root, 'private');
  const sink = createJsonlSecuritySink({ directory, now: () => Date.UTC(2026, 9, 21) });
  await sink('first\n');
  const target = join(root, 'operator-data');
  await writeFile(target, 'keep', { mode: 0o600 });
  await symlink(target, join(directory, 'security-2020-01-01.jsonl'));
  await sink('second\n');
  assert.equal(await readFile(target, 'utf8'), 'keep');
});

test('JSONL burst bounds pending writes while preserving accepted event order', async t => {
  const root = await fixture(t);
  const directory = join(root, 'private');
  const sink = createJsonlSecuritySink({ directory, now: () => Date.UTC(2026, 9, 21) });
  const result = await Promise.allSettled(Array.from({ length: 300 }, (_, i) => sink(`${i}\n`)));
  assert.equal(result.filter(r => r.status === 'fulfilled').length, 256);
  assert.equal(result.filter(r => r.status === 'rejected').length, 44);
  const records = (await readFile(join(directory, 'security-2026-10-21.jsonl'), 'utf8')).trim().split('\n');
  assert.equal(records[0], '0');
  assert.equal(records.at(-1), '255');
});

test('JSONL pending UTF-8 bytes are bounded even before the event-count limit', async t => {
  const root = await fixture(t);
  const directory = join(root, 'private');
  const sink = createJsonlSecuritySink({ directory, now: () => Date.UTC(2026, 9, 21) });
  const line = 'é'.repeat(4095) + 'a\n'; // 8192 bytes, not 4097 characters.
  const result = await Promise.allSettled(Array.from({ length: 130 }, () => sink(line)));
  assert.equal(result.filter(r => r.status === 'fulfilled').length, 128);
  assert.equal(result.filter(r => r.status === 'rejected').length, 2);
  assert.equal((await stat(join(directory, 'security-2026-10-21.jsonl'))).size, 1048576);
  await sink('recovered\n');
  assert.ok((await readFile(join(directory, 'security-2026-10-21.jsonl'), 'utf8')).endsWith('recovered\n'));
});

test('JSONL rejects an oversized line without writing it and releases capacity after failures', async t => {
  const root = await fixture(t);
  const directory = join(root, 'private');
  const sink = createJsonlSecuritySink({ directory, now: () => Date.UTC(2026, 9, 21) });
  await assert.rejects(sink('x'.repeat(65536) + '\n'), { message: 'Security audit sink unavailable' });
  await sink('safe\n');
  await chmod(directory, 0o755);
  await assert.rejects(sink('é'.repeat(32768)));
  await chmod(directory, 0o700);
  await sink('after failure\n');
  assert.equal(await readFile(join(directory, 'security-2026-10-21.jsonl'), 'utf8'), 'safe\nafter failure\n');
});

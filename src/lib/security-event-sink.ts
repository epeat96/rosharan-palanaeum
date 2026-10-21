import { constants } from 'node:fs';
import { lstat, mkdir, open, readdir, realpath, unlink } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';

interface JsonlOptions { directory: string; retentionDays?: number; maxBytes?: number; now?: () => number }
const failure = () => new Error('Security audit sink unavailable');
const maxLineBytes = 64 * 1024;
const maxPendingBytes = 1024 * 1024;
function ownedPrivate(stat: { uid: number; mode: number }, mode: number): boolean {
  return (typeof process.getuid !== 'function' || stat.uid === process.getuid()) && (stat.mode & 0o777) === mode;
}
/** Single-instance sink: serialized, fsync-backed daily JSONL. Paths must be canonical and owner-only. */
export function createJsonlSecuritySink(options: JsonlOptions): (line: string) => Promise<void> {
  const retentionDays = options.retentionDays ?? 7;
  const maxBytes = options.maxBytes ?? 10 * 1024 * 1024;
  if (!isAbsolute(options.directory) || !Number.isInteger(retentionDays) || retentionDays < 1 || retentionDays > 365
    || !Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > 1024 * 1024 * 1024) throw failure();
  const directory = resolve(options.directory);
  let pending = Promise.resolve();
  let queued = 0;
  let pendingBytes = 0;
  async function append(line: string) {
    try {
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const dir = await lstat(directory);
      if (!dir.isDirectory() || !ownedPrivate(dir, 0o700) || await realpath(directory) !== directory) throw failure();
      const day = new Date((options.now ?? Date.now)()).toISOString().slice(0, 10);
      const cutoff = new Date(Date.parse(day) - (retentionDays - 1) * 86400000).toISOString().slice(0, 10);
      for (const name of await readdir(directory)) {
        const match = /^security-(\d{4}-\d{2}-\d{2})\.jsonl$/.exec(name);
        if (!match || match[1] >= cutoff) continue;
        const path = join(directory, name);
        const old = await lstat(path);
        if (old.isFile() && old.nlink === 1 && ownedPrivate(old, 0o600)) await unlink(path);
      }
      // O_NONBLOCK prevents a substituted FIFO from hanging open before fstat can reject it.
      const file = await open(join(directory, `security-${day}.jsonl`), constants.O_APPEND | constants.O_CREAT | constants.O_WRONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o600);
      try {
        const stat = await file.stat();
        if (!stat.isFile() || stat.nlink !== 1 || !ownedPrivate(stat, 0o600) || stat.size + Buffer.byteLength(line) > maxBytes) throw failure();
        await file.writeFile(line, 'utf8');
        await file.sync();
      } finally { await file.close(); }
    } catch { throw failure(); }
  }
  return (line) => {
    const bytes = Buffer.byteLength(line);
    if (bytes > maxLineBytes || queued >= 256 || pendingBytes + bytes > maxPendingBytes) return Promise.reject(failure());
    queued++;
    pendingBytes += bytes;
    const result = pending.then(() => append(line));
    pending = result.catch(() => {}).finally(() => { queued--; pendingBytes -= bytes; });
    return result;
  };
}

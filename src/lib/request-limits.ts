import { createHash } from 'node:crypto';

export class RequestLimitError extends Error {
  readonly status = 429;
  constructor(public readonly retryAfter: number) {
    super('Request budget exhausted; retry later');
  }
}

export function limitIdentity(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

/** Synchronous reservation is atomic within one JS process. Never evict live budgets. */
export class RollingWindowLimiter {
  private readonly entries = new Map<string, number[]>();
  private evictionTimer: ReturnType<typeof setTimeout> | undefined;
  constructor(private readonly options: {
    limit: number; windowMs: number; maxEntries: number; now?: () => number;
  }) {
    if (![options.limit, options.windowMs, options.maxEntries].every(n => Number.isSafeInteger(n) && n > 0)) {
      throw new Error('Invalid request limiter configuration');
    }
  }
  get size() { return this.entries.size; }
  reserve(identity: string): void {
    const now = (this.options.now ?? Date.now)();
    this.prune(now);
    let history = this.entries.get(identity);
    if (!history) {
      if (this.entries.size >= this.options.maxEntries) {
        throw new RequestLimitError(Math.ceil(this.options.windowMs / 1000));
      }
      history = [];
      this.entries.set(identity, history);
    }
    if (history.length >= this.options.limit) {
      throw new RequestLimitError(Math.max(1, Math.ceil((history[0] + this.options.windowMs - now) / 1000)));
    }
    // No await between admission and reservation; no sleeping or queued work.
    history.push(now);
    this.scheduleEviction();
  }
  snapshot(identity: string): number[] {
    this.prune((this.options.now ?? Date.now)());
    return [...(this.entries.get(identity) ?? [])];
  }
  forget(identity: string): void { this.entries.delete(identity); }
  adopt(identity: string, timestamps: number[]): void {
    const now = (this.options.now ?? Date.now)();
    this.prune(now);
    if (!timestamps.length) return;
    if (!this.entries.has(identity) && this.entries.size >= this.options.maxEntries) {
      throw new RequestLimitError(Math.ceil(this.options.windowMs / 1000));
    }
    const history = [...(this.entries.get(identity) ?? []), ...timestamps]
      .filter(t => t > now - this.options.windowMs && t <= now).sort((a, b) => a - b).slice(-this.options.limit);
    if (history.length) this.entries.set(identity, history);
    this.scheduleEviction();
  }
  private prune(now: number): void {
    const cutoff = now - this.options.windowMs;
    for (const [key, history] of this.entries) {
      while (history.length && history[0] <= cutoff) history.shift();
      if (!history.length) this.entries.delete(key);
    }
  }
  private scheduleEviction(): void {
    if (this.evictionTimer || !this.entries.size) return;
    // One bounded maintenance timer per limiter; expires idle state within two windows.
    this.evictionTimer = setTimeout(() => {
      this.evictionTimer = undefined;
      this.prune((this.options.now ?? Date.now)());
      this.scheduleEviction();
    }, this.options.windowMs);
    this.evictionTimer.unref();
  }
}

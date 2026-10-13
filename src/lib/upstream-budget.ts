import { limitIdentity, RequestLimitError, RollingWindowLimiter } from './request-limits';

/** Torn counts each user's requests across all keys. Unknown owners get a small shared bootstrap pool. */
export class UpstreamBudget {
  private readonly keys: RollingWindowLimiter;
  private readonly owners: RollingWindowLimiter;
  private readonly bootstrap: RollingWindowLimiter;
  private readonly bootstrapKeys: RollingWindowLimiter;
  private readonly associations = new Map<string, { owner: string; touched: number }>();
  private readonly cooldowns = new Map<string, number>();
  private globalCooldown = 0;
  private maintenance: ReturnType<typeof setTimeout> | undefined;
  private readonly now: () => number;
  private readonly maxEntries: number;
  private readonly ownerTtlMs: number;
  constructor(options: { limit?: number; ownerLimit?: number; bootstrapLimit?: number; windowMs?: number;
    maxEntries?: number; now?: () => number; ownerTtlMs?: number } = {}) {
    this.now = options.now ?? Date.now;
    this.maxEntries = options.maxEntries ?? 1024;
    this.ownerTtlMs = options.ownerTtlMs ?? 5 * 60_000;
    const config = { windowMs: options.windowMs ?? 60_000, maxEntries: this.maxEntries, now: this.now };
    this.keys = new RollingWindowLimiter({ ...config, limit: options.limit ?? 80 });
    this.owners = new RollingWindowLimiter({ ...config, limit: options.ownerLimit ?? 60 });
    this.bootstrap = new RollingWindowLimiter({ ...config, maxEntries: 1, limit: options.bootstrapLimit ?? 20 });
    this.bootstrapKeys = new RollingWindowLimiter({ ...config, limit: Math.min(10, options.limit ?? 80) });
  }
  private prune(): void {
    const now = this.now();
    for (const [key, entry] of this.associations) if (entry.touched <= now - this.ownerTtlMs) this.associations.delete(key);
    for (const [key, until] of this.cooldowns) if (until <= now) this.cooldowns.delete(key);
  }
  private schedule(): void {
    if (this.maintenance || (!this.associations.size && !this.cooldowns.size)) return;
    this.maintenance = setTimeout(() => { this.maintenance = undefined; this.prune(); this.schedule(); }, Math.min(this.ownerTtlMs, 60_000));
    this.maintenance.unref();
  }
  private owner(key: string): string | undefined {
    this.prune();
    const entry = this.associations.get(key);
    if (entry) entry.touched = this.now();
    return entry?.owner;
  }
  isKeyOwnerKnown(apiKey: string): boolean { return this.owner(limitIdentity(apiKey)) !== undefined; }
  registerKeyOwner(apiKey: string, userId: number): void {
    if (!Number.isSafeInteger(userId) || userId <= 0) throw new TypeError('Invalid verified Torn owner');
    this.prune();
    const key = limitIdentity(apiKey);
    const owner = limitIdentity(`owner:${userId}`);
    const existing = this.associations.get(key);
    if (existing && existing.owner !== owner) throw new TypeError('Conflicting verified Torn owner');
    if (!existing && this.associations.size >= this.maxEntries) throw new RequestLimitError(60);
    // Transfer earlier unknown requests exactly once, retaining the most recent bounded history.
    this.owners.adopt(owner, this.bootstrapKeys.snapshot(key));
    this.bootstrapKeys.forget(key);
    this.associations.set(key, { owner, touched: this.now() });
    const blocked = this.cooldowns.get(`key:${key}`);
    if (blocked) this.block(`owner:${owner}`, blocked);
    this.schedule();
  }
  forgetKeyOwner(apiKey: string): void {
    // Removing an invalid association never erases the owner's outstanding request budget.
    this.associations.delete(limitIdentity(apiKey));
  }
  reserve(apiKey: string): void {
    const key = limitIdentity(apiKey);
    const owner = this.owner(key);
    const until = Math.max(this.globalCooldown, this.cooldowns.get(`key:${key}`) ?? 0,
      owner ? this.cooldowns.get(`owner:${owner}`) ?? 0 : 0);
    if (until > this.now()) throw new RequestLimitError(Math.max(1, Math.ceil((until - this.now()) / 1000)));
    this.keys.reserve(key);
    if (owner) this.owners.reserve(owner);
    else { this.bootstrapKeys.reserve(key); this.bootstrap.reserve('all-unknown'); }
  }
  private block(identity: string, until: number): void {
    this.prune();
    if (!this.cooldowns.has(identity) && this.cooldowns.size >= this.maxEntries) {
      // Preserve bounded memory without dropping a live cooldown.
      this.globalCooldown = Math.max(this.globalCooldown, until);
    } else this.cooldowns.set(identity, Math.max(this.cooldowns.get(identity) ?? 0, until));
    this.schedule();
  }
  noteResponse(apiKey: string, status: number, errorCode?: number, retryAfter?: string | null): void {
    const key = limitIdentity(apiKey);
    const owner = this.owner(key);
    if (status === 429 || errorCode === 5) {
      const seconds = retryAfter && /^\d+$/.test(retryAfter) ? Math.min(3600, Math.max(1, Number(retryAfter))) : 60;
      this.block(owner ? `owner:${owner}` : `key:${key}`, this.now() + seconds * 1000);
    }
    if ([1, 2, 10, 13, 18].includes(errorCode ?? -1) || status === 401) {
      this.forgetKeyOwner(apiKey);
      // Retain only a short fingerprint cooldown, never a reusable raw invalid credential.
      this.block(`key:${key}`, this.now() + 60_000);
    }
  }
}

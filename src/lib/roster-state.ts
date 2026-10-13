export interface RosterFaction { id: number; name: string }
export const ROSTER_FACTIONS: RosterFaction[] = [
  { id: 55523, name: 'Rosharan Alliance' },
  { id: 53765, name: 'Rosharan Vanguard' },
  { id: 56416, name: 'Rosharan Citadel' },
];

export interface FactionSnapshot<T> extends RosterFaction {
  members: T[];
  loading: boolean;
  error: string | null;
  updatedAt: Date | null;
}

/** Keeps each faction's last successful snapshot until its replacement succeeds. */
export class FactionRosterStore<T> {
  private snapshot: FactionSnapshot<T>[];
  private listeners = new Set<() => void>();
  private inFlight = new Map<number, Promise<void>>();

  constructor(factions: RosterFaction[], private load: (faction: RosterFaction) => Promise<T[]>) {
    this.snapshot = factions.map(f => ({ ...f, members: [], loading: false, error: null, updatedAt: null }));
  }

  getSnapshot = () => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private patch(id: number, update: Partial<FactionSnapshot<T>>) {
    this.snapshot = this.snapshot.map(f => f.id === id ? { ...f, ...update } : f);
    this.listeners.forEach(listener => listener());
  }

  private loadFaction(faction: RosterFaction): Promise<void> {
    const current = this.inFlight.get(faction.id);
    if (current) return current;
    // Register before publishing so even synchronous subscribers cannot overlap loads.
    const request = Promise.resolve().then(async () => {
      try {
        const members = await this.load(faction);
        this.patch(faction.id, { members, error: null, updatedAt: new Date() });
      } catch (error) {
        this.patch(faction.id, { error: error instanceof Error ? error.message : 'Failed to load roster.' });
      } finally {
        this.inFlight.delete(faction.id);
        this.patch(faction.id, { loading: false });
      }
    });
    this.inFlight.set(faction.id, request);
    this.patch(faction.id, { loading: true });
    return request;
  }

  refresh = async (ids?: number[]) => {
    await Promise.all(this.snapshot.filter(f => !ids || ids.includes(f.id)).map(f => this.loadFaction(f)));
  };

  retryFailed = () => this.refresh(this.snapshot.filter(f => f.error).map(f => f.id));
}

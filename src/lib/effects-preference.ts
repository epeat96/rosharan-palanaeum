/** Installation-scoped preference; browser resources are acquired only by the caller. */
export type EffectsChoice = 'unknown' | 'on' | 'off';
export interface EffectsSnapshot { choice: EffectsChoice; persistenceError: boolean }

export function normalizeEffectsBase(basePath: string): string {
  return `/${basePath.replace(/^\/+|\/+$/g, '')}`;
}
export function effectsStorageKey(basePath: string): string {
  return `rosharan-effects:v1:${normalizeEffectsBase(basePath)}`;
}
export function parseEffectsChoice(value: string | null): EffectsChoice {
  return value === 'on' || value === 'off' ? value : 'unknown';
}
export function createEffectsPreferenceStore(options: {
  basePath: string;
  getStorage: () => Pick<Storage, 'getItem' | 'setItem'> | null;
}) {
  const key = effectsStorageKey(options.basePath);
  let snapshot: EffectsSnapshot = { choice: 'unknown', persistenceError: false };
  let initialized = false;
  const listeners = new Set<() => void>();
  function update(choice: EffectsChoice, persistenceError: boolean) {
    if (choice === snapshot.choice && persistenceError === snapshot.persistenceError) return;
    snapshot = { choice, persistenceError };
    listeners.forEach(listener => listener());
  }
  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    initialize() {
      if (initialized) return;
      initialized = true;
      try {
        const storage = options.getStorage();
        update(parseEffectsChoice(storage?.getItem(key) ?? null), !storage);
      } catch { update('unknown', true); }
    },
    choose(choice: 'on' | 'off') {
      initialized = true;
      let persistenceError = false;
      try {
        const storage = options.getStorage();
        if (!storage) persistenceError = true;
        else storage.setItem(key, choice);
      } catch { persistenceError = true; }
      update(choice, persistenceError);
    },
    receiveStorageValue(value: string | null) { update(parseEffectsChoice(value), false); },
  };
}

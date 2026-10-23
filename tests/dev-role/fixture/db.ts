// The synthetic Commander has no delegated guide permission. Writes are never
// needed: the actual guides handler rejects the intentionally invalid body.
export const db = {
  select: () => ({ from: () => ({ where: () => ({ limit: async () => [] }) }) }),
  insert: () => { throw new Error('Fixture forbids database writes'); },
};

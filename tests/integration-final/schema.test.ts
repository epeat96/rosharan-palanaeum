import test from 'node:test';
import assert from 'node:assert/strict';
import { getTableConfig } from 'drizzle-orm/pg-core';
import * as schema from '../../src/lib/schema';

test('migration schema exports all durable session, job, retention and shared-budget tables', () => {
  const names = Object.values(schema).map(table => getTableConfig(table).name).sort();
  assert.deepEqual(names, [
    'attacks', 'guides', 'import_clear_previews', 'import_faction_state', 'import_jobs',
    'import_legacy_retention', 'import_ownership', 'reports', 'revives', 'sessions',
    'torn_shared_aliases', 'torn_shared_cooldowns', 'torn_shared_reservations', 'users',
  ].sort());
});

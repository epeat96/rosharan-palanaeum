import assert from 'node:assert/strict';
import { test } from 'node:test';
import { loadDashboardLibrary } from '../../src/lib/dashboard-library';
test('metadata queries are bounded, reports faction-scoped/non-archived and guides family-shared', async () => {
  const queries: string[] = [];
  const result = await loadDashboardLibrary(55523, { query: async (text: string, values?: unknown[]) => {
    queries.push(text); assert.match(text, /LIMIT 3/); assert.doesNotMatch(text, /SELECT \*/i);
    if (text.includes('FROM reports')) {
      assert.deepEqual(values, [55523]); assert.match(text, /faction_id = \$1/); assert.match(text, /archived_at IS NULL/);
      return { rows: [{ id: '590aa45e-4c63-4e3f-a058-89b3f63053f2', name: 'Latest', created_at: 1800000000, updated_at: 1800000010 }] };
    }
    assert.match(text, /FROM guides/); return { rows: [{ slug: 'war-guide', title: 'War guide', pubDate: 1800000010000 }] };
  }});
  assert.equal(queries.length, 2);
  assert.deepEqual(result.reports[0], { id: '590aa45e-4c63-4e3f-a058-89b3f63053f2', name: 'Latest', createdAt: 1800000000, updatedAt: 1800000010000 });
  assert.equal(result.guides[0].updatedAt, 1800000010000);
});

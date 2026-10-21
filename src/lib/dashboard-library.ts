import type { DashboardLibrary } from './dashboard-types';

type MetadataReader = { query: (text: string, values?: unknown[]) => Promise<{ rows: any[] }> };
/** Fixed bounded queries select metadata only; all report ownership comes from verified auth. */
export async function loadDashboardLibrary(factionId: number, reader?: MetadataReader): Promise<DashboardLibrary> {
  const database = reader ?? (await import('./db')).getPool();
  const [reports, guides] = await Promise.all([
    database.query('SELECT id, name, created_at, updated_at FROM reports WHERE faction_id = $1 AND archived_at IS NULL ORDER BY COALESCE(updated_at, created_at) DESC NULLS LAST, id DESC LIMIT 3', [factionId]),
    database.query('SELECT slug, title, "pubDate" FROM guides ORDER BY "pubDate" DESC, slug ASC LIMIT 3'),
  ]);
  return {
    reports: reports.rows.map(row => ({ id: row.id, name: row.name, createdAt: row.created_at === null ? null : Number(row.created_at),
      updatedAt: row.updated_at === null && row.created_at === null ? null : Number(row.updated_at ?? row.created_at) * 1000 })),
    guides: guides.rows.map(row => ({ slug: row.slug, title: row.title, updatedAt: Number(row.pubDate) })),
  };
}

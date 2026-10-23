import type { Pool, PoolClient } from 'pg';

/** Own a fixture pool's connections before its first query. */
export function trackPoolShutdown(pool: Pool): () => Promise<void> {
  const disconnected: Promise<void>[] = [];
  const track = (client: PoolClient) => {
    disconnected.push(new Promise(resolve => client.once('end', resolve)));
  };
  pool.on('connect', track);
  return async () => {
    await pool.end();
    // pg removes clients from its count before their socket end callbacks.
    // Wait for those callbacks before a fixture can force-drop its database.
    await Promise.all(disconnected);
    pool.off('connect', track);
  };
}

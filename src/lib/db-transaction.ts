import type { Pool, QueryConfig, QueryResult, QueryResultRow } from 'pg';

export const DB_STATEMENT_TIMEOUT_MS = 5000;
export const DB_LOCK_TIMEOUT_MS = 4000;
export const DB_NETWORK_GRACE_MS = 5000;
export const DB_IDLE_TRANSACTION_TIMEOUT_MS = 10000;
const PAYOUT_TRANSACTION_BUDGET_MS = 15000;

type TimedQuery = QueryConfig & { query_timeout: number };
export interface TransactionClient {
  query<Row extends QueryResultRow = any>(config: string | QueryConfig, values?: unknown[]): Promise<QueryResult<Row>>;
}

/**
 * Own the checked-out client until COMMIT is acknowledged. pg's read timeout
 * does not cancel a running server statement; Drizzle's pool transaction always
 * releases, even if rollback times out. Never use that release path here.
 *
 * Failures deliberately discard even after successful rollback. This costs a
 * reconnect on conflicts, but avoids reusing uncertain protocol/transaction state.
 * A failed COMMIT can have committed: callers must reload/replay idempotently,
 * not treat rejection as proof that no write happened. There is no automatic retry.
 */
export async function runDbTransaction<Value>(
  pool: Pick<Pool, 'connect'>,
  work: (client: TransactionClient) => Promise<Value>,
  remainingTime?: () => number,
): Promise<Value> {
  const deadline = Date.now() + PAYOUT_TRANSACTION_BUDGET_MS;
  const remaining = remainingTime ?? (() => deadline - Date.now());
  const budget = () => {
    const ms = Math.floor(remaining());
    if (!Number.isFinite(ms) || ms < 1) throw new Error('Database transaction time budget exceeded');
    return Math.min(ms, DB_STATEMENT_TIMEOUT_MS);
  };
  budget();
  const connection = await pool.connect();
  let committed = false;
  let connectionError: Error | undefined;
  const onError = (error: Error) => { connectionError = error; };
  connection.on('error', onError);
  const rawQuery = (config: TimedQuery, values?: unknown[]) => connection.query(config, values);
  const configure = async () => {
    if (connectionError) throw connectionError;
    const ms = budget();
    await rawQuery({
      text: "select set_config('statement_timeout', $1, true), set_config('lock_timeout', $2, true), set_config('idle_in_transaction_session_timeout', $3, true)",
      values: [String(ms), String(Math.min(DB_LOCK_TIMEOUT_MS, Math.max(1, Math.floor(ms * 0.8)))), String(DB_IDLE_TRANSACTION_TIMEOUT_MS)],
      query_timeout: DB_STATEMENT_TIMEOUT_MS + DB_NETWORK_GRACE_MS,
    });
    budget(); // A delayed setup must not start work after the import deadline.
    return ms;
  };
  const client: TransactionClient = {
    async query<Row extends QueryResultRow>(config: string | QueryConfig, values?: unknown[]) {
      const ms = await configure();
      // Preserve Drizzle rowMode/types/values while overriding the ambient pool
      // read timeout. Positive override matters: pg treats zero as fallback.
      return await rawQuery({ ...(typeof config === 'string' ? { text: config } : config),
        query_timeout: ms + DB_NETWORK_GRACE_MS }, values) as QueryResult<Row>;
    },
  };
  try {
    await rawQuery({ text: 'BEGIN', query_timeout: DB_STATEMENT_TIMEOUT_MS + DB_NETWORK_GRACE_MS });
    // Protect idle callback time as well as the first statement.
    await configure();
    const result = await work(client);
    const ms = await configure();
    const commit = await rawQuery({ text: 'COMMIT', query_timeout: ms + DB_NETWORK_GRACE_MS });
    // COMMIT in an aborted transaction returns command ROLLBACK, not an error.
    if (commit.command !== 'COMMIT') throw new Error('Database transaction commit was not acknowledged');
    committed = true;
    return result;
  } catch (error) {
    try {
      await rawQuery({ text: 'ROLLBACK', query_timeout: DB_NETWORK_GRACE_MS });
    } catch {
      // Preserve the original failure, including an unknown COMMIT outcome.
      // release(true) below destroys a client whose rollback cannot be proven.
    }
    throw error;
  } finally {
    connection.release(committed && !connectionError ? undefined : true);
    connection.off('error', onError);
  }
}

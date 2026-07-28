import pg from 'pg';

const { Pool } = pg;

let pool: pg.Pool | null = null;

export function getPool(): pg.Pool {
  if (!pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL environment variable is not set');
    }
    pool = new Pool({ connectionString });
  }
  return pool;
}

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS attacks (
    id                      BIGINT PRIMARY KEY,
    code                    TEXT,
    started                 BIGINT,
    ended                   BIGINT,

    attacker_id             BIGINT,
    attacker_name           TEXT,
    attacker_level          INTEGER,
    attacker_faction_id     BIGINT,
    attacker_faction_name   TEXT,

    defender_id             BIGINT,
    defender_name           TEXT,
    defender_level          INTEGER,
    defender_faction_id     BIGINT,
    defender_faction_name   TEXT,

    result                  TEXT,
    respect_gain            DOUBLE PRECISION,
    respect_loss            DOUBLE PRECISION,
    chain                   INTEGER,
    is_interrupted          BOOLEAN DEFAULT FALSE,
    is_stealthed            BOOLEAN DEFAULT FALSE,
    is_raid                 BOOLEAN DEFAULT FALSE,
    is_ranked_war           BOOLEAN DEFAULT FALSE,

    mod_fair_fight          DOUBLE PRECISION,
    mod_war                 DOUBLE PRECISION,
    mod_retaliation         DOUBLE PRECISION,
    mod_group               DOUBLE PRECISION,
    mod_overseas            DOUBLE PRECISION,
    mod_chain               DOUBLE PRECISION,
    mod_warlord             DOUBLE PRECISION,

    finishing_hit_effects   JSONB DEFAULT '[]'::jsonb
);

CREATE TABLE IF NOT EXISTS revives (
    id                      BIGINT PRIMARY KEY,
    timestamp               BIGINT,

    reviver_id              BIGINT,
    reviver_name            TEXT,
    reviver_faction_id      BIGINT,
    reviver_faction_name    TEXT,
    reviver_skill           DOUBLE PRECISION,

    target_id               BIGINT,
    target_name             TEXT,
    target_faction_id       BIGINT,
    target_faction_name     TEXT,

    target_hospital_reason  TEXT,
    target_early_discharge  BOOLEAN DEFAULT FALSE,
    target_last_action      BIGINT,
    target_online_status    TEXT,

    success_chance          DOUBLE PRECISION,
    result                  TEXT
);

CREATE TABLE IF NOT EXISTS reports (
    name TEXT PRIMARY KEY,
    created_at BIGINT,
    data JSONB
);
`;

export async function initSchema(): Promise<void> {
  const pool = getPool();
  await pool.query(SCHEMA_SQL);
}

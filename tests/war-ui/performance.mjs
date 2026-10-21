// Optional large benchmark: explicit opt-in, own migrated PG, never an external URL.
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
test('optional large indexed-query comparison on disposable PostgreSQL', {
  skip: process.env.RUN_WAR_QUERY_PERFORMANCE === '1' ? false : 'Set RUN_WAR_QUERY_PERFORMANCE=1; optional 240000-row benchmark, not a unit/release gate', timeout: 180000,
}, async () => {
const { disposablePostgres } = await import('../db-transactions/disposable-postgres.ts');
const fixture = await disposablePostgres();
const client = await fixture.admin.connect();
const output = {
  fixture: { attacks: 120000, revives: 120000, factions: 60, rangeDays: 7 },
  before: {},
  after: {},
};
const indexes = [
  [
    "attacks_attacker_time_id_idx",
    "attacks",
    "attacker_faction_id, started, id",
  ],
  [
    "attacks_defender_time_id_idx",
    "attacks",
    "defender_faction_id, started, id",
  ],
  [
    "revives_faction_time_id_idx",
    "revives",
    "reviver_faction_id, timestamp, id",
  ],
];
const from = 1772323200,
  to = from + 7 * 86400;
const queries = {
  attacks: `SELECT id,started,attacker_name,defender_name,result,chain,respect_gain FROM attacks WHERE started BETWEEN ${from} AND ${to} AND (attacker_faction_id=55523 OR defender_faction_id=55523) ORDER BY started,id`,
  revives: `SELECT id,timestamp,reviver_name,target_name,target_faction_name,result,success_chance FROM revives WHERE timestamp BETWEEN ${from} AND ${to} AND reviver_faction_id=55523 ORDER BY timestamp,id`,
};
try {
  // Remove only these indexes in this newly owned container for the before
  // measurement; the after phase restores the committed index definitions.
  for (const [name] of indexes) await client.query(`DROP INDEX ${name}`);
  await client.query(
    `INSERT INTO attacks(id,started,attacker_faction_id,defender_faction_id,attacker_name,defender_name,result,chain,respect_gain) SELECT i,1772323200+(i*7919%2678400),55523+(i%60),55523+((i+31)%60),'Attacker '||i,'Defender '||i,'Hospitalized',i%100,1.5 FROM generate_series(1,120000)i`,
  );
  await client.query(
    `INSERT INTO revives(id,timestamp,reviver_faction_id,reviver_name,target_name,target_faction_name,result,success_chance) SELECT i,1772323200+(i*7919%2678400),55523+(i%60),'Reviver '||i,'Target '||i,'Faction','success',95 FROM generate_series(1,120000)i`,
  );
  await client.query("ANALYZE attacks");
  await client.query("ANALYZE revives");
  for (const phase of ["before", "after"]) {
    if (phase === "after") {
      for (const [name, table, cols] of indexes)
        await client.query(`CREATE INDEX ${name} ON ${table} (${cols})`);
      await client.query("ANALYZE attacks");
      await client.query("ANALYZE revives");
    }
    for (const [kind, query] of Object.entries(queries)) {
      const explains = [];
      for (let i = 0; i < 5; i++) {
        const result = await client.query(
          `EXPLAIN (ANALYZE,BUFFERS,FORMAT JSON) ${query}${phase === "after" ? " LIMIT 51" : ""}`,
        );
        explains.push(result.rows[0]["QUERY PLAN"][0]);
      }
      const result = await client.query(
        query + (phase === "after" ? " LIMIT 51" : ""),
      );
      const timings = explains
        .map((p) => p["Execution Time"])
        .sort((a, b) => a - b);
      output[phase][kind] = {
        medianQueryMs: timings[2],
        returnedRows: result.rows.length,
        responseBytes: Buffer.byteLength(JSON.stringify(result.rows)),
        plan: explains[2],
      };
      if (phase === "after")
        assert.match(
          JSON.stringify(explains),
          new RegExp(
            kind === "attacks"
              ? "attacks_(attacker|defender)_time_id_idx"
              : "revives_faction_time_id_idx",
          ),
        );
    }
  }
  const evidenceDir=mkdtempSync(join(tmpdir(),"legacy-war-metrics-"));
  writeFileSync(
    join(evidenceDir,"query-performance.json"),
    JSON.stringify(output, null, 2),
  );
  console.log(
    JSON.stringify(
      Object.fromEntries(
        ["before", "after"].map((phase) => [
          phase,
          Object.fromEntries(
            Object.entries(output[phase]).map(
              ([kind, { plan, ...measurements }]) => [kind, measurements],
            ),
          ),
        ]),
      ),
      null,
      2,
    ),
  );
} finally {
  client.release();
  await fixture.close();
}
});

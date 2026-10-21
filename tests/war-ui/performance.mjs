// Disposable fixtures only. The caller must supply the exact assigned loopback URL.
import assert from "node:assert/strict";
import pg from "pg";
import { mkdirSync, writeFileSync } from "node:fs";
const url = process.env.WAR_UI_TEST_DATABASE_URL;
assert.equal(url, "postgresql://war_ui:war_ui_synthetic@127.0.0.1:5467/war_ui");
const client = new pg.Client({ connectionString: url });
await client.connect();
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
  await client.query("DROP TABLE IF EXISTS attacks,revives");
  await client.query(
    "CREATE TABLE attacks (id bigint PRIMARY KEY,started bigint,attacker_faction_id bigint,defender_faction_id bigint,attacker_name text,defender_name text,result text,chain int,respect_gain double precision)",
  );
  await client.query(
    "CREATE TABLE revives (id bigint PRIMARY KEY,timestamp bigint,reviver_faction_id bigint,reviver_name text,target_name text,target_faction_name text,result text,success_chance double precision)",
  );
  await client.query(
    `INSERT INTO attacks SELECT i,1772323200+(i*7919%2678400),55523+(i%60),55523+((i+31)%60),'Attacker '||i,'Defender '||i,'Hospitalized',i%100,1.5 FROM generate_series(1,120000)i`,
  );
  await client.query(
    `INSERT INTO revives SELECT i,1772323200+(i*7919%2678400),55523+(i%60),'Reviver '||i,'Target '||i,'Faction','success',95 FROM generate_series(1,120000)i`,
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
  mkdirSync("docs/superpowers/progress/war-ui-evidence", { recursive: true });
  writeFileSync(
    "docs/superpowers/progress/war-ui-evidence/query-performance.json",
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
  await client.end();
}

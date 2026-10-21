import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { createRawEventsHandler } from "../../src/lib/raw-events-handler";
import { jsonResponse } from "../../src/lib/permissions";
const databaseUrl = process.env.WAR_UI_TEST_DATABASE_URL;
assert.equal(
  databaseUrl,
  "postgresql://war_ui:war_ui_synthetic@127.0.0.1:5467/war_ui",
);
const client = new pg.Client({ connectionString: databaseUrl });
await client.connect();
try {
  const from = 1772323200,
    to = from + 7 * 86400;
  const queries = {
    attacks: `SELECT id,started,attacker_name,defender_name,result,chain,respect_gain FROM attacks WHERE started BETWEEN ${from} AND ${to} AND (attacker_faction_id=55523 OR defender_faction_id=55523) ORDER BY started,id`,
    revives: `SELECT id,timestamp,reviver_name,target_name,target_faction_name,result,success_chance FROM revives WHERE timestamp BETWEEN ${from} AND ${to} AND reviver_faction_id=55523 ORDER BY timestamp,id`,
  };
  const legacy: Record<string, unknown> = {};
  for (const [kind, query] of Object.entries(queries))
    legacy[kind] = {
      raw: (await client.query(query)).rows.map((row) => ({
        ...row,
        id: Number(row.id),
        ...(kind === "attacks"
          ? { started: Number(row.started) }
          : { timestamp: Number(row.timestamp) }),
      })),
    };
  const beforeBytes = Buffer.byteLength(await jsonResponse(legacy).text());
  const database = drizzle(client);
  const handler = createRawEventsHandler({
    getAuth: async () => ({ factionId: 55523 }),
    loadDatabase: async () => database,
  });
  const pages: Record<
    string,
    { bytes: number; rows: number; nextCursor: boolean }
  > = {};
  for (const kind of ["attacks", "revives"]) {
    const response = await handler({
      request: new Request(
        `http://localhost/api/war/raw-events?kind=${kind}&from=${from}&to=${to}`,
      ),
    });
    assert.equal(response.status, 200);
    const body = await response.text();
    const data = JSON.parse(body);
    assert.equal(data.rows.length, 50);
    pages[kind] = {
      bytes: Buffer.byteLength(body),
      rows: data.rows.length,
      nextCursor: Boolean(data.nextCursor),
    };
  }
  const output = {
    before: { bytes: beforeBytes, rows: 1356 },
    after: { pages, totalBytes: pages.attacks.bytes + pages.revives.bytes },
    method:
      "Real disposable PostgreSQL; legacy raw envelope through production jsonResponse, bounded pages through production handler Response; same selected event fields, excludes summary and network transport",
  };
  mkdirSync("docs/superpowers/progress/war-ui-evidence", { recursive: true });
  writeFileSync(
    "docs/superpowers/progress/war-ui-evidence/response-performance.json",
    JSON.stringify(output, null, 2),
  );
  console.log(JSON.stringify(output, null, 2));
} finally {
  await client.end();
}

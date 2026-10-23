import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { drizzle } from "drizzle-orm/node-postgres";
import { createRawEventsHandler } from "../../src/lib/raw-events-handler";
import { jsonResponse } from "../../src/lib/permissions";
test('bounded raw responses preserve 50-row pages on current migrated PostgreSQL', {
  skip: process.env.RUN_WAR_RESPONSE_POSTGRES === '1' ? false : 'Set RUN_WAR_RESPONSE_POSTGRES=1 to create a fresh Docker/Postgres fixture', timeout: 60000,
}, async () => {
const { disposablePostgres } = await import('../db-transactions/disposable-postgres');
const fixture = await disposablePostgres();
const client = await fixture.admin.connect();
try {
  await client.query("INSERT INTO attacks(id,started,attacker_faction_id,defender_faction_id,attacker_name,defender_name,result,chain,respect_gain) SELECT i,1772323200+i,55523,42,'Attacker '||i,'Defender '||i,'Hospitalized',i,1.5 FROM generate_series(1,60)i");
  await client.query("INSERT INTO revives(id,timestamp,reviver_faction_id,reviver_name,target_name,target_faction_name,result,success_chance) SELECT i,1772323200+i,55523,'Reviver '||i,'Target '||i,'Faction','success',95 FROM generate_series(1,60)i");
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
    getAuth: async () => ({ id:123, name:'Commander', factionId:55523, position:'Commander' }),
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
    assert.ok(data.nextCursor);
    pages[kind] = {
      bytes: Buffer.byteLength(body),
      rows: data.rows.length,
      nextCursor: Boolean(data.nextCursor),
    };
  }
  const output = {
    before: { bytes: beforeBytes, rows: 120 },
    after: { pages, totalBytes: pages.attacks.bytes + pages.revives.bytes },
    method:
      "Real disposable PostgreSQL; legacy raw envelope through production jsonResponse, bounded pages through production handler Response; same selected event fields, excludes summary and network transport",
  };
  const evidenceDir=mkdtempSync(join(tmpdir(),"legacy-war-metrics-"));
  writeFileSync(
    join(evidenceDir,"response-performance.json"),
    JSON.stringify(output, null, 2),
  );
  console.log(JSON.stringify(output, null, 2));
} finally {
  client.release();
  await fixture.close();
}
});

import test from "node:test";
import assert from "node:assert/strict";
import { disposablePostgres } from "../db-transactions/disposable-postgres";
import { drizzle } from "drizzle-orm/node-postgres";
import { createRawEventsHandler } from "../../src/lib/raw-events-handler";
import {
  parseRawEventsQuery,
  buildRawEventsQuery,
  rawEventsPage,
} from "../../src/lib/raw-report-events";

const enabled = process.env.RUN_RAW_EVENTS_POSTGRES === "1";
test(
  "real PostgreSQL keyset preserves timestamp ties, literal search and faction boundaries",
  { skip: enabled ? false : "Set RUN_RAW_EVENTS_POSTGRES=1 to create a fresh Docker/Postgres fixture", timeout: 60000 },
  async () => {
    const fixture = await disposablePostgres();
    const client = await fixture.admin.connect();
    try {
      await client.query(
        "INSERT INTO attacks(id,started,attacker_faction_id,defender_faction_id,attacker_name,result) VALUES (120001,150,55523,1,'TieFixture100%','Won'),(120002,150,55523,1,'TieFixture100%','Won'),(120003,150,55523,1,'TieFixture100%','Won'),(120004,150,53765,1,'TieFixture100%','Won'),(120005,150,55523,1,'TieFixture100x','Won')",
      );
      const database = drizzle(client);
      let cursor: string | null = null;
      const ids: number[] = [];
      do {
        const url = new URL(
          "http://localhost/?kind=attacks&from=100&to=200&limit=2&q=TieFixture100%25",
        );
        if (cursor) url.searchParams.set("cursor", cursor);
        const query = parseRawEventsQuery(url, 55523);
        const page = rawEventsPage(
          query,
          await buildRawEventsQuery(database, query),
        );
        ids.push(...page.rows.map((row) => Number(row.id)));
        cursor = page.nextCursor;
      } while (cursor);
      assert.deepEqual(ids, [120001, 120002, 120003]);
      const handler = createRawEventsHandler({
        getAuth: async () => ({ id:123, name:'Commander', factionId:55523, position:'Commander' }),
        loadDatabase: async () => database,
      });
      const response = await handler({
        request: new Request(
          "http://localhost/?kind=attacks&from=100&to=200&limit=2&q=TieFixture100%25",
        ),
      });
      assert.equal(response.status, 200);
      assert.match(response.headers.get("Cache-Control") ?? "", /no-store/);
      const data = await response.json();
      assert.deepEqual(
        data.rows.map((row: any) => row.id),
        [120001, 120002],
      );
      assert.ok(data.nextCursor);
    } finally {
      client.release();
      await fixture.close();
    }
  },
);

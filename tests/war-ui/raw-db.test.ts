import test from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { createRawEventsHandler } from "../../src/lib/raw-events-handler";
import {
  parseRawEventsQuery,
  buildRawEventsQuery,
  rawEventsPage,
} from "../../src/lib/raw-report-events";

const databaseUrl = process.env.WAR_UI_TEST_DATABASE_URL;
test(
  "real PostgreSQL keyset preserves timestamp ties, literal search and faction boundaries",
  { skip: !databaseUrl },
  async () => {
    assert.equal(
      databaseUrl,
      "postgresql://war_ui:war_ui_synthetic@127.0.0.1:5467/war_ui",
    );
    const client = new pg.Client({ connectionString: databaseUrl });
    await client.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "CREATE TEMP TABLE attacks (id bigint PRIMARY KEY, started bigint, attacker_faction_id bigint, defender_faction_id bigint, attacker_name text, defender_name text, result text, chain int, respect_gain double precision) ON COMMIT DROP",
      );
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
        getAuth: async () => ({ factionId: 55523 }),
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
      await client.query("ROLLBACK");
      await client.end();
    }
  },
);

import test from "node:test";
import assert from "node:assert/strict";
import {
  parseRawEventsQuery,
  encodeRawCursor,
  buildRawEventsQuery,
  rawEventsPage,
} from "../../src/lib/raw-report-events";
import { drizzle } from "drizzle-orm/node-postgres";

const url = (query = "") =>
  new URL(
    `http://localhost/api/war/raw-events?kind=attacks&from=100&to=200${query}`,
  );
test("raw query is bounded and rejects invalid filters", () => {
  assert.equal(parseRawEventsQuery(url(), 55523).limit, 50);
  for (const extra of [
    "&limit=101",
    "&limit=0",
    "&limit=1.5",
    "&q=" + "x".repeat(121),
    "&cursor=garbage",
  ]) {
    assert.throws(() => parseRawEventsQuery(url(extra), 55523));
  }
  assert.throws(() =>
    parseRawEventsQuery(
      new URL("http://localhost/?kind=attacks&from=0&to=99999999"),
      55523,
    ),
  );
});
test("cursor binds faction, kind, range, normalized search and stable pair", () => {
  const query = parseRawEventsQuery(url("&q=Alice"), 55523);
  const cursor = encodeRawCursor(query, { time: 150, id: 7 });
  assert.deepEqual(
    parseRawEventsQuery(url(`&q=ALICE&cursor=${cursor}`), 55523).after,
    { time: 150, id: 7 },
  );
  for (const other of [
    url(`&q=Bob&cursor=${cursor}`),
    new URL(`http://localhost/?kind=revives&from=100&to=200&cursor=${cursor}`),
  ]) {
    assert.throws(() => parseRawEventsQuery(other, 55523));
  }
  assert.throws(() =>
    parseRawEventsQuery(url(`&q=Alice&cursor=${cursor}`), 53765),
  );
});
test("query uses faction/time scope, deterministic keyset and one extra row", () => {
  const query = parseRawEventsQuery(url("&limit=2&q=100%25"), 55523);
  const database = drizzle.mock();
  const sql = buildRawEventsQuery(database, query).toSQL();
  assert.match(sql.sql, /order by .*started.*asc.*id.*asc/i);
  assert.match(sql.sql, /limit/);
  assert.ok(sql.params.includes(55523));
  assert.ok(sql.params.includes(3));
  assert.ok(sql.params.includes("%100\\%%"));
});
test("only requested page is returned and cursor resumes timestamp ties", () => {
  const query = parseRawEventsQuery(url("&limit=2"), 55523);
  const page = rawEventsPage(query, [
    { id: 1, started: 120 },
    { id: 2, started: 120 },
    { id: 3, started: 120 },
  ]);
  assert.equal(page.rows.length, 2);
  assert.deepEqual(
    parseRawEventsQuery(url(`&cursor=${page.nextCursor}`), 55523).after,
    { time: 120, id: 2 },
  );
  assert.equal(
    rawEventsPage(query, [{ id: 1, started: 120 }]).nextCursor,
    null,
  );
});

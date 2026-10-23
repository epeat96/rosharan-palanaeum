import test from "node:test";
import assert from "node:assert/strict";
import { createRawEventsHandler } from "../../src/lib/raw-events-handler";
test("raw handler authenticates and validates before loading a database", async () => {
  let loads = 0;
  const handler = createRawEventsHandler({
    getAuth: async () => null,
    loadDatabase: async () => {
      loads++;
      throw new Error("must not connect");
    },
  });
  const response = await handler({
    request: new Request("http://localhost/?kind=attacks&from=1&to=2", {
      headers: { "X-Faction-Id": "55523" },
    }),
  });
  assert.equal(response.status, 401);
  assert.equal(loads, 0);
  assert.match(response.headers.get("Cache-Control") ?? "", /no-store/);
  const invalid = createRawEventsHandler({
    getAuth: async () => ({ id:123, name:'Commander', factionId:55523, position:'Commander' }),
    loadDatabase: async () => {
      loads++;
      throw new Error("must not connect");
    },
  });
  assert.equal(
    (await invalid({ request: new Request("http://localhost/?kind=bad") }))
      .status,
    400,
  );
  assert.equal(loads, 0);
});

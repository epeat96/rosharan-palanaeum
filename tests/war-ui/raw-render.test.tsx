import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RawEventRows } from "../../src/components/war/RawEventsPanel";
test("a large fixture mounts one bounded responsive row tree with stable event IDs", () => {
  const rows = Array.from({ length: 10000 }, (_, id) => ({
    id: id + 1,
    started: 100,
    attacker_name: `Member ${id}`,
    result: "Hospitalized",
  }));
  const html = renderToStaticMarkup(
    <RawEventRows kind="attacks" rows={rows} />,
  );
  assert.equal((html.match(/data-event-id=/g) || []).length, 50);
  assert.equal((html.match(/<table/g) || []).length, 1);
  assert.match(html, /Time \(UTC\)/);
  assert.match(html, /aria-label="Raw attacks/);
  assert.ok(!html.includes("Member 50"));
});

import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ReportHistoryRow } from "../../src/components/war/ReportHistory";
test("history identifies stable report, revision, dates and outcome with named actions", () => {
  const html = renderToStaticMarkup(
    <ReportHistoryRow
      entry={{
        id: "stable-1",
        name: "War one",
        revision: 3,
        created_at: 1772323200,
        updated_at: 1772324200,
        archived_at: null,
        war_result: "victory",
      }}
      onLoad={() => {}}
    />,
  );
  for (const text of [
    "stable-1",
    "Revision 3",
    "War one",
    "2026-03-01",
    "victory",
  ])
    assert.ok(html.includes(text));
  assert.match(html, /Open War one/);
});

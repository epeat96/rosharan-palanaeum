import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ReportHistoryRow } from "../../src/components/war/ReportHistory";
import { ReportFactions } from '../../src/components/war/ReportFactions';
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
        ourFactionId: 55523,
        ourFactionName: 'Historical Family',
        opposingFactionName: 'Historical Opponent',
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
    "Family faction",
    "Historical Family [55523]",
    "Opponent",
    "Historical Opponent",
  ])
    assert.ok(html.includes(text));
  assert.match(html, /Open War one/);
});
test('overview and history show saved IDs and explicit unknowns without resolving current faction names', () => {
  for (const identity of [{ ourFactionId: 53765 }, {}]) {
    const overview = renderToStaticMarkup(<ReportFactions identity={identity} />);
    const history = renderToStaticMarkup(<ReportHistoryRow entry={{ id: 'old', name: 'Old war', revision: 1, created_at: null, updated_at: null, archived_at: null, ...identity }} onLoad={() => {}} />);
    for (const html of [overview, history]) {
      assert.ok(html.includes('ourFactionId' in identity ? 'Faction [53765]' : 'Unknown faction'));
      assert.ok(html.includes('Unknown opponent'));
    }
  }
});

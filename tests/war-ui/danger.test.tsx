import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DeleteScopePreview } from "../../src/components/war/RawDataDangerZone";
test("deletion preview discloses faction range and association counts without promising shared row deletion", () => {
  const html = renderToStaticMarkup(
    <DeleteScopePreview
      preview={{
        scope: { factionId: 55523, from: 100, to: 200 },
        counts: { attacks: 12, revives: 3 },
        confirmation: "opaque",
      }}
    />,
  );
  assert.match(html, /Your faction/);
  assert.match(html, /12 attacks/);
  assert.match(html, /3 revives/);
  assert.match(html, /1 Jan 1970/);
  assert.match(html, /Shared/);
  assert.match(html, /Saved reports and accepted payouts are kept/);
  assert.doesNotMatch(html, /55523|ownership|legacy|raw rows/);
});

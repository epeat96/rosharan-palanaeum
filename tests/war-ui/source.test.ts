import test from "node:test";
import assert from "node:assert/strict";
import { sourceFromReport } from "../../src/components/war/report-source";
test("source and outcome come from loaded provenance including explicit saved override", () => {
  assert.deepEqual(
    sourceFromReport({
      warResult: "defeat",
      provenance: {
        version: 1,
        from: 100,
        to: 200,
        warId: 9,
        outcome: "victory",
      },
    }),
    { version: 1, from: 100, to: 200, warId: "9", warResult: "defeat" },
  );
  assert.equal(
    sourceFromReport({
      provenance: {
        version: 99,
        from: 100,
        to: 200,
        warId: null,
        outcome: "unknown",
      },
    }),
    null,
  );
  assert.equal(sourceFromReport({}), null);
});

import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ImportJobDetails } from "../../src/components/war/ImportJobsPanel";
const stage = (status: string) => ({
  status,
  pages: 4,
  rows: 100,
  inserted: 90,
  duplicates: 10,
  checkpoint: 100,
  updatedAt: 1000,
  error: null,
});
test("revive failure preserves completed attack result and truthful partial progress", () => {
  const html = renderToStaticMarkup(
    <ImportJobDetails
      job={
        {
          id: "job-1",
          status: "failed",
          from: 100,
          to: 200,
          factionId: 55523,
          createdAt: 1000,
          updatedAt: 1000,
          cancelRequested: false,
          partial: true,
          stages: {
            attacks: stage("completed"),
            revives: { ...stage("failed"), error: "Retry later" },
          },
        } as any
      }
    />,
  );
  assert.match(html, /Attacks: Ready/);
  assert.match(html, /Revives: Needs retry/);
  assert.match(html, /Some data is ready/);
  assert.doesNotMatch(html, /job-1|55523|pages|rows|persisted|duplicates|Last update|1970/);
});

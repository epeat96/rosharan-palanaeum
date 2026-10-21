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
  assert.match(html, /Attacks: completed/);
  assert.match(html, /Revives: failed/);
  assert.match(html, /90 persisted/);
  assert.match(html, /10 duplicates/);
  assert.match(html, /4 pages/);
  assert.match(html, /Partial data/);
  assert.match(html, /job-1/);
  assert.match(html, /Last update/);
});

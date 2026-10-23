import test from "node:test";
import assert from "node:assert/strict";
import { renderToStaticMarkup } from "react-dom/server";
import { ImportJobDetails } from "../../src/components/war/ImportJobsPanel";
import { ReportHistoryRow } from "../../src/components/war/ReportHistory";
import { harness } from "./helpers/workflow-harness";

test("selection, import and review have peer headings and shared panel insets", async () => {
  const h = harness();
  await h.flush();
  for (const title of [
    "1. Select a war or UTC range",
    "2. Import data if needed",
    "3. Review the report",
  ]) {
    const heading = h.find("h2", (node) => node.props.children === title);
    assert.match(heading.className, /theme-section-title/);
  }
  for (const label of [
    "war-controls-heading",
    "Import progress",
    "Load report",
  ]) {
    const panel = h.find(
      "section",
      (node) =>
        node.props["aria-labelledby"] === label ||
        node.props["aria-label"] === label,
    );
    assert.match(panel.className, /theme-panel-body/);
  }
});

test("review retains its empty live region without status chrome and adds chrome for a message", async () => {
  const h = harness();
  const status = () =>
    h.find(
      "div",
      (node) =>
        node.props.role === "status" && node.props["aria-atomic"] === "true",
    );
  await h.flush();
  assert.equal(status().children, "");
  assert.doesNotMatch(status().className, /theme-status/);
  h.publishSession();
  await h.flush();
  await h.click("Load Report");
  assert.ok(status().children);
  assert.match(status().className, /theme-status/);
});

test("manual values retain opaque groups and shared label-control spacing", async () => {
  const h = harness();
  await h.flush();
  const fieldset = h.find("fieldset", (node) =>
    node.props["aria-describedby"]?.includes("war-controls-range-help"),
  );
  assert.doesNotMatch(fieldset.className, /opacity/);
  const field = h.find(
    "div",
    (node) =>
      node.props.children?.[0]?.props?.htmlFor === "war-controls-start-date",
  );
  assert.match(field.className, /theme-field/);
});

test("connected no-job guidance makes no cache claim and preserves action hierarchy", async () => {
  const h = harness({ importOnly: true });
  await h.flush();
  assert.match(
    h.text(),
    /Connected to import history\. No import job is listed/,
  );
  assert.match(h.button("Fetch Data").className, /btn-primary/);
  assert.doesNotMatch(h.button("Reconnect import").className, /btn-primary/);
});

test("labelled progress preserves full job metadata, failures and partial results", () => {
  const stage = {
    status: "completed",
    pages: 4,
    rows: 100,
    inserted: 90,
    duplicates: 10,
    checkpoint: 100,
    updatedAt: 1000,
    error: null,
  };
  const html = renderToStaticMarkup(
    <ImportJobDetails
      job={{
        id: "full-job-id",
        status: "cancelled",
        from: 100,
        to: 200,
        factionId: 55523,
        createdAt: 1000,
        updatedAt: 1000,
        cancelRequested: true,
        partial: true,
        stages: {
          attacks: stage,
          revives: { ...stage, status: "failed", error: "Retry later" },
        },
      }}
    />,
  );
  for (const label of ["Attacks progress", "Revives progress"])
    assert.ok(html.includes(`aria-label="${label}"`));
  for (const value of [
    "full-job-id",
    "55523",
    "Cancellation requested",
    "4 pages",
    "100 rows seen",
    "90 persisted",
    "10 duplicates",
    "Retry later",
    "Partial data",
    "Last update",
    "confirmed persisted rows remain",
  ])
    assert.ok(html.includes(value), value);
});

test("history leads with a naturally wrapping report name and readable separate metadata", () => {
  const name = "Operation Armored Archive with a long descriptive report name";
  const html = renderToStaticMarkup(
    <ReportHistoryRow
      entry={{
        id: "full-report-id",
        name,
        revision: 3,
        created_at: 1772323200,
        updated_at: 1772324200,
        archived_at: 1772325200,
        war_result: "victory",
      }}
      onLoad={() => {}}
    />,
  );
  assert.ok(html.indexOf(name) < html.indexOf("Revision 3"));
  assert.doesNotMatch(html.match(/<button[^>]+>/)?.[0] ?? "", /break-all/);
  assert.match(
    html,
    /<p class="[^"]*text-sm[^"]*">Report ID: full-report-id<\/p>/,
  );
  for (const value of [
    "Created 2026-03-01",
    "Updated 2026-03-01",
    "UTC",
    "Revision 3",
    "victory",
    "Archived",
  ])
    assert.ok(html.includes(value), value);
});

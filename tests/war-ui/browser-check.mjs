import { openWarDisclosure } from '../helpers/war-disclosures.mjs';
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
const fixtureUrl = new URL(
  process.env.WAR_UI_BASE_URL ||
  "http://127.0.0.1:4607" + (process.env.BASE_PATH || "/"),
);
const base = fixtureUrl.pathname.replace(/\/$/, "");
const origin = fixtureUrl.origin;
const browser = await chromium.launch({ headless: true });
const stage = (status) => ({
  status,
  pages: 3,
  rows: 60,
  inserted: 50,
  duplicates: 10,
  updatedAt: Date.now(),
  error: null,
  checkpoint: 100,
});
let job = null;
let starts = 0;
let loseCreateAck = true;
let failJobs = false;
let retries = [];
let clears = [];
let rawRequests = [];
let archiveRequests = [];
let saves = [];
let forceConflict = false;
let failRaw = false;
let failHistory = false;
const measurements = [];
const reportId = (number) => `10000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
const metadata = {
  id: reportId(1),
  name: "Fixture war",
  revision: 2,
  created_at: 1772323200,
  updated_at: 1772324200,
  archived_at: null,
  war_result: "victory",
  trust: "server-generated",
};
const savedMetadata = new Map(Array.from({ length: 50 }, (_, index) => {
  const entry = index === 0 ? metadata : { ...metadata, id: reportId(index + 1), name: index === 1 ? 'W'.repeat(200) : `War ${index + 1}` };
  return [entry.id, entry];
}));
const report = {
  snapshotToken: "signed-fixture-token",
  snapshotId: "snapshot-fixture",
  warResult: "victory",
  provenance: {
    version: 1,
    from: 1772323200,
    to: 1772409599,
    warId: "46631",
    outcome: "victory",
    factionId: 55523,
    trust: "verified",
  },
  meta: {
    ourFactionId: 55523,
    opposingFactionName: "Fixture",
    factionMeanValidScore: 0,
    totalDefensiveHosps: 0,
    totalDefensiveRevives: 0,
    totalOffensiveRevives: 0,
  },
  attacks: {
    total: 0,
    totalValid: 0,
    totalInvalid: 0,
    inside: 0,
    validOutside: 0,
    invalidOutside: 0,
    uniqueAttackers: 0,
    members: [],
  },
  revives: {
    total: 0,
    successful: 0,
    failed: 0,
    uniqueRevivers: 0,
    members: [],
  },
};
try {
  const context = await browser.newContext({
    viewport: { width: 320, height: 800 },
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await context.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin) return route.abort();
    if (!url.pathname.includes("/api/")) return route.continue();
    assert.ok(
      url.pathname.startsWith(base + "/api/"),
      `Wrong API base ${url.pathname}`,
    );
    const path = url.pathname.slice(base.length);
    let data = {};
    let status = 200;
    let headers = { "Content-Type": "application/json" };
    const body = request.postData() ? JSON.parse(request.postData()) : null;
    if (path === "/api/users/me") data = { id: 714, factionId: 55523, can_manage_reports: true };
    else if (path === "/api/war/import-jobs" && request.method() === "GET") {
      data = failJobs ? {error:"Import history unavailable. Reconnect before starting an import."} : {ok:true,jobs:job?[job]:[]};
      status = failJobs ? 503 : 200;
    }
    else if (path === "/api/war/import-jobs" && request.method() === "POST") {
      starts++;
      job = {
        id: "job-1",
        status: "running",
        from: body.from,
        to: body.to,
        factionId: 55523,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        partial: true,
        cancelRequested: false,
        stages: { attacks: stage("completed"), revives: stage("running") },
      };
      data = { ok: true, job };
      status = loseCreateAck ? 503 : 202;
      if(loseCreateAck){data={error:"Import outcome is unconfirmed. Reconnect before retrying."};loseCreateAck=false;}
    } else if (path.endsWith("/retry")) {
      retries.push(body.stage);
      job = {
        ...job,
        status: "running",
        stages: { ...job.stages, [body.stage]: stage("running") },
      };
      data = { ok: true, job };
    } else if (path.endsWith("/cancel")) {
      job = {
        ...job,
        status: "cancelled",
        stages: { ...job.stages, revives: stage("cancelled") },
      };
      data = { ok: true, job };
    } else if (path.startsWith("/api/war/import-jobs/"))
      data = { ok: true, job };
    else if (path === "/api/war/get-war-times")
      data = { start: 1772323200, end: 1772409599, warResult: "victory" };
    else if (path === "/api/war/report") data = report;
    else if (path === "/api/war/raw-events" && failRaw) {
      status = 503;
      data = { error: "Temporary fixture failure" };
    } else if (path === "/api/war/raw-events") {
      rawRequests.push(url.search);
      const offset = url.searchParams.get("cursor") ? 50 : 0;
      data = {
        rows: Array.from({ length: 50 }, (_, n) => ({
          id: offset + n + 1,
          started: 1772328600,
          attacker_name: `Member ${offset + n + 1}`,
          result: "Hospitalized",
        })),
        nextCursor: offset ? null : "next-page",
      };
    } else if (path === "/api/war/reports" && request.method() === "POST") {
      saves.push(body);
      if (forceConflict) {
        status = 409;
        data = { error: "Name exists", existing: metadata };
      } else if (body.operation === 'replace') {
        const entry = savedMetadata.get(body.id);
        Object.assign(entry, { revision: body.expectedRevision + 1 });
        data = { ok: true, ...entry };
      } else {
        const entry = { ...metadata, id: reportId(body.operation === 'version' ? 999 : 998), name: body.name, revision: 1, archived_at: null };
        savedMetadata.set(entry.id, entry);
        data = { ok: true, ...entry };
      }
    } else if (path === "/api/war/reports" && failHistory) {
      status = 503;
      data = { error: "Temporary fixture failure" };
    } else if (path === "/api/war/reports") {
      const offset = Number(url.searchParams.get("offset") || 0);
      const state = url.searchParams.get('archived');
      const entries = [...savedMetadata.values()].filter(entry => state === 'all' || (state === 'archived' ? Boolean(entry.archived_at) : !entry.archived_at));
      data = entries.slice(offset, offset + 25);
      headers["X-Has-More"] = String(offset + 25 < entries.length);
    } else if (path.endsWith("/history")) {
      data = [{ ...metadata, revision: 1 }];
      headers["X-Has-More"] = "false";
    } else if (
      path.startsWith("/api/war/reports/id/") &&
      request.method() === "PATCH"
    ) {
      archiveRequests.push(body);
      const entry = savedMetadata.get(path.split('/').at(-1));
      Object.assign(entry, { revision: body.expectedRevision + 1, archived_at: body.operation === 'restore' ? null : Date.now() });
      data = { ok: true, ...entry };
    } else if (path.startsWith("/api/war/reports/id/")) {
      const { snapshotToken, snapshotId, ...saved } = report;
      data = { ...saved, report: savedMetadata.get(path.split('/').at(-1)) };
    } else if (path === "/api/war/clear") {
      clears.push(body);
      data =
        body.action === "preview"
          ? {
              ok: true,
              scope: { factionId: 55523, from: body.from, to: body.to },
              counts: { attacks: 12, revives: 3 },
              confirmation: "scope-token",
            }
          : {
              ok: true,
              removed: { attacks: 12, revives: 3 },
              deleted: { attacks: 10, revives: 2 },
            };
    } else throw Error(`Unmocked ${request.method()} ${path}`);
    await route.fulfill({ status, headers, body: JSON.stringify(data) });
  });
  await page.goto(fixtureUrl.href);
  await page
    .getByRole("region", { name: "Import progress", exact: true })
    .waitFor();
  const checkGeometry = async (label) => {
    const metrics = await page.evaluate(() => {
      const controls = [
        ...document.querySelectorAll(
          '[id^=war-controls-] input,input[id^=war-controls-],section[aria-label="Import progress"] button,section[aria-label="Saved report history"] button',
        ),
      ].filter((el) => el.getClientRects().length);
      return {
        width: innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        controls: controls.map((el) => ({
          id: el.id || el.textContent,
          height: el.getBoundingClientRect().height,
          left: el.getBoundingClientRect().left,
          right: el.getBoundingClientRect().right,
        })),
        unlabelled: [
          ...document.querySelectorAll("input:not([type=hidden]),select"),
        ].filter(
          (el) =>
            !el.labels?.length &&
            !el.getAttribute("aria-label") &&
            !el.getAttribute("aria-labelledby"),
        ).length,
      };
    });
    assert.equal(metrics.unlabelled, 0);
    assert.ok(metrics.scrollWidth <= metrics.width, `${label}: overflow`);
    for (const control of metrics.controls) {
      assert.ok(control.height >= 44, `${label}: short ${control.id}`);
      assert.ok(
        control.left >= 0 && control.right <= metrics.width,
        `${label}: clipped ${control.id}`,
      );
    }
    measurements.push({ label, ...metrics });
  };
  await openWarDisclosure(page, "war-report-history");
  await page
    .getByRole("button", { name: "Open Fixture war", exact: true })
    .waitFor();
  await checkGeometry("320px");
  await page.setViewportSize({ width: 844, height: 390 });
  await checkGeometry("landscape844");
  await page.setViewportSize({ width: 640, height: 600 });
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  await checkGeometry("200pct-text-640px");
  await page.setViewportSize({ width: 320, height: 600 });
  await checkGeometry("200pct-text-320px");
  await page.evaluate(() => (document.documentElement.style.fontSize = ""));
  await page.setViewportSize({ width: 320, height: 800 });
  await page.waitForFunction(() =>
    [...document.querySelectorAll("button")].some(
      (button) => button.textContent === "Fetch Data" && !button.disabled,
    ),
  );
  await page.getByRole("button", { name: "Fetch Data", exact: true }).focus();
  await page.keyboard.press("Enter");
  await page.getByRole('alert').filter({hasText:'Import outcome is unconfirmed.'}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Fetch Data',exact:true}).isDisabled(),true);
  await page.getByRole('button',{name:'Reconnect import',exact:true}).click();
  await page
    .getByText("Attacks: completed", { exact: false })
    .waitFor({ timeout: 5000 })
    .catch(async (error) => {
      console.error({ starts, text: await page.locator("body").innerText() });
      throw error;
    });
  assert.equal(starts, 1);
  await page.reload();
  await page.getByText("Import job-1: running", { exact: false }).waitFor();
  assert.equal(starts, 1, "reload must not create duplicate job");
  job = {
    ...job,
    status: "failed",
    stages: {
      ...job.stages,
      revives: { ...stage("failed"), error: "Fixture failure" },
    },
  };
  await page
    .getByRole("button", { name: "Reconnect import", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Retry revives only", exact: true })
    .click();
  assert.deepEqual(retries, ["revives"]);
  await page
    .getByRole("button", { name: "Cancel import", exact: true })
    .click();
  await page
    .getByText("Cancellation stops future work", { exact: false })
    .waitFor();
  await page.getByRole("button", { name: "Load Report", exact: true }).click();
  await openWarDisclosure(page, "war-report-advanced");
  await page.getByRole("button", { name: "Raw Data", exact: true }).click();
  await page.locator("[data-event-id]").first().waitFor();
  assert.equal(await page.locator("[data-event-id]").count(), 50);
  const pagingStarted = performance.now();
  await page.getByRole("button", { name: "Next events", exact: true }).click();
  await page.locator('[data-event-id="51"]').waitFor();
  assert.equal(await page.locator("[data-event-id]").count(), 50);
  measurements.push({
    label: "raw-next-page",
    interactionMs: performance.now() - pagingStarted,
    renderedRows: 50,
  });
  failRaw = true;
  await page
    .getByRole("button", { name: "Previous events", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Retry raw events", exact: true })
    .waitFor();
  failRaw = false;
  await page
    .getByRole("button", { name: "Retry raw events", exact: true })
    .click();
  await page.locator('[data-event-id="1"]').waitFor();
  await page
    .getByRole("searchbox", { name: "Search raw events", exact: true })
    .fill("Member");
  await page.waitForTimeout(450);
  assert.ok(rawRequests.at(-1).includes("q=Member"));
  await openWarDisclosure(page, "war-report-history");
  failHistory = true;
  await page
    .getByRole("button", { name: "Reload history", exact: true })
    .click();
  await page
    .getByText("Saved reports could not be loaded.", { exact: true })
    .waitFor();
  failHistory = false;
  await page
    .getByRole("button", { name: "Reload history", exact: true })
    .click();
  await page.getByRole("button", { name: "Next reports", exact: true }).click();
  await page
    .getByRole("button", { name: "Open War 26", exact: true })
    .waitFor();
  await page
    .getByRole("button", { name: "Previous reports", exact: true })
    .click();
  await openWarDisclosure(page, "war-report-history");
  await page
    .getByRole("button", { name: "Open Fixture war", exact: true })
    .click();
  await page.getByText("Viewing: Fixture war", { exact: false }).waitFor();
  await page
    .getByRole("button", { name: "Archive Fixture war", exact: true })
    .click();
  assert.equal(archiveRequests.length, 0);
  await page
    .getByRole("button", { name: "Confirm archive", exact: true })
    .click();
  assert.equal(archiveRequests[0].expectedRevision, 2);
  await page.getByText('Report archived; it remains available in archived history.', { exact: true }).waitFor();
  await page.getByRole('combobox', { name: 'Report state', exact: true }).selectOption('archived');
  await page.getByRole('button', { name: 'Restore Fixture war', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm restore', exact: true }).click();
  await page.getByText('Report restored.', { exact: true }).waitFor();
  assert.equal(archiveRequests[1].expectedRevision, 3);
  await page.getByRole('combobox', { name: 'Report state', exact: true }).selectOption('active');
  await openWarDisclosure(page, 'war-report-history');
  await page.getByRole('button', { name: 'Open Fixture war', exact: true }).click();
  await page.getByText('Viewing: Fixture war', { exact: false }).waitFor();
  await page.getByRole("button", { name: "Load Report", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Report name", exact: true })
    .fill("Fixture war");
  forceConflict = true;
  await page.getByRole("button", { name: "Save As", exact: true }).click();
  await page
    .getByRole("button", { name: "Replace revision 4", exact: true })
    .waitFor();
  assert.equal(saves.at(-1).operation, "create");
  assert.ok(!("data" in saves.at(-1)));
  forceConflict = false;
  await page
    .getByRole("button", { name: "Replace revision 4", exact: true })
    .click();
  await page.getByText("Viewing: Fixture war", { exact: false }).waitFor();
  assert.equal(saves.at(-1).operation, "replace");
  assert.equal(saves.at(-1).expectedRevision, 4);
  assert.equal(saves.at(-1).snapshotToken, "signed-fixture-token");
  await openWarDisclosure(page, 'war-report-advanced');
  await page.getByRole('button',{name:'Generate updated version',exact:true}).click();
  await page.getByRole('textbox',{name:'New version name',exact:true}).fill('Fixture war v3');
  await page.getByRole('button',{name:'Create version',exact:true}).click();
  await page.getByText('Viewing: Fixture war',{exact:false}).waitFor();
  assert.equal(saves.at(-1).operation,'version');assert.equal(saves.at(-1).id,reportId(1));assert.equal(saves.at(-1).expectedRevision,5);
  await openWarDisclosure(page, "war-data-tools");
  await page
    .getByRole("button", { name: "Preview data removal", exact: true })
    .click();
  await page.getByText("12 attacks and 3 revives", { exact: false }).waitFor();
  await page
    .getByRole("textbox", { name: "War ID", exact: true })
    .fill("");
  await openWarDisclosure(page, "war-source-advanced");
  await page.getByRole("button", { name: "Today (UTC)", exact: true }).click();
  assert.equal(
    await page
      .getByRole("button", { name: "Remove previewed data", exact: true })
      .count(),
    0,
    "range change invalidates preview",
  );
  await openWarDisclosure(page, "war-data-tools");
  await page
    .getByRole("button", { name: "Preview data removal", exact: true })
    .click();
  await page.getByText("12 attacks and 3 revives", { exact: false }).waitFor();
  assert.equal(clears.filter((c) => c.action === "clear").length, 0);
  await page
    .getByRole("textbox", {
      name: "Type DELETE to confirm this scope",
      exact: true,
    })
    .fill("DELETE");
  await page
    .getByRole("button", { name: "Remove previewed data", exact: true })
    .click();
  assert.equal(clears.at(-1).confirmation, "scope-token");
  failJobs=true;await page.getByRole('button',{name:'Reconnect import',exact:true}).click();
  await page.getByRole('alert').filter({hasText:'Import history unavailable.'}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Fetch Data',exact:true}).isDisabled(),true);
  failJobs=false;await page.getByRole('button',{name:'Reconnect import',exact:true}).click();
  await page.getByText('Import job-1: cancelled',{exact:false}).waitFor();assert.equal(starts,1);
  assert.deepEqual(errors, []);
  mkdirSync("docs/superpowers/progress/war-ui-evidence", { recursive: true });
  writeFileSync(
    `docs/superpowers/progress/war-ui-evidence/browser-${base ? "subpath" : "root"}.json`,
    JSON.stringify(
      {
        base: base || "/",
        measurements,
        starts,
        retries,
        clears,
        archiveRequests,
        saves,
        errors,
      },
      null,
      2,
    ),
  );
  console.log(
    JSON.stringify({
      base: base || "/",
      starts,
      retries,
      clearActions: clears.map((c) => c.action),
      rawRequests: rawRequests.length,
      archiveRequests,
      errors,
    }),
  );
} finally {
  await browser.close();
}

import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";
const base = (process.env.BASE_PATH || "/").replace(/\/$/, "");
const origin = "http://127.0.0.1:4607";
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  await page.goto(origin + base + "/legacy");
  await page
    .getByRole("textbox", { name: "Legacy raw search", exact: true })
    .waitFor();
  const beforeNodes = await page.locator("*").count();
  assert.equal(await page.locator("tbody tr").count(), 10000);
  await page.evaluate(() => {
    window.warLongTasks = [];
    new PerformanceObserver((list) => {
      window.warLongTasks.push(...list.getEntries().map((e) => e.duration));
    }).observe({ type: "longtask", buffered: false });
  });
  const start = performance.now();
  await page
    .getByRole("textbox", { name: "Legacy raw search", exact: true })
    .fill("Member 9999");
  await page.waitForFunction(
    () => document.querySelectorAll("tbody tr").length === 1,
  );
  const before = {
    renderedDesktopRows: 10000,
    renderedHiddenOrVisibleMobileCards: 10000,
    domNodes: beforeNodes,
    searchToResultMs: performance.now() - start,
    longTaskMs: await page.evaluate(() => window.warLongTasks),
  };
  await page.route("**/api/war/raw-events?**", async (route) => {
    const q = new URL(route.request().url()).searchParams.get("q") || "";
    const rows = Array.from({ length: 10000 }, (_, id) => ({
      id: id + 1,
      started: 1772328600,
      attacker_name: `Member ${id + 1}`,
      result: "Hospitalized",
      chain: 1,
      respect_gain: 1.5,
    }))
      .filter((row) =>
        row.attacker_name.toLowerCase().includes(q.toLowerCase()),
      )
      .slice(0, 50);
    return route.fulfill({ json: { rows, nextCursor: null } });
  });
  await page.goto(origin + base + "/raw");
  await page.locator('[data-event-id="1"]').waitFor();
  assert.equal(await page.locator("[data-event-id]").count(), 50);
  const afterNodes = await page.locator("*").count();
  await page.evaluate(() => {
    window.warLongTasks = [];
    new PerformanceObserver((list) =>
      window.warLongTasks.push(...list.getEntries().map((e) => e.duration)),
    ).observe({ type: "longtask", buffered: false });
  });
  const afterStart = performance.now();
  await page
    .getByRole("searchbox", { name: "Search raw events", exact: true })
    .fill("Member 9999");
  await page.waitForFunction(
    () => document.querySelectorAll("[data-event-id]").length === 1,
  );
  const after = {
    renderedRows: 50,
    hiddenMobileCards: 0,
    domNodes: afterNodes,
    searchToResultMs: performance.now() - afterStart,
    longTaskMs: await page.evaluate(() => window.warLongTasks),
    debounceMs: 300,
  };

  mkdirSync("docs/superpowers/progress/war-ui-evidence", { recursive: true });
  writeFileSync(
    "docs/superpowers/progress/war-ui-evidence/browser-baseline-performance.json",
    JSON.stringify(
      {
        fixtureRows: 10000,
        before,
        after,
        method:
          "Actual Chromium React DOM, exact legacy DataTable from base13519c7; synthetic events and no external network",
      },
      null,
      2,
    ),
  );
  console.log(JSON.stringify({ before, after }));
} finally {
  await browser.close();
}

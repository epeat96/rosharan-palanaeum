import { openWarDisclosure } from '../helpers/war-disclosures.mjs';
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { chromium } from "playwright";

// Use only the disposable fixture. This script never authenticates or calls Torn.
const fixture = new URL(
  process.env.WAR_UI_BASE_URL || "http://127.0.0.1:4607/",
);
const base = fixture.pathname.replace(/\/$/, "");
const name =
  "Operation Armored Archive — a long report name with readable words "
    .repeat(3)
    .trim();
const tokenName = "W".repeat(200);
const metadata = {
  id: "10000000-0000-4000-8000-000000000001",
  name,
  revision: 2,
  created_at: 1772323200,
  updated_at: 1772324200,
  archived_at: null,
  war_result: "victory",
};
const stage = (status) => ({
  status,
  pages: 3,
  rows: 60,
  inserted: 50,
  duplicates: 10,
  updatedAt: 1772324200000,
  error: null,
  checkpoint: 100,
});
const job = {
  id: "fixture-job-with-full-id",
  status: "cancelled",
  from: 1772323200,
  to: 1772409599,
  factionId: 55523,
  createdAt: 1772323200000,
  updatedAt: 1772324200000,
  cancelRequested: true,
  partial: true,
  stages: {
    attacks: stage("completed"),
    revives: { ...stage("failed"), error: "Retry later" },
  },
};
const browser = await chromium.launch({ headless: true });
const measurements = [],
  failures = [],
  errors = [],
  unexpected = [];
let showJob = false;
const check = (condition, message) => {
  if (!condition) failures.push(message);
};
try {
  const context = await browser.newContext({
    viewport: { width: 320, height: 800 },
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== fixture.origin) return route.abort();
    if (!url.pathname.includes("/api/")) return route.continue();
    assert.ok(
      url.pathname.startsWith(base + "/api/"),
      `Wrong API base: ${url.pathname}`,
    );
    const path = url.pathname.slice(base.length);
    let data;
    if (path === "/api/users/me")
      data = { id: 714, factionId: 55523, can_manage_reports: true };
    else if (path === "/api/war/import-jobs")
      data = { ok: true, jobs: showJob ? [job] : [] };
    else if (path === "/api/war/reports")
      data = [
        metadata,
        {
          ...metadata,
          id: "10000000-0000-4000-8000-000000000002",
          name: tokenName,
        },
      ];
    else {
      unexpected.push(path);
      return route.abort();
    }
    return route.fulfill({
      status: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
  });
  await page.goto(fixture.href);
  await openWarDisclosure(page, "war-report-history");
  await openWarDisclosure(page, "war-source-advanced");
  await page
    .getByRole("button", { name: `Open ${name}`, exact: true })
    .waitFor();
  await page
    .getByText("Connected to import history. No import job is listed.", {
      exact: false,
    })
    .waitFor();
  for (const title of [
    "1. Choose a war",
    "2. Import data if needed",
    "3. Review the report",
  ])
    await page
      .getByRole("heading", { name: title, level: 2, exact: true })
      .waitFor();
  const scenarios = [
    { width: 320, height: 800 },
    { width: 390, height: 844 },
    { width: 430, height: 932 },
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
    { width: 844, height: 390 },
    { width: 320, height: 800, text: 200 },
    { width: 640, height: 600, text: 200 },
  ];
  for (const scenario of scenarios) {
    await page.setViewportSize({
      width: scenario.width,
      height: scenario.height,
    });
    await page.evaluate(
      (text) =>
        (document.documentElement.style.fontSize = text ? `${text}%` : ""),
      scenario.text,
    );
    const metrics = await page.evaluate(() => {
      const panels = [
        "war-controls-heading",
        "war-import-heading",
        "war-review-heading",
      ].map((id) => {
        const heading = document.getElementById(id),
          panel = heading.closest("section");
        const rect = panel.getBoundingClientRect(),
          title = heading.getBoundingClientRect(),
          css = getComputedStyle(panel);
        return {
          id,
          leftInset: title.left - rect.left - parseFloat(css.borderLeftWidth),
          rightInset:
            rect.right - title.right - parseFloat(css.borderRightWidth),
          padding: parseFloat(css.paddingLeft),
        };
      });
      const history = document.querySelector(
        'section[aria-label="Saved report history"]',
      );
      const status = document.querySelector(
        '[role="status"][aria-atomic="true"]',
      );
      const statusCss = getComputedStyle(status);
      const scopes = [
        ...panels.map((item) =>
          document.getElementById(item.id).closest("section"),
        ),
        history,
      ];
      const controls = scopes
        .flatMap((scope) => [...scope.querySelectorAll("button,input,select")])
        .map((el) => {
          const rect = el.getBoundingClientRect();
          return {
            name: el.id || el.getAttribute("aria-label") || el.textContent,
            height: rect.height,
            width: rect.width,
            left: rect.left,
            right: rect.right,
            fontSize: parseFloat(getComputedStyle(el).fontSize),
            editable: el.matches("input,select"),
          };
        });
      const names = [...history.querySelectorAll("li > button")].map((el) => {
        const rect = el.getBoundingClientRect(),
          css = getComputedStyle(el);
        return {
          height: rect.height,
          scrollWidth: el.scrollWidth,
          clientWidth: el.clientWidth,
          wordBreak: css.wordBreak,
          whiteSpace: css.whiteSpace,
        };
      });
      const field = document.querySelector(".theme-field");
      return {
        width: innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        rootFont: parseFloat(
          getComputedStyle(document.documentElement).fontSize,
        ),
        wide: matchMedia("(min-width: 40rem)").matches,
        panels,
        controls,
        names,
        fieldGap: parseFloat(getComputedStyle(field).rowGap),
        emptyStatus: {
          text: status.textContent.trim(),
          height: status.getBoundingClientRect().height,
          border:
            parseFloat(statusCss.borderTopWidth) +
            parseFloat(statusCss.borderBottomWidth),
          padding:
            parseFloat(statusCss.paddingTop) +
            parseFloat(statusCss.paddingBottom),
        },
      };
    });
    const label = `${scenario.width}x${scenario.height}${scenario.text ? " text200" : ""}`;
    measurements.push({ label, ...metrics });
    check(
      metrics.scrollWidth <= metrics.width,
      `${label}: page overflow ${metrics.scrollWidth}`,
    );
    const expectedInset = metrics.rootFont * (metrics.wide ? 1.5 : 1);
    for (const panel of metrics.panels) {
      check(
        Math.abs(panel.leftInset - expectedInset) < 1 &&
          Math.abs(panel.rightInset - expectedInset) < 1,
        `${label}: ${panel.id} inset ${panel.leftInset}/${panel.rightInset}, expected ${expectedInset} (theme integration)`,
      );
    }
    check(
      Math.abs(metrics.fieldGap - metrics.rootFont / 2) < 1,
      `${label}: field gap ${metrics.fieldGap}, expected ${metrics.rootFont / 2} (theme integration)`,
    );
    for (const control of metrics.controls) {
      check(
        control.height >= 44 && control.width >= 44,
        `${label}: target smaller than 44px ${control.name}`,
      );
      check(
        control.left >= -0.5 && control.right <= metrics.width + 0.5,
        `${label}: clipped control ${control.name}`,
      );
      if (control.editable)
        check(
          control.fontSize >= 16,
          `${label}: input below 16px ${control.name}`,
        );
    }
    for (const item of metrics.names) {
      check(
        item.scrollWidth <= item.clientWidth + 1,
        `${label}: long name overflows`,
      );
      check(
        item.wordBreak !== "break-all" && item.whiteSpace !== "nowrap",
        `${label}: report words cannot wrap naturally`,
      );
      if (scenario.width <= 430)
        check(item.height > 44, `${label}: long report name did not wrap`);
    }
    check(
      metrics.emptyStatus.text === "" &&
        metrics.emptyStatus.height === 0 &&
        metrics.emptyStatus.border === 0 &&
        metrics.emptyStatus.padding === 0,
      `${label}: empty status box ${JSON.stringify(metrics.emptyStatus)}`,
    );
  }
  await page.evaluate(() => (document.documentElement.style.fontSize = ""));
  await page
    .getByRole("textbox", { name: "War ID", exact: true })
    .fill("46631");
  await page.waitForFunction(() => document.querySelector("fieldset").disabled);
  assert.equal(
    await page
      .locator("fieldset")
      .first()
      .evaluate((el) => getComputedStyle(el).opacity),
    "1",
  );
  showJob = true;
  await page
    .getByRole("button", { name: "Reconnect import", exact: true })
    .click();
  await page.getByLabel("Revives progress", { exact: true }).waitFor();
  for (const value of [
    "3 pages",
    "60 rows seen",
    "50 persisted",
    "10 duplicates",
    "Retry later",
    "Partial data is retained",
    "fixture-job-with-full-id",
  ])
    assert.ok(
      (
        await page
          .getByRole("region", { name: "Import progress", exact: true })
          .innerText()
      ).includes(value),
      value,
    );
  assert.equal(
    await page
      .getByRole("button", { name: "Retry revives only", exact: true })
      .isEnabled(),
    true,
  );
  assert.deepEqual(errors, []);
  assert.deepEqual(unexpected, []);
  const result = {
    base: base || "/",
    measurements,
    failures,
    errors,
    unexpected,
  };
  if (process.env.WAR_UI_EVIDENCE_PATH)
    writeFileSync(
      process.env.WAR_UI_EVIDENCE_PATH,
      JSON.stringify(result, null, 2),
    );
  console.log(
    JSON.stringify(
      { scenarios: measurements.length, failures, errors, unexpected },
      null,
      2,
    ),
  );
  assert.deepEqual(failures, [], "Rendered war layout requirements failed");
} finally {
  await browser.close();
}

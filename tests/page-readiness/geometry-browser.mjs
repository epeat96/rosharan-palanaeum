import assert from "node:assert/strict";
import { chromium } from "playwright";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
const base = process.env.READINESS_URL;
if (!base) throw new Error("Use run-browser.mjs for an isolated server");
const prefix = new URL(base).pathname.replace(/\/$/, "");
const evidence = resolve(
  process.env.READINESS_EVIDENCE || "release-evidence/page-readiness",
);
mkdirSync(evidence, { recursive: true });
const session = {
  id: 999,
  name: "Archive fixture",
  factionId: 55523,
  position: "Leader",
  hasCredential: true,
  can_edit_guides: true,
  can_manage_reports: true,
  can_manage_payouts: true,
  can_manage_permissions: true,
};
const metadata = {
  id: "10000000-0000-4000-8000-000000000001",
  name: "Field operation",
  revision: 1,
  created_at: 1792713600,
  updated_at: 1792713600,
  archived_at: null,
  war_result: "victory",
};
const report = {
  snapshotToken: "synthetic",
  snapshotId: "synthetic",
  warResult: "victory",
  report: metadata,
  provenance: {
    version: 1,
    from: 1792713600,
    to: 1792799999,
    warId: null,
    outcome: "victory",
    factionId: 55523,
    trust: "verified",
  },
  meta: {
    ourFactionId: 55523,
    opposingFactionName: "Fixture opposition",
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
const dashboard = {
  faction: { id: 55523, name: "Rosharan Alliance" },
  roster: {
    state: "fresh",
    source: "synthetic fixture",
    updatedAt: Date.now(),
    retryAt: null,
    counts: { members: 12, online: 4, hospitalized: 2 },
  },
  library: {
    state: "ready",
    reports: [
      {
        id: metadata.id,
        name: metadata.name,
        createdAt: 1792713600000,
        updatedAt: 1792713600000,
      },
    ],
    guides: [
      { slug: "field-manual", title: "Field manual", updatedAt: 1792713600000 },
    ],
  },
};
export const pages = [
  ["login", "/login"],
  ["library", "/"],
  ["reading", "/guides/field-manual"],
  ["new", "/guides/new"],
  ["edit", "/guides/field-manual/edit"],
  ["dashboard", "/tools/dashboard"],
  ["war", "/war"],
  ["war-deep", `/war?reportId=${metadata.id}`],
  ["accolades", `/war/accolades?reportId=${metadata.id}`],
  ["roster", "/roster"],
  ["admin", "/admin"],
];
if (process.env.READINESS_DEV_ROUTE !== "0") pages.push(["dev", "/dev/roles"]);
const browser = await chromium.launch();
const manifest = [];
async function fixture(width, control = {}) {
  const context = await browser.newContext({
    viewport: { width, height: width === 1440 ? 1000 : 844 },
  });
  await context.addInitScript(
    (key) => localStorage.setItem(key, "off"),
    `rosharan-effects:v1:${prefix || "/"}`,
  );
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await context.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (control.fontWait && url.hostname === "fonts.googleapis.com")
      return route.fulfill({
        contentType: "text/css",
        body: `@font-face { font-family: ReadinessFixture; src: url('${new URL(base).origin}${prefix}/fixture-font.ttf') format('truetype'); font-display: block; } * { font-family: ReadinessFixture !important; }`,
      });
    if (url.origin !== new URL(base).origin) return route.abort();
    if (url.pathname === `${prefix}/fixture-font.ttf`) {
      control.seen?.add("font");
      await control.fontWait;
      if (control.fontFail) return route.abort();
      return route.fulfill({
        contentType: "font/ttf",
        body: readFileSync(
          new URL(
            "../../node_modules/playwright-core/lib/vite/recorder/assets/codicon-DCmgc-ay.ttf",
            import.meta.url,
          ),
        ),
      });
    }
    if (control.assetWait && url.pathname.endsWith(".webp")) {
      control.seen?.add("scene");
      await control.assetWait;
      if (control.assetFail) return route.abort();
    }
    if (control.moduleWait && control.moduleMatch?.(url.pathname))
      await control.moduleWait;
    if (control.blockModule?.(url.pathname)) return route.abort();
    if (!url.pathname.startsWith(`${prefix}/api/`)) return route.continue();
    control.seen?.add(url.pathname.slice(prefix.length));
    assert.equal(
      route.request().method(),
      "GET",
      "Readiness checks must never mutate",
    );
    const path = url.pathname.slice(prefix.length);
    if (control.wait && control.match?.(path)) await control.wait;
    if (control.fail?.(path))
      return route.fulfill({
        status: 503,
        json: { error: "Synthetic temporary failure" },
      });
    let json;
    if (path === "/api/users/me") json = session;
    else if (path === "/api/dashboard") json = dashboard;
    else if (/\/api\/torn\/faction\/\d+\/members/.test(path)) {
      const id = Number(path.split("/")[4]);
      json = {
        members: [0, 1, 2].map((n) => ({
          id: id + n,
          name: `Archive member ${id + n}`,
          level: 50,
          days_in_faction: 120,
          position: n ? "Knight" : "Leader",
          status: {
            state: n === 2 ? "Hospital" : "Okay",
            description: n === 2 ? "Recovering" : "Ready",
            color: n === 2 ? "red" : "green",
          },
          last_action: {
            status: n ? "Offline" : "Online",
            relative: "Just now",
            timestamp: 1792713600,
          },
          is_on_wall: false,
          is_in_oc: false,
          is_revivable: true,
          has_early_discharge: false,
        })),
      };
    } else if (path === "/api/admin/users")
      json = [{ id: 55523, can_edit_guides: true }];
    else if (path === "/api/war/reports") json = [metadata];
    else if (path === "/api/war/import-jobs") json = { ok: true, jobs: [] };
    else if (path.startsWith("/api/war/reports/id/")) json = report;
    else throw new Error(`Unexpected API request: ${path}`);
    return route.fulfill({ json });
  });
  return { context, page, errors };
}
// Geometry checks deliberately measure the real, settled application DOM before
// showing its already-rendered skeleton. The existing readiness suite separately
// exercises actual delayed requests; no production controller is altered here.
const sections = {
  login: [
    ["login-card", "#main-content > section"],
    ["login-form", "#main-content form"],
  ],
  library: [
    ["search", ".guide-library-search"],
    ["featured", '[aria-labelledby="guide-featured-heading"]'],
    ["guides", '[aria-labelledby="guide-results-heading"]'],
  ],
  reading: [["article", "article > .theme-panel"]],
  new: [["editor", "[data-page-content] .theme-panel"]],
  edit: [["editor", "[data-page-content] .theme-panel"]],
  dashboard: [
    ["faction", ".dashboard > section:first-of-type"],
    ["health", ".dashboard > section:nth-of-type(2)"],
    ["next", ".dashboard-next"],
    ["connection", ".dashboard > details"],
  ],
  war: [
    ["range", '[aria-labelledby="war-controls-heading"]'],
    ["imports", '[aria-label="Import progress"]'],
    ["review", '[aria-label="Load report"]'],
    ["history", '[aria-label="Saved report history"]'],
    ["danger", '[aria-label="Danger area"]'],
  ],
  "war-deep": [
    ["range", '[aria-labelledby="war-controls-heading"]'],
    ["imports", '[aria-label="Import progress"]'],
    ["review", '[aria-label="Load report"]'],
    ["report", '[aria-label="Loaded report"]'],
    ["history", '[aria-label="Saved report history"]'],
    ["danger", '[aria-label="Danger area"]'],
  ],
  accolades: [["awards", "[data-page-content] .grid"]],
  roster: [
    ["stats", ".stats"],
    ["factions", '[aria-label="Faction roster status"]'],
    ["controls", ".roster-controls"],
  ],
  admin: [["permissions", "[data-page-content] .theme-panel"]],
  dev: [
    ["roles", "[data-page-content] dl"],
    ["role-form", "[data-page-content] form"],
  ],
};
const failures = [];
const measurements = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};
async function rect(page, selector) {
  return page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
}
try {
  for (const width of [1440, 390]) {
    const { context, page, errors } = await fixture(width);
    for (const [kind, path] of pages) {
      await page.goto(base.replace(/\/$/, "") + path);
      await page.waitForFunction(
        () =>
          document.querySelector("[data-page-loading]")?.dataset.state ===
          "ready",
      );
      if (kind === "war-deep") {
        await page
          .getByRole("region", { name: "Loaded report", exact: true })
          .waitFor();
        await page.locator(".archive-payout-panel input").first().waitFor();
      }
      const cardSelector = {
        library: ".guide-library-card",
        roster: ".avatar.placeholder",
        admin: "input[type=checkbox]",
        accolades: "[data-page-content] .grid > .theme-panel",
      }[kind];
      const actualCards = cardSelector
        ? await page.locator(cardSelector).filter({ visible: true }).count()
        : null;
      const loaded = {
        root: await rect(page, "[data-page-content]"),
        sections: {},
      };
      for (const [name, selector] of sections[kind])
        loaded.sections[name] = await rect(page, selector);
      const heading = await rect(page, "[data-page-content] h1");
      const headingTypography = await page.locator("[data-page-content] h1").first().evaluate(el => {
        const style = getComputedStyle(el);
        return { family: style.fontFamily.split(",")[0].replaceAll(/['"]/g, "").trim(), tracking: style.letterSpacing };
      });
      const actualFields = await page
        .locator(
          '[data-page-content] input:not([type="checkbox"]),[data-page-content] select,[data-page-content] textarea',
        )
        .filter({ visible: true })
        .evaluateAll((els) =>
          els.map((el) => {
            const r = el.getBoundingClientRect();
            return { w: r.width, h: r.height };
          }),
        );
      const fields = await page
        .locator(
          '[data-page-content] input:not([type="checkbox"]),[data-page-content] select,[data-page-content] textarea',
        )
        .filter({ visible: true })
        .count();
      const loadedFile = resolve(
        evidence,
        `${prefix ? "subpath" : "root"}-${kind}-${width}-loaded.png`,
      );
      await page.screenshot({ path: loadedFile, fullPage: true });
      await page.evaluate(
        () =>
          (document.querySelector("[data-page-loading]").dataset.state =
            "loading"),
      );
      const skeleton = {
        root: await rect(page, ".page-skeleton"),
        sections: {},
      };
      const skHeading = await rect(page, ".page-skeleton [data-sk-heading]");
      const skeletonTypography = await page.locator(".page-skeleton [data-sk-heading]").evaluate(el => {
        const style = getComputedStyle(el);
        return { family: style.fontFamily.split(",")[0].replaceAll(/['"]/g, "").trim(), tracking: style.letterSpacing };
      });
      check(headingTypography.family === skeletonTypography.family &&
        headingTypography.tracking === skeletonTypography.tracking,
        `${kind} ${width}: heading typography differs`);
      check(
        Math.abs(heading.y - skHeading.y) <= 24 &&
          Math.abs(heading.h - skHeading.h) <= 8,
        `${kind} ${width}: heading placement/line height differs`,
      );
      const skFields = await page
        .locator("[data-sk-field]")
        .filter({ visible: true })
        .evaluateAll((els) =>
          els.map((el) => {
            const r = el.getBoundingClientRect();
            return { w: r.width, h: r.height };
          }),
        );
      for (let i = 0; i < Math.min(actualFields.length, skFields.length); i++) {
        const a = actualFields[i],
          b = skFields[i];
        check(
          Math.abs(a.h - b.h) <= 12,
          `${kind} ${width}: field ${i} height ${b.h} vs ${a.h}`,
        );
        check(
          Math.abs(a.w - b.w) <= Math.max(8, a.w * 0.08),
          `${kind} ${width}: field ${i} width ${b.w} vs ${a.w}`,
        );
      }
      for (const [name] of sections[kind]) {
        const selector = `[data-sk-section="${name}"]`;
        if (!(await page.locator(selector).count())) {
          failures.push(`${kind} ${width}: missing ${name} section`);
          continue;
        }
        const a = loaded.sections[name],
          b = (skeleton.sections[name] = await rect(page, selector));
        check(
          Math.abs(a.w - b.w) <= 3,
          `${kind} ${width} ${name}: width ${b.w} vs loaded ${a.w}`,
        );
        check(
          Math.abs(a.x - b.x) <= 5,
          `${kind} ${width} ${name}: x ${b.x} vs loaded ${a.x}`,
        );
        check(
          Math.abs(a.h - b.h) <= Math.max(32, a.h * 0.12),
          `${kind} ${width} ${name}: height ${b.h} vs loaded ${a.h}`,
        );
        // Absolute document positions catch loading toolbar/header shifts too.
        check(
          Math.abs(a.y - b.y) <= Math.max(32, a.h * 0.1),
          `${kind} ${width} ${name}: section placement differs`,
        );
      }
      check(
        Math.abs(loaded.root.h - skeleton.root.h) <=
          Math.max(64, loaded.root.h * 0.1),
        `${kind} ${width}: page height ${skeleton.root.h} vs loaded ${loaded.root.h}`,
      );
      const skCard = {
        library: "guide",
        roster: "member",
        admin: "permission",
        accolades: "award-member",
      }[kind];
      if (skCard)
        check(
          actualCards ===
            (await page.locator(`[data-sk-card="${skCard}"]`).count()),
          `${kind} ${width}: card count differs from settled layout`,
        );
      const sketchFields = await page
        .locator("[data-sk-field]")
        .filter({ visible: true })
        .count();
      check(
        fields === sketchFields,
        `${kind} ${width}: ${sketchFields} fields vs ${fields} loaded`,
      );
      check(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `${kind} ${width}: horizontal overflow`,
      );
      const skeletonFile = resolve(
        evidence,
        `${prefix ? "subpath" : "root"}-${kind}-${width}-skeleton.png`,
      );
      await page.screenshot({ path: skeletonFile, fullPage: true });
      manifest.push({
        kind,
        width,
        loaded: loadedFile,
        skeleton: skeletonFile,
      });
      measurements.push({ kind, width, fields, loaded, skeleton });
    }
    assert.deepEqual(errors, []);
    await context.close();
  }
  for (const query of ["?q=unmatched-fixture-query", "?sort=title"]) {
    const { context, page } = await fixture(390);
    await page.goto(base + query);
    await page.waitForFunction(
      () =>
        document.querySelector("[data-page-loading]")?.dataset.state ===
        "ready",
    );
    const cards = await page.locator(".guide-library-card").count();
    await page.evaluate(
      () =>
        (document.querySelector("[data-page-loading]").dataset.state =
          "loading"),
    );
    check(
      cards === (await page.locator('[data-sk-card="guide"]').count()),
      `SSR ${query}: actual result cardinality`,
    );
    check(
      (cards === 0) ===
        (await page.locator('[data-sk-section="empty-library"]').isVisible()),
      `SSR ${query}: actual empty shape`,
    );
    await context.close();
  }
  for (const suffix of ["", "?reportId=" + metadata.id, "?reportId="]) {
    let release;
    const wait = new Promise((resolve) => (release = resolve));
    const { context, page } = await fixture(390, {
      wait,
      match: (p) => p === "/api/users/me",
    });
    try {
      await page.goto(base.replace(/\/$/, "") + "/war" + suffix);
      await page.locator('[data-page-loading][data-state="loading"]').waitFor();
      check(
        (await page
          .locator(".page-skeleton")
          .getAttribute("data-skeleton-variant")) ===
          (suffix.includes(metadata.id) ? "report" : "default"),
        "URL determines report shape before data",
      );
    } finally {
      release();
      await context.close();
    }
  }
  for (const width of [320, 390])
    for (const [kind, path] of pages) {
      const { context, page } = await fixture(width);
      await page.goto(base.replace(/\/$/, "") + path);
      await page.waitForFunction(
        () =>
          document.querySelector("[data-page-loading]")?.dataset.state ===
          "ready",
      );
      await page.evaluate(
        () =>
          (document.querySelector("[data-page-loading]").dataset.state =
            "loading"),
      );
      check(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `${kind} ${width}: normal text reflow`,
      );
      await page.evaluate(
        () => (document.documentElement.style.fontSize = "200%"),
      );
      const overflow = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth,
        width: innerWidth,
        offenders: [...document.querySelectorAll(".page-skeleton *")]
          .filter((el) => el.getBoundingClientRect().right > innerWidth + 0.5)
          .map((el) => el.className),
      }));
      check(
        overflow.scroll <= width,
        `${kind} ${width} 200% text: ${JSON.stringify(overflow)}`,
      );
      await context.close();
    }
  // Short enlarged-text screens must keep the floating status from blocking
  // either global header control, while the finite startup request is pending.
  for (const path of ["/login", "/war"]) {
    let release;
    const wait = new Promise((resolve) => (release = resolve));
    const control =
      path === "/login"
        ? { moduleWait: wait, moduleMatch: (p) => p.includes("/AuthGate.tsx") }
        : { wait, match: (p) => p === "/api/users/me" };
    const { context, page } = await fixture(320, control);
    try {
      await page.setViewportSize({ width: 320, height: 256 });
      await page.goto(base.replace(/\/$/, "") + path);
      await page.locator('[data-page-loading][data-state="loading"]').waitFor();
      await page.evaluate(
        () => (document.documentElement.style.fontSize = "200%"),
      );
      check(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        `${path} short enlarged viewport reflows`,
      );
      for (const selector of ['[role="switch"]', "[data-background-open]"]) {
        const target = page.locator(selector);
        if (!(await target.count())) continue;
        await target.first().scrollIntoViewIfNeeded();
        check(
          await target.first().evaluate((el) => {
            const r = el.getBoundingClientRect();
            return el.contains(
              document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
            );
          }),
          `${path} short viewport: ${selector} blocked by loading status`,
        );
      }
    } finally {
      release();
      await context.close();
    }
  }
  {
    const { context, page } = await fixture(390);
    try {
      await page.goto(base.replace(/\/$/, "") + "/war");
      await page
        .locator('[data-page-loading][data-state="ready"]')
        .waitFor({ state: "attached" });
      await page.evaluate(
        () =>
          (document.querySelector("[data-page-loading]").dataset.state =
            "loading"),
      );
      const animation = () =>
        page
          .locator(".page-skeleton")
          .evaluate((el) => getComputedStyle(el).animationName);
      check(
        (await animation()) === "none",
        "Effects off produces static skeleton",
      );
      await page.getByRole("switch").click();
      await page.waitForFunction(
        () => document.documentElement.dataset.effectsMotion === "on",
      );
      check(
        (await animation()) === "archive-skeleton-breathe",
        "Effects on enables breathing",
      );
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.waitForFunction(
        () => document.documentElement.dataset.effectsMotion === "off",
      );
      check(
        (await animation()) === "none",
        "Reduced motion produces static skeleton",
      );
    } finally {
      await context.close();
    }
  }
  console.log(
    failures.length
      ? failures.join("\n")
      : "PASS all route geometry and 200% text reflow",
  );
  assert.equal(failures.length, 0, `${failures.length} geometry regressions`);
} finally {
  writeFileSync(
    resolve(evidence, `${prefix ? "subpath" : "root"}-geometry.json`),
    JSON.stringify({ measurements, failures }, null, 2),
  );
  writeFileSync(
    resolve(evidence, `${prefix ? "subpath" : "root"}-pairs.json`),
    JSON.stringify(manifest, null, 2),
  );
  await browser.close();
}

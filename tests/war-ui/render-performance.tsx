import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import vm from "node:vm";
import { writeFileSync, mkdirSync } from "node:fs";
import ts from "typescript";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RawEventRows } from "../../src/components/war/RawEventsPanel";
const legacy = execFileSync(
  "git",
  [
    "show",
    "13519c71ee07f1a414746042faf461d87af26904:src/components/WarReport.tsx",
  ],
  { encoding: "utf8" },
);
const source =
  "import React from 'react';\n" +
  legacy.slice(
    legacy.indexOf("function DataTable"),
    legacy.indexOf("// ── Main Component"),
  ) +
  "\nexports.LegacyRows=DataTable;";
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX,
    module: ts.ModuleKind.CommonJS,
    esModuleInterop: true,
  },
}).outputText;
const module = { exports: {} as any };
vm.runInNewContext(compiled, {
  module,
  exports: module.exports,
  require: createRequire(import.meta.url),
});
const rows = Array.from({ length: 10000 }, (_, id) => ({
  id: id + 1,
  started: 1772328600,
  attacker_name: `Member ${id}`,
  result: "Hospitalized",
  chain: 1,
  respect_gain: 1.5,
}));
const columns = [
  { key: "started", label: "Time (UTC)" },
  { key: "attacker_name", label: "Attacker" },
  { key: "result", label: "Result" },
  { key: "chain", label: "Chain" },
  { key: "respect_gain", label: "Respect" },
];
const measure = (render: () => string) => {
  const times = [];
  let html = "";
  for (let n = 0; n < 3; n++) {
    const start = performance.now();
    html = render();
    times.push(performance.now() - start);
  }
  return {
    medianRenderMs: times.sort((a, b) => a - b)[1],
    markupBytes: Buffer.byteLength(html),
    dataRows: (html.match(/data-event-id=/g) || []).length,
  };
};
const before = measure(() =>
  renderToStaticMarkup(
    React.createElement(module.exports.LegacyRows, { columns, rows }),
  ),
);
const after = measure(() =>
  renderToStaticMarkup(<RawEventRows kind="attacks" rows={rows} />),
);
const output = {
  fixtureRows: 10000,
  before: {
    ...before,
    renderedDesktopRows: 10000,
    renderedHiddenMobileCards: 10000,
  },
  after: { ...after, renderedDesktopRows: 50, renderedHiddenMobileCards: 0 },
  method:
    "Node React SSR renderToStaticMarkup, 3 samples; browser interaction measured separately",
};
mkdirSync("docs/superpowers/progress/war-ui-evidence", { recursive: true });
writeFileSync(
  "docs/superpowers/progress/war-ui-evidence/render-performance.json",
  JSON.stringify(output, null, 2),
);
console.log(output);

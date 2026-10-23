// Offline review artifact: application code never imports screenshots or this tool.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
const directory = resolve(process.argv[2] || "release-evidence/page-readiness");
const links = [];
for (const base of ["root", "subpath"]) {
  const { measurements } = JSON.parse(
    readFileSync(resolve(directory, `${base}-geometry.json`), "utf8"),
  );
  for (const { kind, width, loaded, skeleton } of measurements) {
    const name = `${base}-${kind}-${width}`;
    const rows = Object.entries(loaded.sections)
      .map(([section, a]) => {
        const b = skeleton.sections[section];
        const n = (value) => Math.round(value * 10) / 10;
        return `<tr><td>${section}</td><td>${n(a.x)}, ${n(a.y)}, ${n(a.w)}, ${n(a.h)}</td><td>${n(b.x)}, ${n(b.y)}, ${n(b.w)}, ${n(b.h)}</td><td>${n(b.y - a.y)}</td></tr>`;
      })
      .join("");
    writeFileSync(
      resolve(directory, `${name}-pair.html`),
      `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${name} geometry</title>
<style>body{font:14px system-ui;background:#e8edf0;color:#16222e;margin:16px}h1{font-size:20px}a{color:#174a75}.pair{display:grid;grid-template-columns:repeat(2,minmax(0,${width}px));gap:12px;align-items:start}.pair img{display:block;width:100%;height:auto}.pair.overlay{display:block;position:relative;width:min(100%,${width}px)}.overlay img+img{position:absolute;inset:0;opacity:var(--mix,.5)}table{border-collapse:collapse;margin:16px 0}td,th{padding:6px;border:1px solid #aab5be;text-align:left}label{display:inline-flex;gap:8px;margin:8px 16px 8px 0}</style>
<a href="index.html">All comparisons</a><h1>${name}: loaded (left) / skeleton (right)</h1><p>Bounds are x, y, width, height in CSS pixels. Both captures use the same settled header; the status occupies no document space at these viewport sizes.</p>
<label><input id="overlay" type="checkbox">Overlay at the same document origin</label><label>Skeleton opacity <input id="mix" type="range" min="0" max="100" value="50"></label>
<div class="pair"><img src="${name}-loaded.png" alt="Loaded ${kind}"><img src="${name}-skeleton.png" alt="Skeleton ${kind}"></div>
<table><tr><th>Section</th><th>Loaded bounds</th><th>Skeleton bounds</th><th>Top delta</th></tr>${rows}</table>
<script>const pair=document.querySelector('.pair');document.querySelector('#overlay').onchange=e=>pair.classList.toggle('overlay',e.target.checked);document.querySelector('#mix').oninput=e=>pair.style.setProperty('--mix',e.target.value/100);</script>`,
    );
    links.push(`<li><a href="${name}-pair.html">${name}</a></li>`);
  }
}
writeFileSync(
  resolve(directory, "index.html"),
  `<!doctype html><meta charset="utf-8"><title>Skeleton geometry comparisons</title><style>body{font:16px system-ui;max-width:960px;margin:32px auto}ul{columns:3}li{margin:8px 0}a{color:#174a75}</style><h1>Loaded / skeleton comparisons</h1><p>Each pair includes full-page references, an optional opacity overlay at the same document origin, and measured section bounds.</p><ul>${links.join("")}</ul>`,
);
console.log(`Wrote ${links.length} paired comparisons to ${directory}`);

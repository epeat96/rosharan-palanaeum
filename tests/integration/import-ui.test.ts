import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';

function fixture(attack: any, revive: any) {
  const cells: any[] = []; let cursor = 0;
  const requests: string[] = [];
  const source = readFileSync(new URL('../../src/components/WarReport.tsx', import.meta.url), 'utf8').replaceAll('import.meta.env.BASE_URL', "'/palanaeum/'");
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const module = { exports: {} as any }, require = createRequire(new URL('../../src/components/WarReport.tsx', import.meta.url));
  const hooks = {
    useRef(value: any) { const index = cursor++; cells[index] ??= { current: value }; return cells[index]; },
    useState(initial: any) { const i = cursor++; cells[i] ??= { value: initial }; return [cells[i].value, (value: any) => { cells[i].value = value; }]; },
    useCallback(callback: any) { return callback; }, useEffect() {},
  };
  vm.runInNewContext(compiled, { module, exports: module.exports, console, Date, URLSearchParams, Error, require(id: string) {
    if (id === 'react') return hooks;
    if (id === '../lib/api-client') return { apiFetch: async (path: string) => {
      requests.push(path); const value = path.endsWith('fetch-attacks') ? attack : revive;
      if (value instanceof Error) throw value;
      return { ok: value.status === 200, status: value.status, headers: new Headers(value.headers), json: async () => value.data };
    } };
    if (id === './war/WarReportSummary') return { WarReportSummary: () => null };
    return require(id);
  } });
  let tree: any;
  const render = () => { cursor = 0; tree = module.exports.default(); };
  const text = (node: any): string => typeof node === 'string' || typeof node === 'number' ? String(node) : React.isValidElement(node)
    ? React.Children.toArray((node.props as any).children).map(text).join(' ') : '';
  const nodes = (node: any): any[] => React.isValidElement(node) ? [node, ...React.Children.toArray((node.props as any).children).flatMap(nodes)] : [];
  render();
  return { async fetch() { const button = nodes(tree).find(node => node.type === 'button' && text(node).includes('Fetch Data')); assert.ok(button); await button.props.onClick(); render(); }, text: () => text(tree), requests };
}
const completed = { status: 200, data: { ok: true, inserted: 4, duplicates: 2 } };
const failed = { status: 429, headers: { 'Retry-After': '17' }, data: { ok: false, error: 'Request budget exhausted; retry later', partial: true,
  inserted: 1, duplicates: 3, failedRows: 0, resume: { from: 10, to: 100 } } };

test('revive failure retains completed attack counts and displays confirmed revive recovery/backoff', async () => {
  const h = fixture(completed, failed); await h.fetch();
  assert.deepEqual(h.requests, ['/api/war/fetch-attacks', '/api/war/fetch-revives']);
  assert.match(h.text(), /Attacks completed: 4 confirmed persisted, 2 duplicates/);
  assert.match(h.text(), /Revives incomplete: 1 confirmed persisted, 3 duplicates/);
  assert.match(h.text(), /Retry range: 10 to 100/); assert.match(h.text(), /Retry after 17 seconds/);
  assert.doesNotMatch(h.text(), /Data fetched|Error:.*attacks/i);
});
test('partial attack failure displays committed counts and never starts revives', async () => {
  const h = fixture(failed, completed); await h.fetch();
  assert.deepEqual(h.requests, ['/api/war/fetch-attacks']);
  assert.match(h.text(), /Attacks incomplete: 1 confirmed persisted, 3 duplicates/);
  assert.match(h.text(), /Retry range: 10 to 100/); assert.match(h.text(), /Retry after 17 seconds/);
});
test('unacknowledged revive response keeps successful attacks and does not fabricate persisted revive counts', async () => {
  const h = fixture(completed, new Error('Network interrupted')); await h.fetch();
  assert.match(h.text(), /Attacks completed: 4 confirmed persisted, 2 duplicates/);
  assert.match(h.text(), /Network interrupted/); assert.doesNotMatch(h.text(), /Revives.*0 confirmed persisted/);
});

test('failed database acknowledgement reports confirmed counts and an unconfirmed batch without claiming no commit', async () => {
  const uncertain = { status: 500, data: { ok: false, error: 'Database write failed', partial: false, inserted: 0, duplicates: 0,
    failedRows: 2, resume: { from: 1, to: 100 } } };
  const h = fixture(uncertain, completed); await h.fetch();
  assert.match(h.text(), /0 confirmed persisted/); assert.match(h.text(), /2 rows in the unconfirmed batch/);
  assert.match(h.text(), /reconcile unacknowledged writes/); assert.deepEqual(h.requests, ['/api/war/fetch-attacks']);
});

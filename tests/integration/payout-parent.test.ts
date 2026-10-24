import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import { setImmediate } from 'node:timers/promises';

const fixture = { meta: { ourFactionId: 55523, opposingFactionName: 'Fixture' }, attacks: { raw: [{ started: 1772328600 }] }, revives: { raw: [{ timestamp: 1772335800 }] } };

// Exercise actual event handlers and dependency reuse without a new DOM/test dependency.
function harness(base = '/') {
  const cells: any[] = [];
  const listeners = new Map<string,Set<(event:any)=>void>>();
  let cursor = 0;
  const requests: { endpoint: string; options?: RequestInit }[] = [];
  let result = 'victory';
  let warTimes = { start: 1772323200, end: 1772409599 };
  let savedData: any = fixture;
  let failLive = false;
  let canManageReports = true; let permissionFailure = false;
  let saveConflict = false;
  let holdSave = false;
  let releaseSave: (() => void) | null = null;
  let effects: (() => void)[] = [];
  const hooks = {
    useRef(value: any) { const index = cursor++; cells[index] ??= { current: value }; return cells[index]; },
    useState(initial: any) {
      const index = cursor++;
      cells[index] ??= { value: typeof initial === 'function' ? initial() : initial };
      return [cells[index].value, (next: any) => { cells[index].value = typeof next === 'function' ? next(cells[index].value) : next; }];
    },
    useCallback(fn: any, deps: any[]) {
      const index = cursor++;
      if (!cells[index] || deps.some((dep, i) => !Object.is(dep, cells[index].deps[i]))) cells[index] = { fn, deps };
      return cells[index].fn;
    },
    useEffect(effect: () => void, deps: any[]) {
      const index = cursor++;
      if (!cells[index] || deps.some((dep, i) => !Object.is(dep, cells[index].deps[i]))) {
        cells[index] = { deps }; effects.push(effect);
      }
    },
  };
  const source = readFileSync(new URL('../../src/components/WarReport.tsx', import.meta.url), 'utf8')
    .replaceAll('import.meta.env.BASE_URL', JSON.stringify(base));
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const module = { exports: {} as any };
  const localRequire = createRequire(new URL('../../src/components/WarReport.tsx', import.meta.url));
  vm.runInNewContext(compiled, { module, exports: module.exports, URLSearchParams, Date, console, window:{location:{search:''},addEventListener(name:string,listener:any){const set=listeners.get(name)??new Set();set.add(listener);listeners.set(name,set);},removeEventListener(name:string,listener:any){listeners.get(name)?.delete(listener);}}, confirm: () => true, require(id: string) {
    if (id === 'react') return hooks;
    // Loading is exercised with real React in tests/page-readiness/browser.mjs.
    if (id.endsWith('/use-page-ready')) return { usePageReady() {} };
    if (id === '../lib/client-session') return {getSessionSnapshot:()=>({status:'loading',user:null}),subscribeSession:()=>()=>{}};
    if (id === '../lib/api-client') return { apiFetch: async (endpoint: string, options?: RequestInit) => {
      requests.push({ endpoint, options });
      if (endpoint === '/api/users/me' && permissionFailure) return { ok: false, status: 503, json: async () => ({ error: 'Unavailable' }) };
      if (holdSave && endpoint === '/api/war/reports' && options?.method === 'POST')
        await new Promise<void>(resolve => { releaseSave = resolve; });
      const data = endpoint === '/api/users/me' ? { id: 714, factionId:55523, can_manage_reports: canManageReports, can_manage_payouts: canManageReports }
        : endpoint.includes('get-war-times') ? { ...warTimes, warResult: result }
        : endpoint.includes('/reports/') ? {...savedData,report:{id:decodeURIComponent(endpoint.split('/').at(-1)!),name:decodeURIComponent(endpoint.split('/').at(-1)!),revision:1,created_at:100,updated_at:100,archived_at:null}} : endpoint.includes('/report?') ? fixture
        : endpoint === '/api/war/reports' && !options?.method ? [{ name: 'A', created_at: 100 }, { name: 'B', created_at: 101 }] : { inserted: 0 };
      const conflict = saveConflict && endpoint === '/api/war/reports' && options?.method === 'POST';
      return { ok: !(failLive && endpoint.includes('/report?')) && !conflict, status: conflict ? 409 : 200, json: async () => data };
    } };
    if (id === './war/WarReportSummary') return { WarReportSummary: function WarReportSummary() { return null; } };
    return localRequire(id);
  } });
  let tree: any;
  function render() { cursor = 0; tree = module.exports.default(); }
  function nodes(node = tree): any[] {
    if (!React.isValidElement(node)) return [];
    return [node, ...React.Children.toArray((node.props as any).children).flatMap(child => nodes(child))];
  }
  function find(type: string, predicate: (props: any) => boolean) {
    const node = nodes().find(node => (node.type === type || node.type?.name === type) && predicate(node.props));
    assert.ok(node, `Missing ${type}`);
    return node.props;
  }
  const button = (label: string) => {
    if(['A','B'].includes(label)){const history=find('ReportHistory',()=>true);return {onClick:()=>history.onLoad({id:label,name:label})};}
    return find('button', props => JSON.stringify(props.children).includes(label));
  };
  const change = (type: string, value: string, index = 0) => {
    const inputs = nodes().filter(node => node.type === 'input' && node.props.type === type);
    assert.ok(inputs[index], `Missing input ${type}[${index}]`);
    inputs[index].props.onChange({ target: { value } }); render();
  };
  render();
  return { requests, render, find, button, change, setResult: (value: string) => { result = value; },
    setWarTimes: (value: typeof warTimes) => { warTimes = value; },
    setSavedData: (value: any) => { savedData = value; },
    failLiveLoad: () => { failLive = true; },
    failPermissions: (value: boolean) => { permissionFailure = value; },
    async permissionsChanged(){for(const listener of listeners.get('rosharan_session_changed')??[])listener({detail:{reason:'permissions'}});await setImmediate();render();},
    setCanManageReports: (value: boolean) => { canManageReports = value; },
    conflictOnSave: () => { saveConflict = true; },
    holdSave: () => { holdSave = true; },
    releaseSave: () => { releaseSave?.(); },
    exists: (type: string, label: string) => nodes().some(node => node.type === type && JSON.stringify(node.props.children).includes(label)),
    async runEffects() { const pending = effects; effects = []; pending.forEach(effect => effect()); await setImmediate(); render(); },
  };
}


const plan = (budget: number, paid = false, revision = 0) => ({ budget, remainder: 0, distribution: [{ memberId: 1, member: 'Fixture', shares: 1, amount: budget, enabled: true, paid, paymentRevision: revision }] });
async function parent() { const h = harness(); await h.runEffects(); return h; }
async function load(h: any, name: string, payout?: any) { h.setSavedData({ ...fixture, payout }); await h.button(name).onClick(); h.render(); }
const summary = (h: any) => h.find('WarReportSummary', (props: any) => Boolean(props.report));

test('parent cache retains accepted/confirmed payout and reload lock across Raw/Summary', async () => {
  const h = await parent(); await load(h, 'A'); const props = summary(h);
  assert.equal(typeof props.onPayoutChange, 'function'); assert.match(props.reportIdentity, /^714:55523:/);
  const acceptedOperation = props.onPayoutBegin({ reportIdentity: props.reportIdentity, reportName: 'A' });
  props.onPayoutChange({ operationId: acceptedOperation, reportIdentity: props.reportIdentity, reportName: 'A', payout: plan(10, true, 1), requiresReload: false }); h.render();
  h.button('Attack and revive details').onClick(); h.render(); h.button('Summary').onClick(); h.render();
  assert.equal(summary(h).report.payout.distribution[0].paid, true);
  const conflictOperation = summary(h).onPayoutBegin({ reportIdentity: props.reportIdentity, reportName: 'A' });
  summary(h).onPayoutChange({ operationId: conflictOperation, reportIdentity: props.reportIdentity, reportName: 'A', requiresReload: true }); h.render();
  h.button('Attack and revive details').onClick(); h.render(); h.button('Summary').onClick(); h.render();
  assert.equal(summary(h).payoutRequiresReload, true);
  await load(h, 'A', plan(10, true, 1)); assert.equal(summary(h).payoutRequiresReload, false);
});

test('late A mutation updates originating cache while functional guard preserves visible B', async () => {
  const h = await parent(); await load(h, 'A', plan(10)); const a = summary(h);
  assert.equal(typeof a.onPayoutChange, 'function');
  const operationId = a.onPayoutBegin({ reportIdentity: a.reportIdentity, reportName: 'A' });
  await load(h, 'B', plan(20));
  a.onPayoutChange({ operationId, reportIdentity: a.reportIdentity, reportName: 'A', payout: plan(10, true, 1), requiresReload: false }); h.render();
  assert.equal(summary(h).report.payout.budget, 20); assert.equal(summary(h).report.payout.distribution[0].paid, false);
  await load(h, 'A', plan(10, true, 1)); assert.equal(summary(h).report.payout.distribution[0].paid, true);
});

test('a stale success cannot clear a 409 reload lock or regress newer committed revisions', async () => {
  const h = await parent(); await load(h, 'A', plan(10)); const a = summary(h);
  assert.equal(typeof a.onPayoutChange, 'function');
  const oldOperation = a.onPayoutBegin({ reportIdentity: a.reportIdentity, reportName: 'A' });
  a.onPayoutChange({ operationId: oldOperation, reportIdentity: a.reportIdentity, reportName: 'A', payout: plan(10, true, 2), requiresReload: false }); h.render();
  const newerOperation = a.onPayoutBegin({ reportIdentity: a.reportIdentity, reportName: 'A' });
  a.onPayoutChange({ operationId: newerOperation, reportIdentity: a.reportIdentity, reportName: 'A', requiresReload: true }); h.render();
  a.onPayoutChange({ operationId: oldOperation, reportIdentity: a.reportIdentity, reportName: 'A', payout: plan(10, false, 1), requiresReload: false }); h.render();
  assert.equal(summary(h).payoutRequiresReload, true); assert.equal(summary(h).report.payout.distribution[0].paymentRevision, 2);
  assert.equal(summary(h).report.payout.distribution[0].paid, true);
});

test('permission failure clears loaded data and retry requires an explicit report reopen', async () => {
  const h = await parent(); await load(h, 'A', plan(10));
  const snapshot = summary(h).report;
  h.failPermissions(true); await h.permissionsChanged();
  assert.ok(h.button('Try again'));
  h.failPermissions(false); await h.button('Try again').onClick(); h.render();
  assert.equal(h.exists('h3', 'Report: A'), false);
  await load(h, 'A', plan(10));
  assert.deepEqual(JSON.parse(JSON.stringify(summary(h).report)), JSON.parse(JSON.stringify(snapshot))); assert.match(summary(h).reportIdentity, /^714:55523:/);
  assert.equal(summary(h).payoutRequiresReload, false);
});

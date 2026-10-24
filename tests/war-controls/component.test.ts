import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import { setImmediate } from 'node:timers/promises';

const fixture = { snapshotToken: 'trusted-fixture-token', snapshotId:'fixture-snapshot', meta: { ourFactionId:55523, opposingFactionName: 'Fixture' }, attacks: { raw: [{ started: 1772328600 }] }, revives: { raw: [{ timestamp: 1772335800 }] } };

// Exercise actual event handlers and dependency reuse without a new DOM/test dependency.
function harness(base = '/') {
  const cells: any[] = [];
  let cursor = 0;
  const requests: { endpoint: string; options?: RequestInit }[] = [];
  let result = 'victory';
  let warTimes = { start: 1772323200, end: 1772409599 };
  let savedData: any = fixture;
  let failLive = false;
  let canManageReports = true;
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
  vm.runInNewContext(compiled, { module, exports: module.exports, URLSearchParams, Date, console, window: {location:{search:''}}, confirm: () => true, require(id: string) {
    if (id === 'react') return hooks;
    // Loading is exercised with real React in tests/page-readiness/browser.mjs.
    if (id.endsWith('/use-page-ready')) return { usePageReady() {} };
      if(id.endsWith('/client-session'))return {getSessionSnapshot:()=>({status:'loading',user:null}),subscribeSession:()=>()=>{}};
    if (id === '../lib/api-client') return { apiFetch: async (endpoint: string, options?: RequestInit) => {
      requests.push({ endpoint, options });
      if (holdSave && endpoint === '/api/war/reports' && options?.method === 'POST')
        await new Promise<void>(resolve => { releaseSave = resolve; });
      const data = endpoint === '/api/users/me' ? { id: 714, factionId: 55523, can_manage_reports: canManageReports, can_manage_payouts: canManageReports }
        : endpoint.includes('get-war-times') ? { ...warTimes, warResult: result }
        : endpoint.includes('/reports/') ? {...savedData, report:{trust:'server-generated',id:'saved-fixture',name:endpoint.includes('/reports/id/')?'Saved fixture':decodeURIComponent(endpoint.split('/').at(-1)!),revision:1,created_at:100,updated_at:100,archived_at:null}} : endpoint.includes('/report?') ? fixture
        : endpoint === '/api/war/reports' && !options?.method ? [{ name: 'Saved fixture', created_at: 100 }] : { inserted: 0 };
      const conflict = saveConflict && endpoint === '/api/war/reports' && options?.method === 'POST';
      return { ok: !(failLive && endpoint.includes('/report?')) && !conflict, status: conflict ? 409 : 200, json: async () => data };
    } };
    if (id === './war/WarReportSummary') return { WarReportSummary: () => null };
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
    if (label === 'Get war data') { const props=find('ImportJobsPanel',()=>true); return {disabled:props.disabled,onClick:()=>props.resolveSource().catch(()=>{})}; }
    if (label === 'Saved fixture') { const props=find('ReportHistory',()=>true); return {disabled:props.disabled,onClick:()=>props.onLoad({id:'saved-fixture',name:'Saved fixture'})}; }
    const text=(value:any):string=>Array.isArray(value)?value.map(text).join(''):React.isValidElement(value)?text((value.props as any).children):String(value??'');
    return find('button', props => text(props.children).includes(label));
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
    setCanManageReports: (value: boolean) => { canManageReports = value; },
    conflictOnSave: () => { saveConflict = true; },
    holdSave: () => { holdSave = true; },
    releaseSave: () => { releaseSave?.(); },
    exists: (type: string, label: string) => nodes().some(node => (node.type === type || node.type?.name === type) && String(JSON.stringify(node.props.children) ?? '').includes(label)),
    async runEffects() { const pending = effects; effects = []; pending.forEach(effect => effect()); await setImmediate(); render(); },
  };
}

async function adminHarness(base = '/') {
  const h = harness(base); await h.runEffects(); h.requests.length = 0; return h;
}

test('invalid manual date is rejected before load/fetch requests', async () => {
  const h = await adminHarness();
  h.change('date', '');
  await h.button('View report').onClick();
  await h.button('Get war data').onClick();
  assert.equal(h.requests.length, 0);
});

test('load does not migrate and Accolades stays within normalized base and loaded range', async () => {
  const h = await adminHarness('/rosharan-palanaeum/');
  await h.button('View report').onClick(); h.render();
  assert.ok(!h.requests.some(request => request.endpoint.includes('init-db')));
  const href = h.find('a', () => true).href;
  assert.ok(href.startsWith('/rosharan-palanaeum/war/accolades?'));
  h.change('date', '2026-01-01');
  assert.equal(h.find('a', () => true).href, href);
});

test('fetch-only outcome preserves snapshot; authoritative reload refreshes the save callback', async () => {
  const h = await adminHarness();
  const warInput = h.find('input', props => props.placeholder === 'e.g. 46631');
  warInput.onChange({ target: { value: '46631' } }); h.render();
  await h.button('View report').onClick(); h.render();
  h.find('input', props => props.placeholder === 'Report Name...').onChange({ target: { value: 'Fixture save' } }); h.render();
  h.setResult('defeat');
  await h.button('Get war data').onClick(); h.render();
  assert.ok(h.find('p', props=>String(props.children).includes('TCT')).children.includes('· victory'));
  await h.button('View report').onClick(); h.render();
  h.find('input', props=>props.placeholder==='Report Name...').onChange({target:{value:'Fixture save'}}); h.render();
  await h.button('Save report').onClick();
  const saved = h.requests.find(request => request.options?.method === 'POST' && request.endpoint === '/api/war/reports');
  assert.ok(saved);
  assert.equal(JSON.parse(saved.options!.body as string).warResult, 'defeat');
  const data = JSON.parse(saved.options!.body as string).data;
  assert.equal(data, undefined, 'client metrics are never submitted as trusted snapshots');
  assert.equal(JSON.parse(saved.options!.body as string).snapshotToken, 'trusted-fixture-token');
  assert.equal(JSON.parse(saved.options!.body as string).operation, 'create');
  assert.ok(!h.requests.some(request => request.endpoint.includes('init-db')));
});

test('empty time, reversed and excessive manual ranges block requests and show inline errors', async () => {
  for (const configure of [
    (h: ReturnType<typeof harness>) => h.change('time', ''),
    (h: ReturnType<typeof harness>) => { h.change('date', '2026-03-09'); h.change('date', '2026-03-08', 1); },
    (h: ReturnType<typeof harness>) => { h.change('date', '2026-01-01'); h.change('date', '2026-03-08', 1); },
  ]) {
    const h = await adminHarness(); configure(h);
    assert.equal(h.button('View report').disabled, true);
    assert.ok(h.find('p', props => props.id === 'war-controls-range-error').children);
    await h.button('View report').onClick(); await h.button('Get war data').onClick();
    assert.equal(h.requests.length, 0);
  }
});

test('invalid War ID never makes a request and invalid resolved war ranges never import/load', async () => {
  for (const value of ['-1', '1.5', '123abc', '0', '9007199254740992']) {
    const h = await adminHarness(); h.find('input', props => props.placeholder === 'e.g. 46631').onChange({ target: { value } }); h.render();
    await h.button('View report').onClick(); assert.equal(h.requests.length, 0);
  }
  for (const [start, end] of [[0, 200], [200, 100], [NaN, 200], [100, 100 + 32 * 86400]]) {
    const h = await adminHarness(); h.setWarTimes({ start, end });
    h.find('input', props => props.placeholder === 'e.g. 46631').onChange({ target: { value: '46631' } }); h.render();
    await h.button('Get war data').onClick();
    assert.equal(h.requests.length, 1); assert.match(h.requests[0].endpoint, /get-war-times/);
  }
});

test('fetching another source cannot replace loaded report outcome/navigation', async () => {
  const h = await adminHarness();
  h.find('input', props => props.placeholder === 'e.g. 46631').onChange({ target: { value: '46631' } }); h.render();
  await h.button('View report').onClick(); h.render();
  const href = h.find('a', () => true).href;
  h.find('input', props => props.placeholder === 'e.g. 46631').onChange({ target: { value: '46632' } }); h.render();
  h.setResult('defeat'); await h.button('Get war data').onClick(); h.render();
  assert.equal(h.find('a', () => true).href, href);
});

test('saved client context restores UTC inputs/outcome and preserves named navigation after failed live load', async () => {
  const h = await adminHarness('/rosharan-palanaeum/');
  const source = { version: 1, from: 1772323200, to: 1772409599, warId: '46631', warResult: 'defeat' };
  h.setSavedData({ ...fixture, warControlsSource: source });
  await h.runEffects();
  await h.button('Saved fixture').onClick(); h.render();
  assert.equal(h.find('input', props => props.id === 'war-controls-start-date').value, '2026-03-01');
  assert.equal(h.find('input', props => props.id === 'war-controls-war-id').value, '46631');
  assert.equal(h.find('a', () => true).href, '/rosharan-palanaeum/war/accolades?reportId=saved-fixture&revision=1');
  assert.ok(h.find('p', props => String(props.children).includes('TCT')).children.includes('· defeat'));
  h.failLiveLoad(); await h.button('View report').onClick(); h.render();
  assert.equal(h.find('a', () => true).href, '/rosharan-palanaeum/war/accolades?reportId=saved-fixture&revision=1');
});

test('legacy saved reports clearly mark missing provenance and use named navigation', async () => {
  const h = await adminHarness();
  await h.button('Saved fixture').onClick(); h.render();
  assert.equal(h.find('a', () => true).href, '/war/accolades?reportId=saved-fixture&revision=1');
  assert.match(h.find('p', props => String(props.children).includes('Dates were not saved')).children, /not saved/);
});

test('raw pages use the loaded range independently of later form edits', async () => {
  const h = await adminHarness(); await h.button('View report').onClick(); h.render();
  await h.button('Attack and revive details').onClick(); h.render();
  const source=h.find('RawEventsPanel',()=>true).source;
  h.change('date','2026-01-01');
  assert.deepEqual(h.find('RawEventsPanel',()=>true).source,source);
  assert.equal(h.find('button',props=>props.children==='Attack and revive details')['aria-pressed'],true);
});

test('report mutation controls require verified capability and members use saved history', async () => {
  const h = harness();
  assert.equal(h.exists('RawDataDangerZone', ''), false);
  h.setCanManageReports(false); await h.runEffects();
  assert.equal(h.exists('RawDataDangerZone', ''), false);
  assert.equal(h.exists('button', '✕'), false);
  assert.equal(h.exists('button', 'View report'), false);
  assert.equal(h.exists('button', 'Save report'), false);
  assert.equal(h.exists('ImportJobsPanel', ''), false);
  assert.ok(h.find('ReportHistory',()=>true));
});

test('duplicate report name gives rename guidance without overwriting snapshot', async () => {
  const h = await adminHarness(); await h.button('View report').onClick(); h.render();
  h.find('input', props => props.placeholder === 'Report Name...').onChange({ target: { value: 'Duplicate name' } }); h.render();
  h.conflictOnSave(); await h.button('Save report').onClick(); h.render();
  assert.ok(h.find('div', props => props.role==='status' && String(props.children).includes('This report name is already in use')).children.includes('another name'));
  assert.ok(!h.requests.some(request => request.options?.body && JSON.parse(request.options.body as string).overwrite));
  assert.ok(h.exists('button', 'Save report'));
});

test('an in-flight save locks source-changing actions until completion', async () => {
  const h = await adminHarness(); await h.button('View report').onClick(); h.render();
  h.find('input', props => props.placeholder === 'Report Name...').onChange({ target: { value: 'Save race fixture' } }); h.render();
  h.holdSave(); const pending = h.button('Save report').onClick(); h.render();
  try {
    assert.equal(h.button('View report').disabled, true);
    assert.equal(h.button('Get war data').disabled, true);
    assert.equal(h.button('Today (TCT)').disabled, true);
    assert.equal(h.find('input', props => props.id === 'war-controls-war-id').disabled, true);
  } finally { h.releaseSave(); await pending; }
});


test('redacted conflict responses resolve exact saved identity before offering revision-checked replacement',async()=>{
 const h=await adminHarness();await h.button('View report').onClick();h.render();
 h.find('input',props=>props.placeholder==='Report Name...').onChange({target:{value:'Duplicate/name'}});h.render();
 h.conflictOnSave();await h.button('Save report').onClick();h.render();
 assert.equal(h.button('Replace report').disabled,false);
 assert.ok(h.requests.some(request=>request.endpoint==='/api/war/reports/Duplicate%2Fname'));
});

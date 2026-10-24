import { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import { setImmediate } from 'node:timers/promises';

// The actual parent, summary and panel handlers run together. Only HTTP and
// unrelated charts/tables are replaced; keyed mounts, effects and cleanup are
// modeled explicitly so view/report changes really discard child hook state.
export function harness(options: {importOnly?:boolean; resolveSource?:()=>Promise<any>; canManage?:boolean; search?:string} = {}) {
  const root = resolve(options.importOnly?'src/components/war/ImportJobsPanel.tsx':'src/components/WarReport.tsx');
  let canManage=options.canManage ?? true;
  let mounted=true;
  let holdParentUpdater=false;
  let releaseParentUpdater:(()=>void)|undefined;
  let importJob:any=null;
  let importFailure=false;
  let archiveJSONFailure=false;
  let conflictReport:any;
  let savedFailure=false;
  const busy:boolean[]=[];
  const listeners = new Map<string, Set<(event:any)=>void>>();
  let actor = {id:12345,factionId:55523};
  const holds = new Map<string, {promise:Promise<void>; release:()=>void}>();
  const http: any[] = [];
  const navigations: string[] = [];
  const sessionObservers=new Set<()=>void>();
  let sessionSnapshot:any={status:"loading",user:null};
  let warResult = 'victory';
  const contexts = new Map<string, any>();
  const modules = new Map<string, any>();
  let current: any, dirty = false, tree: any, nextId = 0;
  const frames: any[] = [];
  let holdAfterCommit = false;
  let refused = false, refusalStatus = 400;
  let heldReport: string | undefined, releaseReport: (() => void) | undefined;
  let summaryProps: any, historyProps: any;
  let permissionsUnavailable=false;
  let permissionStatus=503;
  let hold: string | undefined, release: (() => void) | undefined;
  let conflict = false;
  let failure: '500' | 'network' | undefined, committed = true;
  const requests: any[] = [];
  const row = (amount: number, paid = false) => ({ memberId: 1, member: 'Same member', shares: 1, amount, enabled: true, paid, paymentRevision: paid ? 1 : 0 });
  const plan = (amount: number, paid = false) => ({ version: 1, budget: amount, remainder: 0, distribution: [row(amount, paid)] });
  const reports: any = Object.fromEntries(['A', 'B'].map((name, i) => [name, {
    meta: { ourFactionId: 55523 }, attacks: { members: [{ attackerId: 1, member: 'Same member', effectiveShares: 1 }], raw: [] }, revives: { members: [], raw: [] }, payout: plan(i ? 20 : 10),
  }]));
  const hooks = {
    useId() { const i=current.cursor++; current.cells[i] ??= {value:`fixture-id-${++nextId}`}; return current.cells[i].value; },
    useState(initial: any) {
      const ctx = current, i = ctx.cursor++;
      ctx.cells[i] ??= { value: typeof initial === 'function' ? initial() : initial };
      return [ctx.cells[i].value, (value: any) => {
        const apply = () => {
          const next = typeof value === 'function' ? value(ctx.cells[i].value) : value;
          if (!Object.is(next, ctx.cells[i].value)) { ctx.cells[i].value = next; dirty = true; }
        };
        if (holdParentUpdater && ctx.name === 'WarReport' && typeof value === 'function') {
          holdParentUpdater=false; releaseParentUpdater=apply; return;
        }
        apply();
      }];
    },
    useRef(value: any) { const i = current.cursor++; current.cells[i] ??= { current: value }; return current.cells[i]; },
    useCallback(fn: any, deps: any[]) {
      const i = current.cursor++;
      if (!current.cells[i] || deps.some((dep, j) => !Object.is(dep, current.cells[i].deps[j]))) current.cells[i] = { fn, deps };
      return current.cells[i].fn;
    },
    useMemo(fn: any, deps: any[]) {
      const i = current.cursor++;
      if (!current.cells[i] || deps.some((dep, j) => !Object.is(dep, current.cells[i].deps[j]))) current.cells[i] = { value: fn(), deps };
      return current.cells[i].value;
    },
    useEffect(fn: any, deps: any[]) {
      const ctx = current, i = ctx.cursor++;
      if (!ctx.cells[i] || deps.some((dep, j) => !Object.is(dep, ctx.cells[i].deps[j]))) {
        const old = ctx.cells[i]; ctx.cells[i] = { deps };
        ctx.effects.push(() => { old?.cleanup?.(); ctx.cells[i].cleanup = fn(); });
      }
    },
  };
  async function apiFetch(endpoint: string, options?: RequestInit) {
    http.push({endpoint,options,actor:{...actor}});
    const response = await respond(endpoint,options);
    const key = `${options?.method??'GET'} ${endpoint}`;
    if(options?.method==='PATCH'&&archiveJSONFailure)return {ok:true,status:200,headers:response.headers,json:async()=>{throw new TypeError('Synthetic archive response lost');}};
    const wait = holds.get(key);
    if (wait) return {ok:response.ok,status:response.status,headers:response.headers,json:async()=>{await wait.promise;return response.json();}};
    return response;
  }
  async function respond(endpoint: string, options?: RequestInit) {
    if (endpoint === '/api/users/me') return permissionsUnavailable ? Response.json({error:'Unavailable'},{status:permissionStatus}) : Response.json({ ...actor, can_manage_reports: canManage, can_manage_payouts: canManage });
    if (endpoint.includes('/get-war-times?')) return Response.json({start:1772323200,end:1772409599,warResult});
    if(endpoint.startsWith('/api/war/report?')) return Response.json({...reports.A,snapshotToken:`token-${warResult}`,snapshotId:`snapshot-${warResult}`,warResult,provenance:{version:1,from:1772323200,to:1772409599,warId:'46631',factionId:actor.factionId,outcome:warResult}});
    if(endpoint.startsWith('/api/war/import-jobs')&&options?.method==='POST'&&importFailure)return Response.json({error:'Import outcome is unconfirmed. Reconnect before retrying.'},{status:503});
    if (endpoint.startsWith('/api/war/import-jobs')) return Response.json({ok:true,jobs:importJob?[importJob]:[],job:importJob});
    if (endpoint==='/api/war/reports' && options?.method==='POST') return conflictReport ? Response.json({error:'Conflict',existing:conflictReport},{status:409}) : Response.json({id:'A',revision:1});
    if (endpoint.startsWith('/api/war/reports?')) return Response.json(['A','B'].map((name,i)=>({id:name,name,revision:1,created_at:i+1,updated_at:i+1,archived_at:null,war_result:'unknown',trust:reports[name].trust??'server-generated'})));
    if (endpoint.startsWith('/api/war/reports/') && options?.method==='PATCH') {
      const name=decodeURIComponent(endpoint.split('/').at(-1)!);
      const body=JSON.parse(String(options.body));
      reports[name].archived_at=body.operation==='archive'?100:null;
      return Response.json({ok:true,id:name,name,revision:2,archived_at:reports[name].archived_at});
    }
    if (endpoint.startsWith('/api/war/reports/')) {
      if (savedFailure) return Response.json({error:'Synthetic saved report unavailable'},{status:503});
      const name = decodeURIComponent(endpoint.split('?')[0].split('/').at(-1)!);
      const response = Response.json({...reports[name],report:{id:name,name,revision:1,created_at:1,updated_at:1,archived_at:reports[name].archived_at??null,trust:reports[name].trust??'server-generated'}});
      if (heldReport === name) await new Promise<void>(done => { releaseReport = done; });
      return response;
    }
    if (endpoint === '/api/war/clear') return Response.json(JSON.parse(String(options?.body)).action === 'preview'
      ? {scope:{factionId:actor.factionId,from:100,to:200},counts:{attacks:2,revives:1},confirmation:'synthetic-preview'}
      : {removed:{attacks:2,revives:1}});
    if (endpoint === '/api/war/payouts') {
      const body = JSON.parse(String(options?.body)); requests.push(body);
      if (body.name === 'A' && hold === body.action && !holdAfterCommit) await new Promise<void>(done => { release = done; });
      if (refused) return Response.json({ error: 'Invalid draft.' }, { status: refusalStatus });
      if (conflict) return Response.json({ error: 'Payment status changed. Reload.' }, { status: 409 });
      const amount = body.action === 'accept' ? body.budget : reports[body.name].payout.budget;
      const payout = plan(amount, body.action === 'confirm');
      payout.distribution[0].paymentRevision = body.action === 'accept' ? 0 : reports[body.name].payout.distribution[0].paymentRevision + 1;
      if (!failure || committed) reports[body.name].payout = payout;
      if (body.name === 'A' && hold === body.action && holdAfterCommit) await new Promise<void>(done => { release = done; });
      if (failure === '500') return Response.json({ error: 'Payout could not be saved. Retry or reload the report.' }, { status: 500 });
      if (failure === 'network') throw new TypeError('Connection lost after commit');
      return Response.json({ ok: true, payout });
    }
    throw new Error(`Unexpected HTTP ${endpoint}`);
  }
  function load(path: string): any {
    if (modules.has(path)) return modules.get(path);
    const module = { exports: {} as any }; modules.set(path, module.exports);
    const sourcePath = path === root ? process.env.PAYOUT_PARENT_SOURCE || path : path.endsWith('/PayoutPanel.tsx') ? process.env.PAYOUT_PANEL_SOURCE || path : path;
    const source = readFileSync(sourcePath, 'utf8').replaceAll('import.meta.env.BASE_URL', "'/'");
    const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
    const nativeRequire = createRequire(path);
    vm.runInNewContext(compiled, { module, exports: module.exports, console, Date, URLSearchParams, AbortController, setTimeout, clearTimeout, confirm: () => true, window: { location: { search:options.search??'',reload() {} }, addEventListener(name:string,listener:any){const set=listeners.get(name)??new Set();set.add(listener);listeners.set(name,set);},removeEventListener(name:string,listener:any){listeners.get(name)?.delete(listener);} }, require(id: string) {
      if (id.endsWith('/report-navigation')) return {navigateWarSection:(id:string)=>{navigations.push(id);return true;}};
      if (id === 'react') return { ...React, ...hooks };
      if (id.endsWith('/api-client')) return { apiFetch };
      if(id.endsWith('/client-session'))return {getSessionSnapshot:()=>sessionSnapshot,subscribeSession:(listener:()=>void)=>{sessionObservers.add(listener);return ()=>sessionObservers.delete(listener);}};
      if (/\/(KpiTile|DeviationChart|AttacksTable|RevivesTable|LossesChart|ReportCharts)$/.test(id)) return { default: () => null, [id.split('/').at(-1)!]: () => null };
      if (id.startsWith('.')) {
        const bases = [resolve(dirname(path), id), resolve(dirname(sourcePath), id)];
        const file = bases.flatMap(base => ['.tsx', '.ts'].map(ext => base + ext)).find(existsSync);
        if (file) return load(file);
      }
      return nativeRequire(id);
    } });
    modules.set(path, module.exports); return module.exports;
  }
  const Parent = options.importOnly?load(root).ImportJobsPanel:load(root).default;
  function render() {
    let rounds = 0;
    do {
      dirty = false; const seen = new Set<string>();
      function walk(node: any, path: string): any {
        if (Array.isArray(node)) return node.map((child, i) => walk(child, `${path}/${child?.key ?? i}`));
        if (!React.isValidElement(node)) return node;
        const props: any = node.props;
        if (typeof node.type === 'function') {
          if (node.type.name === 'WarReportSummary') summaryProps = props;
          if (node.type.name === 'ReportHistory') historyProps = props;
          const key = `${path}:${node.type.name}:${node.key ?? ''}`;
          seen.add(key); const ctx = contexts.get(key) ?? { name: node.type.name, cells: [], effects: [] }; contexts.set(key, ctx);
          current = ctx; ctx.cursor = 0;
          return walk((node.type as any)(props), key);
        }
        return { type: node.type, props: { ...props, children: walk(props.children, path + '/children') } };
      }
      tree = walk(mounted?React.createElement(Parent,options.importOnly?{identityKey:`${actor.id}:${actor.factionId}`,isIdentityCurrent:(key:string)=>key===`${actor.id}:${actor.factionId}`,resolveSource:options.resolveSource??(async()=>({from:100,to:200})),disabled:false,onBusyChange:(value:boolean)=>{busy.push(value);}}:null):null, 'root');
      frames.push(tree);
      for (const [key, ctx] of contexts) if (!seen.has(key)) { ctx.cells.forEach((cell: any) => cell?.cleanup?.()); contexts.delete(key); }
      for (const ctx of contexts.values()) { const effects = ctx.effects.splice(0); effects.forEach((fn: any) => fn()); }
      assert.ok(++rounds < 25, 'render converges');
    } while (dirty);
  }
  function nodes(node: any): any[] { return Array.isArray(node) ? node.flatMap(child => nodes(child)) : node?.props ? [node, ...nodes(node.props.children)] : []; }
  const text = (node: any): string => Array.isArray(node) ? node.map(text).join('') : node?.props ? text(node.props.children) : typeof node === 'string' || typeof node === 'number' ? String(node) : '';
  function find(type: string, predicate: (node: any) => boolean) { const node = nodes(tree).find(node => node.type === type && predicate(node)); assert.ok(node, `Missing ${type}`); return node.props; }
  const button = (label: string) => find('button', node => text(node).replace(/^[^A-Za-z]+/u,'').toLowerCase() === label.replace(/^[^A-Za-z]+/u,'').toLowerCase());
  async function flush() { await setImmediate(); render(); await setImmediate(); render(); }
  render();
  after(()=>{mounted=false;render();});
  return { reports, requests, http, busy, render, navigations,
    capability(value:boolean){canManage=value;},
    unmount(){mounted=false;render();},
    holdNextParentUpdater(){holdParentUpdater=true;},
    releaseParentUpdater(){assert.ok(releaseParentUpdater,'a parent functional update was queued');releaseParentUpdater();releaseParentUpdater=undefined;render();},
    job(value:any){importJob=value;},
    failImport(){importFailure=true;},
    failArchiveJSON(){archiveJSONFailure=true;},
    saveConflict(value:any){conflictReport=value;},
    failSaved(value:boolean){savedFailure=value;}, flush, button, find,
    actor(id:number,factionId:number){actor={id,factionId};},
    publishSession(){sessionSnapshot={status:"authenticated",user:{...actor,can_manage_reports:canManage,can_manage_payouts:canManage}};for(const observer of [...sessionObservers])observer();render();},
    outcome(value:string){warResult=value;},
    name(value:string){find('input',node=>node.props.placeholder==='Report Name...').onChange({target:{value}});render();},
    holdJSON(key:string){let release!:()=>void;const promise=new Promise<void>(done=>{release=done;});holds.set(key,{promise,release});return ()=>{holds.delete(key);release();};}, clearFrames: () => { frames.length = 0; },
    frameLinks: () => frames.flatMap(frame => nodes(frame).filter(node => node.type === 'a' && text(node) === 'Open payment').map(node => node.props)), summary: () => summaryProps, text: () => text(tree),
    links: () => nodes(tree).filter(node => node.type === 'a' && text(node) === 'Open payment').map(node => node.props),
    async openRevision(name:string,revision:number) {const pending=historyProps.onLoad({id:name},revision);render();await pending;await flush();},
    async click(label: string) { const pending = button(label).onClick(); render(); await pending; await flush(); },
    hold(action: string, afterCommit = false) { hold = action; holdAfterCommit = afterCommit; }, release() { hold = undefined; release?.(); }, conflict() { conflict = true; },
    fail(mode: '500' | 'network', commit = true) { failure = mode; committed = commit; }, recover() { failure = undefined; refused = false; conflict = false; },
    refuse(status = 400) { refused = true; refusalStatus = status; },
    permissionsUnavailable(value:boolean,status=503){permissionsUnavailable=value;permissionStatus=status;}, sessionChange(reason:string){for(const listener of listeners.get('rosharan_session_changed')??[])listener({detail:{reason}});render();},
    focus(renderNow=true){for(const listener of listeners.get('focus')??[])listener({});if(renderNow)render();},
    sessionFailure(status='anonymous'){sessionSnapshot={status,user:null};for(const observer of [...sessionObservers])observer();render();},
    holdReport(name: string) { heldReport = name; }, releaseReport() { heldReport = undefined; releaseReport?.(); },
    draft() { delete reports.A.payout; }, paid() { reports.A.payout = plan(10, true); },
    input(id: string, value: string) { find('input', node => node.props.id === id).onChange({ target: { value } }); render(); },
    amount(value: string) { find('input', node => node.props['aria-label']?.startsWith('Base pay for ')).onChange({ target: { value } }); render(); },
    budget(value: string) { find('input', node => node.props.placeholder === '0').onChange({ target: { value } }); render(); },
  };
}

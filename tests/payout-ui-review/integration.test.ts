import test from 'node:test';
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
function harness() {
  const root = resolve('src/components/WarReport.tsx');
  const contexts = new Map<string, any>();
  const modules = new Map<string, any>();
  let current: any, dirty = false, tree: any, nextId = 0;
  const frames: any[] = [];
  let holdAfterCommit = false;
  let refused = false, refusalStatus = 400;
  let heldReport: string | undefined, releaseReport: (() => void) | undefined;
  let summaryProps: any, historyProps: any;
  let permissionsUnavailable=false; const sessionListeners=new Set<(event:any)=>void>();
  let hold: string | undefined, release: (() => void) | undefined;
  let conflict = false;
  let failure: '500' | 'network' | undefined, committed = true;
  const requests: any[] = [];
  const savedIds: Record<string,string> = { A: '11111111-1111-4111-8111-111111111111', B: '22222222-2222-4222-8222-222222222222' };
  const reportRevisions: Record<string,number> = { A: 1, B: 1 };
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
        const next = typeof value === 'function' ? value(ctx.cells[i].value) : value;
        if (!Object.is(next, ctx.cells[i].value)) { ctx.cells[i].value = next; dirty = true; }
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
    if (endpoint === '/api/users/me') return permissionsUnavailable ? Response.json({error:'Unavailable'},{status:503}) : Response.json({ id: 12345, factionId: 55523, can_manage_reports: true, can_manage_payouts: true });
    if (endpoint.startsWith('/api/war/import-jobs')) return Response.json({ok:true,jobs:[]});
    if (endpoint.startsWith('/api/war/reports?')) return Response.json(['A','B'].map((name,i)=>({id:savedIds[name],name,revision:reportRevisions[name],created_at:i+1,updated_at:i+1,archived_at:null,war_result:'unknown'})));
    if (endpoint.startsWith('/api/war/reports/')) {
      const id = decodeURIComponent(endpoint.split('?')[0].split('/').at(-1)!);
      const name = Object.keys(savedIds).find(name=>savedIds[name]===id) ?? id;
      const response = Response.json({...reports[name],report:{id:savedIds[name],name,revision:reportRevisions[name],created_at:1,updated_at:1,archived_at:reports[name].archived_at??null}});
      if (heldReport === name) await new Promise<void>(done => { releaseReport = done; });
      return response;
    }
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
    vm.runInNewContext(compiled, { module, exports: module.exports, console, Date, URLSearchParams, AbortController, setTimeout, clearTimeout, confirm: () => true, window: { location: { reload() {} }, addEventListener(name:string,listener:any){if(name==='rosharan_session_changed')sessionListeners.add(listener);},removeEventListener(_name:string,listener:any){sessionListeners.delete(listener);} }, require(id: string) {
      if (id === 'react') return { ...React, ...hooks };
      if(id.endsWith('/client-session'))return {getSessionSnapshot:()=>({status:'loading',user:null}),subscribeSession:()=>()=>{}};
      if (id.endsWith('/api-client')) return { apiFetch };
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
  const Parent = load(root).default;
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
          seen.add(key); const ctx = contexts.get(key) ?? { cells: [], effects: [] }; contexts.set(key, ctx);
          current = ctx; ctx.cursor = 0;
          return walk((node.type as any)(props), key);
        }
        return { type: node.type, props: { ...props, children: walk(props.children, path + '/children') } };
      }
      tree = walk(React.createElement(Parent), 'root');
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
  return { reports, requests, savedIds, reportRevisions, render, flush, button, find, clearFrames: () => { frames.length = 0; },
    frameLinks: () => frames.flatMap(frame => nodes(frame).filter(node => node.type === 'a' && text(node) === 'Open payment').map(node => node.props)), summary: () => summaryProps, text: () => text(tree),
    links: () => nodes(tree).filter(node => node.type === 'a' && text(node) === 'Open payment').map(node => node.props),
    async openRevision(name:string,revision:number) {const pending=historyProps.onLoad({id:savedIds[name]},revision);render();await pending;await flush();},
    async click(label: string) { const pending = button(label).onClick(); render(); await pending; await flush(); },
    hold(action: string, afterCommit = false) { hold = action; holdAfterCommit = afterCommit; }, release() { hold = undefined; release?.(); }, conflict() { conflict = true; },
    fail(mode: '500' | 'network', commit = true) { failure = mode; committed = commit; }, recover() { failure = undefined; refused = false; conflict = false; },
    refuse(status = 400) { refused = true; refusalStatus = status; },
    permissionsUnavailable(value:boolean){permissionsUnavailable=value;}, sessionChange(reason:string){for(const listener of [...sessionListeners])listener({detail:{reason}});render();},
    holdReport(name: string) { heldReport = name; }, releaseReport() { heldReport = undefined; releaseReport?.(); },
    draft() { delete reports.A.payout; }, paid() { reports.A.payout = plan(10, true); },
    input(id: string, value: string) { find('input', node => node.props.id === id).onChange({ target: { value } }); render(); },
    amount(value: string) { find('input', node => node.props['aria-label']?.startsWith('Base pay for ')).onChange({ target: { value } }); render(); },
    budget(value: string) { find('input', node => node.props.placeholder === '0').onChange({ target: { value } }); render(); },
  };
}

test('real Raw/Summary flow retains accepted plan freeze and confirmed/corrected state', async () => {
  const h = harness(); h.draft(); await h.flush(); await h.click('A'); h.budget('10'); await h.click('🔄 Reset amounts'); await h.click('✅ Save payouts');
  await h.click('Attack and revive details'); await h.click('Summary');
  assert.equal(h.find('input', node => node.props.placeholder === '0').disabled, true, 'accepted allocation stays frozen');
  assert.ok(h.links().every(link => link.href?.includes('money=10')));
  // Opening a link itself has no mutation handler; only explicit confirmation writes.
  assert.ok(h.links().every(link => !link.onClick));
  await h.click('Confirm paid'); await h.click('Attack and revive details'); await h.click('Summary');
  assert.equal(h.links().length, 0);
  await h.click('Correct status'); h.input('payout-correction-reason', 'Transfer was reversed'); await h.click('Mark as unpaid');
  await h.click('Attack and revive details'); await h.click('Summary'); assert.equal(h.links().length, 2);
});

test('confirmed recipient never regains a payment link after the actual parent view switch', async () => {
  const h = harness(); await h.flush(); await h.click('A'); await h.click('Confirm paid');
  assert.equal(h.links().length, 0);
  await h.click('Attack and revive details'); await h.click('Summary'); assert.equal(h.links().length, 0);
});

test('confirmation finishing while Summary is unmounted updates the retained parent report', async () => {
  const h = harness(); await h.flush(); await h.click('A'); h.hold('confirm');
  const pending = h.button('Confirm paid').onClick(); h.render(); await h.flush(); await h.click('Attack and revive details');
  h.release(); await pending; await h.flush(); await h.click('Summary'); assert.equal(h.links().length, 0);
});

for (const action of ['accept', 'confirm', 'correct']) test(`held A ${action} never changes B and survives a later A remount`, async () => {
  const h = harness(); if (action === 'accept') h.draft(); if (action === 'correct') h.paid();
  await h.flush(); await h.click('A');
  if (action === 'accept') { h.budget('10'); await h.click('🔄 Reset amounts'); }
  if (action === 'correct') { await h.click('Correct status'); h.input('payout-correction-reason', 'Reversed'); }
  h.hold(action);
  const pending = h.button(action === 'accept' ? '✅ Save payouts' : action === 'confirm' ? 'Confirm paid' : 'Mark as unpaid').onClick();
  h.render(); await h.flush(); await h.click('B'); h.release(); await pending; await h.flush();
  assert.ok(h.links().length > 0, 'B remains unpaid'); assert.ok(h.links().every(link => link.href?.includes('money=20')), 'B keeps its allocation');
  assert.ok(!h.text().includes('Payment confirmed.') && !h.text().includes('Correction recorded.'), 'A success is not announced in B');
  await h.click('Attack and revive details'); await h.click('Summary'); assert.ok(h.links().every(link => link.href?.includes('money=20')));
  await h.click('A'); assert.equal(h.button('✅ Saved').disabled, true);
  assert.equal(h.links().length, action === 'confirm' ? 0 : 2);
});

test('a held stale A error never locks or announces failure in B', async () => {
  const h = harness(); await h.flush(); await h.click('A'); h.hold('confirm'); h.conflict();
  const pending = h.button('Confirm paid').onClick(); h.render(); await h.flush(); await h.click('B');
  h.release(); await pending; await h.flush();
  assert.ok(h.links().every(link => link.href?.includes('money=20')));
  assert.ok(!h.text().includes('Payment state changed') && !h.text().includes('Payment status changed'));
  await h.click('Attack and revive details'); await h.click('Summary'); assert.ok(h.links().every(link => link.href?.includes('money=20')));
});

test('stale 409 locks external payment links through Raw/Summary until authoritative reload', async () => {
  const h = harness(); await h.flush(); await h.click('A'); h.conflict(); await h.click('Confirm paid');
  assert.ok(h.links().every(link => !link.href && link['aria-disabled'] === true));
  await h.click('Attack and revive details'); await h.click('Summary'); assert.ok(h.links().every(link => !link.href));
  await h.click('A'); assert.ok(h.links().every(link => link.href?.includes('money=10')));
});

test('a rejected acceptance preserves the visible draft while locking stale payment state', async () => {
  const h = harness(); h.draft(); await h.flush(); await h.click('A'); h.budget('10'); await h.click('🔄 Reset amounts');
  h.conflict(); await h.click('✅ Save payouts');
  assert.equal(h.find('input', node => node.props.placeholder === '0').value, '10');
  assert.ok(h.links().every(link => !link.href));
});

for (const mode of ['500', 'network'] as const) {
  test(`committed confirmation with lost ${mode} acknowledgement locks across views until reload confirms paid`, async () => {
    const h = harness(); await h.flush(); await h.click('A'); h.fail(mode); await h.click('Confirm paid');
    assert.ok(h.links().every(link => !link.href && link['aria-disabled'] === true));
    assert.equal(h.button('Confirm paid').disabled, true);
    assert.ok(!h.text().includes('Payment status was not changed'));
    await h.click('Attack and revive details'); await h.click('Summary'); assert.ok(h.links().every(link => !link.href));
    await h.click('A'); assert.equal(h.links().length, 0, 'authoritative reload finds committed payment');
    assert.equal(h.button('Correct status').disabled, false);
  });
  test(`delayed A ${mode} outcome while unmounted never locks B and survives A remount until reload`, async () => {
    const h = harness(); await h.flush(); await h.click('A'); h.hold('confirm'); h.fail(mode);
    const pending = h.button('Confirm paid').onClick(); h.render(); await h.flush(); await h.click('B');
    h.release(); await pending; await h.flush();
    assert.ok(h.links().every(link => link.href?.includes('money=20')));
    assert.ok(!h.text().includes('could not be verified'));
    await h.click('Attack and revive details'); await h.click('Summary'); assert.ok(h.links().every(link => link.href?.includes('money=20')));
    // Cached A is deliberately hidden until its authoritative report fetch finishes.
    await h.click('A'); assert.equal(h.links().length, 0);
  });
  test(`lost ${mode} result during Raw locks returning Summary until authoritative reload`, async () => {
    const h = harness(); await h.flush(); await h.click('A'); h.hold('confirm'); h.fail(mode);
    const pending = h.button('Confirm paid').onClick(); h.render(); await h.flush(); await h.click('Attack and revive details');
    h.release(); await pending; await h.flush(); await h.click('Summary');
    assert.ok(h.links().every(link => !link.href)); await h.click('A'); assert.equal(h.links().length, 0);
  });
  test(`uncommitted acceptance with lost ${mode} preserves draft, locks Accept, and can retry after reload`, async () => {
    const h = harness(); h.draft(); await h.flush(); await h.click('A'); h.budget('10'); await h.click('🔄 Reset amounts');
    h.fail(mode, false); await h.click('✅ Save payouts');
    assert.equal(h.find('input', node => node.props.placeholder === '0').value, '10');
    assert.equal(h.button('Retry Save payouts').disabled, true);
    assert.ok(h.links().every(link => !link.href));
    await h.click('A');
    assert.equal(h.find('input', node => node.props.placeholder === '0').value, '10', 'same-report no-commit reload preserves draft');
    assert.equal(h.find('input', node => node.props['aria-label']?.startsWith('Base pay for ')).value, '10');
    h.recover(); await h.click('✅ Save payouts');
    assert.ok(h.links().every(link => link.href?.includes('money=10')));
  });
}

for (const mode of ['500', 'network'] as const) {
  test(`committed acceptance with lost ${mode} is frozen after authoritative reload`, async () => {
    const h = harness(); h.draft(); await h.flush(); await h.click('A'); h.budget('10'); await h.click('🔄 Reset amounts');
    h.fail(mode); await h.click('✅ Save payouts');
    assert.equal(h.button('Retry Save payouts').disabled, true); assert.ok(h.links().every(link => !link.href));
    await h.click('A'); assert.equal(h.button('✅ Saved').disabled, true);
    assert.ok(h.links().every(link => link.href?.includes('money=10')));
  });
  test(`committed correction with lost ${mode} locks all actions until reload finds unpaid state`, async () => {
    const h = harness(); h.paid(); await h.flush(); await h.click('A'); await h.click('Correct status');
    h.input('payout-correction-reason', 'Transfer reversed'); h.fail(mode); await h.click('Mark as unpaid');
    assert.equal(h.button('Correct status').disabled, true);
    assert.equal(h.button('Mark as unpaid').disabled, true);
    await h.click('Attack and revive details'); await h.click('Summary'); assert.equal(h.button('Correct status').disabled, true);
    await h.click('A'); assert.ok(h.links().every(link => link.href?.includes('money=10')));
  });
}

test('same-report reconciliation preserves manual budget/amount edits but changed eligibility resets them', async () => {
  const h = harness(); h.draft(); await h.flush(); await h.click('A'); h.budget('12'); await h.click('🔄 Reset amounts'); h.amount('9');
  h.fail('network', false); await h.click('✅ Save payouts'); await h.click('A');
  assert.equal(h.find('input', node => node.props.placeholder === '0').value, '12');
  assert.equal(h.find('input', node => node.props['aria-label']?.startsWith('Base pay for ')).value, '9');
  h.reports.A.attacks.members[0].effectiveShares = 2; await h.click('A');
  assert.equal(h.find('input', node => node.props.placeholder === '0').value, '');
  assert.equal(h.find('input', node => node.props['aria-label']?.startsWith('Base pay for ')).value, '0');
});

test('uncertain A draft never follows a different unaccepted report identity', async () => {
  const h = harness(); h.draft(); delete h.reports.B.payout;
  await h.flush(); await h.click('A'); h.budget('12'); await h.click('🔄 Reset amounts'); h.amount('9');
  h.fail('network', false); await h.click('✅ Save payouts'); await h.click('B');
  assert.equal(h.find('input', node => node.props.placeholder === '0').value, '');
  assert.equal(h.find('input', node => node.props['aria-label']?.startsWith('Base pay for ')).value, '0');
});


// These assertions happen while the ACK is held, including after simulated COMMIT.
// Removing the parent pending barrier restores actionable stale links on remount.
for (const action of ['accept', 'confirm', 'correct'] as const) {
  for (const afterCommit of [false, true]) test(`pending A ${action} gates remount/reload and A/B/A before ACK (commit=${afterCommit})`, async () => {
    const h = harness(); if (action === 'accept') h.draft(); if (action === 'correct') h.paid();
    await h.flush(); await h.click('A');
    if (action === 'accept') { h.budget('10'); await h.click('🔄 Reset amounts'); }
    if (action === 'correct') { await h.click('Correct status'); h.input('payout-correction-reason', 'Transfer reversed'); }
    h.hold(action, afterCommit);
    const label = action === 'accept' ? '✅ Save payouts' : action === 'confirm' ? 'Confirm paid' : 'Mark as unpaid';
    const pending = h.button(label).onClick(); h.render(); await h.flush();
    if (afterCommit) assert.equal(h.reports.A.payout.distribution[0].paid, action === 'confirm', 'server COMMIT precedes held ACK');
    await h.click('Attack and revive details'); await h.click('Summary');
    assert.equal(h.summary().payoutPending, true, 'originating request remains pending during raw inspection');
    assert.ok(h.links().every(link => !link.href && link['aria-disabled'] === true), 'remounted stale links stay disabled before ACK');
    // Raw inspection preserves this mount, so its in-flight saving label remains visible.
    const activeLabel = action === 'accept' ? 'Saving…' : action === 'confirm' ? 'Saving…' : 'Correct status';
    assert.equal(h.button(activeLabel).disabled, true, 'in-flight mutation stays disabled');
    // Invoke the handler directly too: the synchronous parent gate must cover a stale click.
    if (action !== 'correct') await h.button(activeLabel).onClick();
    assert.equal(h.requests.length, 1, 'remount cannot send a duplicate request');
    await h.click('A'); // Authoritative reload must retain pending, even if it sees a committed plan.
    assert.equal(h.summary().payoutPending, true);
    assert.ok(h.links().every(link => !link.href), 'reload during pending never enables payment links');
    await h.click('B'); assert.ok(h.links().every(link => link.href?.includes('money=20')));
    assert.equal(h.button('Confirm paid').disabled, false, 'unrelated B remains usable');
    await h.click('A'); await h.click('Attack and revive details'); await h.click('Summary');
    assert.equal(h.summary().payoutPending, true, 'A/B/A retains originating pending operation');
    assert.ok(h.links().every(link => !link.href));
    h.release(); await pending; await h.flush();
    assert.equal(h.summary().payoutPending, false, 'matching authoritative ACK releases pending');
    assert.equal(h.links().length, action === 'confirm' ? 0 : 2);
    if (action !== 'confirm') assert.ok(h.links().every(link => link.href?.includes('money=10')));
  });
}

for (const mode of ['500', 'network'] as const) for (const action of ['accept', 'confirm', 'correct'] as const) test(`pending ${action} remount barrier becomes sticky reload after held committed ${mode}`, async () => {
  const h = harness(); if (action === 'accept') h.draft(); if (action === 'correct') h.paid();
  await h.flush(); await h.click('A');
  if (action === 'accept') { h.budget('10'); await h.click('🔄 Reset amounts'); }
  if (action === 'correct') { await h.click('Correct status'); h.input('payout-correction-reason', 'Reversed transfer'); }
  h.hold(action, true); h.fail(mode);
  const pending = h.button(action === 'accept' ? '✅ Save payouts' : action === 'confirm' ? 'Confirm paid' : 'Mark as unpaid').onClick(); h.render(); await h.flush();
  assert.equal(h.reports.A.payout.distribution[0].paid, action === 'confirm');
  await h.click('Attack and revive details'); await h.click('Summary');
  assert.ok(h.links().every(link => !link.href));
  assert.equal(h.button(action === 'accept' ? 'Saving…' : action === 'confirm' ? 'Saving…' : 'Correct status').disabled, true);
  h.release(); await pending; await h.flush();
  assert.equal(h.summary().payoutPending, false, 'request is no longer outstanding');
  assert.equal(h.summary().payoutRequiresReload, true, 'uncertain ACK still requires reconciliation');
  await h.click('Attack and revive details'); await h.click('Summary'); assert.ok(h.links().every(link => !link.href));
  await h.click('B'); assert.ok(h.links().every(link => link.href?.includes('money=20')));
  await h.click('A'); assert.equal(h.summary().payoutRequiresReload, false); assert.equal(h.links().length, action === 'confirm' ? 0 : 2);
  if (action !== 'confirm') assert.ok(h.links().every(link => link.href?.includes('money=10')));
});


test('parent gate begins synchronously and stale completion cannot release a newer operation or sticky conflict', async () => {
  const h = harness(); await h.flush(); await h.click('A');
  const a = h.summary(), origin = { reportIdentity: a.reportIdentity, reportName: 'A' };
  assert.equal(a.onPayoutBegin({ ...origin, reportName: 'B' }), undefined, 'name must match verified origin');
  const first = a.onPayoutBegin(origin);
  assert.equal(typeof first, 'number');
  assert.equal(a.onPayoutBegin(origin), undefined, 'duplicate gate works before any render');
  a.onPayoutChange({ ...origin, operationId: first, payout: h.reports.A.payout, requiresReload: false }); h.render();
  const second = a.onPayoutBegin(origin); assert.ok(second > first);
  a.onPayoutChange({ ...origin, operationId: first, payout: h.reports.A.payout, requiresReload: false }); h.render();
  assert.equal(h.summary().payoutPending, true, 'old ACK cannot clear newer pending');
  a.onPayoutChange({ ...origin, operationId: second, requiresReload: true }); h.render();
  a.onPayoutChange({ ...origin, operationId: first, payout: h.reports.A.payout, requiresReload: false }); h.render();
  assert.equal(h.summary().payoutPending, false); assert.equal(h.summary().payoutRequiresReload, true);
  assert.equal(a.onPayoutBegin(origin), undefined, 'sticky conflict gates all newer requests');
  await h.click('B'); assert.equal(a.onPayoutBegin(origin), undefined, 'stale A cannot originate an operation in visible B');
  assert.ok(h.links().every(link => link.href?.includes('money=20')));
});

for (const status of [400, 403]) test(`known ${status} refusal releases pending and retains same-view editable draft for retry`, async () => {
  const h = harness(); h.draft(); await h.flush(); await h.click('A'); h.budget('12'); await h.click('🔄 Reset amounts'); h.amount('9');
  h.hold('accept'); h.refuse(status); const pending = h.button('✅ Save payouts').onClick(); h.render(); await h.flush();
  assert.equal(h.summary().payoutPending, true); h.release(); await pending; await h.flush();
  assert.equal(h.summary().payoutPending, false); assert.equal(h.summary().payoutRequiresReload, false);
  assert.equal(h.find('input', node => node.props.placeholder === '0').value, '12');
  assert.equal(h.find('input', node => node.props['aria-label']?.startsWith('Base pay for ')).value, '9');
  assert.equal(h.button('Retry Save payouts').disabled, false);
  h.recover(); await h.click('Retry Save payouts'); assert.equal(h.requests.length, 2);
});

test('held 409 releases pending but keeps its origin locked across remount', async () => {
  const h = harness(); await h.flush(); await h.click('A'); h.hold('confirm'); h.conflict();
  const pending = h.button('Confirm paid').onClick(); h.render(); await h.flush();
  await h.click('Attack and revive details'); await h.click('Summary'); assert.equal(h.summary().payoutPending, true);
  h.release(); await pending; await h.flush();
  assert.equal(h.summary().payoutPending, false); assert.equal(h.summary().payoutRequiresReload, true);
  await h.click('Attack and revive details'); await h.click('Summary'); assert.ok(h.links().every(link => !link.href));
});

for (const outcome of ['success', '500', 'network'] as const) test(`reload begun during pending cannot undo a later ${outcome} outcome`, async () => {
  const h = harness(); await h.flush(); await h.click('A'); h.hold('confirm'); if (outcome !== 'success') h.fail(outcome);
  const pending = h.button('Confirm paid').onClick(); h.render(); await h.flush();
  h.holdReport('A'); const loading = h.button('A').onClick(); h.render(); await h.flush();
  h.release(); await pending; await h.flush(); h.releaseReport(); await loading; await h.flush();
  assert.equal(h.summary().payoutPending, false);
  assert.equal(h.summary().payoutRequiresReload, outcome !== 'success', 'snapshot fetched before outcome cannot clear its later lock');
  if (outcome === 'success') assert.equal(h.links().length, 0, 'older unpaid reload cannot regress acknowledged paid revision');
  else assert.ok(h.links().every(link => !link.href));
});


test('B can complete its own payment mutation while A confirmation awaits ACK', async () => {
  const h = harness(); await h.flush(); await h.click('A'); h.hold('confirm', true);
  const pendingA = h.button('Confirm paid').onClick(); h.render(); await h.flush();
  await h.click('B'); await h.click('Confirm paid');
  assert.equal(h.reports.B.payout.distribution[0].paid, true); assert.equal(h.links().length, 0);
  assert.deepEqual(h.requests.map(request => request.name), ['A', 'B']);
  await h.click('A'); assert.equal(h.summary().payoutPending, true); assert.equal(h.button('Correct status').disabled, true);
  h.release(); await pendingA; await h.flush();
  assert.equal(h.summary().payoutPending, false); assert.equal(h.button('Correct status').disabled, false);
});


test('successful held confirmation never renders old unpaid links while remounted snapshot effects synchronize', async () => {
  const h = harness(); await h.flush(); await h.click('A'); h.hold('confirm', true);
  const pending = h.button('Confirm paid').onClick(); h.render(); await h.flush();
  await h.click('Attack and revive details'); await h.click('Summary');
  assert.ok(h.links().every(link => !link.href));
  h.clearFrames(); h.release(); await pending; await h.flush();
  assert.ok(h.frameLinks().every(link => !link.href), 'every post-ACK render must use acknowledged paid state, including before passive effects');
  assert.equal(h.links().length, 0);
});


test('matching held ACK cannot render below the revision found by authoritative reload during pending', async () => {
  const h = harness(); await h.flush(); await h.click('A'); h.hold('confirm', true);
  const pending = h.button('Confirm paid').onClick(); h.render(); await h.flush();
  const corrected = { ...h.reports.A.payout, distribution: [{ ...h.reports.A.payout.distribution[0], paid: false, paymentRevision: 2 }] };
  h.reports.A.payout = corrected; await h.click('A');
  assert.equal(h.summary().report.payout.distribution[0].paymentRevision, 2);
  assert.ok(h.links().every(link => !link.href));
  h.release(); await pending; await h.flush();
  assert.equal(h.summary().report.payout.distribution[0].paymentRevision, 2);
  assert.equal(h.links().length, 2); assert.ok(h.links().every(link => link.href?.includes('money=10')));
});


test('historical revisions lock payment actions and stale parent origins until the current report is reopened', async () => {
  const h=harness();await h.flush();await h.click('A');
  const old=h.summary();const origin={reportIdentity:old.reportIdentity,reportName:'A'};
  await h.openRevision('A',1);
  assert.equal(h.summary().payoutRequiresReload,true);
  assert.equal(old.onPayoutBegin(origin),undefined,'stale current-view handler cannot start while history is visible');
  assert.ok(h.links().every(link=>!link.href));
  await h.click('A');assert.equal(h.summary().payoutRequiresReload,false);
});

test('archived reports remain readable while parent and child payment actions stay locked',async()=>{
 const h=harness();await h.flush();h.reports.A.archived_at=100;await h.click('A');
 const summary=h.summary();assert.equal(summary.payoutRequiresReload,true);
 assert.equal(summary.onPayoutBegin({reportIdentity:summary.reportIdentity,reportName:'A'}),undefined);
 assert.ok(h.links().every(link=>!link.href));
});


test('confirmation acknowledged during a permissions outage is reconciled before payment actions return',async()=>{
 const h=harness();await h.flush();await h.click('A');h.hold('confirm',true);
 const pending=h.button('Confirm paid').onClick();h.render();await h.flush();
 h.permissionsUnavailable(true);h.sessionChange('permissions');await h.flush();
 h.release();await pending;await h.flush();
 h.permissionsUnavailable(false);h.clearFrames();await h.click('Try again');
 assert.ok(h.frameLinks().every(link=>!link.href),'no recovery render can expose an older unpaid link');
 assert.equal(h.links().length,0,'a known paid recipient never regains an unpaid payment link after capability recovery');
 await h.click('A');
 assert.equal(h.summary().report.payout.distribution[0].paid,true);
});


test('actual parent/Summary/Panel sends displayed saved UUID and report revision on accept and reconciles 409 before another accept', async () => {
  const h=harness(); h.draft(); await h.flush(); await h.click('A'); h.budget('12'); await h.click('🔄 Reset amounts'); h.amount('9');
  // Another leader replaces the same-named saved report while this panel is open.
  h.reportRevisions.A=2; h.conflict(); await h.click('✅ Save payouts');
  assert.equal(h.requests[0].reportId,'11111111-1111-4111-8111-111111111111');
  assert.equal(h.requests[0].expectedReportRevision,1);
  assert.equal(h.requests[0].expectedRevision,undefined,'recipient revision is not the report revision');
  assert.equal(h.summary().payoutRequiresReload,true); assert.equal(h.button('Retry Save payouts').disabled,true);
  assert.equal(h.find('input',node=>node.props.placeholder==='0').value,'12');
  assert.equal(h.find('input',node=>node.props['aria-label']?.startsWith('Base pay for ')).value,'9');
  assert.ok(h.links().every(link=>!link.href));
  h.recover(); await h.click('A'); await h.click('✅ Save payouts');
  assert.equal(h.requests[1].reportId,h.savedIds.A); assert.equal(h.requests[1].expectedReportRevision,2);
  assert.equal(h.summary().payoutRequiresReload,false);
  await h.click('Confirm paid');
  assert.equal(h.requests[2].expectedRevision,0,'confirmation still uses the recipient payment revision');
});

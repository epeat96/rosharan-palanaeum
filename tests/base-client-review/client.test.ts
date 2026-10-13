import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import { setImmediate } from 'node:timers/promises';

// Real component callbacks run with a small hook host; only browser globals/network are substituted.
function mount(file: string, base: string) {
  const cells: any[] = [];
  let cursor = 0;
  let effects: (() => void)[] = [];
  const timers: (() => void)[] = [];
  const storage = new Map([['rosharan_torn_api_key', '0123456789abcdef'], ['rosharan_auth_verified', 'true'], ['rosharan_player_name', 'Fixture']]);
  const requests: { path: string; options?: RequestInit }[] = [];
  const location = { href: '', reload() {} };
  const hooks = {
    useState(initial: any) {
      const index = cursor++;
      if (!cells[index]) cells[index] = { value: initial };
      return [cells[index].value, (next: any) => { cells[index].value = typeof next === 'function' ? next(cells[index].value) : next; }];
    },
    useRef(initial: any) { const index = cursor++; cells[index] ??= { current: initial }; return cells[index]; },
    useCallback(fn: any, deps: any[]) {
      const index = cursor++;
      if (!cells[index] || deps.some((dep, i) => !Object.is(dep, cells[index].deps[i]))) cells[index] = { fn, deps };
      return cells[index].fn;
    },
    useEffect(effect: () => void, deps: any[]) {
      const index = cursor++;
      if (!cells[index] || deps.some((dep, i) => !Object.is(dep, cells[index].deps[i]))) { cells[index] = { deps }; effects.push(effect); }
    },
  };
  const url = new URL(`../../src/components/${file}.tsx`, import.meta.url);
  const source = readFileSync(url, 'utf8').replaceAll('import.meta.env.BASE_URL', JSON.stringify(base));
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const module = { exports: {} as any };
  const localRequire = createRequire(url);
  vm.runInNewContext(compiled, {
    module, exports: module.exports, console, Event,
    require: (id: string) => id === 'react' ? hooks : localRequire(id),
    setTimeout: (fn: () => void) => { timers.push(fn); return timers.length; }, clearTimeout() {},
    localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key) },
    window: { location, addEventListener() {}, removeEventListener() {}, dispatchEvent() {} },
    fetch: async (path: string, options?: RequestInit) => {
      requests.push({ path, options });
      return Response.json({ success: true, id: 123, name: 'Fixture', factionName: 'Rosharan Alliance', factionId: 55523, position: 'Leader', can_edit_guides: true });
    },
  });
  let tree: any;
  function render() { cursor = 0; tree = module.exports.default({}); }
  function nodes(node = tree): any[] {
    if (!React.isValidElement(node)) return [];
    return [node, ...React.Children.toArray((node.props as any).children).flatMap(child => nodes(child))];
  }
  function find(type: string, predicate: (props: any) => boolean = () => true) {
    const node = nodes().find(node => node.type === type && predicate(node.props));
    assert.ok(node, `Missing ${file} ${type}`);
    return node.props;
  }
  render();
  return {
    requests, location, find, render,
    async effects() { const pending = effects; effects = []; pending.forEach(effect => effect()); await setImmediate(); render(); },
    timers() { timers.splice(0).forEach(fn => fn()); render(); },
    change(id: string, value: string) { find('input', props => props.id === id).onChange({ target: { value } }); render(); },
  };
}

for (const [base, prefix] of [['/', ''], ['/rosharan-palanaeum', '/rosharan-palanaeum'], ['/rosharan-palanaeum/', '/rosharan-palanaeum']]) {
  test(`AuthGate submits canonical login with credentials at ${base}`, async () => {
    const h = mount('AuthGate', base); await h.effects();
    h.change('auth-api-key-input', '0123456789abcdef');
    await h.find('form').onSubmit({ preventDefault() {} });
    assert.equal(h.requests[0].path, prefix + '/api/auth/login');
    assert.equal(h.requests[0].options?.method, 'POST');
    assert.equal(JSON.parse(h.requests[0].options?.body as string).apiKey, '0123456789abcdef');
  });
  test(`ApiKeyManager replaces keys and logs out within ${base}`, async () => {
    const h = mount('ApiKeyManager', base); await h.effects();
    h.change('api-key-input', '0123456789abcdef');
    await h.find('button', props => props.id === 'api-key-save-btn').onClick(); h.render();
    await h.find('button', props => props.id === 'api-key-clear-btn').onClick();
    assert.deepEqual(h.requests.map(request => request.path), [prefix + '/api/auth/login', prefix + '/api/auth/logout']);
    assert.equal(h.requests[1].options?.method, 'POST');
  });
  test(`UserProfile logs out within ${base}`, async () => {
    const h = mount('UserProfile', base); await h.effects();
    await h.find('button').onClick();
    assert.equal(h.requests[0].path, prefix + '/api/auth/logout');
  });
  test(`GuideControls checks profile and links to creation within ${base}`, async () => {
    const h = mount('GuideControls', base); await h.effects();
    assert.equal(h.requests[0].path, prefix + '/api/users/me');
    assert.equal(h.find('a').href, prefix + '/guides/new');
  });
  test(`GuideEditor saves and navigates to the saved guide within ${base}`, async () => {
    const h = mount('GuideEditor', base);
    h.change('guide-title', 'Fixture Guide');
    await h.find('form').onSubmit({ preventDefault() {} }); h.timers();
    assert.equal(h.requests[0].path, prefix + '/api/guides');
    assert.equal(h.requests[0].options?.method, 'POST');
    assert.equal(JSON.parse(h.requests[0].options?.body as string).slug, 'fixture-guide');
    assert.equal(h.location.href, prefix + '/guides/fixture-guide');
  });
}

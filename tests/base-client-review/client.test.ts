import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import { setImmediate } from 'node:timers/promises';

// Execute the real components, cookie API client and verified session store.
// Only browser globals, hook scheduling and HTTP transport are synthetic.
function mount(file: string, base: string) {
  const cells: any[] = []; let cursor = 0; let effects: (() => void)[] = [];
  const timers: (() => void)[] = [], requests: { path: string; options?: RequestInit }[] = [];
  const storageValues = new Map([['rosharan_torn_api_key', '0123456789abcdef']]);
  const storage = { getItem: (key: string) => storageValues.get(key) ?? null,
    setItem: (key: string, value: string) => storageValues.set(key,value), removeItem: (key: string) => storageValues.delete(key),
    get length() { return storageValues.size; }, key: (index: number) => [...storageValues.keys()][index] ?? null };
  const location = { href: '', pathname: base, search: '', assign(value: string) { this.href=value; }, reload() {} };
  const hooks = {
    useState(initial: any) { const index=cursor++; cells[index] ??= {value: typeof initial==='function'?initial():initial};
      return [cells[index].value,(next:any)=>{cells[index].value=typeof next==='function'?next(cells[index].value):next;}]; },
    useRef(initial:any) { const index=cursor++;cells[index]??={current:initial};return cells[index]; },
    useCallback(fn:any,deps:any[]) { const index=cursor++;if(!cells[index]||deps.some((dep,i)=>!Object.is(dep,cells[index].deps[i])))cells[index]={fn,deps};return cells[index].fn; },
    useEffect(effect:()=>void,deps:any[]) { const index=cursor++;if(!cells[index]||!deps||deps.some((dep,i)=>!Object.is(dep,cells[index].deps[i]))){cells[index]={deps};effects.push(effect);} },
    useSyncExternalStore(subscribe:any,getSnapshot:any) { const index=cursor++;cells[index]??={cleanup:subscribe(()=>{})};return getSnapshot(); },
  };
  const context=vm.createContext({console,Event,Headers,Response,Request,URL,AbortController,DOMException,
    CustomEvent:class {constructor(public type:string,public options:any){}},localStorage:storage,sessionStorage:storage,
    window:{location,localStorage:storage,sessionStorage:storage,addEventListener(){},removeEventListener(){},dispatchEvent(){},setInterval(){return 0;},confirm(){return true;}},
    document:{visibilityState:'visible',addEventListener(){},removeEventListener(){},dispatchEvent(){}},
    setTimeout:(fn:()=>void)=>{timers.push(fn);return timers.length;},clearTimeout(){},setInterval(){return 0;},clearInterval(){},
    fetch:async(path:string,options?:RequestInit)=>{
      requests.push({path,options});
      return Response.json(path.endsWith('/api/users/me')?{id:123,name:'Fixture',factionId:55523,position:'Leader',hasCredential:true,can_edit_guides:true,can_manage_reports:true,can_manage_payouts:true,can_manage_permissions:true}:{success:true,slug:'fixture-guide'});
    },
  });
  const modules=new Map<string,any>();
  function load(url:URL):any {
    if(url.pathname.endsWith('.css'))return {};
    const name=url.href;if(modules.has(name))return modules.get(name).exports;
    const module={exports:{} as any};modules.set(name,module);
    const source=readFileSync(url,'utf8').replaceAll('import.meta.env?.BASE_URL',JSON.stringify(base)).replaceAll('import.meta.env.BASE_URL',JSON.stringify(base));
    const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
    const localRequire=createRequire(url);
    vm.runInContext(`(function(module,exports,require){${compiled}\n})`,context)(module,module.exports,(id:string)=>{
      if(id==='react')return hooks;
      if(!id.startsWith('.'))return localRequire(id);
      const target=new URL(id,url);if(target.pathname.endsWith('.css'))return {};
      for(const suffix of ['','.ts','.tsx','.mjs','.js']){const candidate=new URL(target.href+suffix);if(existsSync(candidate))return load(candidate);}
      throw new Error(`Missing synthetic-host dependency ${id}`);
    });return module.exports;
  }
  const component=load(new URL(`../../src/components/${file}.tsx`,import.meta.url));let tree:any;
  function render(){cursor=0;tree=component.default(file==='GuideEditor'?{owner:{id:123,factionId:55523}}:{});}
  function nodes(node=tree):any[]{if(!React.isValidElement(node))return [];return [node,...React.Children.toArray((node.props as any).children).flatMap(child=>nodes(child))];}
  function find(type:string,predicate:(props:any)=>boolean=()=>true){const node=nodes().find(node=>node.type===type&&predicate(node.props));assert.ok(node,`Missing ${file} ${type}`);return node.props;}
  render();return {requests,location,find,render,storageValues,
    async effects(){for(let n=0;n<8&&effects.length;n++){const pending=effects;effects=[];pending.forEach(effect=>effect());await setImmediate();render();}},
    timers(){timers.splice(0).forEach(fn=>fn());render();},
    change(id:string,value:string){const node=nodes().find(node=>['input','textarea'].includes(node.type)&&node.props.id===id);assert.ok(node,`Missing ${id}`);node.props.onChange({target:{value}});render();},
  };
}

for (const [base, prefix] of [['/', ''], ['/rosharan-palanaeum', '/rosharan-palanaeum'], ['/rosharan-palanaeum/', '/rosharan-palanaeum']]) {
  test(`AuthGate submits canonical login with credentials at ${base}`, async () => {
    const h = mount('AuthGate', base); await h.effects();
    h.change('auth-api-key-input', '0123456789abcdef');
    await h.find('form').onSubmit({ preventDefault() {} });
    const login=h.requests.find(request=>request.path.endsWith('/api/auth/login'))!;
    assert.ok(login); assert.equal(login.path, prefix + '/api/auth/login');
    assert.equal(login.options?.method, 'POST');
    assert.equal(JSON.parse(login.options?.body as string).apiKey, '0123456789abcdef');
  });
  test(`ApiKeyManager replaces keys and logs out within ${base}`, async () => {
    const h = mount('ApiKeyManager', base); await h.effects();
    h.change('api-key-input', '0123456789abcdef');
    await h.find('form').onSubmit({preventDefault(){}}); h.render();
    await h.find('button', props => props.id === 'api-key-clear-btn').onClick();
    const writes=h.requests.filter(request=>request.options?.method==='POST');
    assert.deepEqual(writes.map(request=>request.path),[prefix+'/api/auth/login',prefix+'/api/auth/logout']);
    assert.ok(writes.every(request=>request.options?.credentials==='same-origin'));
    assert.equal(h.storageValues.has('rosharan_torn_api_key'),false);
  });
  test(`UserProfile logs out within ${base}`, async () => {
    const h = mount('UserProfile', base); await h.effects();
    await h.find('button').onClick();
    assert.equal(h.requests.find(request=>request.path.endsWith('/api/auth/logout'))?.path,prefix+'/api/auth/logout');
  });
  test(`GuideControls checks profile and links to creation within ${base}`, async () => {
    const h = mount('GuideControls', base); await h.effects();
    assert.equal(h.requests.find(request=>request.path.endsWith('/api/users/me'))?.path,prefix+'/api/users/me');
    assert.equal(h.find('a').href, prefix + '/guides/new');
  });
  test(`GuideEditor saves and navigates to the saved guide within ${base}`, async () => {
    const h = mount('GuideEditor', base); await h.effects();
    h.change('guide-title', 'Fixture Guide'); h.change('guide-description','Fixture description'); h.change('guide-content','Fixture content'); await h.effects();
    await h.find('form').onSubmit({ preventDefault() {} }); h.timers();
    const save=h.requests.find(request=>request.path.endsWith('/api/guides'))!;assert.ok(save);
    assert.equal(save.path,prefix+'/api/guides');assert.equal(save.options?.method,'POST');assert.equal(save.options?.credentials,'same-origin');
    assert.equal(JSON.parse(save.options?.body as string).slug,'fixture-guide');
    assert.equal(h.location.href, prefix + '/guides/fixture-guide');
  });
}

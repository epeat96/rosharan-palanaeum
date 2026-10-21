# Independent sessions re-review 1

Verdict: **CLEAR** for original findings **S1 and S2**. No new actionable defect was found in this scoped fix. This does not clear the composed application, original integration gates G1–G5, or final issue closure.

## Source and authority

- Base: `4dec048dd84682104cbe84c22ad5d3b3278b6e01`.
- Reviewed fix: `360ee14ecc81e90fa05482d77135562e798eb686`; the checkout remained at this exact source throughout execution.
- Original review: `6ceeb2bf63015e2a3780df93f532555b8d2883b0`, supplied as `/tmp/rosharan-audit-completion/reviews/sessions-review.md`, SHA-256 `0d53076b4258c2dbaff615d4e4cfcf843a272364bcd6ff6a573e9b549bee1a4b`.
- Read owner report `docs/superpowers/progress/2026-10-21-sessions-fix1.md` and the complete base-to-fix diff, including all changed tests.
- Live Orca task `task_68e9eca50257`, dispatch `ctx_38fd1cb99486`, worker `term_aef3bdb5-ab81-44b7-8568-96488bc62f5f`, coordinator `term_51163faf-7b86-48dd-8244-fd48c2b53231`.
- Only this report is committed. Earlier `81d317c` service refresh-order clearance is carried forward; it was not reopened.

Verified production blob IDs match the owner report:

| Source | Git blob |
|---|---|
| `src/lib/client-session-store.ts` | `acd4358fa9fdba0f61406d2f9fafd294c797af6d` |
| `src/lib/client-session.ts` | `4c1ad488637c2ba5b00c7a87041384535726cca3` |
| `src/lib/api-client.ts` | `f125864e11b84b5e66cb4885a7226447aa635d95` |
| `src/pages/api/auth/logout.ts` | `5ea033f366cd714de05fbc5e7cbeda2badf5efc4` |
| `src/components/UserProfile.tsx` | `30f274039e0ba32b2de0d8e0bc9a20fc5ceff139` |
| `src/components/ApiKeyManager.tsx` | `ef319716e9db7f114a2df5cc091e1a23cd1541ef` |

## S1 — CLEAR

`client-session-store.ts:55–58` captures the initial identity and reserves the logout revision before the initial publication can invoke subscribers. Settlement at lines 67–75 rejects superseded generations and a different focus-verified identity; current settlement advances the generation and drops pending loads before publishing its outcome. Thus a `/me` response or JSON continuation begun during revocation cannot republish the former capabilities after settlement. The same-account refresh that arrives before revocation remains clearable; explicit same-account reauthentication advances generation and supersedes the old logout.

The changed `LogoutResult` separates captured HTTP success from current UI ownership. Its `isCurrent()` closure at lines 74–76 checks both generation and the settled snapshot each time it is called, including after synchronous subscribers or notifications run. `UserProfile.tsx:9–13` checks it before navigation/error, and `ApiKeyManager.tsx:17–20` checks it before success/failure messages. These are all production logout consumers (`rg` callsite inspection). Independent actual-handler probes specifically inserted a newer verified login after store settlement but before returning the result to each component, for both 200 and 503; no stale navigation/message occurred. Current failure still exposes the retry/uncertainty message in the focused component tests.

The cookie protocol is accepted as specified in this dispatch: **revoke the captured session and delete its stored credential, emit no logout Set-Cookie**. Actual `logout.ts:10–17` awaits `sessionService.revoke(claims.sid, claims.jti)` before success and never invokes the cookie adapter; its failure path returns 503 without cookie mutation. The unchanged revoke implementation checks the nonce hash (`session-service.ts:78–80`), and repository revocation sets `credential=NULL` with revocation time (`session-repository.ts:37`). Authentication still verifies the token and resolves the live DB session (`auth.ts:19–24`); the unchanged service denies revoked, expired, or credential-less rows before decryption. This supports the residual HttpOnly bearer's inertness without claiming new PostgreSQL execution.

I independently executed the actual-route Chromium test, rather than relying on UI fencing. It delays A's logout response, applies B's actual login cookie first, then applies A's response through Chromium; B's cookie survives and `/me` verifies B. A copied revoked A token is rejected. Failed B revocation returns 503 and B remains usable for retry; successful B revocation subsequently yields `/me` 401. The three logout responses serialize no Astro cookies. The fixture imports the production login/logout/me routes, JWT implementation and Astro cookie serializer, while substituting persistence and Torn transport; every browser URL is intercepted in process. Its map deletion is synthetic persistence evidence, not proof of running the PostgreSQL repository.

## S2 — CLEAR

`api-client.ts:5` captures the credential-free context before dispatch and passes it with a 401/403 invalidation at line 10. `client-session-store.ts:23–25,29` requires both captured generation and verified-user reference to match. Login, logout and permission events advance generation, including same-account reauthentication; every successful verified refresh replaces the user reference, covering focus-only verification even when generation is unchanged. No cookie, bearer nonce, session ID or raw key is exposed by this context.

Existing focused tests passed for stale 401 and 403 across another-account login, same-account reauthentication, focus verification, logout and permission change, while current-context denials still immediately clear identity/capabilities with the correct reason. Independent probes additionally compared contexts across same-account and different-account focus verification: the generation stayed equal, user references differed, stale denials were ignored, and a request captured after that verification still invalidated normally. The returned denial Response remains available to the request's caller.

## Independent execution

Node `v24.15.0`. The first focused-suite attempt stopped before executing tests because this new worktree had no `node_modules` and could not resolve `tsx`. I temporarily linked the existing owner's dependency directory `/Users/epeat/orca/workspaces/rosharan-palanaeum/audit2-sessions/node_modules`, ran the commands below against this review checkout, then removed that link. No dependency installation or environment-file loading occurred.

```sh
SESSION_COOKIE_BROWSER=1 npm test -- tests/sessions/logout-cookie.test.ts tests/sessions/logout-ui.test.ts tests/sessions/routes.test.ts
# exit 0: 15 tests, 15 pass, 0 fail, 0 skipped
npm test -- tests/sessions/client-state.test.ts tests/sessions/api-client.test.ts
# exit 0: 33 tests, 33 pass, 0 fail, 0 skipped
node /tmp/sessions-rereview1-probe.mjs
# exit 0: Independent probes: 16 passed
```

The separate probe harness is reproduced verbatim below; its SHA-256 was `86b875420256e6b48bc2cef6c94abf422354462b4c4eb49a44daafde56725678`. It executes actual store/API/adapter/component source, substituting only transport, browser event/storage primitives and React hook scheduling. The 16 checks cover late `/me` JSON success and rejection after logout or newer login; refresh launched by the initial logout subscriber; reentrant notification invalidation on success/failure; stale and current 401/403 after same/different-account focus verification; and component consumer ownership lost between settlement and continuation. The focused existing tests also exercise reverse settlement, pending-load ownership, success/HTTP/network logout failure, and synchronous subscribers at initial/final logout publication.

The owner's broader `70 pass, 1 PostgreSQL skip` and Astro check remain **owner evidence**; I did not rerun the complete sessions suite, build, check or a database/browser/base matrix. No product edits, nested worker, real credential/key, user database, external network, dev server, push, issue change or deployment was used. No new DB correctness or final application integration claim is made. Remaining work is the coordinator's existing G1–G5/candidate integration and release verification.

## Reproducible additional probes

Save this block as `/tmp/sessions-rereview1-probe.mjs` and run it from the reviewed source checkout with the existing dependencies available. The synthetic fixture identities and error strings carry no real credentials.

```js
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import {pathToFileURL} from 'node:url';
const root=process.cwd();
const require=createRequire(`${root}/package.json`),ts=require('typescript');
const {createClientSessionStore}=await import(pathToFileURL(`${root}/src/lib/client-session-store.ts`));
const {warControlsUrl}=await import(pathToFileURL(`${root}/src/lib/war-controls-state.ts`));
const a={id:123,name:'A',factionId:55523,position:'Leader',hasCredential:true,can_edit_guides:true,can_manage_reports:true,can_manage_payouts:true,can_manage_permissions:true};
const b={...a,id:456,name:'B'};
const defer=()=>{let resolve,reject;const promise=new Promise((y,n)=>{resolve=y;reject=n;});return{promise,resolve,reject};};
let checks=0;
async function check(name,run){await run();checks++;console.log(`PASS ${name}`);}
for(const malformed of [false,true]) {
  await check(`JSON continuation ${malformed?'reject':'resolve'} after settled logout`,async()=>{
    const json=defer(),entered=defer(),revoke=defer();
    const s=createClientSessionStore({load:async()=>({ok:true,status:200,json(){entered.resolve();return json.promise;}}),logout:()=>revoke.promise,clearLocal(){},notify(){}});
    const l=s.logout(),r=s.refresh();await entered.promise;
    revoke.resolve(Response.json({}));const result=await l;
    if(malformed)json.reject(new Error('late malformed JSON'));else json.resolve(a);
    await r;assert.equal(s.getSnapshot().status,'anonymous');assert.equal(result.isCurrent(),true);
  });
  await check(`JSON continuation ${malformed?'reject':'resolve'} after newer login`,async()=>{
    const json=defer(),entered=defer();let loads=0;
    const s=createClientSessionStore({load:async()=>++loads===1?{ok:true,status:200,json(){entered.resolve();return json.promise;}}:Response.json(b),logout:async()=>Response.json({}),clearLocal(){},notify(){}});
    const r=s.refresh();await entered.promise;s.invalidate('switch');await s.refresh();
    if(malformed)json.reject(new Error('late malformed JSON'));else json.resolve(a);
    await r;assert.equal(s.getSnapshot().user.id,456);
  });
}
for(const status of [200,503]) {
  await check(`settlement subscriber refresh cannot resurrect old JSON (${status})`,async()=>{
    const json=defer(),entered=defer(),revoke=defer();let n=0;const events=[];
    const s=createClientSessionStore({load:async()=>({ok:true,status:200,json(){entered.resolve();return json.promise;}}),logout:()=>revoke.promise,clearLocal(){},notify(){events.push('logout');}});
    s.subscribe(()=>{if(s.getSnapshot().reason==='logout' && ++n===1)void s.refresh();});
    const l=s.logout();await entered.promise;revoke.resolve(Response.json({}, {status}));const result=await l;
    json.resolve(a);await Promise.resolve();await Promise.resolve();
    assert.equal(s.getSnapshot().user,null);assert.equal(result.success,status===200);assert.equal(result.isCurrent(),true);assert.deepEqual(events,['logout']);
  });
  await check(`notify reentrancy removes result ownership (${status})`,async()=>{
    const s=createClientSessionStore({load:async()=>Response.json(b),logout:async()=>Response.json({}, {status}),clearLocal(){},notify(){s.invalidate('switch');}});
    const result=await s.logout();assert.equal(result.success,status===200);assert.equal(result.isCurrent(),false);await s.refresh();assert.equal(s.getSnapshot().user.id,456);
  });
}
// Actual adapter + API source; only transport, DOM/storage and React runtime are substituted.
function runtime(transport){
  const cache=new Map();const storage={removeItem(){},setItem(){},length:0,key(){return null;}};
  const context=vm.createContext({Headers,fetch:transport,window:{localStorage:storage,sessionStorage:storage,addEventListener(){},dispatchEvent(){},setInterval(){}},document:{visibilityState:'visible',addEventListener(){}},CustomEvent:class{}});
  const load=name=>{
    if(cache.has(name))return cache.get(name).exports;
    const module={exports:{}};cache.set(name,module);
    const source=readFileSync(`${root}/src/lib/${name}.ts`,'utf8').replaceAll('import.meta.env?.BASE_URL',"'/'").replaceAll('import.meta.env.BASE_URL',"'/'");
    const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
    vm.runInContext(`(function(module,exports,require){${compiled}\n})`,context)(module,module.exports,p=>p.startsWith('./')?load(p.slice(2)):require(p));return module.exports;
  };return{session:load('client-session'),api:load('api-client')};
}
for(const status of [401,403]) {
  for(const next of [a,b])await check(`API ${status} ignores newer focus verification ${next.name}`,async()=>{
    let loaded=a;const denial=defer();const {session:s,api}=runtime(async url=>url.endsWith('/me')?Response.json(loaded):denial.promise);
    await s.refreshSession();const before=s.getSessionContext();const request=api.apiFetch('/api/private');
    loaded={...next};await s.refreshSession();const after=s.getSessionContext();
    assert.equal(after.generation,before.generation);assert.notEqual(after.user,before.user);
    assert.deepEqual(Object.keys(after).sort(),['generation','user']);
    denial.resolve(Response.json({}, {status}));assert.equal((await request).status,status);assert.equal(s.getSessionSnapshot().user.id,next.id);
    // A denial captured after verification must still invalidate immediately.
    await api.apiFetch('/api/private');assert.equal(s.getSessionSnapshot().user,null);assert.equal(s.getSessionSnapshot().reason,status===401?'expired':'denied');
  });
}
for(const component of ['UserProfile','ApiKeyManager'])for(const status of [200,503])await check(`${component} continuation ownership after logout ${status}`,async()=>{
  const s=createClientSessionStore({load:async()=>Response.json(b),logout:async()=>Response.json({}, {status}),clearLocal(){},notify(){}});
  await s.refresh();const updates=[],nav=[],module={exports:{}};
  const source=readFileSync(`${root}/src/components/${component}.tsx`,'utf8').replaceAll('import.meta.env.BASE_URL',"'/'");
  const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  vm.runInNewContext(compiled,{module,exports:module.exports,window:{location:{assign:x=>nav.push(x)},pathname:'/',search:''},require:p=>p==='react'?{useState:i=>[i,v=>updates.push(v)]}:p==='../lib/client-session'?{useSession:()=>s.getSnapshot(),logoutSession:async()=>{const result=await s.logout();s.invalidate('switch');await s.refresh();return result;}}:p==='../lib/war-controls-state'?{warControlsUrl}:p==='./AuthGate'?{CredentialNotice:()=>null}:p==='../lib/api-client'?{apiFetch(){throw Error('unexpected login');}}:require(p)});
  const tree=module.exports.default({});
  const find=n=>{if(!n||typeof n!=='object')return null;if(n.type==='button'&&(n.props.children==='Leave'||n.props.id==='api-key-clear-btn'))return n;for(const child of[n.props?.children].flat(Infinity)){const hit=find(child);if(hit)return hit;}return null;};
  await find(tree).props.onClick();assert.deepEqual(nav,[]);assert.equal(updates.some(v=>typeof v==='string'&&v.length>0),false);assert.equal(s.getSnapshot().user.id,456);
});
console.log(`Independent probes: ${checks} passed`);
```

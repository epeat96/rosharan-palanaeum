import { seedEffectsOff } from '../helpers/effects-consent.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
const evidenceDir=process.env.MOBILE_EVIDENCE_DIR;
if(evidenceDir)mkdirSync(evidenceDir,{recursive:true});
const evidence=[];
function record(value){evidence.push(value);if(evidenceDir)writeFileSync(resolve(evidenceDir,'metrics.json'),JSON.stringify(evidence,null,2)+'\n');}
const enabled = Boolean(process.env.MOBILE_BASE_URL);
const base = (process.env.MOBILE_BASE_URL || 'http://127.0.0.1:4606').replace(/\/$/, '');
async function fixture(viewport = { width: 320, height: 740 }) {
 const browser = await chromium.launch({ headless: true });
 try {
 const context = await browser.newContext({ viewport, reducedMotion: 'reduce' });
 await seedEffectsOff(context, new URL(base).pathname);
 await context.addInitScript(() => {
  localStorage.setItem('rosharan_auth_verified','true'); localStorage.setItem('rosharan_player_name','Synthetic long profile name'); localStorage.setItem('rosharan_torn_api_key','synthetic-key');
 });
 await context.route('**/*', route => {
  const url = new URL(route.request().url());
  if(url.origin !== new URL(base).origin) return route.abort();
  if(url.pathname.includes('/api/')) return route.fulfill({ json: url.pathname.endsWith('/users/me') ? {id:999,name:'Synthetic long profile name',factionId:55523,position:'Leader',hasCredential:true,can_edit_guides:true,can_manage_payouts:true,can_manage_reports:true,can_manage_permissions:true} : url.pathname.endsWith('/admin/users') ? [] : {members: ['Okay','Traveling','Abroad','Hospital','Jail','Federal','Fallen'].map((state,i)=>({id:Number(url.pathname.match(/faction\/(\d+)/)?.[1] || 1)*100+i,name:state+' member',level:20,position:'Member',days_in_faction:4,is_on_wall:false,is_in_oc:false,status:{state,description:state},last_action:{status:'Offline',relative:'2 hours ago',timestamp:1}}))} });
  return route.continue();
 });
 const page = await context.newPage(); await page.goto(base+'/'); await page.getByText('Gross cache-sale cash ($)',{exact:true}).waitFor();
 await page.getByRole('link',{name:'Federal member',exact:true}).first().waitFor();
 return { browser, page };
 } catch (error) { await browser.close(); throw error; }
}
test('skip link, native payout labels and input error associations', {skip: !enabled, timeout: 120000}, async () => {
 const {browser,page}=await fixture(); try {
  await page.keyboard.press('Tab');
  assert.equal(await page.getByRole('link',{name:'Skip to content'}).evaluate(el=>el===document.activeElement),true);
  await page.keyboard.press('Enter'); assert.equal(await page.locator('main').evaluate(el=>el===document.activeElement),true);
  const budget=page.getByRole('textbox',{name:'Gross cache-sale cash ($)',exact:true}); await budget.fill('1000');
  const shares=page.getByRole('spinbutton',{name:'Earned shares for Kaladin Stormblessed'}).filter({visible:true});
  await shares.fill('1.25'); await page.keyboard.press('Tab');
  const amount=page.getByRole('textbox',{name:'Amount ($) for Kaladin Stormblessed'}).filter({visible:true}); await amount.fill('500');
  assert.ok(await budget.getAttribute('aria-describedby'));
  assert.ok(await amount.getAttribute('aria-describedby'));
  await page.getByRole('button',{name:'Recalculate',exact:true}).focus(); await page.keyboard.press('Enter');
  assert.equal(await amount.inputValue(),'1,000');
 }finally{await browser.close();}
});
test('shell reflows, uses safe areas, keyboard focus clears dock and respects reduced motion', {skip: !enabled, timeout: 120000}, async () => {
 for(const viewport of [{width:320,height:740},{width:390,height:844},{width:430,height:932},{width:768,height:1024},{width:1440,height:1000},{width:844,height:390},{width:320,height:256}]) {
  const {browser,page}=await fixture(viewport); try {
   const metrics=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,overflow:getComputedStyle(document.body).overflowX,main:document.querySelector('main').id}));
   if(evidenceDir && [320,1440].includes(viewport.width) && viewport.height>480)await page.screenshot({path:resolve(evidenceDir,`shell-${viewport.width}.png`)});
   assert.ok(metrics.scroll<=metrics.width,JSON.stringify(metrics)); assert.equal(metrics.overflow,'visible'); assert.equal(metrics.main,'main-content');
   await page.locator('#last-control').focus(); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
   const focused=await page.locator('#last-control').evaluate(el=>{ const rect=el.getBoundingClientRect(),dock=document.querySelector('nav[aria-label="Mobile navigation"]').getBoundingClientRect(),s=getComputedStyle(el);return {bottom:rect.bottom,limit:dock.height?dock.top:innerHeight,outline:s.outlineStyle,motion:s.transitionDuration,height:rect.height}; });
   assert.ok(focused.bottom<=focused.limit,JSON.stringify({viewport,focused})); assert.equal(focused.outline,'solid'); assert.ok(focused.height>=44);assert.ok(focused.motion.split(',').every(value=>parseFloat(value)<=.00001));
   if(viewport.width<1024) {
    await page.addStyleTag({content:':root[data-theme] {--theme-safe-bottom: 34px}'});
    await page.waitForFunction(()=>parseFloat(getComputedStyle(document.querySelector('nav[aria-label="Mobile navigation"]')).paddingBottom)>=34,{},{timeout:3000});
    const safe=await page.getByRole('navigation',{name:'Mobile navigation'}).evaluate(el=>({padding:parseFloat(getComputedStyle(el).paddingBottom),height:el.getBoundingClientRect().height}));assert.ok(safe.padding>=34,JSON.stringify({viewport,safe}));assert.ok(safe.height>=90,JSON.stringify({viewport,safe}));
   }
   await page.addStyleTag({content:'html {font-size:200%}'});
   await page.waitForFunction(()=>getComputedStyle(document.documentElement).fontSize==='32px');
   await page.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth,{},{timeout:3000}).catch(()=>{});
   const zoom=await page.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll('body *')].filter(el=>el.checkVisibility() && el.getBoundingClientRect().right>innerWidth+1).map(el=>({tag:el.tagName,class:el.className?.toString(),text:el.textContent.slice(0,45),right:el.getBoundingClientRect().right})).slice(-15)}));
   assert.ok(zoom.scroll<=zoom.width,'200% text overflow '+JSON.stringify({viewport,zoom}));
   const budget=page.getByRole('textbox',{name:'Gross cache-sale cash ($)',exact:true});await budget.focus();await page.keyboard.press('Tab');await page.keyboard.press('Shift+Tab');
   const enlargedFocus=await budget.evaluate(el=>{const r=el.getBoundingClientRect(),d=document.querySelector('nav[aria-label="Mobile navigation"]').getBoundingClientRect();return{top:r.top,bottom:r.bottom,limit:d.height?Math.min(innerHeight,d.top):innerHeight};});
   assert.ok(enlargedFocus.top>=0 && enlargedFocus.bottom<=enlargedFocus.limit,JSON.stringify({viewport,enlargedFocus}));
   record({viewport,metrics,focused,enlargedFocus,text200:'pass',safeArea:'34px CSS inset simulation',reflow:viewport.height===256?'1280×1024 at400% effective CSS viewport':undefined});
   console.log(JSON.stringify({viewport,metrics,focused,text200:'pass'}));
  } finally {await browser.close();}
 }
});

test('actual composited text, statuses, disabled controls and borders meet contrast', {skip: !enabled, timeout: 120000}, async () => {
 for(const width of [320,1440]) {
 const {browser,page}=await fixture({width,height:900}); try {
  const bar=page.locator('.recharts-rectangle').first();if(await bar.count())await bar.hover();
  const failures=await page.evaluate(()=>{
   const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const ctx=canvas.getContext('2d',{willReadFrequently:true});
   function rgba(color){ctx.clearRect(0,0,1,1);ctx.fillStyle=color;ctx.fillRect(0,0,1,1);return [...ctx.getImageData(0,0,1,1).data].map((v,i)=>i===3?v/255:v);}
   function blend(a,b){return a.slice(0,3).map((v,i)=>v*a[3]+b[i]*(1-a[3]));}
   function luminance(rgb){return rgb.map(c=>c/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4).reduce((sum,c,i)=>sum+c*[.2126,.7152,.0722][i],0);}
   function contrast(a,b){const [x,y]=[luminance(a),luminance(b)].sort((a,b)=>b-a);return(x+.05)/(y+.05);}
   function backdrop(el){let chain=[];for(let p=el;p;p=p.parentElement)chain.push(p);return chain.reverse().reduce((bg,p)=>blend(rgba(getComputedStyle(p).backgroundColor),bg),[13,11,8]);}
   const failures=[];const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
   while(walker.nextNode()){
    const n=walker.currentNode,el=n.parentElement;if(!n.textContent.trim()||!el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})||el.closest('script,style,svg,[aria-hidden="true"]'))continue;
    const s=getComputedStyle(el);if(s.webkitTextFillColor==='rgba(0, 0, 0, 0)')continue;
    const bg=backdrop(el),fg=rgba(s.color);for(let p=el;p;p=p.parentElement)fg[3]*=Number(getComputedStyle(p).opacity);
    const ratio=contrast(blend(fg,bg),bg),large=parseFloat(s.fontSize)>=24||(parseFloat(s.fontSize)>=18.66&&Number(s.fontWeight)>=700);
    if(ratio<(large?3:4.5))failures.push({text:n.textContent.trim().slice(0,70),class:el.className,ratio:ratio.toFixed(2),color:s.color,bg});
   }
   for(const el of document.querySelectorAll('.recharts-legend-item-text,.recharts-tooltip-item,.recharts-tooltip-label,svg text')) {
    if(!el.checkVisibility())continue;const s=getComputedStyle(el),bg=backdrop(el),fg=rgba(el instanceof SVGElement?s.fill:s.color);const ratio=contrast(blend(fg,bg),bg);if(ratio<4.5)failures.push({chart:el.textContent,ratio:ratio.toFixed(2)});
   }
   for(const el of document.querySelectorAll('input,select,.btn:disabled')){
    if(!el.checkVisibility())continue;const s=getComputedStyle(el),bg=backdrop(el.parentElement);const border=rgba(s.borderColor);border[3]*=Number(s.opacity);const ratio=contrast(blend(border,bg),bg);if(ratio<3)failures.push({control:el.getAttribute('aria-label')||el.textContent,borderRatio:ratio.toFixed(2)});
   }
   return failures;
  });
  record({width,compositedContrastFailures:failures});assert.deepEqual(failures,[]);
 } finally {await browser.close();}
 }
});

test('real keyboard sorting and accessibility-tree control names', {skip: !enabled, timeout: 120000}, async () => {
 for(const width of [320,1440]) {
  const {browser,page}=await fixture({width,height:900});try {
   if(width<768) {
    const sort=page.getByRole('combobox',{name:'Sort by'}).first();await sort.focus();await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
    const descending=page.getByRole('button',{name:'Sort descending',exact:true}).first();await descending.focus();await page.keyboard.press('Enter');assert.equal(await descending.getAttribute('aria-pressed'),'true');
   } else {
    const table=page.getByRole('table',{name:'Member attacks and score. Activate a column button to sort.'});
    await table.getByRole('button',{name:'Member: sort ascending',exact:true}).focus();await page.keyboard.press('Enter');assert.equal(await table.locator('th[aria-sort="ascending"]').count(),1);
    await page.keyboard.press('Space');assert.equal(await table.locator('th[aria-sort="descending"]').count(),1);
   }
   const cdp=await page.context().newCDPSession(page);const tree=await cdp.send('Accessibility.getFullAXTree');
   const controls=tree.nodes.filter(n=>!n.ignored && ['button','link','textbox','spinbutton','combobox','checkbox'].includes(n.role?.value));
   assert.ok(controls.length>30);assert.deepEqual(controls.filter(n=>!n.name?.value).map(n=>({role:n.role?.value,id:n.backendDOMNodeId})),[]);
   assert.equal(await page.locator('h1').count(),1);assert.equal(await page.getByRole('main').count(),1);
   const small=await page.locator('button').evaluateAll(els=>els.filter(el=>el.checkVisibility()).map(el=>({name:el.getAttribute('aria-label')||el.textContent,height:el.getBoundingClientRect().height,width:el.getBoundingClientRect().width})).filter(r=>r.height<44||r.width<44));assert.deepEqual(small,[]);
   record({width,AXNamedControls:controls.length,keyboardSorting:'pass',importantButtonTargets:'44px minimum'});console.log(JSON.stringify({width,AXNamedControls:controls.length,keyboardSorting:'pass'}));
  }finally{await browser.close();}
 }
});

test('ready payout AX names contain the full visible phrase and member on mobile and desktop', {skip: !enabled, timeout: 120000}, async()=>{
 const failures=[];
 for(const width of [320,1440]) {
  const {browser,page}=await fixture({width,height:900});try {
   const cdp=await page.context().newCDPSession(page);
   for(const [state,phrase] of [['accepted','Confirm paid'],['paid','Correct status']]) {
    await page.goto(base+'/?payout='+state);
    const action=page.getByRole('button').filter({hasText:new RegExp('^'+phrase+'$'),visible:true});
    await action.waitFor();
    await page.getByRole('button',{name:'Saved',exact:true}).waitFor();
    assert.equal(await action.isEnabled(),true);
    const visible=(await action.innerText()).replace(/\s+/g,' ').trim().toLowerCase();
    assert.equal(visible,phrase.toLowerCase());
    const tree=await cdp.send('Accessibility.getFullAXTree');
    const names=tree.nodes.filter(n=>!n.ignored && n.role?.value==='button' && n.name?.value.includes('Kaladin Stormblessed')).map(n=>n.name.value);
    assert.equal(names.length,1,'one exposed member payment action per responsive presentation');
    const name=names[0].replace(/\s+/g,' ').trim().toLowerCase();
    const result={width,state,visible,AXName:names[0]};
    console.log(JSON.stringify(result));
    record(result);
    if(!name.includes(visible) || !name.includes('kaladin stormblessed'))failures.push(result);
   }
  }finally{await browser.close();}
 }
 assert.deepEqual(failures,[],'each ready payment AX name must contain its complete visible phrase and member');
});

test('payout pending, correction and error keyboard recovery preserve payment guards', {skip: !enabled, timeout: 120000}, async()=>{
 for(const width of [320,1440]) {
 const {browser,page}=await fixture({width,height:900});let release;try {
  let requests=0,started;
  let pending=new Promise(resolve=>{started=resolve;});
  await page.route('**/api/war/payouts',async route=>{
   requests++;
   const held=new Promise(resolve=>{release=resolve;});started();await held;
   await route.fulfill({status:503,json:{error:'Synthetic uncertain response'}});
  });
  await page.goto(base+'/?payout=accepted');
  const confirm=page.getByRole('button',{name:'Confirm paid for Kaladin Stormblessed',exact:true});await confirm.waitFor();await confirm.focus();await page.keyboard.press('Enter');
  await pending;
  const saving=page.getByRole('status').filter({hasText:'Saving payout change…'});await saving.waitFor();
  assert.equal(await saving.getAttribute('aria-live'),'polite');
  assert.equal(await confirm.innerText(),'Saving…');assert.equal(await confirm.isDisabled(),true);
  assert.equal(await page.getByLabel('Open payment for Kaladin Stormblessed in Torn (new tab)').filter({visible:true}).getAttribute('href'),null);
  await page.keyboard.press('Enter');assert.equal(requests,1);
  release();
  await page.getByRole('alert').filter({hasText:'The server may have recorded this change'}).waitFor();
  assert.equal(await page.getByLabel('Open payment for Kaladin Stormblessed in Torn (new tab)').filter({visible:true}).getAttribute('href'),null);
  assert.equal(await confirm.isDisabled(),true);
  const amount=page.getByRole('textbox',{name:'Amount ($) for Kaladin Stormblessed'});const description=await amount.getAttribute('aria-describedby');assert.ok(description);
  assert.match(await page.locator(`[id="${description.split(' ').pop()}"]`).innerText(),/Reload/);
  const reload=page.getByRole('button',{name:'Reload report',exact:true});await reload.focus();
  await Promise.all([page.waitForEvent('load'),page.keyboard.press('Enter')]);
  await confirm.waitFor();assert.equal(await confirm.isEnabled(),true);assert.equal(requests,1);
  await page.goto(base+'/?payout=paid');
  pending=new Promise(resolve=>{started=resolve;});
  const correct=page.getByRole('button',{name:'Correct status for Kaladin Stormblessed',exact:true});await correct.waitFor();await correct.focus();await page.keyboard.press('Enter');
  const reason=page.getByRole('textbox',{name:'Correction reason for Kaladin Stormblessed'});
  const submit=page.getByRole('button',{name:'Record correction as unpaid',exact:true});
  assert.equal(await submit.isDisabled(),true);
  await page.getByRole('button',{name:'Cancel',exact:true}).focus();await page.keyboard.press('Enter');assert.equal(await reason.count(),0);
  await correct.focus();await page.keyboard.press('Enter');
  await reason.focus();await page.keyboard.type('Synthetic correction reason');await page.keyboard.press('Tab');
  assert.equal(await submit.evaluate(el=>el===document.activeElement),true);await page.keyboard.press('Enter');
  await pending;
  await saving.waitFor();assert.equal(await correct.isDisabled(),true);assert.equal(await submit.isDisabled(),true);assert.equal(await reason.isDisabled(),true);
  release();
  await page.getByRole('alert').filter({hasText:'The server may have recorded this change'}).waitFor();assert.equal(await correct.isDisabled(),true);
  assert.equal(await submit.isDisabled(),true);assert.equal(requests,2);
  await reload.focus();await Promise.all([page.waitForEvent('load'),page.keyboard.press('Enter')]);
  await correct.waitFor();assert.equal(await correct.isEnabled(),true);assert.equal(requests,2);
  console.log(JSON.stringify({width,payoutPending:'polite saving status and disabled actions',keyboardRecovery:'reload after confirmation/correction uncertainty; correction cancel and Tab/Enter'}));
 }finally{release?.();await browser.close();}
 }
});

test('standalone sign-in has one main/h1, named controls and keyboard error recovery', {skip: !enabled, timeout: 120000}, async()=>{
 const {browser,page}=await fixture({width:320,height:480});try {
  await page.route('**/api/auth/login',route=>route.fulfill({status:401,json:{error:'Synthetic refusal'}}));
  await page.goto(base+'/login');
  await page.locator('astro-island[component-url*="AuthGate"]:not([ssr])').waitFor({state:'attached'});
  const input=page.getByLabel('Torn API key',{exact:true});await input.waitFor();
  assert.equal(await page.getByRole('main').count(),1);assert.equal(await page.locator('h1').count(),1);assert.equal(await page.locator('[aria-modal]').count(),0);assert.equal(await page.getByRole('navigation').count(),0);
  await page.keyboard.press('Tab');await page.keyboard.press('Enter');assert.equal(await page.locator('main').evaluate(el=>el===document.activeElement),true);
  await input.focus();await page.keyboard.type('synthetic-only-key');await page.keyboard.press('Tab');await page.keyboard.press('Space');await page.waitForFunction(()=>document.getElementById('auth-api-key-input').type==='text');assert.equal(await input.getAttribute('type'),'text');
  await page.keyboard.press('Tab');await page.keyboard.press('Enter');await page.getByRole('alert').filter({hasText:'Torn rejected this key'}).waitFor();assert.equal(await input.getAttribute('aria-invalid'),'true');assert.match(await input.getAttribute('aria-describedby'),/login-error/);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(evidenceDir)await page.screenshot({path:resolve(evidenceDir,'login-320.png'),fullPage:true});
  record({login:'standalone main/h1, no modal/background navigation, keyboard visibility toggle and401 recovery pass'});
 }finally{await browser.close();}
});

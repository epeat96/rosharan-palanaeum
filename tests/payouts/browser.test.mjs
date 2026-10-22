import { seedEffectsOff } from '../helpers/effects-consent.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const enabled=process.env.RUN_PAYOUT_BROWSER==='1';
test('current payout view hides member controls, preserves rejected drafts and never pays from navigation',{
 skip:enabled?false:'Set RUN_PAYOUT_BROWSER=1 and MOBILE_BASE_URL to an owned mobile fixture',timeout:60000,
},async()=>{
 assert.ok(process.env.MOBILE_BASE_URL,'Start tests/mobile-design/fixture and set MOBILE_BASE_URL');
 const base=new URL(process.env.MOBILE_BASE_URL);
 assert.equal(base.protocol,'http:');assert.equal(base.hostname,'127.0.0.1');assert.ok(Number(base.port)>1024);
 assert.ok(['/', '/palanaeum','/palanaeum/'].includes(base.pathname));
 assert.equal(base.username+base.password+base.search+base.hash,'');
 const {chromium}=await import('playwright');const browser=await chromium.launch({headless:true});
 try{
 for(const width of [1280,390]){
  const context=await browser.newContext({viewport:{width,height:900}});
  await seedEffectsOff(context, base.pathname);
  let capability=false,status=400,mutations=0;
  await context.addInitScript(()=>{localStorage.setItem('rosharan_auth_verified','true');localStorage.setItem('rosharan_player_name','Synthetic leader');});
  await context.route('**/*',route=>{
   const url=new URL(route.request().url());if(url.origin!==base.origin)return route.abort();
   if(url.pathname.endsWith('/api/war/payouts')){mutations++;return route.fulfill({status,json:{error:`Rejected ${status}`}});}
   if(url.pathname.includes('/api/'))return route.fulfill({json:url.pathname.endsWith('/users/me')?{id:999,name:'Synthetic leader',factionId:55523,position:capability?'Leader':'Member',hasCredential:true,can_manage_payouts:capability,can_edit_guides:capability,can_manage_reports:capability,can_manage_permissions:capability}:url.pathname.endsWith('/admin/users')?[]:{members:[]}});
   return route.continue();
  });
  const page=await context.newPage();await page.goto(base.href);assert.match(await page.title(),/Mobile fixture/);
  await page.getByText('Only faction leadership can manage payouts.',{exact:true}).waitFor();
  assert.equal(await page.getByRole('textbox',{name:'Total Budget ($):',exact:true}).count(),0);
  capability=true;await page.reload();
  const budget=page.getByRole('textbox',{name:'Total Budget ($):',exact:true});await budget.fill('11');await budget.blur();
  await page.getByRole('button',{name:'Recalculate',exact:true}).click();
  for(status of [400,401,403,404,409]){
   await page.getByRole('button',{name:/^(Retry )?Accept Payout$/}).click();
   await page.getByRole('alert').filter({hasText:`Rejected ${status}`}).waitFor();
   assert.equal(await budget.inputValue(),'11');assert.equal(await budget.isEnabled(),true);
   assert.equal(await page.locator('a[href*="addMoneyTo="]').count(),0);
  }
  assert.equal(mutations,5);
  await page.goto(new URL('?payout=accepted',base.href).href);
  const open=page.getByLabel('Open payment for Kaladin Stormblessed in Torn (new tab)').filter({visible:true});await open.waitFor();
  assert.ok((await open.getAttribute('href')).includes('addMoneyTo='));
  // Cancel the actual link click before a new tab/external payment navigation.
  await page.evaluate(()=>document.addEventListener('click',event=>{if(event.target.closest('a[href*="addMoneyTo="]'))event.preventDefault();},true));
  const before=mutations;await open.click();assert.equal(mutations,before);
  assert.equal(await page.getByRole('button',{name:'Confirm paid for Kaladin Stormblessed',exact:true}).filter({visible:true}).isEnabled(),true);
  assert.equal(await page.getByRole('button',{name:'Correct status for Kaladin Stormblessed',exact:true}).count(),0);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await context.close();
 }
 }finally{await browser.close();}
});

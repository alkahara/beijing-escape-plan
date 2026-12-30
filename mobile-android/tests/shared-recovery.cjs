const assert=require('node:assert/strict');
const {chromium}=require(process.env.BIRD_PLAYWRIGHT||'playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}}),base=process.env.BIRD_TEST_URL;
  await page.goto(base+'/#A3');await page.locator('[name=username]').fill('recover-'+Date.now());await page.locator('[name=password]').fill('local-password-2026');await page.locator('button[value=register]').click();await page.waitForURL('**/#A4');
  const own=await page.evaluate(async()=>{
   await fetch('/api/records',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'trip',data:{title:'私人手册',city:'天津',stops:[{id:'a',name:'海河',minutes:60}],notes:[{text:'私人随笔'}]}})});
   return (await(await fetch('/api/me')).json()).user.id;
  });
  let failed=true,joins=0;
  page.on('request',r=>{if(r.url().endsWith('/api/collaboration/join'))joins++});
  await page.route('**/api/collaboration',route=>route.request().method()==='GET'?route.fulfill(failed?{status:401,json:{error:'同行登录已过期'}}:{json:{items:[]}}):route.continue());
  await page.route('**/api/shared-service',route=>{if(route.request().method()==='POST')failed=false;return route.fulfill({json:{connected:true,url:'https://shared.example',username:'同行账号'}})});
  await page.goto(base+'/dev/journey/index.html?space=groups');await page.getByText('同行登录已过期',{exact:true}).first().waitFor();
  await page.locator('[data-shared=settings]').click();await page.locator('#shared-connect [name=username]').fill('同行账号');await page.locator('#shared-connect [name=password]').fill('remote-password-2026');await page.locator('#shared-connect button').click();
  await page.getByText('还没有同行计划',{exact:true}).waitFor();assert.equal(joins,0);
  const after=await page.evaluate(async()=>({user:(await(await fetch('/api/me')).json()).user,records:(await(await fetch('/api/records')).json()).items}));
  assert.equal(after.user.id,own);assert.equal(after.records.length,1);assert.equal(after.records[0].data.notes[0].text,'私人随笔');
  failed=true;await page.locator('[data-team=reload]').click();await page.locator('#team-rooms').getByText('同行登录已过期',{exact:true}).waitFor();
  failed=false;await page.locator('[data-team=reload]').click();await page.getByText('还没有同行计划',{exact:true}).waitFor();
  console.log('PASS: expired companion session keeps settings accessible, manual reconnection and retry preserve local login, private records and no automatic joins');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});

const assert=require('node:assert/strict');
const {chromium}=require(process.env.BIRD_PLAYWRIGHT||'playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}}),base=process.env.BIRD_TEST_URL;
  await page.goto(base+'/#A3');await page.locator('[name=username]').fill('local-'+Date.now());await page.locator('[name=password]').fill('local-password-2026');await page.locator('button[value=register]').click();await page.waitForURL('**/#A4');
  const initial=await page.evaluate(async()=>{
   await fetch('/api/records',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'trip',data:{title:'只在本机的旅行',city:'天津',cities:['天津'],stops:[{id:'a',name:'海河',minutes:60}],notes:[{text:'只在本机的随笔'}],status:'draft'}})});
   return (await(await fetch('/api/me')).json()).user.id;
  });
  await page.goto(base+'/dev/journey/index.html?space=groups');await page.locator('[data-shared=settings]').click();await page.locator('#shared-connect').waitFor();
  assert.equal(await page.locator('#shared-connect [name=password]').getAttribute('type'),'password');
  await page.locator('[data-close]').click();
  let connected=false,submission;
  await page.route('**/api/shared-service',async route=>{
   const request=route.request();if(request.method()==='POST'){submission=request.postDataJSON();connected=true}
   if(request.method()==='DELETE')connected=false;
   await route.fulfill({json:{connected,url:connected?'https://shared.example':'',username:connected?'同行账号':''}});
  });
  await page.locator('[data-shared=settings]').click();await page.locator('#shared-connect [name=url]').fill('https://shared.example');await page.locator('#shared-connect [name=username]').fill('同行账号');await page.locator('#shared-connect [name=password]').fill('remote-password-2026');await page.locator('#shared-connect button').click();
  await page.locator('#modal').waitFor({state:'hidden'});assert.equal(new URL(page.url()).origin,new URL(base).origin);
  assert.deepEqual(Object.keys(submission).sort(),['mode','password','url','username']);assert.ok(!JSON.stringify(submission).includes('只在本机'));
  await page.locator('[data-shared=settings]').click();await page.locator('[data-shared=disconnect]').click();await page.locator('#modal').waitFor({state:'hidden'});
  const persisted=await page.evaluate(async()=>({user:(await(await fetch('/api/me')).json()).user,items:(await(await fetch('/api/records')).json()).items}));
  assert.equal(persisted.user.id,initial);assert.equal(persisted.items.length,1);assert.equal(persisted.items[0].data.notes[0].text,'只在本机的随笔');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  let automaticJoins=0;page.on('request',request=>{if(request.url().endsWith('/api/collaboration/join'))automaticJoins++});
  await page.goto(base+'/dev/journey/index.html?space=groups&invite=abcdefghijklmnop&service='+encodeURIComponent('https://shared.example'));
  await page.locator('#shared-connect').waitFor();assert.equal(await page.locator('#shared-connect [name=url]').inputValue(),'https://shared.example');
  assert.equal(new URL(page.url()).searchParams.get('invite'),null);
  await page.locator('#shared-connect [name=username]').fill('同行账号');await page.locator('#shared-connect [name=password]').fill('remote-password-2026');await page.locator('#shared-connect button').click();
  await page.locator('#team-join').waitFor();assert.equal(await page.locator('#team-join [name=invite]').inputValue(),'abcdefghijklmnop');
  assert.equal(automaticJoins,0);assert.equal(await page.locator('#team-join [name=tripId] option').count(),1);
  console.log('PASS: companion connection settings keep local origin, local login and private library; only chosen remote credentials sent; disconnect preserves notes');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});

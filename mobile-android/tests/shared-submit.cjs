const assert=require('node:assert/strict');
const {chromium}=require(process.env.BIRD_PLAYWRIGHT||'playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}}),base=process.env.BIRD_TEST_URL;
  await page.goto(base+'/#A3');await page.locator('[name=username]').fill('submit-'+Date.now());await page.locator('[name=password]').fill('local-password-2026');await page.locator('button[value=register]').click();await page.waitForURL('**/#A4');
  await page.evaluate(()=>fetch('/api/records',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'trip',data:{title:'天津计划',city:'天津',stops:[{id:'a',name:'海河',minutes:60}]}})}));
  await page.goto(base+'/dev/journey/index.html?space=groups');
  let creates=0,comments=0,failComment=false;
  await page.route('**/api/collaboration',async route=>{
   if(route.request().method()!=='POST')return route.continue();
   creates++;await new Promise(resolve=>setTimeout(resolve,300));await route.continue();
  });
  await page.route('**/api/collaboration/*/comment',async route=>{
   comments++;await new Promise(resolve=>setTimeout(resolve,300));
   if(failComment)return route.fulfill({status:503,json:{error:'同行服务暂时不可用'}});
   await route.continue();
  });
  async function repeated(form){await page.locator(form).evaluate(f=>{for(let i=0;i<3;i++)f.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))})}
  await page.locator('[data-team=create]').click();await repeated('#team-create');await page.locator('#modal pre').waitFor();await page.locator('[data-close]').click();
  // Allow any duplicate queued submissions to reach the deliberately delayed endpoint.
  await page.waitForTimeout(1300);
  assert.equal(creates,1,'rapid submissions must create one room');
  const rooms=await page.evaluate(async()=>(await(await fetch('/api/collaboration')).json()).items);assert.equal(rooms.length,1);
  await page.locator('#team-comment textarea').fill('想在这里多待一会儿');await repeated('#team-comment');
  await page.locator('.note').getByText('想在这里多待一会儿',{exact:true}).waitFor();await page.waitForTimeout(1000);assert.equal(comments,1);
  failComment=true;await page.locator('#team-comment textarea').fill('未发送的想法');await repeated('#team-comment');
  await page.getByText('同行服务暂时不可用',{exact:true}).first().waitFor();
  assert.equal(await page.locator('#team-comment textarea').inputValue(),'未发送的想法');assert.equal(comments,2);assert.equal(await page.locator('#team-comment button').isEnabled(),true);
  failComment=false;await page.locator('#team-comment button').click();await page.locator('.note').getByText('未发送的想法',{exact:true}).waitFor();assert.equal(comments,3);
  console.log('PASS: repeated room/comment submissions write once; failed sends retain text and allow explicit retry');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});

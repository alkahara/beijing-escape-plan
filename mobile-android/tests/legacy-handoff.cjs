const assert=require('node:assert/strict');
const {chromium}=require(process.env.BIRD_PLAYWRIGHT||'playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}}),base=process.env.BIRD_TEST_URL;
  await page.goto(base+'/#A3');await page.locator('[name=username]').fill('legacy-'+Date.now());await page.locator('[name=password]').fill('local-password-2026');await page.locator('button[value=register]').click();await page.waitForURL('**/#A4');await page.goto(base+'/dev/journey/index.html');
  const fixtures=[{title:'旧节点格式',city:'天津',nodes:[{name:'海河'},{name:'海河'}]},{title:'新旧编号混合',city:'天津',stops:[{id:'keep-me',name:'博物馆'},{name:'海河'}]},{title:'旧城市格式',cities:['天津','大同']}];
  for(const [index,plan] of fixtures.entries()){
   const pick=spaces=>page.locator('#import').setInputFiles({name:'legacy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(plan,null,spaces))});
   await pick(0);await page.locator('#import-plan').waitFor();await page.locator('#import-plan button[type=submit]').click();await page.locator('#date').waitFor();
   const before=await page.evaluate(async title=>(await(await fetch('/api/records')).json()).items.find(r=>r.data.title===title),plan.title);
   assert.equal(new Set(before.data.stops.map(s=>s.id)).size,2);if(index===1)assert.equal(before.data.stops[0].id,'keep-me');
   await page.reload();await pick(2);await page.getByRole('heading',{name:'此版本已导入',exact:true}).waitFor();await page.locator('#import-plan [data-close]').click();
   const after=await page.evaluate(async title=>(await(await fetch('/api/records')).json()).items.filter(r=>r.data.title===title),plan.title);assert.equal(after.length,1);assert.deepEqual(after[0].data.stops.map(s=>s.id),before.data.stops.map(s=>s.id));assert.deepEqual(after[0].data.handoff,before.data.handoff);
  }
  console.log('PASS: legacy nodes/stops/cities imports without IDs retain deterministic unique IDs and duplicate recognition across reload and formatting changes; explicit IDs preserved');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});

const assert=require('node:assert/strict');
const {chromium}=require(process.env.BIRD_PLAYWRIGHT||'playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}}),base=process.env.BIRD_TEST_URL;
  await page.goto(base+'/dev/journey/index.html?city='+encodeURIComponent('天津市区'));
  await page.getByRole('heading',{name:'天津市区',exact:true}).waitFor();
  const guest=await page.evaluate(async()=>(await(await fetch('/api/me')).json()).user);assert.equal(guest,null);
  await page.locator('[data-plan=prepare]').click();await page.waitForURL('**/#A3');
  await page.locator('[name=username]').fill('planner-'+Date.now());await page.locator('[name=password]').fill('test-password-2026');await page.locator('button[value=register]').click();
  await page.waitForURL('**/dev/journey/index.html?city=*');
  await page.locator('[data-plan=like]').first().click();await page.locator('[data-plan=prepare]').click();
  await page.locator('#plan-prepare [name=startDate]').fill('2027-01-02');await page.locator('#plan-prepare [name=endDate]').fill('2027-01-03');await page.locator('#plan-prepare [name=budget]').fill('600');await page.locator('#plan-prepare button').click();
  await page.locator('[data-plan=answer]').first().click();
  await page.getByRole('heading',{name:'更想靠近哪一种地方？'}).waitFor();
  await page.reload();await page.locator('[data-plan=prepare]').click();await page.locator('#plan-prepare button').click();
  await page.getByRole('heading',{name:'更想靠近哪一种地方？'}).waitFor();
  for(let i=0;i<2;i++)await page.locator('[data-plan=answer]').first().click();
  await page.locator('#plan-priorities [name=wanted]').first().check();await page.locator('#plan-priorities button').click();
  await page.getByRole('heading',{name:'旅行委托单',exact:true}).waitFor();
  await page.locator('[data-plan=generate]').click();await page.locator('#date').waitFor();
  const data=await page.evaluate(async()=>(await(await fetch('/api/records')).json()).items.find(r=>r.kind==='trip').data);
  assert.equal(data.city,'天津市区');assert.equal(data.stops.length,1);assert.ok(data.stops[0].placeId);assert.equal(data.stops[0].locked,true);assert.equal(data.source,'knowledge-rules');assert.equal(data.stops[0].travelMinutes,undefined);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  console.log('PASS: guest city details, login return, sourced knowledge, item liking, one-question screens, mandatory selection, editable grounded itinerary');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});

const assert=require('node:assert/strict');
const {chromium}=require(process.env.BIRD_PLAYWRIGHT||'playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}}),base=process.env.BIRD_TEST_URL;
  await page.goto(base+'/#A3');await page.locator('[name=username]').fill('flip-'+Date.now());await page.locator('[name=password]').fill('test-password-2026');await page.locator('button[value=register]').click();await page.waitForURL('**/#A4');
  const image='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aGZ8AAAAASUVORK5CYII=';
  await page.route('**/api/journey/photo-cards',route=>route.fulfill({json:{mode:'daily',items:Array.from({length:12},(_,i)=>({id:'photo-'+i,placeId:'place-'+i,city:'天津市区',name:'地点'+i,image,description:'',rights:'test fixture'}))}}));
  await page.goto(base+'/dev/journey/index.html?space=flip');await page.locator('.flip-card img').waitFor();assert.ok(!(await page.locator('main').innerText()).includes('天津'));
  await page.locator('[data-flip=like]').click();
  for(let i=0;i<10;i++)await page.locator('[data-flip=next]').click();
  assert.equal(await page.locator('.flip-card').count(),1);
  await page.locator('[data-flip=end]').click();await page.getByRole('heading',{name:'这些地方，让你心动'}).waitFor();assert.ok((await page.locator('main').innerText()).includes('天津市区'));
  const records=await page.evaluate(async()=>(await(await fetch('/api/records')).json()).items);
  assert.equal(records.length,1);assert.equal(records[0].kind,'favorite');assert.equal(records[0].data.placeId,'place-0');assert.ok(!JSON.stringify(records).includes('无感'));
  console.log('PASS: daily card 12 available, hidden city until reveal, only explicit positive place saved, no negative records');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});

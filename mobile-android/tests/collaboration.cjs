const assert=require('node:assert/strict');
const {chromium}=require(process.env.BIRD_PLAYWRIGHT||'playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const base=process.env.BIRD_TEST_URL;
  async function person(suffix,place){
   const context=await browser.newContext({viewport:{width:390,height:844}});
   const page=await context.newPage();
   await page.goto(base+'/#A3');
   await page.locator('[name=username]').fill('team-'+Date.now()+suffix);
   await page.locator('[name=password]').fill('test-password-2026');
   await page.locator('button[value=register]').click();await page.waitForURL('**/#A4');
   await page.goto(base+'/dev/journey/index.html');
   await page.getByRole('button',{name:'创建旅行',exact:true}).click();
   await page.locator('#new [name=title]').fill('天津'+suffix);
   await page.locator('#new [name=city]').fill('天津');
   await page.locator('#new [name=name]').fill(place);
   await page.locator('#new button').click();await page.locator('#date').waitFor();
   await page.locator('[data-group-home]').click();
   return page;
  }
  const a=await person('a','海河'),b=await person('b','博物馆');
  await a.locator('[data-team=create]').click();await a.locator('#team-create button').click();
  const invite=await a.locator('#modal pre').textContent();
  await a.locator('[data-close]').click();
  await b.locator('[data-team=join]').click();await b.locator('[name=invite]').fill(invite);
  await b.locator('#team-join button').click();
  await b.locator('.card').filter({has:b.getByRole('heading',{name:'海河',exact:true})}).locator('[data-team=yes]').click();
  await a.locator('[data-team=refresh]').click();
  const museum=a.locator('.card').filter({has:a.getByRole('heading',{name:'博物馆',exact:true})});
  await museum.locator('[data-team=yes]').click();
  await museum.locator('[data-team=edit]').click();
  await a.locator('#team-edit [name=minutes]').fill('90');await a.locator('#team-edit button').first().click();
  await a.getByRole('heading',{name:'修改批注'}).waitFor();
  await a.locator('[data-team=confirm]').click();
  await b.locator('[data-team=refresh]').click();await b.locator('[data-team=confirm]').click();
  try{await b.locator('[data-team=copy]').waitFor()}catch(error){console.error('COLLABORATION',await a.locator('main').innerText(),await b.locator('main').innerText(),await b.evaluate(async()=>(await(await fetch('/api/collaboration')).json())));throw error}
  assert.equal(await b.getByRole('heading',{name:'修改批注'}).count(),0);
  await b.locator('[data-team=copy]').click();await b.getByRole('heading',{name:'我的旅行',exact:true}).waitFor();
  await a.locator('[data-team=refresh]').click();await a.locator('[data-team=copy]').click();
  await a.getByRole('heading',{name:'我的旅行',exact:true}).waitFor();
  const trips=await a.evaluate(async()=> (await (await fetch('/api/records')).json()).items.filter(r=>r.kind==='trip'));
  const copy=trips.find(t=>t.data.sharedSource);
  assert.equal(copy.data.stops.length,2);assert.equal(copy.data.status,'ready');
  for(const page of [a,b])assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  console.log('PASS: two accounts, invitation, asynchronous votes, node edit, change annotations, same-version confirmation, independent handbooks, mobile layout');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});

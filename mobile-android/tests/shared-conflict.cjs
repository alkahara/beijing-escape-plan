const assert=require('node:assert/strict');
const {chromium}=require(process.env.BIRD_PLAYWRIGHT||'playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}}),base=process.env.BIRD_TEST_URL;
  await page.goto(base+'/#A3');await page.locator('[name=username]').fill('conflict-'+Date.now());await page.locator('[name=password]').fill('local-password-2026');await page.locator('button[value=register]').click();await page.waitForURL('**/#A4');
  const room=await page.evaluate(async()=>{
   const call=async(path,data)=>(await(await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})).json());
   const trip=await call('records',{kind:'trip',data:{title:'天津冲突',city:'天津',stops:[{id:'a',name:'海河',minutes:60}]}});
   return (await call('collaboration',{tripId:trip.id})).room;
  });
  await page.goto(base+'/dev/journey/index.html?space=groups');await page.locator('[data-team=open]').click();await page.locator('[data-team=edit]').click();
  await page.locator('#team-edit [name=minutes]').fill('95');
  // A separate client changes the shared edition while the editor remains open.
  const latest=(await(await page.request.get(base+'/api/collaboration/'+room.id)).json()).room;
  const changed=await page.request.post(base+'/api/collaboration/'+room.id+'/date',{data:{revision:latest.revision,date:'2027-01-03'}});assert.equal(changed.status(),200);
  let edits=0;page.on('request',r=>{if(r.url().endsWith('/edit'))edits++});
  await page.locator('#team-edit button').first().click();await page.locator('[data-team=recover-edit]').waitFor();
  assert.equal(await page.locator('#team-edit [name=minutes]').inputValue(),'95');assert.equal(edits,1);
  await page.locator('[data-team=recover-edit]').click();await page.locator('[data-latest-edit]').waitFor();assert.match(await page.locator('[data-latest-edit]').textContent(),/60 分钟/);
  assert.equal(await page.locator('#team-edit [name=minutes]').inputValue(),'95');assert.equal(edits,1,'refresh must not resend edit');
  const before=(await(await page.request.get(base+'/api/collaboration/'+room.id)).json()).room;assert.equal(before.items[0].node.minutes,60);
  await page.locator('#team-edit button').first().click();await page.getByRole('heading',{name:'修改批注'}).waitFor();assert.equal(edits,2);
  const after=(await(await page.request.get(base+'/api/collaboration/'+room.id)).json()).room;assert.equal(after.items[0].node.minutes,95);assert.equal(after.date,'2027-01-03');
  await page.locator('[data-team=edit]').click();await page.locator('#team-edit [name=minutes]').fill('150');await page.locator('[data-team=unlock]').click();await page.waitForFunction(()=>!document.querySelector('#modal').open);await page.waitForTimeout(400);
  assert.equal(edits,2,'cancel must not submit the edit form');
  const cancelled=(await(await page.request.get(base+'/api/collaboration/'+room.id)).json()).room;assert.equal(cancelled.items[0].node.minutes,95);
  console.log('PASS: stale edit recovery requires explicit save; cancel releases editor without sending an edit or changing the node');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});

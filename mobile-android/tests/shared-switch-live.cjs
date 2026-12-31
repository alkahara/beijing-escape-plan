const assert=require('node:assert/strict');
const {chromium}=require(process.env.BIRD_PLAYWRIGHT||'playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}}),base=process.env.BIRD_TEST_URL,remote=process.env.BIRD_SHARED_TEST_URL;
  assert.ok(remote?.startsWith('https://localhost:'));
  await page.goto(base+'/#A3');await page.locator('[name=username]').fill('live-local');await page.locator('[name=password]').fill('local-password-2026');await page.locator('button[value=register]').click();await page.waitForURL('**/#A4');
  const own=await page.evaluate(async()=>{
   await fetch('/api/records',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'trip',data:{title:'天津同行',city:'天津',cities:['天津'],stops:[{id:'river',name:'海河',minutes:60}],notes:[{text:'live-private-note'}]}})});return (await(await fetch('/api/me')).json()).user.id;
  });
  await page.goto(base+'/dev/journey/index.html?space=groups');
  async function connect(name,mode){
   await page.locator('[data-shared=settings]').click();await page.locator('#shared-connect [name=url]').fill(remote);await page.locator('#shared-connect [name=username]').fill(name);await page.locator('#shared-connect [name=password]').fill('remote-password-2026');await page.locator('#shared-connect [name=mode]').selectOption(mode);await page.locator('#shared-connect button').click();await page.locator('#modal').waitFor({state:'hidden'});
  }
  await connect('live-alpha','register');await page.locator('[data-team=create]').click();await page.locator('#team-create button').click();const invite=await page.locator('#modal pre').textContent();await page.locator('#modal [data-close]').click();await page.locator('#app #team-comment textarea').fill('甲账号的草稿');
  const roomA=(await(await page.request.get(base+'/api/collaboration')).json()).items[0];
  await connect('live-beta','register');await page.getByText('还没有同行计划',{exact:true}).waitFor();await page.locator('[data-team=join]').click();await page.locator('#team-join [name=invite]').fill(invite);await page.locator('#team-join button').click();await page.locator('#app #team-comment').waitFor();assert.equal(await page.locator('#app #team-comment textarea').inputValue(),'');
  const roomB=(await(await page.request.get(base+'/api/collaboration')).json()).items[0];assert.equal(roomB.id,roomA.id);
  await page.locator('#app #team-comment textarea').fill('乙账号的草稿');await connect('live-beta','login');await page.locator('[data-team=open]').click();await page.locator('#app #team-comment').waitFor();assert.equal(await page.locator('#app #team-comment textarea').inputValue(),'乙账号的草稿');
  await page.locator('[data-shared=settings]').click();await page.locator('[data-shared=disconnect]').click();await page.getByText('还没有同行计划',{exact:true}).waitFor();
  await connect('live-alpha','login');await page.locator('[data-team=open]').click();await page.locator('#app #team-comment').waitFor();assert.equal(await page.locator('#app #team-comment textarea').inputValue(),'');
  const me=(await(await page.request.get(base+'/api/me')).json()).user,records=(await(await page.request.get(base+'/api/records')).json()).items;assert.equal(me.id,own);assert.equal(records.length,1);assert.equal(records[0].data.notes[0].text,'live-private-note');assert.equal((await(await page.request.get(base+'/api/shared-service')).json()).username,'live-alpha');
  console.log('PASS: real HTTPS companion registration/login, two remote identities in one room, changed-identity draft isolation, same-identity reconnect, disconnect and unchanged local identity/private record');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});

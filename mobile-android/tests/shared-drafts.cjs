const assert=require('node:assert/strict');
const {chromium}=require(process.env.BIRD_PLAYWRIGHT||'playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}}),base=process.env.BIRD_TEST_URL;
  await page.addInitScript(()=>{const interval=window.setInterval;window.setInterval=(fn,ms,...args)=>interval(fn,ms===5000?100:ms,...args)});
  await page.goto(base+'/#A3');await page.locator('[name=username]').fill('draft-'+Date.now());await page.locator('[name=password]').fill('local-password-2026');await page.locator('button[value=register]').click();await page.waitForURL('**/#A4');
  const rooms=await page.evaluate(async()=>{
   const call=async(path,data)=>(await(await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})).json());
   const result=[];
   for(const name of ['天津一','天津二']){
    const trip=await call('records',{kind:'trip',data:{title:name,city:'天津',stops:[{id:'a',name:'海河',minutes:60},{id:'b',name:'博物馆',minutes:60}]}});
    result.push((await call('collaboration',{tripId:trip.id})).room);
   }
   return result;
  });
  await page.goto(base+'/dev/journey/index.html?space=groups');await page.locator('[data-team=open][data-key="'+rooms[0].id+'"]').click();
  const draft=page.locator('#app #team-comment textarea');
  async function refresh(){const previous=await draft.elementHandle();await page.locator('[data-team=refresh]').click();await page.waitForFunction(el=>!el.isConnected,previous)}
  await draft.fill('还没有发送的讨论');await refresh();
  assert.equal(await draft.inputValue(),'还没有发送的讨论','manual refresh must preserve draft');
  await page.locator('[data-team=discuss]').first().click();await page.locator('#modal textarea').fill('海河的单独留言');await page.locator('#modal [data-close]').click();
  await page.locator('[data-team=discuss]').nth(1).click();assert.equal(await page.locator('#modal textarea').inputValue(),'');await page.locator('#modal [data-close]').click();
  await page.locator('[data-team=discuss]').first().click();assert.equal(await page.locator('#modal textarea').inputValue(),'海河的单独留言');await page.locator('#modal [data-close]').click();
  await page.locator('[data-group-home]').click();await page.locator('[data-team=open][data-key="'+rooms[1].id+'"]').click();assert.equal(await draft.inputValue(),'');
  await page.locator('[data-group-home]').click();await page.locator('[data-team=open][data-key="'+rooms[0].id+'"]').click();assert.equal(await draft.inputValue(),'还没有发送的讨论');
  await draft.fill('');await draft.blur();
  let release,arrived;const held=new Promise(resolve=>arrived=resolve),gate=new Promise(resolve=>release=resolve);
  await page.evaluate(async id=>{const room=(await(await fetch('/api/collaboration/'+id)).json()).room;await fetch('/api/collaboration/'+id+'/date',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:room.revision,date:'2027-01-02'})})},rooms[0].id);
  await page.route('**/api/collaboration/'+rooms[0].id,async route=>{const response=await route.fetch();arrived();await gate;await route.fulfill({response})});
  await held;await draft.fill('刷新请求途中开始输入');release();await page.waitForTimeout(350);
  assert.equal(await draft.inputValue(),'刷新请求途中开始输入');assert.equal(await draft.evaluate(el=>document.activeElement===el),true,'in-flight polling must not replace focused editor');
  await page.unroute('**/api/collaboration/'+rooms[0].id);await draft.blur();await page.getByText(/2027-01-02/).waitFor();assert.equal(await draft.inputValue(),'刷新请求途中开始输入');
  await page.locator('#app #team-comment button').click();await page.locator('.note').getByText('刷新请求途中开始输入',{exact:true}).waitFor();assert.equal(await draft.inputValue(),'');
  await refresh();assert.equal(await draft.inputValue(),'');
  let releaseSend,sendArrived;const sending=new Promise(resolve=>sendArrived=resolve),sendGate=new Promise(resolve=>releaseSend=resolve);
  await page.route('**/api/collaboration/'+rooms[0].id+'/comment',async route=>{sendArrived();await sendGate;await route.continue()});
  await draft.fill('正在发送的一段');await page.locator('#app #team-comment button').click();await sending;await draft.fill('发送期间新写的一段');releaseSend();
  await page.locator('.note').getByText('正在发送的一段',{exact:true}).waitFor();assert.equal(await draft.inputValue(),'发送期间新写的一段');
  await page.unroute('**/api/collaboration/'+rooms[0].id+'/comment');await page.locator('#app #team-comment button').click();await page.locator('.note').getByText('发送期间新写的一段',{exact:true}).waitFor();assert.equal(await draft.inputValue(),'');
  console.log('PASS: room/node drafts survive refresh and navigation without cross-room leakage; polling preserves focus; sending clears only the submitted text');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});

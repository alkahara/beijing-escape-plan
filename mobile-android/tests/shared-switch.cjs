const assert=require('node:assert/strict');
const {chromium}=require(process.env.BIRD_PLAYWRIGHT||'playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}}),base=process.env.BIRD_TEST_URL;
  await page.goto(base+'/#A3');await page.locator('[name=username]').fill('switch-'+Date.now());await page.locator('[name=password]').fill('local-password-2026');await page.locator('button[value=register]').click();await page.waitForURL('**/#A4');
  const template=await page.evaluate(async()=>{
   const call=async(path,data)=>(await(await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})).json());
   const trip=await call('records',{kind:'trip',data:{title:'私人计划',city:'天津',notes:[{text:'留在本机'}],stops:[{id:'a',name:'海河',minutes:60}]}});return (await call('collaboration',{tripId:trip.id})).room;
  });
  let account='甲号',hold=false,arrived,release;const held=new Promise(resolve=>arrived=resolve),gate=new Promise(resolve=>release=resolve);
  const room=()=>({...structuredClone(template),title:account+'的同行',revision:account==='甲号'?20:1});
  await page.route('**/api/shared-service',route=>{if(route.request().method()==='POST')account=route.request().postDataJSON().username;return route.fulfill({json:{connected:true,url:'https://shared.example',username:account}})});
  await page.route('**/api/collaboration',route=>route.fulfill({json:{items:[room()]}}));
  await page.route('**/api/collaboration/'+template.id,async route=>{const result=room();if(hold){hold=false;arrived();await gate}await route.fulfill({json:{room:result}})});
  await page.goto(base+'/dev/journey/index.html?space=groups');await page.locator('[data-team=open]').click();await page.getByRole('heading',{name:'甲号的同行',exact:true}).waitFor();await page.locator('#app #team-comment textarea').fill('甲的未发送留言');
  hold=true;await page.locator('[data-team=refresh]').click();await held;
  async function connect(name){await page.locator('[data-shared=settings]').click();await page.locator('#shared-connect [name=username]').fill(name);await page.locator('#shared-connect [name=password]').fill('remote-password-2026');await page.locator('#shared-connect button').click();await page.locator('#modal').waitFor({state:'hidden'})}
  await connect('乙号');await page.locator('[data-team=open]').getByText('乙号的同行',{exact:true}).waitFor();release();await page.waitForTimeout(200);assert.equal(await page.getByRole('heading',{name:'甲号的同行',exact:true}).count(),0);
  await page.locator('[data-team=open]').click();await page.getByRole('heading',{name:'乙号的同行',exact:true}).waitFor();assert.equal(await page.locator('#app #team-comment textarea').inputValue(),'');
  await page.locator('#app #team-comment textarea').fill('乙的新留言');await connect('乙号');await page.locator('[data-team=open]').click();await page.getByRole('heading',{name:'乙号的同行',exact:true}).waitFor();assert.equal(await page.locator('#app #team-comment textarea').inputValue(),'乙的新留言');
  const own=(await(await page.request.get(base+'/api/records')).json()).items;assert.equal(own.length,1);assert.equal(own[0].data.notes[0].text,'留在本机');
  console.log('PASS: changed companion account clears old room/draft, rejects delayed old response even with same room ID/lower revision; reconnecting same identity preserves draft and local records');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});

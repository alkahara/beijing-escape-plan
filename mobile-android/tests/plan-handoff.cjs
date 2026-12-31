const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {chromium}=require(process.env.BIRD_PLAYWRIGHT||'playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const base=process.env.BIRD_TEST_URL;
  async function user(label,width){const context=await browser.newContext({viewport:{width,height:844}}),page=await context.newPage();await page.goto(base+'/#A3');await page.locator('[name=username]').fill(label+Date.now());await page.locator('[name=password]').fill('local-password-2026');await page.locator('button[value=register]').click();await page.waitForURL('**/#A4');return page}
  const desktop=await user('desktop-',1280);
  const record=await desktop.evaluate(async()=> (await(await fetch('/api/records',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'trip',data:{title:'电脑准备的天津计划',city:'天津',date:'2027-01-04',status:'draft',stops:[{id:'river-id',name:'海河',minutes:60,latitude:39.13,longitude:117.2,state:'done'},{id:'museum-id',name:'博物馆',minutes:90,state:'pending'}],notes:[{text:'私人随笔不可交接'}],expenses:[{amount:20}]}})})).json()));
  await desktop.goto(base+'/dev/journey/index.html?trip='+record.id);
  const downloaded=desktop.waitForEvent('download');await desktop.locator('[data-action=export]').click();const file=await downloaded,buffer=await fs.readFile(await file.path());const exported=JSON.parse(buffer.toString());assert.equal(exported.notes,undefined);assert.equal(exported.expenses,undefined);
  const phone=await user('phone-',390);await phone.goto(base+'/dev/journey/index.html');
  const read=async()=> (await(await phone.request.get(base+'/api/records')).json()).items;
  const pick=()=>phone.locator('#import').setInputFiles({name:'plan.json',mimeType:'application/json',buffer});
  await pick();await phone.getByRole('heading',{name:'导入计划',exact:true}).waitFor();assert.equal((await read()).length,0);await phone.locator('#modal').getByText('部分地点坐标',{exact:true}).waitFor();
  await phone.locator('#import-plan [data-close]').click();assert.equal((await read()).length,0);
  await pick();await phone.locator('#import-plan').waitFor();await phone.locator('#import-plan').evaluate(form=>{form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))});await phone.locator('#date').waitFor();
  const imported=(await read());assert.equal(imported.length,1);assert.equal(imported[0].data.city,'天津');assert.equal(imported[0].data.date,'2027-01-04');assert.deepEqual(imported[0].data.stops.map(s=>s.id),['river-id','museum-id']);assert.ok(imported[0].data.stops.every(s=>s.state==='pending'));assert.deepEqual(imported[0].data.notes,[]);assert.deepEqual(imported[0].data.expenses,[]);
  await phone.reload();await phone.locator('[data-id="'+imported[0].id+'"]').click();await phone.locator('#date').waitFor();assert.equal(await phone.locator('#date').inputValue(),'2027-01-04');
  const original=(await(await desktop.request.get(base+'/api/records')).json()).items;assert.equal(original[0].data.notes[0].text,'私人随笔不可交接');
  console.log('PASS: desktop export and mobile-sized import preview, cancel without writes, explicit one-time save, stable stop IDs, fresh progress, private records excluded and reopen');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});

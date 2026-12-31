const assert=require('node:assert/strict'),fs=require('node:fs/promises');
const {chromium}=require(process.env.BIRD_PLAYWRIGHT||'playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const base=process.env.BIRD_TEST_URL,phoneBase=process.env.BIRD_PHONE_TEST_URL||base;
  async function user(label,width,origin=base){const context=await browser.newContext({viewport:{width,height:844}}),page=await context.newPage();await page.goto(origin+'/#A3');await page.locator('[name=username]').fill(label+Date.now());await page.locator('[name=password]').fill('local-password-2026');await page.locator('button[value=register]').click();await page.waitForURL('**/#A4');return page}
  const desktop=await user('desktop-',1280);
  const record=await desktop.evaluate(async()=> (await(await fetch('/api/records',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'trip',data:{title:'电脑准备的天津计划',city:'天津',date:'2027-01-04',status:'draft',stops:[{id:'river-id',name:'海河',minutes:60,latitude:39.13,longitude:117.2,state:'done'},{id:'museum-id',name:'博物馆',minutes:90,state:'pending'}],notes:[{text:'私人随笔不可交接'}],expenses:[{amount:20}]}})})).json()));
  await desktop.goto(base+'/dev/journey/index.html?trip='+record.id);
  const downloaded=desktop.waitForEvent('download');await desktop.locator('[data-action=export]').click();const file=await downloaded,buffer=await fs.readFile(await file.path());const exported=JSON.parse(buffer.toString());assert.equal(exported.notes,undefined);assert.equal(exported.expenses,undefined);
  const phone=await user('phone-',390,phoneBase);await phone.goto(phoneBase+'/dev/journey/index.html');
  const read=async()=> (await(await phone.request.get(phoneBase+'/api/records')).json()).items;
  const pick=()=>phone.locator('#import').setInputFiles({name:'plan.json',mimeType:'application/json',buffer});
  await pick();await phone.getByRole('heading',{name:'导入计划',exact:true}).waitFor();assert.equal((await read()).length,0);await phone.locator('#modal').getByText('部分地点坐标',{exact:true}).waitFor();
  await phone.locator('#import-plan [data-close]').click();assert.equal((await read()).length,0);
  await pick();await phone.locator('#import-plan').waitFor();await phone.locator('#import-plan').evaluate(form=>{form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}));form.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true}))});await phone.locator('#date').waitFor();
  const imported=(await read());assert.equal(imported.length,1);assert.equal(imported[0].data.city,'天津');assert.equal(imported[0].data.date,'2027-01-04');assert.deepEqual(imported[0].data.stops.map(s=>s.id),['river-id','museum-id']);assert.ok(imported[0].data.stops.every(s=>s.state==='pending'));assert.deepEqual(imported[0].data.notes,[]);assert.deepEqual(imported[0].data.expenses,[]);
  await phone.reload();await phone.locator('[data-id="'+imported[0].id+'"]').click();await phone.locator('#date').waitFor();assert.equal(await phone.locator('#date').inputValue(),'2027-01-04');
  const original=(await(await desktop.request.get(base+'/api/records')).json()).items;assert.equal(original[0].data.notes[0].text,'私人随笔不可交接');
  assert.equal(exported.handoff.sourceId,record.id);assert.match(exported.handoff.revision,/^[a-f0-9]{64}$/);assert.deepEqual(imported[0].data.handoff,exported.handoff);
  const nextDownload=desktop.waitForEvent('download');await desktop.locator('[data-action=export]').click();const nextFile=await nextDownload;const same=JSON.parse(await fs.readFile(await nextFile.path(),'utf8'));assert.deepEqual(same.handoff,exported.handoff,'unchanged export retains source and content revision');
  const privateData={...imported[0].data,status:'travelling',notes:[{text:'手机独立记录'}]};privateData.stops[0].state='arrived';await phone.request.patch(phoneBase+'/api/records/'+imported[0].id,{data:{data:privateData}});
  await pick();await phone.getByRole('heading',{name:'此版本已导入',exact:true}).waitFor();assert.equal(await phone.getByRole('button',{name:'另存一份',exact:true}).count(),1);await phone.locator('#import-plan [data-close]').click();
  assert.equal((await read()).length,1);assert.equal((await read())[0].data.notes[0].text,'手机独立记录');assert.equal((await read())[0].data.stops[0].state,'arrived');
  const tampered={...exported,title:'被手动修改的标题'};await phone.locator('#import').setInputFiles({name:'changed.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(tampered))});await phone.getByText('计划内容与版本标记不一致，请重新导出',{exact:true}).waitFor();assert.equal((await read()).length,1);
  const revised=structuredClone(original[0].data);revised.stops[0].minutes=95;await desktop.request.patch(base+'/api/records/'+record.id,{data:{data:revised}});await desktop.reload();await desktop.locator('#date').waitFor();
  const changedDownload=desktop.waitForEvent('download');await desktop.locator('[data-action=export]').click();const changedFile=await changedDownload,changedBuffer=await fs.readFile(await changedFile.path()),changed=JSON.parse(changedBuffer.toString());assert.equal(changed.handoff.sourceId,exported.handoff.sourceId);assert.notEqual(changed.handoff.revision,exported.handoff.revision);
  await phone.locator('#import').setInputFiles({name:'new-version.json',mimeType:'application/json',buffer:changedBuffer});await phone.getByRole('heading',{name:'已有同来源计划',exact:true}).waitFor();await phone.locator('#import-plan [data-close]').click();assert.equal((await read()).length,1);
  await phone.evaluate(()=>{window.nativeSaves=[];window.ZhuyeAndroid={save:(name,mime,encoded)=>window.nativeSaves.push({name,mime,encoded})}});
  await phone.locator('[data-action=export]').click();await phone.waitForFunction(()=>window.nativeSaves.length===1);
  const saved=await phone.evaluate(()=>window.nativeSaves[0]),nativePlan=JSON.parse(Buffer.from(saved.encoded,'base64').toString('utf8'));
  assert.equal(saved.mime,'application/json');assert.equal(saved.name,'电脑准备的天津计划.json');assert.equal(nativePlan.title,'电脑准备的天津计划');assert.equal(nativePlan.notes,undefined);assert.equal(nativePlan.expenses,undefined);assert.equal(nativePlan.handoff.sourceId,record.id);
  console.log('PASS: desktop file download and mobile native-save dispatch preserve Chinese JSON/source IDs; import preview, repeated versions and private record isolation');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});

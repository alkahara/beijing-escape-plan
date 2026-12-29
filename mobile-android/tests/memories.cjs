const assert=require('node:assert/strict');
const {chromium}=require(process.env.BIRD_PLAYWRIGHT||'playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-swiftshader']});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}}),base=process.env.BIRD_TEST_URL;
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/#A3');await page.locator('[name=username]').fill('memory-'+Date.now());await page.locator('[name=password]').fill('test-password-2026');await page.locator('button[value=register]').click();await page.waitForURL('**/#A4');
  const created=await page.evaluate(async()=>{
   const canvas=document.createElement('canvas');canvas.width=80;canvas.height=80;const ctx=canvas.getContext('2d');ctx.fillStyle='#88a87d';ctx.fillRect(0,0,80,80);
   const stored=await(await fetch('/api/media',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({image:canvas.toDataURL('image/jpeg')})})).json();
   const data={title:'河边的一天',city:'天津',cities:['天津'],date:'2027-01-02',status:'finished',stops:[{id:'river',name:'海河',minutes:60,state:'done',longitude:117.202,latitude:39.135}],notes:[{id:'photo-1',stopId:'river',text:'河边坐了一会儿',image:stored.url,at:'2027-01-02T12:00:00Z'}],expenses:[]};
   const result=await(await fetch('/api/records',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'trip',data})})).json();return{tripId:result.id,image:stored.url};
  });
  const stranger=await browser.newContext();const response=await stranger.request.get(base+created.image);assert.equal(response.status(),401);await stranger.close();
  await page.goto(base+'/dev/journey/index.html');await page.locator('[data-memory=home]').click();
  await page.locator('.memory-menu').waitFor();
  assert.equal(await page.locator('.memory-menu button').count(),5);
  await page.locator('[data-memory=footprints]').click();
  try{await page.locator('.city-pin.lit').first().waitFor({timeout:12000})}catch(error){console.error('MAP',await page.locator('main').innerText(),errors,await page.evaluate(()=>({maplibre:typeof maplibregl,provinces:typeof TRAVEL_PROVINCES,client:document.getElementById('memory-map')?.getBoundingClientRect().toJSON()})));throw error}
  await page.locator('#memory-points [data-memory=city]').first().click();await page.locator('[data-memory=trip]').click();
  await page.locator('.memory-pin').waitFor();assert.ok((await page.locator('.memory-pin').innerText()).includes('河边坐了一会儿'));
  await page.locator('[data-memory=home]').first().click();await page.locator('[data-memory=studio]').click();
  await page.locator('#studio-trip').selectOption(created.tripId);await page.locator('[data-photo]').check();
  await page.locator('[data-studio=template][data-value=nine]').click();await page.locator('[data-studio=preview]').click();
  await page.getByText('模板需要 9 张照片，当前选择 1 张',{exact:true}).waitFor();
  await page.locator('[data-studio=template][data-value=postcard]').click();await page.locator('#studio-caption').fill('天津 · 河边的照片');await page.locator('[data-studio=preview]').click();await page.locator('#studio-canvas:visible').waitFor();
  assert.ok(await page.locator('#studio-canvas').evaluate(c=>c.height>300));
  await page.locator('[data-studio=save]').click();await page.getByText('草稿已保存',{exact:true}).waitFor();
  await page.reload();await page.locator('[data-memory=home]').click();await page.locator('[data-memory=studio]').click();await page.locator('[data-studio=draft]').click();
  assert.equal(await page.locator('#studio-caption').inputValue(),'天津 · 河边的照片');
  let generations=0;page.on('request',request=>{if(request.url().endsWith('/api/journey/caption'))generations++});
  await page.locator('[data-caption=generate]').click();await page.locator('#caption-consent [data-close]').click();assert.equal(generations,0);
  await page.locator('[data-caption=generate]').click();await page.locator('#caption-consent [name=note]').check();await page.locator('#caption-consent button.primary').click();
  await page.locator('#caption-apply').waitFor();assert.ok((await page.locator('#caption-result').inputValue()).includes('河边坐了一会儿'));
  await page.locator('#caption-apply').click();assert.equal(generations,1);
  await page.goto(base+'/dev/journey/index.html?trip='+created.tripId);await page.locator('[data-edit-observation]').click();
  await page.locator('#observation-edit [name=text]').fill('后来补充的随笔');await page.locator('#observation-edit button.primary').click();
  await page.locator('#observation-edit').waitFor({state:'hidden'});
  const corrected=await page.evaluate(async()=>(await(await fetch('/api/records')).json()).items.find(r=>r.kind==='trip').data);
  assert.equal(corrected.notes[0].text,'后来补充的随笔');assert.equal(corrected.notes[0].association,'manual');assert.equal(corrected.stops[0].state,'done');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));assert.deepEqual(errors,[]);
  console.log('PASS: private media isolation, five footprints entries, national/city/trip photo map, real coordinates, photo count validation, canvas preview and persistent creative draft');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});

const assert=require('node:assert/strict');
const {chromium}=require(process.env.BIRD_PLAYWRIGHT||'playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}}),base=process.env.BIRD_TEST_URL;
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await page.goto(base+'/#A3');await page.locator('[name=username]').fill('story-'+Date.now());await page.locator('[name=password]').fill('test-password-2026');await page.locator('button[value=register]').click();await page.waitForURL('**/#A4');
  const id=await page.evaluate(async()=>{
   const data={title:'天津的回忆',city:'天津',date:'2027-01-02',status:'finished',stops:[{id:'a',name:'海河',state:'done',minutes:60},{id:'b',name:'私人章节',state:'done',minutes:30}],notes:[{id:'one',stopId:'a',text:'坐了一会儿'},{id:'two',stopId:'b',text:'不分享的随笔'}],expenses:[]};
   return (await(await fetch('/api/records',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'trip',data})})).json()).id;
  });
  await page.goto(base+'/dev/journey/index.html');await page.locator('[data-id="'+id+'"]').click();await page.locator('#create-story').click();
  assert.equal(await page.locator('[name=chapter]:checked').count(),0);
  await page.locator('[name=chapter][value="0"]').check();await page.locator('[name=text-0]').fill('只分享这一章');
  await page.locator('button[value=preview]').click();await page.locator('#story-export').waitFor();
  const preview=await page.locator('#modal').innerText();assert.ok(preview.includes('只分享这一章'));assert.ok(!preview.includes('不分享的随笔'));assert.ok(!preview.includes('私人章节'));
  const download=page.waitForEvent('download');await page.locator('#story-export').click();assert.ok((await download).suggestedFilename().endsWith('.html'));
  await page.locator('[data-close]').click();await page.locator('button[value=save]').click();await page.getByText('分享游记已保存',{exact:true}).waitFor();
  const records=await page.evaluate(async()=>(await(await fetch('/api/records')).json()).items);
  const original=records.find(r=>r.id===id),story=records.find(r=>r.kind==='story');
  assert.equal(original.data.notes[0].text,'坐了一会儿');assert.equal(story.data.chapters.length,1);assert.equal(story.data.chapters[0].text,'只分享这一章');assert.ok(!JSON.stringify(story).includes('不分享的随笔'));
  await page.reload();await page.locator('[data-memory=home]').click();await page.locator('[data-memory=library]').click();await page.locator('[data-story-id="'+story.id+'"]').click();assert.equal(await page.locator('[name=text-0]').inputValue(),'只分享这一章');
  assert.deepEqual(errors,[]);console.log('PASS: explicit chapter selection, independent editing, no unselected private material, local export, persistent story');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});

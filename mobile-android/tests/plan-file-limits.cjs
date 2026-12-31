const assert=require('node:assert/strict');
const {chromium}=require(process.env.BIRD_PLAYWRIGHT||'playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}}),base=process.env.BIRD_TEST_URL;
  await page.goto(base+'/#A3');await page.locator('[name=username]').fill('limits-'+Date.now());await page.locator('[name=password]').fill('local-password-2026');await page.locator('button[value=register]').click();await page.waitForURL('**/#A4');await page.goto(base+'/dev/journey/index.html');
  for(const id of [12,{},[],true,' ', 'x'.repeat(101)]){
   await page.locator('#import').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({title:'异常编号',city:'天津',stops:[{name:'海河',id}]}))});
   await page.getByText('地点编号须为1至100个字符',{exact:true}).waitFor();assert.equal(await page.locator('#import-plan').count(),0);
  }
  assert.equal((await(await page.request.get(base+'/api/records')).json()).items.length,0);
  await page.evaluate(()=>{
   active={id:'limits-trip',data:{title:'过大计划',city:'天津',stops:Array.from({length:100},(_,i)=>({id:'stop-'+i,name:'地点'+i,minutes:60,intro:'字'.repeat(3000),sources:Array.from({length:20},()=>({title:'来源',url:'https://example.com/'+ 'a'.repeat(1900)}))}))}};
   view='edit';render();window.nativeSaves=[];window.ZhuyeAndroid={save:(...args)=>window.nativeSaves.push(args)};
  });
  let downloads=0;page.on('download',()=>downloads++);await page.locator('[data-action=export]').click();await page.getByText('计划文件超过1 MB，请精简后导出',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>window.nativeSaves.length),0);assert.equal(downloads,0);
  assert.equal((await(await page.request.get(base+'/api/records')).json()).items.length,0);
  console.log('PASS: malformed stop IDs rejected before preview/write; oversized export does not invoke native save or produce an unimportable download');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});

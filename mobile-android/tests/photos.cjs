const assert=require('node:assert/strict');
const {chromium}=require(process.env.BIRD_PLAYWRIGHT||'playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}}),base=process.env.BIRD_TEST_URL;
  await page.goto(base+'/dev/journey/index.html?city='+encodeURIComponent('济南'));
  const card=page.locator('article.card').filter({has:page.getByRole('heading',{name:'趵突泉景区',exact:true})});
  await card.locator('img').waitFor();await card.locator('img').evaluate(img=>img.decode());
  await card.getByText('照片来源',{exact:true}).click();assert.ok((await card.innerText()).includes('George Wenn'));
  await card.getByRole('button',{name:'查看详情',exact:true}).click();await page.locator('#modal img').evaluate(img=>img.decode());
  assert.equal(await page.locator('#modal [data-plan=like]').count(),1);await page.locator('#modal [data-close]').click();
  await page.goto(base+'/dev/journey/index.html?space=flip');await page.locator('.flip-card img').waitFor();await page.locator('.flip-card img').evaluate(img=>img.decode());
  assert.ok((await page.locator('.flip-card img').getAttribute('src')).startsWith('/dev/assets/curated-photos/'));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  console.log('PASS: real packaged photographs render, authors and licenses available, mobile attraction details and public photo cards');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});

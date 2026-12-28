const assert = require('node:assert/strict');
const fs = require('node:fs');
const { chromium } = require(process.env.BIRD_PLAYWRIGHT || 'playwright-core');
(async () => {
  const browser = await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-swiftshader']});
  try {
    const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{
      window.__exports=[];
      window.ZhuyeAndroid={save:(name,mime,encoded)=>window.__exports.push({name,mime,length:encoded.length}),printPage:()=>window.__printed=true,speech:()=>{}};
    });
    const base=process.env.BIRD_TEST_URL;
    await page.goto(base+'/#M1');
    await page.waitForSelector('#city-search');
    assert.equal(await page.locator('.city-list button').count(),102);
    await page.screenshot({path:'previews/android-destinations.png',fullPage:true});
    await page.goto(base+'/#A3');
    await page.locator('[name=username]').fill('mobile-'+Date.now());
    await page.locator('[name=password]').fill('local-test-password');
    await page.locator('button[value=register]').click();
    await page.waitForURL('**/#A4');
    await page.locator('button.primary').filter({hasText:'带着这些偏好开始'}).click();
    await page.waitForURL('**/#M1');
    const groups=await page.evaluate(()=>fetch('/dev/bird/pages.json').then(r=>r.json()));
    for(const [id,title] of groups.flatMap(g=>g.nodes)){
      await page.goto(base+'/#'+id);
      await page.waitForFunction(()=>!document.querySelector('#app .loading'));
      assert.ok(!(await page.locator('#app').innerText()).includes('这一页还没能打开'),title);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+id);
    }
    await page.evaluate(()=>{const a=document.createElement('a');a.href='data:text/plain;base64,aGVsbG8=';a.download='test.txt';a.click();window.print();});
    await page.waitForFunction(()=>window.__exports.length===1);
    assert.equal(await page.evaluate(()=>window.__exports[0].name),'test.txt');
    assert.equal(await page.evaluate(()=>window.__printed),true);
    await page.goto(base+'/v2/beijing_real_rail_map_v2.html');
    await page.waitForFunction(()=>document.querySelector('#data-meta')?.textContent.includes('OSM'),null,{timeout:20000}).catch(async e=>{
      console.error('Rail status',await page.locator('#status').innerText(),errors);
      await page.screenshot({path:'previews/android-railway-failure.png',fullPage:true});
      throw e;
    });
    await page.waitForTimeout(2500);
    await page.screenshot({path:'previews/android-railway.png',fullPage:true});
    assert.deepEqual(errors,[]);
    console.log('PASS: 390px mobile, 102 destinations, all legacy pages, Android download/print adapters, real OSM rail data');
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exit(1)});

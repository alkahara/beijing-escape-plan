const assert=require('node:assert/strict');
const {chromium}=require(process.env.BIRD_PLAYWRIGHT||'playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844}});
 const base=process.env.BIRD_TEST_URL;
 await page.goto(base+'/#A3');
 await page.locator('[name=username]').fill('journey-'+Date.now());
 await page.locator('[name=password]').fill('test-password-2026');
 await page.locator('button[value=register]').click();
 await page.waitForURL('**/#A4');
 await page.goto(base+'/dev/journey/index.html');
 await page.getByRole('button',{name:'创建旅行',exact:true}).click();
 await page.locator('#new [name=title]').fill('天津一天');
 await page.locator('#new [name=name]').fill('海河');
 await page.locator('#new button').click();
 await page.locator('#date').fill('2027-01-02');
 await page.getByRole('button',{name:'定稿',exact:true}).click();
 await page.getByRole('button',{name:'出发',exact:true}).click();
 await page.getByRole('button',{name:'已到达',exact:true}).click();
 await page.getByRole('button',{name:'随笔',exact:true}).click();
 await page.locator('#note textarea').fill('河边坐了一会儿');
 await page.locator('#note button').click();
 await page.getByRole('button',{name:'记账',exact:true}).click();
 await page.locator('#expense [name=amount]').fill('25.5');
 await page.locator('#expense button').click();
 await page.reload();
 await page.locator('.book').first().click();
 await page.getByRole('button',{name:'前往下一站',exact:true}).click();
 page.on('dialog',d=>d.accept());
 await page.getByRole('button',{name:'结束旅行',exact:true}).click();
 await page.getByText('私人游记书',{exact:true}).waitFor();
 assert.ok((await page.locator('main').innerText()).includes('河边坐了一会儿'));
 assert.ok((await page.locator('main').innerText()).includes('25.50'));
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 console.log('PASS: create, finalize, manual departure/arrival, note, expense, reload, finish, private review');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});

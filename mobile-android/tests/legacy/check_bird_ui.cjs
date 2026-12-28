const {chromium}=require(process.env.BIRD_PLAYWRIGHT || 'playwright-core');
const base=process.env.BIRD_TEST_URL;
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
 try{
 const page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/#M1');await page.waitForSelector('#city-search');
 if(await page.locator('.city-list button').count()!==102)throw Error('Expected 102 destinations');
 await page.goto(base+'/#P2');await page.locator('[name=date]').fill('2026-12-19');await page.getByRole('button',{name:'把心动放上拼贴板',exact:true}).click();await page.waitForURL('**/#A3');
 await page.goto(base+'/#A3');await page.locator('[name=username]').fill('ui-'+Date.now());await page.locator('[name=password]').fill('bird-ui-test-2026');
 await page.locator('button[value=register]').click();await page.waitForURL('**/#A4');await page.locator('button.primary').filter({hasText:'带着这些偏好开始'}).click();await page.waitForURL('**/#M1');
 const guestDrafts=await page.evaluate(()=>fetch('/api/records').then(r=>r.json()));if(!guestDrafts.items.some(r=>r.kind==='trip'))throw Error('Guest draft was not restored after registration');
 const mapFrame=page.frameLocator('iframe.map-frame');await mapFrame.locator('#mobile-view').click();await mapFrame.locator('[data-save="大同"]').click();
 await page.waitForFunction(async()=>{const r=await fetch('/api/records').then(r=>r.json());return r.items.some(x=>x.kind==='favorite'&&x.data.city==='大同')});
 await page.goto(base+'/#P2');await page.locator('[name=date]').fill('2026-12-19');await page.getByRole('button',{name:'把心动放上拼贴板'}).click();await page.waitForURL('**/#P3');
 for(let i=0;i<3;i++)await page.getByRole('button',{name:'下一步 →',exact:true}).click();
 await page.getByRole('button',{name:'比较四种路线 →',exact:true}).click();await page.waitForURL('**/#P4');
 await page.getByRole('button',{name:'确认草稿，生成计划书',exact:true}).click();await page.waitForURL('**/#P5');
 await page.getByRole('button',{name:'开始这次旅行',exact:true}).click();await page.waitForURL('**/#T1');
 await page.goto(base+'/#T2');await page.locator('[data-feature-form=detour] [name=city]').selectOption('平遥');await page.getByRole('button',{name:'核对调整后的安排',exact:true}).click();await page.waitForSelector('[data-feature=apply-detour]');await page.locator('[data-feature=apply-detour]').click();await page.waitForURL('**/#T1');
 await page.goto(base+'/#T3');await page.locator('[data-form=record] [name=title]').fill('旅途测试照片');await page.locator('[data-form=record] [name=text]').fill('测试记录，只留下今天实际写下的文字。');
 const testImage=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=120;c.height=80;const x=c.getContext('2d');x.fillStyle='#88a87d';x.fillRect(0,0,120,80);return c.toDataURL().split(',')[1]});
 await page.locator('[data-form=record] [name=image]').setInputFiles({name:'test.png',mimeType:'image/png',buffer:Buffer.from(testImage,'base64')});
 await page.getByRole('button',{name:'保存到私人空间',exact:true}).click();await page.waitForSelector('.record-image');
 await page.goto(base+'/#P6');await page.getByRole('button',{name:'创建／打开筹备室',exact:true}).click();await page.waitForSelector('.room-board');
 await page.locator('[data-feature-form=room-task] [name=title]').fill('核对返程车票');await page.getByRole('button',{name:'贴一张分工卡',exact:true}).click();await page.waitForSelector('[data-feature=claim-task]');await page.locator('[data-feature=claim-task]').first().click();await page.waitForSelector('[data-feature=complete-task]');
 await page.goto(base+'/#R4');await page.getByRole('button',{name:'从真实记录整理草稿',exact:true}).click();await page.waitForFunction(()=>document.querySelector('#journal-draft')?.value.includes('测试记录'));
 await page.locator('[data-feature-form=collage] [name=photo]').first().check();const collageDownload=page.waitForEvent('download');await page.getByRole('button',{name:'生成拼图并下载',exact:true}).click();if(!(await collageDownload).suggestedFilename().endsWith('.jpg'))throw Error('Collage download failed');
 await page.getByRole('button',{name:'编辑完成，存入私人图书馆',exact:true}).click();await page.waitForURL('**/#R1');
 await page.goto(base+'/#R2');await page.waitForSelector('.record-image');
 await page.goto(base+'/#R5');const videoDownload=page.waitForEvent('download');await page.locator('[data-feature=memory-video]').click();if(!(await videoDownload).suggestedFilename().endsWith('.webm'))throw Error('Video download failed');
 await page.goto(base+'/#T1');
 await page.getByRole('button',{name:'平安归来，结束旅行',exact:true}).click();await page.waitForURL('**/#R3');
 await page.locator('#agent-toggle').click();await page.locator('#chat-input').fill('想去大同看古建');await page.locator('#chat-form button').click();await page.waitForFunction(()=>document.querySelector('#messages')?.innerText.includes('当前回答来自资料检索'));await page.locator('#agent-close').click();
 const groups=await page.evaluate(()=>fetch('/dev/bird/pages.json').then(r=>r.json()));
 for(const id of groups.flatMap(g=>g.nodes.map(n=>n[0]))){await page.goto(base+'/#'+id);await page.waitForFunction(()=>!document.querySelector('#app .loading'));if((await page.locator('#app').innerText()).includes('这一页还没能打开'))throw Error('Failed page '+id);}
 await page.goto(base+'/#D1');await page.waitForSelector('.grid');await page.screenshot({path:'previews/bird-discover.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:'previews/bird-mobile.png',fullPage:true});
 if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Mobile horizontal overflow');
 if(errors.length)throw Error(errors.join('\n'));console.log('PASS 35 routes, registration, planning, detour, photo upload, collaboration tasks, journal, collage download, video download, gallery, agent chat, desktop/mobile');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

const assert=require('node:assert/strict');
const {chromium}=require(process.env.BIRD_PLAYWRIGHT||'playwright-core');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 try{
  const page=await browser.newPage({viewport:{width:390,height:844}}),base=process.env.BIRD_TEST_URL,username='account-'+Date.now(),password='test-password-2026';
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  async function login(pass,register=false){await page.goto(base+'/#A3');await page.locator('[name=username]').fill(username);await page.locator('[name=password]').fill(pass);await page.locator('button[value='+(register?'register':'login')+']').click();await page.waitForURL(register?'**/#A4':'**/#M1')}
  await login(password,true);await page.goto(base+'/dev/journey/index.html?space=account');await page.locator('[name=nickname]').fill('河边的人');await page.locator('#account-profile button').click();await page.getByText('资料已保存',{exact:true}).waitFor();
  await page.reload();assert.equal(await page.locator('[name=nickname]').inputValue(),'河边的人');
  await page.locator('[data-account=password]').click();await page.locator('#account-password [name=password]').fill(password);await page.locator('[name=newPassword]').fill('changed-password-2026');await page.locator('[name=repeat]').fill('changed-password-2026');await page.locator('#account-password button.primary').click();await page.waitForURL('**/#A3');
  assert.equal((await page.request.get(base+'/api/me')).status(),200);assert.equal((await(await page.request.get(base+'/api/me')).json()).user,null);
  await login('changed-password-2026');
  const privateRecord=await page.evaluate(async()=>{
   const canvas=document.createElement('canvas');canvas.width=10;canvas.height=10;const image=(await(await fetch('/api/media',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({image:canvas.toDataURL('image/png')})})).json()).url;
   await fetch('/api/records',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'trip',data:{title:'私人旅行',notes:[{image}],status:'draft'}})});return image;
  });
  await page.goto(base+'/dev/journey/index.html?space=account');await page.locator('[data-account=delete]').click();await page.locator('#account-delete [name=password]').fill('changed-password-2026');await page.locator('#account-delete [name=confirm]').check();await page.locator('#account-delete button.primary').click();await page.waitForURL('**/#A3');
  assert.equal((await page.request.get(base+privateRecord)).status(),401);
  const rejected=await page.request.post(base+'/api/auth/login',{data:{username,password:'changed-password-2026'}});assert.equal(rejected.status(),401);
  assert.deepEqual(errors,[]);console.log('PASS: profile persistence, password change, session revocation, explicit account deletion, private media inaccessible');
 }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exit(1)});

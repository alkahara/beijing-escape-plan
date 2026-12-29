(() => {
 let me=null;
 async function open(){
  me=(await api('me')).user;
  if(!me){sessionStorage.setItem('bird-return-url','/dev/journey/index.html?space=account');location.href='/#A3';return}
  view='account';renderAccount();
 }
 function renderAccount(){
  const profile=me.profile||{};
  $('#app').innerHTML='<h1>个人中心</h1><form id="account-profile" class="card">'+(window.ZhuyeMemories.validImage(profile.avatar)?'<img class="account-avatar" src="'+esc(profile.avatar)+'" alt="头像">':'')+'<p>'+esc(me.username)+'</p><label>昵称<input name="nickname" maxlength="40" value="'+esc(profile.nickname)+'"></label><label>头像<input name="avatar" type="file" accept="image/*"></label><button class="primary">保存资料</button></form><div class="actions"><button data-account="password">修改密码</button><button data-account="logout">退出登录</button><button data-account="delete">注销账号</button></div>';
 }
 const previous=window.renderAdditional;
 window.renderAdditional=page=>{if(page==='account'&&me){renderAccount();return true}return previous?.(page)};
 document.addEventListener('click',e=>{
  const b=e.target.closest('[data-account]');if(!b)return;e.stopImmediatePropagation();
  Promise.resolve().then(async()=>{
   const action=b.dataset.account;
   if(action==='open'){await open();return}
   if(action==='logout'){await api('auth/logout','POST',{});window.ZhuyeAndroid?.scheduleReminders('[]');location.href='/#A3';return}
   modal('<h2>'+(action==='delete'?'注销账号':'修改密码')+'</h2><form id="account-'+action+'"><label>当前密码<input name="password" type="password" autocomplete="current-password" required></label>'+(action==='password'?'<label>新密码<input name="newPassword" type="password" autocomplete="new-password" minlength="10" maxlength="200" required></label><label>再次输入新密码<input name="repeat" type="password" autocomplete="new-password" required></label>':'<label><input name="confirm" type="checkbox" required>删除当前账号及其本机旅行、照片、随笔和创作，无法恢复。</label>')+'<div class="actions"><button class="primary">'+(action==='delete'?'确认注销':'修改密码')+'</button><button type="button" data-close>取消</button></div></form>');
  }).catch(error=>message(error.message));
 },true);
 document.addEventListener('submit',e=>{
  if(!e.target.id.startsWith('account-'))return;e.preventDefault();e.stopImmediatePropagation();
  Promise.resolve().then(async()=>{
   const f=e.target,form=new FormData(f),operation=f.id.slice(8),button=e.submitter;button.disabled=true;
   try{
    if(operation==='profile'){
     let avatar=me.profile?.avatar||'';const file=f.elements.avatar.files[0];
     if(file){const image=await createImageBitmap(file),canvas=document.createElement('canvas');canvas.width=256;canvas.height=256;const size=Math.min(image.width,image.height);canvas.getContext('2d').drawImage(image,(image.width-size)/2,(image.height-size)/2,size,size,0,0,256,256);image.close();avatar=(await api('media','POST',{image:canvas.toDataURL('image/jpeg',.8)})).url}
     await api('account/profile','POST',{nickname:form.get('nickname'),avatar});await open();message('资料已保存');return;
    }
    if(operation==='password'&&form.get('newPassword')!==form.get('repeat'))throw Error('两次新密码不一致');
    await api('account/'+operation,'POST',{password:form.get('password'),newPassword:form.get('newPassword'),confirm:form.has('confirm')});window.ZhuyeAndroid?.scheduleReminders('[]');location.href='/#A3';
   }finally{button.disabled=false}
  }).catch(error=>message(error.message));
 },true);
 window.ZhuyeAccount={open};
})();

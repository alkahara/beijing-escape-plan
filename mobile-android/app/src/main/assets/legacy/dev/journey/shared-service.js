(() => {
 let status={connected:false};
 async function settings(prefill=''){
  status=await api('shared-service');
  modal('<h2>同行服务</h2>'+(status.connected?'<p>'+esc(status.url)+'</p><p>同行账号 '+esc(status.username)+'</p><button data-shared="disconnect">断开连接</button>':'')+'<form id="shared-connect"><label>服务地址<input name="url" type="url" value="'+esc(prefill||status.url)+'" placeholder="https://" required></label><label>同行账号<input name="username" autocomplete="username" minlength="2" maxlength="40" required></label><label>同行密码<input name="password" type="password" autocomplete="current-password" minlength="10" maxlength="200" required></label><label>操作<select name="mode"><option value="login">登录同行账号</option><option value="register">注册同行账号</option></select></label><button class="primary">连接</button></form><button data-close>取消</button>');
 }
 async function open(){view='groups';await window.ZhuyeCollaboration.open();const url=new URL(location.href),service=url.searchParams.get('service');if(service){url.searchParams.delete('service');history.replaceState(null,'',url.pathname+url.search);await settings(service)}}
 new MutationObserver(()=>{
  if(view!=='groups'||$('[data-shared=settings]'))return;
  $('#app .actions')?.insertAdjacentHTML('beforeend','<button data-shared="settings">同行服务</button>');
 }).observe($('#app'),{childList:true,subtree:true});
 document.addEventListener('click',e=>{
  const target=e.target.closest('[data-shared]');if(!target)return;e.stopImmediatePropagation();
  Promise.resolve().then(async()=>{if(target.dataset.shared==='settings')await settings();else if(target.dataset.shared==='disconnect'){await api('shared-service','DELETE');$('#modal').close();await open()}}).catch(error=>message(error.message));
 },true);
 document.addEventListener('submit',e=>{
  if(e.target.id!=='shared-connect')return;e.preventDefault();e.stopImmediatePropagation();
  const form=e.target,button=form.querySelector('button');button.disabled=true;
  api('shared-service','POST',Object.fromEntries(new FormData(form))).then(async()=>{form.elements.password.value='';$('#modal').close();await open()}).catch(error=>message(error.message)).finally(()=>button.disabled=false);
 },true);
 window.ZhuyeShared={open,settings};
})();

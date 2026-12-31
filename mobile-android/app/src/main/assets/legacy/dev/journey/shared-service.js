(() => {
 let status={connected:false};
 function changed(next){
  const before=JSON.stringify([!!status.connected,status.url||'',status.username||'']);
  const after=JSON.stringify([!!next.connected,next.url||'',next.username||'']);
  status=next;if(before!==after)window.dispatchEvent(new Event('zhuye:shared-connection-changed'));
 }
 async function settings(prefill=''){
  status=await api('shared-service');
  modal('<h2>同行服务</h2>'+(status.connected?'<p>'+esc(status.url)+'</p><p>同行账号 '+esc(status.username)+'</p><button data-shared="disconnect">断开连接</button>':'')+'<form id="shared-connect"><label>服务地址<input name="url" type="url" value="'+esc(prefill||status.url)+'" placeholder="https://" required></label><label>同行账号<input name="username" autocomplete="username" minlength="2" maxlength="40" required></label><label>同行密码<input name="password" type="password" autocomplete="current-password" minlength="10" maxlength="200" required></label><label>操作<select name="mode"><option value="login">登录同行账号</option><option value="register">注册同行账号</option></select></label><button class="primary">连接</button></form><button data-close>取消</button>');
 }
 async function open(){
  view='groups';await window.ZhuyeCollaboration.open();const url=new URL(location.href),service=url.searchParams.get('service'),invite=url.searchParams.get('invite');
  if(invite){const item=window.ZhuyeInvite.parse('zhuye://join?'+new URLSearchParams({invite,service:service||''}));window.ZhuyeInvite.remember(item)}
  if(service||invite){url.searchParams.delete('service');url.searchParams.delete('invite');history.replaceState(null,'',url.pathname+url.search)}
  const pending=window.ZhuyeInvite.pending();
  if(pending){const connection=await api('shared-service');if(!connection.connected||connection.url!==pending.service){await settings(pending.service);return}await window.ZhuyeCollaboration.join();return}
  if(service)await settings(service);
 }
 async function showInvitation(code){
  const connection=await api('shared-service'),link=connection.connected?window.ZhuyeInvite.format(code,connection.url):'';
  modal('<h2>同行邀请</h2><pre>'+esc(code)+'</pre>'+(link?'<label>邀请链接<textarea id="shared-invitation" readonly>'+esc(link)+'</textarea></label><button data-shared="copy">复制邀请链接</button>':'')+'<button data-close>关闭</button>');
 }

 new MutationObserver(()=>{
  if(!['groups','group'].includes(view)||$('[data-shared=settings]'))return;
  $('#app .actions')?.insertAdjacentHTML('beforeend','<button data-shared="settings">同行服务</button>');
 }).observe($('#app'),{childList:true,subtree:true});
 document.addEventListener('click',e=>{
  const target=e.target.closest('[data-shared]');if(!target)return;e.stopImmediatePropagation();
  Promise.resolve().then(async()=>{if(target.dataset.shared==='copy'){await navigator.clipboard.writeText($('#shared-invitation').value);message('邀请链接已复制');return}if(target.dataset.shared==='settings')await settings();else if(target.dataset.shared==='disconnect'){changed(await api('shared-service','DELETE'));$('#modal').close();await open()}}).catch(error=>message(error.message));
 },true);
 document.addEventListener('submit',e=>{
  if(e.target.id!=='shared-connect')return;e.preventDefault();e.stopImmediatePropagation();
  const form=e.target,button=form.querySelector('button');button.disabled=true;
  api('shared-service','POST',Object.fromEntries(new FormData(form))).then(async connection=>{changed(connection);form.elements.password.value='';$('#modal').close();await open()}).catch(error=>message(error.message)).finally(()=>button.disabled=false);
 },true);
 window.ZhuyeShared={open,settings,showInvitation};
})();

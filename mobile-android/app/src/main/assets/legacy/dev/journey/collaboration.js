(() => {
 let room=null,polling=false,pending=0,operations=Promise.resolve(),shelfRequest=0,connectionEpoch=0;
 const submitting=new WeakSet();
 const drafts=new Map();
 window.addEventListener('zhuye:shared-connection-changed',()=>{connectionEpoch++;shelfRequest++;drafts.clear();room=null;view='groups'});
 async function teamApi(path,method,data){
  const epoch=connectionEpoch,result=await api(path,method,data);
  if(epoch!==connectionEpoch)throw Error('同行连接已变更，请重新打开计划');
  return result;
 }
 const draftId=(id,key='')=>JSON.stringify([id,key]);
 function restoreDraft(form,key=''){
  form.dataset.draftId=draftId(room.id,key);
  form.elements.text.value=drafts.get(form.dataset.draftId)||'';
 }
 document.addEventListener('input',event=>{
  const form=event.target.closest('#team-comment');if(!form?.dataset.draftId)return;
  const value=form.elements.text.value;if(value)drafts.set(form.dataset.draftId,value);else drafts.delete(form.dataset.draftId);
 });
 const run=(operation,onError)=>{const epoch=connectionEpoch;pending++;operations=operations.catch(()=>{}).then(()=>epoch===connectionEpoch?operation():undefined).catch(err=>{onError?.(err);message(err.message)}).finally(()=>pending--);return operations};
 const request=(action,data={})=>teamApi('collaboration/'+room.id+'/'+action,'POST',{revision:room.revision,...data});
 const btn=(label,action,key="")=>'<button type="button" data-team="'+action+'" data-key="'+esc(key)+'">'+label+'</button>';
 async function shelf(){
  const sequence=++shelfRequest;view='groups';
  $('#app').innerHTML='<h1>同行计划</h1><div class="actions">'+btn('发起同行','create')+btn('加入同行','join')+btn('重新连接','reload')+'</div><div id="team-rooms" role="status">连接中…</div>';
  try{
   const result=await teamApi('collaboration');
   if(view!=='groups'||sequence!==shelfRequest)return;
   $('#team-rooms').innerHTML=result.items.map(r=>'<button class="book" data-team="open" data-key="'+esc(r.id)+'"><strong>'+esc(r.title)+'</strong>'+esc(r.city)+' · '+r.members.length+'人</button>').join('')||'<p>还没有同行计划</p>';
  }catch(error){
   if(view!=='groups'||sequence!==shelfRequest)return;
   $('#team-rooms').textContent=error.message;message(error.message);
  }
 }
 async function joining(){await refresh();if(!records.length){message('先创建一份本机旅行计划');return}modal('<h2>加入同行</h2><form id="team-join"><label>邀请码或邀请链接<input name="invite" required value="'+esc(window.ZhuyeInvite.pending()?.invite||'')+'"></label><label>个人计划<select name="tripId">'+records.map(r=>'<option value="'+esc(r.id)+'">'+esc(r.data.title)+'</option>').join('')+'</select></label><button>确认加入</button></form>')}
 window.ZhuyeCollaboration={open:shelf,join:joining};
 function display(){
  const names=Object.fromEntries(room.members.map(m=>[m.id,m.name]));
  $('#app').innerHTML='<h1>'+esc(room.title)+'</h1><div class="row">'+room.members.map(m=>'<span class="tag" style="border-bottom:3px solid '+esc(m.color)+'">'+esc(m.name)+(m.confirmed===room.version?' ✓':'')+'</span>').join('')+'</div><div class="actions">'+btn('刷新','refresh')+btn('出发日期','date')+btn('公共费用','cost')+btn('移除记录','delete')+'</div><p>'+esc(room.date)+' · 第'+room.version+'版</p>'+room.items.map(item=>'<article class="card"><h2>'+esc(item.node.name)+'</h2><p>'+esc(({approved:'共同选择',awaiting:'等待表态',disputed:'暂存备选'})[item.status])+'</p>'+room.members.map(m=>'<p>'+esc(m.name)+' '+esc(({yes:'想去',maybe:'都可以',no:'不想去'})[item.votes[m.id]]||'未投票')+'</p>').join('')+'<div class="actions">'+btn('想去','yes',item.key)+btn('都可以','maybe',item.key)+btn('不想去','no',item.key)+btn('修改','edit',item.key)+'</div></article>').join('')+(room.changes.length?'<h2>修改批注</h2>'+room.changes.map(c=>'<article class="card" style="border-left:5px solid '+esc(c.color)+'"><strong>'+esc(c.name)+'</strong><p>'+esc(c.before.name)+' · '+c.before.minutes+' → '+c.after.minutes+' 分钟</p></article>').join(''):'')+'<h2>共同费用</h2>'+room.costs.map(c=>'<article class="card">'+esc(c.title)+' · ¥'+c.total+'<p>'+Object.entries(c.shares).map(([id,value])=>esc(names[id])+' ¥'+value.toFixed(2)).join(' / ')+'</p></article>').join('')+'<h2>讨论</h2>'+room.comments.map(c=>'<div class="note"><strong>'+esc(c.name)+'</strong><p>'+esc(c.text)+'</p></div>').join('')+'<form id="team-comment"><textarea name="text" maxlength="3000" required></textarea><button>发送</button></form><footer>'+btn(room.finalized?'保存我的独立手册':'满意，定稿',room.finalized?'copy':'confirm')+'</footer>';
  restoreDraft($('#app #team-comment'));
 }
 window.renderAdditional=page=>{if(page==='groups'){shelf().catch(e=>message(e.message));return true}if(page==='group'){display();return true}return false};
 async function load(id){const next=(await teamApi('collaboration/'+id)).room;if(!room||room.id!==next.id||next.revision>=room.revision)room=next;view='group';display()}
 setInterval(async()=>{
  if(view!=='group'||!room||polling||pending||$('#modal').open||document.activeElement?.closest('form'))return;
  polling=true;
  try{const latest=(await teamApi('collaboration/'+room.id)).room;if(!pending&&!$('#modal').open&&!document.activeElement?.closest('form')&&view==='group'&&latest.id===room.id&&latest.revision>room.revision){room=latest;display()}}catch(error){message(error.message)}finally{polling=false}
 },5000);
 document.addEventListener('click',e=>{
  if(e.target.closest('[data-group-home]')){e.stopImmediatePropagation();shelf().catch(err=>message(err.message));return}
  const b=e.target.closest('[data-team]');if(!b)return;e.stopImmediatePropagation();
  run(async()=>{
   const a=b.dataset.team,key=b.dataset.key;
   if(a==='open')return load(key);
   if(a==='reload')return shelf();
   if(a==='refresh')return load(room.id);
   if(a==='recover-edit'){
    const form=b.closest('form');if(!form||submitting.has(form))return;
    const latest=(await teamApi('collaboration/'+room.id)).room;
    const item=latest.items.find(i=>i.key===form.elements.key.value);
    if(!item)throw Error('地点已移除');
    room=latest;room=(await request('lock',{key:item.key})).room;
    display();let status=form.querySelector('[data-latest-edit]');
    if(!status){status=document.createElement('p');status.dataset.latestEdit='';form.prepend(status)}
    status.textContent='当前停留 '+item.node.minutes+' 分钟 · 第'+room.version+'版';b.remove();return;
   }
   if(a==='join'){await joining();return}
   if(a==='create'){
    await refresh();modal('<h2>'+ (a==='create'?'发起同行':'加入同行')+'</h2><form id="team-'+a+'">'+(a==='join'?'<label>邀请码或邀请链接<input name="invite" required></label>':'')+'<label>个人计划<select name="tripId">'+records.map(r=>'<option value="'+esc(r.id)+'">'+esc(r.data.title)+'</option>').join('')+'</select></label><button>确认</button></form>');return;
   }
   if(['yes','maybe','no'].includes(a)){room=(await request('vote',{key,choice:a})).room;display();return}
   if(a==='confirm'){room=(await request('confirm',{version:room.version})).room;display();return}
   if(a==='copy'){await request('copy');await refresh();view='home';render();return}
   if(a==='delete'){if(confirm('移除这份同行记录？')){await request('delete');await shelf()}return}
   if(a==='edit'){
    const item=room.items.find(n=>n.key===key);room=(await request('lock',{key})).room;
    modal('<h2>'+esc(item.node.name)+'</h2><form id="team-edit"><input type="hidden" name="key" value="'+esc(key)+'"><label>停留分钟<input name="minutes" type="number" min="5" max="1440" value="'+item.node.minutes+'" required></label><div class="actions"><button>保存</button>'+btn('取消','unlock',key)+'</div></form>');return;
   }
   if(a==='unlock'){room=(await request('unlock',{key})).room;$('#modal').close();display();return}
   if(a==='date'){modal('<h2>出发日期</h2><form id="team-date"><input name="date" type="date" value="'+esc(room.date)+'" required><button>更新</button></form>');return}
   if(a==='budget'){modal('<h2>我的预算</h2><form id="team-budget"><input name="budget" type="number" min="0" step=".01" value="'+esc(room.myBudget)+'" required><button>保存</button></form>');return}
   if(a==='discuss'){const item=room.items.find(i=>i.key===key);modal('<h2>'+esc(item.node.name)+'</h2>'+room.comments.filter(c=>c.key===key).map(c=>'<section class="note"><strong>'+esc(c.name)+'</strong><p>'+esc(c.text)+'</p></section>').join('')+'<form id="team-comment"><input name="key" type="hidden" value="'+esc(key)+'"><textarea name="text" maxlength="3000" required></textarea><button>发送</button></form><button data-close>关闭</button>');restoreDraft($('#modal #team-comment'),key);return}
   if(a==='cost'){modal('<h2>公共费用</h2><form id="team-cost"><label>名称<input name="title" required></label><label>总额<input name="total" type="number" min="0" step=".01" required></label><label>计价<select name="unit"><option value="person">按人</option><option value="room">按房</option><option value="car">按车</option></select></label>'+room.members.map(m=>'<label><input style="display:inline;width:auto" type="checkbox" name="participants" value="'+esc(m.id)+'" checked>'+esc(m.name)+'</label>').join('')+'<button>保存</button></form>');return}
  });
 },true);
 document.addEventListener('submit',e=>{
  const f=e.target;if(!f.id.startsWith('team-'))return;e.preventDefault();e.stopImmediatePropagation();
  if(submitting.has(f))return;
  const formData=new FormData(f),buttons=[...f.querySelectorAll('button:not([type]),button[type=submit],input[type=submit]')].filter(b=>!b.disabled);
  submitting.add(f);buttons.forEach(b=>b.disabled=true);
  run(async()=>{
   const d=Object.fromEntries(formData),a=f.id.slice(5);
   if(a==='create'){const result=await teamApi('collaboration','POST',d);room=result.room;view='group';$('#modal').close();display();await window.ZhuyeShared.showInvitation(result.invite);return}
   if(a==='join'){const parsed=window.ZhuyeInvite.parse(d.invite);if(parsed.service){const connection=await api('shared-service');if(!connection.connected||connection.url!==parsed.service){window.ZhuyeInvite.remember(parsed);await window.ZhuyeShared.settings(parsed.service);return}}d.invite=parsed.invite;room=(await teamApi('collaboration/join','POST',d)).room;view='group';window.ZhuyeInvite.clear()}
   if(a==='comment'){
    room=(await request('comment',d)).room;
    if(drafts.get(f.dataset.draftId)===d.text)drafts.delete(f.dataset.draftId);
   }
   if(a==='budget')room=(await request('budget',{budget:Number(d.budget)})).room;
   if(a==='edit')room=(await request('edit',{key:d.key,patch:{minutes:Number(d.minutes)}})).room;
   if(a==='date')room=(await request('date',d)).room;
   if(a==='cost')room=(await request('cost',{...d,total:Number(d.total),participants:formData.getAll('participants')})).room;
   $('#modal').close();display();
  },error=>{
   if(error.status===409&&f.id==='team-edit'&&f.isConnected&&!f.querySelector('[data-team=recover-edit]'))f.insertAdjacentHTML('beforeend','<button type="button" data-team="recover-edit">刷新计划</button>');
  }).finally(()=>{submitting.delete(f);buttons.forEach(b=>b.disabled=false)});
 },true);
 new MutationObserver(()=>{
  if(view!=='group'||!room)return;
  const target=$('[data-team=cost]');if(target&&!$('[data-team=budget]'))target.insertAdjacentHTML('afterend',btn('我的预算','budget'));
  for(const item of room.items){const edit=[...document.querySelectorAll('[data-team=edit]')].find(b=>b.dataset.key===item.key);if(edit&&!edit.parentElement.querySelector('[data-team=discuss]'))edit.insertAdjacentHTML('afterend',btn('讨论这处地点','discuss',item.key))}
 }).observe($('#app'),{childList:true,subtree:true});
 new MutationObserver(()=>{const f=$('#team-cost');if(f&&!f.elements.category)f.insertAdjacentHTML('afterbegin','<label>类别<select name="category"><option value="food">饮食</option><option value="rail">往返交通</option><option value="lodging">住宿</option><option value="local">市内交通</option><option value="tickets">门票</option><option value="gifts">伴手礼</option><option value="entertainment">娱乐</option></select></label>')}).observe($('#modal'),{childList:true,subtree:true});
})();

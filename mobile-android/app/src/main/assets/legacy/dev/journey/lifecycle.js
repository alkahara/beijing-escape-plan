(() => {
 const prompted=new Set();let reviewing=false;
 function resume(){
  const d=active.data;
  modal('<h2>继续这一程</h2><form id="travel-resume"><h3>已经去过</h3>'+stops().map(n=>'<label><input type="checkbox" name="visited" value="'+esc(n.id)+'" '+(n.state==='done'?'checked':'')+'>'+esc(n.name)+'</label>').join('')+'<label>当前地点<select name="current">'+stops().map(n=>'<option value="'+esc(n.id)+'" '+(n.id===current()?.id?'selected':'')+'>'+esc(n.name)+'</option>').join('')+'</select></label><label>当前状态<select name="phase"><option value="arrived">已到达</option><option value="moving">正在前往</option></select></label><label>实际抵达时间<input name="arrivedAt" type="datetime-local"></label><button class="primary">核对剩余安排</button></form>');
 }
 function note(){
  const node=current();
  modal('<h2>旅途随笔</h2><form id="travel-note"><label>地点<select name="stopId">'+stops().map(n=>'<option value="'+esc(n.id)+'" '+(n.id===node?.id?'selected':'')+'>'+esc(n.name)+'</option>').join('')+'<option value="nearby">附近店铺</option><option value="new">新地点</option><option value="">暂不关联</option></select></label><label id="branch-name" hidden>地点名称<input name="placeName" maxlength="100"></label><label>随笔<textarea name="text" maxlength="3000"></textarea></label><label>照片<input name="image" type="file" accept="image/*" capture="environment"></label><label>这一刻<select name="feeling"><option value="">留白</option><option>自由</option><option>好奇</option><option>平静</option><option>被治愈</option><option>想念</option></select></label><div class="actions"><button type="button" id="note-location">附上当前位置</button><button class="primary">保存</button><button type="button" data-close>取消</button></div></form>');
  for(const branch of active.data.branches||[]){const option=new Option(branch.name,branch.id);$('#travel-note select[name=stopId]').append(option)}
  $('#travel-note select[name=feeling]').add(new Option('自定义','custom'));
  $('#travel-note select[name=feeling]').insertAdjacentHTML('afterend','<label id="feeling-custom" hidden>情感文字<input name="feelingText" maxlength="40"></label><details><summary>标记样式</summary><label>颜色<input name="feelingColor" type="color" value="#a084b4"></label><label>图标<input name="feelingIcon" maxlength="4" value="♥"></label></details>');
  $('#travel-note select[name=feeling]').onchange=e=>$('#feeling-custom').hidden=e.target.value!=='custom';
  $('#travel-note select[name=stopId]').onchange=e=>$('#branch-name').hidden=!['nearby','new'].includes(e.target.value);
  $('#note-location').onclick=()=>navigator.geolocation.getCurrentPosition(position=>{$('#travel-note').dataset.longitude=position.coords.longitude;$('#travel-note').dataset.latitude=position.coords.latitude;$('#note-location').textContent='已附上位置'},()=>message('未能获取位置，可以继续记录'));
 }
 async function photo(file){
  if(!file)return '';
  const image=await createImageBitmap(file),canvas=document.createElement('canvas'),scale=Math.min(1,1200/Math.max(image.width,image.height));canvas.width=image.width*scale;canvas.height=image.height*scale;canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);image.close();return(await api('media','POST',{image:canvas.toDataURL('image/jpeg',.65)})).url;
 }
 document.addEventListener('click',e=>{
  const b=e.target.closest('[data-action]');if(!b||!active)return;
  if(!['pause','resume','note'].includes(b.dataset.action))return;e.stopImmediatePropagation();
  if(b.dataset.action==='resume'){resume();return}
  if(b.dataset.action==='note'){note();return}
  const d={...active.data,status:'paused'};view='home';save(d).catch(error=>message(error.message));
 },true);
 document.addEventListener('submit',e=>{
  const f=e.target;if(!['travel-resume','travel-note'].includes(f.id))return;e.preventDefault();e.stopImmediatePropagation();
  Promise.resolve().then(async()=>{
   const values=new FormData(f),d=structuredClone(active.data);
   if(f.id==='travel-resume'){
    const selected=new Set(values.getAll('visited')),id=values.get('current'),position=d.stops.findIndex(n=>n.id===id);
    if(selected.has(id))throw Error('当前地点不能同时标记为已经离开');
    const nodes=d.stops.map((n,i)=>({...n,state:selected.has(n.id)?'done':i===position?values.get('phase'):i<position?'skipped':n.state==='skipped'?'skipped':'pending'}));
    if(values.get('arrivedAt')){nodes[position].arrivedAt=new Date(values.get('arrivedAt')).toISOString();nodes[position].startAt=values.get('arrivedAt')}
    await window.ZhuyeEdits.preview({stops:nodes,status:'travelling'});return;
   }
   let stopId=values.get('stopId'),location={};
   if(f.dataset.longitude){location={longitude:Number(f.dataset.longitude),latitude:Number(f.dataset.latitude)}}
   const image=await photo(f.elements.image.files[0]),text=values.get('text').trim(),feeling=values.get('feeling')==='custom'?values.get('feelingText').trim():values.get('feeling');if(!text&&!image&&!feeling)throw Error('请填写随笔、选择照片或留下情感标记');
   if(['new','nearby'].includes(stopId)){
    const name=values.get('placeName').trim();if(!name)throw Error('请填写地点名称');
    stopId=crypto.randomUUID();d.branches=[...(d.branches||[]),{id:stopId,name,parentId:current()?.id,kind:'branch',state:'done',arrivedAt:new Date().toISOString(),...location}];
   }
   const inferred=!stopId&&current()?.state==='arrived';if(inferred)stopId=current().id;
   d.notes=[...(d.notes||[]),{id:crypto.randomUUID(),stopId,text,image,feeling,feelingColor:values.get('feelingColor'),feelingIcon:values.get('feelingIcon'),association:inferred?'inferred':'manual',at:new Date().toISOString(),...location}];
   await save(d);$('#modal').close();
  }).catch(error=>message(error.message));
 },true);
 new MutationObserver(()=>{
  if(!active||active.data.status!=='travelling'||reviewing)return;
  const last=stops().at(-1);if(!last||last.state!=='arrived'||active.data.lastArrivalPrompted||prompted.has(active.id))return;
  prompted.add(active.id);reviewing=true;
  save({...active.data,lastArrivalPrompted:true}).then(()=>modal('<h2>到达最后一站了</h2><div class="actions">'+button('结束并回看','finish','primary')+'<button data-close>继续游览</button></div>')).catch(error=>message(error.message)).finally(()=>reviewing=false);
 }).observe($('#app'),{childList:true,subtree:true});
})();

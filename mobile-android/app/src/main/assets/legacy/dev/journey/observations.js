(() => {
 let target=null,trip=null,row=null;
 async function open(tripId,noteId){
  const all=(await api('records')).items;trip=all.find(r=>r.id===tripId&&r.kind==='trip');
  if(!trip)throw Error('旅行不存在');
  row=all.find(r=>r.id===noteId&&['note','observation'].includes(r.kind)&&r.data.tripId===tripId);
  target=(trip.data.notes||[]).find(n=>n.id===noteId)||row?.data;
  if(!target)throw Error('记录不存在');
  const points=[...(trip.data.stops||[]),...(trip.data.branches||[])],date=target.at?new Date(target.at):null;
  const time=date&&!isNaN(date)?new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16):'';
  modal('<h2>整理记录</h2><form id="observation-edit"><label>地点<select name="stopId"><option value="">暂不关联</option>'+points.map(n=>'<option value="'+esc(n.id)+'" '+(target.stopId===n.id?'selected':'')+'>'+esc(n.name)+'</option>').join('')+'</select></label><label>拍摄或记录日期<input name="at" type="datetime-local" value="'+esc(time)+'"></label><label>随笔<textarea name="text" maxlength="3000">'+esc(target.text)+'</textarea></label>'+(window.ZhuyeMemories.validImage(target.image)?'<img class="photo" src="'+esc(target.image)+'" alt="旅行照片"><label><input type="checkbox" name="removePhoto">从此记录移除照片</label>':'')+'<label>情感标记<input name="feeling" maxlength="40" value="'+esc(target.feeling)+'"></label><div class="actions"><button class="primary">保存修改</button><button type="button" data-close>取消</button></div></form>');
 }
 document.addEventListener('click',e=>{const b=e.target.closest('[data-edit-observation]');if(!b)return;e.stopImmediatePropagation();open(b.dataset.tripId,b.dataset.editObservation).catch(error=>message(error.message))},true);
 document.addEventListener('submit',e=>{
  if(e.target.id!=='observation-edit')return;e.preventDefault();e.stopImmediatePropagation();
  Promise.resolve().then(async()=>{
   const values=new FormData(e.target),change={...target,text:String(values.get('text')).trim(),stopId:values.get('stopId'),feeling:values.get('feeling'),association:'manual'};
   if(values.has('removePhoto'))change.image='';if(values.get('at'))change.at=new Date(values.get('at')).toISOString();
   if(!change.text&&!change.image&&!change.feeling)throw Error('请保留照片、随笔或情感标记');
   if(row)await api('records/'+row.id,'PATCH',{data:change});else{const data=structuredClone(trip.data);data.notes=data.notes.map(n=>n.id===target.id?change:n);await api('records/'+trip.id,'PATCH',{data})}
   await refresh();$('#modal').close();if(view==='review'){render()}else{await window.ZhuyeMemories.open('album')}
  }).catch(error=>message(error.message));
 },true);
 window.ZhuyeObservations={open};
})();

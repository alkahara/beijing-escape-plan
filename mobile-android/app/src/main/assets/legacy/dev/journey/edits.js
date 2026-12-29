(() => {
 const names={arrival:'赶不上预约时间',window:'超出体验时段',returnDeparture:'赶不上返程发车',returnArrival:'超出返程要求',trainOrder:'返程时间有误',budget:'超出预算'};
 async function preview(patch){
  const proposal=await api('journey/edit-preview','POST',{tripId:active.id,patch});
  const schedules=proposal.after.stops.filter(n=>n.computedStart).map(n=>'<p>'+esc(n.name)+' · '+esc(n.computedStart)+' — '+esc(n.computedEnd)+'</p>').join('');
  modal('<h2>修改预览</h2>'+proposal.edits.map(n=>'<article class="card"><h3>'+esc(n.name)+'</h3><p>'+esc(n.before)+' → '+esc(n.after)+'</p></article>').join('')+schedules+proposal.after.conflicts.map(c=>'<p role="alert">'+esc(names[c.kind]||'安排冲突')+'</p>').join('')+'<div class="actions">'+(!proposal.after.conflicts.length?'<button id="edit-apply" class="primary">确认修改</button>':'')+'<button data-close>取消</button></div>');
  $('#edit-apply')?.addEventListener('click',async()=>{try{await api('journey/apply','POST',{tripId:active.id,proposalId:proposal.proposalId});await refresh();render();$('#modal').close()}catch(error){message(error.message)}});
 }
 document.addEventListener('submit',e=>{
  if(e.target.id!=='stop')return;e.preventDefault();e.stopImmediatePropagation();
  Promise.resolve().then(async()=>{
   const f=e.target,values=Object.fromEntries(new FormData(f)),d=structuredClone(active.data),index=f.dataset.index;
   const node=cleanStop({...values,day:Number(values.day||1),locked:f.elements.locked.checked,reserved:f.elements.reserved.checked},index===''?d.stops.length:Number(index));
   if(index==='')d.stops.push(node);else d.stops[Number(index)]={...d.stops[Number(index)],...node,id:d.stops[Number(index)].id,state:d.stops[Number(index)].state};
   d.stops.sort((a,b)=>(a.day||1)-(b.day||1));
   await preview({stops:d.stops});
  }).catch(error=>message(error.message));
 },true);
 document.addEventListener('click',e=>{
  const remove=e.target.closest('[data-remove-stop]');
  if(remove){e.stopImmediatePropagation();const nodes=structuredClone(stops()),index=Number(remove.dataset.removeStop),node=nodes[index];if(!node)return;if((node.locked||node.reserved)&&!confirm('移除必去或预约地点「'+node.name+'」？'))return;nodes.splice(index,1);preview({stops:nodes}).catch(error=>message(error.message));return}
  const b=e.target.closest('[data-move]');if(!b)return;e.stopImmediatePropagation();
  const i=Number(b.dataset.move);if(i<=0)return;
  const nodes=structuredClone(stops());[nodes[i-1],nodes[i]]=[nodes[i],nodes[i-1]];preview({stops:nodes}).catch(error=>message(error.message));
 },true);
 new MutationObserver(()=>{const f=$('#stop');if(!f||f.elements.day)return;const index=f.dataset.index,node=index===''?{}:stops()[Number(index)];f.insertAdjacentHTML('afterbegin','<label>第几天<input name="day" type="number" min="1" max="30" value="'+(node.day||1)+'" required></label>');if(index!=='')f.insertAdjacentHTML('beforeend','<button type="button" data-remove-stop="'+index+'">移除地点</button>')}).observe($('#modal'),{childList:true,subtree:true});
 window.ZhuyeEdits={preview};
})();

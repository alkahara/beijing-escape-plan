(() => {
 const cats={rail:"往返交通",lodging:"住宿",local:"市内交通",tickets:"门票",gifts:"伴手礼",food:"饮食",entertainment:"娱乐"};
 const conflictNames={arrival:"赶不上预约到达时间",window:"超出体验时段",returnDeparture:"赶不上返程发车",returnArrival:"超出返程截止时间",trainOrder:"返程车次时间有误",budget:"超出预算上限"};
 const flag=(name,value,text)=>'<label><input style="display:inline;width:auto" type="checkbox" name="'+name+'" '+(value?'checked':'')+'> '+text+'</label>';
 function conditions(){
  const d=active.data,c=d.costs||{};
  modal('<h2>时间与预算</h2><form id="conditions"><label>开始时间<input type="datetime-local" name="startAt" value="'+esc(d.startAt)+'"></label><label>返程发车<input type="datetime-local" name="returnDeparture" value="'+esc(d.returnDeparture)+'"></label><label>抵达北京<input type="datetime-local" name="returnArrival" value="'+esc(d.returnArrival)+'"></label><label>返程截止<input type="datetime-local" name="returnDeadline" value="'+esc(d.returnDeadline)+'"></label>'+flag("allowTimeIncrease",d.allowTimeIncrease,"允许延后返程")+'<label>最晚返程<input type="datetime-local" name="returnMaximum" value="'+esc(d.returnMaximum)+'"></label>'+flag("allowBudgetIncrease",d.allowBudgetIncrease,"允许增加预算")+'<label>最高预算<input name="budgetMaximum" type="number" min="0" step=".01" value="'+esc(d.budgetMaximum)+'"></label><h3>每人费用</h3>'+Object.entries(cats).map(([k,n])=>'<label>'+n+'<input name="cost_'+k+'" type="number" min="0" step=".01" value="'+esc(typeof c[k]==="number"?c[k]:(k==="gifts"||k==="entertainment"?0:""))+'"></label>').join("")+'<div class="actions"><button class="primary">保存</button><button type="button" data-close>取消</button></div></form>');
 }
 new MutationObserver(()=>{const f=$('#conditions');if(!f||f.elements.returnTravelMinutes)return;const d=active.data;f.insertAdjacentHTML('beforeend','<h3>返程准备</h3><label>前往返程车站分钟<input name="returnTravelMinutes" type="number" min="0" max="10080" value="'+esc(d.returnTravelMinutes)+'"></label><label>候车预留分钟<input name="returnBufferMinutes" type="number" min="0" max="10080" value="'+esc(d.returnBufferMinutes)+'"></label><h3>每日出发</h3>'+[...new Set(stops().map(n=>n.day||1))].sort((a,b)=>a-b).map(day=>'<label>第 '+day+' 天<input name="dayStart_'+day+'" type="datetime-local" value="'+esc(d.dayStarts?.[day])+'"></label>').join(''))}).observe($('#modal'),{childList:true,subtree:true});
 new MutationObserver(()=>{
  if(!active)return;
  const target=document.querySelector('#date')?.closest('section');
  if(target&&!target.querySelector('[data-conditions]')){
   const b=document.createElement('button');b.textContent='时间与费用';b.dataset.conditions="true";b.onclick=conditions;target.prepend(b);
  }
 }).observe(document.querySelector('#app'),{childList:true,subtree:true});
 document.addEventListener('click',async e=>{
  if(e.target.closest('[data-close]')){$('#modal').close();return}
  const button=e.target.closest('[data-action="stay"]');
  if(!button||!active)return;
  e.stopImmediatePropagation();
  modal('<h2>多留一会儿</h2><form id="constraint-stay"><label>分钟<input name="minutes" type="number" min="1" max="1440" value="30" required></label><button class="primary">预览影响</button></form>');
 },true);
 document.addEventListener('submit',async e=>{
  const f=e.target;
  if(!["conditions","constraint-stay"].includes(f.id))return;
  e.preventDefault();e.stopImmediatePropagation();
  try{
   const values=Object.fromEntries(new FormData(f));
   if(f.id==="conditions"){
    const candidate=structuredClone(active.data);
    for(const field of ["startAt","returnDeparture","returnArrival","returnDeadline","returnMaximum"])candidate[field]=values[field]||null;
    candidate.allowTimeIncrease=f.elements.allowTimeIncrease.checked;
    candidate.allowBudgetIncrease=f.elements.allowBudgetIncrease.checked;
    candidate.budgetMaximum=values.budgetMaximum===""?null:Number(values.budgetMaximum);
    for(const field of ['returnTravelMinutes','returnBufferMinutes'])candidate[field]=values[field]===''?null:Number(values[field]);
    candidate.dayStarts=Object.fromEntries(Object.entries(values).filter(([key,value])=>key.startsWith('dayStart_')&&value).map(([key,value])=>[key.slice(9),value]));
    candidate.costs=Object.fromEntries(Object.keys(cats).map(k=>[k,values["cost_"+k]===""?(typeof active.data.costs?.[k]==='object'?active.data.costs[k]:null):Number(values["cost_"+k])]));
    const fields=['startAt','dayStarts','returnDeparture','returnArrival','returnDeadline','returnMaximum','allowTimeIncrease','allowBudgetIncrease','budgetMaximum','costs','returnTravelMinutes','returnBufferMinutes'];
    await window.ZhuyeEdits.preview(Object.fromEntries(fields.map(k=>[k,candidate[k]])));
   }else{
    const node=current();if(!node)throw Error("没有当前节点");
    const proposal=await api("journey/preview","POST",{tripId:active.id,change:{id:node.id,minutes:Number(values.minutes)}});
    const changed=proposal.edits.map(c=>'<div class="card"><strong>'+esc(c.name)+'</strong><p>'+esc(c.before)+' → '+esc(c.after)+'</p></div>').join('')+proposal.changes.map(c=>'<div class="card"><strong>'+esc(c.name)+'</strong><p>'+esc(c.before||"未排时刻")+' → '+esc(c.after||"未排时刻")+'</p></div>').join("");
    modal('<h2>调整预览</h2>'+changed+(proposal.dropped.length?'<h3>移至备选</h3>'+proposal.dropped.map(n=>'<p>'+esc(n.name)+'</p>').join(""):"")+(proposal.after.conflicts.length?'<h3>尚有冲突</h3>'+proposal.after.conflicts.map(c=>'<p>'+esc(conflictNames[c.kind]||"安排冲突")+'</p>').join(""):"")+(proposal.after.unknown.length?'<details><summary>待核实项目</summary>'+proposal.after.unknown.map(u=>'<p>'+esc(stops().find(n=>n.id===u.id)?.name||'旅行')+' · '+esc(u.field.startsWith('costs.')?(cats[u.field.slice(6)]+'费用'):({travelMinutes:'交通时长',startAt:'到达时间',returnArrival:'返程抵达时间'})[u.field]||u.field)+'</p>').join('')+'</details>':'')+'<div class="actions">'+(!proposal.after.conflicts.length?'<button id="apply-proposal" class="primary">确认调整</button>':"")+'<button data-close>取消</button></div>');
    document.querySelector('#apply-proposal')?.addEventListener('click',async()=>{
     try{await api("journey/apply","POST",{tripId:active.id,proposalId:proposal.proposalId});await refresh();render();$('#modal').close()}catch(error){message(error.message)}
    });
   }
  }catch(error){message(error.message)}
 },true);
})();

(() => {
 let kind='outbound',historical=[];
 function editor(next='outbound'){
  kind=next;const d=active.data,value=d[kind]||{},hotel=kind==='lodging';
  const field=(key,label,type='text')=>'<label>'+label+'<input name="'+key+'" type="'+type+'" value="'+esc(value[key])+'" '+(type==='number'?'min="0" step=".01"':'maxlength="150"')+'></label>';
  modal('<h2>车票与住宿</h2><div class="actions"><button data-reservation-kind="outbound">去程</button><button data-reservation-kind="returnTrain">返程</button><button data-reservation-kind="lodging">住宿</button></div><form id="reservation">'+(!hotel?'<label>历史参考车次<select id="reservation-history"><option value="">手动填写</option>'+historical.filter(t=>kind==='outbound'?t.leg.includes('去程'):t.leg.includes('返程')).map((t,index)=>'<option value="'+index+'">'+esc(t.train)+' '+esc(t.depart)+' → '+esc(t.arrive)+'</option>').join('')+'</select></label>':'')+(hotel?field('name','酒店或民宿')+field('address','地址'):field('train','车次')+field('origin','出发站')+field('destination','到达站')+field('depart','发车时间','datetime-local')+field('arrive','抵达时间','datetime-local'))+field('price',hotel?'本人住宿总费用':'本人票价','number')+'<label><input type="checkbox" name="confirmed" '+(value.confirmed?'checked':'')+'>已完成预订</label><div class="actions"><button class="primary">预览修改</button><button type="button" data-close>取消</button></div></form>');
  $('#reservation-history')?.addEventListener('change',e=>{
   if(e.target.value==='')return;const choices=historical.filter(t=>kind==='outbound'?t.leg.includes('去程'):t.leg.includes('返程')),selected=choices[Number(e.target.value)],f=$('#reservation');
   for(const name of ['train','origin','destination'])f.elements[name].value=selected[name]||'';
   f.elements.price.value=selected.price_cny??'';
   const date=kind==='outbound'?d.date:(d.endDate||d.date);
   if(date){f.elements.depart.value=date+'T'+selected.depart.slice(0,5);let arrival=date;if(selected.arrive.includes('+1')){const next=new Date(date+'T12:00');next.setDate(next.getDate()+1);arrival=next.getFullYear()+'-'+String(next.getMonth()+1).padStart(2,'0')+'-'+String(next.getDate()).padStart(2,'0')}f.elements.arrive.value=arrival+'T'+selected.arrive.slice(0,5)}
   f.elements.confirmed.checked=false;
  });
 }
 new MutationObserver(()=>{
  const section=$('#date')?.closest('section');if(section&&!section.querySelector('[data-reservations]')){const b=document.createElement('button');b.textContent='车票与住宿';b.dataset.reservations='true';section.prepend(b)}
 }).observe($('#app'),{childList:true,subtree:true});
 document.addEventListener('click',e=>{
  if(!e.target.closest('[data-reservations],[data-reservation-kind]'))return;e.stopImmediatePropagation();
  Promise.resolve().then(async()=>{if(e.target.closest('[data-reservations]')){const city=active.data.city||active.data.cities?.[0];historical=city?(await api('destination?city='+encodeURIComponent(city))).trains.plans.filter(t=>t.available):[]}editor(e.target.closest('[data-reservation-kind]')?.dataset.reservationKind||'outbound')}).catch(error=>message(error.message));
 },true);
 document.addEventListener('submit',e=>{
  if(e.target.id!=='reservation')return;e.preventDefault();e.stopImmediatePropagation();
  Promise.resolve().then(async()=>{
   const values=Object.fromEntries(new FormData(e.target));values.price=values.price===''?null:Number(values.price);values.confirmed=e.target.elements.confirmed.checked;
   if(kind==='lodging'&&!values.name.trim())throw Error('请填写住宿名称');
   if(kind!=='lodging'&&(!values.train.trim()||!values.depart||!values.arrive))throw Error('请填写车次、发车和抵达时间');
   if(kind!=='lodging'&&new Date(values.arrive)<new Date(values.depart))throw Error('抵达时间不能早于发车时间');
   const d=active.data,patch={[kind]:values,costs:structuredClone(d.costs||{})};
   if(kind==='lodging')patch.costs.lodging=values.price;
   else{
    const out=kind==='outbound'?values:d.outbound,back=kind==='returnTrain'?values:d.returnTrain;
    const prices=[out?.price,back?.price],known=prices.filter(p=>p!==null&&p!==undefined).reduce((a,b)=>a+Number(b),0);
    patch.costs.rail=prices.every(p=>p!==null&&p!==undefined)?known:{min:known,max:null};
    if(kind==='outbound')patch.startAt=values.arrive;else{patch.returnDeparture=values.depart;patch.returnArrival=values.arrive}
   }
   await window.ZhuyeEdits.preview(patch);
  }).catch(error=>message(error.message));
 },true);
})();

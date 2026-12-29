(() => {
 let generation=0;
 const parse=value=>value?new Date(value).getTime():NaN;
 function build(plan,evaluated,now=Date.now()){
  const d=plan.data,settings=d.reminders||{},mode=settings.mode||'normal',events=[];
  if(['paused','finished','draft'].includes(d.status)||mode==='quiet')return events;
  const add=(id,at,body)=>{if(Number.isFinite(at)&&at>now)events.push({id:plan.id+':'+id,tripId:plan.id,title:d.title,body,at})};
  if(d.status==='ready'){
   const date=d.date;
   if(date){
    const previous=new Date(date+'T12:00:00');previous.setDate(previous.getDate()-1);
    const day=previous.getFullYear()+'-'+String(previous.getMonth()+1).padStart(2,'0')+'-'+String(previous.getDate()).padStart(2,'0');
    const todo=(d.checklist||[]).filter(n=>!n.done).map(n=>n.name);
    add('prepare',parse(settings.prepareAt||day+'T20:00'),todo.length?'出发准备 · '+todo.join('、'):'明天出发，核对证件、车票与预约');
    add('morning',parse(settings.morningAt||date+'T07:00'),d.outbound?.train?'今天出发 · '+d.outbound.train+' '+(d.outbound.depart||''):'今天出发，带好证件和随身物品');
   }
  }
  if(d.status==='travelling'){
   const lead=Number(settings.leadMinutes??15);
   for(const node of evaluated.stops){
    if(['done','skipped'].includes(node.state))continue;
    if(node.reserved){const at=parse(node.startAt||node.computedStart)-(Number(node.travelMinutes)||0)*60000-lead*60000;add('reservation:'+node.id+':'+at,at,'预约提醒 · '+node.name)}
    else if(mode==='normal'){
     const due=node.state==='arrived'&&node.arrivedAt?parse(node.arrivedAt)+node.minutes*60000:parse(node.computedEnd);
     add('node:'+node.id,due-lead*60000,'即将结束这一站 · '+node.name);
    }
   }
   const departure=parse(d.returnDeparture),last=(evaluated.stops||[]).at(-1),buffer=Number(d.returnBufferMinutes??30),travel=Number(d.returnTravelMinutes??last?.returnTravelMinutes);
   if(Number.isFinite(departure)){
    // An absent station transfer remains unknown; never silently treat it as zero.
    add('return:'+departure,departure-(Number.isFinite(travel)?travel+buffer:buffer)*60000,Number.isFinite(travel)?'准备前往返程车站':'返程将近，请核对前往车站的路程');
   }
  }
  return events;
 }
 async function sync(){
  if(!window.ZhuyeAndroid?.scheduleReminders)return;
  const own=++generation,events=[];
  for(const trip of structuredClone(records)){
   if(!trip.data.stops||['paused','finished','draft'].includes(trip.data.status)||(trip.data.reminders?.mode==='quiet'))continue;
   const evaluation=await api('journey/evaluate','POST',{plan:trip.data});events.push(...build(trip,evaluation));
  }
  if(own===generation)ZhuyeAndroid.scheduleReminders(JSON.stringify(events.slice(0,500)));
 }
 const originalRefresh=refresh;
 refresh=async()=>{await originalRefresh();sync().catch(error=>message(error.message))};
 function open(){
  const s=active.data.reminders||{};
  modal('<h2>旅行提醒</h2><form id="reminders"><label>提醒方式<select name="mode"><option value="normal" '+(!s.mode||s.mode==='normal'?'selected':'')+'>默认提醒</option><option value="important" '+(s.mode==='important'?'selected':'')+'>仅重要安排</option><option value="quiet" '+(s.mode==='quiet'?'selected':'')+'>全程安静</option></select></label><label>提前分钟<input name="leadMinutes" type="number" min="0" max="180" value="'+(s.leadMinutes??15)+'" required></label><label>前晚准备提醒<input name="prepareAt" type="datetime-local" value="'+esc(s.prepareAt)+'"></label><label>出发当天提醒<input name="morningAt" type="datetime-local" value="'+esc(s.morningAt)+'"></label><button class="primary">保存</button></form>');
 }
 document.addEventListener('submit',e=>{
  if(e.target.id!=='reminders')return;e.preventDefault();e.stopImmediatePropagation();
  const values=Object.fromEntries(new FormData(e.target));values.leadMinutes=Number(values.leadMinutes);
  save({...active.data,reminders:values}).then(()=>{if(values.mode!=='quiet')window.ZhuyeAndroid?.requestNotifications?.();$('#modal').close()}).catch(error=>message(error.message));
 },true);
 document.addEventListener('click',e=>{if(e.target.closest('[data-book=start]')&&(active?.data.reminders?.mode!=='quiet'))window.ZhuyeAndroid?.requestNotifications?.()},true);
 window.ZhuyeReminders={open,build,sync};
})();

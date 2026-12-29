(() => {
 new MutationObserver(()=>{
  const target=$('.book-toolbar');if(!target||!active||target.querySelector('[data-weather]'))return;
  const button=document.createElement('button');button.textContent='天气';button.dataset.weather='true';
  button.onclick=async()=>{
   button.disabled=true;
   try{
    const result=await api('maps/weather','POST',{city:active.data.city||active.data.cities?.[0]});
    if(result.status!=='available'||!result.forecasts.length){message('暂未取得天气预报');return}
    const forecasts=result.forecasts.flatMap(f=>(f.casts||[]).map(c=>({...c,city:f.city,reporttime:f.reporttime}))),start=active.data.date,end=active.data.endDate||start;
    const relevant=forecasts.filter(f=>(!start||f.date>=start)&&(!end||f.date<=end));
    const shown=relevant.length?relevant:forecasts;
    const additions=new Set();for(const forecast of relevant){if(/雨|雪/.test(forecast.dayweather+forecast.nightweather))additions.add('雨具');if(Number(forecast.nighttemp)<10)additions.add('保暖衣物');if(Number(forecast.daytemp)>=28)additions.add('防晒用品')}
    modal('<h2>天气预报</h2>'+shown.map(f=>'<section class="card"><h3>'+esc(f.date)+' · '+esc(f.city)+'</h3><p>'+esc(f.dayweather)+' / '+esc(f.nightweather)+'</p><p>'+esc(f.nighttemp)+' — '+esc(f.daytemp)+' ℃</p><p>'+esc(f.daywind)+' '+esc(f.daypower)+' 级</p></section>').join('')+(additions.size?'<form id="weather-checklist"><h3>补充准备</h3>'+[...additions].map(name=>'<label><input type="checkbox" name="item" value="'+esc(name)+'" checked>'+esc(name)+'</label>').join('')+'<button class="primary">加入准备清单</button></form>':'')+'<button data-close>关闭</button>');
    $('#weather-checklist')?.addEventListener('submit',async event=>{event.preventDefault();event.stopImmediatePropagation();try{const chosen=new FormData(event.target).getAll('item'),d=structuredClone(active.data),list=window.ZhuyeHandbook.defaultChecklist(d);for(const name of chosen)if(!list.some(i=>i.name===name))list.push({id:crypto.randomUUID(),name,done:false});d.checklist=list;await save(d);$('#modal').close()}catch(error){message(error.message)}});
   }catch(error){message(error.message)}finally{button.disabled=false}
  };target.append(button);
 }).observe($('#app'),{childList:true,subtree:true});
})();

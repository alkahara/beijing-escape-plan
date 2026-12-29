(() => {
 let all=[],mode='footprints',city='',tripId='',map=null,emotions=false;
 const previous=window.renderAdditional;
 const entries=[['footprints','足迹点亮地图'],['hearts','心动地图'],['library','旅行游记图书馆'],['album','足迹相册'],['studio','一键朋友圈']];
 const control=(label,action,value='')=>'<button data-memory="'+action+'" data-value="'+esc(value)+'">'+esc(label)+'</button>';
 const validImage=image=>typeof image==='string'&&(/^(data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+)$/.test(image)||/^\/api\/media\/[a-f0-9]{32}$/.test(image));
 const trips=()=>all.filter(r=>r.kind==='trip');
 const canonical=name=>{
  const aliases={'天津':'天津市区','秦皇岛':'秦皇岛、山海关','石家庄':'石家庄、正定'};
  name=aliases[name]||name;
  return window.TRAVEL_DATA?.entries.find(c=>c.name===name||c.aliases?.includes(name)||c.name.startsWith(name+'、'))?.name||name;
 };
 const tripCity=t=>canonical(t.data.city||t.data.cities?.[0]||'');
 function observations(t){
  return [...(t.data.notes||[]).map(n=>({...n,tripId:t.id,city:tripCity(t)})),...all.filter(r=>['note','observation'].includes(r.kind)&&r.data.tripId===t.id).map(r=>({...r.data,id:r.id,tripId:t.id,city:tripCity(t),at:r.data.at||new Date(r.created*1000).toISOString()}))];
 }
 function points(t){return[...(t.data.stops||[]),...(t.data.branches||[])].filter(n=>n.state==='done'||n.state==='arrived').map(n=>({...n,tripId:t.id,city:tripCity(t),notes:observations(t).filter(p=>p.stopId===n.id)}))}
 function coords(n){if(!n||n.coordinateSystem==='gcj02')return null;const x=Number(n.longitude),y=Number(n.latitude);return n.longitude!==null&&n.longitude!==undefined&&n.latitude!==null&&n.latitude!==undefined&&Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x)<=180&&Math.abs(y)<=90?[x,y]:null}
 const locationOf=n=>coords(n)||coords(n.notes?.find(p=>coords(p)));
 const editNote=n=>'<button data-edit-observation="'+esc(n.id)+'" data-trip-id="'+esc(n.tripId)+'">整理记录</button>';
 function emotionTags(notes){return notes.filter(n=>n.feeling).map(n=>'<span class="emotion-chip" style="--emotion:'+(/^#[a-f0-9]{6}$/i.test(n.feelingColor)?n.feelingColor:'#a084b4')+'">'+esc(n.feelingIcon||'♥')+' '+esc(n.feeling)+'</span>').join('')}
 function cityLocation(name){return window.TRAVEL_DATA?.entries.find(c=>c.name===name||c.aliases?.includes(name)||c.name.startsWith(name+'、'))?.coords}
 function dispose(){if(map){map.remove();map=null}}
 async function open(next='home'){
  all=(await api('records')).items;view='memories';mode=next;city='';tripId='';display();
 }
 function display(){
  dispose();
  const app=$('#app');
  if(mode==='home'){app.innerHTML='<h1>足迹</h1><div class="memory-menu">'+entries.map(([key,label])=>control(label,key)).join('')+'</div>';return}
  if(mode==='studio'){if(window.openMemoryStudio)window.openMemoryStudio(all,()=>open());else app.innerHTML='<h1>一键朋友圈</h1>'+control('返回足迹','home');return}
  const title=entries.find(([key])=>key===mode)?.[1]||'足迹';
  let html='<div class="actions">'+control('足迹目录','home')+(city?control('全国地图','national')+control(emotions?'隐藏情感标记':'显示情感标记','emotions'):'')+'</div><h1>'+esc(city||title)+'</h1>';
  if(mode==='library'){
   html+='<section class="books">'+trips().filter(t=>t.data.status==='finished').map(t=>'<button class="book" data-memory="book" data-value="'+esc(t.id)+'"><strong>'+esc(t.data.title)+'</strong>'+esc(tripCity(t))+'<p>'+esc(t.data.date)+'</p></button>').join('')+'</section>';
   html+='<h2>分享游记</h2>'+all.filter(r=>r.kind==='story').map(r=>'<button class="book" data-story-id="'+esc(r.id)+'"><strong>'+esc(r.data.title)+'</strong>'+esc(r.data.date)+'</button>').join('');app.innerHTML=html;return;
  }
  html+='<div id="memory-map" class="memory-map" role="region" aria-label="'+esc(title)+'"></div><div id="memory-points"></div>';
  if(city&&mode==='footprints'&&!tripId)html+='<section class="books">'+trips().filter(t=>tripCity(t)===city&&points(t).length).map(t=>'<button class="book" data-memory="trip" data-value="'+esc(t.id)+'"><strong>'+esc(t.data.title)+'</strong>'+esc(t.data.date)+'</button>').join('')+'</section>';
  app.innerHTML=html;
  draw();
 }
 function locations(){
  if(mode==='hearts')return all.filter(r=>r.kind==='favorite').map(r=>({...r.data,id:r.id,name:r.data.name||r.data.title||r.data.city,city:canonical(r.data.city),notes:[]})).filter(p=>!city||p.city===city);
  return trips().filter(t=>(!tripId||t.id===tripId)&&(!city||tripCity(t)===city)).flatMap(points);
 }
 function draw(){
  const locs=locations(),catalog=window.TRAVEL_DATA?.entries||[];
  const cities=[...new Set(locs.map(p=>p.city).filter(Boolean))];
  const box=$('#memory-points');
  if(!city)box.innerHTML='<div class="actions">'+cities.map(c=>control(c,'city',c)).join('')+'</div>';
  else if(mode!=='footprints'||tripId)box.innerHTML=locs.map(p=>'<article class="card"><h2>'+esc(p.name)+'</h2>'+(!coords(p)?'<div class="actions">'+(p.tripId?control('标记位置','locate',p.tripId+'|'+p.id):'')+'</div>':'')+p.notes.map(n=>'<div class="note">'+(validImage(n.image)?'<img class="photo" src="'+n.image+'" alt="'+esc(p.name)+'">':'')+'<p>'+esc(n.text)+'</p><time>'+esc((n.at||'').slice(0,10))+'</time></div>').join('')+'</article>').join('');
  const center=cityLocation(city)||[104,35];
  map=new maplibregl.Map({container:'memory-map',style:{version:8,sources:{provinces:{type:'geojson',data:window.TRAVEL_PROVINCES}},layers:[{id:'paper',type:'background',paint:{'background-color':'#e5eef0'}},{id:'land',type:'fill',source:'provinces',paint:{'fill-color':'#f2efdf','fill-outline-color':'#c5c6b7'}}]},center,zoom:city?10:2.7,attributionControl:false});
  map.addControl(new maplibregl.NavigationControl({showCompass:false}));
  map.on('error',()=>{if(!$('#memory-map-error'))$('#memory-map').insertAdjacentHTML('afterend','<p id="memory-map-error" role="status">地图暂时无法显示</p>')});
  map.on('load',()=>{
   if(city){
    // The bundled geographic outline remains available without a network.
    map.addSource('streets',{type:'raster',tiles:['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],tileSize:256,maxzoom:19,attribution:'© OpenStreetMap contributors'});
    map.addLayer({id:'streets',type:'raster',source:'streets'});map.addControl(new maplibregl.AttributionControl({compact:true}));
    if(mode==='footprints'&&!tripId)return;
    const grouped=new Map();
    for(const p of locs){const xy=locationOf(p);if(!xy)continue;const key=p.placeId||p.name+'|'+xy.join(',');const found=grouped.get(key);if(found)found.notes.push(...p.notes);else grouped.set(key,{...p,notes:[...p.notes]})}
    for(const p of grouped.values()){
     const el=document.createElement('button');el.className='memory-pin';el.setAttribute('aria-label',p.name);
     el.innerHTML='<span class="photo-fan">'+p.notes.filter(n=>validImage(n.image)).slice(0,3).map((n,i)=>'<img src="'+n.image+'" alt="'+esc(p.name)+'" style="--turn:'+((i-1)*12)+'deg">').join('')+'</span><strong>'+esc(p.name)+'</strong><span class="excerpt">'+esc(p.notes.find(n=>n.text)?.text||'')+'</span>'+emotionTags(p.notes);
     el.classList.toggle('show-emotions',emotions);
     el.onclick=()=>modal('<h2>'+esc(p.name)+'</h2>'+p.notes.map(n=>'<section class="card">'+(validImage(n.image)?'<img class="photo" src="'+n.image+'" alt="'+esc(p.name)+'">':'')+'<p>'+esc(n.text)+'</p><time>'+esc((n.at||'').slice(0,10))+'</time>'+editNote(n)+'</section>').join('')+control('关闭','close'));
     new maplibregl.Marker({element:el}).setLngLat(locationOf(p)).addTo(map);
    }
   }else{
    for(const c of catalog){const lit=cities.includes(c.name)||cities.some(n=>c.aliases?.includes(n));const el=document.createElement('button');el.className='city-pin'+(lit?' lit':'');el.textContent=c.name;el.setAttribute('aria-label',c.name+(lit?' 已点亮':' 未点亮'));el.onclick=()=>{city=c.name;display()};new maplibregl.Marker({element:el}).setLngLat(c.coords).addTo(map)}
   }
  });
 }
 function review(){
  const d=active.data;
  modal('<h2>回看这一程</h2><form id="memory-finish">'+[...(d.stops||[]),...(d.branches||[])].map(n=>'<label><input type="checkbox" name="visited" value="'+esc(n.id)+'" '+(['done','arrived'].includes(n.state)?'checked':'')+'>'+esc(n.name)+'</label>').join('')+'<div class="actions"><button class="primary">生成私人游记书</button><button type="button" data-close>取消</button></div></form>');
 }
 function privateBook(){
  const t=active,d=t.data,visited=points(t),notes=observations(t),linked=new Set(visited.flatMap(p=>p.notes.map(n=>n.id)));
  const content=n=>'<div class="note">'+(validImage(n.image)?'<img class="photo" src="'+n.image+'" alt="旅行照片">':'')+'<p>'+esc(n.text)+'</p><time>'+esc((n.at||'').slice(0,10))+'</time>'+editNote(n)+'</div>';
  $('#app').innerHTML='<article class="handbook-page"><div class="book-cover"><div class="bird-mark">⌁</div><h1>'+esc(d.title)+'</h1><span class="tag">私人游记书</span><p>'+esc(tripCity(t))+' · '+esc(d.date)+'</p></div>'+visited.map(p=>'<section class="card"><h2>'+esc(p.name)+'</h2>'+(p.arrivedAt?'<time>'+esc(new Date(p.arrivedAt).toLocaleString('zh-CN'))+'</time>':'')+p.notes.map(content).join('')+'</section>').join('')+(notes.some(n=>!linked.has(n.id))?'<h2>其他随记</h2>'+notes.filter(n=>!linked.has(n.id)).map(content).join(''):'')+'<h2>已记录支出</h2><p class="balance">¥'+(d.expenses||[]).reduce((sum,e)=>sum+e.amount,0).toFixed(2)+'</p></article><div class="actions">'+control('地图相册','trip-album',t.id)+button('补照片与随笔','note')+control('旅行结算','settlement',t.id)+button('返回旅行','home')+'</div>';
 }
 window.renderAdditional=page=>{if(page==='memories'){display();return true}dispose();if(page==='review'&&active){privateBook();return true}return previous?.(page)};
 document.addEventListener('click',e=>{
  if(e.target.closest('[data-action="finish"]')){e.stopImmediatePropagation();if(stops().some(n=>(n.locked||n.reserved)&&!['done','arrived','skipped'].includes(n.state))&&!confirm('还有必去或预约项目，确认结束并回看？'))return;review();return}
  const b=e.target.closest('[data-memory]');if(!b)return;e.stopImmediatePropagation();
  Promise.resolve().then(async()=>{
   const a=b.dataset.memory,value=b.dataset.value;
   if(a==='close'){$('#modal').close();return}
   if(a==='emotions'){emotions=!emotions;document.querySelectorAll('.memory-pin').forEach(pin=>pin.classList.toggle('show-emotions',emotions));b.textContent=emotions?'隐藏情感标记':'显示情感标记';return}
   if(a==='trip-album'){all=(await api('records')).items;mode='footprints';tripId=value;city=tripCity(all.find(t=>t.id===value));view='memories';display();return}
   if(a==='settlement'){
    const t=active,visited=points(t),spent=(t.data.expenses||[]).reduce((sum,e)=>sum+e.amount,0),groups={};for(const e of t.data.expenses||[])groups[e.category]=(groups[e.category]||0)+e.amount;
    modal('<h2>'+esc(t.data.title)+'</h2><div class="postmark">平安归来</div><p>实际到访 '+visited.length+' 处</p><p>随笔 '+observations(t).filter(n=>n.text).length+' 段 · 照片 '+observations(t).filter(n=>validImage(n.image)).length+' 张</p><p>临时探索 '+(t.data.branches||[]).filter(n=>n.state==='done').length+' 处</p><h3>已记录支出 ¥'+spent.toFixed(2)+'</h3>'+Object.entries(groups).map(([name,total])=>'<p>'+esc(name)+' · ¥'+total.toFixed(2)+'</p>').join('')+'<p>预算 ¥'+esc(t.data.budget??'待填写')+'</p><button data-close>关闭</button>');return;
   }
   if(a==='book'){await refresh();active=records.find(t=>t.id===value);view='review';render();return}
   if(a==='locate'){modal('<h2>标记地点</h2><form id="memory-location"><input type="hidden" name="target" value="'+esc(value)+'"><label>经度<input name="longitude" type="number" min="-180" max="180" step="any" required></label><label>纬度<input name="latitude" type="number" min="-90" max="90" step="any" required></label><button>保存</button></form>');return}
   if(a==='city'){city=value;tripId='';display();return}
   if(a==='trip'){tripId=value;display();return}
   if(a==='national'){city='';tripId='';display();return}
   await open(a);
  }).catch(error=>message(error.message));
 },true);
 document.addEventListener('submit',e=>{
  const f=e.target;if(!['memory-finish','memory-location'].includes(f.id))return;e.preventDefault();e.stopImmediatePropagation();
  Promise.resolve().then(async()=>{
   const values=new FormData(f);
   if(f.id==='memory-finish'){
    const selected=new Set(values.getAll('visited')),d=structuredClone(active.data);
    d.stops=d.stops.map(n=>({...n,state:selected.has(n.id)?'done':'skipped'}));d.branches=(d.branches||[]).map(n=>({...n,state:selected.has(n.id)?'done':'skipped'}));d.status='finished';view='review';await save(d);
   }else{
    const [id,nodeId]=values.get('target').split('|'),trip=all.find(t=>t.id===id),d=structuredClone(trip.data),node=d.stops.find(n=>n.id===nodeId);
    node.longitude=Number(values.get('longitude'));node.latitude=Number(values.get('latitude'));
    if(!coords(node))throw Error('经纬度不正确');await api('records/'+id,'PATCH',{data:d});trip.data=d;display();
   }
   $('#modal').close();
  }).catch(error=>message(error.message));
 },true);
 window.ZhuyeMemories={trips,observations,validImage,open};
})();

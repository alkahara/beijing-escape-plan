(() => {
  'use strict';
  const D = window.TRAVEL_DATA, $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const star = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 3 2.8 5.7 6.3.9-4.5 4.4 1.1 6.2-5.7-3-5.7 3 1.1-6.2-4.5-4.4 6.3-.9Z"/></svg>';
  const heart = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.6 4.3 13a4.9 4.9 0 0 1 6.9-7L12 6.8l.8-.8a4.9 4.9 0 0 1 6.9 7Z" fill="currentColor" stroke="none"/></svg>';
  const byId = new Map(D.entries.map(x => [x.id,x]));
  let route = -1, selected = null, favorites = new Set(), map, ready = false, markers = [], schematic = false;
  let visible = [], baseAdded = false, baseHealthy = false, returnFocus = null, labelFrame = 0;
  // 自动演示：step=-1 为全景（所有线路、无卡片、线路名上路径），0..N-1 为单条线路。
  const TOUR_INTERVAL = 5000;
  const tour = {active:true, step:-1, timer:null};
  const tourPromo = () => tour.active && tour.step >= 0;
  const tourOverview = () => tour.active && tour.step < 0;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  try { const saved = JSON.parse(localStorage.getItem('rail-city-favs-v2') || '[]'); if(Array.isArray(saved)) favorites = new Set(saved.filter(id => byId.has(id))); } catch (_) {}
  try { if(localStorage.getItem('rail-city-favs-v2') === null) {
    const old = JSON.parse(localStorage.getItem('beijing-rail-favs') || '[]');
    if(Array.isArray(old)) { for(const row of D.legacyFavorites) if(old.includes(row.id)) {
      const city=D.entries.find(x=>x.aliases.includes(row.city)); if(city) favorites.add(city.id);
    } if(favorites.size) localStorage.setItem('rail-city-favs-v2',JSON.stringify([...favorites])); }
  } } catch(_) {}
  Object.keys(D.stationGuide).forEach(s=>$('station').add(new Option(s,s)));
  [...new Set(D.entries.flatMap(x=>x.tags))].sort().forEach(t=>$('theme').add(new Option(t,t)));
  $('rail-guide').innerHTML = '<h3>北京出发站</h3>'+Object.entries(D.stationGuide).map(([s,n])=>'<p><strong>'+esc(s)+'</strong>：'+esc(n)+'</p>').join('')+'<h3>其他既有线与市郊线</h3><p>'+esc(D.otherRailways)+'</p><h3>线路资料</h3>'+D.railSources.map(([n,u])=>'<p><a href="'+esc(u)+'" target="_blank" rel="noopener">'+esc(n)+'</a></p>').join('');
  D.routes.forEach((r,i) => $('route').add(new Option(r.name,i)));
  $('rail-guide').innerHTML += '<h3>完整线路与接驳记录</h3>'+D.legacyRoutes.map(r=>'<details><summary>'+esc(r.name)+'</summary><p>'+esc(r.line)+'<br>'+esc(r.path)+'</p>'+r.items.map(x=>'<p><strong>'+esc(x.city)+'</strong> · '+esc(x.stop)+'<br>'+esc(x.sights)+'<br>'+esc(x.note)+(x.edge?'<br>'+esc(x.edge):'')+'</p>').join('')+'</details>').join('');
  for(let m=1;m<=12;m++) $('month').add(new Option(m+' 月',m));
  $('updated').textContent = D.updated;
  $('data-note').textContent = D.coordinateNote;
  $('route-key').innerHTML = D.routes.map((r,i) => `<button data-route="${i}" style="--route:${r.color}">${esc(r.name.split(' · ')[1])}</button>`).join('');
  const activeRoutes = () => route < 0 ? D.routes : [D.routes[route]];
  function results() {
    const q = $('search').value.trim().toLocaleLowerCase(), month = +$('month').value;
    let items = D.entries.filter(x => (!$('station').value || x.stations.includes($('station').value)) && (!$('theme').value || x.tags.includes($('theme').value)) && (route < 0 || x.routes.includes(route) || D.routes[route].paths.some(p=>p.includes(x.id))) && (!month || x.months.includes(month)) && (!$('saved').checked || favorites.has(x.id)) && (!q || [x.name,x.sights,x.reason,...Object.values(x.fields),...x.tags].join(' ').toLocaleLowerCase().includes(q)));
    if($('sort').value === 'score') items.sort((a,b)=>b.score-a.score);
    else if(route >= 0) { const order = [...new Set(D.routes[route].paths.flat())]; items.sort((a,b)=>order.indexOf(a.id)-order.indexOf(b.id)); }
    return items;
  }
  function render() {
    visible = results();
    $('map-metric-caption').innerHTML=esc(window.TRAIN_VIEW.context())+' · 非实时 · — 表示无符合记录'+window.TRAIN_VIEW.shadeLegend(tourPromo());
    if(selected && !visible.some(x=>x.id===selected)) closeDetail(false);
    $('count').textContent = `${visible.length} 个目的地`;
    $('route-title').textContent = route < 0 ? '从北京，向四面八方' : D.routes[route].name;
    $('route-description').textContent = route < 0 ? '11 个旅游方向。选择一条路线，查看沿途值得停留的城市。' : '按城市串联的旅行思路，可分段游玩。虚线为支线，不代表直达车次。';
    $('route-key').hidden = route >= 0;
    $('map-title').textContent = route < 0 ? '北京出发 · 旅游路线' : D.routes[route].name;
    $('city-list').innerHTML = visible.length ? visible.map(x => `<article class="city${selected===x.id?' selected':''}" data-city="${esc(x.id)}"><button class="city-main" data-select="${esc(x.id)}" aria-label="查看${esc(x.name)}详情" aria-pressed="${selected===x.id}"><span class="city-heading"><span class="city-name">${esc(x.name)}</span><span class="score">${x.score.toFixed(1)}</span></span><span class="city-reason">${esc(x.reason)}</span></button><button class="favorite" data-save="${esc(x.id)}" aria-label="${favorites.has(x.id)?'取消收藏':'收藏'}${esc(x.name)}" aria-pressed="${favorites.has(x.id)}">${star}</button></article>`).join('') : '<div class="empty">没有符合条件的目的地。<br><button class="text-button" data-reset>清除筛选</button></div>';
    drawMap();
  }
  function toggleSave(id) {
    if(window.parent!==window && new URLSearchParams(location.search).has('bird')) {
      window.parent.postMessage({type:'bird:favorite',city:id},location.origin);
      return;
    }
    favorites.has(id) ? favorites.delete(id) : favorites.add(id);
    try {localStorage.setItem('rail-city-favs-v2',JSON.stringify([...favorites]));} catch(_) {$('map-status').textContent='浏览器无法保存收藏；本次浏览仍可使用。';}
    render(); if(selected && !$('detail').hidden) detail(byId.get(selected));
    updateWishlist();
  }
  function wishMetric(x) {
    const r = window.TRAIN_VIEW.record(x);
    if(!r || !r.train || r.train === '无') return '<span>车次 <b>—</b></span>';
    const dur = r.duration == null ? '用时未填' : (r.duration < 60 ? r.duration + '分' : Math.floor(r.duration/60) + '小时' + (r.duration%60 ? r.duration%60 + '分' : ''));
    const price = r.price == null ? '票价未填' : '¥' + r.price;
    const shade = r.price == null ? '' : window.TRAIN_VIEW.shadeOf ? window.TRAIN_VIEW.shadeOf(r.price) : (r.price < 100 ? 'low' : r.price <= 200 ? 'mid' : 'high');
    return `<span class="price-${shade}">票价 <b>${esc(price)}</b></span><span>用时 <b>${esc(dur)}</b></span>`;
  }
  function updateWishlist() {
    $('wishlist-count').textContent = favorites.size;
    $('wishlist-sub').textContent = favorites.size ? `已收藏 ${favorites.size} 座心动城市，点卡片查看介绍，随时调整清单。` : '把心动城市收进这里，慢慢规划出发。';
    if($('wishlist').hidden) return;
    const cities=[...favorites].map(id=>byId.get(id)).filter(Boolean);
    $('wishlist-list').innerHTML = cities.length ? cities.sort((a,b)=>b.score-a.score).map(x=>`<article class="wish-card" data-city="${esc(x.id)}"><span class="wish-score">${x.score.toFixed(1)}</span><h3>${esc(x.name)}</h3><p class="wish-reason">${esc(x.reason)}</p><div class="wish-metric">${wishMetric(x)}</div><p class="wish-sights">看什么：${esc(x.sights)}</p><div class="wish-card-actions"><button class="wish-open" data-select="${esc(x.id)}">查看介绍</button><button class="wish-remove" data-save="${esc(x.id)}" aria-label="移出心愿清单">♥ 移出</button></div></article>`).join('') : '<div class="empty">心愿清单还是空的。<br>在地图上点开城市介绍，按「喜欢 · 加入心愿清单」即可收藏。</div>';
  }
  function toggleWishlist(show) {
    stopTour();
    const open = show === undefined ? $('wishlist').hidden : show;
    $('wishlist').hidden = !open;
    $('wishlist-open').setAttribute('aria-expanded',String(open));
    if(open){ closeDetail(false); setMobile(true); $('more-filters').open=false; updateWishlist(); }
  }
  function quickMetric(x) {
    const r = window.TRAIN_VIEW.record(x);
    if(!r || !r.train || r.train === '无') return '<span>车次 <b>—</b></span>';
    const dur = r.duration == null ? '用时未填' : (r.duration < 60 ? r.duration + '分' : Math.floor(r.duration/60) + '小时' + (r.duration%60 ? r.duration%60 + '分' : ''));
    const price = r.price == null ? '票价未填' : '¥' + r.price;
    const shade = r.price == null ? '' : window.TRAIN_VIEW.shadeOf ? window.TRAIN_VIEW.shadeOf(r.price) : (r.price < 100 ? 'low' : r.price <= 200 ? 'mid' : 'high');
    return `<span class="price-${shade}">票价 <b>${esc(price)}</b></span><span>用时 <b>${esc(dur)}</b></span>`;
  }
  function detail(x) {
    const fields = {geo:'地理',history:'历史',culture:'人文',food:'吃什么',custom:'风俗'};
    const climate=D.climate[x.zone];
    const transport=D.legacyRoutes.flatMap(r=>r.items.filter(row=>x.aliases.includes(row.city)).map(row=>'<p><strong>'+esc(r.name)+'</strong><br>'+esc(r.line)+'<br>下车：'+esc(row.stop)+'<br>'+esc(row.note)+(row.edge?'<br>'+esc(row.edge):'')+'</p>')).join('');
    const fav = favorites.has(x.id);
    const row = (label,val) => val ? `<div class="d-row"><span class="d-key">${label}</span><span class="d-val">${esc(val)}</span></div>` : '';
    const cultureRows = Object.entries(fields).filter(([k])=>x.fields[k]).map(([k,label])=>row(label,x.fields[k])).join('');
    const climateBlock = climate ? `<section class="d-section"><div class="d-row"><span class="d-key">气候 · ${esc(climate[0])}</span><span class="d-val">${esc(climate[1])}</span></div></section>` : '';
    const trafficBlock = `<section class="d-section"><div class="d-row"><span class="d-key">出发站</span><span class="d-val">${esc(x.stations.join(' / '))}</span></div><div class="d-row"><span class="d-key">下车参考</span><span class="d-val">${esc(x.stops.join('；'))}${x.note?'<br>'+esc(x.note):''}</span></div></section>`;
    const noteBlock = `${x.edge?`<p class="d-note">${esc(x.edge)}</p>`:''}<p class="d-note">落点为城市／区域的近似代表位置，不是车站或景区入口。</p>`;
    const R = window.CITY_RESEARCH?.cities?.[x.id];
    const researchBlock = R ? (() => {
      const money = v => (v==null? '待核实' : (v===0? '免费' : '¥'+v));
      const ticketRows = (R.tickets||[]).map(t=>{
        const price = (t.peak!=null||t.off!=null)
          ? (t.off!=null&&t.off!==t.peak ? `${money(t.peak)} / 淡季 ${money(t.off)}` : money(t.peak))
          : '待核实';
        const extra = [t.condition,t.season,t.note].filter(Boolean).join('；');
        return `<div class="d-row"><span class="d-key">${esc(t.spot)}<br><span class="d-sub">${esc(t.type)}</span></span><span class="d-val"><b class="d-price">${esc(price)}</b>${extra?`<br><span class="d-sub">${esc(extra)}</span>`:''}</span></div>`;
      }).join('');
      const hours = R.hours ? [R.hours.peak?`旺季 ${esc(R.hours.peak)}`:'', R.hours.off?`淡季 ${esc(R.hours.off)}`:''].filter(Boolean).join('<br>') : '';
      const accessRows = (R.access||[]).map(a=>`<div class="d-row"><span class="d-key">${esc(a.from)}</span><span class="d-val">${esc(a.how)}${a.note?`<br><span class="d-sub">${esc(a.note)}</span>`:''}</span></div>`).join('');
      const listItems = arr => (arr||[]).map(v=>`<li>${esc(v)}</li>`).join('');
      const srcLinks = (R.sources||[]).filter(s=>s.url).map(s=>`<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a>`).join('');
      return `<section class="d-section d-research"><p class="d-heading">实用信息 · 联网核实（${esc(window.CITY_RESEARCH.updated)}）</p>${ticketRows?`<div class="d-ticket-block">${ticketRows}</div>`:''}${hours?`<div class="d-row"><span class="d-key">开放时间</span><span class="d-val">${hours}</span></div>`:''}${R.booking?`<div class="d-row"><span class="d-key">预约方式</span><span class="d-val">${esc(R.booking)}</span></div>`:''}${accessRows}${R.duration?`<div class="d-row"><span class="d-key">建议时长</span><span class="d-val">${esc(R.duration)}</span></div>`:''}${(R.highlights||[]).length?`<div class="d-row"><span class="d-key">必看</span><span class="d-val"><ul class="d-mini">${listItems(R.highlights)}</ul></span></div>`:''}${(R.warnings||[]).length?`<div class="d-row"><span class="d-key">避坑</span><span class="d-val"><ul class="d-mini d-warn">${listItems(R.warnings)}</ul></span></div>`:''}${srcLinks?`<details class="refs d-refs"><summary>资料来源（${(R.sources||[]).length}）</summary>${srcLinks}</details>`:''}</section>`;
    })() : '';
    $('detail').innerHTML = `<div class="detail-hero"><div class="detail-hero-top"><div><h2>${esc(x.name)}</h2><span class="meta">景点独特性 ${x.score.toFixed(1)} / 10 · 编者评分</span></div><button class="close" id="close-detail" aria-label="关闭城市介绍">关闭</button></div><p class="reason">${esc(x.reason)}</p><div class="detail-quick">${quickMetric(x)}<span>建议 <b>${esc(x.months.join('、'))} 月</b></span></div><button class="heart-detail" data-save="${esc(x.id)}" aria-pressed="${fav}">${fav?heart+' 已心动 · 从心愿清单移除':heart+' 喜欢 · 加入心愿清单'}</button></div><div class="detail-body"><section class="d-section"><div class="d-row"><span class="d-key">看什么</span><span class="d-val d-highlight">${esc(x.sights)}</span></div></section>${researchBlock}<section class="d-section"><p class="d-heading">风土与人文</p>${cultureRows}</section>${climateBlock}${trafficBlock}${noteBlock}<details class="refs d-refs"><summary>线路与接驳补充</summary>${transport}</details><details class="refs d-refs"><summary>资料来源</summary>${climate?`<a href="${esc(climate[2])}" target="_blank" rel="noopener">区域气候依据</a>`:""}${x.refs.map(([name,url])=>`<a href="${esc(url)}" target="_blank" rel="noopener">${esc(name)}</a>`).join('')}</details></div>`;
    $('detail').hidden = false;
    $('detail').insertAdjacentHTML('beforeend','<div class="d-section"><a class="heart-detail" target="_top" href="/dev/journey/index.html?city='+encodeURIComponent(x.name)+'">去这里旅行</a></div>');
    $('detail-backdrop').hidden = false;
    $('detail').insertAdjacentHTML('beforeend',window.TRAIN_VIEW.detailFor(x));
    $('detail').scrollTop=0;
    $('close-detail').onclick = () => closeDetail(true);
  }
  function selectCity(id) {
    const x=byId.get(id); if(!x) return;
    if(window.parent!==window && new URLSearchParams(location.search).has('bird'))window.parent.postMessage({type:'bird:city',city:x.name},location.origin);
    returnFocus = document.activeElement; selected=id;
    if(!$('wishlist').hidden) toggleWishlist(false);
    setMobile(true);$('more-filters').open=false;
    render(); detail(x); $('detail').scrollTop=0;
    if(ready && !schematic) map.easeTo({center:x.coords,zoom:Math.max(map.getZoom(),6.8),duration:reduce?0:550,padding:{right:matchMedia('(max-width:760px)').matches?0:260,bottom:matchMedia('(max-width:760px)').matches?200:0}});
    $('close-detail').focus({preventScroll:true});
  }
  function closeDetail(focus) {selected=null;$('detail').hidden=true;$('detail-backdrop').hidden=true;if(focus){render();if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});else $('route').focus();}}
  function chooseRoute(value) {route=Number(value);$('route').value=route;closeDetail(false);render();fit();}
  function reset() {$('search').value='';$('month').value='';$('station').value='';$('theme').value='';$('saved').checked=false;$('sort').value='route';chooseRoute(-1);}
  $('route-key').onclick=e=>{const b=e.target.closest('[data-route]');if(b)chooseRoute(b.dataset.route);};
  $('route').onchange=e=>chooseRoute(e.target.value);
  ['search','month','station','theme','saved','sort'].forEach(id=>$(id).addEventListener(id==='search'?'input':'change',render));
  document.addEventListener('click',e=>{const save=e.target.closest('[data-save]'),select=e.target.closest('[data-select]');if(save)toggleSave(save.dataset.save);else if(select)selectCity(select.dataset.select);else if(e.target.closest('[data-reset]'))reset();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape' && selected)closeDetail(true);});
  $('reset').onclick=reset;
  $('search').addEventListener('input',()=>{if($('search').value.trim()){setMobile(false);$('more-filters').open=false;}});
  function setMobile(show) {$('destinations').hidden=show;$('mobile-view').setAttribute('aria-expanded',String(!show));}
  $('mobile-view').onclick=()=>{const opening=$('destinations').hidden;setMobile(!opening);$('more-filters').open=false;if(opening)closeDetail(false);};
  $('close-list').onclick=()=>{setMobile(true);$('mobile-view').focus();};
  $('more-filters').addEventListener('toggle',()=>{if($('more-filters').open){setMobile(true);closeDetail(false);}});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'){setMobile(true);$('more-filters').open=false;}});
  $('overview').onclick=()=>{closeDetail(false);render();fit();};
  function setMode(value) {schematic=value;$('schematic').hidden=!value;$('map').hidden=value;$('mode').setAttribute('aria-pressed',String(value));$('mode').textContent=value?'地理底图':'路线示意';$('map-status').textContent=value?'示意模式 · 按城市位置排列，线路不代表真实轨道。':baseHealthy?'连线为旅游路线示意 · 城市为近似代表位置。':'底图加载中；若网络不可用，可切换路线示意。';if(value){$('route-card-layer').replaceChildren();$('route-card-leaders').replaceChildren();drawSchematic();}else if(map){map.resize();fit();layoutLabels();}else initMap();}
  $('mode').onclick=()=>setMode(!schematic);
  function lines() {return activeRoutes().flatMap(r=>r.paths.map((path,j)=>({type:'Feature',properties:{route:r.id,color:r.color,branch:j>0?1:0},geometry:{type:'LineString',coordinates:path.map(n=>D.coords[n])}})));}
  function fit() {if(!ready || schematic)return;const points=activeRoutes().flatMap(r=>r.paths.flat().map(n=>D.coords[n]));const bounds=points.reduce((b,p)=>b.extend(p),new maplibregl.LngLatBounds());map.fitBounds(bounds,{padding:{top:110,bottom:65,left:45,right:45},maxZoom:9,duration:reduce?0:550});}
  function drawMap() {
    if(ready) {
      map.getSource('travel-lines').setData({type:'FeatureCollection',features:lines()});
      markers.forEach(m=>m.remove());markers=[];
      [{id:'北京',name:'北京',coords:D.coords['北京'],routes:[0]},...visible].forEach(x=>{
        const button=document.createElement('button');button.className='city-marker'+(selected===x.id?' selected':'');button.style.setProperty('--route',x.id==='北京'?'#22352f':D.routes[route<0?x.routes[0]:route].color);
        const metric=x.id==='北京'||route>=0||tourOverview()?'':window.TRAIN_VIEW.metricFor(x);
        const description=metric?window.TRAIN_VIEW.labelFor(x).description:'';
        button.dataset.cityId=x.id;
        button.setAttribute('aria-label',x.id==='北京'?'北京出发点':'查看'+x.name+'，'+description);button.innerHTML='<b></b><span class="city-name-label">'+esc(x.name)+'</span>'+(metric?window.TRAIN_VIEW.labelHTML(x):'');
        button.title=x.name+(description?' · '+description:'');
        if(x.id==='北京')button.onclick=fit;else button.onclick=()=>selectCity(x.id);
        const marker=new maplibregl.Marker({element:button,anchor:'left',offset:[-5,0]}).setLngLat(x.coords).addTo(map);marker.city=x;markers.push(marker);
      });
    }
    if(ready)layoutLabels();
    if(schematic)drawSchematic();
  }
  function layoutLabels(){
    const priority=x=>(x.id===selected?1000:0)+(x.id==='北京'?200:window.TRAIN_VIEW.metricFor(x)!=='—'?100:0)+(x.score||0);
    const projected=markers.map(marker=>({marker,city:marker.city,p:map.project(marker.city.coords),width:marker.city.id==='北京'?70:window.TRAIN_VIEW.labelFor(marker.city,tourPromo()).width})).sort((a,b)=>priority(b.city)-priority(a.city));
    const w=map.getContainer().clientWidth,h=map.getContainer().clientHeight;
    const railSegments=activeRoutes().flatMap(r=>r.paths.flatMap(path=>path.slice(1).map((id,i)=>[map.project(D.coords[path[i]]),map.project(D.coords[id])])));
    const cardLayer=$('route-card-layer'),leaderLayer=$('route-card-leaders');
    if(route>=0&&!schematic){
      const inFrame=projected.filter(m=>m.city.id!=='北京'&&m.p.x>=0&&m.p.x<=w&&m.p.y>=0&&m.p.y<=h);
      const cards=layoutRouteCards(inFrame.map((m,i)=>({id:m.city.id,x:m.p.x,y:m.p.y,width:m.width,height:76,priority:priority(m.city),index:i})),w,h,railSegments),leaders=[];
      cardLayer.innerHTML=inFrame.map(m=>{const card=cards.get(m.city.id);if(!card)return '';const edge=nearestCardEdge(m.p.x,m.p.y,card);leaders.push(`<line x1="${m.p.x}" y1="${m.p.y}" x2="${edge.x}" y2="${edge.y}"/>`);return `<div class="route-info-card" data-select="${esc(m.city.id)}" role="button" tabindex="0" aria-label="查看${esc(m.city.name)}城市介绍 · ${esc(window.TRAIN_VIEW.labelFor(m.city,tourPromo()).description)}" style="left:${card.x}px;top:${card.y}px;--label-width:${m.width}px">${window.TRAIN_VIEW.labelHTML(m.city,tourPromo())}</div>`;}).join('');
      leaderLayer.setAttribute('viewBox',`0 0 ${w} ${h}`);leaderLayer.innerHTML=leaders.join('');
    }else{cardLayer.replaceChildren();leaderLayer.replaceChildren();}
    const occupied=[];
    projected.forEach(m=>{
      const {city,p,width}=m;
      const onScreen=p.x>=0&&p.y>=0&&p.x<=map.getContainer().clientWidth&&p.y<=map.getContainer().clientHeight;
      const offset=p.x+width>map.getContainer().clientWidth-12?-width+12:0;
      const rect={x:p.x+offset-3,y:p.y-69,w:width+8,h:city.id==='北京'?28:90};
      const element=m.marker.getElement();
      element.style.setProperty('--label-offset',offset+'px');
      element.style.setProperty('--label-bottom','14px');
      element.querySelector('.label-leader')?.remove();
      const collision=occupied.some(r=>rectsOverlap(rect,r));
      element.classList.toggle('label-hidden',route<0&&collision&&city.id!==selected);
      element.style.zIndex=city.id===selected?'20':city.id==='北京'?'8':'3';
      if(onScreen&&!collision)occupied.push(rect);
    });
    drawTourNames();
  }
  function scheduleLabelLayout(){if(labelFrame)return;labelFrame=requestAnimationFrame(()=>{labelFrame=0;layoutLabels();});}
  const rectsOverlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
  function nearestCardEdge(x,y,r){const cx=Math.max(r.x,Math.min(x,r.x+r.w)),cy=Math.max(r.y,Math.min(y,r.y+r.h));if(cx===x&&cy===y){const ds=[[Math.abs(x-r.x),r.x,y],[Math.abs(x-r.x-r.w),r.x+r.w,y],[Math.abs(y-r.y),x,r.y],[Math.abs(y-r.y-r.h),x,r.y+r.h]].sort((a,b)=>a[0]-b[0]);return{x:ds[0][1],y:ds[0][2]};}return{x:cx,y:cy};}
  const segmentsCross=(a,b,c,d)=>{const cross=(p,q,r)=>(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);return cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0;};
  function segmentHitsRect(a,b,r){for(let i=0;i<=10;i++){const x=a.x+(b.x-a.x)*i/10,y=a.y+(b.y-a.y)*i/10;if(x>=r.x&&x<=r.x+r.w&&y>=r.y&&y<=r.y+r.h)return true;}return false;}
  function layoutRouteCards(nodes,w,h,railSegments){
    const occupied=[],leaders=[],result=new Map(),dirs=[[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1]],distances=[48,92,144,208,286];
    for(const node of nodes){let best=null,bestCost=Infinity;
      for(const distance of distances)for(let k=0;k<8;k++){
        const [dx,dy]=dirs[(k+(node.index%2?2:6))%8];
        const rawX=node.x+dx*(distance+(dx?24:0))-(dx<0?node.width:dx===0?node.width/2:0);
        const rawY=node.y+dy*(distance*.68+24)-(dy<0?node.height:dy===0?node.height/2:0);
        const x=Math.max(12,Math.min(w-node.width-12,rawX)),y=Math.max(94,Math.min(h-node.height-18,rawY));
        const rect={x,y,w:node.width,h:node.height},outside=Math.abs(rawX-x)+Math.abs(rawY-y);
        const overlap=occupied.reduce((sum,r)=>sum+Math.max(0,Math.min(x+rect.w,r.x+r.w)-Math.max(x,r.x))*Math.max(0,Math.min(y+rect.h,r.y+r.h)-Math.max(y,r.y)),0);
        const edge=nearestCardEdge(node.x,node.y,rect),railHits=railSegments.reduce((n,s)=>n+(segmentHitsRect(s[0],s[1],rect)?1:0),0);
        const crossings=leaders.reduce((n,s)=>n+(segmentsCross({x:node.x,y:node.y},edge,s[0],s[1])?1:0),0);
        const railCrossings=railSegments.reduce((n,s)=>n+(segmentsCross({x:node.x,y:node.y},edge,s[0],s[1])?1:0),0);
        const preferred=((node.index%2===0)===(dx>0))?0:32;
        const cost=overlap*1000+outside*900+railHits*135+crossings*750+railCrossings*180+Math.hypot(edge.x-node.x,edge.y-node.y)*.42+preferred;
        if(cost<bestCost){best={...rect,edge};bestCost=cost;}
      }
      result.set(node.id,best);occupied.push(best);leaders.push([{x:node.x,y:node.y},best.edge]);
    }
    return result;
  }
  function schematicProjector(w,h){
    const features=lines(),pts=features.flatMap(f=>f.geometry.coordinates);
    const minX=Math.min(...pts.map(p=>p[0]))-.7,maxX=Math.max(...pts.map(p=>p[0]))+.7,minY=Math.min(...pts.map(p=>p[1]))-.5,maxY=Math.max(...pts.map(p=>p[1]))+.5;
    const scale=Math.min((w-85)/((maxX-minX)*.78),(h-230)/(maxY-minY));
    return p=>[w/2-12+(p[0]-(minX+maxX)/2)*scale*.78,h/2+25-(p[1]-(minY+maxY)/2)*scale];
  }
  function drawSchematic() {
    if(!schematic)return;
    const features=lines();
    const w=$('schematic').clientWidth||900,h=$('schematic').clientHeight||760,xy=schematicProjector(w,h);
    const routeSVG=features.map(f=>`<polyline points="${f.geometry.coordinates.map(p=>xy(p).join(',')).join(' ')}" fill="none" stroke="${f.properties.color}" stroke-width="${route<0?2:3}" stroke-linejoin="round" ${f.properties.branch?'stroke-dasharray="6 5"':''} opacity=".75"/>`).join('');
    const schematicCities=[{id:'北京',name:'北京',coords:D.coords['北京']},...visible].sort((a,b)=>(b.id===selected?1000:0)+(b.score||0)-(a.id===selected?1000:0)-(a.score||0));
    const schematicNodes=schematicCities.filter(x=>x.id!=='北京').map((x,index)=>{const [px,py]=xy(x.coords);return{id:x.id,x:px,y:py,width:window.TRAIN_VIEW.labelFor(x,tourPromo()).width,height:76,index,priority:(x.id===selected?1000:0)+(x.score||0)};});
    const schematicRails=features.flatMap(f=>{const c=f.geometry.coordinates.map(xy);return c.slice(1).map((p,i)=>[ {x:c[i][0],y:c[i][1]},{x:p[0],y:p[1]} ]);});
    const schematicCards=route>=0?layoutRouteCards(schematicNodes.filter(n=>n.x>=0&&n.x<=w&&n.y>=0&&n.y<=h),w,h,schematicRails):new Map(),schematicOccupied=[];
    const pointSVG=schematicCities.map(x=>{const [a,b]=xy(x.coords),metric=x.id==='北京'||tourOverview()?'':window.TRAIN_VIEW.metricFor(x),width=x.id==='北京'?70:window.TRAIN_VIEW.labelFor(x,tourPromo()).width,placement=schematicCards.get(x.id),rect=placement||{x:Math.max(12,Math.min(a+4,w-width-12)),y:b-69,w:width+8,h:90};const hide=route<0&&x.id!==selected&&schematicOccupied.some(r=>rectsOverlap(rect,r));if(!hide)schematicOccupied.push(rect);return `<g class="schematic-city${hide?' label-hidden':''}" ${x.id==='北京'?'':`data-select="${esc(x.id)}" tabindex="0" role="button" aria-label="查看${esc(x.name)}，${esc(metric)}"`} style="cursor:pointer"><title>${esc(x.name)} · ${esc(metric)}</title><circle cx="${a}" cy="${b}" r="12" fill="transparent"/><circle cx="${a}" cy="${b}" r="${selected===x.id?6:4}" fill="${selected===x.id?'#995024':'#245c49'}" stroke="#fffdf8" stroke-width="2"/><text class="svg-city-label" x="${a+9}" y="${b+4}" font-size="13" fill="#22352f" paint-order="stroke" stroke="#fffdf8" stroke-width="4">${esc(x.name)}</text>${metric?window.TRAIN_VIEW.labelSVG(x,a,b,w,placement,tourPromo()):''}</g>`;}).join('');
    const provinceSVG=(window.TRAVEL_PROVINCES?.features||[]).map(f=>{const polygons=f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates;const path=polygons.map(p=>p.map(r=>r.map((c,i)=>{const v=xy(c);return (i?'L':'M')+v[0].toFixed(1)+','+v[1].toFixed(1);}).join('')+'Z').join('')).join('');return `<path d="${path}" fill="${f.properties.color}" stroke="#bbc4bc" stroke-width=".7" fill-rule="evenodd"/>`;}).join('');
    $('schematic').innerHTML=`<svg viewBox="0 0 ${w} ${h}" role="group" aria-label="按地理方向排列的旅游路线示意"><g class="province-fills">${provinceSVG}</g><text x="20" y="${h-65}" fill="#57665d" font-size="12">北 ↑ · 城市代表位置 · 非导航地图</text>${routeSVG}${pointSVG}</svg>`;
    $('schematic').onkeydown=e=>{const b=e.target.closest('[data-select]');if(b && ['Enter',' '].includes(e.key)){e.preventDefault();selectCity(b.dataset.select);}};
    const svg=$('schematic').querySelector('svg');
    svg.querySelectorAll('.schematic-city:not(.label-hidden)').forEach(g=>svg.appendChild(g));
    drawTourNames();
  }
  // 自动演示：全景 → 逐条线路 → 回到全景，循环；用户一操作立即停下恢复静态交互。
  function drawTourNames(){
    const layer=$('route-name-layer');
    if(!tourOverview()){layer.replaceChildren();return;}
    let project;
    if(schematic){
      const w=$('schematic').clientWidth||900,h=$('schematic').clientHeight||760,xy=schematicProjector(w,h);
      project=p=>xy(p);
    }else if(ready&&map){project=p=>{const q=map.project(p);return [q.x,q.y];};}
    else{layer.replaceChildren();return;}
    layer.innerHTML=D.routes.map(r=>{
      const path=[...r.paths].sort((a,b)=>b.length-a.length)[0];
      const [x,y]=project(D.coords[path[Math.floor(path.length/2)]]);
      const name=r.name.split(' · ')[1]||r.name;
      return `<span class="tour-route-name" style="left:${x}px;top:${y}px;--route:${r.color}">${esc(name)}</span>`;
    }).join('');
  }
  function tourShow(step){
    tour.step=step;
    route=step<0?-1:step;$('route').value=String(route);
    closeDetail(false);
    document.body.classList.toggle('tour-overview',step<0);
    $('tour-hint').textContent=step<0
      ?'自动演示中 · 全景（11 条线路）· 点击或按键进入手动浏览'
      :'自动演示中 · '+D.routes[step].name+' · 点击或按键进入手动浏览';
    render();fit();
  }
  function tourNext(){
    if(!tour.active)return;
    const next=tour.step+1;
    tourShow(next>=D.routes.length?-1:next);
  }
  function startTour(){
    tour.active=true;
    document.body.classList.remove('tour-stopped');
    tourShow(-1);
    clearInterval(tour.timer);
    tour.timer=setInterval(tourNext,TOUR_INTERVAL);
  }
  function stopTour(){
    if(!tour.active)return;
    tour.active=false;
    clearInterval(tour.timer);tour.timer=null;
    document.body.classList.add('tour-stopped');
    document.body.classList.remove('tour-overview');
    $('route-name-layer').replaceChildren();
  }
  function initMap() {
    if(!window.maplibregl){setMode(true);return;}
    try {map=new maplibregl.Map({container:'map',style:{version:8,sources:{},layers:[{id:'paper',type:'background',paint:{'background-color':'#e8ede5'}}]},center:[117,38],zoom:5,minZoom:3,maxZoom:12,attributionControl:true});}
    catch(_){setMode(true);return;}
    map.addControl(new maplibregl.NavigationControl({showCompass:false}),'bottom-right');
    map.addControl(new maplibregl.ScaleControl({maxWidth:90,unit:'metric'}),'bottom-left');
    map.on('load',()=>{
      map.addSource('travel-lines',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
      map.addLayer({id:'travel-halo',type:'line',source:'travel-lines',paint:{'line-color':'#fffdf8','line-width':6,'line-opacity':.7},layout:{'line-join':'round','line-cap':'round'}});
      for(const branch of [0,1])map.addLayer({id:'travel-line-'+branch,type:'line',source:'travel-lines',filter:['==',['get','branch'],branch],paint:{'line-color':['get','color'],'line-width':2.7,...(branch?{'line-dasharray':[3,2]}:{})},layout:{'line-join':'round','line-cap':'round'}});
      map.addLayer({id:'travel-hit',type:'line',source:'travel-lines',paint:{'line-width':18,'line-opacity':0}});
      map.on('click','travel-hit',e=>chooseRoute(e.features[0].properties.route));
      map.on('mouseenter','travel-hit',()=>map.getCanvas().style.cursor='pointer');map.on('mouseleave','travel-hit',()=>map.getCanvas().style.cursor='');
      // Add the geographic context below our locally available interactive routes.
      try {const base=window.RAIL_BASEMAP;if(base){Object.entries(base.sources).forEach(([id,source])=>map.addSource(id,source));base.layers.filter(l=>l.type!=='symbol').forEach(l=>map.addLayer(l,'travel-halo'));baseAdded=true;}}
      catch(_){$('map-status').textContent='部分底图未能加载，可切换路线示意继续浏览。';}
      // Local province geometry remains usable when online basemap requests fail.
      setTimeout(()=>{if(!baseHealthy&&!schematic){if(map.getLayer('province-fills'))$('map-status').textContent='省界地图已显示 · 在线道路底图暂不可用。';else setMode(true);}},6000);
      try {
        if(window.TRAVEL_PROVINCES?.features?.length){
          map.addSource('province-regions',{type:'geojson',data:window.TRAVEL_PROVINCES,attribution:'<a href="https://www.naturalearthdata.com/">Natural Earth</a>'});
          map.addLayer({id:'province-fills',type:'fill',source:'province-regions',paint:{'fill-color':['get','color'],'fill-opacity':.6}},'travel-halo');
          map.addLayer({id:'province-borders',type:'line',source:'province-regions',paint:{'line-color':'#aab7ac','line-width':.8,'line-opacity':.8}},'travel-halo');
        }
      } catch(error) {$('map-status').textContent='省份底色暂不可用；可切换路线示意查看离线地图。';}
      map.on('move',scheduleLabelLayout);map.on('moveend',layoutLabels);
      ready=true;drawMap();fit();
    });
    map.on('sourcedata',e=>{if(baseAdded && e.sourceId==='openmaptiles' && e.tile?.state==='loaded' && e.sourceDataType==='content'){baseHealthy=true;if(!schematic)$('map-status').textContent='连线为旅游路线示意 · 城市为近似代表位置。';}});
    map.on('idle',()=>{if(!baseHealthy && baseAdded && map.queryRenderedFeatures().some(f=>f.source==='openmaptiles')){baseHealthy=true;if(!schematic)$('map-status').textContent='连线为旅游路线示意 · 城市为近似代表位置。';}});
    map.on('error',()=>{if(!schematic)$('map-status').textContent=map.getLayer('province-fills')?'省界地图已显示 · 在线道路底图暂不可用。':'部分地图资源暂不可用；可切换“路线示意”。';});
  }
  window.addEventListener('resize',()=>{requestAnimationFrame(()=>{if(map){map.resize();if(!selected)fit();}if(schematic)drawSchematic();});});
  new ResizeObserver(()=>{if(map){map.resize();if(!selected)fit();}if(schematic)drawSchematic();}).observe(document.querySelector('.map-panel'));
  $('wishlist-open').onclick=()=>toggleWishlist();
  $('close-wishlist').onclick=()=>{toggleWishlist(false);$('wishlist-open').focus();};
  $('detail-backdrop').onclick=()=>closeDetail(true);
  document.addEventListener('train-view-change',()=>{stopTour();render();if(selected&&!$('detail').hidden)detail(byId.get(selected));});
  // 用户一旦操作（点击/键盘）即停止自动演示，并让本次操作照常生效。
  ['pointerdown','keydown'].forEach(type=>document.addEventListener(type,()=>{
    if(tour.active){stopTour();requestAnimationFrame(()=>{render();if(!schematic&&ready)layoutLabels();});}
  },true));
  updateWishlist();
  render();initMap();startTour();
  if(window.parent!==window && new URLSearchParams(location.search).has('bird')) {
    window.addEventListener('message',event=>{
      if(event.source!==window.parent||event.origin!==location.origin||event.data?.type!=='bird:favorites'||!Array.isArray(event.data.cities))return;
      favorites=new Set(event.data.cities.filter(id=>byId.has(id)));
      render();updateWishlist();if(selected&&!$('detail').hidden)detail(byId.get(selected));
    });
    window.parent.postMessage({type:'bird:map-ready'},location.origin);
  }
})();

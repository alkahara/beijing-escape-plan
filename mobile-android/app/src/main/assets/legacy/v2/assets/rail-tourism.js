/* Tourism connections are itinerary guides, distinct from the OSM rail geometry. */
window.mountRailTourism = ({map, stations, selectStation, tell}) => {
  const data = window.RAIL_TOURISM;
  if (!data) return;
  const $ = id => document.getElementById(id);
  const byId = new Map(data.cities.map(c => [c.id,c]));
  const fc = features => ({type:'FeatureCollection',features});
  let markers = [], selectedId = null;
  const point = (id, coords, extra={}) => ({type:'Feature',geometry:{type:'Point',coordinates:coords},properties:{id,...extra}});
  const routeSelect = $('tour-route');
  data.routes.forEach(r => {const o=document.createElement('option');o.value=r.id;o.textContent=r.name;routeSelect.append(o);});
  routeSelect.disabled=false;
  function visibleCities() {
    const route=routeSelect.value;
    return data.cities.filter(c => (!route || c.routes.includes(Number(route))) && (!$('priority-only').checked || c.score>=data.threshold));
  }
  function routeFeatures() {
    const chosen=routeSelect.value;
    return data.routes.filter(r => !chosen || r.id===Number(chosen)).flatMap(r => r.paths.filter(p=>p.length>1).map((path,i)=>({
      type:'Feature',properties:{route:r.id,name:r.name,path:path.join(' → '),part:i},
      geometry:{type:'LineString',coordinates:path.map(id=>data.coords[id])}
    })));
  }
  map.addSource('tour-cities',{type:'geojson',data:fc([])});
  map.addSource('tour-links',{type:'geojson',data:fc(routeFeatures())});
  map.addLayer({id:'tour-links',type:'line',source:'tour-links',paint:{'line-color':'#705083','line-width':2.3,'line-opacity':.7,'line-dasharray':[3,2]}});
  map.addLayer({id:'tour-link-hit',type:'line',source:'tour-links',paint:{'line-width':12,'line-opacity':0}});
  map.addLayer({id:'tour-city-dots',type:'circle',source:'tour-cities',paint:{'circle-radius':['case',['==',['get','capital'],true],7,['>=',['get','score'],8.5],6,4],'circle-color':['case',['==',['get','capital'],true],'#22352f',['>=',['get','score'],8.5],'#705083','#fffdf7'],'circle-stroke-width':2,'circle-stroke-color':'#fffdf7'}});
  function revealPanel() {
    document.body.classList.remove('panel-hidden');
    $('panel-toggle').setAttribute('aria-expanded','true');$('panel-toggle').textContent='收起面板';
  }
  function padding() {return innerWidth<=700?{top:50,bottom:innerHeight*.44,left:35,right:35}:{top:50,bottom:50,left:360,right:70};}
  function fitCities(cities) {
    const bounds=new maplibregl.LngLatBounds();bounds.extend(data.coords['北京']);cities.forEach(c=>bounds.extend(c.coords));
    map.fitBounds(bounds,{padding:padding(),maxZoom:8,duration:0});
  }
  function km(a,b) {
    const rad=Math.PI/180,dl=(a[1]-b[1])*rad,dn=(a[0]-b[0])*rad;
    return 12742*Math.asin(Math.min(1,Math.sqrt(Math.sin(dl/2)**2+Math.cos(a[1]*rad)*Math.cos(b[1]*rad)*Math.sin(dn/2)**2)));
  }
  function selectCity(city) {
    selectedId=city.id;revealPanel();
    $('tour-detail').hidden=false;$('tour-city-title').textContent=`${city.name} · ${city.score.toFixed(1)}`;
    $('tour-sights').textContent=city.sights;$('tour-reason').textContent=city.reason;
    $('tour-transfer').textContent=[`原清单下车点：${city.stops.join('、')}`,city.note,city.edge].filter(Boolean).join(' · ');
    const near=stations.map(s=>({s,d:km(s.coords,city.coords)})).sort((a,b)=>a.d-b.d).slice(0,3);
    $('tour-stations').replaceChildren();
    const caption=document.createElement('p');caption.className='muted';caption.textContent='附近站点 · 距区域标记直线距离';$('tour-stations').append(caption);
    near.forEach(({s,d})=>{const b=document.createElement('button');b.type='button';b.textContent=`${s.name} · ${d.toFixed(1)} km`;b.addEventListener('click',()=>selectStation(s));$('tour-stations').append(b);});
    map.easeTo({center:city.coords,zoom:Math.max(map.getZoom(),7.2),padding:padding(),duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:400});
    updateLabelVisibility();$('tour-detail').scrollIntoView({block:'nearest'});
  }
  // Dots always remain visible. Hide only colliding labels at each zoom level.
  function updateLabelVisibility() {
    const boxes=[];
    markers.sort((a,b)=>(b.city.id===selectedId)-(a.city.id===selectedId)||b.city.score-a.city.score).forEach(({city,button})=>{
      const p=map.project(city.coords),w=button.offsetWidth||100;
      const box={l:p.x-w/2,r:p.x+w/2,t:p.y-36,b:p.y-8};
      const overlaps=boxes.some(b=>!(box.r+4<b.l||box.l-4>b.r||box.b+3<b.t||box.t-3>b.b));
      const outside=box.r<0||box.l>map.getCanvas().clientWidth||box.b<0||box.t>map.getCanvas().clientHeight;
      const hidden=outside||(overlaps&&city.id!==selectedId);
      button.style.visibility=hidden?'hidden':'visible';button.tabIndex=hidden?-1:0;
      button.classList.toggle('selected',city.id===selectedId);
      if(!hidden)boxes.push(box);
    });
  }
  function render() {
    const cities=visibleCities().sort((a,b)=>b.score-a.score);
    if(selectedId&&!cities.some(c=>c.id===selectedId)){selectedId=null;$('tour-detail').hidden=true;}
    map.getSource('tour-cities').setData(fc([point('北京',data.coords['北京'],{capital:true,score:10}),...cities.map(c=>point(c.id,c.coords,{score:c.score}))]));
    map.getSource('tour-links').setData(fc(routeFeatures()));
    const show=$('city-links').checked?'visible':'none';['tour-links','tour-link-hit'].forEach(id=>map.setLayoutProperty(id,'visibility',show));
    $('tour-count').textContent=`${cities.length} 个${$('priority-only').checked?'重点':''}目的地 · 位置代表城市或区域`;
    $('tour-city-list').replaceChildren();markers.forEach(m=>m.marker.remove());markers=[];
    [...cities,{id:'北京',name:'北京',score:10,coords:data.coords['北京']}].forEach(city=>{
      const button=document.createElement('button');button.type='button';button.className='tour-city-label'+(city.id==='北京'?' capital':'');
      button.textContent=city.id==='北京'?'北京 · 出发':`${city.name} ${city.score.toFixed(1)}`;
      button.title=city.id==='北京'?'北京出发':city.sights;
      const action=()=>city.id==='北京'?fitCities(cities):selectCity(city);
      button.addEventListener('click',action);
      const marker=new maplibregl.Marker({element:button,anchor:'bottom',offset:[0,-9]}).setLngLat(city.coords).addTo(map);
      markers.push({city,button,marker});
      if(city.id!=='北京'){
        const item=document.createElement('button');item.type='button';item.textContent=`${city.name} · ${city.score.toFixed(1)}`;
        item.addEventListener('click',action);$('tour-city-list').append(item);
      }
    });
    requestAnimationFrame(updateLabelVisibility);
  }
  routeSelect.addEventListener('change',()=>{render();fitCities(visibleCities());});
  $('priority-only').addEventListener('change',render);$('city-links').addEventListener('change',render);
  $('tour-close').addEventListener('click',()=>{$('tour-detail').hidden=true;selectedId=null;updateLabelVisibility();routeSelect.focus();});
  map.on('move',updateLabelVisibility);map.on('resize',updateLabelVisibility);
  map.on('click','tour-city-dots',e=>{const city=byId.get(e.features[0].properties.id);if(city)selectCity(city);});
  map.on('click','tour-link-hit',e=>{
    if(map.queryRenderedFeatures(e.point,{layers:['tour-city-dots']}).length)return;
    const p=e.features[0].properties,box=document.createElement('div'),h=document.createElement('h3'),desc=document.createElement('p'),note=document.createElement('p'),button=document.createElement('button');
    h.textContent=p.name;desc.textContent=p.path;note.textContent='旅游串联示意；不代表轨道或直达车次。';button.textContent='只看这条线路';button.type='button';
    const popup=new maplibregl.Popup({maxWidth:'320px'}).setLngLat(e.lngLat);
    button.addEventListener('click',()=>{routeSelect.value=String(p.route);routeSelect.dispatchEvent(new Event('change'));popup.remove();});
    box.append(h,desc,note,button);popup.setDOMContent(box).addTo(map);
  });
  ['tour-city-dots','tour-link-hit'].forEach(id=>{map.on('mouseenter',id,()=>map.getCanvas().style.cursor='pointer');map.on('mouseleave',id,()=>map.getCanvas().style.cursor='');});
  render();fitCities(visibleCities());
};

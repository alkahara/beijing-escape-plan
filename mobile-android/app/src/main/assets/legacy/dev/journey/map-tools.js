(() => {
 const modes={walking:'步行',cycling:'骑行',driving:'打车',transit:'公交 / 地铁'};
 new MutationObserver(()=>{
  const form=$('#stop');if(!form||form.querySelector('[data-map-fields]'))return;
  const index=form.dataset.index,node=index===''?{}:stops()[Number(index)];
  form.insertAdjacentHTML('beforeend','<details data-map-fields><summary>地点位置与交通</summary><label>经度<input name="longitude" type="number" min="-180" max="180" step="any" value="'+esc(node.longitude)+'"></label><label>纬度<input name="latitude" type="number" min="-90" max="90" step="any" value="'+esc(node.latitude)+'"></label><label>坐标系<select name="coordinateSystem"><option value="wgs84" '+(node.coordinateSystem!=='gcj02'?'selected':'')+'>GPS</option><option value="gcj02" '+(node.coordinateSystem==='gcj02'?'selected':'')+'>高德</option></select></label><label>出行方式<select id="map-mode">'+Object.entries(modes).map(([key,label])=>'<option value="'+key+'">'+label+'</option>').join('')+'</select></label><input name="distanceMeters" type="hidden" value="'+esc(node.distanceMeters)+'"><input name="routeSource" type="hidden" value="'+esc(node.routeSource)+'"><input name="routeRetrievedAt" type="hidden" value="'+esc(node.routeRetrievedAt)+'"><button type="button" id="map-calculate">核算路程</button></details>');
  const fields=form.querySelector('[data-map-fields]');fields.insertAdjacentHTML('afterbegin','<label>搜索地点<input id="map-address" value="'+esc(node.name||'')+'" maxlength="200"></label><button type="button" id="map-search">查找位置</button><div id="map-results"></div>');
  $('#map-search').onclick=async()=>{
   const button=$('#map-search');button.disabled=true;
   try{const result=await api('maps/geocode','POST',{address:$('#map-address').value,city:active.data.city||active.data.cities?.[0]});
    if(result.status==='unavailable'){message('位置服务暂不可用');return}
    const target=$('#map-results');target.replaceChildren();
    if(!result.items.length){target.textContent='未找到地点';return}
    for(const item of result.items){const candidate=document.createElement('button');candidate.type='button';candidate.className='card';candidate.textContent=item.address;candidate.onclick=()=>{form.elements.longitude.value=item.coordinates[0];form.elements.latitude.value=item.coordinates[1];form.elements.coordinateSystem.value=item.coordinateSystem;target.replaceChildren()};target.append(candidate)}
   }catch(error){message(error.message)}finally{button.disabled=false}
  };
  $('#map-calculate').onclick=async()=>{
   try{
    const prior=stops()[index===''?stops().length-1:Number(index)-1],f=form.elements;
    if(!prior||prior.longitude==null||prior.latitude==null||f.longitude.value===''||f.latitude.value==='')throw Error('请先标记出发地和目的地的位置');
    const result=await api('maps/route','POST',{origin:[prior.longitude,prior.latitude],destination:[Number(f.longitude.value),Number(f.latitude.value)],originSystem:prior.coordinateSystem||'wgs84',destinationSystem:f.coordinateSystem.value,mode:$('#map-mode').value,city:active.data.city||active.data.cities?.[0]});
    if(result.status!=='available'){message('未取得道路用时，可以手动填写');return}
    f.travelMinutes.value=Math.ceil(result.durationSeconds/60);f.transport.value=modes[result.mode];f.distanceMeters.value=result.distanceMeters;f.routeSource.value='amap';f.routeRetrievedAt.value=result.retrievedAt;message('已取得道路距离与用时');
   }catch(error){message(error.message)}
  };
 }).observe($('#modal'),{childList:true,subtree:true});
})();

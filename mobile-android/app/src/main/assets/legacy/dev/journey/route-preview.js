(() => {
 const positioned=n=>n.coordinateSystem!=='gcj02'&&Number.isFinite(n.longitude)&&Number.isFinite(n.latitude);
 const clock=value=>value?String(value).replace('T',' ').slice(0,16):'';
 function draw(plan,nodes){
  const station=plan.outbound?.destination,origin=station&&positioned(plan.outbound)?{...plan.outbound,name:station,computedStart:plan.outbound.arrive}:null;
  const points=[...(origin?[origin]:[]),...nodes.filter(positioned)];
  if(!points.length)return '';
  const xs=points.map(n=>n.longitude),ys=points.map(n=>n.latitude),minX=Math.min(...xs),minY=Math.min(...ys),spanX=Math.max(...xs)-minX,spanY=Math.max(...ys)-minY;
  const xy=n=>[90+(n.longitude-minX)/(spanX||1)*520,360-(n.latitude-minY)/(spanY||1)*260];
  const parts=points.map((n,i)=>{
   const [x,y]=xy(n),previous=i?xy(points[i-1]):null;
   let path='';
   if(previous){
    const dx=x-previous[0],dy=y-previous[1],length=Math.hypot(dx,dy),count=Math.max(2,Math.ceil(length/19)),angle=Math.atan2(dy,dx)*180/Math.PI+90;
    path='<path class="preview-trail" d="M'+previous.join(' ')+' L'+x+' '+y+'"/>';
    for(let j=1;j<count;j++){
     const t=j/count,offset=j%2?3:-3,px=previous[0]+dx*t+(length?dy/length*offset:0),py=previous[1]+dy*t-(length?dx/length*offset:0);
     path+='<g class="preview-foot" style="animation-delay:'+((i-1)*1.1+t)+'s" transform="translate('+px+' '+py+') rotate('+angle+')"><ellipse cy="2" rx="2.5" ry="4.5"/><circle cy="-4" r="2.2"/></g>';
    }
    const segment=[n.distanceMeters==null?'':(n.distanceMeters/1000).toFixed(1)+' km',n.travelMinutes==null?'':n.travelMinutes+' 分钟'].filter(Boolean).join(' · ');
    if(segment)path+='<text class="preview-segment" x="'+(x+previous[0])/2+'" y="'+((y+previous[1])/2-15)+'" text-anchor="middle">'+esc(segment)+'</text>';
   }
   const time=n.computedStart?clock(n.computedStart)+(n.computedEnd?' — '+String(n.computedEnd).slice(11,16):''):n.minutes?n.minutes+' 分钟':'';
   return path+'<g class="preview-point" style="animation-delay:'+i*1.1+'s"><circle cx="'+x+'" cy="'+y+'" r="7"/><text x="'+x+'" y="'+(y-28)+'" text-anchor="middle">'+esc(n.name)+'</text><text x="'+x+'" y="'+(y+27)+'" text-anchor="middle">'+esc(time)+'</text></g>';
  });
  return (station&&!origin?'<p class="preview-origin">'+esc(station)+' 出发</p>':'')+'<svg viewBox="0 0 700 440" class="route-preview" role="img" aria-label="旅行地点相对方位与小脚印预演">'+parts.join('')+'</svg>';
 }
 window.ZhuyeRoutePreview={draw};
})();

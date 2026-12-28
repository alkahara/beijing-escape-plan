(() => {
  'use strict';
  const D=window.WEEKEND_TRAINS,$=id=>document.getElementById(id);
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const time=n=>n==null?'未填':`${String(Math.floor(n/60)%24).padStart(2,'0')}:${String(n%60).padStart(2,'0')}`;
  const duration=n=>n==null?'用时未填':(n<60?`${n}分`:`${Math.floor(n/60)}小时${n%60?`${n%60}分`:''}`);
  let metric='duration';
  const legs=Object.keys(D.dates),categories=[...new Set(D.records.map(r=>r.category))];
  legs.forEach(s=>$('train-leg').add(new Option(s,s)));
  $('train-category').add(new Option('全部方案','all'));
  categories.forEach(s=>$('train-category').add(new Option(s,s)));
  const record=(city,leg=$('train-leg').value)=>{
    const rows=D.records.filter(r=>city.aliases.includes(r.city)&&r.leg===leg&&($('train-category').value==='all'||r.category===$('train-category').value));
    const available=rows.filter(r=>r.train&&r.train!=='无'&&r[metric]!=null);
    return available.sort((a,b)=>a[metric]-b[metric])[0]||rows[0];
  };
  const valid=r=>r&&r.train&&r.train!=='无';
  // Seat classes follow the workbook's scheme definitions, not the train-code prefix.
  const seatFor=r=>!valid(r)?'':r.category==='绿皮铁人款'?(r.duration>180?'硬卧（中铺）':'硬座'):'二等座';
  // Price shading: cheaper fares are darker, pricier fares are lighter (<100 / 100-200 / >200).
  const priceShade=p=>p<100?'low':p<=200?'mid':'high';
  const metricFor=city=>{const r=record(city);return valid(r)?metric==='duration'?duration(r.duration):r.price==null?'票价未填':'¥'+r.price:'—';};
  const PRICE_COLOR={low:'#123b2b',mid:'#2f6b4f',high:'#6a9c82'};
  // promo=true forces a price+time card regardless of the top toggle (used by the autopilot tour).
  function labelFor(city,promo=false){
    const r=record(city);
    if(!valid(r))return {primary:'—',seat:'',clock:'无符合表内条件的车次',description:'无符合表内条件的车次',width:168,shade:''};
    const clock=`${time(r.depart)} → ${time(r.arrive)}${r.arrive<r.depart?' +1日':''}`;
    const withPrice=promo||metric==='price';
    const priceText=r.price==null?'票价未填':'¥'+r.price;
    const primary=withPrice?`${priceText} · ${duration(r.duration)}`:duration(r.duration);
    const shade=withPrice&&r.price!=null?priceShade(r.price):'';
    return {primary,seat:seatFor(r),clock,description:`${r.train} · ${clock} · ${duration(r.duration)} · ${seatFor(r)}`,width:withPrice?196:176,shade};
  }
  function labelHTML(city,promo=false){const v=labelFor(city,promo);return `<span class="train-label${v.shade?' price-'+v.shade:''}" style="--label-width:${v.width}px"><span class="card-city-name">${esc(city.name)}</span><span class="train-label-line"><strong>${esc(v.primary)}</strong>${v.seat?`<span class="seat-badge">${esc(v.seat)}</span>`:''}</span><span class="train-clock">${esc(v.clock)}</span></span>`;}
  function labelSVG(city,a,b,viewportWidth,placement,promo=false){const v=labelFor(city,promo),x=placement?.x??Math.max(12,Math.min(a+4,viewportWidth-v.width-12)),y=placement?.y??b-90,edge=placement?.edge??{x:x+v.width/2,y:y+38},fill=v.shade?PRICE_COLOR[v.shade]:('#245c49');return `<g class="svg-city-label train-label-svg">${placement?`<line x1="${a}" y1="${b}" x2="${edge.x}" y2="${edge.y}" stroke="#718b7b" stroke-width="1.1" stroke-dasharray="4 4"/>`:''}<rect x="${x}" y="${y}" width="${v.width}" height="76" rx="5" fill="#fffdf8" stroke="#c6d1c7" stroke-width=".8"/>${v.shade?`<rect x="${x}" y="${y}" width="4" height="76" rx="2" fill="${fill}"/>`:''}<text class="card-city-name" x="${x+9}" y="${y+15}" font-size="11" fill="#57665d">${esc(city.name)}</text><text class="city-value" x="${x+9}" y="${y+36}" font-size="15" font-weight="600" fill="${fill}">${esc(v.primary)}</text>${v.seat?`<rect x="${x+v.width-65}" y="${y+23}" width="57" height="18" rx="3" fill="#e8eee4"/><text class="train-seat" x="${x+v.width-36}" y="${y+36}" text-anchor="middle" font-size="11" fill="#245c49">${esc(v.seat)}</text>`:''}<text class="train-clock" x="${x+9}" y="${y+61}" font-size="12" fill="#57665d">${esc(v.clock)}</text></g>`;}
  function detailFor(city){
    const rows=legs.map(leg=>{const r=record(city,leg);return `<div class="train-detail-row"><strong>${esc(leg)}</strong>${valid(r)?`<span>${esc(r.train)} · ${time(r.depart)} → ${time(r.arrive)}${r.arrive<r.depart?'（次日）':''}</span><span>${esc(r.origin)} → ${esc(r.destination)}</span><span>${duration(r.duration)} · ${r.price==null?'票价未填':'¥'+r.price} · ${seatFor(r)} · ${esc(r.category)}</span>`:`<span>${r?.train==='无'?'无符合表内条件的车次':'尚未填写车次'}</span>`}</div>`;}).join('');
    const refs=D.references.filter(r=>city.aliases.includes(r.city)).map(r=>`<p>${esc(r.kind)} · ${esc(r.origin)} → ${esc(r.destination)}<br>${r.depart!=null?time(r.depart)+' → '+time(r.arrive)+'；':''}${esc(r.duration||'')} ${esc(r.price||'')}<br>${esc(r.note)}</p>`).join('');
    return `<section class="train-detail"><h3>周末车次 · ${$('train-category').value==='all'?(metric==='duration'?'各行程最短用时':'各行程最低票价'):esc($('train-category').value)}</h3><p class="meta">2026-11-27 至 11-29 · 表内记录，非实时余票</p>${rows}${refs?'<details><summary>用户补充记录</summary>'+refs+'</details>':''}</section>`;
  }
  function update(){
    $('metric-toggle').textContent=metric==='duration'?'显示：用时':'显示：价格';
    $('metric-toggle').setAttribute('aria-label',metric==='duration'?'当前显示用时，切换为价格':'当前显示价格，切换为用时');
    $('metric-context').textContent=`${$('train-leg').value} · ${$('train-category').value==='all'?(metric==='duration'?'表内最短用时':'表内最低票价'):$('train-category').value} · 11 月 27—29 日`;
    document.dispatchEvent(new CustomEvent('train-view-change'));
  }
  const shadeLegend=(force=false)=>(force||metric==='price')?'<span class="price-legend">票价深浅：<i class="low"></i>&lt;100 <i class="mid"></i>100–200 <i class="high"></i>&gt;200 元（深→浅）</span>':'';
  $('metric-toggle').onclick=()=>{metric=metric==='duration'?'price':'duration';update();};
  $('train-leg').onchange=update;$('train-category').onchange=update;
  $('train-notes').innerHTML=Object.entries(D.notes).filter(([k])=>k!=='用时列').map(([k,v])=>`<p><strong>${esc(k)}</strong>：${esc(v)}</p>`).join('');
  window.TRAIN_VIEW={record,metricFor,labelFor,labelHTML,labelSVG,detailFor,context:()=>$('metric-context').textContent,shadeLegend};
  update();
})();

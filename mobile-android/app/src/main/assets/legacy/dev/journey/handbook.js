(() => {
 let page=0,bookId='',animationWanted=false,flip='';
 const previous=window.renderAdditional;
 const b=(text,action)=>'<button data-book="'+action+'">'+esc(text)+'</button>';
 const action=(text,key,cls='')=>button(text,key,cls);
 const money={rail:'往返交通',lodging:'住宿',local:'市内交通',tickets:'门票',gifts:'伴手礼',food:'饮食',entertainment:'娱乐'};
 function defaults(d){return d.checklist||['身份证','手机与充电器','常用药','水杯','核对往返车次','核对预约'].map((name,i)=>({id:'base-'+i,name,done:false}))}
 window.ZhuyeHandbook={defaultChecklist:d=>structuredClone(defaults(d))};
 new MutationObserver(()=>{const target=$('.book-toolbar');if(target&&!target.querySelector('[data-action=home]'))target.insertAdjacentHTML('afterbegin',action('旅行书架','home'))}).observe($('#app'),{childList:true,subtree:true});
 function pages(){
  const d=active.data,days=[...new Set(stops().map(s=>s.day||1))].sort((a,b)=>a-b);
  const cover='<div class="book-cover"><div class="bird-mark">⌁</div><p>'+esc(d.city||d.cities?.[0])+'</p><h1>'+esc(d.title)+'</h1><p>'+esc(d.date)+'</p><div class="postmark">逐野 · '+esc(d.date?.slice(0,7)||'')+'</div></div>';
  const overview='<h2>旅行概览</h2><p>'+esc(d.date)+(d.endDate?' — '+esc(d.endDate):'')+'</p><p>预算 ¥'+esc(d.budget??'待填写')+'</p>'+days.map(day=>'<section class="card"><h3>第 '+day+' 天</h3><p>'+stops().filter(n=>(n.day||1)===day).map(n=>esc(n.name)).join(' → ')+'</p></section>').join('')+'<details><summary>预订信息</summary><p>去程 '+esc(d.outbound?.train||'待确定')+'</p><p>返程 '+esc(d.returnTrain?.train||'待确定')+'</p><p>住宿 '+esc(d.lodging?.name||'待确定')+'</p></details>';
  const daily=days.map(day=>'<h2>第 '+day+' 天</h2><div class="book-timeline">'+stops().filter(n=>(n.day||1)===day).map(n=>'<section><h3>'+esc(n.name)+(n.locked?' ♥':'')+'</h3><p>'+esc(n.startAt||n.computedStart||'')+' · '+n.minutes+' 分钟</p><p>'+esc(n.intro)+'</p><p>'+esc(n.transport||'交通')+' · '+(n.travelMinutes===undefined?'路程用时待确认':n.travelMinutes+' 分钟')+'</p></section>').join('')+'</div>');
  const costs='<h2>预算清单</h2>'+Object.entries(money).map(([key,label])=>'<div class="cost-line"><span>'+label+'</span><strong>'+((d.costs||{})[key]===null||(d.costs||{})[key]===undefined?'待填写':'¥'+esc(typeof d.costs[key]==='object'?d.costs[key].min+' — '+d.costs[key].max:d.costs[key]))+'</strong></div>').join('')+'<p>已记录支出 ¥'+(d.expenses||[]).reduce((total,n)=>total+n.amount,0).toFixed(2)+'</p>';
  const checklist='<h2>出发准备</h2>'+defaults(d).map(item=>'<div class="check-item"><label><input type="checkbox" data-book-check="'+esc(item.id)+'" '+(item.done?'checked':'')+'>'+esc(item.name)+'</label><button data-book-remove="'+esc(item.id)+'" aria-label="移除'+esc(item.name)+'">×</button></div>').join('')+'<form id="book-add-check"><label>添加准备项<input name="name" maxlength="100" required></label><button>添加</button></form>';
  return [cover,overview,...daily,costs,checklist];
 }
 function renderBook(){
  if(!active)return false;
  if(bookId!==active.id){bookId=active.id;page=0}
  const d=active.data;
  if(d.status!=='ready'){renderDay();return true}
  const all=pages();page=Math.max(0,Math.min(page,all.length-1));
  $('#app').innerHTML='<div class="book-toolbar">'+action('修改计划','edit')+b('出发准备','checklist')+action('PDF','print')+'</div><article id="handbook-page" class="handbook-page '+flip+'">'+all[page]+'</article><div class="page-controls">'+b('上一页','previous')+'<span>'+(page+1)+' / '+all.length+'</span>'+b('下一页','next')+'</div><div class="actions">'+b('开始旅行','start')+'</div>';
  flip='';swipe();
  if(animationWanted){animationWanted=false;preview()}
  return true;
 }
 function renderDay(){
  const d=active.data,n=current();
  const index=n?stops().findIndex(s=>s.id===n.id):-1,origin=index>0?stops()[index-1].name:d.outbound?.destination;
  const content=!n?'<h2>这一程，走完了。</h2>':n.state==='moving'?'<p>'+esc(origin||'出发地')+' → '+esc(n.name)+'</p><p>'+esc(n.transport||'交通方式待确认')+'</p><p>'+(n.distanceMeters===undefined?'距离待确认':(n.distanceMeters/1000).toFixed(1)+' 公里')+' · '+(n.travelMinutes===undefined?'用时待确认':n.travelMinutes+' 分钟')+'</p>':'<p>'+esc(n.intro)+'</p><p>停留 '+n.minutes+' 分钟</p>';
  $('#app').innerHTML='<div class="book-toolbar">'+action('行程','edit')+action('地图','map')+b('准备清单','checklist')+b('提醒','reminders')+action(d.status==='paused'?'恢复':'暂停',d.status==='paused'?'resume':'pause')+'</div><article class="handbook-page"><h1>'+esc(d.title)+'</h1>'+(d.status==='paused'?'<span class="tag">已暂停</span>':'')+(n?'<section class="current"><span class="tag">'+esc(n.state==='moving'?'前往下一站':n.state==='arrived'?'正在游览':'下一站')+'</span><h2>'+esc(n.name)+'</h2>'+content+'<div class="actions">'+action(n.state==='moving'?'已到达':n.state==='arrived'?'前往下一站':'出发',n.state==='moving'?'arrive':n.state==='arrived'?'next':'depart','primary')+action('导航','navigate')+'</div></section>':content)+'<div class="actions">'+action('多留一会儿','stay')+action('跳过','skip')+'</div><details><summary>其他安排</summary>'+stops().filter(s=>s.id!==n?.id).map(s=>'<p>'+esc(s.name)+' · '+esc(({done:'已游览',skipped:'已跳过',pending:'待游览',moving:'前往中',arrived:'已到达'})[s.state]||'待游览')+'</p>').join('')+'</details></article><div class="actions">'+action('结束旅行','finish')+'</div><div class="travel-quick">'+action('拍照','note')+action('随笔','note')+action('记账','expense')+'</div>';
 }
 function swipe(){let start=null;const el=$('#handbook-page');el?.addEventListener('pointerdown',e=>{if(e.target.closest('button,input,textarea,a,select,label'))return;start={x:e.clientX,y:e.clientY}});el?.addEventListener('pointerup',e=>{if(!start)return;const dx=e.clientX-start.x,dy=e.clientY-start.y;start=null;if(Math.abs(dx)>70&&Math.abs(dy)<60){page+=dx<0?1:-1;flip=dx<0?'turn-next':'turn-previous';renderBook()}})}
 async function preview(){
  const result=await api('journey/evaluate','POST',{plan:active.data}),placed=result.stops.filter(n=>n.coordinateSystem!=='gcj02'&&Number.isFinite(n.longitude)&&Number.isFinite(n.latitude));
  let art='';
  if(placed.length){
   const xs=placed.map(n=>n.longitude),ys=placed.map(n=>n.latitude),minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
   const xy=n=>[60+(n.longitude-minX)/(maxX-minX||1)*580,350-(n.latitude-minY)/(maxY-minY||1)*280];
   art='<svg viewBox="0 0 700 420" class="route-preview" aria-label="旅行地点相对方位">'+placed.map((n,i)=>{const [x,y]=xy(n),prior=i?xy(placed[i-1]):null;return(prior?'<path class="footsteps" style="animation-delay:'+i*.6+'s" d="M'+prior.join(' ')+' L'+x+' '+y+'"/>':'')+'<circle cx="'+x+'" cy="'+y+'" r="7"/><text x="'+x+'" y="'+(y-14)+'" text-anchor="middle">'+esc(n.name)+'</text>'}).join('')+'</svg>';
  }
  modal('<h2>这一程，将会遇见</h2><div class="preview-nodes">'+result.stops.map((n,i)=>'<section class="card" style="animation-delay:'+i*.25+'s"><h3>'+esc(n.name)+'</h3><p>'+esc(n.computedStart||'')+(n.computedEnd?' — '+esc(n.computedEnd):' · '+n.minutes+' 分钟')+'</p></section>').join('')+'</div>'+art+result.stops.map(n=>'<p>'+esc(n.name)+' · '+(n.travelMinutes===undefined?'路程用时待确认':n.travelMinutes+' 分钟')+'</p>').join('')+'<button data-close>查看手册</button>');
 }
 window.renderAdditional=kind=>kind==='day'?renderBook():previous?.(kind);
 window.addEventListener('beforeprint',()=>{if(!active?.data.stops)return;document.querySelector('#print-book')?.remove();const output=document.createElement('section');output.id='print-book';output.innerHTML=pages().map(html=>'<article class="print-page">'+html+'</article>').join('');document.body.append(output)});
 window.addEventListener('afterprint',()=>document.querySelector('#print-book')?.remove());
 document.addEventListener('click',e=>{
  if(e.target.closest('[data-action=final]'))animationWanted=true;
  const b=e.target.closest('[data-book]'),remove=e.target.closest('[data-book-remove]');if(!b&&!remove)return;e.stopImmediatePropagation();
  Promise.resolve().then(async()=>{
   if(remove){const d=structuredClone(active.data);d.checklist=defaults(d).filter(i=>i.id!==remove.dataset.bookRemove);await save(d);return}
   const a=b.dataset.book;
   if(a==='next'||a==='previous'){page+=a==='next'?1:-1;flip=a==='next'?'turn-next':'turn-previous';renderBook();return}
   if(a==='start'){await save({...active.data,status:'travelling'});return}
   if(a==='checklist'){const all=pages();modal(all[all.length-1]+'<button data-close>关闭</button>');return}
   if(a==='reminders')window.ZhuyeReminders?.open();
  }).catch(error=>message(error.message));
 },true);
 document.addEventListener('change',async e=>{if(!e.target.matches('[data-book-check]'))return;const d=structuredClone(active.data);d.checklist=defaults(d).map(n=>({...n,done:n.id===e.target.dataset.bookCheck?e.target.checked:n.done}));try{await save(d)}catch(error){message(error.message)}});
 document.addEventListener('submit',e=>{if(e.target.id!=='book-add-check')return;e.preventDefault();e.stopImmediatePropagation();const name=new FormData(e.target).get('name').trim();if(!name)return;const d=structuredClone(active.data);d.checklist=[...defaults(d),{id:crypto.randomUUID(),name,done:false}];save(d).then(()=>{$('#modal').close()}).catch(error=>message(error.message))},true);
})();

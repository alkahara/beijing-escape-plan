(() => {
 let city='',items=[],detail=null,trains=[],tab='sight',chosen=new Set(),wanted=new Set(),preferences={},step=0,answers={},rank=[],draftId=null;
 const questions=[{key:'pace',title:'这一次，想怎样走？',options:['慢慢逛，留些空白','节奏适中','尽量多看一些']},{key:'theme',title:'更想靠近哪一种地方？',options:['古建','海边','山水','美食','人文','都可以']},{key:'experience',title:'有没有特别期待的时刻？',options:['看日落','看日出','逛早市','随意走走','暂时没有']}];
 const previous=window.renderAdditional;
 let operations=Promise.resolve();
 const enqueue=operation=>{operations=operations.catch(()=>{}).then(operation).catch(error=>message(error.message));return operations};
 const control=(name,action,value='')=>'<button type="button" data-plan="'+action+'" data-value="'+esc(value)+'">'+esc(name)+'</button>';
 async function logged(){if((await api('me')).user)return true;sessionStorage.setItem('bird-return-url','/dev/journey/index.html'+(city?'?city='+encodeURIComponent(city):''));location.href='/#A3';return false}
 async function open(name){
  city=name;view='planner';tab='sight';chosen=new Set();wanted=new Set();draftId=null;step=0;answers={};
  const [knowledge,destination]=await Promise.all([api('knowledge?city='+encodeURIComponent(name)),api('destination?city='+encodeURIComponent(name))]);
  items=knowledge.items;detail=destination.destination;trains=destination.trains.plans||[];
  if((await api('me')).user){const records=(await api('records')).items;for(const r of records.filter(r=>r.kind==='favorite'&&r.data.city===city))if(items.some(i=>i.id===r.data.placeId))chosen.add(r.data.placeId);const draft=records.find(r=>r.kind==='trip'&&r.data.city===city&&r.data.planningSession);if(draft){draftId=draft.id;const session=draft.data.planningSession;preferences=session.preferences;step=session.step;answers=session.answers;chosen=new Set(session.chosen);wanted=new Set(session.wanted)}}
  display();
 }
 function display(){
  const labels={sight:'景点',food:'美食',culture:'文化',transport:'交通',lodging:'住宿'};
  let html='<h1>'+esc(city)+'</h1><p>'+esc(detail?.reason)+'</p><div class="actions">'+Object.entries(labels).map(([key,label])=>control(label,'tab',key)).join('')+'</div>';
  let selected=items.filter(i=>tab==='food'?['food','shop'].includes(i.kind):i.kind===tab);
  if(tab==='culture'&&!selected.length)html+='<section class="card">'+Object.entries(detail?.folk||{}).map(([key,value])=>'<p>'+esc(value)+'</p>').join('')+'</section>';
  if(tab==='transport')html+='<p>'+esc(detail?.access_note)+'</p>'+trains.filter(t=>t.available).map(t=>'<article class="card"><strong>'+esc(t.train)+' · '+esc(t.leg)+'</strong><p>'+esc(t.origin)+' '+esc(t.depart)+' → '+esc(t.destination)+' '+esc(t.arrive)+'</p><p>历史票价 ¥'+esc(t.price_cny)+'</p></article>').join('');
  html+='<div class="grid">'+selected.map(i=>'<article class="card">'+i.photos.map(p=>'<img class="photo" src="'+esc(p.url)+'" alt="'+esc(i.name)+'">'+photoCredit(p)).join('')+'<h2>'+esc(i.name)+'</h2><p>'+esc(i.summary)+'</p>'+(i.price!==null?'<p>参考票价 ¥'+esc(i.price)+'</p>':'')+control(chosen.has(i.id)?'♥ 已喜欢':'♡ 喜欢','like',i.id)+'<details><summary>票务与来源</summary><p>'+esc(i.booking)+'</p><p>'+esc(typeof i.hours==='string'?i.hours:Object.values(i.hours||{}).join(' / '))+'</p><p>'+esc(i.checkedAt?'核查于 '+i.checkedAt:'历史资料，待核实')+'</p>'+i.sources.map(s=>s.url?'<p><a href="'+esc(s.url)+'" target="_blank" rel="noopener">'+esc(s.title)+'</a></p>':'<p>'+esc(s.title)+'</p>').join('')+'</details></article>').join('')+'</div><footer>'+control(draftId?'继续未完成规划':'去这里旅行','prepare')+'</footer>';
  $('#app').innerHTML=html;
 }
 function prepare(){modal('<h2>'+esc(city)+'</h2><form id="plan-prepare"><label>出发日期<input name="startDate" type="date" value="'+esc(preferences.startDate)+'" required></label><label>返程日期<input name="endDate" type="date" value="'+esc(preferences.endDate)+'" required></label><label>每人预算<input name="budget" type="number" min="0" step=".01" value="'+esc(preferences.budget)+'" required></label><button class="primary">继续</button></form>')}
 function itemDetail(id){
  const item=items.find(i=>i.id===id);if(!item)return;
  const shops=item.kind==='food'?items.filter(i=>i.kind==='shop'&&(i.tags.includes(item.name)||i.summary.includes(item.name))).slice(0,3):[];
  modal('<h2>'+esc(item.name)+'</h2><div class="photo-carousel">'+item.photos.map(p=>'<img src="'+esc(p.url)+'" alt="'+esc(item.name)+'">'+photoCredit(p)).join('')+'</div><p>'+esc(item.summary)+'</p>'+(item.price!==null?'<p>参考票价 ¥'+esc(item.price)+'</p>':'')+'<p>'+esc(item.booking)+'</p><p>'+esc(typeof item.hours==='string'?item.hours:Object.values(item.hours||{}).join(' / '))+'</p>'+shops.map(s=>'<section class="card"><h3>'+esc(s.name)+'</h3><p>'+esc(s.summary)+'</p>'+control('喜欢这家店','like',s.id)+'</section>').join('')+'<div class="actions">'+control(chosen.has(id)?'♥ 本次已选':'♡ 加入喜欢','like',id)+(chosen.has(id)?control('移出心动收藏','unfavorite',id):'')+'<button data-close>关闭</button></div><details><summary>资料来源</summary>'+item.sources.map(s=>s.url?'<p><a href="'+esc(s.url)+'" target="_blank" rel="noopener">'+esc(s.title)+'</a></p>':'<p>'+esc(s.title)+'</p>').join('')+'</details>');
 }
 new MutationObserver(()=>{if(view!=='planner')return;for(const card of document.querySelectorAll('#app .grid>.card')){const like=card.querySelector('[data-plan=like]');if(like&&!card.querySelector('[data-plan=detail]'))like.insertAdjacentHTML('beforebegin',control('查看详情','detail',like.dataset.value))}}).observe($('#app'),{childList:true,subtree:true});
 function ask(){
  const q=questions[step],options=q.key==='theme'&&detail?.tags?.length?[...new Set([...detail.tags,'都可以'])]:q.options;modal('<div class="bird-progress" role="progressbar" aria-valuemin="0" aria-valuemax="'+questions.length+'" aria-valuenow="'+step+'"><span style="left:'+step/questions.length*100+'%">⌁</span></div><h2>'+esc(q.title)+'</h2><details><summary>补充想法</summary><textarea id="question-extra" maxlength="500">'+esc(answers[q.key+'Extra'])+'</textarea></details><div class="question-options">'+options.map(option=>control(option,'answer',option)).join('')+'</div>'+control('跳过','answer',''));
 }
 async function persist(){
  const data={title:city+'的旅行',city,cities:[city],date:preferences.startDate,budget:Number(preferences.budget),status:'draft',stops:[],notes:[],expenses:[],planningSession:{preferences,step,answers,chosen:[...chosen],wanted:[...wanted]}};
  if(draftId)await api('records/'+draftId,'PATCH',{data});else draftId=(await api('records','POST',{kind:'trip',data})).id;
 }
 function prioritize(){
  const liked=items.filter(i=>chosen.has(i.id)&&['sight','shop','experience'].includes(i.kind));
  modal('<h2>'+(liked.length?'最想去的地方':'选择一条起点路线')+'</h2><form id="plan-priorities">'+(liked.length?liked.map(i=>'<label><input type="checkbox" name="wanted" value="'+i.id+'" '+(wanted.has(i.id)?'checked':'')+'>'+esc(i.name)+'</label>').join(''):'<label>主题路线<select name="theme"><option value="classic">经典初访</option><option value="slow">松弛漫游</option></select></label>')+'<button class="primary">查看委托单</button></form>');
 }
 function commission(values){
  wanted=new Set(values.getAll('wanted'));
  preferences.routeTheme=values.get('theme')||preferences.routeTheme||'classic';
  const names=items.filter(i=>wanted.has(i.id)).map(i=>i.name);
  modal('<h2>旅行委托单</h2><section class="card"><h3>'+esc(city)+'</h3><p>'+esc(preferences.startDate)+' — '+esc(preferences.endDate)+'</p><p>每人预算 ¥'+esc(preferences.budget)+'</p>'+Object.values(answers).filter(Boolean).map(a=>'<p>'+esc(a)+'</p>').join('')+'<p>最想去：'+esc(names.join('、')||'按主题路线安排')+'</p></section><div class="actions">'+control('修改条件','prepare')+control('调整必去','priorities')+control('交给飞鸟生成','generate')+'</div>');
 }
 async function generate(values){
  if(!await logged())return;
  const dayCount=1+Math.round((new Date(preferences.endDate)-new Date(preferences.startDate))/86400000);
  if(dayCount<1||dayCount>30)throw Error('请检查旅行日期');
  const daily=answers.pace==='尽量多看一些'?5:answers.pace==='慢慢逛，留些空白'?3:4,capacity=dayCount*daily;
  let pool=items.filter(i=>chosen.has(i.id)&&['sight','shop','experience'].includes(i.kind));
  if(!pool.length)pool=items.filter(i=>i.kind==='sight').slice(0,values.get('theme')==='slow'?dayCount*3:capacity);
  wanted=new Set(values.getAll('wanted'));
  if(wanted.size>capacity)throw Error('必去项目较多，请减少必去或延长旅行');
  pool.sort((a,b)=>Number(wanted.has(b.id))-Number(wanted.has(a.id)));
  const nodes=pool.slice(0,capacity).map((i,index)=>({id:crypto.randomUUID(),placeId:i.id,name:i.name,intro:i.summary,minutes:60,locked:wanted.has(i.id),longitude:i.longitude,latitude:i.latitude,day:Math.floor(index/daily)+1,sources:i.sources}));
  if(!nodes.length){modal('<h2>添加第一个地点</h2><form id="new"><label>旅行名称<input name="title" value="'+esc(city+'旅行')+'" required></label><label>目的地城市<input name="city" value="'+esc(city)+'" required></label><label>地点<input name="name" required></label><button class="primary">创建</button></form>');return}
  const plan=normalize({title:city+'的旅行',city,cities:[city],date:preferences.startDate,budget:Number(preferences.budget),allowBudgetIncrease:!!preferences.allowBudgetIncrease,budgetMaximum:preferences.budgetMaximum?Number(preferences.budgetMaximum):null,returnDeadline:preferences.returnDeadline||null,stops:nodes});
  const data={...plan,endDate:preferences.endDate,preferences:answers,foodPreferences:items.filter(i=>chosen.has(i.id)&&i.kind==='food').map(i=>({placeId:i.id,name:i.name})),source:'knowledge-rules',alternatives:pool.slice(capacity).map(i=>({placeId:i.id,name:i.name})),blankMinutes:answers.pace==='慢慢逛，留些空白'?120:60};
  let id=draftId;if(id)await api('records/'+id,'PATCH',{data});else id=(await api('records','POST',{kind:'trip',data})).id;
  await refresh();active=records.find(t=>t.id===id);view='edit';render();$('#modal').close();
 }
 function discovery(){
  view='planning-start';$('#app').innerHTML='<h1>这个假期，去哪里？</h1><form id="plan-discover" class="card"><div class="row"><label>出发日期<input name="startDate" type="date" required></label><label>返程日期<input name="endDate" type="date" required></label></div><label>每人预算<input name="budget" type="number" min="0" step=".01" required></label><label><input type="checkbox" name="allowBudgetIncrease">允许适当增加预算</label><label>最高预算<input name="budgetMaximum" type="number" min="0" step=".01"></label><label>偏好<select name="theme"><option>都可以</option><option>古建</option><option>海边</option><option>山水</option><option>美食</option></select></label><button class="primary">看看可以去哪儿</button></form>';
 }
 window.renderAdditional=page=>{if(page==='planner'){display();return true}return previous?.(page)};
 window.ZhuyePlanner={open,discovery,candidates:()=>rank.map(c=>c.city)};
 new MutationObserver(()=>{if(view==='rank'&&!$('[data-flip=pretrip]'))$('#app h1')?.insertAdjacentHTML('afterend','<button data-flip="pretrip">凭照片挑选</button>')}).observe($('#app'),{childList:true,subtree:true});
 document.addEventListener('click',e=>{
  const book=e.target.closest('[data-id]'),draft=book&&records.find(t=>t.id===book.dataset.id&&t.data.planningSession);
  if(draft){e.stopImmediatePropagation();open(draft.data.city).then(()=>step>=questions.length?prioritize():ask()).catch(error=>message(error.message));return}
  const b=e.target.closest('[data-plan]');if(!b)return;e.stopImmediatePropagation();
  enqueue(async()=>{
   const a=b.dataset.plan,value=b.dataset.value;
   if(a==='discover'){discovery();return}
   if(a==='tab'){tab=value;display();return}
   if(a==='detail'){itemDetail(value);return}
   if(a==='unfavorite'){const matches=(await api('records')).items.filter(r=>r.kind==='favorite'&&r.data.city===city&&r.data.placeId===value);for(const r of matches)await api('records/'+r.id,'DELETE');chosen.delete(value);display();$('#modal').close();return}
   if(a==='city'){await open(value);return}
   if(a==='prepare'){if(await logged())prepare();return}
   if(a==='priorities'){prioritize();return}
   if(a==='generate'){b.disabled=true;const values=new FormData();for(const id of wanted)values.append('wanted',id);values.set('theme',preferences.routeTheme||'classic');await generate(values);return}
   if(a==='answer'){b.disabled=true;answers[questions[step].key]=value;answers[questions[step].key+'Extra']=$('#question-extra')?.value.trim()||'';step++;await persist();if(step<questions.length)ask();else prioritize();return}
   if(a==='like'){
    if(!await logged())return;
    if(chosen.has(value)){chosen.delete(value);display();$('#modal').close();return}
    chosen.add(value);const item=items.find(i=>i.id===value),existing=(await api('records')).items.some(r=>r.kind==='favorite'&&r.data.city===city&&r.data.placeId===value);if(!existing)await api('records','POST',{kind:'favorite',data:{city,placeId:value,name:item.name,longitude:item.longitude,latitude:item.latitude}});display();$('#modal').close();
   }
  }).catch(error=>message(error.message));
 },true);
 document.addEventListener('submit',e=>{
  const f=e.target;if(!['plan-discover','plan-prepare','plan-priorities'].includes(f.id))return;e.preventDefault();e.stopImmediatePropagation();
  enqueue(async()=>{
   const values=new FormData(f);
   if(f.id==='plan-priorities'){commission(values);await persist();return}
   preferences={...preferences,...Object.fromEntries(values)};
   if(new Date(preferences.endDate)<new Date(preferences.startDate))throw Error('返程日期不能早于出发日期');
   if(f.id==='plan-prepare'){if(step>=questions.length){await persist();prioritize()}else{await persist();ask()}return}
   const result=await api('journey/recommend','POST',{...preferences,budget:Number(preferences.budget),budgetMaximum:preferences.budgetMaximum===''?null:Number(preferences.budgetMaximum),allowBudgetIncrease:values.has('allowBudgetIncrease'),tags:preferences.theme==='都可以'?[]:[preferences.theme]});
   rank=result.items;view='rank';$('#app').innerHTML='<h1>可以去的地方</h1><details><summary>资料与待确认信息</summary><p>'+esc(result.source)+'</p><p>当前车次、天气和市内交通待核实</p></details>'+rank.map(r=>'<article class="card">'+(r.photos||[]).map(p=>'<img class="photo" src="'+esc(p.url)+'" alt="'+esc(r.city)+'">'+photoCredit(p)).join('')+'<h2>'+esc(r.city)+'</h2><p>'+esc(r.description)+'</p>'+(r.requiresRelaxation?'<span class="tag">超出原预算 ¥'+r.overBudget+'</span>':'')+'<p>已知费用 ¥'+r.knownCost+'</p>'+control('去看看','city',r.city)+'</article>').join('')+(!rank.length?'<h2>暂未找到候选</h2>'+result.nearest.map(r=>'<p>'+esc(r.city)+' · 已知费用 ¥'+r.knownCost+'</p>').join(''):'');
  }).catch(error=>message(error.message));
 },true);
})();

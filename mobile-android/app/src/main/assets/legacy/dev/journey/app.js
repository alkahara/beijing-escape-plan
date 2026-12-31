"use strict";
const $=s=>document.querySelector(s),esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const PLAN_FILE_LIMIT=1_000_000;
let records=[],active=null,view="home",saving=false,pendingImport=null;
async function api(path,method="GET",data){const r=await fetch("/api/"+path,{method,headers:{"Content-Type":"application/json"},body:data?JSON.stringify(data):undefined});const body=await r.json();if(!r.ok){const error=Error(body.error||"操作未完成");error.status=r.status;throw error}return body}
function message(s){$("#message").textContent=s;$("#message").style.display="block";setTimeout(()=>$("#message").style.display="none",3500)}
function button(s,a,cls=""){return '<button class="'+cls+'" data-action="'+a+'">'+esc(s)+'</button>'}
function photoCredit(p){const source=/^https:\/\//.test(p.source||'')?'<a href="'+esc(p.source)+'" target="_blank" rel="noopener">原图</a>':'';const license=/^https:\/\//.test(p.licenseUrl||'')?'<a href="'+esc(p.licenseUrl)+'" target="_blank" rel="noopener">'+esc(p.rights)+'</a>':esc(p.rights);return '<details class="photo-credit"><summary>照片来源</summary><p>'+esc(p.author)+' · '+license+' '+source+'</p></details>'}
function modal(html){$("#modal").innerHTML=html;$("#modal").showModal()}
async function refresh(){records=(await api("records")).items.filter(r=>r.kind==="trip");active=records.find(r=>r.id===active?.id)||active}
function stops(){return active?.data.stops||[]}
function current(){return stops().find(s=>!["done","skipped"].includes(s.state))}
async function save(data){if(saving)throw Error("正在保存");saving=true;try{await api("records/"+active.id,"PATCH",{data});active.data=data;await refresh()}finally{saving=false}render()}
function cleanStop(s,i){
 if(!s||typeof s.name!=="string"||!s.name.trim())throw Error("地点名称不能为空");
 if(s.id!=null&&(typeof s.id!=='string'||!s.id.trim()||s.id.length>100))throw Error('地点编号须为1至100个字符');
 const result={id:s.id||crypto.randomUUID(),name:s.name.trim().slice(0,100),minutes:Math.max(5,Math.min(1440,Number(s.minutes)||60)),intro:String(s.intro||"").slice(0,3000),locked:!!s.locked,reserved:!!s.reserved,appointment:String(s.appointment||""),state:"pending",order:i};
 for(const key of ["placeId","startAt","windowStart","windowEnd","transport","experience","coordinateSystem","routeSource"])if(typeof s[key]==="string")result[key]=s[key].slice(0,200);
 if(Number.isInteger(s.day)&&s.day>0&&s.day<=30)result.day=s.day;
 if(Array.isArray(s.sources))result.sources=s.sources.filter(r=>typeof r.title==='string'&&typeof r.url==='string'&&/^https?:\/\//.test(r.url)).slice(0,20).map(r=>({title:r.title.slice(0,200),url:r.url.slice(0,2000)}));
 for(const [key,min,max] of [["travelMinutes",0,10080],["latitude",-90,90],["longitude",-180,180],["distanceMeters",0,10000000],["routeRetrievedAt",0,10000000000000]])if(s[key]!==null&&s[key]!==""&&s[key]!==undefined){const value=Number(s[key]);if(!Number.isFinite(value)||value<min||value>max)throw Error("地点信息不正确");result[key]=value}
 return result;
}
function normalize(data){
 if(!data||typeof data.title!=="string"||data.title.length>200)throw Error("计划文件格式不正确");
 const source=data.stops||data.nodes||((data.cities||[]).map(name=>({name})));
 if(!Array.isArray(source)||source.length>100||!source.length)throw Error("计划需要1至100个地点");
 const items=source.map(cleanStop);if(new Set(items.map(s=>s.id)).size!==items.length)throw Error("地点编号重复");
 const result={title:data.title,date:String(data.date||""),city:String(data.city||data.cities?.[0]||"").slice(0,100),budget:Math.max(0,Number(data.budget)||0),cities:Array.isArray(data.cities)?data.cities:[],stops:items,status:"draft",notes:[],expenses:[],version:1};
 for(const key of ["startAt","dayStarts","returnDeparture","returnArrival","returnDeadline","returnMaximum","budgetMaximum","allowTimeIncrease","allowBudgetIncrease","costs","endDate","reminders","checklist","preferences","outbound","returnTrain","lodging","returnBufferMinutes","returnTravelMinutes"])if(data[key]!==undefined)result[key]=structuredClone(data[key]);
 if(Array.isArray(data.foodPreferences))result.foodPreferences=data.foodPreferences.filter(p=>p&&typeof p.name==='string').slice(0,100).map(p=>({placeId:String(p.placeId||'').slice(0,100),name:p.name.slice(0,100)}));
 if(data.handoff!==undefined){
  if(!data.handoff||!/^[-a-zA-Z0-9_]{1,100}$/.test(data.handoff.sourceId)||!/^[a-f0-9]{64}$/.test(data.handoff.revision))throw Error('计划来源格式不正确');
  result.handoff={sourceId:data.handoff.sourceId,revision:data.handoff.revision};
 }
 return result;
}
async function planRevision(plan){
 const content=normalize(plan);delete content.handoff;delete content.notes;delete content.expenses;
 return contentDigest(content);
}
async function contentDigest(content){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(content)));
 return [...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');
}
async function create(data){const r=await api("records","POST",{kind:"trip",data:normalize(data)});await refresh();active=records.find(t=>t.id===r.id);view="edit";render()}
function render(){
const app=$("#app");
if(window.renderAdditional?.(view))return;
if(view==="map"){app.innerHTML='<iframe class="map" title="铁路地图" src="/v2/beijing_real_rail_map_v2.html"></iframe>';return}
if(view==="home"){app.innerHTML='<h1>我的旅行</h1><div class="actions">'+button("创建旅行","new","primary")+button("导入计划","import")+'</div><section class="books">'+records.map(t=>'<button class="book" data-id="'+esc(t.id)+'"><strong>'+esc(t.data.title)+'</strong>'+esc(t.data.date)+'<p>'+esc(({draft:"草稿",ready:"已定稿",travelling:"旅行中",paused:"已暂停",finished:"已完成"})[t.data.status]||"草稿")+'</p></button>').join("")+'</section>';return}
if(!active){view="home";return render()}
const d=active.data;
if(view==="edit"){app.innerHTML='<div class="workspace"><iframe class="map" title="目的地地图" src="/dev/index.html?bird=1"></iframe><section><h1>'+esc(d.title)+'</h1><div class="row"><label>出发日期<input id="date" type="date" value="'+esc(d.date)+'"></label><label>预算<input id="budget" type="number" min="0" value="'+esc(d.budget)+'"></label></div>'+stops().map((s,i)=>'<div class="stop"><div><strong>'+esc(s.name)+'</strong><p>'+s.minutes+' 分钟'+(s.locked?' · 必去':'')+(s.reserved?' · 已预约':'')+'</p></div><button data-edit="'+i+'">编辑</button><button data-move="'+i+'">↑</button></div>').join("")+'<div class="actions">'+button("添加地点","add")+button("保存","save")+button("定稿","final","primary")+button("导出计划","export")+button("PDF","print")+'</div></section></div>';return}
const node=current();
if(view==="review"||d.status==="finished"){app.innerHTML='<h1>'+esc(d.title)+'</h1><span class="tag">私人游记书</span>'+stops().filter(s=>s.state==="done").map(s=>'<section class="card"><h2>'+esc(s.name)+'</h2>'+((d.notes||[]).filter(n=>n.stopId===s.id).map(n=>'<div class="note">'+esc(n.text)+(n.image?'<img class="photo" src="'+esc(n.image)+'" alt="旅行照片">':"")+'</div>').join(""))+'</section>').join("")+'<h2>已记录支出</h2><p class="balance">¥'+(d.expenses||[]).reduce((a,e)=>a+e.amount,0).toFixed(2)+'</p>'+button("返回旅行","home");return}
app.innerHTML='<h1>'+esc(d.title)+'</h1><div class="actions">'+button("行程","edit")+button("地图","map")+button(d.status==="paused"?"恢复":"暂停",d.status==="paused"?"resume":"pause")+'</div>'+(node?'<article class="current"><span class="tag">'+esc(node.state==="moving"?"前往下一站":node.state==="arrived"?"正在游览":"下一站")+'</span><h1>'+esc(node.name)+'</h1><p>'+esc(node.intro)+'</p><p>'+node.minutes+' 分钟</p><div class="actions">'+button(node.state==="moving"?"已到达":node.state==="arrived"?"前往下一站":"出发",node.state==="moving"?"arrive":node.state==="arrived"?"next":"depart","primary")+button("导航","navigate")+'</div></article>':'<h2>这一程，走完了。</h2>')+'<div class="actions">'+button("多留一会儿","stay")+button("跳过","skip")+button("随笔","note")+button("记账","expense")+button("结束旅行","finish")+'</div>'+((d.notes||[]).slice(-3).map(n=>'<div class="note">'+esc(n.text)+'</div>').join(""));
}
async function action(a){
if(a==="home"||a==="map"||a==="edit"){view=a;render();return}
if(a==="import"){$("#import").click();return}
if(a==="new"){modal('<h2>新的旅行</h2><form id="new"><label>旅行名称<input name="title" required maxlength="100"></label><label>目的地城市<input name="city" required maxlength="100"></label><label>第一个地点<input name="name" required maxlength="100"></label><button class="primary">创建</button></form>');return}
if(!active)return;
let d=structuredClone(active.data),node=d.stops?.find(s=>!["done","skipped"].includes(s.state));
if(a==="export"){
 const data=normalize(d);delete data.notes;delete data.expenses;data.handoff={sourceId:d.handoff?.sourceId||active.id,revision:await planRevision(data)};
 const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'}),name=d.title+'.json';
 if(blob.size>PLAN_FILE_LIMIT)throw Error('计划文件超过1 MB，请精简后导出');
 if(window.ZhuyeAndroid?.save){
  const encoded=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=()=>reject(Error('计划读取失败，请重试'));reader.readAsDataURL(blob)});
  window.ZhuyeAndroid.save(name,'application/json',encoded);return;
 }
 const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000);return;
}
if(a==="print"){window.print();return}
if(a==="save"||a==="final"){d.date=$("#date").value;d.budget=Number($("#budget").value);if(!d.date||!Number.isFinite(d.budget)||d.budget<0)throw Error("请填写日期与预算");if(!d.stops.length)throw Error("请先添加地点");if(a==="final"){d.status="ready";d.version=(d.version||0)+1;view="day"}await save(d);message(a==="final"?"已定稿":"已保存");return}
if(a==="add"){editStop();return}
if(a==="pause"){d.status="paused";await save(d);return}
if(a==="resume"){d.status="travelling";await save(d);return}
if(a==="finish"){if(!confirm(d.stops.some(s=>(s.locked||s.reserved)&&!["done","skipped","arrived"].includes(s.state))?"还有必去或预约项目，确认结束？":"结束这次旅行？"))return;d.stops.filter(s=>s.state==="arrived").forEach(s=>{s.state="done";s.finishedAt=new Date().toISOString()});d.status="finished";view="review";await save(d);return}
if(a==="note"){modal('<h2>旅途随笔</h2><form id="note"><label>地点<select name="stopId"><option value="">暂不关联</option>'+stops().map(s=>'<option value="'+esc(s.id)+'" '+(node?.id===s.id?'selected':'')+'>'+esc(s.name)+'</option>').join("")+'</select></label><label>随笔<textarea name="text" maxlength="3000"></textarea></label><input name="image" type="file" accept="image/*"><button class="primary">保存</button></form>');return}
if(a==="expense"){modal('<h2>记一笔</h2><form id="expense"><label>金额<input type="number" name="amount" min="0.01" max="999999" step=".01" required></label><label>类别<select name="category">'+["交通","住宿","门票","饮食","伴手礼","娱乐","其他"].map(s=>'<option>'+s+'</option>').join("")+'</select></label><button class="primary">保存</button></form>');return}
if(!node)throw Error("已没有待游览地点");
if(d.status==="paused")throw Error("请先恢复旅行");
if(a==="navigate"){location.href="https://uri.amap.com/search?keyword="+encodeURIComponent(node.name)+"&callnative=1";return}
if(a==="depart"){node.state="moving";d.status="travelling"}
if(a==="arrive"){node.state="arrived";node.arrivedAt=new Date().toISOString()}
if(a==="next"){node.state="done";node.finishedAt=new Date().toISOString();const next=d.stops.find(s=>!["done","skipped"].includes(s.state));if(next)next.state="moving"}
if(a==="skip"){if((node.locked||node.reserved)&&!confirm("跳过"+node.name+"？"))return;node.state="skipped"}
if(a==="stay"){modal('<h2>多留一会儿</h2><form id="stay"><label>增加时长<select name="minutes"><option>15</option><option selected>30</option><option>60</option></select></label><div id="impact"></div><button class="primary">预览影响</button></form>');return}
await save(d);
}
function editStop(index){
 const s=index===undefined?{}:stops()[index];
 modal('<h2>'+esc(s.name||"添加地点")+'</h2><form id="stop" data-index="'+(index??"")+'"><label>地点<input name="name" value="'+esc(s.name)+'" required maxlength="100"></label><label>停留分钟<input name="minutes" type="number" min="5" max="1440" value="'+(s.minutes||60)+'" required></label><label>到此交通分钟<input name="travelMinutes" type="number" min="0" max="10080" value="'+esc(s.travelMinutes)+'"></label><label>交通方式<input name="transport" maxlength="100" value="'+esc(s.transport)+'"></label><label>预约到达时间<input name="startAt" type="datetime-local" value="'+esc(s.startAt)+'"></label><label>体验开始时间<input name="windowStart" type="datetime-local" value="'+esc(s.windowStart)+'"></label><label>体验结束时间<input name="windowEnd" type="datetime-local" value="'+esc(s.windowEnd)+'"></label><label>讲解<textarea name="intro" maxlength="3000">'+esc(s.intro)+'</textarea></label><label><input name="locked" type="checkbox" '+(s.locked?'checked':'')+'>必去</label><label><input name="reserved" type="checkbox" '+(s.reserved?'checked':'')+'>已预约</label><div class="actions"><button class="primary">保存</button><button type="button" data-close>取消</button></div></form>');
}
document.addEventListener("click",e=>{const b=e.target.closest("button");if(!b)return;Promise.resolve().then(async()=>{if(b.dataset.action)return action(b.dataset.action);if(b.dataset.id){active=records.find(r=>r.id===b.dataset.id);if(!active.data.stops){active.data=normalize(active.data);await save(active.data)}view=["ready","travelling","paused"].includes(active.data.status)?"day":active.data.status==="finished"?"review":"edit";render()}if(b.dataset.edit!==undefined)editStop(Number(b.dataset.edit));if(b.dataset.move!==undefined){const i=Number(b.dataset.move);if(i>0){const d=structuredClone(active.data);[d.stops[i-1],d.stops[i]]=[d.stops[i],d.stops[i-1]];await save(d)}}}).catch(e=>message(e.message))});
document.addEventListener("submit",async e=>{if(e.target.tagName!=="FORM")return;e.preventDefault();const f=e.target,v=Object.fromEntries(new FormData(f));try{
if(f.id==="new"){await create({title:v.title,city:v.city,cities:[v.city],stops:[{name:v.name}]});$("#modal").close();return}
if(f.id==="import-plan"){
 if(!pendingImport)return;
 const submit=f.querySelector('button[type=submit]');if(submit.disabled)return;submit.disabled=true;
 try{await create(pendingImport);pendingImport=null;$("#modal").close()}finally{submit.disabled=false}
 return;
}
const d=structuredClone(active.data);
if(f.id==="stop"){const i=f.dataset.index;const s=cleanStop({...v,locked:!!f.locked.checked,reserved:!!f.reserved.checked},i===""?d.stops.length:Number(i));if(i==="")d.stops.push(s);else d.stops[Number(i)]={...d.stops[Number(i)],...s,id:d.stops[Number(i)].id,state:d.stops[Number(i)].state}}
if(f.id==="expense"){const amount=Number(v.amount);if(!Number.isFinite(amount)||amount<=0)throw Error("金额不正确");d.expenses=[...(d.expenses||[]),{amount,category:v.category,at:new Date().toISOString()}]}
if(f.id==="note"){
 let image="";const file=f.image.files[0];
 if(file){const bitmap=await createImageBitmap(file),canvas=document.createElement("canvas"),scale=Math.min(1,1200/Math.max(bitmap.width,bitmap.height));canvas.width=bitmap.width*scale;canvas.height=bitmap.height*scale;canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);const stored=await api('media','POST',{image:canvas.toDataURL("image/jpeg",.65)});image=stored.url;bitmap.close()}
 if(!v.text.trim()&&!image)throw Error("请填写随笔或选择照片");
 d.notes=[...(d.notes||[]),{id:crypto.randomUUID(),stopId:v.stopId,text:v.text,image,at:new Date().toISOString()}];
}
if(f.id==="stay"){const n=Number(v.minutes),index=d.stops.findIndex(s=>!["done","skipped"].includes(s.state));const affected=d.stops.slice(index+1);if(!confirm("增加"+n+"分钟\n"+(affected.length?affected.map(s=>s.name+(s.reserved?" · 已预约":"")).join("\n"):"没有后续地点")+"\n交通及返程时间尚未核验，确认调整？"))return;d.stops[index].minutes+=n;d.changes=[...(d.changes||[]),{stopId:d.stops[index].id,minutes:n,at:new Date().toISOString()}]}
await save(d);$("#modal").close();
}catch(err){message(err.message)}});
$("#import").addEventListener("change",async e=>{try{
 const file=e.target.files[0];if(!file)return;if(file.size>PLAN_FILE_LIMIT)throw Error("文件过大");
 pendingImport=null;const raw=JSON.parse(await file.text()),plan=normalize(raw);
 if(!plan.handoff){
  const source=raw.stops||raw.nodes||raw.cities.map(name=>({name}));
  const missingIds=source.map((s,i)=>!s.id?i:-1).filter(i=>i>=0);
  if(missingIds.length){
   const seedPlan=structuredClone(plan);for(const i of missingIds)delete seedPlan.stops[i].id;
   const seed=await contentDigest(seedPlan);
   for(const i of missingIds)plan.stops[i].id='legacy-'+seed.slice(0,32)+'-'+i;
  }
 }
 const revision=await planRevision(plan);
 if(plan.handoff&&plan.handoff.revision!==revision)throw Error('计划内容与版本标记不一致，请重新导出');
 plan.handoff={sourceId:plan.handoff?.sourceId||'file-'+revision.slice(0,32),revision};
 await refresh();const related=records.filter(r=>r.data.handoff?.sourceId===plan.handoff.sourceId);
 const duplicate=related.some(r=>r.data.handoff.revision===revision);
 const missing=[];if(!plan.city)missing.push('目的地');if(!plan.date)missing.push('出发日期');
 if(!plan.outbound?.confirmed)missing.push('已确认去程');if(!plan.returnTrain?.confirmed)missing.push('已确认返程');
 if(plan.stops.some(s=>s.latitude===undefined||s.longitude===undefined))missing.push('部分地点坐标');
 modal('<h2>导入计划</h2><h3>'+esc(plan.title)+'</h3><p>'+esc(plan.city||'目的地待补充')+' · '+esc(plan.date||'日期待补充')+'</p>'+(related.length?'<h3>'+esc(duplicate?'此版本已导入':'已有同来源计划')+'</h3><ul>'+related.map(r=>'<li>'+esc(r.data.title)+'</li>').join('')+'</ul>':'')+'<ol>'+plan.stops.map(s=>'<li>'+esc(s.name)+' · '+s.minutes+' 分钟</li>').join('')+'</ol>'+(missing.length?'<h3>待补充</h3><ul>'+missing.map(s=>'<li>'+esc(s)+'</li>').join('')+'</ul>':'')+'<form id="import-plan"><div class="actions"><button type="submit" class="primary">'+(related.length?'另存一份':'确认导入')+'</button><button type="button" data-close>取消</button></div></form>');
 pendingImport=plan;
}catch(err){message(err.message)}finally{e.target.value=""}});
(async()=>{
 try{
  const me=await api("me");
  if(new URLSearchParams(location.search).get('space')==='flip'&&window.ZhuyeFlip){await window.ZhuyeFlip.open();return}
  const launching=new URLSearchParams(location.search).has('launch');
  if(launching&&!me.user){location.replace('/dev/index.html?bird=1');return}
  if(new URLSearchParams(location.search).has('recommend')&&window.ZhuyePlanner){window.ZhuyePlanner.discovery();return}
  const cityParam=new URLSearchParams(location.search).get('city');
  if(cityParam&&window.ZhuyePlanner){await window.ZhuyePlanner.open(cityParam);return}
  if(!me.user){sessionStorage.setItem('bird-return-url',location.pathname+location.search);$("#app").innerHTML='<h1>我的旅行</h1><a href="/#A3">登录</a>';return}
  await refresh();
  const params=new URLSearchParams(location.search),id=params.get('trip');
  if(launching){const ongoing=records.filter(t=>t.data.status==='travelling').sort((a,b)=>b.updated-a.updated);if(ongoing.length){active=ongoing[0];view='day'}else{location.replace('/dev/index.html?bird=1');return}}
  if(id){active=records.find(t=>t.id===id)||null;if(active)view=['ready','travelling','paused'].includes(active.data.status)?'day':active.data.status==='finished'?'review':'edit'}
  if(params.get('space')==='footprints'&&window.ZhuyeMemories){await window.ZhuyeMemories.open();return}
  if(params.get('space')==='account'&&window.ZhuyeAccount){await window.ZhuyeAccount.open();return}
  if(params.get('space')==='groups'&&window.ZhuyeShared){await window.ZhuyeShared.open();return}
  render();
 }catch(e){message(e.message)}
})();

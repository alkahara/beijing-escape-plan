(() => {
 const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const kinds={sight:'景点',food:'特色美食',shop:'推荐店铺',culture:'文化',transport:'交通',lodging:'住宿',route:'主题路线',experience:'付费体验',ticket:'票务组合'};
 let key='',rows=[],editing=null;
 async function request(path,method='GET',body){const response=await fetch('/api/'+path,{method,headers:{'Content-Type':'application/json','X-Admin-Key':key},body:body?JSON.stringify(body):undefined});const value=await response.json();if(!response.ok)throw Error(value.error);return value}
 function fail(error){$('#status').textContent=error.message}
 async function load(){rows=(await request('admin/knowledge?city='+encodeURIComponent($('#city').value))).items;list();$('#editor').innerHTML=''}
 function list(){const term=$('#search').value;$('#items').innerHTML=rows.filter(r=>(r.name+r.summary+r.tags.join(',')).includes(term)).map(r=>'<article class="card"><h2>'+esc(r.name)+'</h2><p>'+esc(kinds[r.kind])+'</p><p>'+esc(r.summary)+'</p><button data-id="'+r.id+'">编辑</button></article>').join('')}
 function editor(item){
  editing=item;const text=(field,label)=>'<label>'+label+'<textarea name="'+field+'">'+esc(item[field])+'</textarea></label>';
  $('#editor').innerHTML='<h2>'+esc(item.id?'编辑资料':'添加资料')+'</h2><form id="item"><label>名称<input name="name" value="'+esc(item.name)+'" required maxlength="150"></label><label>类型<select name="kind">'+Object.entries(kinds).map(([k,n])=>'<option value="'+k+'" '+(item.kind===k?'selected':'')+'>'+n+'</option>').join('')+'</select></label>'+text('summary','简介')+'<label>标签<input name="tags" value="'+esc((item.tags||[]).join(','))+'"></label><div class="row"><label>票价<input type="number" min="0" step=".01" name="price" value="'+esc(item.price)+'"></label><label>淡季票价<input type="number" min="0" step=".01" name="priceOff" value="'+esc(item.priceOff)+'"></label></div><label>开放时间<textarea name="hours">'+esc(typeof item.hours==='string'?item.hours:JSON.stringify(item.hours||{},null,2))+'</textarea></label>'+text('booking','购买与预约')+'<div class="row"><label>经度<input name="longitude" type="number" step="any" min="-180" max="180" value="'+esc(item.longitude)+'"></label><label>纬度<input name="latitude" type="number" step="any" min="-90" max="90" value="'+esc(item.latitude)+'"></label></div><label>核查日期<input name="checkedAt" type="date" value="'+esc(item.checkedAt)+'"></label><label>来源列表<textarea name="sources">'+esc(JSON.stringify(item.sources||[],null,2))+'</textarea></label><label>图片与授权<textarea name="photos">'+esc(JSON.stringify(item.photos||[],null,2))+'</textarea></label><div class="actions"><button class="primary">保存</button>'+(item.id?'<button type="button" id="remove">删除</button>':'')+'</div></form>';
  $('#remove')?.addEventListener('click',async()=>{if(!confirm('删除这条资料？'))return;try{await request('admin/knowledge/'+item.id,'DELETE',{revision:item.revision});await load();$('#status').textContent='已删除'}catch(error){fail(error)}});
 }
 $('#access').onsubmit=async e=>{e.preventDefault();try{key=new FormData(e.target).get('key');await request('admin/knowledge');const catalog=await request('cities');$('#city').innerHTML=catalog.entries.map(c=>'<option>'+esc(c.name)+'</option>').join('');$('#workspace').hidden=false;$('#access').hidden=true;await load()}catch(error){fail(error)}};
 $('#city').onchange=()=>load().catch(fail);$('#search').oninput=list;$('#add').onclick=()=>editor({city:$('#city').value,kind:'sight',name:'',summary:'',tags:[],sources:[],photos:[]});
 $('#items').onclick=e=>{const button=e.target.closest('[data-id]');if(button)editor(rows.find(r=>r.id===button.dataset.id))};
 document.addEventListener('submit',async e=>{
  if(e.target.id!=='item')return;e.preventDefault();
  try{const values=Object.fromEntries(new FormData(e.target)),item={...values,city:$('#city').value,tags:values.tags.split(/[,，]/).map(s=>s.trim()).filter(Boolean),sources:JSON.parse(values.sources),photos:JSON.parse(values.photos),hours:values.hours};
   for(const field of ['price','priceOff','longitude','latitude'])item[field]=values[field]===''?null:Number(values[field]);
   await request('admin/knowledge'+(editing.id?'/'+editing.id:''),editing.id?'PATCH':'POST',{item,revision:editing.revision});await load();$('#status').textContent='已保存';
  }catch(error){fail(error)}
 });
})();

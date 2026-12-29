(() => {
 const templates=[{id:'postcard',name:'一张明信片',count:1,cols:1},{id:'pair',name:'双照片',count:2,cols:2},{id:'story',name:'三格故事',count:3,cols:1},{id:'four',name:'四格',count:4,cols:2},{id:'nine',name:'九宫格',count:9,cols:3}];
 let rows=[],trip=null,photos=[],selected=new Set(),template=templates[0],caption='',color='#293d35',font='sans-serif',draftId=null;
 const safe=()=>window.ZhuyeMemories;
 const btn=(label,action,value='')=>'<button type="button" data-studio="'+action+'" data-value="'+esc(value)+'">'+esc(label)+'</button>';
 function configure(id){
  trip=rows.find(r=>r.id===id&&r.kind==='trip');if(!trip)return;
  photos=safe().observations(trip).filter(n=>safe().validImage(n.image));selected=new Set();draftId=null;
  caption=[trip.data.city||trip.data.cities?.[0],trip.data.date].filter(Boolean).join(' · ');draw();
 }
 window.openMemoryStudio=items=>{
  rows=items;const trips=items.filter(r=>r.kind==='trip');
  $('#app').innerHTML='<h1>一键朋友圈</h1><label>选择旅行<select id="studio-trip"><option value="">选择一次旅行</option>'+trips.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.data.title)+'</option>').join('')+'</select></label><div id="studio-work"></div><h2>我的草稿</h2>'+items.filter(r=>r.kind==='artwork'&&r.data.studioVersion===1).map(r=>btn(r.data.title||'未命名草稿','draft',r.id)).join('');
  $('#studio-trip').onchange=e=>configure(e.target.value);
 };
 function draw(){
  if(!trip)return;
  $('#studio-work').innerHTML='<div class="studio-controls"><h2>照片</h2><div class="photo-picker">'+photos.map(p=>'<label><img src="'+p.image+'" alt="旅行照片"><input type="checkbox" data-photo="'+esc(p.id)+'" '+(selected.has(p.id)?'checked':'')+'>'+esc((p.at||'').slice(0,10))+'</label>').join('')+'</div><label>添加照片<input id="studio-upload" type="file" accept="image/*" multiple></label><h2>模板</h2><div class="template-list">'+templates.map(t=>'<button class="'+(t.id===template.id?'selected':'')+'" data-studio="template" data-value="'+t.id+'">'+esc(t.name)+'<br>'+t.count+' 张</button>').join('')+'</div><label>文字<textarea id="studio-caption" maxlength="500">'+esc(caption)+'</textarea></label><div class="caption-tools"><label>字体<select id="studio-font"><option value="sans-serif" '+(font==='sans-serif'?'selected':'')+'>黑体</option><option value="serif" '+(font==='serif'?'selected':'')+'>宋体</option></select></label><label>颜色<input id="studio-color" type="color" value="'+color+'"></label></div><div class="actions">'+btn('生成预览','preview')+btn('保存草稿','save')+btn('保存图片','download')+btn('复制文字','copy')+'</div><div id="studio-status" role="status"></div><canvas id="studio-canvas" class="studio-preview" width="1080" height="300" hidden></canvas></div>';
  $('#studio-caption').oninput=e=>caption=e.target.value;$('#studio-font').onchange=e=>font=e.target.value;$('#studio-color').oninput=e=>color=e.target.value;
  $('.template-list').before($('#studio-canvas'));
  $('#studio-upload').onchange=async e=>{
   try{for(const file of [...e.target.files].slice(0,9)){
    if(!file.type.startsWith('image/'))throw Error('请选择图片');
    const image=await createImageBitmap(file),canvas=document.createElement('canvas'),ratio=Math.min(1,1000/Math.max(image.width,image.height));
    canvas.width=image.width*ratio;canvas.height=image.height*ratio;canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);image.close();
    const stored=await api('media','POST',{image:canvas.toDataURL('image/jpeg',.65)});
    const note={id:crypto.randomUUID(),image:stored.url,at:new Date().toISOString(),creativeOnly:true};photos.push(note);selected.add(note.id);
   }draw()}catch(error){message(error.message)}
  };
  document.querySelectorAll('[data-photo]').forEach(el=>el.onchange=()=>{if(el.checked)selected.add(el.dataset.photo);else selected.delete(el.dataset.photo);preview().catch(()=>{})});
  if(selected.size)preview().catch(()=>{});
 }
 async function preview(){
  const chosen=[...selected].map(id=>photos.find(p=>p.id===id)).filter(Boolean);
  if(chosen.length!==template.count){$('#studio-status').textContent='模板需要 '+template.count+' 张照片，当前选择 '+chosen.length+' 张';throw Error('照片数量与模板不一致')}
  const canvas=$('#studio-canvas'),ctx=canvas.getContext('2d'),pad=40,gap=16,width=1080,cell=(width-2*pad-(template.cols-1)*gap)/template.cols,height=template.id==='story'?310:cell;
  const chars=[...caption],lines=[];let line='';ctx.font='32px '+font;
  for(const ch of chars){if(ch==='\n'||ctx.measureText(line+ch).width>width-pad*2){lines.push(line);line=ch==='\n'?'':ch}else line+=ch}if(line)lines.push(line);
  canvas.height=pad*2+Math.ceil(chosen.length/template.cols)*(height+gap)+lines.length*48+20;canvas.width=width;
  ctx.fillStyle='#faf6e9';ctx.fillRect(0,0,canvas.width,canvas.height);
  for(let i=0;i<chosen.length;i++){
   const image=new Image();image.src=chosen[i].image;await image.decode();
   const x=pad+(i%template.cols)*(cell+gap),y=pad+Math.floor(i/template.cols)*(height+gap),scale=Math.max(cell/image.width,height/image.height),sw=cell/scale,sh=height/scale;
   ctx.drawImage(image,(image.width-sw)/2,(image.height-sh)/2,sw,sh,x,y,cell,height);
  }
  ctx.fillStyle=color;ctx.font='32px '+font;const start=pad+Math.ceil(chosen.length/template.cols)*(height+gap)+30;lines.forEach((text,i)=>ctx.fillText(text,pad,start+i*48));
  canvas.hidden=false;$('#studio-status').textContent='';return canvas;
 }
 document.addEventListener('click',e=>{
  const b=e.target.closest('[data-studio]');if(!b)return;e.stopImmediatePropagation();
  Promise.resolve().then(async()=>{
   const a=b.dataset.studio,value=b.dataset.value;
   if(a==='draft'){
    const draft=rows.find(r=>r.id===value);configure(draft.data.tripId);if(!trip)throw Error('原旅行已移除');draftId=value;photos=draft.data.photos;selected=new Set(draft.data.selected);template=templates.find(t=>t.id===draft.data.template)||templates[0];caption=draft.data.caption;color=draft.data.color;font=draft.data.font;$('#studio-trip').value=trip.id;draw();return;
   }
   if(!trip)throw Error('请先选择旅行');
   if(a==='template'){template=templates.find(t=>t.id===value);draw();return}
   if(a==='preview'){await preview();return}
   if(a==='download'){const canvas=await preview();if(window.ZhuyeAndroid?.saveGallery){ZhuyeAndroid.saveGallery(canvas.toDataURL('image/jpeg',.9).split(',')[1]);return}const link=document.createElement('a');link.href=canvas.toDataURL('image/jpeg',.9);link.download='逐野-'+trip.data.title+'.jpg';link.click();return}
   if(a==='share'){const canvas=await preview(),data=canvas.toDataURL('image/jpeg',.9);if(window.ZhuyeAndroid?.shareImage){ZhuyeAndroid.shareImage(data.split(',')[1],caption);return}const file=new File([await(await fetch(data)).blob()],'逐野旅行.jpg',{type:'image/jpeg'});if(navigator.canShare?.({files:[file]})){await navigator.share({files:[file],text:caption});return}message('请先保存图片');return}
   if(a==='copy'){await navigator.clipboard.writeText(caption);message('已复制');return}
   if(a==='save'){
    const data={studioVersion:1,title:trip.data.title,tripId:trip.id,photos:photos.filter(p=>selected.has(p.id)),selected:[...selected],template:template.id,caption,color,font};
    if(draftId)await api('records/'+draftId,'PATCH',{data});else draftId=(await api('records','POST',{kind:'artwork',data})).id;
    message('草稿已保存');
   }
  }).catch(error=>message(error.message));
 },true);
 new MutationObserver(()=>{const target=$('[data-studio=download]');if(target&&!$('[data-studio=share]'))target.insertAdjacentHTML('afterend',btn('分享','share'))}).observe($('#app'),{childList:true,subtree:true});
 window.ZhuyeStudio={selection:()=>({trip,photos:[...selected].map(id=>photos.find(p=>p.id===id)).filter(Boolean)}),setCaption:text=>{caption=String(text).slice(0,500);draw()}};
})();

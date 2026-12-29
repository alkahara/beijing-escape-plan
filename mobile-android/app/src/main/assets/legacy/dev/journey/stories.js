(() => {
 let source=null,chapters=[],storyId=null;
 const previous=window.renderAdditional;
 const imageOK=value=>window.ZhuyeMemories.validImage(value);
 function compose(){
  view='story';
  $('#app').innerHTML='<h1>分享游记</h1><form id="story-editor"><label>标题<input name="title" maxlength="100" value="'+esc(source.title)+'" required></label>'+chapters.map((chapter,index)=>'<section class="card"><label><input type="checkbox" name="chapter" value="'+index+'" '+(chapter.included?'checked':'')+'>'+esc(chapter.name)+'</label><label>文字<textarea name="text-'+index+'" maxlength="6000">'+esc(chapter.text)+'</textarea></label><div class="photo-picker">'+chapter.photos.map((photo,i)=>'<label><input type="checkbox" name="photo-'+index+'" value="'+i+'" '+(photo.included?'checked':'')+'><img src="'+esc(photo.image)+'" alt="'+esc(chapter.name)+'"></label>').join('')+'</div></section>').join('')+'<div class="actions"><button name="operation" value="preview" class="primary">预览</button><button name="operation" value="save">保存作品</button></div></form>'+button('返回旅行','home');
 }
 async function open(id){
  const row=(await api('records')).items.find(r=>r.id===id);
  if(!row)throw Error('作品不存在');
  if(row.kind==='story'){source=structuredClone(row.data);chapters=source.chapters;storyId=row.id;compose();return}
  if(row.kind!=='trip'||row.data.status!=='finished')throw Error('请先完成旅行');
  source={title:row.data.title,tripId:row.id,city:row.data.city||row.data.cities?.[0]||'',date:row.data.date};storyId=null;
  chapters=[...(row.data.stops||[]),...(row.data.branches||[])].filter(n=>n.state==='done').map(node=>{
   const notes=(row.data.notes||[]).filter(n=>n.stopId===node.id);
   return {id:node.id,name:node.name,included:false,text:notes.filter(n=>n.text).map(n=>n.text).join('\n'),photos:notes.filter(n=>imageOK(n.image)).map(n=>({image:n.image,included:true}))};
  });
  compose();
 }
 function selected(){return chapters.filter(c=>c.included).map(c=>({id:c.id,name:c.name,included:true,text:c.text,photos:c.photos.filter(p=>p.included).map(p=>({image:p.image,included:true}))}))}
 function markup(data){return '<article class="story-sheet"><h1>'+esc(data.title)+'</h1><p>'+esc(data.city)+' · '+esc(data.date)+'</p>'+data.chapters.map(c=>'<section><h2>'+esc(c.name)+'</h2><p class="story-text">'+esc(c.text)+'</p>'+c.photos.map(p=>'<img class="photo" src="'+esc(p.image)+'" alt="'+esc(c.name)+'">').join('')+'</section>').join('')+'</article>'}
 async function preview(data){
  modal(markup(data)+'<div class="actions"><button id="story-export">导出图文</button><button data-close>继续编辑</button></div>');
  $('#story-export').onclick=async()=>{
   const button=$('#story-export');button.disabled=true;
   try{
    const copy=structuredClone(data);
    for(const chapter of copy.chapters)for(const photo of chapter.photos){
     if(!imageOK(photo.image))throw Error('照片格式不正确');
     if(photo.image.startsWith('/api/media/')){const response=await fetch(photo.image);if(!response.ok)throw Error('照片不可用');const blob=await response.blob();photo.image=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(blob)})}
    }
    const html='<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'"><title>'+esc(copy.title)+'</title><style>body{max-width:760px;margin:auto;padding:24px;background:#faf6e9;color:#293d35;font:17px/1.8 system-ui}.photo{max-width:100%;display:block;margin:20px auto}.story-text{white-space:pre-wrap}section{margin:48px 0}</style>'+markup(copy)+'</html>';
    const url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'})),link=document.createElement('a');link.href=url;link.download=copy.title+'-分享游记.html';link.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
   }catch(error){message(error.message)}finally{button.disabled=false}
  };
 }
 window.renderAdditional=page=>{if(page==='story'){compose();return true}return previous?.(page)};
 new MutationObserver(()=>{const heading=$('#app .book-cover .tag');if(heading?.textContent==='私人游记书'&&!$('#create-story')){const button=document.createElement('button');button.id='create-story';button.textContent='选章制作分享游记';button.onclick=()=>open(active.id).catch(error=>message(error.message));$('#app>.actions')?.prepend(button)}}).observe($('#app'),{childList:true,subtree:true});
 document.addEventListener('click',e=>{const b=e.target.closest('[data-story-id]');if(!b)return;e.stopImmediatePropagation();open(b.dataset.storyId).catch(error=>message(error.message))},true);
 document.addEventListener('submit',e=>{
  if(e.target.id!=='story-editor')return;e.preventDefault();e.stopImmediatePropagation();
  Promise.resolve().then(async()=>{
   const form=new FormData(e.target),chosen=new Set(form.getAll('chapter').map(Number));source.title=String(form.get('title')).trim();
   chapters.forEach((c,index)=>{c.included=chosen.has(index);c.text=String(form.get('text-'+index)||'');const photos=new Set(form.getAll('photo-'+index).map(Number));c.photos.forEach((p,i)=>p.included=photos.has(i))});
   const included=selected();if(!included.length)throw Error('请至少选择一个地点章节');
   const data={...source,chapters:included};
   if(e.submitter.value==='preview'){await preview(data);return}
   if(storyId)await api('records/'+storyId,'PATCH',{data});else storyId=(await api('records','POST',{kind:'story',data})).id;
   message('分享游记已保存');
  }).catch(error=>message(error.message));
 },true);
 window.ZhuyeStories={open};
})();

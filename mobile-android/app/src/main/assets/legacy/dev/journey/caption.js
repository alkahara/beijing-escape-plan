(() => {
 new MutationObserver(()=>{
  const target=$('#studio-caption');if(!target||document.querySelector('[data-caption]'))return;
  target.insertAdjacentHTML('afterend','<div class="actions"><button data-caption="generate">自动文案</button><button data-caption="template">文案模板</button></div>');
 }).observe($('#app'),{childList:true,subtree:true});
 document.addEventListener('click',e=>{
  const b=e.target.closest('[data-caption]');if(!b)return;e.stopImmediatePropagation();
  Promise.resolve().then(async()=>{
   const {trip,photos}=window.ZhuyeStudio.selection();if(!trip)throw Error('请先选择旅行');
   if(b.dataset.caption==='template'){
    const city=trip.data.city||trip.data.cities?.[0]||'',date=trip.data.date||'',templates=[city+' · '+date,'我的'+city+'旅行',date+'\n'+city];
    modal('<h2>文案模板</h2>'+templates.map((text,index)=>'<button class="card" data-caption-template="'+index+'">'+esc(text)+'</button>').join('')+'<button data-close>取消</button>');
    document.querySelectorAll('[data-caption-template]').forEach(el=>el.onclick=()=>{window.ZhuyeStudio.setCaption(templates[Number(el.dataset.captionTemplate)]);$('#modal').close()});return;
   }
   if(!photos.length)throw Error('请先选择照片');
   const ids=new Set(photos.map(n=>n.id)),notes=(trip.data.notes||[]).filter(n=>n.text&&ids.has(n.id));
   modal('<h2>本次文案素材</h2><p>'+photos.length+' 张所选照片</p><form id="caption-consent">'+notes.map(n=>'<label><input type="checkbox" name="note" value="'+esc(n.id)+'">'+esc(n.text)+'</label>').join('')+'<p>所选素材仅用于本次生成。</p><div class="actions"><button class="primary">授权本次生成</button><button type="button" data-close>取消</button></div></form>');
   $('#caption-consent').onsubmit=async event=>{
    event.preventDefault();event.stopImmediatePropagation();const submit=event.submitter;submit.disabled=true;
    try{
     const canvas=document.createElement('canvas'),size=200,columns=3;canvas.width=size*columns;canvas.height=size*Math.ceil(photos.length/columns);
     const context=canvas.getContext('2d');
     for(let i=0;i<photos.length;i++){const image=new Image();image.src=photos[i].image;await image.decode();const scale=Math.max(size/image.width,size/image.height);context.drawImage(image,(image.width-size/scale)/2,(image.height-size/scale)/2,size/scale,size/scale,(i%columns)*size,Math.floor(i/columns)*size,size,size)}
     const result=await api('journey/caption','POST',{tripId:trip.id,consent:true,photoIds:photos.map(n=>n.id),noteIds:new FormData(event.target).getAll('note'),image:canvas.toDataURL('image/jpeg',.65)});
     modal('<h2>文案预览</h2><textarea id="caption-result" maxlength="500">'+esc(result.text)+'</textarea><div class="actions"><button id="caption-apply" class="primary">使用这段文字</button><button data-close>取消</button></div>');
     $('#caption-apply').onclick=()=>{window.ZhuyeStudio.setCaption($('#caption-result').value);$('#modal').close()};
    }catch(error){message(error.message);submit.disabled=false}
   };
  }).catch(error=>message(error.message));
 },true);
})();

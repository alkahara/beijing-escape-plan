(() => {
 let cards=[],index=0,liked=[],ended=false,mode='daily',savingChoice=false;
 const previous=window.renderAdditional;
 async function open(cities=null){
  const result=await api('journey/photo-cards','POST',{cities});cards=result.items;index=0;liked=[];ended=false;mode=result.mode;view='flip';draw();
 }
 const b=(label,action)=>'<button data-flip="'+action+'">'+esc(label)+'</button>';
 function draw(){
  if(ended){$('#app').innerHTML='<h1>这些地方，让你心动</h1>'+liked.map(card=>'<section class="card"><img class="photo" src="'+esc(card.image)+'" alt="'+esc(card.name)+'">'+photoCredit(card)+'<h2>'+esc(card.name)+'</h2><p>'+esc(card.city)+'</p><button data-plan="city" data-value="'+esc(card.city)+'">去看看</button></section>').join('')+'<div class="actions">'+b('继续发现','again')+button('旅行书架','home')+'</div>';return}
  const card=cards[index];
  if(!card){$('#app').innerHTML='<h1>'+(cards.length?'这一组，看完了':'还没有可用的旅行照片')+'</h1><div class="actions">'+b('看看心动的地方','end')+button('旅行书架','home')+'</div>';return}
  $('#app').innerHTML='<h1>凭感觉，选一处心动</h1><article class="flip-card"><img src="'+esc(card.image)+'" alt="旅行照片">'+(card.description?'<p>'+esc(card.description)+'</p>':'')+'</article>'+photoCredit(card)+'<div class="actions">'+b('下一张','next')+b('♥ 心动','like')+b('结束并揭晓','end')+'</div>';
 }
 document.addEventListener('click',e=>{
  const action=e.target.closest('[data-flip]');if(!action)return;e.stopImmediatePropagation();if(savingChoice)return;
  Promise.resolve().then(async()=>{
   const key=action.dataset.flip;
   if(key==='daily'){await open();return}
   if(key==='pretrip'){await open(window.ZhuyePlanner.candidates());return}
   if(key==='end'){ended=true;draw();return}
   if(key==='again'){await open(mode==='pretrip'?window.ZhuyePlanner.candidates():null);return}
   if(key==='like'){
    savingChoice=true;
    try{
     const card=cards[index],me=(await api('me')).user;if(!me){sessionStorage.setItem('bird-return-url','/dev/journey/index.html?space=flip');location.href='/#A3';return}
     const existing=(await api('records')).items.some(r=>r.kind==='favorite'&&r.data.placeId===card.placeId&&r.data.city===card.city);
     if(!existing)await api('records','POST',{kind:'favorite',data:{city:card.city,placeId:card.placeId,name:card.name,photoId:card.id}});
     liked.push(card);index++;draw();
    }finally{savingChoice=false}
   }else if(key==='next'){index++;draw()}
  }).catch(error=>message(error.message));
 },true);
 window.renderAdditional=page=>{if(page==='flip'){draw();return true}return previous?.(page)};
 window.ZhuyeFlip={open};
})();

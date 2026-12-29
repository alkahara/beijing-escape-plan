(() => {
 const cache=new Map();
 async function knowledge(city){if(!cache.has(city))cache.set(city,api('knowledge?city='+encodeURIComponent(city)).then(r=>r.items));return cache.get(city)}
 async function show(id){
  const node=stops().find(n=>n.id===id),city=active?.data.city||active?.data.cities?.[0];if(!node)return;
  const item=(await knowledge(city)).find(i=>i.id===node.placeId);
  const detail=item||{name:node.name,summary:node.intro,photos:[],sources:node.sources||[]};
  modal('<h2>'+esc(detail.name)+'</h2><div class="place-photographs">'+detail.photos.map(p=>'<figure><img class="photo" src="'+esc(p.url)+'" alt="'+esc(detail.name)+'">'+photoCredit(p)+'</figure>').join('')+'</div><p>'+esc(detail.summary)+'</p><p>建议停留 '+node.minutes+' 分钟</p>'+(detail.price!=null?'<p>参考门票 ¥'+esc(detail.price)+'</p>':'')+(detail.booking?'<p>'+esc(detail.booking)+'</p>':'')+'<details><summary>实用信息与来源</summary><p>'+esc(typeof detail.hours==='string'?detail.hours:Object.values(detail.hours||{}).join(' / '))+'</p>'+(detail.sources||[]).map(s=>'<p><a href="'+esc(s.url)+'" target="_blank" rel="noopener">'+esc(s.title)+'</a></p>').join('')+'</details><button data-close>回到手册</button>');
 }
 new MutationObserver(()=>{
  if(!active)return;
  const currentPanel=$('.handbook-page .current'),node=current();
  if(currentPanel&&node&&node.state!=='moving'&&!currentPanel.querySelector('[data-place-detail]'))currentPanel.insertAdjacentHTML('beforeend','<button data-place-detail="'+esc(node.id)+'">看看这一站</button>');
  document.querySelectorAll('.book-timeline section').forEach((section,index)=>{
   if(section.querySelector('[data-place-detail]'))return;
   const name=section.querySelector('h3')?.textContent.replace(/ ♥$/,'');
   const match=stops().find(n=>n.name===name);if(match)section.insertAdjacentHTML('beforeend','<button data-place-detail="'+esc(match.id)+'">地点详情</button>');
  });
 }).observe($('#app'),{childList:true,subtree:true});
 document.addEventListener('click',e=>{const b=e.target.closest('[data-place-detail]');if(!b)return;e.stopImmediatePropagation();show(b.dataset.placeDetail).catch(error=>message(error.message))},true);
})();

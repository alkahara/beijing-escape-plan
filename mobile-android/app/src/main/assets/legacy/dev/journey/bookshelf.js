(() => {
 const previous=window.renderAdditional;
 function display(){
  const sorted=[...records].sort((a,b)=>Number(a.data.status==='finished')-Number(b.data.status==='finished')||b.updated-a.updated);
  $('#app').innerHTML='<h1>我的旅行</h1><div class="actions"><button data-plan="discover">让飞鸟规划</button>'+button('导入计划','import')+'</div><section class="books bookshelf-grid">'+sorted.map(t=>'<article class="book-item"><button class="book" data-id="'+esc(t.id)+'" title="'+esc(t.data.title)+'"><strong>'+esc(t.data.title)+'</strong><span>'+esc(t.data.date)+'</span><span class="book-status'+(t.data.status==='finished'?' completed-stamp':'')+'">'+esc(({draft:'草稿',ready:'已定稿',travelling:'旅行中',paused:'已暂停',finished:'已完成'})[t.data.status]||'草稿')+'</span></button>'+(t.data.status==='draft'?'<button class="book-delete" data-delete-draft="'+esc(t.id)+'" aria-label="删除草稿 '+esc(t.data.title)+'">×</button>':'')+'</article>').join('')+'<button class="book new-book" data-action="new" aria-label="创建旅行"><span>＋</span></button></section>';
 }
 window.renderAdditional=page=>{if(page==='home'){display();return true}return previous?.(page)};
 document.addEventListener('click',e=>{
  const b=e.target.closest('[data-delete-draft]');if(!b)return;e.stopImmediatePropagation();
  const id=b.dataset.deleteDraft;if(!confirm('删除这份草稿？'))return;
  api('records/'+id,'DELETE').then(refresh).then(()=>render()).catch(error=>message(error.message));
 },true);
})();

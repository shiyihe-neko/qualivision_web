// This script runs both in the preview and in the standalone local document.
(function(){
  function update(panel,reset){
    const filters=Array.from(panel.querySelectorAll('select'));
    if(reset)filters.forEach(f=>f.selectedIndex=0);
    let count=0;
    for(const row of panel.querySelectorAll('.qr-proof')){
      row.hidden=filters.some(f=>f.value&&row.dataset[f.dataset.field]!==f.value);
      if(!row.hidden)count++;
      else row.querySelectorAll('video,audio').forEach(el=>el.pause());
    }
    panel.querySelector('.qr-total').textContent=count?count+(count===1?' record':' records'):'No matches. Try another filter.';
    const clear=panel.querySelector('[data-clear]');
    if(clear)clear.hidden=!filters.some(f=>f.value);
    panel.querySelector('.qr-results').scrollTop=0;
  }
  document.addEventListener('change',e=>{
    if(e.target.matches('.qr-paper [data-reading-view]')){
      const block=e.target.closest('.qr-readings'),value=e.target.value;
      block.querySelectorAll('[data-reading-side]').forEach(side=>{side.hidden=value!=='both'&&side.dataset.readingSide!==value;if(side.hidden)side.querySelectorAll('video,audio').forEach(m=>m.pause())});
      return;
    }
    const panel=e.target.closest('.qr-paper .qr-trace');
    if(panel&&e.target.matches('select'))update(panel,false);
  });
  document.addEventListener('click',e=>{
    const reset=e.target.closest('.qr-paper [data-reading-reset]');
    if(reset){const block=reset.closest('.qr-readings');block.querySelector('[data-reading-view]').value='both';block.querySelectorAll('[data-reading-side]').forEach(side=>side.hidden=false);block.querySelectorAll('.qr-trace').forEach(panel=>update(panel,true));return}
    const trigger=e.target.closest('.qr-paper [data-show],.qr-paper [data-clear]');
    if(!trigger)return;
    const panel=trigger.closest('.qr-trace')||trigger.closest('figure').querySelector('.qr-trace');
    if(!panel)return;
    panel.open=true;
    update(panel,true);
    if(trigger.dataset.show){
      const picker=panel.querySelector(trigger.dataset.field==='pair'?'select[data-field="pair"]':'select[data-field="code"]');
      if(picker){picker.value=trigger.dataset.show;update(panel,false)}
    }
    if(trigger.hasAttribute('data-show')){
      panel.querySelector('summary').focus({preventScroll:true});
      panel.scrollIntoView({block:'nearest'});
    }
  });
  document.addEventListener('toggle',e=>{
    if(e.target.matches?.('.qr-paper .qr-trace')&&!e.target.open)
      e.target.querySelectorAll('video,audio').forEach(el=>el.pause());
  },true);
  function revealEvidence(){
    if(!/^#evidence-[0-9]+$/.test(location.hash))return;
    const row=document.getElementById(location.hash.slice(1));
    const panel=row?.closest('.qr-paper .qr-trace');
    if(!panel||!row.classList.contains('qr-proof'))return;
    panel.open=true;
    update(panel,true);
    row.scrollIntoView({block:'center'});
  }
  window.addEventListener('hashchange',revealEvidence);
  revealEvidence();
})();

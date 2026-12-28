import {useEffect,useId} from 'react';
import './help.css';

export function placeHint(anchor:HTMLElement,box:HTMLElement,preferAbove=false){
  const rect=anchor.getBoundingClientRect();
  const left=Math.max(10,Math.min(innerWidth-box.offsetWidth-10,rect.left+rect.width/2-box.offsetWidth/2));
  const above=rect.top-8-box.offsetHeight,below=rect.bottom+8;
  const useAbove=(preferAbove&&above>=10)||below+box.offsetHeight>innerHeight-10;
  const top=useAbove?above:below;
  box.style.left=left+'px';
  box.style.top=Math.max(10,top)+'px';
}

const selector='button,a[href],summary,[role="button"],[role="tab"],[role="menuitem"],label[title],[data-hint],.wp-resize';
function iconControl(target:EventTarget|null){
  if(!(target instanceof Element))return;
  const control=target.closest<HTMLElement>(selector);
  if(!control||control.matches('.qv-help')||target.closest('.qv-help'))return;
  if(control.matches('[data-hint],.qv-icon-button,.wp-resize')||control.querySelector('svg.lucide')||(!control.textContent?.trim()&&control.querySelector('svg')))return control;
}

// A single delegated hint also covers controls created in menus and dialogs.
export function useIconHints(){
  const id=useId();
  useEffect(()=>{
    const tip=document.createElement('div');
    tip.id=id;
    tip.className='qv-help-tip qv-icon-hint';
    tip.setAttribute('role','tooltip');
    let active:HTMLElement|undefined;
    let timer:number|undefined;
    let title:string|null=null;
    function hide(){
      window.clearTimeout(timer);
      tip.remove();
      if(active){
        if(title!==null&&active.getAttribute('title')==='')active.setAttribute('title',title);
        const ids=active.getAttribute('aria-describedby')?.split(/\s+/);
        if(ids?.includes(id)){
          const rest=ids.filter(x=>x!==id).join(' ');
          if(rest)active.setAttribute('aria-describedby',rest);
          else active.removeAttribute('aria-describedby');
        }
      }
      title=null;
      active=undefined;
    }
    function show(control:HTMLElement|undefined,delay:number){
      if(active===control)return;
      hide();
      if(!control)return;
      active=control;
      timer=window.setTimeout(()=>{
        if(!control.isConnected||!control.getClientRects().length)return hide();
        const name=control.getAttribute('aria-label')?.trim();
        const text=control.dataset.hint||control.title.trim()||name||control.innerText.trim()||control.textContent?.trim();
        if(!text)return hide();
        // Suppress the browser's second tooltip only while our hint is visible.
        title=control.getAttribute('title');
        if(title)control.title='';
        tip.textContent=text;
        (control.closest('dialog')??document.body).append(tip);
        if(text!==name){
          const described=control.getAttribute('aria-describedby');
          control.setAttribute('aria-describedby',[described,id].filter(Boolean).join(' '));
        }
        placeHint(control,tip,true);
      },delay);
    }
    const over=(e:PointerEvent)=>{
      if(e.pointerType!=='touch'&&!e.buttons)show(iconControl(e.target),320);
    };
    const leave=(e:MouseEvent|FocusEvent)=>{
      if(active&&active.contains(e.target as Node)&&(!(e.relatedTarget instanceof Node)||!active.contains(e.relatedTarget)))hide();
    };
    const focus=(e:FocusEvent)=>{
      if(e.target instanceof HTMLElement&&e.target.matches(':focus-visible'))show(iconControl(e.target),0);
    };
    const key=(e:KeyboardEvent)=>{
      if(e.key==='Escape'&&tip.isConnected){e.preventDefault();e.stopPropagation()}
      hide();
    };
    const move=()=>{
      if(!active)return;
      if(!active.isConnected||!active.matches(':focus-visible'))return hide();
      if(tip.isConnected)placeHint(active,tip,true);
    };
    const controller=new AbortController();
    const options={capture:true,signal:controller.signal};
    document.addEventListener('pointerover',over,options);
    document.addEventListener('pointerout',leave,options);
    document.addEventListener('focusin',focus,options);
    document.addEventListener('focusout',leave,options);
    document.addEventListener('pointerdown',hide,options);
    document.addEventListener('keydown',key,options);
    window.addEventListener('scroll',move,options);
    window.addEventListener('resize',move,{signal:controller.signal});
    window.addEventListener('blur',hide,{signal:controller.signal});
    return ()=>{controller.abort();hide()};
  },[id]);
}

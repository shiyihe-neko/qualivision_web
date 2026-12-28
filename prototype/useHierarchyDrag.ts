import React from 'react';
import type {Code,Study} from './model';
import {parentOptions} from './hierarchyEdits';

type Gesture={code:Code;pointer:number;x:number;y:number;allowed?:Set<string>};
type Drag={source:Code;allowed:Set<string>;target?:string;x:number;y:number};

// The empty target is the book root. Undefined means the pointer is outside a drop zone.
export function useHierarchyDrag(study:Study,canvas:React.RefObject<HTMLDivElement>,move:(code:Code,parent?:string)=>void){
  const gesture=React.useRef<Gesture>();
  const skipClick=React.useRef(false);
  const [drag,show]=React.useState<Drag>();
  const cancel=React.useCallback(()=>{gesture.current=undefined;show(undefined)},[]);
  const hit=React.useCallback((x:number,y:number)=>{
    const target=document.elementFromPoint(x,y)?.closest<HTMLElement>('[data-ch-target]');
    return target&&canvas.current?.closest('.ch-panel')?.contains(target)?target.dataset.chTarget:undefined;
  },[canvas]);

  React.useEffect(()=>{
    if(!drag)return;
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape')cancel()};
    window.addEventListener('keydown',key);
    window.addEventListener('blur',cancel);
    return ()=>{
      window.removeEventListener('keydown',key);
      window.removeEventListener('blur',cancel);
    };
  },[!!drag,cancel]);

  // Continue scrolling when the pointer rests near the edge of a large tree.
  React.useEffect(()=>{
    const box=canvas.current;
    if(!drag||!box)return;
    const {x,y}=drag;
    const rect=box.getBoundingClientRect();
    if(x<rect.left||x>rect.right||y<rect.top||y>rect.bottom)return;
    const speed=(a:number,b:number)=>a<24?-7:b<24?7:0;
    const dx=speed(x-rect.left,rect.right-x),dy=speed(y-rect.top,rect.bottom-y);
    if(!dx&&!dy)return;
    const timer=window.setInterval(()=>{
      box.scrollBy(dx,dy);
      const target=hit(x,y);
      show(prev=>prev&&target!==prev.target?{...prev,target}:prev);
    },24);
    return ()=>window.clearInterval(timer);
  },[drag?.x,drag?.y,canvas,hit]);

  function handlers(code:Code):React.ButtonHTMLAttributes<HTMLButtonElement>{
    if(code.archived||code.deletedAt)return {};
    return {
      className:'ch-movable',
      onPointerDown:e=>{
        if(e.button!==0||!e.isPrimary)return;
        skipClick.current=false;
        gesture.current={code,pointer:e.pointerId,x:e.clientX,y:e.clientY};
        e.currentTarget.setPointerCapture(e.pointerId);
      },
      onPointerMove:e=>{
        const g=gesture.current;
        if(!g||g.pointer!==e.pointerId)return;
        const x=e.clientX,y=e.clientY;
        if(!g.allowed){
          if(Math.hypot(x-g.x,y-g.y)<5)return;
          skipClick.current=true;
          g.allowed=new Set(parentOptions(study,code).map(c=>c.id));
          if(code.parentId){g.allowed.delete(code.parentId);g.allowed.add('')}
        }
        show({source:code,allowed:g.allowed,target:hit(x,y),x,y});
      },
      onPointerUp:e=>{
        const g=gesture.current;
        if(!g||g.pointer!==e.pointerId)return;
        cancel();
        const id=hit(e.clientX,e.clientY);
        if(id!==undefined&&g.allowed?.has(id))move(g.code,id||undefined);
      },
      onLostPointerCapture:cancel,
      onPointerCancel:cancel,
      onClickCapture:e=>{
        if(skipClick.current&&e.detail!==0){e.stopPropagation();skipClick.current=false}
      }
    };
  }
  function targetClass(id:string){
    if(!drag)return '';
    if(id===drag.source.id)return ' ch-dragging';
    if(!drag.allowed.has(id))return ' ch-disabled';
    return drag.target===id?' ch-drop':' ch-available';
  }
  return {drag,handlers,targetClass};
}

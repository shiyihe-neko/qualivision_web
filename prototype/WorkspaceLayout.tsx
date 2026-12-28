import React,{useEffect,useRef,useState} from 'react';
import {ChevronDown,ChevronRight,GripVertical,ArrowUp,ArrowDown,ArrowLeft,ArrowRight,RotateCcw} from 'lucide-react';
import {storagePrefix} from './site';
import './workspaceLayout.css';

import {defaultLayout,parseLayout,placePanel,resizePanel,panelNames as labels,type Panel,type Layout,type Column,type Drop,type ResizeKey} from './workspaceDock';
type Target=Drop & {left:number;top:number;width:number;height?:number};
type Drag={x:number;y:number;size:number;origin:Layout;moving?:Panel;target?:Target};

export function usePanelLayout(project:string,video:boolean,coding:boolean,stop:()=>void,visible=true){
  const key=storagePrefix+'workspace-dock:'+project;
  const [layout,set]=useState(()=>parseLayout((()=>{try{return localStorage.getItem(key)}catch{return null}})()));
  const [menu,options]=useState<Panel>();
  const [moving,move]=useState<Panel>();
  const [target,drop]=useState<Target>();
  const root=useRef<HTMLDivElement>(null);
  const drag=useRef<Drag>();
  const active=(id:Panel)=>id==='video'?video:id==='coding'?coding:true;
  const column=(id:Panel):Column=>layout.columns[0].includes(id)?0:1;
  const single=layout.columns.some(col=>!col.some(active));
  useEffect(()=>{if(!drag.current)try{localStorage.setItem(key,JSON.stringify(layout))}catch{}},[layout,key]);
  // Independent column heights without moving the video or resetting readers and drafts.
  React.useLayoutEffect(()=>{
    const grid=root.current;
    if(!grid)return;
    const measure=(node:HTMLElement)=>{
      const end='span '+Math.ceil(node.getBoundingClientRect().height+10);
      if(node.style.gridRowEnd!==end)node.style.gridRowEnd=end;
    };
    const observer=new ResizeObserver(items=>items.forEach(({target})=>measure(target as HTMLElement)));
    const refresh=()=>grid.querySelectorAll<HTMLElement>(':scope > [data-wp]').forEach(el=>{
      measure(el);observer.observe(el,{box:'border-box'});
    });
    const changes=new MutationObserver(refresh);
    refresh();changes.observe(grid,{childList:true});
    return ()=>{changes.disconnect();observer.disconnect()};
  },[video,coding,visible]);
  function show(id:Panel){
    set(l=>l.collapsed.includes(id)?{...l,collapsed:l.collapsed.filter(k=>k!==id)}:l);
  }
  function endDrag(cancel=false){
    const d=drag.current;
    if(!d)return;
    drag.current=undefined;move(undefined);drop(undefined);
    if(cancel)set(d.origin);
    else if(d.moving&&d.target)set(placePanel(d.origin,d.moving,d.target));
    else if(!d.moving)set(l=>({...l}));
  }
  useEffect(()=>{
    const cancel=(e:KeyboardEvent)=>{if(e.key==='Escape'){endDrag(true);options(undefined)}};
    const outside=(e:PointerEvent)=>{if(!(e.target as Element).closest('.wp-grip-wrap'))options(undefined)};
    window.addEventListener('keydown',cancel);window.addEventListener('pointerdown',outside);
    return ()=>{window.removeEventListener('keydown',cancel);window.removeEventListener('pointerdown',outside)};
  },[]);
  function locate(id:Panel,x:number,y:number):Target|undefined{
    const grid=root.current!,bounds=grid.getBoundingClientRect();
    if(x<bounds.left-10||x>bounds.right+10||y<bounds.top-24||y>bounds.bottom+32)return;
    const narrow=getComputedStyle(grid).display==='flex';
    const divider=narrow||single?bounds.left+bounds.width/2:grid.querySelector('.wp-side')!.getBoundingClientRect().left+8;
    const side:Column=x<divider?0:1;
    const items=layout.columns.flat().filter(k=>k!==id&&active(k)&&(narrow||column(k)===side));
    const rows=items.map(k=>({k,box:grid.querySelector('[data-wp="'+k+'"]')!.getBoundingClientRect()}));
    // The middle swaps panels. Top and bottom edges insert without displacing the other column.
    const hit=rows.find(({box})=>x>=box.left&&x<=box.right&&y>box.top+box.height*.25&&y<box.bottom-box.height*.25);
    if(hit&&!narrow&&!single){
      const {box,k}=hit;
      return {column:side,swap:k,left:box.left-bounds.left,top:box.top-bounds.top,width:box.width,height:box.height};
    }
    const next=rows.find(r=>y<r.box.top+r.box.height/2);
    const left=narrow||!side?bounds.left:divider+8;
    const right=narrow||side?bounds.right:divider-8;
    const top=next?next.box.top-5:(rows.at(-1)?.box.bottom??bounds.top)+4;
    return {column:narrow?column(next?.k??rows.at(-1)?.k??id):side,before:next?.k,left:left-bounds.left,top:top-bounds.top,width:right-left};
  }
  function handlers(id:Panel,grip=false){
    return {
      onPointerDown:(e:React.PointerEvent<HTMLElement>)=>{
        if(e.button!==0||drag.current||(!grip&&(e.target as Element).closest('button,select,input,label,a,summary,.wp-menu')))return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current={x:e.clientX,y:e.clientY,size:0,origin:layout};
      },
      onPointerMove:(e:React.PointerEvent<HTMLElement>)=>{
        const d=drag.current;
        if(!d||!e.currentTarget.hasPointerCapture(e.pointerId)||(!d.moving&&Math.hypot(e.clientX-d.x,e.clientY-d.y)<5))return;
        d.moving=id;move(id);options(undefined);
        const edge=e.clientY<36?-14:e.clientY>window.innerHeight-36?14:0;
        if(edge)window.scrollBy(0,edge);
        d.target=locate(id,e.clientX,e.clientY);drop(d.target);
      },
      onPointerUp:(e:React.PointerEvent<HTMLElement>)=>{
        if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
        if(grip&&!drag.current?.moving&&drag.current)options(menu===id?undefined:id);
        endDrag();
      },
      onPointerCancel:()=>endDrag(true),onLostPointerCapture:()=>endDrag(true)
    };
  }
  function grip(id:Panel){
    const label=labels[id],side=column(id),items=layout.columns[side].filter(active),index=items.indexOf(id);
    const place=(dest:Drop)=>{set(placePanel(layout,id,dest));options(undefined)};
    return <div className="wp-grip-wrap" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))options(undefined)}}>
      <button type="button" className="qv-icon-button wp-grip" title={'Drag '+label+' onto a panel to swap, or between panels to move. Click for layout options.'} aria-label={'Move '+label} aria-expanded={menu===id}
        {...handlers(id,true)} onClick={e=>{if(!e.detail)options(menu===id?undefined:id)}}><GripVertical size={15}/></button>
      {menu===id&&<div className="wp-menu">
        <button disabled={index===0} onClick={()=>place({column:side,before:items[index-1]})}><ArrowUp size={14}/>Move up</button>
        <button disabled={index===items.length-1} onClick={()=>place({column:side,before:items[index+2]})}><ArrowDown size={14}/>Move down</button>
        <button onClick={()=>place({column:side?0:1})}>{side?<ArrowLeft size={14}/>:<ArrowRight size={14}/>}Move {side?'left':'right'}</button>
        <button onClick={()=>{set(defaultLayout);options(undefined)}}><RotateCcw size={14}/>Reset layout</button>
      </div>}
    </div>
  }
  function fold(id:Panel){
    const folded=layout.collapsed.includes(id);
    return <button className="qv-icon-button wp-fold" title={(folded?'Expand ':'Collapse ')+labels[id]} aria-label={(folded?'Expand ':'Collapse ')+labels[id]} aria-expanded={!folded}
      onClick={()=>{if(id==='video'&&!folded)stop();if(folded)show(id);else set({...layout,collapsed:[...layout.collapsed,id]})}}>
      {folded?<ChevronRight size={16}/>:<ChevronDown size={16}/>}
    </button>;
  }
  function resize(target:Panel|'sidebar'|'notes'|{id:string;label:string}){
    const script=typeof target==='object';
    const id:ResizeKey=script?`script:${target.id}`:target;
    const side=target==='sidebar';
    const selector=script?'.wp-reader':target==='video'?'.qv-board-grid':target==='coding'?'.track-body':
      target==='notes'?'.ws-timed textarea':target==='text'?'.wp-reader':'#outcome-previews';
    const size=(el:HTMLElement)=>side?root.current!.getBoundingClientRect().right-el.getBoundingClientRect().right:
      el.parentElement!.querySelector(selector)?.getBoundingClientRect().height??200;
    const change=(v:number)=>{
      const width=root.current!.clientWidth;
      set(l=>resizePanel(l,id,v,width));
    };
    const label='Resize '+(side?'columns':script?target.label:labels[target==='notes'?'coding':target]);
    return <button className={'wp-resize '+(side?'wp-side':'')} aria-label={label} title={label+' · Drag to resize, double-click to reset'}
      onPointerDown={e=>{if(e.button!==0)return;e.currentTarget.setPointerCapture(e.pointerId);drag.current={x:e.clientX,y:e.clientY,origin:layout,size:size(e.currentTarget)}}}
      onPointerMove={e=>{const d=drag.current;if(d&&e.currentTarget.hasPointerCapture(e.pointerId))change(d.size+(side?d.x-e.clientX:e.clientY-d.y))}}
      onPointerUp={()=>endDrag()} onPointerCancel={()=>endDrag(true)} onLostPointerCapture={()=>endDrag(true)}
      onDoubleClick={()=>set(l=>resizePanel(l,id,undefined))}
      onKeyDown={e=>{
        if(e.key===(side?'ArrowLeft':'ArrowDown')||e.key===(side?'ArrowRight':'ArrowUp')){
          e.preventDefault();change(size(e.currentTarget)+(e.key==='ArrowDown'||e.key==='ArrowLeft'?24:-24));
        }
      }}/>;
  }
  const panel=(id:Panel)=>({'data-wp':id,'data-sized':layout.sizes[id]!==undefined,'data-folded':layout.collapsed.includes(id),'data-moving':moving===id,
    style:{order:layout.columns.flat().indexOf(id),gridColumn:single?'1 / -1':column(id)?3:1,'--wp-note-height':id==='coding'&&layout.sizes.notes?layout.sizes.notes+'px':undefined,'--wp-height':layout.sizes[id]?layout.sizes[id]+'px':undefined} as React.CSSProperties});
  const grid={ref:root,'data-single':single,'data-dragging':!!moving,
    style:{'--wp-side':layout.sizes.sidebar?layout.sizes.sidebar+'px':undefined} as React.CSSProperties};
  const marker=target&&<div className={'wp-drop'+(target.swap?' wp-swap':'')} style={{left:target.left,top:target.top,width:target.width,height:target.height}}>
    <span>{target.swap?'Swap with '+labels[target.swap]:moving&&'Move '+labels[moving]+' here'}</span>
  </div>;
  const scriptHeight=(id:string)=>layout.sizes[`script:${id}`];
  return {panel,grip,fold,resize,scriptHeight,show,grid,marker,header:handlers};
}
export type Panels=ReturnType<typeof usePanelLayout>;

import React from 'react';
import {BookOpen, ChevronDown, ChevronRight, GitBranch, Layers, RotateCcw, GripVertical} from 'lucide-react';
import type {Code,Study} from './model';
import {moveCodes} from './hierarchyEdits';
import {useHierarchyDrag} from './useHierarchyDrag';
import {bookOf,codeHierarchy} from './codeGroups';
import './codeHierarchy.css';

type Props={study:Study;undoCode?:Code;commit:(next:Study,undoCode?:Code)=>void;codes:Code[]; selected:Code; pick:(code:Code)=>void; edit:()=>void};

export default function CodeHierarchy({study,undoCode,commit,codes,selected,pick,edit}:Props){
  const canvas=React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(()=>{
    const box=canvas.current;
    const target=box?.querySelector('.ch-node.selected');
    if(!box||!target)return;
    const bounds=box.getBoundingClientRect(),node=target.getBoundingClientRect();
    if(node.left<bounds.left||node.right>bounds.right)box.scrollLeft+=node.left-bounds.left-(box.clientWidth-node.width)/2;
    if(node.top<bounds.top||node.bottom>bounds.bottom)box.scrollTop+=node.top-bounds.top-(box.clientHeight-node.height)/2;
  },[selected.id,selected.parentId]);
  const [folded,fold]=React.useState(new Set<string>());
  const byId=new Map(codes.map(c=>[c.id,c]));
  function move(code:Code,parentId?:string,undo=false){
    const next=moveCodes(study,new Map([[code.id,parentId]]),undo);
    if(next===study)return;
    const previous=code.parentId?byId.get(code.parentId):undefined;
    commit(next,undo||previous?.archived||previous?.deletedAt?undefined:code);
    pick(next.codes.find(c=>c.id===code.id)!);
    if(parentId)fold(old=>{const next=new Set(old);next.delete(parentId);return next});
  }
  const {drag,handlers,targetClass}=useHierarchyDrag(study,canvas,move);
  const ancestors=new Set<string>();
  let parent=selected.parentId;
  while(parent&&!ancestors.has(parent)){
    ancestors.add(parent);
    parent=byId.get(parent)?.parentId;
  }
  // Preserve archived ancestors so an active child never appears at the wrong level.
  const shown=new Set<string>();
  for(const c of codes)if(!c.archived||c.id===selected.id){
    let node:Code|undefined=c;
    while(node&&!shown.has(node.id)){
      shown.add(node.id);
      node=node.parentId?byId.get(node.parentId):undefined;
    }
  }
  const visible=codes.filter(c=>shown.has(c.id));
  const {roots,children}=codeHierarchy(visible);
  const summaries=visible.filter(c=>c.synthesizedFrom?.length);
  const label=(c:Code)=><>
    <i className={c.textOnly||c.synthesizedFrom?'tag':c.kind} style={{background:c.color}}/>
    <span>{c.label}{c.archived&&<small>{c.deletedAt?'Deleted':'Archived'}</small>}</span>
  </>;
  function branch(c:Code):React.ReactNode{
    const nested=children.get(c.id);
    const current=c.id===selected.id;
    const open=!folded.has(c.id)||ancestors.has(c.id);
    return <li key={c.id} className={current||ancestors.has(c.id)?'on-path':''}>
      <div data-ch-target={c.id} className={'ch-node'+(current?' selected':'')+targetClass(c.id)}>
        <button {...handlers(c)} aria-pressed={current} title={c.definition||c.label} onClick={()=>pick(c)}>{label(c)}</button>
        {nested&&<button className="ch-toggle" aria-expanded={open} aria-label={(open?'Collapse ':'Expand ')+c.label} onClick={()=>{
          const next=new Set(folded);
          if(open){
            if(ancestors.has(c.id))pick(c);
            next.add(c.id);
          }else next.delete(c.id);
          fold(next);
        }}>{open?<ChevronDown size={14}/>:<ChevronRight size={14}/>}</button>}
      </div>
      {nested&&open&&<ul>{nested.map(branch)}</ul>}
    </li>;
  }
  return <section className="ch-panel" aria-label="Code hierarchy">
    <div className="ch-tools">
      <div className="ch-hint">
        <GripVertical size={14}/><span>Drag onto a code to nest, or onto the book for top level.</span>
        {drag&&<div data-ch-target="" className={'ch-top'+targetClass('')}><BookOpen size={14}/>Top level</div>}
      </div>
      {undoCode&&<button className="qv-text-button" title={'Undo move · '+undoCode.label} onClick={()=>move(undoCode,undoCode.parentId,true)}><RotateCcw size={14}/>Undo move</button>}
      {!!folded.size&&<button className="qv-text-button" onClick={()=>fold(new Set())}>Expand all</button>}
      {codes.some(c=>!c.archived&&!c.synthesizedFrom)&&<button className="qv-text-button" onClick={edit}><GitBranch size={15}/>Edit hierarchy</button>}
    </div>
    <div ref={canvas} className="ch-canvas">
      <div className="ch-map">
        <div data-ch-target="" className={'ch-book'+targetClass('')}><BookOpen size={16}/>{bookOf(selected)}</div>
        <ul>{roots.map(branch)}</ul>
      </div>
    </div>
    {drag&&<div aria-hidden="true" className="ch-floating" style={{left:Math.max(4,Math.min(drag.x+15,window.innerWidth-216)),top:drag.y>window.innerHeight-70?drag.y-54:drag.y+16}}>
      <i style={{background:drag.source.color}}/><span>{drag.source.label}</span>
    </div>}
    {!!summaries.length&&<div className="ch-summaries">
      <h3><Layers size={15}/>Summary codes</h3>
      {summaries.map(c=><div key={c.id}>
        <button onClick={()=>pick(c)} aria-pressed={c.id===selected.id}>{label(c)}</button>
        <span>includes</span>
        {c.synthesizedFrom!.map(id=>byId.get(id)).map(source=>source&&
          <button key={source.id} onClick={()=>pick(source)} aria-pressed={source.id===selected.id}>{label(source)}</button>)}
      </div>)}
    </div>}
  </section>;
}

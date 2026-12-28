import React from 'react';
import type {Code,Study} from './model';
import {streamKey} from './codeGroups';

// Keep subcodes under their direct parent, with alternatives on the same line as their source.
export function CodeTree({study,codes,render}:{study:Study;codes:Code[];render:(c:Code)=>React.ReactNode}){
  const lookup=new Map(study.codes.map(c=>[c.id,c]));
  const visible=new Set(codes.map(c=>c.id));
  const under=new Map<string,Code[]>(),peers=new Map<string,Code[]>();
  const roots:Code[]=[];
  for(const c of codes){
    const parent=lookup.get(c.variantOf?.id??c.parentId??'');
    if(!parent||!visible.has(parent.id)||streamKey(c)!==streamKey(parent)){roots.push(c);continue}
    const map=c.variantOf?peers:under;
    map.set(parent.id,[...map.get(parent.id)??[],c]);
  }
  function row(c:Code,seen=new Set<string>()):React.ReactNode{
    if(seen.has(c.id))return null;
    const next=new Set(seen).add(c.id);
    const related=peers.get(c.id)??[];
    const children=under.get(c.id)??[];
    const parent=lookup.get(c.variantOf?.id??c.parentId??'');
    return <div key={c.id} className={'ct-node'+(children.length?' ct-parent':'')}>
      <div className={'ct-line'+(related.length?' ct-pair':'')}>
        {parent&&!visible.has(parent.id)&&<small>{c.variantOf?'Alternative to':'Under'} {parent.label}</small>}
        {render(c)}
        {related.map(peer=><React.Fragment key={peer.id}><span className="ct-or" title={'Alternative to '+c.label}>or</span>{row(peer,next)}</React.Fragment>)}
      </div>
      {!!children.length&&<div className="ct-children" role="group" aria-label={'Subcodes of '+c.label}>
        {children.map(child=>row(child,next))}
      </div>}
    </div>
  }
  const branches=roots.filter(c=>under.has(c.id));
  const leaves=roots.filter(c=>!under.has(c.id));
  return <div className="ct-tree">
    {branches.map(c=>row(c))}
    {!!leaves.length&&<div className="ct-leaves">{leaves.map(c=>row(c))}</div>}
  </div>
}

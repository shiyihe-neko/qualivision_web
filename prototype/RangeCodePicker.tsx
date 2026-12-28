import React,{useLayoutEffect,useRef,useState} from 'react';
import {Search,X} from 'lucide-react';
import {clock,type Code} from './model';
import {bookOf} from './codeGroups';
import type {ClipWindow} from './evidencePlayback';
import {matchingCodes} from './rangeTools';

export function RangeCodePicker({codes,range,live,apply,close,used}:{codes:Code[];range:ClipWindow;live:boolean;apply:(c:Code)=>void;close:()=>void;used:(code:Code)=>boolean}){
  const [query,setQuery]=useState('');
  const dialog=useRef<HTMLDialogElement>(null);
  const filtered=matchingCodes(codes,query,live);
  const choose=(c:Code)=>{close();apply(c)};
  useLayoutEffect(()=>{
    const node=dialog.current!;node.showModal();node.querySelector('input')?.focus();return ()=>node.close();
  },[]);
  return <dialog ref={dialog} aria-label="Choose code" className="rt-picker" onCancel={e=>{e.stopPropagation();e.preventDefault();close()}}>
    <div className="ce-title"><h2>{live?'Choose code':'Code entire range · '+clock(range.start)+'–'+clock(range.end)}</h2>
      <button className="qv-icon-button" aria-label="Close picker" onClick={close}><X size={16}/></button>
    </div>
    <label><Search size={16}/><input placeholder="Search codes, codebooks or definitions" aria-label="Search codes" autoFocus value={query} onChange={e=>setQuery(e.target.value)}
      onKeyDown={e=>{
        if(e.key==='Enter'&&!e.nativeEvent.isComposing){
          e.preventDefault();e.stopPropagation();
          const c=filtered.find(c=>!used(c));if(c)choose(c);
        }
        if(e.key==='ArrowDown'){e.preventDefault();dialog.current?.querySelector<HTMLButtonElement>('.rt-results button:enabled')?.focus()}
      }}/></label>
    <div className="rt-results" onKeyDown={e=>{
      if(!['ArrowDown','ArrowUp'].includes(e.key))return;
      e.preventDefault();
      const options=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'));
      const index=options.indexOf(e.target as HTMLButtonElement)+(e.key==='ArrowDown'?1:-1);
      if(index<0)dialog.current?.querySelector('input')?.focus();else options[index]?.focus();
    }}>
      {filtered.map(c=><button key={c.id} disabled={used(c)} onClick={()=>choose(c)}>
        <i className={c.kind==='point'?'point':''} style={{background:c.color}}/>
        <span><strong>{c.label}</strong>{c.definition&&<small>{c.definition}</small>}</span>
        <span>{used(c)?'Applied':bookOf(c)}</span>
      </button>)}
      {!filtered.length&&<p>{query?'No matching codes.':live?'Add a code to start.':'Add a duration code to tag a range. Point codes mark one instant.'}</p>}
    </div>
  </dialog>;
}

import React,{useState} from 'react';
import type {Assignment,Study,Code,Recording} from './model';
import type {Lane} from './codeGroups';
import {candidates,addClipCode,withChoice,swapChoice} from './clipChoices';
import {clipRange,sourceKey} from './clipEditing';
import {useDraftWarning} from './libraryStorage';
import {ArrowUpDown,Plus,X} from 'lucide-react';
import Help from './Help';
import './clipChoices.css';

type ChoiceProps={study:Study;tag:Assignment;save:(s:Study,tag:Assignment)=>void};
function Dot({code}:{code:Code}){return <i style={{background:code.color}}/>}

export function ClipChoice({study,tag,save}:ChoiceProps){
  const [creating,setCreating]=useState(false);
  const [editing,setEditing]=useState(false);
  const [name,setName]=useState('');
  const [error,setError]=useState('');
  const current=study.codes.find(c=>c.id===tag.codeId)!;
  const saved=study.codes.find(c=>c.id===tag.alternative?.codeId);
  const options=candidates(study,tag);
  useDraftWarning(creating&&!!name.trim());
  function update(action:'pick'|'swap'|'create',id?:string){
    try{
      const result=action==='create'?addClipCode(study,current,name):undefined;
      const base=result?.study??study;
      save(base,action==='swap'?swapChoice(study,tag):withChoice(base,tag,result?.code.id??id));
      setError('');setEditing(false);setCreating(false);setName('');
    }catch(e){setError((e as Error).message)}
  }
  return <div className="ct-choices">
    <strong>This clip</strong>
    <Help label="This clip">The upper color is primary and counts in Analysis. The lower color is another possible reading for this clip only. Swapping them leaves every other clip unchanged. Choose a code with the same timing type in this codebook.</Help>
    <span className="cc-chip"><Dot code={current}/>Primary · {current.label}</span>
    {saved&&<><span className="cc-chip"><Dot code={saved}/>Alternative · {saved.label}</span>
      <button className="qv-button" aria-label={'Make '+saved.label+' primary'} title={'Make '+saved.label+' primary'} onClick={()=>update('swap')}><ArrowUpDown size={14}/>Swap</button></>}
    <button className="qv-text-button" aria-expanded={editing} onClick={()=>{setEditing(!editing);setCreating(false);setError('')}}>
      {!saved&&!editing&&<Plus size={14}/>}{editing?'Cancel':saved?'Change alternative':'Add alternative'}</button>
    {saved&&<button className="qv-text-button ct-remove" onClick={()=>update('pick')}>Remove alternative</button>}
    {editing&&<div className="ct-picks">
      {options.map(c=><button key={c.id} className="cc-chip" aria-label={'Use '+c.label+' as alternative'} aria-pressed={saved?.id===c.id}
        title={c.definition||c.label} onClick={()=>update('pick',c.id)}><Dot code={c}/>{c.label}</button>)}
      {!creating?<button className="qv-text-button" onClick={()=>setCreating(true)}><Plus size={13}/>New code</button>:
        <form onSubmit={e=>{e.preventDefault();update('create')}}>
          <input aria-label="New code name" autoFocus placeholder="Code name" value={name} onChange={e=>setName(e.target.value)}/>
          <button type="submit" className="qv-button qv-primary" disabled={!name.trim()}>Add &amp; use here</button>
          <button type="button" className="qv-icon-button" aria-label="Cancel new code" onClick={()=>{setName('');setCreating(false);setError('')}}><X size={14}/></button>
        </form>}
    </div>}
    {error&&<small role="alert">{error}</small>}
  </div>
}

// Both colors occupy the same horizontal interval and the same packed lane.
export const pairFill=(code:Code,other?:Code)=>other?
  'linear-gradient(to bottom,'+code.color+' 0 46%,white 46% 54%,'+other.color+' 54% 100%)':code.color;
export function ChoiceKey(){
  return <span className="ct-key"><i aria-hidden="true"/>Top · Primary <span>Bottom · Alternative</span></span>
}
export function ReadingTracks({row,options,start,end,time,recordings,select,selected,seek}:{
  row:Lane;options:Map<string,Code>;start:number;end:number;time:number;recordings:Recording[];
  select:(id:string,t:number)=>void;selected:string;seek:(t:number)=>void
}){
  const width=Math.max(.001,end-start);
  const pct=(t:number)=>(t-start)*100/width+'%';
  return <div className="ct-expanded">
    {['Primary','Alternative'].map((title,side)=><div className="track-line" key={title}>
      <div className="track-name">{title}</div>
      <div className="track-strip" style={{height:row.height*18+10}} onClick={e=>{const r=e.currentTarget.getBoundingClientRect();seek(start+(e.clientX-r.left)*width/r.width)}}>
        {row.marks.map(({clip,code,lane,assignmentId:id})=>{
          const alt=options.get(id),shown=side&&alt?alt:code;
          const hint=title+' · '+shown.label+' · '+clipRange(clip)+' · '+sourceKey(recordings,clip)+(alt?'':' · Unchanged');
          return <button key={id} title={hint} aria-label={hint} aria-pressed={selected===id}
            className={(clip.end===undefined?'track-point':'track-bar')+(alt?' ct-difference':'')}
            style={{background:shown.color,top:7+lane*18,left:pct(clip.start),width:clip.end===undefined?7:(clip.end-clip.start)*100/width+'%'}}
            onClick={e=>{e.stopPropagation();select(id,clip.start)}}/>;
        })}
        <i className="qv-playhead" style={{left:pct(time)}}/>
      </div>
    </div>)}
  </div>
}

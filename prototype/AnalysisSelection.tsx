import {participantLabel,taskLabel} from './model';
import React,{useEffect,useId,useRef,useState} from 'react';
import {ChevronDown,ListChecks,Search,Users} from 'lucide-react';
import {runCounts} from './comparison';
import type {Row,Study} from './model';

type Axis='participant'|'task';
type Props={
  study:Study; candidateRows?:Row[]; participantIds:string[]; taskNames:string[];
  setParticipants:(ids:string[])=>void; setTasks:(names:string[])=>void;
  conditionFilter?:React.ReactNode;children:React.ReactNode;
};

export function AnalysisSelection({study,candidateRows,participantIds,taskNames,setParticipants,setTasks,conditionFilter,children}:Props){
  const [open,setOpen]=useState<Axis>();
  const [search,setSearch]=useState('');
  const root=useRef<HTMLDivElement>(null);
  const panel=useId();
  useEffect(()=>{
    if(!open)return;
    const outside=(e:Event)=>{if(!root.current?.contains(e.target as Node))setOpen(undefined)};
    document.addEventListener('pointerdown',outside);
    document.addEventListener('focusin',outside);
    return ()=>{
      document.removeEventListener('pointerdown',outside);
      document.removeEventListener('focusin',outside);
    };
  },[open]);
  const person=open==='participant';
  const selected=person?participantIds:taskNames;
  const change=person?setParticipants:setTasks;
  const noun=person?'participants':'tasks';
  const options=!open?[]:person?study.participants.map(p=>({id:p.id,label:participantLabel(study,p.id)}))
    .sort((a,b)=>a.id.localeCompare(b.id,undefined,{numeric:true})):
    [...new Set(study.observations.map(o=>o.task))].map(id=>({id,label:taskLabel(study,id)}));
  const counts=open&&candidateRows?runCounts(candidateRows,open,participantIds,taskNames):undefined;
  const matches=options.filter(x=>(x.label+' '+x.id).toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  function finish(){
    root.current?.querySelector<HTMLButtonElement>('button[aria-expanded="true"]')?.focus();
    setOpen(undefined);
  }
  function picker(axis:Axis,values:string[]){
    const people=axis==='participant',Icon=people?Users:ListChecks,label=people?'participants':'tasks';
    const names=people?values.map(id=>participantLabel(study,id)):values.map(t=>taskLabel(study,t));
    const text=values.length>2?values.length+' '+label:names.join(', ')||'All '+label;
    return <button className="qa-picker" aria-label={'Filter '+label+' · '+text} aria-expanded={open===axis}
      aria-controls={open===axis?panel:undefined} data-filtered={!!values.length} title={values.join(', ')||text}
      onClick={()=>{setSearch('');setOpen(open===axis?undefined:axis)}}>
      <Icon size={15}/><span>{text}</span><ChevronDown size={14}/>
    </button>;
  }
  return <div className="qa-selection">
    <div ref={root} className="qa-pickers" onKeyDown={e=>{if(open&&e.key==='Escape'){e.preventDefault();finish()}}}>
      {picker('participant',participantIds)}
      {conditionFilter}
      {picker('task',taskNames)}
      {open&&<div id={panel} key={open} role="group" aria-label={'Select '+noun} className="qa-pick-panel">
        <div>
          {options.length>6&&<label><Search size={14}/><input autoFocus type="search" aria-label={'Find '+noun}
            placeholder={'Find '+noun} value={search} onChange={e=>setSearch(e.target.value)}/></label>}
          <button className="qv-text-button" onClick={()=>{change([]);setSearch('')}} aria-pressed={!selected.length}>All {noun}</button>
          <span>{selected.length?selected.length+' selected':'No restriction'}</span>
          {counts&&<span>Counts show eligible task runs</span>}
          <button className="qv-button" onClick={finish}>Done</button>
        </div>
        <div className="qa-pick-list">
          {matches.map(({id,label})=><label key={id}>
            <input type="checkbox" checked={selected.includes(id)} onChange={e=>change(e.target.checked?[...selected,id]:selected.filter(x=>x!==id))}/>
            <span>{label}</span>
            {counts&&<small data-empty={!counts.has(id)}>{counts.has(id)?counts.get(id)+(counts.get(id)===1?' run':' runs'):'No runs'}</small>}
          </label>)}
          {!matches.length&&<span>No matching {noun}.</span>}
        </div>
      </div>}
    </div>
    {children}
  </div>;
}

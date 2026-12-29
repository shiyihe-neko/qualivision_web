import React,{useLayoutEffect,useRef,useState} from 'react';
import {ArrowDown,ArrowUp,Check,ChevronRight,GitBranch,Search,X} from 'lucide-react';
import {chartCodes} from './codeGroups';
import {clipRange,sourceKey} from './clipEditing';
import {conditionTask} from './taskContext';
import {repeatedTasks,repeatLabel,taskCount} from './taskRepetitions';
import type {Study} from './model';
import {arrangeCoding,inParticipantOrder,selectedSides,type Arrangement,type CodingItem,type CodingPerson,type Track} from './streamArrangement';
import Help from './Help';
import './codingStreams.css';

type Props={study:Study;book:string;people:CodingPerson[];track?:Track;value:Arrangement;apply:(v:Arrangement)=>void};
const personCount=(n:number)=>n+(n===1?' participant':' participants');
const optionNames=(items:CodingItem[],track?:Track)=>track?.pair.labels??Array.from({length:Math.max(...items.map(x=>x.options.length))},
  (_,i)=>!i?'Primary':i===1?'Alternative':'Alternative '+i);
const uniform=(items:CodingItem[],sides:Map<string,number>)=>{
  const side=sides.get(items[0]?.id);
  return items.every(i=>sides.get(i.id)===side)?side:undefined;
};

export function CodingStreams(props:Props){
  const [editing,edit]=useState(false);
  const {study,people,track,value}=props;
  if(!people.length)return null;
  const items=people.flatMap(p=>p.items);
  const sides=selectedSides(people,value,track),side=uniform(items,sides);
  const labels=optionNames(items,track);
  const summary=side===undefined?'Mixed':labels[side];
  const singleCode=!track&&items.length===1&&side!==undefined&&study.codes.find(c=>c.id===items[0].options[side].marks[0].tag.codeId);
  return <>
    <button type="button" className="qv-button cs-trigger" aria-haspopup="dialog" onClick={()=>edit(true)}>
      <GitBranch size={14}/>{track?'Coding tracks':'Coding choices'}<b>{summary}{singleCode&&' · '+singleCode.label}</b><ChevronRight size={14}/>
    </button>
    {editing&&<Manager {...props} labels={labels} initial={sides} close={()=>edit(false)}/>}
  </>;
}

function Manager({people,labels,initial,track,study,book,value,apply,close}:Props&{
  labels:string[];initial:Map<string,number>;close:()=>void
}){
  const dialog=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{const el=dialog.current!;el.showModal();el.querySelector<HTMLElement>('h2')?.focus();return ()=>el.close()},[]);
  const [sides,setSides]=useState(initial),[order,setOrder]=useState(value.order);
  const [search,find]=useState('');
  const [expanded,setExpanded]=useState(new Set<string>());
  const names=new Map(chartCodes(study.codes).map(c=>[c.id,c]));
  const sessions=new Map(study.sessions.map(s=>[s.id,s]));
  const repeats=repeatedTasks(study.observations);
  const taskName=(row:CodingItem)=>[conditionTask(row.task,study),repeatLabel(repeats,row.task.id)].filter(Boolean).join(' · ');
  const ordered=inParticipantOrder(people,order,p=>p.id);
  const shown=ordered.filter(p=>p.name.toLowerCase().includes(search.trim().toLowerCase()));
  const items=shown.flatMap(p=>p.items);
  const totalBySide=labels.map((_,i)=>items.filter(row=>sides.get(row.id)===i).length);
  function choose(rows:CodingItem[],side:number){
    const next=new Map(sides);
    for(const r of rows)if(r.options[side])next.set(r.id,side);
    setSides(next);
  }
  function move(index:number,offset:number){
    const ids=ordered.map(p=>p.id),other=index+offset;
    [ids[index],ids[other]]=[ids[other],ids[index]];
    const visible=new Set(ids);
    const slots=[...order,...ids.filter(id=>!order.includes(id))];
    let at=0;
    setOrder(slots.map(id=>visible.has(id)?ids[at++]:id));
  }
  function bulk(rows:CodingItem[],owner:string){
    const selected=uniform(rows,sides);
    return <div className="cs-buttons" role="group" aria-label={'Choose for '+owner}>
      {labels.map((label,i)=>rows.every(r=>r.options[i])&&<button key={i} type="button" aria-pressed={selected===i}
        onClick={()=>choose(rows,i)}>{label}</button>)}
    </div>;
  }
  function option(row:CodingItem,i:number){
    const marks=row.options[i].marks;
    const mark=marks[0],code=mark&&names.get(mark.tag.codeId);
    const recordings=sessions.get(row.task.sessionId)?.recordings??[];
    const active=sides.get(row.id)===i;
    const duration=row.task.end-row.task.start;
    const markHint=track?marks.map(m=>(names.get(m.tag.codeId)?.label??'')+' · '+clipRange(m.clip)).join('\n'):undefined;
    return <button type="button" key={i} aria-pressed={active} className="cs-option" title={markHint} onClick={()=>choose([row],i)}>
      <span className="cs-check">{active&&<Check size={12}/>}</span>
      <span className="cs-detail"><span>{labels[i]}</span>
        {track?<><strong>{marks.length} {marks.length===1?'mark':'marks'}</strong>
          {duration>0&&<span className="cs-strip" aria-hidden="true">{marks.map(({tag,clip})=>
            <i key={tag.id} style={{background:names.get(tag.codeId)?.color,left:(clip.start-row.task.start)/duration*100+'%',
              width:((clip.end??clip.start)-clip.start)/duration*100+'%'}}/>)}</span>}</>:<>
          <strong><i style={{background:code?.color}}/>{code?.label}</strong>
          <small>{clipRange(mark.clip)}{recordings.length>1?' · '+sourceKey(recordings,mark.clip):''}</small>
        </>}
      </span>
    </button>;
  }
  return <dialog ref={dialog} className="cs-modal" aria-labelledby="cs-heading" onCancel={close}>
    <form onSubmit={e=>{e.preventDefault();apply(arrangeCoding(people,{...value,order},sides,track));close()}}>
      <header>
        <div><h2 tabIndex={-1} id="cs-heading">{track?'Choose coding tracks':'Choose which coding to use'}</h2>
          <Help label="Coding choices">{track?'Choose one saved track for each reviewed task.':'Choose one mark per clip. Primary is the default in Workspace. Independent marks always count.'} This only changes the analysis.{people.length>1&&' The arrows change the order in Code timeline.'}</Help>
        </div>
        <button type="button" className="qv-icon-button" aria-label="Close coding choices" onClick={close}><X size={18}/></button>
      </header>
      <div className="cs-sub">{book} · {personCount(people.length)} · {taskCount(new Set(people.flatMap(p=>p.items.map(r=>r.task.id))).size)}</div>
      {people.length>1&&<div className="cs-tools">
        <label><Search size={15}/><input type="search" aria-label="Find participant" placeholder="Find participant" value={search} onChange={e=>find(e.target.value)}/></label>
        {!!items.length&&<div>{search.trim()?'Apply to shown':'Apply to all'}{bulk(items,'all shown participants')}</div>}
      </div>}
      <div className="cs-list">
        {!shown.length&&<p>No matching participants</p>}
        {shown.map((p,index)=>{
          const multiple=p.items.length>1;
          const open=!multiple||people.length===1||expanded.has(p.id);
          const count=new Set(p.items.map(r=>r.task.id)).size;
          return <section key={p.id} className="cs-person" aria-label={p.name}>
            <div className="cs-person-head">
              {people.length>1&&!search.trim()&&<div className="cs-order">
                <button type="button" aria-label={'Move '+p.name+' up'} disabled={!index} onClick={()=>move(index,-1)}><ArrowUp size={14}/></button>
                <button type="button" aria-label={'Move '+p.name+' down'} disabled={index===ordered.length-1} onClick={()=>move(index,1)}><ArrowDown size={14}/></button>
              </div>}
              {multiple&&people.length>1?<button type="button" aria-expanded={open} className="cs-expand" onClick={()=>{
                const next=new Set(expanded);if(open)next.delete(p.id);else next.add(p.id);setExpanded(next);
              }}><ChevronRight size={15}/>{p.name}</button>:<strong>{p.name}</strong>}
              <span>{multiple?taskCount(count)+(track?'':' · '+p.items.length+' choices'):taskName(p.items[0])}</span>
              {multiple&&<div className="cs-person-choice">{uniform(p.items,sides)===undefined&&<span>Mixed</span>}{bulk(p.items,p.name)}</div>}
            </div>
            {open&&p.items.map((row,j)=><div className="cs-item" key={row.id}>
              {multiple&&<span>{taskName(row)}{!track&&count<p.items.length?' · #'+(j+1):''}</span>}
              <div className="cs-options" role="group" aria-label={p.name+' · '+taskName(row)}>{row.options.map((_,i)=>option(row,i))}</div>
            </div>)}
          </section>
        })}
      </div>
      <footer>
        {items.length>1&&<span className="cs-counts" role="status">{labels.map((l,i)=>l+' '+totalBySide[i]).join(' · ')}</span>}
        {order.length>0&&<button type="button" className="qv-text-button" onClick={()=>setOrder([])}>Reset order</button>}
        <div><button type="button" className="qv-button" onClick={close}>Cancel</button>
        <button className="qv-button qv-primary" type="submit">Apply to analysis</button></div>
      </footer>
    </form>
  </dialog>;
}

import {taskPattern} from './taskNaming';
import React,{useMemo,useState} from 'react';
import {Copy,X} from 'lucide-react';
import {alias,taskLabel,type DisplayNames,type Material,type Study} from './model';
import {participantMaterials} from './materials';
import {originalFilename} from './recordingEvidence';
import {suggestedFileName,similarFileNames} from './fileNaming';
import {namingPreview,participantSuggestions,sequenceName,suggestedTask,withAliases} from './stagedNames';
import {unique,type Batch} from './assignment';
import type {SessionItem} from './sessionImport';
import './nameEditor.css';

type Kind=keyof DisplayNames;
type Props={study:Study;batch?:Batch;existing?:SessionItem[];initial:Kind;focus?:string;taskFocus?:string;
  close:()=>void;save:(names:DisplayNames)=>void};
type Row={id:string;original:string;current:string;suggestion:string;file?:Material};
const titles={participants:'Participants',tasks:'Tasks',files:'Files'};
const kinds:Kind[]=['files','participants','tasks'];
const empty:SessionItem[]=[];

export default function NameEditor({study,batch,existing=empty,initial,focus,taskFocus,close,save}:Props){
  const data=useMemo(()=>batch?namingPreview(study,batch,existing):{
    study,files:study.participants.flatMap(p=>participantMaterials(study,p.id)),participants:study.participants.map(p=>p.id),tasks:unique(study.observations.map(o=>o.task))
  },[study,batch,existing]);
  const [kind,setKind]=useState(initial);
  const [draft,setDraft]=useState<DisplayNames>(batch?.names??{});
  const [automatic,setAutomatic]=useState(new Set<string>());
  const [error,setError]=useState('');
  const [active,setActive]=useState(focus??'');
  const model=useMemo(()=>withAliases(data.study,draft),[data,draft.participants,draft.tasks]);
  const rows=useMemo(()=>{
    const tasks=unique([...study.observations.map(o=>o.task),...data.tasks]);
    const suggestions=participantSuggestions(data.study.participants);
    const participants=data.participants.map(id=>{
      const index=data.study.participants.findIndex(p=>p.id===id);
      return {id,original:id,current:data.study.participants[index].name,suggestion:suggestions[index]};
    });
    const files=data.files.map(file=>({id:file.id,original:originalFilename(file),current:file.label,
      suggestion:suggestedFileName(model,file),file}));
    // Several submissions of the same kind can belong to one task.
    const counts=new Map<string,number>();
    for(const row of files)counts.set(row.suggestion,(counts.get(row.suggestion)??0)+1);
    const serial=new Map<string,number>();
    for(const row of files)if(counts.get(row.suggestion)!>1){
      const i=(serial.get(row.suggestion)??0)+1;serial.set(row.suggestion,i);row.suggestion+=' · '+i;
    }
    return {files,participants,tasks:data.tasks.map(id=>({id,original:id,current:taskLabel(study,id),
      suggestion:alias(study.taskAliases,id)||suggestedTask(id,tasks.indexOf(id))}))};
  },[data,model,study]);
  const list:Row[]=rows[kind];
  const priority=(r:Row)=>kind===initial?r.id===focus:kind==='tasks'?r.id===taskFocus:initial==='participants'&&r.file?.participantId===focus;
  const ordered=[...list.filter(priority),...list.filter(r=>!priority(r))];
  const chosen=(id:string)=>alias(draft[kind],id)!==undefined;
  const value=(row:Row)=>kind==='files'&&automatic.has(row.id)?row.suggestion:alias(draft[kind],row.id)??row.suggestion;
  const selected=list.filter(r=>chosen(r.id)).length;
  const target=list.find(r=>r.id===active)??ordered[0];
  const input=target?value(target):'';
  const matches=useMemo(()=>{
    if(!target||!input.trim())return [];
    if(target.file){
      return similarFileNames(model,target.file,input,data.files).map(m=>({id:m.file.id,name:m.name}));
    }
    const from=list.indexOf(target);
    return list.flatMap((r,i)=>{
      const name=input===target.suggestion?r.suggestion:
        (kind==='tasks'&&taskPattern(input,target.original,r.original))||sequenceName(input,from,i);
      return r!==target&&name&&name!==r.current?[{id:r.id,name}]:[];
    });
  },[target,input,model,data,list,kind]);
  function edit(changes:{id:string;name?:string}[],auto=false){
    setError('');
    const group=Object.assign(Object.create(null),draft[kind]),dynamic=new Set(automatic);
    for(const {id,name} of changes){
      if(name===undefined)delete group[id];else group[id]=name;
      if(kind==='files'){
        if(auto&&name!==undefined)dynamic.add(id);else dynamic.delete(id);
      }
    }
    setDraft({...draft,[kind]:group});setAutomatic(dynamic);
  }
  const plan:DisplayNames={};
  let count=0,invalid=false;
  for(const k of kinds){
    const entries=rows[k].flatMap(row=>{
      const name=(k==='files'&&automatic.has(row.id)?row.suggestion:alias(draft[k],row.id))?.trim();
      if(name===undefined||name===row.current)return [];
      if(!name||name.length>140)invalid=true;
      count++;return [[row.id,name]];
    });
    if(entries.length)plan[k]=Object.fromEntries(entries);
  }
  const all=selected===list.length;
  const custom=!!target&&target.suggestion!==input;
  const byId=new Map(list.map(r=>[r.id,r]));
  const related=matches.filter(m=>{
    const row=byId.get(m.id)!;
    return !chosen(m.id)||(value(row)===row.suggestion&&value(row)!==m.name);
  });
  const tabs:Kind[]=initial==='participants'?['participants','tasks','files']:kinds;
  const selectAll=()=>edit(list.filter(r=>!chosen(r.id)).map(r=>({id:r.id,name:r.suggestion})),true);
  return <div className="qv-modal-backdrop"><section className="qv-modal name-editor" role="dialog" aria-modal="true" aria-label="Display names"
    onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();close()}}}>
    <button className="qv-modal-close" aria-label="Close names" onClick={close}><X size={18}/></button>
    <h2>{batch?'Suggested names':'Display names'}</h2>
    <div className="name-tabs switcher">{tabs.filter(k=>rows[k].length).map(k=>
      <button key={k} aria-pressed={kind===k} onClick={()=>{setKind(k);setActive('')}}>{titles[k]}{plan[k]&&<small>{Object.keys(plan[k]!).length}</small>}</button>)}</div>
    <div className="name-table" key={kind}>
      <div className="name-line name-heading">
        <input type="checkbox" aria-label={'Select all '+titles[kind].toLowerCase()} checked={all}
          ref={el=>{if(el)el.indeterminate=selected>0&&!all}}
          onChange={()=>all?edit(list.map(r=>({id:r.id}))):selectAll()}/>
        <span>{kind==='files'?'Original file':kind==='tasks'?'Original task':'Participant ID'}</span>
        <span>Suggested display name</span>
      </div>
      {ordered.map(r=><div key={r.id} className="name-line" data-selected={chosen(r.id)} data-active={target===r}>
        <input type="checkbox" aria-label={'Use name for '+r.original} checked={chosen(r.id)}
          onChange={()=>{setActive(r.id);edit([{id:r.id,name:chosen(r.id)?undefined:r.suggestion}],true)}}/>
        <span title={r.file?.path||r.original}>{r.original}
          {r.current!==r.original?<small>{r.current}</small>:r.file&&<small>{r.file.participantId}{r.file.sessionId?' · '+(model.sessions.find(s=>s.id===r.file?.sessionId)?.label||''):''}</small>}</span>
        <input aria-label={'Display name for '+r.original} maxLength={140} value={value(r)} placeholder={r.suggestion}
          onFocus={e=>{setActive(r.id);e.target.select()}} onChange={e=>{setActive(r.id);edit([{id:r.id,name:e.target.value}])}}/>
      </div>)}
    </div>
    <div className="name-tools">
      <button className="qv-text-button" onClick={()=>all?edit(list.map(r=>({id:r.id}))):selectAll()}>{all?'Clear selection':'Use all suggestions'}</button>
      {related.length>0&&(kind==='files'||custom)&&<button className="qv-text-button" title={target.original}
        onClick={()=>edit([{id:target.id,name:input},...related.map(m=>({id:m.id,name:custom?m.name:byId.get(m.id)!.suggestion}))],!custom)}>
        <Copy size={13}/>{kind==='files'?'Apply to '+related.length+' similar '+(related.length===1?'file':'files'):'Apply pattern to '+related.length+' more'}
      </button>}
      {custom&&related.length>0&&<span className="name-preview">{related.slice(0,2).map(m=>m.name).join('  ·  ')}{related.length>2?' …':''}</span>}
    </div>
    {error&&<div role="alert" className="qv-error">{error}</div>}
    <footer><small>{invalid?'Enter a display name for each selected row.':'Original IDs and filenames stay unchanged.'}</small>
      <button className="qv-button" onClick={close}>Cancel</button>
      <button className="qv-button qv-primary" disabled={invalid||(!count&&!batch?.names)} onClick={()=>{try{save(plan)}catch(e){setError((e as Error).message)}}}>
        {count?'Apply '+count+(count===1?' name':' names'):'Apply'}
      </button>
    </footer>
  </section></div>
}

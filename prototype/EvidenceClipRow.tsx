import React,{useState} from 'react';
import {ChevronDown,FileText,Link2,Pencil,Play,Trash2,X} from 'lucide-react';
import {bookOf,codeLabel} from './codeGroups';
import {clipRange,displayClipRange} from './clipEditing';
import {ClipCodeActions,ClipCodeForm,type CodePanel} from './ClipCodeActions';
import {confirmAction} from './dialogs';
import {clock,type Code,type Evidence,type Observation,type Recording,type Study} from './model';
import {removeEvidence} from './outcomes';
import {codedIds,recordingNames,shortRecording,textFileLabel} from './recordingEvidence';
import type {RecordItem} from './sourceEvidence';
import {linkableOutcomes,setClipLink} from './workspaceData';

type Props={
  study:Study;clip:Evidence;observation:Observation;recordings:Recording[];recordingFilter:string;
  limit:number;group?:Code;visibleCodes:Code[];codes:Code[];linked:RecordItem[];
  play:(id?:string)=>void;linkText:(id:string)=>void;openText:(row:RecordItem)=>void;
  commit:(next:Study)=>void;setStudy:React.Dispatch<React.SetStateAction<Study>>;
};

export function EvidenceClipRow(props:Props){
  const {clip,study,visibleCodes,recordings,recordingFilter,group,linked,play,setStudy}=props;
  const [editing,setEditing]=useState(false);
  const ids=codedIds(recordings,clip);
  const saved=clip.excerpt&&(recordingFilter==='all'||recordingFilter===clip.excerpt.recordingId)?clip.excerpt:undefined;
  const range=saved?clock(saved.start)+'–'+clock(saved.end):displayClipRange(clip);
  const assignments=study.assignments.filter(a=>a.evidenceId===clip.id);
  const marks=assignments.flatMap(a=>{
    const code=visibleCodes.find(c=>c.id===a.codeId);
    return code?[{a,code}]:[];
  });
  const labels=marks.flatMap(({a,code})=>{
    if(group&&group.id!==code.id)return [];
    const role=a.relation?.kind==='choice'?(a.relation.rank?'Alternative':'Primary'):'';
    return [group?role:[bookOf(code),code.label,role].filter(Boolean).join(' · ')];
  }).filter(Boolean);
  return <article className="ev-clip-row">
    <div className="ev-clip-main">
      <button className="qv-text-button" aria-label={'Play clip '+range} disabled={!ids.length}
        title={ids.length?'Play clip · '+recordingNames(recordings,ids)+' · '+clipRange(clip):'Recording unspecified'} onClick={()=>play()}>
        <Play size={13} fill="currentColor"/><time>{range}</time>
      </button>
      {labels.length>0&&<span className="ev-clip-label">{labels.join(' · ')}</span>}
      {clip.excerpt?.title&&<strong>{clip.excerpt.title}</strong>}
      <textarea rows={1} aria-label={'Evidence '+clip.id+' note'} value={clip.memo} placeholder="Add a note…"
        onChange={e=>{const memo=e.target.value;setStudy(s=>({...s,evidence:s.evidence.map(x=>x.id===clip.id?{...x,memo}:x)}))}}/>
      {!!linked.length&&<button className="qv-text-button" onClick={()=>setEditing(!editing)}><Link2 size={13}/>{linked.length} linked</button>}
      <button className="qv-icon-button" aria-label={editing?'Close clip details':'Edit clip details'} aria-expanded={editing}
        onClick={()=>setEditing(!editing)}>{editing?<X size={15}/>:<Pencil size={15}/>}</button>
    </div>
    {editing&&<ClipActions {...props} {...{marks,assignments,ids}}/>}
  </article>;
}

type Mark={a:Study['assignments'][number];code:Code};
function ClipActions({study,clip,group,observation,limit,marks,assignments,ids,recordings,codes,play,linked,linkText,openText,commit,setStudy}:Props&{
  marks:Mark[];assignments:Study['assignments'];ids:string[];
}){
  const [outcomesOpen,toggleOutcomes]=useState(false);
  const outcomes=linkableOutcomes(study,observation);
  const linkedCount=outcomes.filter(r=>r.value!.evidenceIds.includes(clip.id)).length;
  const [selected,select]=useState('');
  const [panel,setPanel]=useState<CodePanel>();
  const active=marks.find(m=>m.a.id===selected)??marks.find(m=>m.code.id===group?.id)??marks[0];
  if(!active)return null;
  const {a:tag,code}=active;
  const coding={study,tag,code,limit,commit};
  const linkable=!code.archived&&!code.synthesizedFrom&&code.textSources?.length!==0;
  const partial=marks.length<assignments.length;
  async function remove(){
    const question=partial?'Remove the visible codes? Other codes will keep this clip.':'Delete this clip and all its codes?';
    if(!await confirmAction(question))return;
    commit(partial?{...study,assignments:study.assignments.filter(a=>!marks.some(m=>m.a.id===a.id))}:removeEvidence(study,clip.id));
  }
  return <div className="ev-clip-edit" onKeyDown={e=>{if(e.key==='Escape'&&panel){e.stopPropagation();setPanel(undefined)}}}>
    {assignments.length>1&&<div className="ev-codes" role="group" aria-label="Codes on this clip">
      {marks.map(({a,code:c})=><span className="ev-assigned" key={a.id} data-selected={a.id===tag.id}>
        <button aria-pressed={a.id===tag.id} disabled={!!panel} data-hint={'Select '+bookOf(c)+' · '+c.label} onClick={()=>select(a.id)}>
          <i style={{background:c.color}}/>{codeLabel(c,codes)}
        </button>
        <button className="qv-icon-button" disabled={!!panel} aria-label={'Remove '+c.label+' from clip'}
          onClick={()=>commit({...study,assignments:study.assignments.filter(x=>x.id!==a.id)})}><X size={13}/></button>
      </span>)}
    </div>}
    {tag.alternative&&<small>Alternative · {study.codes.find(c=>c.id===tag.alternative?.codeId)?.label}</small>}
    {panel?<ClipCodeForm {...coding} panel={panel} close={()=>setPanel(undefined)}/>:<div className="ev-actions">
      <ClipCodeActions key={tag.id} {...coding} clip={clip} open={action=>{toggleOutcomes(false);setPanel(action)}}/>
      {(linkable||!!outcomes.length)&&<div className="ev-links">
        {linkable&&<button className="qv-text-button" title={'Link a passage to '+code.label} onClick={()=>linkText(tag.id)}>
          <FileText size={14}/>Link text{marks.length>1&&' · '+codeLabel(code,codes)}
        </button>}
        {!!outcomes.length&&<button className="qv-text-button" aria-expanded={outcomesOpen} onClick={()=>toggleOutcomes(!outcomesOpen)}>
          <Link2 size={14}/>{linkedCount?'Outcomes ('+linkedCount+')':'Link outcome'}<ChevronDown size={14}/>
        </button>}
      </div>}
      <button className="qv-text-button ev-delete" onClick={remove}><Trash2 size={14}/>{partial?'Remove visible codes':'Delete clip'}</button>
    </div>}
    {outcomesOpen&&<div className="ev-outcome-options" role="group" aria-label="Linked outcomes">
      {outcomes.map(r=><label key={r.id}><input type="checkbox" checked={r.value!.evidenceIds.includes(clip.id)}
        onChange={event=>{const checked=event.target.checked;setStudy(s=>setClipLink(s,observation.id,clip.id,r.id,checked))}}/>{r.label}</label>)}
    </div>}
    {ids.length>1&&<div className="ev-recordings"><strong>Preview</strong>{ids.map(id=>
      <button key={id} className="qv-text-button" onClick={()=>play(id)}><Play size={12}/>{shortRecording(recordings,id)}</button>)}</div>}
    {clip.excerpt&&<small>Coded at {displayClipRange(clip)} · {shortRecording(recordings,clip.excerpt.recordingId)}</small>}
    {linked.map(r=><div className="ev-passage" key={r.id}>
      <button className="qv-text-button" title={r.file} onClick={()=>openText(r)}><Link2 size={13}/>{r.material?textFileLabel(r.material):r.source} ↗</button>
      {r.quote&&<q>{r.quote}</q>}{r.memo&&<small>{r.memo}</small>}
    </div>)}
  </div>;
}

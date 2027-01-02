import React,{useMemo,useState,useEffect} from 'react';
import {useExperiment} from './experimentContext';
import {ClipActions} from './ClipActions';
import {useDraftWarning} from './libraryStorage';
import {inspectionSources,inspectionUnits,inspected,inspectionStatus,recordInspection,amendInspectionNote,linkInspection,type InspectionUnit,type InspectionRecord} from './evidenceInspection';
import type {EvidenceScope} from './sourceEvidence';
import type {Study} from './model';
import './evidenceInspection.css';

type Props={study:Study;coding?:Study;setStudy:React.Dispatch<React.SetStateAction<Study>>;filter?:EvidenceScope;materialId?:string;reading?:string;open:(id:string,time?:number,ids?:string[])=>void;notify:(s:string)=>void};
export function EvidenceInspection(props:Props){
 const [expanded,expand]=useState(false);const experiment=useExperiment();
 return <details className="ei-panel" onToggle={e=>{if(e.currentTarget.open){expand(true);experiment.event('reporting','Opened checks','omission-scope')}}}><summary>Check omissions</summary>{expanded&&<InspectionBody {...props}/>}</details>;
}
function InspectionBody({study,coding,setStudy,filter={},materialId,reading='Original coding',open,notify}:Props){
 const sources=useMemo(()=>inspectionSources(study,filter),[study,filter]);
 const [sourceKey,setSource]=useState(''),[windowSeconds,setWindow]=useState(20),[uncoded,showUncoded]=useState(true),[key,select]=useState('');
 const [preview,inspect]=useState<InspectionUnit>(),[note,setNote]=useState(''),[finding,chooseFinding]=useState(''),[stance,setStance]=useState<'support'|'counter'|'undecided'>('undecided');
 useDraftWarning(!!note.trim());
 const source=sources.find(s=>s.key===sourceKey)??sources.find(s=>s.kind==='text'&&s.material.id===materialId)??sources[0];
 const result=useMemo(()=>source?inspectionUnits(study,source,windowSeconds,coding??study):{units:[],notice:'No task recordings or readable text in this scope. Add or link sources in Data.',excluded:0},[study,coding,source,windowSeconds]);
 const candidates=result.units.filter(u=>!uncoded||!u.coded),unit=candidates.find(u=>u.key===key)??candidates.find(u=>!inspected(study,u))??candidates[0];
 const fresh=preview&&result.units.some(u=>u.key===preview.key&&u.target.token===preview.target.token);
 const checks=(study.evidenceInspections??[]).filter(r=>source&&r.target.kind===source.kind&&r.target.taskId===source.task?.id&&(source.kind==='text'?r.target.materialId===source.material.id:r.target.recordingId===source.recording.id));
 const draft=!!note.trim();
 function reset(){inspect(undefined);setNote('')}
 function save(){
  if(!preview||!fresh)return;
  setStudy(current=>{const next=recordInspection(current,preview,note,windowSeconds);return finding?linkInspection(next.study,next.record.id,finding,stance):next.study});reset();
 }
 return <div className="ei-body">
  <p>Inspect beyond the linked clips. Playing a source does not record a check. Uncoded does not mean irrelevant.</p>
  <small>{reading} · current source scope · {sources.length} sources. Sources excluded by the current task/participant filters are not checked here.</small>
  {!!sources.length&&<div className="ei-controls"><label>Source<select aria-label="Inspection source" value={source?.key??''} disabled={draft} onChange={e=>{setSource(e.target.value);select('');reset()}}>{sources.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}</select></label>
   {source?.kind==='time'&&<label>Window<select aria-label="Inspection window" value={windowSeconds} disabled={draft} onChange={e=>{setWindow(+e.target.value);select('');reset()}}>{[10,20,30,60].map(v=><option key={v} value={v}>{v} seconds</option>)}</select></label>}
   <label><input type="checkbox" checked={uncoded} disabled={draft} onChange={e=>{showUncoded(e.target.checked);select('');reset()}}/>Only units without coding</label>
  </div>}
  <p className="ei-scope">{result.notice}{result.excluded?' '+result.excluded+' excluded seconds are outside this inspection range.':''}</p>
  {!!result.units.length&&<small>{result.units.filter(u=>u.coded).length} units with coding · {result.units.filter(u=>inspected(study,u)).length} explicitly checked · {result.units.filter(u=>!inspected(study,u)).length} without a check record. These are separate states, not a completeness score.</small>}
  {!!candidates.length&&<div className="ei-controls"><label>Range<select aria-label="Inspection range" value={unit?.key??''} disabled={draft} onChange={e=>{select(e.target.value);reset()}}>{candidates.map(u=><option key={u.key} value={u.key}>{u.label} · {u.coded?'coding present':'no coding'} · {inspected(study,u)?'checked':'not recorded'}</option>)}</select></label>
   <button className="qv-button" disabled={draft} onClick={()=>{const at=candidates.findIndex(u=>u.key===unit?.key),next=[...candidates.slice(at+1),...candidates.slice(0,at+1)].find(u=>!inspected(study,u));if(next){select(next.key);reset()}else notify('No unchecked unit in this displayed scope. This does not establish evidence completeness.')}}>Next unchecked</button>
   <button className="qv-button" disabled={draft||!unit} onClick={()=>{inspect(structuredClone(unit));setNote('')}}>Inspect range</button>
  </div>}
  {!candidates.length&&!!result.units.length&&<p>No units without coding in this displayed scope. Turn off the filter to inspect coded units too.</p>}
  {preview&&<section className="ei-preview" aria-label="Inspection preview"><strong>{preview.label}</strong>{!fresh?<p role="alert">The source or range changed. Cancel and inspect its current version.</p>:<>
   {preview.target.kind==='text'?<><blockquote>{preview.target.quote}</blockquote><details><summary>Surrounding context</summary><p>{preview.before??'Start of source.'}</p><p>{preview.after??'End of source.'}</p></details></>:
    source?.kind==='time'&&<><ClipActions study={study} task={source.task} clip={{id:'inspection-preview',observationId:source.task.id,start:preview.target.start,end:preview.target.end,memo:'',recordingIds:[source.recording.id]}} open={open} label="Play selected range"/>
     <details><summary>Surrounding context</summary><ClipActions study={study} task={source.task} clip={{id:'inspection-context',observationId:source.task.id,start:Math.max(source.task.start,-source.recording.offset,preview.target.start-5),end:Math.min(source.task.end,source.recording.duration!-source.recording.offset,preview.target.end+5),memo:'',recordingIds:[source.recording.id]}} open={open} label="Play ±5 seconds of context"/><p>Context can include excluded time. A saved check covers only the selected range.</p></details></>}
   <label>Inspection note<textarea aria-label="Inspection note" value={note} onChange={e=>setNote(e.target.value)} placeholder="What did you notice? Any counterexample or uncertainty?"/></label>
   <details><summary>Link to a finding · optional</summary><label>Finding<select aria-label="Inspection finding" value={finding} onChange={e=>chooseFinding(e.target.value)}><option value="">Project record only</option>{study.report?.findings.map(f=><option key={f.id} value={f.id}>{f.title||'Untitled finding'}</option>)}</select></label>
    {finding&&<label>Role<select aria-label="Inspection role" value={stance} onChange={e=>setStance(e.target.value as typeof stance)}><option value="undecided">Undecided · internal note</option><option value="support">Supporting evidence</option><option value="counter">Counterexample</option></select></label>}
    <small>Undecided checks remain internal inspection notes. They are not published as supporting evidence.</small></details>
  </>}
   <div className="ei-controls"><button className="qv-button" onClick={reset}>Cancel inspection</button><button className="qv-button qv-primary" disabled={!fresh} onClick={save}>Record checked</button></div>
  </section>}
  {!!checks.length&&<details><summary>Recorded checks · {checks.length}</summary>{checks.map(r=><CheckRow key={r.id} record={r} study={study} setStudy={setStudy} notify={notify}/>)}</details>}
 </div>;
}
export function CheckRow({record:r,study,setStudy,notify}:{record:InspectionRecord;study:Study;setStudy:Props['setStudy'];notify:Props['notify']}){
 const [finding,setFinding]=useState(r.findingId??''),[stance,setStance]=useState(r.stance??'undecided');
 const state=inspectionStatus(study,r);
 return <article className="ei-check"><strong>{new Date(r.at).toLocaleString()} · {state==='current'?'Explicitly checked':state==='review'?'Needs source recheck':'Source missing'}</strong><p>{r.note||'No note.'}</p>{r.target.quote&&<blockquote>{r.target.quote}</blockquote>}
  <details><summary>Edit inspection note</summary><InspectionNote record={r} setStudy={setStudy}/></details>
  <details><summary>Finding link</summary><select aria-label={'Finding for '+r.id} value={finding} onChange={e=>setFinding(e.target.value)}><option value="">Choose a finding</option>{study.report?.findings.map(f=><option key={f.id} value={f.id}>{f.title||'Untitled finding'}</option>)}</select>
   <select aria-label={'Role for '+r.id} value={stance} onChange={e=>setStance(e.target.value as typeof stance)}><option value="undecided">Undecided · internal note</option><option value="support">Supporting evidence</option><option value="counter">Counterexample</option></select>
   <button className="qv-button" disabled={!finding||state!=='current'&&stance!=='undecided'} onClick={()=>{try{setStudy(s=>linkInspection(s,r.id,finding,stance));notify('Inspection link updated.')}catch(e){notify((e as Error).message)}}}>Apply finding link</button>
  </details></article>;
}
function InspectionNote({record:r,setStudy}:{record:InspectionRecord;setStudy:Props['setStudy']}){
 const [draft,edit]=useState({base:r.note,text:r.note}),dirty=draft.base!==draft.text;
 useDraftWarning(dirty);useEffect(()=>{if((!dirty||r.note===draft.text)&&draft.base!==r.note)edit({base:r.note,text:r.note})},[r.note,dirty,draft.base,draft.text]);
 return <><label>Recorded note<textarea aria-label={'Recorded inspection note '+r.id} value={draft.text} onChange={e=>edit({...draft,text:e.target.value})}/></label>{draft.base!==r.note&&<p role="alert">This note changed elsewhere. Cancel to load the current note.</p>}
  <button className="qv-button" disabled={!dirty} onClick={()=>edit({base:r.note,text:r.note})}>Cancel note edit</button>
  <button className="qv-button" disabled={!dirty||draft.base!==r.note} onClick={()=>setStudy(s=>amendInspectionNote(s,r.id,draft.text,draft.base))}>Save inspection note</button></>;
}

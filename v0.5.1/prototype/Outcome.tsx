import {useDraftWarning} from './libraryStorage';
import React, {useState} from 'react';
import {Check, FileImage, Link2, Pencil, Plus, X} from 'lucide-react';
import {clock, Observation, Study, uid} from './model';
import {outcomesFor,hasOutcome,saveOutcome,setInterviewOutcome} from './workspaceData';
import {confirmAction} from './dialogs';
import {emptyOutcome, parsePalette, toggleLink} from './outcomes';
import {storeFiles, useFileSource} from './fileStore';

export type CaseProps = { study: Study; o: Observation; setStudy: React.Dispatch<React.SetStateAction<Study>> };
export function Result({study,o,chart=false,large=false}: Pick<CaseProps,'study'|'o'> & {chart?:boolean;large?:boolean}){
  const results=outcomesFor(study,o).filter(r=>hasOutcome(r.value));
  if(!results.length)return <SingleResult study={study} o={o}/>;
  return <>{results.map(r=><div className="ws-single-result" key={r.id}>
    {(results.length>1||r.id!=='trial')&&<small>{r.label}</small>}
    <SingleResult study={study} o={{...o,outcome:r.value}} chart={chart} large={large}/>
    {large&&r.id!=='trial'&&r.value?.note&&<p>{r.value.note}</p>}
  </div>)}</>
}
function SingleResult({study,o,chart=false,large=false}: Pick<CaseProps,'study'|'o'> & {chart?:boolean;large?:boolean}) {
  const m = study.materials?.find(x=>x.id===o.outcome?.materialId);
  const src = useFileSource(m?.fileKey,m?.src);
  const colors = o.outcome?.colors ?? [];
  return <div className={'result'+(large?' full':'')}>
    {m && (m.kind === 'text' ? <div className="result-text">{m.text}</div> : !src ? <span>Relink {m.label}</span> :
      m.kind === 'image' ? <img alt={m.label} src={src}/> : large ? <object data={src} type="application/pdf"><a href={src} download={m.label}>Open PDF</a></object> : <span>{m.label} · PDF</span>)}
    {!!colors.length && <div className={chart?'swatches bars':'swatches'} role="img" aria-label={colors.join(', ')}>
      {colors.map((color,i)=><div key={i} style={{backgroundColor:color,height:chart? [55,92,40,68,82,48][i%6]+'%':'100%'}} title={color}/>)}
    </div>}
    {large && !!colors.length && <div className="hex-list">{colors.map((c,i)=><span key={i}>{c}</span>)}</div>}
    {!colors.length && !m && <div className="no-result"><FileImage size={20}/>No submission</div>}
  </div>
}
export function EditOutcome({study,o,setStudy,close,initialScope='trial'}:CaseProps & {close:()=>void;initialScope?:string}) {
  const [scope,setScope]=useState(initialScope);
  const scopes=outcomesFor(study,o).filter(r=>!r.id.startsWith('interview:'));
  return <OutcomeForm key={scope} {...{study,o,setStudy,close,scope,setScope,scopes}}/>
}
function OutcomeForm({study,o,setStudy,close,scope,setScope,scopes}:CaseProps & {close:()=>void;scope:string;setScope:(id:string)=>void;scopes:ReturnType<typeof outcomesFor>}) {
  const initial=scopes.find(r=>r.id===scope)?.value??emptyOutcome();
  const [hex,setHex]=useState(initial.colors.join(' ')), [note,setNote]=useState(initial.note);
  const [material,setMaterial]=useState(initial.materialId ?? ''), [file,setFile]=useState<File>();
  const [error,setError]=useState(''), [busy,setBusy]=useState(false);
  useDraftWarning(!!file||material!==(initial.materialId??'')||note!==initial.note||hex!==initial.colors.join(' '));
  const sources=study.materials?.filter(m=>m.participantId===o.participantId && ['image','pdf','text'].includes(m.kind) && !m.recordingId && !m.transcriptSessionId) ?? [];
  async function save(){
    setBusy(true);
    try {
      const replacing=!!(file||material!==(initial.materialId??''))&&hasOutcome(initial);
      if(replacing&&!await confirmAction('Replace this outcome? Its previous file association, linked clips, unchanged palette and note will be cleared. Other outcomes and recordings will stay.')){setBusy(false);return}
      const colors=parsePalette(replacing&&hex===initial.colors.join(' ')?'':hex);
      const key=file ? uid('file') : '';
      const textFile=file&&/\.(txt|json|csv|md)$/i.test(file.name);
      if(textFile&&file.size>2*1024*1024)throw Error('Choose a text file below 2 MB.');
      const text=textFile?await file.text():undefined;
      if(file) await storeFiles([{key,file}]);
      setStudy(s=>{
        const value={colors,note:replacing&&note===initial.note?'':note,materialId:key||material||undefined,evidenceIds:replacing?[]:initial.evidenceIds};
        const next=saveOutcome(s,o,scope,value);
        if(file) next.materials=[...(s.materials??[]),{id:key,fileKey:key,participantId:o.participantId,sessionId:scope==='participant'?undefined:o.sessionId,kind:textFile?'text':file.type==='application/pdf'?'pdf':'image',text,role:textFile?'transcript':'reference',src:'',label:file.name,path:file.name}];
        return next;
      });
      close();
    } catch(e){setError(e instanceof Error?e.message:'Could not save submission.');setBusy(false)}
  }
  return <div className="qv-modal-backdrop"><form className="qv-modal" role="dialog" aria-label="Edit submission" onSubmit={e=>{e.preventDefault();void save()}}>
    <button type="button" aria-label="Close" className="qv-modal-close" onClick={close}><X size={18}/></button>
    <h2>{o.participantId} · {o.task}</h2>
    <label className="qv-field">Outcome for<select aria-label="Outcome for" value={scope} onChange={e=>setScope(e.target.value)}>{scopes.map(r=><option key={r.id} value={r.id}>{r.id==='trial'?'This task · all recordings':r.id==='participant'?'This participant · all tasks':'Recording · '+r.label}</option>)}</select></label>
    <label className="qv-field">Palette · HEX<textarea placeholder="#274760 #428B83 #ECC176" value={hex} onChange={e=>setHex(e.target.value)}/></label>
    <label className="qv-field">Submitted work<select disabled={!!file} value={material} onChange={e=>setMaterial(e.target.value)}><option value="">No file</option>
      {sources.map(m=><option key={m.id} value={m.id}>{m.label} {study.sessions.find(s=>s.id===m.sessionId)?.label}</option>)}</select></label>
    <label className="qv-field">Upload image, PDF, or text<input type="file" accept="image/*,application/pdf,.txt,.md,.json,.csv" onChange={e=>setFile(e.target.files?.[0])}/></label>
    <label className="qv-field">Note<textarea value={note} onChange={e=>setNote(e.target.value)}/></label>
    {error&&<div className="qv-error" role="alert">{error}</div>}
    {hasOutcome(initial)&&<button className="qv-text-button" type="button" disabled={busy} onClick={async()=>{if(await confirmAction('Remove this outcome and its note and links from this scope?')){setStudy(s=>saveOutcome(s,o,scope));close()}}}>Remove outcome</button>}
    <button className="qv-button qv-primary" disabled={busy}><Check size={15}/>Save submission</button>
  </form></div>
}
export function InterviewOutcomeToggle({study,setStudy,id}:Pick<CaseProps,'study'|'setStudy'>&{id:string}){
  const m=study.materials?.find(m=>m.id===id);
  if(!m||m.kind!=='text'||m.recordingId||m.transcriptSessionId)return null;
  return <button className="qv-text-button" aria-pressed={!!m.interviewOutcome} title="Show this interview as an outcome across this participant’s tasks" onClick={()=>setStudy(s=>setInterviewOutcome(s,id,!m.interviewOutcome))}>{m.interviewOutcome?'✓ In outcomes':'+ Interview outcome'}</button>
}
export function OutcomeStrip({study,o,setStudy,seek,compare}:CaseProps & {seek:(t:number)=>void;compare:()=>void}){
  const [editing,setEditing]=useState('');
  const items=outcomesFor(study,o).filter(r=>hasOutcome(r.value));
  const links=study.evidence.filter(e=>o.outcome?.evidenceIds.includes(e.id)).sort((a,b)=>a.start-b.start);
  return <section className="outcome-strip qv-panel">
    <div className="ws-subhead"><strong>Outcomes</strong><button className="qv-text-button" onClick={()=>setEditing(outcomesFor(study,o).find(r=>!hasOutcome(r.value))?.id??'trial')}><Plus size={14}/> Add outcome</button>
    {!!items.length&&<button className="qv-text-button" onClick={compare}>Inspect ↗</button>}</div>
    {items.map(r=><div className="result-row" key={r.id}>
      {r.id.startsWith('interview:')?<><strong className="ws-interview-name">{r.label}</strong><button className="qv-icon-button" aria-label={'Remove '+r.label+' from outcomes'} title="Keep the interview and its coding" onClick={()=>setStudy(s=>setInterviewOutcome(s,r.value!.materialId!,false))}><X size={14}/></button></>:<button className="qv-text-button" aria-label={'Edit outcome · '+r.label} onClick={()=>setEditing(r.id)}><Pencil size={13}/>{r.label}</button>}
      <button className="strip-result" title="Inspect submission" onClick={compare}><SingleResult study={study} o={{...o,outcome:r.value}}/></button>
      {r.id==='trial'&&<div className="clip-list">{links.map(e=><button key={e.id} title={e.memo} onClick={()=>seek(e.start)}><Link2 size={13}/>{clock(e.start)}</button>)}</div>}
      {r.value?.note&&<p>{r.value.note}</p>}
    </div>)}
    {editing&&<EditOutcome study={study} initialScope={editing} o={o} setStudy={setStudy} close={()=>setEditing('')}/>}
  </section>
}
export function LinkClip({setStudy,o,id}:Pick<CaseProps,'setStudy'|'o'> & {id:string}){
  const linked=!!o.outcome?.evidenceIds.includes(id);
  return <button className="clip-link" aria-label={linked?'Unlink from submission':'Link to submission'} title={linked?'Unlink from submission':'Link to submission'} aria-pressed={linked} onClick={()=>setStudy(s=>toggleLink(s,o.id,id))}><Link2 size={15}/></button>
}

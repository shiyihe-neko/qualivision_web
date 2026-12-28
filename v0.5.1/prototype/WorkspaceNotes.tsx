import {useDraftWarning} from './libraryStorage';
import React,{useState} from 'react';
import {Clock3, NotebookPen, Plus, Trash2, X} from 'lucide-react';
import {clock, Observation, Study, WorkspaceNote} from './model';
import {addWorkspaceNote} from './workspaceData';
import {confirmAction} from './dialogs';

type Props={study:Study;setStudy:React.Dispatch<React.SetStateAction<Study>>;o:Pick<Observation,'participantId'> & Partial<Observation>;time:number;targets:string[];jump:(note:WorkspaceNote)=>void;general?:boolean};
export default function WorkspaceNotes({study,setStudy,o,time,targets,jump,general=false}:Props){
  const [draft,setDraft]=useState(''),[at,setAt]=useState<number>(),[end,setEnd]=useState(''),[error,setError]=useState('');
  useDraftWarning(!!draft.trim());
  const notes=(study.workspaceNotes??[]).filter(n=>n.participantId===o.participantId&&(general?n.start===undefined:n.observationId===o.id)).sort((a,b)=>(a.start??0)-(b.start??0));
  const clear=()=>{setAt(undefined);setEnd('');setDraft('');setError('')};
  const save=()=>{
    try{
      const next=addWorkspaceNote(study,o,draft,targets,general?undefined:at??time,end?Number(end):undefined);
      setStudy(next);clear();
    }catch(e){setError(e instanceof Error?e.message:'Check times')}
  };
  const label=general?'General notes':'Time notes';
  return <section className={'ws-notes '+(general?'qv-panel':'')} aria-label={label}>
    <div className="ws-subhead">{general?<NotebookPen size={15}/>:<Clock3 size={15}/>}<strong>{label}</strong><small>{general?o.participantId:notes.length+' saved'}</small></div>
    <div className="ws-compose">
      {!general&&<button className="ws-clock" aria-label="Use current playhead" onClick={()=>setAt(time)}>{clock(at??time)}</button>}
      <textarea rows={general?2:1} aria-label={general?'New general note':'New time note'} value={draft}
        placeholder={general?'Across this participant’s tasks…':'Note at playhead…'}
        onChange={e=>{if(!general&&at===undefined)setAt(time);setDraft(e.target.value)}}
        onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();save()}}}/>
      <button className="qv-button" aria-label={'Save '+(general?'general':'time')+' note'} onClick={save} disabled={!draft.trim()||(!general&&!targets.length)}><Plus size={14}/>Save</button>
    </div>
    {!general&&at!==undefined&&<div className="ws-span"><label>Start (s)<input aria-label="Note start" type="number" step="0.1" value={+at.toFixed(3)} onChange={e=>setAt(+e.target.value)}/></label>
      <label>End (s)<input aria-label="Note end" type="number" step="0.1" placeholder="Optional" value={end} onChange={e=>setEnd(e.target.value)}/></label>
      <button className="qv-text-button" onClick={()=>setEnd(String(+time.toFixed(3)))}>End here</button>
      <button className="qv-icon-button" aria-label="Discard time note" onClick={clear}><X size={14}/></button></div>}
    {error&&<small role="alert">{error}</small>}
    <div className="ws-note-list">{notes.map(n=><div key={n.id}>
      {n.start!==undefined&&<button className="ws-clock" onClick={()=>jump(n)}>{clock(n.start)}{n.end!==undefined?'–'+clock(n.end):''}</button>}
      <textarea aria-label={'Edit note '+n.id} rows={1} value={n.text} onChange={e=>{const text=e.target.value;setStudy(s=>({...s,workspaceNotes:s.workspaceNotes?.map(x=>x.id===n.id?{...x,text}:x)}))}}/>
      <button className="qv-icon-button" aria-label={'Delete note '+n.id} onClick={async()=>{if(await confirmAction('Delete this note?'))setStudy(s=>({...s,workspaceNotes:s.workspaceNotes?.filter(x=>x.id!==n.id)}))}}><Trash2 size={13}/></button>
    </div>)}</div>
  </section>
}

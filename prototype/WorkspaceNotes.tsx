import {participantLabel} from './model';

import {notesInWorkspace} from './workspaceDock';
import React,{useState} from 'react';
import {ChevronDown,Clock3,NotebookPen,Plus,Trash2} from 'lucide-react';
import {clock,Observation,Study,WorkspaceNote} from './model';
import {addWorkspaceNote} from './workspaceData';
import {useDraftWarning} from './libraryStorage';
import {confirmAction} from './dialogs';
import {saveCodingNote} from './codingNotes';
import Help from './Help';

type Shared={study:Study;setStudy:React.Dispatch<React.SetStateAction<Study>>};
type Timed=Shared & {o:Observation;time:number;targets:string[];jump:(note:WorkspaceNote)=>void;limit:number};

function useNoteList(count:number,ranges:number){
  const [expanded,expand]=useState(false);
  const previous=React.useRef(ranges);
  React.useEffect(()=>{
    if(!count)expand(false);
    else if(ranges>previous.current)expand(true);
    previous.current=ranges;
  },[count,ranges]);
  return {count,open:expanded&&count>0,toggle:()=>expand(value=>!value)};
}

function NoteToggle({count,open,toggle,timed=false}:{count:number;open:boolean;toggle:()=>void;timed?:boolean}){
  const label=(open?'Hide':'Show')+' '+count+(timed?'':' general')+(count===1?' note':' notes');
  return <button className="ws-note-toggle" aria-expanded={open} aria-label={label} title={label}
    disabled={!count} onClick={toggle}><span aria-live="polite">{count}</span><ChevronDown size={14}/></button>
}

function NoteList({setStudy,notes,jump}:Shared & {
  notes:WorkspaceNote[];jump?:(n:WorkspaceNote)=>void
}){
  return <div className="ws-note-list" tabIndex={0} role="region" aria-label={jump?'Saved notes':'Saved general notes'}>{notes.map(n=><div key={n.id}>
    {jump&&n.start===undefined&&<span className="wp-general" title="All tasks for this participant">General</span>}
    {n.start!==undefined&&<button className="ws-clock" title={n.end===undefined?'Go to time':"Go to clip · "+Math.round(n.end-n.start)+" s · Press Play to watch"} onClick={()=>jump?.(n)}>{n.end===undefined?clock(n.start):clock(n.start)+'–'+clock(n.end)}</button>}
    <textarea aria-label={'Edit note '+n.id} rows={1} value={n.text} onChange={e=>{const text=e.target.value;setStudy(s=>({...s,workspaceNotes:s.workspaceNotes?.map(x=>x.id===n.id?{...x,text}:x)}))}}/>
    <button className="qv-icon-button" aria-label={'Delete note '+n.id} onClick={async()=>{if(await confirmAction('Delete this note?'))setStudy(s=>({...s,workspaceNotes:s.workspaceNotes?.filter(x=>x.id!==n.id)}))}}><Trash2 size={13}/></button>
  </div>)}</div>
}

export default function WorkspaceNotes({study,setStudy,o}:Shared & {o:Pick<Observation,'participantId'>}){
  const [text,setText]=useState('');
  useDraftWarning(!!text.trim());
  const notes=(study.workspaceNotes??[]).filter(n=>n.participantId===o.participantId&&n.start===undefined);
  const [open,toggle]=useState(false);
  const save=()=>{setStudy(s=>addWorkspaceNote(s,o,text));setText('')};
  return <section className="ws-notes qv-panel" aria-label="General notes">
    <button className="se-notes-toggle" aria-expanded={open} onClick={()=>toggle(!open)}>
      <NotebookPen size={15}/><strong>General notes</strong><span className="qv-count">{notes.length}</span>
      <small>{participantLabel(study,o.participantId)} · All tasks</small><ChevronDown size={14}/></button>
    {open&&<>
    <div className="ws-compose">
      <textarea rows={2} aria-label="New general note" value={text} placeholder="Across this participant’s tasks…"
        onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();save()}}}/>
      <button className="qv-button" aria-label="Save general note" onClick={save} disabled={!text.trim()}><Plus size={14}/>Save</button>
    </div>
    {notes.length>0&&<NoteList {...{study,setStudy,notes}}/>}</>}
  </section>
}

export function CodingNotes({study,setStudy,o,time,targets,jump,limit}:Timed){
  const [draft,setDraft]=useState<{text:string;at:number;ids:string[];limit:number}>();
  const [error,setError]=useState('');
  useDraftWarning(!!draft?.text.trim());
  const [general,setGeneral]=useState(false);
  const notes=notesInWorkspace(study.workspaceNotes??[],o.participantId,o.id);
  const history=useNoteList(notes.length,notes.filter(n=>n.end!==undefined).length);
  const capture=()=>({at:time,ids:[...targets],limit});
  const save=()=>{
    if(!draft?.text.trim())return;
    try{
      setStudy(general?addWorkspaceNote(study,o,draft.text):saveCodingNote(study,o.id,{text:draft.text,start:draft.at,ids:draft.ids,limit:draft.limit}));
      setDraft(undefined);setError('');
    }catch(e){setError(e instanceof Error?e.message:'Check the recording.')}
  };
  const at=clock(draft?.at??time);
  return <section className="ws-notes ws-timed" aria-label="Notes">
    <div className="ws-subhead"><strong>Notes</strong>
      {notes.length>0&&<NoteToggle timed {...history}/>}
    </div>
    <div className="ws-compose">
      <label className={'wp-scope'+(general?' general':'')} title={general?'All tasks for this participant':'Timestamp captured when you start typing'}>
        {general?<NotebookPen size={13}/>:<Clock3 size={13}/>}
        <select aria-label="Note scope" value={general?'general':'time'} onChange={e=>{
          if(e.target.value==='now')setDraft({text:draft?.text??'',...capture()});
          setGeneral(e.target.value==='general');setError('');
        }}>
          <option value="time">{at}</option>
          {draft&&clock(time)!==at&&<option value="now">Use current time · {clock(time)}</option>}
          <option value="general">General</option>
        </select>
      </label>
      <textarea rows={1} aria-label="New note" value={draft?.text??''} placeholder={general?'All tasks for this participant…':'Add a note…'}
        onChange={e=>{setError('');setDraft(e.target.value?{...(draft??capture()),text:e.target.value}:undefined)}}
        onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();save()}}}/>
      <button className="qv-text-button" aria-label="Save note" disabled={!draft?.text.trim()} onClick={save}>Save</button>
    </div>
    {error&&<small role="alert">{error}</small>}
    {history.open&&<NoteList {...{study,setStudy,jump,notes}}/>}
  </section>
}

import {repeatedTasks,repeatField,taskNumber} from './taskRepetitions';
import Help from './Help';
import ProjectTable from './ProjectTable';
import {FileCheck,projectRows,groupName,conditionName} from './projectTables';
import {storedFileKeys,mediaDuration,storeFiles} from './fileStore';
import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowDownToLine, CheckCircle2, FileSpreadsheet, FileUp, Link2, Plus, Table2, Trash2, Users, Video, X } from 'lucide-react';
import { confirmAction } from './dialogs';
import {withAliases} from './stagedNames';
import { participantLabel, taskLabel, conditionTitle, isStudy, Recording, Participant, Session, Dataset, download, Observation, parseCsv, Row, Study, toCsv, uid, validateDataset } from './model';

export function DataTable({ rows, max = 100 }: { rows: Row[]; max?: number }) {
  const columns = [...new Set(rows.flatMap(Object.keys))];
  return <div className="qv-table-scroll"><table className="qv-table"><thead><tr>{columns.map(k => <th key={k}>{k}</th>)}</tr></thead><tbody>{rows.slice(0, max).map((r, i) => <tr key={i}>{columns.map(k => <td key={k}>{r[k] === null || r[k] === undefined ? <span className="qv-missing">Missing</span> : String(r[k])}</td>)}</tr>)}</tbody></table>{!rows.length && <div className="qv-empty">No records yet.</div>}{rows.length > max && <p className="qv-inline-note">{max} of {rows.length} rows<Help label="Table preview">Exports include all records.</Help></p>}</div>;
}
interface Props { openTrial:(id:string)=>void; study: Study; setStudy: React.Dispatch<React.SetStateAction<Study>>; notify: (s: string) => void }
export default function Resources({ study, setStudy, notify,openTrial }: Props) {
  const [active, setActive] = useState(study.participants.length?'observations':'participants');
  const [pending, setPending] = useState<{ name: string; rows: Row[] } | null>(null);
  const [grain, setGrain] = useState<Dataset['grain']>('observation');
  const [key, setKey] = useState('');
  const [scope, setScope] = useState('all');
  const [newObs, setNewObs] = useState<Observation | null>(null);
  const [editingObservation, setEditingObservation] = useState(false);
  const [newSession,setNewSession]=useState<Session|null>(null);
  const [person,setPerson]=useState<Participant|null>(null);
  const [keys,setKeys]=useState<FileCheck>();
  const editingSession=study.sessions.some(s=>s.id===newSession?.id);
  const [editingPerson,setEditingPerson]=useState(false);
  const duplicatePerson=!editingPerson&&study.participants.some(p=>p.id===person?.id);
  useEffect(()=>{
    if(active!=='media')return;
    let current=true;
    setKeys(undefined);
    const ids=study.sessions.flatMap(s=>s.recordings.flatMap(r=>r.fileKey?[r.fileKey]:[]));
    storedFileKeys(ids).then(found=>{if(current)setKeys(found)}).catch(()=>{if(current)setKeys('error')});
    return ()=>{current=false};
  },[active,study.sessions]);
  const upload = useRef<HTMLInputElement>(null);
  const resources = [
    { id: 'participants', label: "Participants", count: study.participants.length, icon: Users, grain: "Each row shows one participant, their conditions and their tasks." },
    { id: 'observations', label: "Tasks", count: study.observations.length, icon: Table2, grain: "Each row is one person doing one task. Expand a participant ID for files and IDs. Open takes you to that task in Workspace." },
    { id: 'media', label: "Sessions", count: study.sessions.length, icon: Video, grain: "Each session is a time period that can contain multiple tasks or recordings. Export includes one row per recording and keeps sessions without recordings." },
    ...study.datasets.map(d => ({ id: d.id, label: d.name, count: d.rows.length, icon: FileSpreadsheet, grain: d.grain === 'participant' ? "One row per participant" : "One row per task" })),
  ];
  const selected = resources.find(r => r.id === active) ?? resources[0];
  const dataset = study.datasets.find(d => d.id === selected.id);
  const currentRows=projectRows(study,selected.id,keys);
  const repeats=repeatedTasks(study.observations);
  const taskCount=new Set(study.observations.map(o=>o.task)).size;
  const participantCount=new Set(study.observations.map(o=>o.participantId)).size;
  const recordingCount=study.sessions.reduce((n,s)=>n+s.recordings.length,0);
  const count=(n:number,noun:string)=>n+' '+noun+(n===1?'':'s');
  const summary=selected.id==='observations'?count(participantCount,'participant')+' · '+count(taskCount,'distinct task'):
    selected.id==='media'?count(study.sessions.length,'session')+' · '+count(recordingCount,'recording'):
    selected.id==='participants'?count(study.participants.length,'participant'):
    dataset?.grain==='participant'?'Linked to participants':'Linked to tasks';
  const preparedRows = pending?.rows.map(r => grain === 'participant' && scope !== 'all' && key === '__context' ? { ...r, participant_id: scope } : r) ?? [];
  const joinKey = key === '__context' ? 'participant_id' : key;
  const validation = validateDataset(study, preparedRows, grain, joinKey);
  const wrongScope = scope !== 'all' && preparedRows.some(r => grain === 'participant' ? String(r[joinKey]) !== scope : !study.observations.some(o => o.id === String(r[joinKey]) && o.participantId === scope));
  const canImport = !!key && preparedRows.length > 0 && !validation.duplicates.length && !validation.unmatched.length && !wrongScope;
  const read = async (file: File) => {
    try {
      if (file.size > 5 * 1024 * 1024) throw new Error("The prototype accepts CSV files up to 5 MB. Filter or split larger files first.");
      const rows = parseCsv(await file.text()); if (rows.length > 10000) throw new Error("The prototype accepts up to 10,000 rows.");
      setPending({ name: file.name.replace(/\.csv$/i, ''), rows });
      const inferred = Object.keys(rows[0]).includes('observation_id') ? 'observation' : 'participant'; setGrain(inferred); setKey(inferred === 'observation' ? 'observation_id' : Object.keys(rows[0]).includes('participant_id') ? 'participant_id' : ''); setScope('all');
    } catch (e) { notify(e instanceof Error ? e.message : "Could not read the CSV."); }
  };
  const commit = () => {
    if (!pending || !canImport) return;
    const d: Dataset = { id: uid('dataset'), name: pending.name.trim() || "External data", grain, key: joinKey, rows: preparedRows, importedAt: new Date().toISOString() };
    setStudy(p => ({ ...p, datasets: [...p.datasets, d] })); setActive(d.id); setPending(null); notify(`Linked  ${d.rows.length}  records. Select this dataset in the analysis panel.`);
  };
  const addObservation = () => {
    setEditingObservation(false);
    const s = study.sessions.find(s=>s.duration>0); if (!s) { notify('Create a session with a duration first.'); return; }
    setNewObs({ id: uid('O'), participantId: s.participantId, sessionId: s.id, task: '', condition: '', conditionLabel:conditionTitle(study), trial: 1, start: 0, end: Math.min(48, s.duration), reviewed: false });
  };
  const saveObservation = () => {
    if (!newObs) return;
    const session = study.sessions.find(s => s.id === newObs.sessionId)!;
    if(newObs.order!==undefined&&(!Number.isInteger(newObs.order)||newObs.order<1)){notify('Enter a positive whole number for order, or leave it blank.');return}
    if (!newObs.task.trim() || newObs.start < 0 || (session.duration>0 && newObs.end <= newObs.start) || newObs.end > session.duration) { notify("Check the task name and time range."); return; }
    if (study.observations.some(o => o.id !== newObs.id && o.sessionId === newObs.sessionId && o.start < newObs.end && o.end > newObs.start)) { notify("These times overlap another activity in this session."); return; }
    const old = study.observations.find(o => o.id === newObs.id);
    const existingEvidence = study.evidence.filter(e => e.observationId === newObs.id);
    if (old?.outcome && old.sessionId !== newObs.sessionId) { notify("Keep the outcome in its original session."); return; }
    if (old && existingEvidence.length && (old.sessionId !== newObs.sessionId || existingEvidence.some(e => e.start < newObs.start || e.start >= newObs.end || (e.end !== undefined && e.end > newObs.end)))) { notify("Existing evidence must stay within its original session and observation range. Review the linked coding first."); return; }
    // Task display names apply to every run of the same imported task.
    const name=newObs.task.trim();
    const named=old&&name!==taskLabel(study,old.task)?withAliases(study,{tasks:{[old.task]:name}}):study;
    const edited={...newObs,task:old?.task??name,condition:newObs.condition.trim()||'Unspecified'};
    edited.trial=taskNumber(study.observations,edited,edited.id);
    const next={...named,observations:editingObservation?study.observations.map(o=>o.id===edited.id?edited:o):[...study.observations,edited]};
    if(!isStudy(next)){notify('Check task times and linked materials.');return}
    setStudy(next);setNewObs(null);notify(editingObservation?'Task updated.':'Task added.');
  };
  const saveSession=()=>{
    if(!newSession?.label.trim()||!Number.isFinite(newSession.duration)||newSession.duration<0||
      (!newSession.duration&&(!editingSession||newSession.recordings.length))){
      notify('Enter a session name and valid duration.');return;
    }
    const next={...study,sessions:editingSession?study.sessions.map(s=>s.id===newSession.id?newSession:s):[...study.sessions,newSession]};
    if(!isStudy(next)){notify('Session length must cover existing tasks and transcripts.');return}
    setStudy(next);setNewSession(null);
  };
  const savePerson=()=>{
    if(!person||duplicatePerson)return;
    const updated={...person,name:person.name.trim()||person.id,group:person.group.trim()||'Ungrouped'};
    const next={...study,participants:editingPerson?study.participants.map(p=>p.id===person.id?updated:p):[...study.participants,updated]};
    if(!isStudy(next)){notify('Check the participant details.');return}
    setStudy(next);setPerson(null);
  };
  const restore=async(r:Recording,file:File)=>{
    try{
      const duration=await mediaDuration(file);
      if(!duration||file.name!==(r.path?.split('/').pop()||r.label)||(r.duration&&Math.abs(r.duration-duration)>0.1)){
        notify('Select the original recording with the same filename and length.');return;
      }
      if(!await confirmAction('Is this the original file for '+(r.path||r.label)+'? This will keep all coding and notes.'))return;
      const fileKey=uid('file');
      await storeFiles([{key:fileKey,file}]);
      setStudy(s=>({...s,sessions:s.sessions.map(session=>({...session,recordings:session.recordings.map(x=>x.id===r.id?{...x,fileKey}:x)})),
        materials:s.materials?.map(m=>m.id===r.id?{...m,fileKey}:m)}));
      notify('Original recording connected.');
    }catch{notify('Could not save the recording in this browser.')}
  };
  return <section className="pt-area">
    <div className="pt-panel">
      <div className="pt-tabs">{resources.map(r=><button key={r.id} aria-pressed={selected.id===r.id} onClick={()=>setActive(r.id)}>
        <r.icon size={16}/>{r.label}<span>{r.count}</span></button>)}</div>
      <div className="pt-toolbar">
        <span className="pt-note">{summary}
          <Help label={selected.label}>{selected.grain}{dataset?' · Linked by '+dataset.key:''}</Help></span>
        <div className="ba-nav">
          {selected.id==='participants'&&<button className="qv-button" onClick={()=>{setEditingPerson(false);setPerson({id:'',name:'',group:''})}}><Plus size={14}/>Participant</button>}
          {selected.id==='media'&&<button className="qv-button" disabled={!study.participants.length} onClick={()=>setNewSession({id:uid('session'),participantId:study.participants[0].id,label:'',duration:0,recordings:[]})}><Plus size={14}/>Session</button>}
          {selected.id==='observations'&&<button className="qv-button" onClick={addObservation}><Plus size={14}/>Add task</button>}
          {!!study.participants.length&&<button className="qv-button" onClick={()=>upload.current?.click()}><FileUp size={15}/>Import CSV</button>}
          <input hidden type="file" ref={upload} accept=".csv,text/csv" onChange={e=>{const f=e.target.files?.[0];if(f)void read(f);e.target.value=''}}/>
          <button className="qv-button" disabled={!currentRows.length||(selected.id==='media'&&!keys)} onClick={()=>download(selected.id+'.csv',toCsv(currentRows),'text/csv')}><ArrowDownToLine size={15}/>Export CSV</button>
          {dataset&&<button className="qv-icon-button" aria-label="Remove dataset" onClick={async()=>{
            if(await confirmAction('Remove this external dataset? The original CSV file will not change.')){
              setStudy(p=>({...p,datasets:p.datasets.filter(d=>d.id!==dataset.id)}));setActive('observations');
            }
          }}><Trash2 size={15}/></button>}
        </div>
      </div>
      {dataset?<DataTable rows={currentRows} max={currentRows.length}/>:<ProjectTable key={selected.id} study={study} view={selected.id} keys={keys}
        openTrial={openTrial} editTrial={o=>{setNewObs({...o,task:taskLabel(study,o.task),condition:conditionName(o.condition)});setEditingObservation(true)}}
        editPerson={p=>{setEditingPerson(true);setPerson({...p,name:p.name===p.id?'':p.name,group:groupName(p.group)})}} editSession={s=>setNewSession({...s})} restore={restore}/>}
    </div>
    {!!study.participants.length&&<details className="project-id-lists"><summary>Export IDs for spreadsheets</summary><button className="qv-button" onClick={() => download('participant-ids.csv', toCsv(study.participants.map(p => ({ participant_id: p.id }))), 'text/csv')}><ArrowDownToLine size={14}/>Participant IDs</button><button className="qv-button" disabled={!study.observations.length} onClick={() => download('observation-ids.csv', toCsv(study.observations.map(o => ({ observation_id: o.id, participant_id:o.participantId,task:o.task,condition:conditionName(o.condition),...repeatField(repeats,o.id),execution_order:o.order??null }))), 'text/csv')}><ArrowDownToLine size={14}/>Task IDs</button></details>}
    {pending && <div className="qv-modal-backdrop"><section className="qv-modal qv-modal-wide" role="dialog" aria-modal="true" aria-label="Import CSV"><button className="qv-modal-close" aria-label="Close" onClick={() => setPending(null)}><X size={20}/></button><h2>Import CSV</h2><label className="qv-field">Dataset name<input value={pending.name} onChange={e => setPending({ ...pending, name: e.target.value })}/></label><div className="qv-form-row"><label className="qv-field"><span>Each row represents<Help label="Row type">Choose Participant for one row per person or Task for each task they completed.</Help></span><select value={grain} onChange={e => { setGrain(e.target.value as Dataset['grain']); setKey(''); }}><option value="participant">One participant</option><option value="observation">One task</option></select></label><label className="qv-field">Data scope<select value={scope} onChange={e => { setScope(e.target.value); if (key === '__context') setKey(''); }}><option value="all">Entire project</option>{study.participants.map(p => <option key={p.id} value={p.id}>Only  {p.id} · {p.name}</option>)}</select></label></div><label className="qv-field"><span>Link to {grain === 'participant' ? 'participant_id' : 'observation_id'}<Help label="Link column">Select the CSV column containing matching project IDs.</Help></span><select value={key} onChange={e => setKey(e.target.value)}><option value="">Select a join column</option>{Object.keys(pending.rows[0]).map(k => <option key={k} value={k}>{k}</option>)}{grain === 'participant' && scope !== 'all' && pending.rows.length === 1 && <option value="__context">No ID column · Bind to the selected participant</option>}</select></label>
      <div className={`qv-validation ${canImport ? 'valid' : ''}`}>{canImport ? <CheckCircle2 size={18}/> : <AlertCircle size={18}/>}<div><strong>{canImport ? `${validation.matched} / ${preparedRows.length}  records matched` : "Resolve matching issues before importing"}</strong>{!key && <p>Choose a join column first.</p>}{validation.duplicates.length > 0 && <p>Duplicate join keys: {validation.duplicates.slice(0, 5).join(", ")}. Aggregate or organize the file into one row per object first.</p>}{validation.unmatched.length > 0 && key && <p>Unknown objects: {validation.unmatched.slice(0, 5).join(", ")}</p>}{wrongScope && <p>Some records do not belong to the selected participant. Check the scope or join column.</p>}{canImport && <Help label="Matched rows">Each ID matches one record. Empty numeric values stay missing.</Help>}</div></div><DataTable rows={preparedRows} max={5}/><button className="qv-button qv-primary" disabled={!canImport} onClick={commit}><Link2 size={15}/>Confirm links and import</button></section></div>}
    {newObs && <div className="qv-modal-backdrop"><section className="qv-modal" role="dialog" aria-modal="true" aria-label="Task"><button className="qv-modal-close" aria-label="Close" onClick={() => setNewObs(null)}><X size={20}/></button><h2>{editingObservation ? "Edit task" : "Add task"}<Help label="Observation times">Use seconds within the session. Observations cannot overlap and must contain their existing evidence. Set duration under Sessions.</Help></h2><label className="qv-field">Session<select disabled={editingObservation} value={newObs.sessionId} onChange={e => { const s = study.sessions.find(x => x.id === e.target.value)!; setNewObs({ ...newObs, sessionId: s.id, participantId: s.participantId,start:0,end:Math.min(48,s.duration) }); }}>{study.sessions.map(s => <option key={s.id} value={s.id}>{participantLabel(study,s.participantId)} · {s.label}</option>)}</select></label><label className="qv-field">Condition<input placeholder="Optional" value={newObs.condition} onChange={e => setNewObs({ ...newObs, condition: e.target.value })}/></label><label className="qv-field">Task name{editingObservation&&<Help label="Task name">Changes the display name for all runs of this task.</Help>}<input value={newObs.task} onChange={e => setNewObs({ ...newObs, task: e.target.value })}/></label>
      <label className="qv-field"><span>Order<Help label="Task order">Enter the position in this participant’s task sequence. Leave it blank if unknown.</Help></span><input type="number" min="1" aria-label="Task order" placeholder="Unknown" value={newObs.order??''} onChange={e=>setNewObs({...newObs,order:e.target.value?+e.target.value:undefined})}/></label>
      <div className="qv-form-row">{(['start', 'end'] as const).map(k => <label className="qv-field" key={k}>{k === 'start' ? "Start (seconds)" : "End (seconds)"}<input type="number" disabled={study.sessions.find(s=>s.id===newObs.sessionId)?.duration===0} value={newObs[k]} onChange={e => setNewObs({ ...newObs, [k]: Number(e.target.value) })}/></label>)}</div><button className="qv-button qv-primary" onClick={saveObservation}>{editingObservation ? "Save changes" : "Add task"}</button></section></div>}
    {person&&<div className="qv-modal-backdrop"><section className="qv-modal" role="dialog" aria-label="Participant details" aria-modal="true">
      <button className="qv-modal-close" aria-label="Close" onClick={()=>setPerson(null)}><X size={18}/></button>
      <h2>{editingPerson?'Edit '+person.id:'Add participant'}</h2>
      <label className="qv-field">Participant ID<input disabled={editingPerson} value={person.id} onChange={e=>setPerson({...person,id:e.target.value.trim()})}/></label>
      <label className="qv-field">Display name<input placeholder="Optional" value={person.name} onChange={e=>setPerson({...person,name:e.target.value})}/></label>
      <label className="qv-field"><span>Group<Help label="Group">Optional. Use for a fixed participant group. Set the condition for each task in the Tasks table.</Help></span><input aria-label="Group" placeholder="Optional" value={person.group} onChange={e=>setPerson({...person,group:e.target.value})}/></label>
      {duplicatePerson&&<p className="qv-error" role="alert">This participant ID already exists.</p>}
      <button className="qv-button qv-primary" disabled={!person.id||duplicatePerson} onClick={savePerson}>Save participant</button>
    </section></div>}
    {newSession&&<div className="qv-modal-backdrop"><section className="qv-modal" role="dialog" aria-label="Session details" aria-modal="true">
      <button className="qv-modal-close" aria-label="Close" onClick={()=>setNewSession(null)}><X size={18}/></button>
      <h2>{editingSession?'Edit session':'Add session'}</h2>
      <label className="qv-field">Participant<select value={newSession.participantId} disabled={editingSession} onChange={e=>setNewSession({...newSession,participantId:e.target.value})}>{study.participants.map(p=><option key={p.id} value={p.id}>{participantLabel(study,p.id)}</option>)}</select></label>
      <label className="qv-field">Session name<input value={newSession.label} onChange={e=>setNewSession({...newSession,label:e.target.value})}/></label>
      <label className="qv-field">Duration (seconds)<input type="number" step="any" min="0" value={newSession.duration} onChange={e=>setNewSession({...newSession,duration:+e.target.value})}/></label>
      <div className="ba-nav"><button className="qv-button" disabled={!newSession.duration} onClick={()=>setNewSession({...newSession,recordings:[...newSession.recordings,{id:uid('camera'),label:'Video '+(newSession.recordings.length+1),src:'',offset:0}]})}><Plus size={14}/>Video · {newSession.recordings.length}</button>
      <button className="qv-button qv-primary" onClick={saveSession}>Save session</button></div>
    </section></div>}
  </section>;
}

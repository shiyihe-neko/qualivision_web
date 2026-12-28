import {useDraftWarning} from './libraryStorage';
import React, { useState } from 'react';
import { Archive, ArrowRight, Bookmark, Check, Circle, GitBranch, History, Pencil, Plus, Radio, RotateCcw, X } from 'lucide-react';
import { Code, Study, uid } from './model';
import { requestText } from './dialogs';
import {streamOf, streamsOf} from './outcomes';
import { descendantIds } from './analysisData';

interface Props { study: Study; setStudy: React.Dispatch<React.SetStateAction<Study>>; openEvidence: (id: string, time?: number, recordingIds?: string[]) => void; notify: (s: string) => void }
export default function Codebook({ study, setStudy, openEvidence, notify }: Props) {
  const [selected, setSelected] = useState(study.codes[0].id);
  const [editId,setEditId]=useState<string>();
  const beginEdit=(c?:Code)=>setEditId(c?.id??'');
  const [showArchived, setShowArchived] = useState(false);
  const code = study.codes.find(c => c.id === selected) ?? study.codes[0];
  const [tab, setTab] = useState('history');
  const ids = descendantIds(study, code.id);
  const evidence = study.evidence.filter(e => study.assignments.some(a => a.evidenceId === e.id && ids.has(a.codeId)));
  const textEvidence=(study.materials??[]).flatMap(m=>(m.annotations??[]).filter(a=>a.codeId&&ids.has(a.codeId)).map(a=>({m,a})));
  const revisions = study.revisions.filter(r => r.codeId === code.id).slice().reverse();
  const archive = async () => {
    const reason = await requestText(code.archived ? "Why are you restoring this code?" : "Why are you archiving this code? Existing evidence will be kept.");
    if (!reason?.trim()) return;
    const after = { ...code, archived: !code.archived, version: code.version + 1 };
    setStudy(p => ({ ...p, codes: p.codes.map(c => c.id === code.id ? after : c), revisions: [...p.revisions, { id: uid('revision'), codeId: code.id, at: new Date().toISOString(), reason, before: code, after }] }));
    notify(after.archived ? "Archived. Evidence is kept; default statistics exclude assignments to this code." : "Code restored.");
  };
  const tree = (stream:string,parentId?: string, depth = 0): React.ReactNode => study.codes.filter(c => streamOf(c)===stream && c.parentId === parentId).map(c => <React.Fragment key={c.id}>{(!c.archived || showArchived) && <button className={`qv-code-tree-item ${selected === c.id ? 'active' : ''} ${c.archived ? 'archived' : ''}`} style={{ paddingLeft: 18 + depth * 22 }} onClick={() => setSelected(c.id)}><span style={{ background: c.color }}/><strong>{c.label}</strong><small>{c.archived ? "Archive" : `v${c.version}`}</small></button>}{tree(stream,c.id, depth + 1)}</React.Fragment>);
  return <>
    <div className="qv-codebook-grid"><section className="qv-panel"><div className="qv-panel-heading"><div><GitBranch size={17}/><strong>Codebook</strong></div><button className="qv-icon-button" aria-label="New code" onClick={() => beginEdit()}><Plus size={17}/></button></div><div className="qv-code-tree">{streamsOf(study).map(name=><div key={name}><h3 className="stream-label">{name}</h3>{tree(name)}</div>)}</div><label className="qv-checkbox"><input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)}/>Show archived codes</label></section>
    <section className="qv-panel qv-code-detail"><div className="qv-code-detail-header"><div><h2><i style={{ background: code.color }}/>{code.label}<span className="qv-badge">v{code.version}</span></h2><p>{code.definition || ""}</p><span className="qv-tag">{code.kind === 'point' ? "● Point event" : "━ Duration segment"}</span>{code.archived && <span className="qv-badge">Archived</span>}</div><div className="qv-actions"><button className="qv-button" onClick={() => beginEdit(code)}><Pencil size={14}/>Edit</button><button className="qv-button" onClick={archive}>{code.archived ? <RotateCcw size={14}/> : <Archive size={14}/>}{code.archived ? "Restore" : "Archive"}</button></div></div>
      <div className="qv-tabs"><button className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}><History size={15}/>Revision history <span>{revisions.length}</span></button><button className={tab === 'evidence' ? 'active' : ''} onClick={() => setTab('evidence')}><Bookmark size={15}/>Related evidence <span>{evidence.length+textEvidence.length}</span></button></div>
      {tab === 'history' ? <div className="qv-history-list">{!revisions.length && <div className="qv-empty"><History size={27}/><p>No revisions yet.</p></div>}{revisions.map(r => <article key={r.id}><span className="qv-history-dot"/><div className="qv-history-title"><strong>{r.before ? r.after.archived !== r.before.archived ? r.after.archived ? "Archive code" : "Restore code" : "Revise code" : "Create code"}</strong><span>v{r.after.version} · {new Date(r.at).toLocaleString('en-US')}</span></div><p>{r.reason}</p>{r.before && <div className="qv-revision-diff"><div><small>Before · v{r.before.version}</small><strong>{r.before.label}</strong><p>{r.before.definition}</p><span>Parent: {r.before.parentId || "None"}</span></div><ArrowRight size={16}/><div><small>After · v{r.after.version}</small><strong>{r.after.label}</strong><p>{r.after.definition}</p><span>Parent: {r.after.parentId || "None"}</span></div></div>}</article>)}</div> : <div className="qv-related-evidence">{evidence.map(e => <button key={e.id} onClick={() => openEvidence(e.observationId, e.start, e.recordingIds)}><span className="qv-tag">{e.observationId}</span><span>{e.start.toFixed(1)}s{e.end !== undefined ? `–${e.end.toFixed(1)}s` : ''}</span><p>{e.memo || "No note"}</p><ArrowRight size={15}/></button>)}{textEvidence.map(({m,a})=>{
        const o=a.start===undefined?undefined:study.observations.find(o=>o.sessionId===m.sessionId&&a.start!>=o.start&&a.start!<o.end);
        return <button key={a.id} disabled={!o} onClick={()=>o&&openEvidence(o.id,a.start,m.recordingId?[m.recordingId]:undefined)}><span className="qv-tag">{m.participantId} · {m.label}</span><span>{a.start!==undefined?a.start.toFixed(1)+'s':'Text'}</span><p>{a.quote}{a.text?' · '+a.text:''}</p>{o&&<ArrowRight size={15}/>}</button>
      })}{!evidence.length&&!textEvidence.length && <div className="qv-empty">No evidence is linked to this code or its descendants yet.</div>}</div>}
    </section></div>
    {editId!==undefined&&<CodeEditor study={study} setStudy={setStudy} notify={notify} current={study.codes.find(c=>c.id===editId)} close={c=>{if(c){setSelected(c.id);notify("Revision saved.")}setEditId(undefined)}}/>}
  </>;
}

type EditorProps=Pick<Props,'study'|'setStudy'|'notify'>;
function CodeEditor({study,setStudy,notify,current,close,choose,stream}:EditorProps & {current?:Code;close:(saved?:Code)=>void;choose?:(id:string)=>void;stream?:string}){
  const [draft,setDraft]=useState<Code>(()=>current?{...current}:{id:uid('code'),label:'',definition:'',stream:stream||'',color:'#8272df',kind:'interval',archived:false,version:1});
  const [reason,setReason]=useState('');
  useDraftWarning(!!reason.trim()||(current?JSON.stringify(current)!==JSON.stringify(draft):!!(draft.label.trim()||draft.definition.trim())));
  const save = () => {
    if (!draft?.label.trim() || !reason.trim()) return;
    const before = study.codes.find(c => c.id === draft.id) ?? null;
    const after = { ...draft, stream:draft.stream?.trim()||'General', label: draft.label.trim(), version: before ? before.version + 1 : 1 };
    if (after.parentId && descendantIds(study, after.id).has(after.parentId)) { notify("Parent-child relationships cannot form a cycle."); return; }
    setStudy(p => ({ ...p, codes: before ? p.codes.map(c => c.id === after.id ? after : c) : [...p.codes, after], revisions: [...p.revisions, { id: uid('revision'), codeId: after.id, at: new Date().toISOString(), reason: reason.trim(), before, after }] }));
    close(after);
  };
  return <div className="qv-modal-backdrop"><section className="qv-modal" role="dialog" aria-modal="true" aria-label={current?"Edit code":"New code"}><button className="qv-modal-close" aria-label="Close" onClick={() => close()}><X size={20}/></button><h2>{current?"Edit code":"New code"}</h2>{choose&&current&&<label className="qv-field">Code<select aria-label="Code to edit" value={current.id} onChange={e=>choose(e.target.value)}>{study.codes.filter(c=>!c.archived).map(c=><option key={c.id} value={c.id}>{streamOf(c)} · {c.label}</option>)}</select></label>}<label className="qv-field">Name<input value={draft.label} onChange={e => setDraft({ ...draft, label: e.target.value })}/></label><label className="qv-field">Coding stream<input list="code-streams" placeholder="General" disabled={study.materials?.some(m=>m.annotations?.some(a=>a.codeId===draft.id))||study.assignments.some(a=>a.codeId===draft.id)||study.codes.some(c=>c.parentId===draft.id)} value={draft.stream??''} onChange={e=>setDraft({...draft,stream:e.target.value,parentId:undefined})}/><datalist id="code-streams">{streamsOf(study).map(s=><option key={s} value={s}/>)}</datalist></label><label className="qv-field">Definition<textarea value={draft.definition} onChange={e => setDraft({ ...draft, definition: e.target.value })}/></label><div className="qv-form-row"><label className="qv-field">Recording type<select value={draft.kind} disabled={study.assignments.some(a => a.codeId === draft.id)} onChange={e => setDraft({ ...draft, kind: e.target.value as Code['kind'] })}><option value="point">Point event</option><option value="interval">Duration segment</option></select></label><label className="qv-field">Color<input type="color" value={draft.color} onChange={e => setDraft({ ...draft, color: e.target.value })}/></label></div><label className="qv-field">Parent code<select value={draft.parentId ?? ''} onChange={e => setDraft({ ...draft, parentId: e.target.value || undefined })}><option value="">No parent</option>{study.codes.filter(c => streamOf(c)===(draft.stream?.trim()||'General') && !c.archived && !descendantIds(study, draft.id).has(c.id)).map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label><label className="qv-field">Reason for this decision <span className="qv-required">Required</span><textarea placeholder="Why are you making this analytic decision?" value={reason} onChange={e => setReason(e.target.value)}/></label><button className="qv-button qv-primary" disabled={!draft.label.trim() || !reason.trim()} onClick={save}><Check size={15}/>Save code</button></section></div>;
}
export function WorkspaceCodes({study,setStudy,notify,stream,onOpen,onSaved}:EditorProps & {stream?:string;onOpen?:()=>void;onSaved?:(c:Code)=>void}){
  const [editId,setEditId]=useState<string>();
  const first=study.codes.find(c=>!c.archived&&(!stream||streamOf(c)===stream));
  return <div className="qv-actions ws-code-actions">
    <button className="qv-text-button" onClick={()=>{onOpen?.();setEditId('')}}><Plus size={14}/>New code</button>
    {first&&<button className="qv-text-button" onClick={()=>{onOpen?.();setEditId(first.id)}}><Pencil size={13}/>Edit code</button>}
    {editId!==undefined&&<CodeEditor key={editId} study={study} setStudy={setStudy} notify={notify} stream={stream} current={study.codes.find(c=>c.id===editId)} choose={setEditId} close={c=>{if(c){onSaved?.(c);notify('Code saved · v'+c.version)}setEditId(undefined)}}/>}
  </div>
}

import React, { useState } from 'react';
import { ChevronDown, ChevronRight, FileAudio, FileImage, FileText, FolderOpen, Plus, Video, X } from 'lucide-react';
import { Material, Study, uid, Observation } from './model';
import {InterviewOutcomeToggle} from './Outcome';
import WorkspaceNotes from './WorkspaceNotes';
import { canPlaceRight } from './materialContent';
import MaterialViewer from './MaterialViewer';
import RecordingTranscriptActions from './RecordingTranscriptActions';
import { isRecordingTranscript } from './recordingTranscripts';

export default function MaterialDock({ observation, materials, boardIds, addToBoard, study, setStudy, sessionId, participantId, observationStart, observationEnd, time, seek, stop, relink, configureAI }: {
  observation:Observation; configureAI: () => void; materials: Material[]; boardIds: string[]; addToBoard: (m: Material, solo?: boolean) => void;
  study: Study; setStudy: React.Dispatch<React.SetStateAction<Study>>; sessionId: string; participantId: string;
  observationStart: number; observationEnd: number; time: number; seek: (time: number) => void;
  stop: () => void; relink: (m: Material, file: File) => void;
}) {
  const session = study.sessions.find(s => s.id === sessionId)!;
  const recordings = materials.filter(m => m.role === 'primary');
  const supplementary = materials.filter(m => m.role !== 'primary' && !isRecordingTranscript(m));
  const unassigned = materials.filter(m => isRecordingTranscript(m) && !m.recordingId && m.sessionId === sessionId);
  const [query, setQuery] = useState(''), [libraryTab, setLibraryTab] = useState<'recordings' | 'supplementary'>(session.recordings.length?'recordings':'supplementary');
  const [expanded, setExpanded] = useState(false), [transcriptExpanded, setTranscriptExpanded] = useState(true);
  const [sourceId, setSourceId] = useState(session.recordings[0]?.id ?? ''), [transcriptId, setTranscriptId] = useState('');
  const [opened, setOpened] = useState<string[]>([]), [activeId, setActiveId] = useState('');
  const source = session.recordings.find(r => r.id === sourceId);
  const transcripts = source ? materials.filter(m => isRecordingTranscript(m) && m.recordingId === source.id && m.sessionId === sessionId) : unassigned.filter(m => m.id === sourceId);
  const transcript = transcripts.find(m => m.id === transcriptId) ?? transcripts.find(m => m.transcriptOrigin === 'uploaded') ?? transcripts[0];
  const openedMaterials = opened.flatMap(id => supplementary.find(m => m.id === id && canPlaceRight(m)) ?? []);
  const candidates=supplementary.filter(m=>m.kind==='text'&&(m.interview||/interview|debrief/i.test(m.label)));
  const active = openedMaterials.find(m => m.id === activeId) ?? openedMaterials[0];

  const openTranscript = (m: Material) => {
    setSourceId(m.recordingId ?? m.id); setTranscriptId(m.id); setTranscriptExpanded(true);
  };
  const open = (m: Material) => {
    if (!canPlaceRight(m)) return;
    if (isRecordingTranscript(m)) { openTranscript(m); return; }
    setOpened(ids => ids.includes(m.id) ? ids : [...ids, m.id]); setActiveId(m.id);
    setTranscriptExpanded(false);setExpanded(false);
  };
  const close = (id: string) => {
    const remaining = openedMaterials.filter(m => m.id !== id);
    setOpened(ids => ids.filter(x => x !== id));
    if (activeId === id) setActiveId(remaining[0]?.id ?? '');
    if (!remaining.length) setTranscriptExpanded(true);
  };
  const [error,setError]=useState('');
  const uploadInterview=async(file:File)=>{
    try{
      if(file.size>2*1024*1024)throw Error('Choose a text file below 2 MB.');
      const m:Material={id:uid('interview'),participantId,label:file.name,path:file.name,kind:'text',role:'transcript',src:'',interview:true,text:await file.text(),context:'independent',textMode:'static'};
      setStudy(s=>({...s,materials:[...(s.materials??[]),m]}));open(m);setError('');
    }catch(e){setError(e instanceof Error?e.message:'Unable to read interview.')}
  };
  const create = () => {
    const material: Material = { id: uid('text'), participantId, sessionId, label: 'Research notes', path: 'notes.txt', kind: 'text', role: 'transcript', src: '', text: '', context: 'independent', textMode: 'static' };
    setStudy(s => ({ ...s, materials: [...(s.materials ?? []), material] })); open(material);
  };
  const matches = (m: Material) => `${m.label} ${m.path}`.toLowerCase().includes(query.toLowerCase());
  const placement = (m: Material) => <div className="qv-placement-actions">
    <button aria-pressed={boardIds.includes(m.id)} aria-label={`${boardIds.includes(m.id) ? 'Remove' : 'Add'} ${m.label} ${boardIds.includes(m.id) ? 'from' : 'to'} left area`} onClick={() => addToBoard(m)}>{boardIds.includes(m.id) ? 'Remove' : m.kind==='text'?'+ Below':'+ Left'}</button>
    {canPlaceRight(m) && <button aria-label={`Open ${m.label} in right area`} onClick={() => open(m)}>Open right</button>}
  </div>;
  const viewer = (material: Material) => <MaterialViewer key={material.id} material={material} study={study} setStudy={setStudy} sessionId={sessionId} observationStart={observationStart} observationEnd={observationEnd} time={time} seek={seek} onPlay={stop} onRelink={file => relink(material, file)} side="right"/>;

  return <aside className="qv-research-right">
    <section className="qv-panel qv-material-shelf">
      <header className="qv-panel-heading"><button className="qv-library-toggle" aria-expanded={expanded} aria-label="Toggle material library" onClick={() => setExpanded(!expanded)}>{expanded ? <ChevronDown size={14}/> : <ChevronRight size={14}/>}<FolderOpen size={16}/><strong>Materials</strong></button><button className="qv-icon-button" aria-label="Create reference note" onClick={create}><Plus size={15}/></button></header>
      {expanded && <>
        <div className="qv-source-tabs"><button aria-pressed={libraryTab === 'recordings'} onClick={() => { setLibraryTab('recordings'); setQuery(''); }}>Recordings</button><button aria-pressed={libraryTab === 'supplementary'} onClick={() => { setLibraryTab('supplementary'); setQuery(''); }}>References</button></div>
        <input className="qv-material-search" aria-label="Search participant materials" value={query} onChange={e => setQuery(e.target.value)} placeholder={libraryTab === 'recordings' ? 'Find a recording…' : 'Find an interview, design, or note…'}/>
        <div className="qv-shelf-scroll qv-unified-library">
          {libraryTab === 'recordings' ? recordings.filter(matches).map(m => {
            const owner = study.sessions.find(s => s.id === m.sessionId)!;
            const paired = materials.filter(t => isRecordingTranscript(t) && t.recordingId === m.id);
            return <article key={m.id} className={boardIds.includes(m.id) ? 'active' : ''}><div>{m.kind === 'audio' ? <FileAudio size={16}/> : <Video size={16}/>}<span title={m.path}><strong>{m.label}</strong><small>{owner.label} · {paired.length ? `${paired.length} transcript${paired.length > 1 ? 's' : ''}` : 'No transcript yet'}</small></span></div>{placement(m)}{m.sessionId === sessionId && <button className="qv-recording-transcript-link" aria-label={`Transcript for ${m.label}`} onClick={() => { setSourceId(m.id); setTranscriptId(''); setTranscriptExpanded(true); }}>Transcript</button>}</article>;
          }) : supplementary.filter(matches).map(m => {
            const Icon = m.kind === 'text' ? FileText : m.kind === 'image' ? FileImage : m.kind === 'audio' ? FileAudio : Video;
            return <article key={m.id} className={boardIds.includes(m.id) || opened.includes(m.id) ? 'active' : ''}><div><Icon size={16}/><span title={m.path}><strong>{m.label}</strong><small>{study.sessions.find(s=>s.id===m.sessionId)?.label} · {m.kind} · {m.kind === 'audio' || m.kind === 'video' ? 'independent playback' : 'reference'}{m.annotations?.length ? ` · ${m.annotations.length} notes` : ''}</small></span></div>{placement(m)}</article>;
          })}
          {!(libraryTab === 'recordings' ? recordings : supplementary).some(matches) && <p className="qv-placement-hint">No materials match.</p>}
        </div>
      </>}
    </section>

    <section className="qv-panel ws-interview">
      <select aria-label="Open interview script" value={active?.id??''} onChange={e=>{const item=supplementary.find(m=>m.id===e.target.value);if(item)open(item);else if(active)close(active.id)}}>
        <option value="">Interview &amp; other texts</option>
        {candidates.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}
        <optgroup label="Other text">{supplementary.filter(m=>m.kind==='text'&&!candidates.includes(m)).map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</optgroup>
      </select>
      <label className="qv-file-link">+ Interview<input type="file" aria-label="Upload interview" hidden accept=".txt,.md,.srt,.vtt" onChange={e=>{const file=e.target.files?.[0];if(file)void uploadInterview(file);e.target.value=''}}/></label>
      {error&&<small role="alert">{error}</small>}
    </section>
    {!!session.recordings.length&&<section className="qv-panel qv-recording-transcript-pane"  aria-label="Recording transcript">
      <header className="qv-panel-heading"><button className="qv-library-toggle" aria-expanded={transcriptExpanded} aria-label="Toggle recording transcript" onClick={() => setTranscriptExpanded(!transcriptExpanded)}>{transcriptExpanded ? <ChevronDown size={14}/> : <ChevronRight size={14}/>}<FileText size={15}/><strong>Transcript</strong></button>{transcript && <span className="qv-count">{transcript.transcriptOrigin === 'ai' ? 'AI · review required' : transcript.transcriptOrigin === 'uploaded' ? 'Uploaded' : 'Linked'}</span>}</header>
      {transcriptExpanded && <>
        <details className="qv-transcript-source-picker" open={!transcript||session.recordings.length>1||transcripts.length>1}><summary>Source & upload</summary><label>Recording<select aria-label="Transcript source recording" value={sourceId} onChange={e => { setSourceId(e.target.value); setTranscriptId(''); }}>{session.recordings.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}{unassigned.map(m => <option key={m.id} value={m.id}>Unassigned: {m.label}</option>)}</select></label>
          {transcripts.length > 1 && <label>Version<select aria-label="Transcript version" value={transcript?.id ?? ''} onChange={e => setTranscriptId(e.target.value)}>{transcripts.map(m => <option key={m.id} value={m.id}>{m.label} · {m.transcriptOrigin ?? 'linked'}</option>)}</select></label>}
          {source && <RecordingTranscriptActions key={source.id} study={study} setStudy={setStudy} recording={source} session={session} open={openTranscript} configureAI={configureAI}/>}
        </details>
        {transcript ? <><div className="qv-transcript-caption"><span title={transcript.path}>{transcript.label}</span><button className="qv-text-button" onClick={() => { addToBoard(transcript); }}>{boardIds.includes(transcript.id)?'Below ✓':'+ Below'}</button></div>{viewer(transcript)}</> : <div className="qv-empty qv-transcript-missing"><FileText size={25}/><p>No transcript for this recording.</p></div>}
      </>}
    </section>}

    {!!active && <section className="qv-panel qv-reference-area" aria-label="Supplementary reference area">
      <header className="qv-panel-heading"><strong>{active.interview||/interview/i.test(active.label)?'Interview':'Reference'}</strong><InterviewOutcomeToggle study={study} setStudy={setStudy} id={active.id}/></header>
      <div className="qv-reference-tabs" role="tablist" aria-label="Open reference materials">{openedMaterials.map(m => <div className={active.id === m.id ? 'active' : ''} key={m.id}><button role="tab" aria-selected={active.id === m.id} onClick={() => setActiveId(m.id)}>{m.label}</button><button className="qv-icon-button" aria-label={`Close ${m.label} in right area`} onClick={() => close(m.id)}><X size={12}/></button></div>)}</div>
      <div className="qv-reference-title"><strong>{active.label}</strong><button className="qv-text-button" onClick={() => { addToBoard(active); }}>{boardIds.includes(active.id)?'Remove below':'+ Below'}</button></div>
      {viewer(active)}
    </section>}
    <WorkspaceNotes general study={study} setStudy={setStudy} o={observation} time={time} targets={[]} jump={()=>{}}/>
  </aside>;
}

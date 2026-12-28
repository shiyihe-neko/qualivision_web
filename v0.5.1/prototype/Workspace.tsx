import {useDraftWarning} from './libraryStorage';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Bookmark, Check, FileAudio, FileImage, FileText, FolderOpen, Layers, Link2, Maximize2, Pause, Play, Plus, Radio, SkipBack, Tag, Trash2, Video, Volume2, X } from 'lucide-react';
import { clock, Code, Material, Observation, Recording, Session, Study, uid } from './model';
import { confirmAction } from './dialogs';
import { matchesTags, codingTargets, participantMaterials } from './materials';
import {WorkspaceCodes} from './Codebook';
import WorkspaceNotes from './WorkspaceNotes';
import {replaceRecording} from './workspaceData';
import './workspace.css';
import { mediaDuration, storeFiles, useFileSource } from './fileStore';
import MaterialViewer from './MaterialViewer';
import MaterialDock from './MaterialDock';
import ParticipantTagFilter from './ParticipantTagFilter';

import {Result, OutcomeStrip, LinkClip, InterviewOutcomeToggle} from './Outcome';
import {removeEvidence, streamOf, streamsOf} from './outcomes';

interface Props { compare:()=>void; filterTags: string[]; setFilterTags: (tags: string[]) => void; study: Study; setStudy: React.Dispatch<React.SetStateAction<Study>>; observationId: string; setObservationId: (id: string) => void; seek: { observationId?:string; time: number; tick: number; recordingIds?: string[] }; notify: (s: string) => void; onImport: () => void; configureAI: () => void }
export default function Workspace(props: Props) {
  const observation = props.study.observations.find(o => o.id === props.observationId) ?? props.study.observations[0];
  const referenceId=props.observationId.startsWith('materials:')?props.observationId.slice(10):!observation?props.study.participants.find(p=>props.study.materials?.some(m=>m.participantId===p.id))?.id:'';
  if(referenceId&&props.study.participants.some(p=>p.id===referenceId))
    return <ReferenceWorkspace key={referenceId} {...props} participantId={referenceId}/>;
  if (!observation) return <div className="qv-empty-study qv-panel"><FolderOpen size={38}/><h2>Start with your participant folders.</h2><p>Import a batch, add participant tags, and review task recordings and supporting materials before coding.</p><button className="qv-button qv-primary" onClick={props.onImport}><Plus size={16}/>Import participant folders</button></div>;
  const session = props.study.sessions.find(s => s.id === observation.sessionId)!;
  return <WorkspaceContent key={JSON.stringify([props.study.id,observation.id,...session.recordings.map(r=>r.fileKey)])} {...props} observation={observation} session={session}/>;
}
function ReferenceWorkspace({study,setStudy,participantId,setObservationId,notify}:Props&{participantId:string}){
  const sources=participantMaterials(study,participantId).filter(m=>m.role!=='primary');
  const [active,setActive]=useState(sources.find(s=>s.interview)?.id??sources[0]?.id);
  const m=sources.find(s=>s.id===active);
  return <>
    <div className="qv-contextbar qv-participant-context">
      <label>Participant<select value={participantId} onChange={e=>setObservationId(study.observations.find(o=>o.participantId===e.target.value)?.id??'materials:'+e.target.value)}>{study.participants.map(p=><option key={p.id}>{p.id}</option>)}</select></label>
      <label>Material<select value={active} onChange={e=>setActive(e.target.value)}>{sources.map(f=><option key={f.id} value={f.id}>{f.label}</option>)}</select></label>
      {m&&<InterviewOutcomeToggle study={study} setStudy={setStudy} id={m.id}/>}<WorkspaceCodes {...{study,setStudy,notify}}/>
    </div>
    <div className="qv-research-layout"><section className="qv-panel">{m&&<MaterialViewer key={m.id} material={m} study={study} setStudy={setStudy} sessionId="" observationStart={0} observationEnd={0} time={0} seek={()=>{}} onPlay={()=>{}} onRelink={async file=>{
      const fileKey=uid('file');
      if(!await confirmAction('Replace this file and clear its annotations?'))return;
      await storeFiles([{key:fileKey,file}]);
      setStudy(s=>({...s,materials:s.materials?.map(x=>x.id===m.id?{...x,fileKey,label:file.name,src:'',annotations:[]}:x)}));
    }} side="left"/>}</section><aside><WorkspaceNotes study={study} setStudy={setStudy} general o={{participantId}} time={0} targets={[]} jump={()=>{}}/></aside></div>
  </>;
}
function WorkspaceContent({ compare, study, setStudy, setObservationId, seek, notify, onImport, configureAI, observation, session, filterTags, setFilterTags }: Props & { observation: Observation; session: Session }) {
  const [time, setTime] = useState(observation.start), [playing, setPlaying] = useState(false);
  const playingRef = useRef(false), players = useRef<Record<string, HTMLMediaElement | null>>({});
  const [boardIds, setBoardIds] = useState<string[]>(session.recordings.map(r => r.id));
  const [layout, setLayout] = useState('adaptive'), [audioId, setAudioId] = useState(session.recordings[0]?.id ?? '');
  const [scope, setScope] = useState<'workspace' | 'selected'>('workspace'), [selectedIds, setSelectedIds] = useState<string[]>(session.recordings.map(r => r.id));
  const [pending, setPending] = useState<{ code: Code; start: number; ids: string[] } | null>(null), [intervalEnd, setIntervalEnd] = useState(observation.start + 5);
  const [memo, setMemo] = useState('');
  useDraftWarning(!!pending||!!memo.trim());
  const [evidenceCode, setEvidenceCode] = useState('all'), [evidenceSource, setEvidenceSource] = useState('all');
  const participant = study.participants.find(p => p.id === observation.participantId)!;
  const materials = participantMaterials(study, participant.id);
  const activeRecordings = boardIds.flatMap(id => session.recordings.find(r => r.id === id) ?? []);
  const selectedMaterials = boardIds.flatMap(id => materials.find(m => m.id === id) ?? []);
  const board=selectedMaterials.filter(m=>m.kind!=='text');
  const below=selectedMaterials.filter(m=>m.kind==='text');
  const [clipEnd,setClipEnd]=useState<number>();
  function jump(t:number,recordingIds?:string[],end?:number){
    stop();
    if(recordingIds?.length){
      setBoardIds(ids=>[...new Set([...recordingIds,...ids])]);setAudioId(recordingIds[0]);
    }
    setClipEnd(end);seekAll(t);
    document.querySelector('.qv-material-board')?.scrollIntoView({block:'nearest'});
  }
  const targets = scope === 'workspace' ? activeRecordings.map(r => r.id) : selectedIds;
  const targetKey = targets.join('|');
  const stop = () => { playingRef.current = false; Object.values(players.current).forEach(v => v?.pause()); setPlaying(false); };
  const seekAll = (value: number) => {
    const t = Math.max(observation.start, Math.min(value, observation.end)); setTime(t);
    activeRecordings.forEach(r => { const v = players.current[r.id]; if (v && Number.isFinite(v.duration)) v.currentTime = Math.max(0, Math.min(t + r.offset, v.duration)); });
  };
  useEffect(() => { stop(); setPending(null); setMemo(''); seekAll(observation.start); }, [observation.id]);
  useEffect(() => { if(seek.observationId && seek.observationId!==observation.id) return; stop(); if (seek.recordingIds?.length) setBoardIds(seek.recordingIds.filter(id => session.recordings.some(r => r.id === id))); seekAll(seek.time); }, [seek.tick]);
  useEffect(() => { setPending(null); }, [targetKey]);
  useEffect(() => () => { Object.values(players.current).forEach(v => v?.pause()); }, []);
  const sync = (value: number) => {
    const t = Math.max(observation.start, Math.min(value, observation.end)); setTime(t);
    activeRecordings.slice(1).forEach(r => { const v = players.current[r.id]; if (!v || !Number.isFinite(v.duration)) return;
      const expected = t + r.offset;
      if (expected < 0 || expected >= v.duration) v.pause();
      else { if (Math.abs(v.currentTime - expected) > 0.25) v.currentTime = expected; if (playingRef.current && v.paused) void v.play().catch(() => undefined); }
    });
    if(clipEnd!==undefined&&value>=clipEnd){stop();setClipEnd(undefined);seekAll(clipEnd)}else if (value >= observation.end) stop();
  };
  const togglePlay = async () => {
    if (playingRef.current) { stop(); return; }
    const master = players.current[activeRecordings[0]?.id];
    if (!master?.src) { notify('Add an available task recording to the workspace first.'); return; }
    const t = time >= observation.end - 0.05 ? observation.start : time;
    seekAll(t); playingRef.current = true; setPlaying(true);
    try {
      await master.play();
      activeRecordings.slice(1).forEach(r => { const v = players.current[r.id]; if (v && t + r.offset >= 0 && t + r.offset < v.duration) { v.currentTime = t + r.offset; void v.play().catch(() => undefined); } });
    } catch { stop(); notify('Could not play this recording. Check its format or relink the original file.'); }
  };
  const changeBoard = (ids: string[]) => { stop(); setPending(null); setBoardIds(ids); };
  const addToBoard = (material: Material, solo = false) => {
    if (material.role === 'primary' && material.sessionId !== session.id) {
      const other = study.observations.find(o => o.sessionId === material.sessionId);
      if (other) { setObservationId(other.id); notify('Switched to that recording session. Sessions are not synchronized with each other.'); }
      return;
    }
    changeBoard(solo ? [material.id] : boardIds.includes(material.id) ? boardIds.filter(id => id !== material.id) : [...boardIds, material.id]);
  };
  const addView=async(file:File)=>{
    stop();
    try{
      const duration=await mediaDuration(file);
      if(!duration)throw Error('Choose a playable video or audio file.');
      const fileKey=uid('file'),id=uid('material');
      const rec:Recording={id,label:file.name,path:file.name,offset:0,fileKey,duration,src:'',kind:file.type.startsWith('audio/')?'audio':'video'};
      await storeFiles([{key:fileKey,file}]);
      setStudy(s=>({...s,sessions:s.sessions.map(x=>x.id===session.id?{...x,recordings:[...x.recordings,rec]}:x)}));
    }catch(e){notify(e instanceof Error?e.message:'Cannot add recording.')}
  };
  const relink = async (recording: { id: string }, file: File) => {
    stop();
    try {
      const key = uid('file');
      if(session.recordings.some(r=>r.id===recording.id)){
        const duration=await mediaDuration(file);
        const {next,summary}=replaceRecording(study,recording.id,key,file.name,duration,file.type.startsWith('audio/')?'audio':'video');
        if(!await confirmAction(summary))return;
        await storeFiles([{key,file}]);setStudy(s=>s===study?next:s);
        notify('Recording replaced. Check the new timeline.');
      }else{
        const previous=materials.find(m=>m.id===recording.id);
        if(!previous||!await confirmAction('Replace '+previous.label+'? Its annotations and linked outcomes will be cleared.'))return;
        await storeFiles([{key,file}]);
        setStudy(s=>({...s,materials:s.materials?.map(m=>m.id===recording.id?{...m,src:'',fileKey:key,label:file.name,path:file.name,annotations:[]}:m),
          participants:s.participants.map(p=>p.sharedOutcome?.materialId===recording.id?{...p,sharedOutcome:undefined}:p),
          observations:s.observations.map(o=>({...o,outcome:o.outcome?.materialId===recording.id?undefined:o.outcome,
            cameraOutcomes:Object.fromEntries(Object.entries(o.cameraOutcomes??{}).filter(([_,v])=>v.materialId!==recording.id))}))}));
      }
    } catch (e) { notify(e instanceof Error ? e.message : 'Could not store this recording.'); }
  };
  const addEvidence = (code: Code, start: number, end?: number, ids = targets) => {
    if (!activeRecordings.length) { notify('Add a task recording before coding. Reference playback has an independent clock.'); return false; }
    if (start < observation.start || start >= observation.end || end !== undefined && (end <= start || end > observation.end)) { notify('Use a valid interval inside the current observation.'); return false; }
    try {
      const mediaTimes = codingTargets(session.recordings, ids, start, end), id = uid('evidence');
      setStudy(p => ({ ...p, evidence: [...p.evidence, { id, observationId: observation.id, start, ...(end === undefined ? {} : { end }), memo: memo.trim(), recordingIds: [...ids], mediaTimes }], assignments: [...p.assignments, { id: uid('assignment'), evidenceId: id, codeId: code.id, codeVersion: code.version }] }));
      setMemo(''); notify(code.label+' saved'); return true;
    } catch (e) { notify(e instanceof Error ? e.message : 'Check the coding targets.'); return false; }
  };
  const activate = (code: Code) => {
    if (code.kind === 'point') { addEvidence(code, Math.min(time, observation.end - 0.01)); return; }
    if (pending?.code.id === code.id) { if (addEvidence(code, pending.start, time, pending.ids)) setPending(null); }
    else { setPending({ code, start: time, ids: [...targets] }); setIntervalEnd(Math.min(time + 5, observation.end)); }
  };
  const [stream,setStream]=useState('');
  const allCodes=study.codes.filter(c=>!c.archived);
  const activeCodes=allCodes.filter(c=>!stream||streamOf(c)===stream);
  const evidence = study.evidence.filter(e => e.observationId === observation.id && (!stream||study.assignments.some(a=>a.evidenceId===e.id && activeCodes.some(c=>c.id===a.codeId))) && (evidenceCode === 'all' || study.assignments.some(a => a.evidenceId === e.id && a.codeId === evidenceCode)) && (evidenceSource === 'all' || e.recordingIds?.includes(evidenceSource))).sort((a, b) => a.start - b.start);
  const availablePeople = study.participants.filter(p => study.observations.some(o => o.participantId === p.id) && matchesTags(p.tags, filterTags));
  const changeParticipant = (id: string) => { const o = study.observations.find(o => o.participantId === id); if (o) setObservationId(o.id); };
  useEffect(() => {
    if (!availablePeople.some(p => p.id === participant.id) && availablePeople.length) changeParticipant(availablePeople[0].id);
  }, [filterTags.join('\0'), participant.id, study.participants]);
  if (!availablePeople.length) return <><ParticipantTagFilter study={study} selected={filterTags} onChange={tags => { stop(); setFilterTags(tags); }}/><div className="qv-empty-study qv-panel"><h2>No task recordings match these tags.</h2><p>Remove a required tag or assign tags in Participants & data.</p></div></>;
  return <>
    <ParticipantTagFilter study={study} selected={filterTags} onChange={tags => { stop(); setFilterTags(tags); }}/>
    <div className="qv-contextbar qv-participant-context"><label>Participant<select aria-label="Workspace participant" value={participant.id} onChange={e => changeParticipant(e.target.value)}>{!availablePeople.some(p => p.id === participant.id) && <option value={participant.id}>{participant.id} (outside filter)</option>}{availablePeople.map(p => <option key={p.id} value={p.id}>{p.id}{p.name!==p.id?' · '+p.name:''}</option>)}</select></label><label>Task<select aria-label="Current observation" value={observation.id} onChange={e => setObservationId(e.target.value)}>{study.observations.filter(o => o.participantId === participant.id).map(o => <option key={o.id} value={o.id}>{[o.task,o.condition,o.order?'Order '+o.order:'',o.trial>1?'#'+o.trial:''].filter((v,i,a)=>v&&a.indexOf(v)===i).join(' · ')} · {clock(o.start)}–{clock(o.end)}</option>)}</select></label>{!!session.recordings.length&&<label className="qv-file-link">+ Camera<input hidden aria-label="Add camera" type="file" accept="video/*,audio/*" onChange={e=>{if(e.target.files?.[0])void addView(e.target.files[0]);e.target.value=''}}/></label>}<button className="qv-button" onClick={onImport}><Plus size={13}/>Import</button></div>
    <div className="qv-research-layout"><div className="qv-research-main">
      {(session.recordings.length>0||board.length>0)&&<section className="qv-panel qv-material-board">{(board.length!==1||session.recordings.length>1)&&<header className="qv-panel-heading"><div><Layers size={17}/><strong>Recordings</strong></div><div className="qv-actions"><select aria-label="Workspace layout" value={layout} onChange={e => setLayout(e.target.value)}><option value="adaptive">Adaptive grid</option><option value="stacked">Stacked</option><option value="columns">Side by side</option></select><button className="qv-text-button" onClick={() => changeBoard(session.recordings.map(r => r.id))}>All cameras</button></div></header>}
        {!board.length && <div className="qv-empty qv-board-empty"><Layers size={32}/><p>Add recordings or reference materials from the right.</p><span>Videos play here; reference materials can be placed on either side.</span></div>}
        <div className={`qv-board-grid ${layout}`}>{board.map((material, index) => { const recording = session.recordings.find(r => r.id === material.id); return <article key={material.id} className="qv-board-tile"><header><span>{material.kind === 'audio' ? <FileAudio size={14}/> : material.kind === 'image' ? <FileImage size={14}/> : material.kind === 'text' ? <FileText size={14}/> : <Video size={14}/>}<strong title={material.label}>{material.label}</strong></span><div><button className="qv-icon-button" disabled={index === 0} aria-label={`Move ${material.label} left`} onClick={() => { const ids = [...boardIds]; const a=ids.indexOf(board[index-1].id),b=ids.indexOf(material.id);[ids[a],ids[b]]=[ids[b],ids[a]]; changeBoard(ids); }}><ArrowLeft size={12}/></button><button className="qv-icon-button" aria-label={`View only ${material.label}`} onClick={() => changeBoard([material.id])}><Maximize2 size={12}/></button><button className="qv-icon-button" aria-label={`Remove ${material.label} from workspace`} onClick={() => changeBoard(boardIds.filter(id => id !== material.id))}><X size={13}/></button></div></header>
          {recording ? <TaskRecording recording={recording} time={time} observation={observation} master={activeRecordings[0]?.id === recording.id} muted={audioId !== recording.id} assignRef={v => { players.current[recording.id] = v; }} sync={sync} stop={stop} onRelink={file => void relink(recording, file)}/> : <MaterialViewer material={material} study={study} setStudy={setStudy} sessionId={session.id} observationStart={observation.start} observationEnd={observation.end} time={time} seek={seekAll} onPlay={stop} onRelink={file => void relink(material, file)} side="left"/>}
          {session.recordings.length>1&&<footer>{recording ? <><span>Task time</span><label>Offset<input aria-label={`${recording.label} time offset`} type="number" step="0.1" value={recording.offset} onChange={e => { stop(); const offset = Number(e.target.value); setStudy(p => ({ ...p, sessions: p.sessions.map(s => s.id === session.id ? { ...s, recordings: s.recordings.map(r => r.id === recording.id ? { ...r, offset } : r) } : s) })); const v = players.current[recording.id]; if (v) v.currentTime = Math.max(0, time + offset); }}/><span>s</span></label></> : <span>{material.kind === 'audio' || material.kind === 'video' ? 'Independent reference clock' : material.kind === 'text' ? 'Text' : 'Reference'}</span>}</footer>}
        </article>; })}</div>
        <div className="qv-transport"><button className="qv-icon-button" disabled={!activeRecordings.length} aria-label="Back to observation start" onClick={() => seekAll(observation.start)}><SkipBack size={16}/></button><button className="qv-play" disabled={!activeRecordings.length} aria-label={playing ? 'Pause' : 'Play'} onClick={() => void togglePlay()}>{playing ? <Pause size={16}/> : <Play size={16}/>}</button><span className="qv-time">{clock(time)}<span>/ {clock(observation.end)}</span></span><input aria-label="Playback position" disabled={!activeRecordings.length} type="range" min={observation.start} max={observation.end} step="0.05" value={time} onChange={e => {setClipEnd(undefined);seekAll(Number(e.target.value))}}/><label className="qv-audio-source"><Volume2 size={13}/><select aria-label="Audio source" value={audioId} onChange={e => setAudioId(e.target.value)}><option value="">Muted</option>{activeRecordings.map(r => <option value={r.id} key={r.id}>{r.label}</option>)}</select></label></div>
        {!activeRecordings.length && <p className="qv-inline-note">No task recording in the workspace. Independent interviews use their own controls; temporal task coding is paused.</p>}
      </section>}
      <OutcomeStrip study={study} setStudy={setStudy} o={observation} compare={compare} seek={seekAll}/>
      {below.map(m=><section key={m.id} className="qv-panel ws-below">
        <header className="qv-panel-heading"><strong>{m.label}</strong><button className="qv-icon-button" aria-label={'Unpin '+m.label} onClick={()=>addToBoard(m)}><X size={14}/></button></header>
        <MaterialViewer material={m} study={study} setStudy={setStudy} sessionId={session.id} observationStart={observation.start} observationEnd={observation.end} time={time} seek={seekAll} onPlay={stop} onRelink={file=>void relink(m,file)} side="left"/>
      </section>)}
      {!session.recordings.length&&<section className="qv-panel static-case"><WorkspaceCodes {...{study,setStudy,notify}}/><Result study={study} o={observation} large/>{materials.filter(m=>m.kind==='text'&&m.sessionId===session.id&&!m.recordingId&&m.id!==observation.outcome?.materialId&&!boardIds.includes(m.id)).map(m=><MaterialViewer key={m.id} material={m} study={study} setStudy={setStudy} sessionId={session.id} observationStart={0} observationEnd={0} time={0} seek={()=>{}} onPlay={stop} onRelink={file=>void relink(m,file)} side="left"/>)}</section>}
      {!!session.recordings.length&&<><section className="qv-panel qv-scope-coding"><header className="qv-panel-heading"><div><Bookmark size={16}/><strong>Coding</strong></div><WorkspaceCodes {...{study,setStudy,notify,stream}} onOpen={stop} onSaved={c=>{if(stream)setStream(streamOf(c))}}/><select aria-label="Coding stream" value={stream} onChange={e=>{setStream(e.target.value);setEvidenceCode('all');setPending(null)}}><option value="">All streams</option>{streamsOf(study).map(name=><option key={name}>{name}</option>)}</select></header>{session.recordings.length>1&&<div className="qv-coding-targets"><label>Recordings<select aria-label="Coding scope" value={scope} onChange={e => { setPending(null); setScope(e.target.value as 'workspace' | 'selected'); }}><option value="workspace">All visible</option><option value="selected">Choose cameras</option></select></label><span>{targets.length} {targets.length === 1 ? 'view' : 'views'} selected</span><div>{session.recordings.map(r => <label className={`qv-target-chip ${targets.includes(r.id) ? 'selected' : ''}`} key={r.id}><input type="checkbox" aria-label={`Code ${r.label}`} checked={targets.includes(r.id)} disabled={scope === 'workspace'} onChange={e => { setPending(null); setSelectedIds(ids => e.target.checked ? [...ids, r.id] : ids.filter(id => id !== r.id)); }}/>{r.label}</label>)}</div></div>}
        {streamsOf(study).filter(name=>(!stream||name===stream)&&activeCodes.some(c=>streamOf(c)===name)).map(name=><div key={name} className="qv-code-palette"><b>{name}</b>{activeCodes.filter(c=>streamOf(c)===name).map(code => <button key={code.id} disabled={!targets.length || !activeRecordings.length} className={`qv-code-chip ${pending?.code.id === code.id ? 'recording' : ''}`} title={code.label+ (code.kind==='point'?' · Point':' · Duration')} style={{ '--code-color': code.color } as React.CSSProperties} onClick={() => activate(code)}><span style={{ background: code.color }}>{code.kind === 'point' ? <Radio size={13}/> : <Bookmark size={13}/>}</span><strong>{code.label}</strong><small>{code.kind === 'point' ? 'Point' : pending?.code.id === code.id ? 'End segment' : 'Duration'}</small></button>)}</div>)}
        <div className="qv-coding-note"><input aria-label="Coding note" placeholder="Note for next code…" value={memo} onChange={e => setMemo(e.target.value)}/><FileText size={15}/></div>
        <WorkspaceNotes study={study} setStudy={setStudy} key={observation.id} o={observation} time={time} targets={targets} jump={n=>jump(n.start!,n.recordingIds,n.end)}/>
        {pending && <div className="qv-interval-draft"><span>Marking {pending.code.label} · {pending.ids.length} views</span><label>Start<input aria-label="Segment start" type="number" step="0.1" value={pending.start} onChange={e => setPending(p => p ? { ...p, start: Number(e.target.value) } : null)}/></label><label>End<input aria-label="Segment end" type="number" step="0.1" value={intervalEnd} onChange={e => setIntervalEnd(Number(e.target.value))}/></label><button className="qv-button qv-primary" onClick={() => { if (addEvidence(pending.code, pending.start, intervalEnd, pending.ids)) setPending(null); }}><Check size={14}/>Save interval</button><button className="qv-icon-button" aria-label="Cancel segment" onClick={() => setPending(null)}><X size={15}/></button></div>}
      </section>
      <section className="qv-panel qv-timeline"><header className="qv-panel-heading"><strong>Coding timeline</strong><select aria-label="Evidence recording filter" value={evidenceSource} onChange={e => setEvidenceSource(e.target.value)}><option value="all">All task views</option>{session.recordings.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}</select></header><div className="qv-timeline-body"><div className="qv-ruler"><span/>{[0, 1, 2, 3, 4].map(i => <span key={i}>{clock(observation.start + (observation.end - observation.start) * i / 4)}</span>)}</div>{activeCodes.map(c => <div className="qv-timeline-row" key={c.id}><span><i style={{ background: c.color }}/>{c.label}</span><div className="qv-track" onClick={e => { const rect = e.currentTarget.getBoundingClientRect(); seekAll(observation.start + (e.clientX - rect.left) / rect.width * (observation.end - observation.start)); }}>{evidence.filter(e => study.assignments.some(a => a.evidenceId === e.id && a.codeId === c.id)).map(e => <button aria-label={`${c.label} ${clock(e.start)}`} title={`${c.label}: ${(e.recordingIds ?? []).map(id => session.recordings.find(r => r.id === id)?.label).join(', ')}`} key={e.id} className={e.end === undefined ? 'qv-point-mark' : 'qv-interval-mark'} style={{ left: `${(e.start - observation.start) / (observation.end - observation.start) * 100}%`, ...(e.end !== undefined ? { width: `${(e.end - e.start) / (observation.end - observation.start) * 100}%` } : {}), background: c.color }} onClick={event => { event.stopPropagation(); seekAll(e.start); }}/>) }<i className="qv-playhead" style={{ left: `${(time - observation.start) / (observation.end - observation.start) * 100}%` }}/></div></div>)}</div></section>
      <section className="qv-panel qv-workspace-evidence"><header className="qv-panel-heading"><strong>Evidence · {evidence.length}</strong><select aria-label="Filter evidence by code" value={evidenceCode} onChange={e => setEvidenceCode(e.target.value)}><option value="all">All codes</option>{study.codes.map(c => <option key={c.id} value={c.id}>{streamOf(c)} · {c.label}</option>)}</select></header><div>{evidence.map(e => <article key={e.id}><button className="qv-evidence-seek" onClick={() => seekAll(e.start)}><span className="qv-mono">{clock(e.start)}{e.end !== undefined && `–${clock(e.end)}`}</span><Play size={12}/></button><div className="qv-evidence-labels">{study.assignments.filter(a => a.evidenceId === e.id).map(a => { const c = study.codes.find(c => c.id === a.codeId)!; return <span key={a.id} title={streamOf(c)+' · v'+a.codeVersion} style={{ color: c.color }}><select className="ws-recode" aria-label={'Recode '+c.label+' on '+e.id} value={c.id} onChange={event=>{
        const selected=allCodes.find(x=>x.id===event.target.value);
        if(selected)setStudy(s=>({...s,assignments:s.assignments.map(x=>x.id===a.id?{...x,codeId:selected.id,codeVersion:selected.version}:x)}));
      }}><option value={c.id}>{c.label}</option>{allCodes.filter(x=>x.kind===c.kind&&!study.assignments.some(y=>y.evidenceId===e.id&&y.codeId===x.id)).map(x=><option key={x.id} value={x.id}>{streamOf(x)} · {x.label}</option>)}</select>{study.assignments.filter(x=>x.evidenceId===e.id).length>1&&<button aria-label={'Remove '+c.label+' from clip'} onClick={()=>setStudy(s=>({...s,assignments:s.assignments.filter(x=>x.id!==a.id)}))}><X size={12}/></button>}</span>; })}</div><div className="qv-evidence-sources">{e.recordingIds?.map(id => <span className="qv-tag" key={id}><Video size={10}/>{session.recordings.find(r => r.id === id)?.label}</span>)}</div><textarea aria-label={`Evidence ${e.id} note`} value={e.memo} placeholder="Add an interpretation…" onChange={event => setStudy(p => ({ ...p, evidence: p.evidence.map(x => x.id === e.id ? { ...x, memo: event.target.value } : x) }))}/><div className="qv-evidence-bottom"><LinkClip o={observation} id={e.id} setStudy={setStudy}/><select aria-label={`For evidence ${e.id} add code`} value="" onChange={event => { const c = study.codes.find(x => x.id === event.target.value)!; setStudy(p => ({ ...p, assignments: [...p.assignments, { id: uid('assignment'), evidenceId: e.id, codeId: c.id, codeVersion: c.version }] })); }}><option value="">+ Add code</option>{allCodes.filter(c => c.kind === (e.end === undefined ? 'point' : 'interval') && !study.assignments.some(a => a.evidenceId === e.id && a.codeId === c.id)).map(c => <option key={c.id} value={c.id}>{streamOf(c)} · {c.label}</option>)}</select><button className="qv-icon-button" aria-label={`Delete evidence ${e.id}`} onClick={async () => { if (await confirmAction('Delete this evidence and its coding assignments?')) setStudy(p => removeEvidence(p,e.id)); }}><Trash2 size={13}/></button></div></article>)}</div></section>
      <label className="qv-review-status"><input type="checkbox" checked={observation.reviewed} onChange={e => setStudy(p => ({ ...p, observations: p.observations.map(o => o.id === observation.id ? { ...o, reviewed: e.target.checked } : o) }))}/>Coding complete</label></>}
    </div>
    <MaterialDock observation={observation} configureAI={configureAI} materials={materials} boardIds={boardIds} addToBoard={addToBoard} study={study} setStudy={setStudy} sessionId={session.id} participantId={participant.id} observationStart={observation.start} observationEnd={observation.end} time={time} seek={t=>jump(t)} stop={stop} relink={(material, file) => void relink(material, file)}/></div>
  </>;
}
function TaskRecording({ recording, time, observation, master, muted, assignRef, sync, stop, onRelink }: { recording: Recording; time: number; observation: Observation; master: boolean; muted: boolean; assignRef: (media: HTMLMediaElement | null) => void; sync: (time: number) => void; stop: () => void; onRelink: (file: File) => void }) {
  const source = useFileSource(recording.fileKey, recording.src), ref = useRef<HTMLMediaElement | null>(null);
  const mediaTime = time + recording.offset;
  const unavailable = mediaTime < 0 || recording.duration !== undefined && mediaTime >= recording.duration;
  const props = { src: source, muted, preload: 'metadata', onLoadedMetadata: () => { if (ref.current) ref.current.currentTime = Math.max(0, Math.min(mediaTime, ref.current.duration || 0)); }, onTimeUpdate: master ? () => { if (ref.current) sync(ref.current.currentTime - recording.offset); } : undefined, onEnded: master ? stop : undefined };
  return <div className="qv-task-recording"><div className={`qv-task-media ${recording.kind === 'audio' ? 'audio' : ''}`}>{source ? recording.kind === 'audio' ? <><FileAudio size={42}/><span>Audio-only task recording</span><div className="qv-waveform" aria-hidden="true">{Array.from({ length: 24 }, (_, i) => <i key={i} style={{ height: 8 + (i * 17 % 35) }}/>)}</div><audio {...props} ref={media => { ref.current = media; assignRef(media); }}/></> : <video {...props} playsInline ref={media => { ref.current = media; assignRef(media); }}/> : <div className="qv-video-empty"><Video size={30}/><span>Link the original recording</span></div>}{unavailable && <div className="qv-unavailable-frame">No recording at this task time</div>}<span className="qv-video-stamp">{clock(Math.max(0, mediaTime))}</span></div><div className="qv-recording-source"><label className="qv-file-link">Replace<input aria-label={'Replace recording '+recording.label} hidden type="file" accept="video/*,audio/*" onChange={e => { if (e.target.files?.[0]) onRelink(e.target.files[0]); e.target.value=''; }}/></label></div></div>;
}

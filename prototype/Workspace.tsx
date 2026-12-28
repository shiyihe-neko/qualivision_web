import ContextField from './ContextField';
import {addRecording} from './fileChanges';
import {conditionTask} from './taskContext';
import {personLabel} from './model';
import {usePanelLayout} from './WorkspaceLayout';
import {canPinBelowVideo,codedIds,recordingLabel,shortRecording,compactFileName} from './recordingEvidence';
import {collectEvidence,evidenceForRecording,setExcerptClipLink,type RecordItem} from './sourceEvidence';
import EvidenceMatch,{type RenderMatch} from './EvidenceMatch';
import TextReader,{type ExcerptDraft} from './TextReader';
import {detachParent} from './clipParents';
import StreamVersions from './VersionPanel';
import {recordRemovals} from './clipRelations';
import {storagePrefix} from './site';
import {displayClipRange} from './clipEditing';
import {EvidencePlayer} from './EvidencePlayer';
import {ClockField} from './RangeTimeline';
import {CutSummary} from './WorkspaceRanges';
import {codesForSelection} from './selectionMarks';
import {liveCodingStep,cutImpact,cutWithCoding} from './rangeCoding';
import {cutProblem,restoreRange,mergedCuts,skipCuts,intersectsCut,playbackSpans,elapsedTime} from './workspaceCuts';
import {type ClipWindow,saveExcerpt} from './evidencePlayback';
import {CodingTimeline,EvidenceList} from './CodingViews';
import {codeLabel,bookOf,booksOf,canRecode,canShareClip} from './codeGroups';
import {workspaceSelection,participantTarget} from './workspaceSelection';
import Help from './Help';
import {appliesTo,scopeCaption} from './scopes';
import {useDraftWarning} from './libraryStorage';
import React, { useEffect, useRef, useState } from 'react';
import { Pencil, SquareDashedMousePointer, ChevronDown, Ellipsis, ArrowLeft, ArrowRight, Check, FileAudio, FileImage, FileText, FolderOpen, Layers, Link2, Maximize2, Pause, Play, Plus, SkipBack, Tag, Trash2, Video, Volume2, Volume1, VolumeX, X } from 'lucide-react';
import { clock, Code, Evidence, Material, Observation, Recording, Session, Study, uid } from './model';
import { confirmAction } from './dialogs';
import { matchesTags, participantMaterials } from './materials';
import {WorkspaceCodes} from './Codebook';
import WorkspaceNotes,{CodingNotes} from './WorkspaceNotes';
import {saveCodingNote} from './codingNotes';
import {markStream,streamStatus} from './streamReviews';
import {useFiles} from './fileContext';
import {applyPlayback,initialPlayback,playbackRates,volumeAt,type Playback} from './playback';
import {playlist,atPosition,Part} from './playlist';
import './workspace.css';
import './workspaceFinish.css';
import './rangeFocus.css';
import { mediaDuration, storeFiles, useRecordingSource } from './fileStore';
import MaterialViewer from './MaterialViewer';
import MaterialDock from './MaterialDock';
import ParticipantTagFilter from './ParticipantTagFilter';

import {OutcomeStrip, LinkClip, InterviewOutcomeToggle} from './Outcome';
import {removeEvidence, streamOf} from './outcomes';

interface Props { filterTags: string[]; setFilterTags: (tags: string[]) => void; study: Study; setStudy: React.Dispatch<React.SetStateAction<Study>>; observationId: string; setObservationId: (id: string) => void; seek: { clipId?:string; observationId?:string; time: number; tick: number; recordingIds?: string[] }; notify: (s: string) => void; onImport: () => void; configureAI: () => void }
export default function Workspace(props: Props) {
  const [playback,setPlayback]=useState(initialPlayback);
  const observation = props.study.observations.find(o => o.id === props.observationId) ?? props.study.observations[0];
  const referenceId=props.observationId.startsWith('materials:')?props.observationId.slice(10):!observation?props.study.participants.find(p=>props.study.materials?.some(m=>m.participantId===p.id))?.id:'';
  if(referenceId&&props.study.participants.some(p=>p.id===referenceId))
    return <ReferenceWorkspace key={referenceId} {...props} participantId={referenceId}/>;
  if (!observation) return <div className="qv-empty-study qv-panel"><FolderOpen size={38}/><h2>Add files<Help label="Add files">Choose a study folder for a batch, or add one participant from a folder or selected files.</Help></h2><button className="qv-button qv-primary" onClick={props.onImport}><Plus size={16}/>Import files</button></div>;
  const session = props.study.sessions.find(s => s.id === observation.sessionId)!;
  return <WorkspaceContent key={JSON.stringify([props.study.id,observation.id,...session.recordings.map(r=>[r.id,r.fileKey])])} {...props} {...{playback,setPlayback}} observation={observation} session={session}/>;
}
function workspacePeople(study:Study,tags:string[]){
  const ids=new Set(study.observations.map(o=>o.participantId));
  for(const m of study.materials??[])if(m.role!=='primary')ids.add(m.participantId);
  return study.participants.filter(p=>ids.has(p.id)&&matchesTags(p.tags,tags))
    .map(p=>({id:p.id,label:p.name||p.id,title:personLabel(p)}));
}

function ReferenceWorkspace({study,setStudy,participantId,setObservationId,notify,filterTags,setFilterTags}:Props&{participantId:string}){
  const fileManager=useFiles();
  const sources=participantMaterials(study,participantId).filter(m=>m.role!=='primary');
  const [active,setActive]=useState(sources.find(s=>s.interview)?.id??sources[0]?.id);
  const m=sources.find(s=>s.id===active)??sources[0];
  const people=workspacePeople(study,filterTags);
  const changeParticipant=(id:string)=>setObservationId(participantTarget(study.observations,id)?.id??'materials:'+id);
  useEffect(()=>{
    if(people.length&&!people.some(p=>p.id===participantId))changeParticipant(people[0].id);
  },[filterTags.join('\0'),participantId,study.participants]);
  const tags=<ParticipantTagFilter study={study} selected={filterTags} onChange={setFilterTags}/>;
  if(!people.length)return <>{tags}<div className="qv-empty-study qv-panel"><h2>No participants match these tags</h2></div></>;
  return <>
    {tags}
    <div className="qv-contextbar qv-participant-context">
      <ContextField label="Participant" options={people} value={participantId} change={changeParticipant}/>
      <button className="qv-icon-button" title="Edit participant, task and file names" aria-label="Edit display names" onClick={()=>fileManager.names({initial:'participants',focus:participantId})}><Pencil size={14}/></button>
      <ContextField label="Material" options={sources.map(f=>({id:f.id,label:scopeCaption(f)+' · '+compactFileName(f.label)}))} value={m?.id??''} change={setActive}/>
      {m&&<button className="qv-text-button" onClick={()=>fileManager.open({m,action:'menu'})}>File options</button>}
      {m&&<InterviewOutcomeToggle study={study} setStudy={setStudy} id={m.id}/>}{m?.kind!=='text'&&<WorkspaceCodes {...{study,setStudy,notify}}/>}
    </div>
    <div className="qv-research-layout"><section className="qv-panel se-dock">{m?.kind==='text'?<TextReader key={m.id} {...{study,setStudy,notify}} material={m} time={0} seek={()=>{}} stop={()=>{}}/>:m&&<MaterialViewer key={m.id} material={m} study={study} setStudy={setStudy} sessionId="" observationStart={0} observationEnd={0} time={0} seek={()=>{}} onPlay={()=>{}} onRelink={file=>fileManager.open({m,action:'restore',file})} side="left"/>}</section><aside><WorkspaceNotes study={study} setStudy={setStudy} o={{participantId}}/></aside></div>
  </>;
}
function WorkspaceContent({ study, setStudy, setObservationId, seek, notify, configureAI, observation, session, filterTags, setFilterTags, playback, setPlayback }: Props & { playback:Playback; setPlayback:React.Dispatch<React.SetStateAction<Playback>>; observation: Observation; session: Session }) {
  const [original,setOriginal]=useState(false);
  const cuts=React.useMemo(()=>mergedCuts(observation.workspaceCuts??[],observation.start,observation.end),[observation.workspaceCuts,observation.start,observation.end]);
  const skipped=original?[]:cuts;
  const [time, setTime] = useState(()=>skipCuts(observation.start,cuts)), [playing, setPlaying] = useState(false);
  const playingRef = useRef(false), players = useRef<Record<string, HTMLMediaElement | null>>({});
  const orderKey=storagePrefix+'qv-order:'+study.id+':'+session.id;
  function recordingOrder(){
    const ids=session.recordings.map(r=>r.id);
    try{
      const saved=JSON.parse(localStorage.getItem(orderKey)??'[]');
      if(Array.isArray(saved))return [...new Set([...saved.filter(id=>ids.includes(id)),...ids])];
    }catch{}
    return ids;
  }
  const [boardIds, setBoardIds] = useState<string[]>(recordingOrder);
  const sourceLabel=(r:Recording)=>shortRecording(session.recordings,r.id);
  const [videoTools,showVideoTools]=useState(false);
  const [showOffsets,setShowOffsets]=useState(false);
  const [layout, setLayout] = useState('adaptive'), [audioId, setAudioId] = useState(session.recordings[0]?.id ?? '');
  const [selectedIds,setSelectedIds]=useState<string[]|null>(null);
  const [pending, setPending] = useState<{ code: Code; start: number; ids: string[] } | null>(null), [intervalEnd, setIntervalEnd] = useState<number>();
  useDraftWarning(!!pending);
  const [evidenceCode, setEvidenceCode] = useState('all'), [evidenceSource, setEvidenceSource] = useState('all');
  const participant = study.participants.find(p => p.id === observation.participantId)!;
  const materials = participantMaterials(study, participant.id).filter(m=>m.role==='primary'||m.recordingId||appliesTo(m,observation));
  const activeRecordings = boardIds.flatMap(id => session.recordings.find(r => r.id === id) ?? []);
  const selectedMaterials = boardIds.flatMap(id => materials.find(m => m.id === id) ?? []);
  const board=selectedMaterials.filter(m=>m.kind!=='text');
  const hiddenCount=session.recordings.length-activeRecordings.length;
  const hasRecordingSettings=session.recordings.length>1||board.length>1;
  const below=selectedMaterials.filter(canPinBelowVideo);
  const [scriptHost,setScriptHost]=useState<HTMLDivElement|null>(null);
  const fileManager=useFiles();
  const [savedSelection,setSelection]=useState<ClipWindow>();
  // Keep the selection for the range editor without constraining ordinary playback or coding.
  const [focusHeight,setFocusHeight]=useState<number>();
  const focused=focusHeight!==undefined;
  const focusTrigger=useRef<HTMLButtonElement>(null);
  const workspaceFilters=useRef<{source:string}>();
  const selection=focused?savedSelection:undefined;
  const [repeat,setRepeat]=useState(false);
  const [previewId,setPreviewId]=useState('');
  const [previewSource,setPreviewSource]=useState<string>();
  const excerptDrafts=useRef(new Map<string,ExcerptDraft>());
  const [passage,showPassage]=useState<{row:Pick<RecordItem,'material'|'annotation'>}>();
  const [textTarget,setTextTarget]=useState<{id:string}>();
  const showText=(id:string)=>{stop();panels.show('text');if(below.length)panels.show('video');setTextTarget({id})};
  const preview=study.evidence.find(e=>e.id===previewId&&e.observationId===observation.id);
  function playClip(e:Evidence,preferred?:string){
    const ids=codedIds(session.recordings,e);
    const source=preferred??part?.id??(evidenceSource!=='all'?evidenceSource:undefined);
    setPreviewSource(source&&ids.includes(source)?source:undefined);
    stop();setClipEnd(undefined);setPreviewId(e.id)
  }
  const [clipEnd,setClipEnd]=useState<number>();
  const pref=storagePrefix+'qv-playback:'+study.id+':'+session.id;
  const [inOrder,setInOrder]=useState(()=>{try{return localStorage.getItem(pref)==='sequence'}catch{return false}});
  const [partId,setPartId]=useState('');
  const audioSource=activeRecordings.find(r=>r.id===audioId)??activeRecordings[0];
  const volume=playback.muted?0:playback.volume;
  const whole=observation.start===0&&observation.end===session.duration&&study.observations.filter(o=>o.sessionId===session.id).length===1;
  const {parts,total}=playlist(activeRecordings,observation,whole);
  const sequential=inOrder&&session.recordings.length>1&&!!parts.length;
  const part=sequential?(parts.find(p=>p.id===partId)??parts[0]):undefined;
  const partIndex=part?parts.indexOf(part):0;
  const startAt=part?.from??observation.start, endAt=part?.to??observation.end;

  const timelineEnd=Math.max(observation.end,endAt);
  const cutPlayback=cuts.length?playbackSpans(part?parts:[{id:observation.id,from:startAt,to:endAt}],cuts):undefined;
  const edited=original?undefined:cutPlayback;
  const positionNow=edited?elapsedTime(edited.spans,part?.id??observation.id,time):part?part.begin+time-part.from:time;
  const positionEnd=edited?.total??(part?total:observation.end);
  const transportTime=selection?Math.min(selection.end,Math.max(time,selection.start)):positionNow;
  const targets=part?[part.id]:selectedIds??activeRecordings.map(r=>r.id);
  function chooseRecordings(ids:string[]){
    setSelectedIds(ids);
    setPending(prev=>prev?{...prev,ids}:null);
  }
  const stop = () => { playingRef.current = false; Object.values(players.current).forEach(v => v?.pause()); setPlaying(false); };
  function positionPart(p:Part,t:number,resume=false,omit=skipped){
    stop();
    const next=Math.min(p.to,skipCuts(Math.max(p.from,t),omit));
    setTime(next);setPartId(p.id);
    const r=session.recordings.find(r=>r.id===p.id)!;
    const player=players.current[p.id];
    if(!player?.src){if(resume)notify('Recording unavailable. Restore the original in Manage files.');return}
    player.currentTime=next+r.offset;
    if(resume){
      applyPlayback(player,playback,true);
      playingRef.current=true;setPlaying(true);
      void player.play().catch(e=>{if(e.name!=='AbortError'){stop();notify('Cannot play this recording. Check the file.')}});
    }
  }
  const seekAll = (value:number,omit=skipped) => {
    if(part){positionPart(part,value,playingRef.current,omit);return}
    const t = skipCuts(Math.max(observation.start, Math.min(value, observation.end)),omit); setTime(t);
    activeRecordings.forEach(r => { const v = players.current[r.id]; if (v && Number.isFinite(v.duration)) v.currentTime = Math.max(0, Math.min(t + r.offset, v.duration)); });
  };
  function clearSelection(){
    if(selection){stop();setClipEnd(undefined)}
    setSelection(undefined);setRepeat(false);
  }
  function selectTime(range?:ClipWindow){
    stop();setClipEnd(undefined);setSelection(range);setRepeat(false);
  }
  async function deleteSelection(){
    if(!selection||pending)return false;
    const problem=cutProblem(observation,selection);
    if(problem){notify(problem);return false}
    stop();
    const count=cutImpact(study,observation.id,selection);
    const scope='Remove '+clock(selection.start)+'–'+clock(selection.end)+' from playback across this task’s recordings?';
    const detail=count?' This affects '+count+' video mark'+(count===1?'':'s')+'. Only the portions outside the range will remain.':'';
    if(!await confirmAction(scope+detail+' Original files stay intact. Undo restores the entire edit.'))return false;
    commitCoding(cutWithCoding(study,observation.id,selection));
    clearSelection();setOriginal(false);
    seekAll(selection.end,mergedCuts([...cuts,selection],startAt,endAt));
    notify('Range removed · Undo to restore video and coding');
    return true;
  }
  function jump(t:number,recordingIds?:string[],end?:number,scrollToPlayer=true){
    clearSelection();
    stop();setClipEnd(end);
    const dest=recordingIds?.length&&sequential?playlist(session.recordings,observation,whole).parts.find(p=>recordingIds.includes(p.id)):undefined;
    if(recordingIds?.length){
      setBoardIds(ids=>[...new Set([...ids,...recordingIds])]);setAudioId(prev=>recordingIds.includes(prev)?prev:recordingIds[0]);
    }
    // Following a source link should never silently land on a different event.
    const reveal=intersectsCut(skipped,t,end);
    if(reveal)setOriginal(true);
    if(dest)positionPart(dest,t,false,reveal?[]:skipped);else seekAll(t,reveal?[]:skipped);
    if(scrollToPlayer)document.querySelector('.qv-material-board')?.scrollIntoView({block:'nearest'});
  }
  useEffect(() => {
    if(seek.observationId && seek.observationId!==observation.id)return;
    const ids=seek.recordingIds?.filter(id=>session.recordings.some(r=>r.id===id));
    if(ids?.length)jump(seek.time,ids);else {stop();seekAll(seek.time)}
    if(seek.clipId){setPreviewSource(undefined);setPreviewId(seek.clipId)}
  }, [seek.tick]);
  useEffect(()=>{setPending(null);clearSelection()},[part?.id,original]);
  useEffect(() => () => { Object.values(players.current).forEach(v => v?.pause()); }, []);
  function switchPlayback(value:boolean){
    stop();setClipEnd(undefined);setPending(null);
    setInOrder(value);
    try{localStorage.setItem(pref,value?'sequence':'sync')}catch{}
    const first=parts[0];
    if(value&&first)positionPart(first,first.from);
    else {
      const firstTime=skipCuts(observation.start,skipped);
      setTime(firstTime);setPartId('');
      for(const r of activeRecordings){
        const v=players.current[r.id];
        if(v)v.currentTime=Math.max(0,firstTime+r.offset);
      }
    }
  }
  function finishPart(){
    if(!part||!playingRef.current)return;
    const next=parts[partIndex+1];
    if(next&&!pending&&clipEnd===undefined){positionPart(next,next.from,true);return}
    stop();setTime(part.to);setClipEnd(undefined);
    if(pending){setIntervalEnd(part.to);notify('Save this interval before continuing to the next recording.')}
  }
  function advancePastCut(value:number){
    if(!playingRef.current||!skipped.length)return false;
    const next=skipCuts(value,skipped);
    if(next===value)return false;
    if(clipEnd!==undefined&&next>=clipEnd){
      stop();setClipEnd(undefined);seekAll(clipEnd,[]);
    }else if(next>=endAt){
      if(part)finishPart();else {stop();seekAll(endAt)}
    }else seekAll(next);
    return true;
  }
  function reachEnd(end:number){
    if(selection&&end===selection.end&&playingRef.current&&pending){
      // Finish once, before a repeat can move the playhead back to the start.
      if(!savePending(end)){stop();setClipEnd(undefined);seekAll(end,[]);return}
    }
    if(repeat&&selection&&playingRef.current&&end===selection.end){
      seekAll(selection.start);return;
    }
    stop();setClipEnd(undefined);seekAll(end,[]);
  }
  const sync = (value: number) => {
    if(clipEnd!==undefined&&value>=clipEnd&&playingRef.current){reachEnd(clipEnd);return}
    if(advancePastCut(value))return;
    const t = Math.max(startAt, Math.min(value, endAt)); setTime(t);
    if(part){if(value>=part.to)finishPart();return}
    activeRecordings.slice(1).forEach(r => { const v = players.current[r.id]; if (!v || !Number.isFinite(v.duration)) return;
      const expected = t + r.offset;
      if (expected < 0 || expected >= v.duration) v.pause();
      else { if (Math.abs(v.currentTime - expected) > 0.25) v.currentTime = expected; if (playingRef.current && v.paused) void v.play().catch(() => undefined); }
    });
    if (value >= observation.end) stop();
  };
  // A timeupdate event may arrive after an entire short note has played.
  const masterRecording=part?activeRecordings.find(r=>r.id===part.id):activeRecordings[0];
  useEffect(()=>{
    if(!playing||(!skipped.length&&clipEnd===undefined)||!masterRecording)return;
    const player=players.current[masterRecording.id];
    if(!player)return;
    let frame=0;
    const checkEnd=()=>{
      if(!playingRef.current)return;
      const t=player.currentTime-masterRecording.offset;
      if(clipEnd!==undefined&&t>=clipEnd)reachEnd(clipEnd);
      else advancePastCut(t);
      if(playingRef.current)frame=requestAnimationFrame(checkEnd);
    };
    frame=requestAnimationFrame(checkEnd);
    return ()=>cancelAnimationFrame(frame);
  },[playing,clipEnd,masterRecording,part?.id,original,cuts,pending,selection,repeat,study]);
  const togglePlay = async (preview?:ClipWindow) => {
    if (playingRef.current) { stop(); return; }
    if(preview)setClipEnd(preview.end);
    else if(selection)clearSelection();
    const from=preview?.start??time;
    const bounded=!!preview||(!selection&&clipEnd!==undefined);
    if(part){
      if(!bounded&&from>=part.to-.01){
        if(pending){notify('Save or cancel the interval first.');return}
        const next=parts[partIndex+1]??parts[0];positionPart(next,next.from,true);
      }else positionPart(part,from,true);
      return;
    }
    const master = players.current[activeRecordings[0]?.id];
    if (!master?.src) { notify('Add an available task recording to the workspace first.'); return; }
    const t = skipCuts(!bounded && from >= observation.end - 0.05 ? observation.start : from,skipped);
    seekAll(t); playingRef.current = true; setPlaying(true);
    try {
      await master.play();
      if(!playingRef.current)return;
      activeRecordings.slice(1).forEach(r => { const v = players.current[r.id]; if (v && t + r.offset >= 0 && t + r.offset < v.duration) { v.currentTime = t + r.offset; void v.play().catch(() => undefined); } });
    } catch { stop(); notify('Could not play this recording. Check its format or relink the original file.'); }
  };
  const changeBoard = (ids: string[]) => {
    stop();clearSelection();setClipEnd(undefined);setPending(null);setBoardIds(ids);
    const first=session.recordings.find(r=>ids.includes(r.id));
    if(!ids.includes(audioId))setAudioId(first?.id??'');
    if(inOrder&&(!part||!ids.includes(part.id))){
      const p=playlist(ids.flatMap(id=>session.recordings.find(r=>r.id===id)??[]),observation,whole).parts[0];
      if(p)positionPart(p,p.from);
    }
  };
  function moveLeft(id:string,index:number){
    const ids=[...boardIds],a=ids.indexOf(board[index-1].id),b=ids.indexOf(id);
    [ids[a],ids[b]]=[ids[b],ids[a]];
    changeBoard(ids);
    const views=ids.flatMap(key=>session.recordings.find(r=>r.id===key)??[]);
    const order=recordingOrder(),visible=views.map(r=>r.id);
    let i=0;
    try{localStorage.setItem(orderKey,JSON.stringify(order.map(key=>visible.includes(key)?visible[i++]:key)))}catch{}
    const first=playlist(views,observation,whole).parts[0];
    if(sequential&&first)positionPart(first,first.from);
  }
  const addToBoard = (material: Material, solo = false) => {
    if(material.kind==='text'&&!solo){
      const pinned=boardIds.includes(material.id);
      panels.show(pinned?'text':'video');
      setBoardIds(ids=>pinned?ids.filter(id=>id!==material.id):[...ids,material.id]);
      return;
    }
    if (material.role === 'primary' && material.sessionId !== session.id) {
      const other = study.observations.find(o => o.sessionId === material.sessionId);
      if (other) { setObservationId(other.id); notify('Switched to that recording session. Sessions are not synchronized with each other.'); }
      return;
    }
    changeBoard(solo ? [material.id] : boardIds.includes(material.id) ? boardIds.filter(id => id !== material.id) : [...boardIds, material.id]);
  };
  const syncedInput=useRef<HTMLInputElement>(null);
  const addView=async(file:File)=>{
    stop();
    try{
      const duration=await mediaDuration(file);
      if(!duration)throw Error('Choose a playable video or audio file.');
      const fileKey=uid('file'),id=uid('material');
      const rec:Recording={id,label:file.name,path:file.name,offset:0,fileKey,duration,src:'',kind:file.type.startsWith('audio/')?'audio':'video'};
      await storeFiles([{key:fileKey,file}]);
      setStudy(s=>addRecording(s,observation.participantId,observation.id,rec));
    }catch(e){notify(e instanceof Error?e.message:'Cannot add recording.')}
  };
  const relink=(recording:{id:string},file:File)=>{
    stop();
    const m=materials.find(m=>m.id===recording.id);
    if(m)fileManager.open({m,action:'restore',file});
  };
  // Only allow undo while the last coding edit is still the current project state.

  const [showTools,setShowTools]=useState(false);
  const [coderMode,setCoderMode]=useState<'coders'|'saved'|null>(null);
  const [codingHistory,setCodingHistory]=useState<{before:Study[];after:Study}>();
  const canUndo=codingHistory?.after===study&&codingHistory.before.length>0;
  const commitCoding=(next:Study)=>{
    next=recordRemovals(study,next);
    const before=canUndo?codingHistory.before:[];
    setCodingHistory({before:[...before.slice(-19),study],after:next});
    setStudy(next);
  };
  const detach=async(code:Code,parent:Code)=>{
    stop();
    if(await confirmAction('Make “'+code.label+'” independent? It will no longer count under “'+parent.label+'” in Analysis. Its own children, clips and alternatives will stay the same.')){
      commitCoding(detachParent(study,code.id));
      notify(code.label+' moved to the top level · Clip choices kept');
    }
  };
  const undoCoding=()=>{
    if(!canUndo)return;
    stop();setClipEnd(undefined);
    const previous=codingHistory.before.at(-1)!;
    setCodingHistory({before:codingHistory.before.slice(0,-1),after:previous});
    setStudy(previous);
    notify('Coding edit undone');
  };
  const addEvidence = (code: Code, start: number, end?: number, ids = targets) => {
    if (!activeRecordings.length) { notify('Add a task recording before coding. Reference playback has an independent clock.'); return false; }
    if(intersectsCut(skipped,start,end)){notify('Switch to Original to code across excluded time.');return false}
    if (start < startAt || start >= endAt || end !== undefined && (end <= start || end > endAt)) { notify('Use a valid interval inside the current observation.'); return false; }
    try {
      commitCoding(saveCodingNote(study,observation.id,{text:'',start,end,ids,limit:endAt,codeId:code.id}));
      if(evidenceSource!=='all'&&!ids.includes(evidenceSource))setEvidenceSource('all');
      notify(code.label+' saved'); return true;
    } catch (e) { notify(e instanceof Error ? e.message : 'Check the coding targets.'); return false; }
  };
  const targetKey=JSON.stringify([...targets].sort());
  const applied=React.useMemo(()=>codesForSelection(study,observation.id,targets,selection),[study,observation.id,targetKey,selection]);
  // Media time is more precise than the browser's throttled timeupdate events.
  function readTime(){
    const player=masterRecording&&players.current[masterRecording.id];
    const now=player?.readyState&&masterRecording?player.currentTime-masterRecording.offset:time;
    return Math.max(selection?.start??startAt,Math.min(selection?.end??endAt,now));
  }
  function savePending(at=readTime()){
    if(!pending||!pending.ids.length)return false;
    const end=intervalEnd??at;
    if(end<=pending.start){notify('Move past the start of the mark first.');return false}
    if(!addEvidence(pending.code,pending.start,end,pending.ids))return false;
    setPending(null);return true;
  }
  function assignEntireRange(code:Code){
    if(!selection||pending||code.kind!=='interval'||applied.has(code.id))return;
    if(addEvidence(code,selection.start,selection.end))setEvidenceCode('all');
  }
  function activate(code:Code){
    const at=readTime();
    const step=liveCodingStep(code.kind,at,selection??{start:startAt,end:endAt},pending?.code.id);
    if(step.type==='point'){
      addEvidence(code,step.at);
    }else if(step.type==='finish'){
      if(pending?.code.id===code.id)savePending(step.at);
    }else{
      if(step.at!==at){
        if(playingRef.current)return;
        seekAll(step.at);
      }
      setPending({code,start:step.at,ids:[...targets]});
      setIntervalEnd(undefined);
    }
  }
  function playSelection(){
    if(!selection)return;
    const {start,end}=selection;
    const at=readTime();
    void togglePlay({start:at>=end-.001?start:at,end});
  }
  const [preferredBook,setBook]=useState('');
  const books=booksOf(study.codes.filter(c=>!c.archived&&!c.deletedAt&&!c.textOnly));
  const book=books.includes(preferredBook)?preferredBook:'';
  const bookCodes=React.useMemo(()=>study.codes.filter(c=>!c.deletedAt&&!c.textOnly),[study.codes]);
  const allCodes=React.useMemo(()=>bookCodes.filter(c=>!c.archived),[bookCodes]);
  const filteredCodes=React.useMemo(()=>bookCodes.filter(c=>!book||bookOf(c)===book),[bookCodes,book]);
  const activeCodes=React.useMemo(()=>filteredCodes.filter(c=>!c.archived&&!c.synthesizedFrom),[filteredCodes]);
  const streams=[...new Set(activeCodes.map(streamOf))];
  const bookStreams=[...new Set(allCodes.filter(c=>!c.synthesizedFrom).map(streamOf))];
  const toolsOpen=showTools||!bookStreams.length;
  const review=(name:string)=>{
    if(!activeCodes.some(c=>streamOf(c)===name&&!c.variantOf))return null;
    const status=streamStatus(study,observation,name);
    return <label className={'stream-complete '+status} title="Mark the entire stream reviewed for this task, across all recordings">
      <input type="checkbox" aria-label={'Mark '+name+' complete'} checked={status==='complete'}
        onChange={e=>{const checked=e.target.checked;setStudy(s=>markStream(s,observation.id,name,checked))}}/>
      {status==='stale'?'Review again':'Complete'}
    </label>;
  };
  const recordingClips=React.useMemo(()=>study.evidence.filter(e=>e.observationId===observation.id&&
      (part?codedIds(session.recordings,e).includes(part.id):evidenceSource==='all'||codedIds(session.recordings,e).includes(evidenceSource)))
      .sort((a,b)=>a.start-b.start),[study.evidence,observation.id,part?.id,evidenceSource,session.recordings]);
  const clipOwner=(id:string)=>{
    const first=study.assignments.find(a=>a.evidenceId===id)!;
    return study.codes.find(c=>c.id===first.codeId)!;
  };
  const timelineClips=React.useMemo(()=>{
    const codeIds=new Set(filteredCodes.map(c=>c.id));
    const matches=new Set(study.assignments.filter(a=>codeIds.has(a.codeId)).map(a=>a.evidenceId));
    return recordingClips.filter(e=>matches.has(e.id));
  },[study.assignments,recordingClips,filteredCodes]);
  const recordingFilter=part?.id??evidenceSource;
  const taskEvidence=React.useMemo(()=>{
    const rows=collectEvidence(study,{observationId:observation.id,participant:observation.participantId});
    return recordingFilter==='all'?rows:evidenceForRecording(rows,observation.sessionId,recordingFilter);
  },[study,observation,recordingFilter]);
  const evidenceCodes=study.codes.filter(c=>!c.deletedAt&&(!book||bookOf(c)===book)&&
    (!c.textOnly||taskEvidence.some(row=>row.code?.id===c.id)));
  const excerpts=taskEvidence.filter(r=>r.annotation&&(!r.code||evidenceCodes.some(c=>c.id===r.code!.id))&&
    (evidenceCode==='all'||r.code?.id===evidenceCode));
  const renderMatch:RenderMatch=(row,visible)=><EvidenceMatch {...{row,study,visible}} task={observation} play={playClip}
    toggle={(id,linked)=>{
      if(excerptDrafts.current.get(row.material!.id)?.annotation.id===row.annotation!.id){
        notify('Save or cancel this excerpt’s draft before changing links.');return;
      }
      try{
        commitCoding(setExcerptClipLink(study,row.material!.id,row.annotation!.id,observation,id,linked));
        notify(linked?'Clip linked · Both time ranges kept':'Clip unlinked · Both sources kept');
      }catch(error){notify(error instanceof Error?error.message:'Unable to update this link.')}
    }}/>;
  const supportingText=React.useMemo(()=>{
    const rows=taskEvidence;
    const clips=new Map(rows.filter(r=>r.clip).map(r=>[r.id,r.clip!.id]));
    const linked=new Map<string,typeof rows>();
    for(const row of rows)for(const id of row.links??[]){
      const clip=clips.get(id);
      if(!clip||!filteredCodes.some(c=>c.id===row.code?.id))continue;
      linked.set(clip,[...(linked.get(clip)??[]),row]);
    }
    return linked;
  },[taskEvidence,filteredCodes]);
  const evidence=React.useMemo(()=>{
    if(evidenceCode==='all')return timelineClips;
    const matches=new Set(study.assignments.filter(a=>a.codeId===evidenceCode).map(a=>a.evidenceId));
    return timelineClips.filter(e=>matches.has(e.id));
  },[timelineClips,study.assignments,evidenceCode]);
  const {conditions,tasks,attempts}=React.useMemo(()=>workspaceSelection(study,observation),[study,observation]);
  const availablePeople=React.useMemo(()=>workspacePeople(study,filterTags),[study,filterTags]);
  const navigate=(id:string)=>{stop();setObservationId(id)};
  const changeParticipant=(id:string)=>navigate(participantTarget(study.observations,id,observation)?.id??'materials:'+id);
  useEffect(() => {
    if (!availablePeople.some(p => p.id === participant.id) && availablePeople.length) changeParticipant(availablePeople[0].id);
  }, [filterTags.join('\0'), participant.id, study.participants]);
  const panels=usePanelLayout(study.id,!!(session.recordings.length||board.length||below.length),true,stop,!!availablePeople.length);
  function openRange(){
    stop();setClipEnd(undefined);
    if(pending)clearSelection();
    else if(savedSelection&&(time<savedSelection.start||time>savedSelection.end))seekAll(savedSelection.start);
    workspaceFilters.current={source:evidenceSource};
    setEvidenceSource('all');
    setFocusHeight(panels.grid.ref.current!.offsetHeight);
  }
  function closeRange(){
    const filters=workspaceFilters.current;
    if(filters){
      setEvidenceSource(filters.source);
      workspaceFilters.current=undefined;
    }
    stop();setClipEnd(undefined);setFocusHeight(undefined);
  }
  React.useLayoutEffect(()=>{
    const root=panels.grid.ref.current;
    if(!root||!focused)return;
    root.scrollTop=0;
    root.focus({preventScroll:true});
    return ()=>{focusTrigger.current?.focus({preventScroll:true})};
  },[focused]);
  function rangeKeys(e:React.KeyboardEvent<HTMLDivElement>){
    if(e.defaultPrevented||(e.target as Element).closest('dialog,.qv-modal-backdrop')||
      e.currentTarget.querySelector('dialog[open],.qv-modal-backdrop'))return;
    if(e.key==='Escape'){e.preventDefault();closeRange()}
    if(e.key==='Tab'){
      const controls=Array.from(e.currentTarget.querySelectorAll<HTMLElement>('button:enabled,input:enabled,select:enabled,textarea:enabled,summary,[tabindex="0"]'))
        .filter(el=>el.tabIndex>=0&&el.getClientRects().length);
      const first=controls[0],last=controls.at(-1);
      if(e.shiftKey&&(e.target===first||e.target===e.currentTarget)){e.preventDefault();last?.focus()}
      if(!e.shiftKey&&e.target===last){e.preventDefault();first?.focus()}
    }
  }
  const openPassage=(row:Pick<RecordItem,'material'|'annotation'|'recordingIds'>,t?:number)=>{
    if(row.annotation&&row.material&&excerptDrafts.current.has(row.material.id)){notify('Save or cancel the current passage first.');return}
    const pinned=below.find(m=>m.id===row.material?.id);
    panels.show(pinned?'video':'text');setTextTarget(undefined);stop();
    if(t!==undefined)jump(t,row.recordingIds);
    showPassage({row});
    requestAnimationFrame(()=>{
      const node=pinned?scriptHost?.querySelectorAll(':scope > section')[below.indexOf(pinned)]:document.querySelector('[data-wp="text"]');
      node?.scrollIntoView({block:'nearest'});
    });
  };
  if (!availablePeople.length) return <><ParticipantTagFilter study={study} selected={filterTags} onChange={tags => { stop(); setFilterTags(tags); }}/><div className="qv-empty-study qv-panel"><h2>No participants match these tags<Help label="Tag filters">Remove a required tag or assign tags in Participants.</Help></h2></div></>;
  return <>
    <ParticipantTagFilter study={study} selected={filterTags} onChange={tags => { stop(); setFilterTags(tags); }}/>
    <div className="qv-contextbar qv-participant-context">
      <ContextField label="Participant" options={availablePeople} value={participant.id} change={changeParticipant}/>
      <button className="qv-icon-button" title="Edit participant, task and file names" aria-label="Edit display names" onClick={()=>{stop();fileManager.names({initial:'participants',focus:participant.id,taskFocus:observation.task})}}><Pencil size={14}/></button>
      <ContextField label="Condition" options={conditions} value={observation.id} change={navigate}/>
      <ContextField label="Task" options={tasks} value={observation.id} change={navigate}/>
      <ContextField label="Attempt" options={attempts} value={observation.id} change={navigate}/>
    </div>
    {focused&&<div style={{height:focusHeight}}><div className="range-shade" aria-hidden="true"/></div>}
    <div className={'qv-research-main wp-layout'+(focused?' range-focus':'')} {...panels.grid}
      {...(focused?{role:'dialog','aria-modal':true,'aria-label':'Select range',tabIndex:-1,onKeyDown:rangeKeys}:{})}>
        {focused&&<header className="range-title">
          <SquareDashedMousePointer size={18}/><strong>Select range</strong>
          <span title={personLabel(participant)+' · '+conditionTask(observation)}>{participant.name||participant.id} · {conditionTask(observation,study)}</span>
          <button className="qv-button qv-primary" onClick={closeRange}>Done</button>
        </header>}
      <section {...panels.panel('video')} className="qv-panel qv-material-board">
        <header className="wp-header recording-tools" {...panels.header('video')}>
          {panels.fold('video')}<strong>Recordings</strong>
          <div className="wp-toolbar">
            {hiddenCount>0?<button type="button" className="qv-text-button wp-action" aria-label="Show all recordings"
              title={'Show all '+session.recordings.length+' recordings'}
              onClick={()=>changeBoard([...recordingOrder(),...boardIds.filter(id=>!session.recordings.some(r=>r.id===id))])}>
              Show all
            </button>:session.recordings.length>1&&<span className="wp-muted">{inOrder?'In sequence':'Synced'}</span>}
            {!!activeRecordings.length&&!coderMode&&<button ref={focusTrigger} className="qv-text-button ws-clip" aria-haspopup="dialog"
              onClick={openRange}>
              <SquareDashedMousePointer size={15}/>Select range
            </button>}
              <input ref={syncedInput} hidden aria-label="Recording file" type="file" accept="video/*,audio/*" onChange={e=>{if(e.target.files?.[0])void addView(e.target.files[0]);e.target.value=''}}/>
              <button type="button" className="qv-text-button wp-action" title="Add a new video or audio file" aria-label="Add video" onClick={()=>syncedInput.current?.click()}>
                <Plus size={14} aria-hidden="true"/>Video
              </button>
            {hasRecordingSettings&&<button className="qv-text-button wp-action" title="Recording settings" aria-label="Recording settings" aria-expanded={videoTools} onClick={()=>showVideoTools(!videoTools)}>Settings</button>}
          </div>{panels.grip('video')}
        </header>
        {hasRecordingSettings&&videoTools&&<div className="qv-actions wp-settings">
            {session.recordings.length>1&&<div className="qv-actions">
              <select aria-label="Recording playback" value={inOrder?'sequence':'sync'} onChange={e=>switchPlayback(e.target.value==='sequence')}>
                <option value="sync">Synchronized</option><option value="sequence">In sequence</option>
              </select>
              <Help label="Recording playback">Synchronized plays visible recordings together. In sequence plays them from left to right. Use the left arrow to reorder. Codes and time notes follow the current recording.</Help>
            </div>}
            {(board.length>1||session.recordings.length>1)&&<select aria-label="Recording layout" value={layout} onChange={e => setLayout(e.target.value)}>
              <option value="adaptive">Adaptive grid</option><option value="stacked">Stacked</option><option value="columns">Side by side</option>
            </select>}
            {!part&&activeRecordings.length>1&&<button className="qv-text-button ws-offset-toggle" aria-expanded={showOffsets}
              onClick={()=>setShowOffsets(open=>!open)}>
              Time offsets{!showOffsets&&activeRecordings.some(r=>r.offset!==0)?' ('+activeRecordings.filter(r=>r.offset!==0).length+')':''}<ChevronDown size={14}/>
            </button>}
        </div>}
        {!board.length && <div className="qv-empty qv-board-empty"><Layers size={32}/><p>Empty board<Help label="Board">Show a recording or pin a file from the transcript panel.</Help></p></div>}
        <div className={`qv-board-grid ${layout}`}>{board.map((material, index) => { const recording = session.recordings.find(r => r.id === material.id); return <article key={material.id} hidden={focused&&(!recording||!!part&&part.id!==recording.id)} className={'qv-board-tile'+(part?.id===material.id?' current-part':'')}><header><span>{material.kind === 'audio' ? <FileAudio size={14}/> : material.kind === 'image' ? <FileImage size={14}/> : material.kind === 'text' ? <FileText size={14}/> : <Video size={14}/>}<strong title={material.path||material.label}>{recording?sourceLabel(recording):compactFileName(material.label)}</strong>
          </span><div>{index>0&&<button className="qv-icon-button" title="Move left" aria-label={`Move ${material.label} left`} onClick={()=>moveLeft(material.id,index)}><ArrowLeft size={12}/></button>}{board.length>1&&<button className="qv-icon-button" aria-label={`View only ${material.label}`} onClick={() => changeBoard([material.id])}><Maximize2 size={12}/></button>}<button className="qv-icon-button fm-hide" title="Hide from view" aria-label={`Hide ${material.label}`} onClick={() => changeBoard(boardIds.filter(id => id !== material.id))}><X size={13}/></button>
          {recording&&<button className="qv-icon-button" aria-label={'Recording options '+material.label} title="Recording options" onClick={()=>{stop();fileManager.open({m:material,action:'menu'})}}><Ellipsis size={16}/></button>}
        </div></header>
          {recording ? <TaskRecording recording={recording} time={time} observation={observation} master={(part?.id??activeRecordings[0]?.id) === recording.id} playback={playback} audible={(part?.id??audioSource?.id)===recording.id} assignRef={v => { players.current[recording.id] = v; }} sync={sync} stop={()=>{if(playingRef.current&&selection&&clipEnd===selection.end)reachEnd(clipEnd);else if(part)finishPart();else stop()}} sequential={!!part}/> : <MaterialViewer material={material} study={study} setStudy={setStudy} sessionId={session.id} observationStart={observation.start} observationEnd={timelineEnd} time={time} seek={seekAll} onPlay={stop} onRelink={file => void relink(material, file)} side="left"/>}
          {session.recordings.length>1&&(!recording||part||(activeRecordings.length>1&&showOffsets))&&<footer>{recording ? part ? <><span>{clock(recording.duration??session.duration)}</span>{parts.filter(p=>p.id===recording.id).map(p=><button key={p.id} className="qv-text-button" onClick={()=>{setClipEnd(undefined);positionPart(p,p.from,true)}}>{part.id===p.id?'Replay':'Play'} part {parts.indexOf(p)+1}</button>)}</> : <label className="time-offset">Time offset (s)<Help label="Time offset">At task time 00:10, +5 shows 00:15 if this recording started 5 seconds early. −3 shows 00:07 if it started 3 seconds late. Use 0 for matching starts.</Help><input aria-label={`${sourceLabel(recording)} time offset`} type="number" step="0.1" value={recording.offset} onChange={e => { stop(); const offset = Number(e.target.value); setStudy(p => ({ ...p, sessions: p.sessions.map(s => s.id === session.id ? { ...s, recordings: s.recordings.map(r => r.id === recording.id ? { ...r, offset } : r) } : s) })); const v = players.current[recording.id]; if (v) v.currentTime = Math.max(0, time + offset); }}/></label> : <span>{material.kind === 'audio' || material.kind === 'video' ? 'Independent reference clock' : material.kind === 'text' ? 'Text' : 'Reference'}</span>}</footer>}
        </article>; })}</div>
        <div className="qv-transport"><button className="qv-icon-button" disabled={!activeRecordings.length} aria-label={selection?'Back to selection start':'Back to observation start'} onClick={() => {if(selection){stop();seekAll(pending?.start??selection.start);return}clearSelection();setClipEnd(undefined);if(part)positionPart(parts[0],parts[0].from);else seekAll(observation.start)}}><SkipBack size={16}/></button><button className="qv-play" disabled={!activeRecordings.length||!!selection&&intersectsCut(skipped,selection.start,selection.end)}
            aria-label={(playing?'Pause':'Play')+(selection?' selection':'')} onClick={()=>{
              if(!selection)return void togglePlay();
              playSelection();
            }}>{playing ? <Pause size={16}/> : <Play size={16}/>}</button><span className="qv-time" title={edited?'Workspace '+clock(positionNow)+' · Original '+clock(time):clock(positionNow)}>{clock(transportTime)}<span>/ {clock(selection?.end??positionEnd)}</span></span>
          <input aria-label="Playback position" disabled={!activeRecordings.length} type="range" min={selection?.start??(part||edited?0:observation.start)} max={selection?.end??positionEnd} step="0.001" aria-valuetext={clock(transportTime)} value={transportTime} onChange={e=>{
            if(selection){seekAll(Math.max(pending?.start??selection.start,e.target.valueAsNumber));return}
            clearSelection();setClipEnd(undefined);const t=Number(e.target.value);
            if(edited){
              const pos=atPosition(edited.spans,t);
              if(!pos)return;
              if(!part)seekAll(pos.time);
              else positionPart(parts.find(p=>p.id===pos.part.id)!,pos.time,playingRef.current);
              return;
            }
            if(!part){seekAll(t);return}
            const position=atPosition(parts,t);if(position)positionPart(position.part,position.time,playingRef.current);
          }}/>
          {!!activeRecordings.length&&<div className="ws-play-settings">
            <span className="ws-rate-picker">
              <select className="ws-speed" aria-label="Playback speed" title="Playback speed" value={playback.rate} onChange={e=>setPlayback({...playback,rate:Number(e.target.value)})}>
                {playbackRates.map(rate=><option key={rate} value={rate}>{rate}×</option>)}
              </select>
              <ChevronDown className="context-chevron" size={14} strokeWidth={2.25} aria-hidden="true"/>
            </span>
            <div className="ws-volume">
              <button className="qv-icon-button" aria-label={playback.muted?'Unmute':'Mute'} title={playback.muted?'Unmute':'Mute'}
                onClick={()=>setPlayback(p=>({...p,muted:!p.muted}))}>
                {playback.muted?<VolumeX size={17}/>:volume<50?<Volume1 size={17}/>:<Volume2 size={17}/>}
              </button>
              <input type="range" aria-label="Volume" min="0" max="100" step="1" value={volume} title={volume+'%'} aria-valuetext={volume+'%'}
                onChange={e=>setPlayback(volumeAt(playback,Number(e.target.value)))}/>
            </div>
            {part?<span className="part-number">Part {partIndex+1} / {parts.length}</span>:
              activeRecordings.length>1&&<label className="qv-audio-source">
                <select aria-label="Audio source" title={'Audio from '+recordingLabel(session.recordings,audioSource.id)} value={audioSource.id} onChange={e=>setAudioId(e.target.value)}>
                  {activeRecordings.map(r=><option value={r.id} key={r.id} title={recordingLabel(session.recordings,r.id)}>{sourceLabel(r)}</option>)}
                </select>
                <ChevronDown className="context-chevron" size={14} strokeWidth={2.25} aria-hidden="true"/>
              </label>}
          </div>}
        </div>
        {!!activeRecordings.length&&<CutSummary o={observation} playlistLength={part&&cutPlayback?{full:total,kept:cutPlayback.total}:undefined} original={original} toggle={()=>{
          stop();setClipEnd(undefined);setOriginal(!original);
          if(original)seekAll(time,cuts);
        }} restore={index=>{
          stop();setClipEnd(undefined);
          const next=restoreRange(study,observation.id,index);
          const remaining=next.observations.find(o=>o.id===observation.id)?.workspaceCuts??[];
          commitCoding(next);setOriginal(false);
          seekAll(observation.workspaceCuts![index].start,mergedCuts(remaining,observation.start,observation.end));
          notify('Playback restored · Coding unchanged');
        }}/>}
        {!activeRecordings.length && <p className="qv-inline-note">No task recording<Help label="Task recording">Independent interviews use their own controls. Time-based task coding is paused.</Help></p>}
        {!!board.length&&panels.resize('video')}
        <div ref={setScriptHost} className="wp-scripts"/>
      </section>
      <OutcomeStrip panels={panels} study={study} setStudy={setStudy} o={observation} playClip={playClip}/>
      {!!session.recordings.length&&(
      coderMode?<section {...panels.panel('coding')} className="qv-panel"><header className="wp-header" {...panels.header('coding')}>{panels.fold('coding')}<strong>Coding</strong>{panels.grip('coding')}</header><StreamVersions coderMode={coderMode==='coders'} commit={setStudy} {...{study,observation,streams,time}} recordings={session.recordings} seek={t=>{stop();seekAll(t)}} close={()=>setCoderMode(null)}/></section>:
      <CodingTimeline focused={focused} cuts={skipped} {...{panels,book,study,notify}} pause={stop} transcriptRows={taskEvidence}
        openText={(row,t)=>{if(focused)closeRange();openPassage(row,t)}} clips={recordingClips} start={startAt} end={endAt} time={time}
        seek={t=>seekAll(pending&&selection?Math.max(pending.start,Math.min(selection.end,t)):t)}
        range={{selection,selectTime,clearSelection,applied,assignEntireRange,codes:activeCodes,playing,repeat,setRepeat,
          remove:deleteSelection,
          readTime,live:pending?{start:pending.start,code:pending.code,cancel:()=>setPending(null)}:undefined,
          removeProblem:selection?cutProblem(observation,selection):''}}
        recordings={session.recordings} commit={commitCoding} undo={canUndo?undoCoding:undefined}
        clearMark={id=>setTextTarget(current=>current?.id===id?undefined:current)}
        selectMark={(t,id)=>{if(focused)stop();else showText(id);setClipEnd(undefined);if(intersectsCut(skipped,t))setOriginal(true);seekAll(t,[])}}
        action={{activate,detach,disabled:!targets.length||!activeRecordings.length,pendingId:pending?.code.id}}
        review={review} toolsOpen={toolsOpen}
        controls={<>
          {!focused&&pending&&<div className="tl-quick-recording" title={pending.code.label+' · '+clock(pending.start)}>
            <span style={{background:pending.code.color}}/>{clock(Math.max(0,(intervalEnd??time)-pending.start))}
            <button className="qv-icon-button" aria-label="Cancel segment" title="Cancel segment (Esc)" onClick={()=>setPending(null)}><X size={14}/></button>
          </div>}
          {!!bookStreams.length&&<button className="qv-text-button wp-action" title="Code tools and filters" aria-label="Code tools"
            aria-expanded={toolsOpen} aria-controls="timeline-tools" onClick={()=>setShowTools(!showTools)}>Codes</button>}
        </>}
        setup={viewPicker=><>
          {toolsOpen&&<div className="tl-tools" id="timeline-tools">
          {viewPicker}
          {books.length>1&&<select aria-label="Codebook" value={book} disabled={!!pending} onChange={e=>{setBook(e.target.value);setEvidenceCode('all')}}><option value="">All codebooks</option>{books.map(name=><option key={name}>{name}</option>)}</select>}
          {!part&&session.recordings.length>1&&!!bookStreams.length&&<select aria-label="Evidence recording filter" value={evidenceSource} onChange={e => setEvidenceSource(e.target.value)}><option value="all">All recordings</option>{session.recordings.map(r => <option key={r.id} value={r.id} title={recordingLabel(session.recordings,r.id)}>{sourceLabel(r)}</option>)}</select>}
            <WorkspaceCodes {...{study,setStudy,notify,book}} onOpen={stop} onSaved={c=>{if(book&&!pending)setBook(bookOf(c));setEvidenceCode('all')}}/>
            {!focused&&!!streams.length&&<button className="qv-text-button" onClick={()=>{stop();setCoderMode('coders')}}>Two coders</button>}
            {!focused&&study.streamPairs?.some(p=>!p.kind&&streams.includes(p.stream))&&<button className="qv-text-button" onClick={()=>{stop();setCoderMode('saved')}}>Saved versions</button>}
          </div>}
        {!toolsOpen&&(book||evidenceSource!=='all')&&<button className="qv-text-button wp-filter" onClick={()=>setShowTools(true)}>{[book,evidenceSource!=='all'&&shortRecording(session.recordings,evidenceSource)].filter(Boolean).join(' · ')}<ChevronDown size={13}/></button>}
        {part?<div className="qv-coding-targets">Coding part {partIndex+1} · {shortRecording(session.recordings,part.id)} · {clock(time)}</div>:(focused||toolsOpen||targets.length!==session.recordings.length)&&session.recordings.length>1&&!!bookStreams.length&&<details className="wp-targets"><summary>{targets.length===session.recordings.length?'All recordings':targets.length?targets.length+' of '+session.recordings.length+' recordings':'Select a recording to code'}</summary><div className="qv-coding-targets ct-targets"  role="group" aria-label="Code on">
          <strong>Code on <Help label="Coding scope">Select recordings for the next mark or the interval in progress. Hidden recordings are labeled. Saved clips keep their sources.</Help></strong>
          <label className="ct-all"><input type="checkbox" checked={targets.length===session.recordings.length}
            ref={el=>{if(el)el.indeterminate=targets.length>0&&targets.length<session.recordings.length}}
            onChange={e=>chooseRecordings(e.target.checked?session.recordings.map(r=>r.id):[])}/>Select all</label>
          {session.recordings.map(r=><label className={'qv-target-chip'+(targets.includes(r.id)?' selected':'')} key={r.id}>
            <input type="checkbox" aria-label={'Code '+sourceLabel(r)} checked={targets.includes(r.id)}
              onChange={e=>chooseRecordings(e.target.checked?[...targets,r.id]:targets.filter(id=>id!==r.id))}/>
            <span title={recordingLabel(session.recordings,r.id)}>{sourceLabel(r)}</span>{!boardIds.includes(r.id)&&<small>Hidden</small>}
          </label>)}
          <span role="status">{targets.length?targets.length+' of '+session.recordings.length+' selected':'Select a recording to code'}</span>
        </div></details>}
        </>}>
        {focused&&pending&&!selection&&<div className="qv-interval-draft">
          <span>Marking {pending.code.label}</span>
          <ClockField label="Start" time={pending.start} change={v=>setPending(p=>p?{...p,start:v}:null)}/>
          <ClockField label="End" time={intervalEnd??time} change={setIntervalEnd}/>
          <button className="qv-button qv-primary" disabled={!targets.length||(intervalEnd??time)<=pending.start} onClick={()=>savePending()}><Check size={14}/>Save interval</button>
          <button className="qv-icon-button" aria-label="Cancel segment" onClick={()=>setPending(null)}><X size={15}/></button>
        </div>}
        <CodingNotes {...{study,setStudy,time}} targets={part?[part.id]:(activeRecordings.length?activeRecordings:session.recordings).map(r=>r.id)} o={observation} limit={endAt} jump={n=>jump(n.start!,n.recordingIds,n.end)}/>
      </CodingTimeline>)}
      {!session.recordings.length&&<section {...panels.panel('coding')} className="qv-panel static-case">
        <header className="wp-header" {...panels.header('coding')}>{panels.fold('coding')}<strong>Annotations</strong>{panels.grip('coding')}</header>
        <WorkspaceCodes {...{study,setStudy,notify,book}}/>
        <WorkspaceNotes study={study} setStudy={setStudy} o={observation}/>
      </section>}
    {panels.resize('sidebar')}
    <MaterialDock readTime={readTime} scriptHost={scriptHost} pinned={below} passage={passage} recordingFilter={recordingFilter} targets={targets} playClip={playClip} drafts={excerptDrafts.current} panels={panels} target={textTarget} dismiss={()=>setTextTarget(undefined)} commit={commitCoding} notify={notify} playingId={part?.id} observation={observation} configureAI={configureAI} materials={materials} boardIds={boardIds} addToBoard={addToBoard} study={study} setStudy={setStudy} sessionId={session.id} observationStart={observation.start} observationEnd={timelineEnd} time={time} seek={(t,ids)=>jump(t,ids,undefined,false)} stop={stop} relink={(material, file) => void relink(material, file)}/>
    {panels.marker}
    </div>
      {!coderMode&&<EvidenceList rows={taskEvidence} openText={openPassage} study={study} codes={evidenceCodes} excerpts={excerpts} renderMatch={renderMatch} clips={evidence} filter={evidenceCode} setFilter={setEvidenceCode}
        renderClip={e=><article key={e.id}><button className="qv-evidence-seek" disabled={!codedIds(session.recordings,e).length} onClick={()=>playClip(e)}>
          <span><Play size={13} fill="currentColor"/>Play clip</span>
          <span className="qv-mono">{e.excerpt&&(recordingFilter==='all'||recordingFilter===e.excerpt.recordingId)?clock(e.excerpt.start)+'–'+clock(e.excerpt.end):displayClipRange(e)}</span>
        </button>
        <div className="qv-evidence-sources ev-coded-on"><small>{codedIds(session.recordings,e).length?'Coded on':'Recording unspecified'}</small>{codedIds(session.recordings,e).map(id => <button className="qv-tag" key={id} title={'Preview '+recordingLabel(session.recordings,id)} onClick={()=>playClip(e,id)}><Play size={10}/>{shortRecording(session.recordings,id)}</button>)}</div>
        {e.excerpt&&<small className="ev-caption">{e.excerpt.title||'Saved clip'} · Coded at {displayClipRange(e)} · Saved preview <span title={recordingLabel(session.recordings,e.excerpt.recordingId)}>{shortRecording(session.recordings,e.excerpt.recordingId)}</span></small>}{study.assignments.filter(a=>a.evidenceId===e.id&&filteredCodes.some(c=>c.id===a.codeId&&!c.archived&&!c.synthesizedFrom&&c.textSources?.length!==0)).map(a=>
          <button key={a.id} className="se-add-text" onClick={()=>{jump(e.start,codedIds(session.recordings,e));showText(a.id)}}>+ Link text · {filteredCodes.find(c=>c.id===a.codeId)?.label}</button>)}
        {supportingText.get(e.id)?.map(q=><details className="se-support" key={q.id} open><summary>Linked · {q.source} {q.recording&&'from '+q.recording} · {q.range||q.file}</summary><blockquote>{q.quote}</blockquote><small>{q.file} · {q.scope}</small>{q.memo&&<p>{q.memo}</p>}</details>)}<div className="qv-evidence-labels">{study.assignments.filter(a => a.evidenceId === e.id&&filteredCodes.some(c=>c.id===a.codeId)).map(a => { const c = study.codes.find(c => c.id === a.codeId)!; return <span key={a.id} title={streamOf(c)} style={{ color: c.color }}><select className="ws-recode" aria-label={'Recode '+c.label+' on '+e.id} value={c.id} onChange={event=>{
        const selected=allCodes.find(x=>x.id===event.target.value);
        if(selected)commitCoding({...study,assignments:study.assignments.map(x=>x.id===a.id?{...x,alternative:undefined,codeId:selected.id,codeVersion:selected.version}:x)});
      }}><option value={c.id}>{codeLabel(c,allCodes)}</option>{allCodes.filter(x=>!x.synthesizedFrom&&(!a.relation||bookOf(c)===bookOf(x))&&canRecode(study,a.id,c,x)&&x.kind===c.kind&&!study.assignments.some(y=>y.evidenceId===e.id&&(y.codeId===x.id||y.id!==a.id&&y.alternative?.codeId===x.id))).map(x=><option key={x.id} value={x.id}>{streamOf(x)} · {x.label}</option>)}</select>{a.relation&&<small className="cc-badge">{a.relation.kind==="keep"?"Kept":a.relation.rank?"Alternative":"Primary"}</small>}{a.alternative&&<small className="cc-badge">Alternative · {study.codes.find(x=>x.id===a.alternative?.codeId)?.label}</small>}{study.assignments.filter(x=>x.evidenceId===e.id).length>1&&<button aria-label={'Remove '+c.label+' from clip'} onClick={()=>commitCoding({...study,assignments:study.assignments.filter(x=>x.id!==a.id)})}><X size={12}/></button>}</span>; })}</div><textarea aria-label={`Evidence ${e.id} note`} value={e.memo} placeholder="Add an interpretation…" onChange={event => setStudy(p => ({ ...p, evidence: p.evidence.map(x => x.id === e.id ? { ...x, memo: event.target.value } : x) }))}/><div className="qv-evidence-bottom"><LinkClip study={study} o={observation} id={e.id} setStudy={setStudy}/><select aria-label={`For evidence ${e.id} add code`} value="" onChange={event => { const c = study.codes.find(x => x.id === event.target.value)!; commitCoding({ ...study, assignments: [...study.assignments, { id: uid('assignment'), evidenceId: e.id, codeId: c.id, codeVersion: c.version }] }); }}><option value="">+ Add code</option>{allCodes.filter(c => !c.synthesizedFrom&&canShareClip(study,clipOwner(e.id),c)&&c.kind === (e.end === undefined ? 'point' : 'interval') && !study.assignments.some(a => a.evidenceId === e.id && (a.codeId === c.id||a.alternative?.codeId===c.id))).map(c => <option key={c.id} value={c.id}>{streamOf(c)} · {c.label}</option>)}</select><button className="qv-icon-button" aria-label={`Delete evidence ${e.id}`} onClick={async () => { const otherBook=study.assignments.some(a=>a.evidenceId===e.id&&!bookCodes.some(c=>c.id===a.codeId));
          if(await confirmAction(otherBook?'Remove the visible codes? Other codes will keep this clip.':'Delete this evidence and its coding assignments?'))
            commitCoding(otherBook?{...study,assignments:study.assignments.filter(a=>a.evidenceId!==e.id||!bookCodes.some(c=>c.id===a.codeId))}:removeEvidence(study,e.id)); }}><Trash2 size={13}/></button></div></article>}/>}
    {preview&&<EvidencePlayer key={preview.id} project={study.id} preferred={previewSource} clip={preview} observation={observation} recordings={session.recordings} playback={playback}
      close={()=>setPreviewId('')} jump={id=>{setPreviewId('');jump(preview.start,id?[id]:preview.recordingIds,preview.end)}}
      save={range=>{setStudy(s=>saveExcerpt(s,preview.id,range));setPreviewId('');notify(range?'Clip saved':'Playback reset to coded time')}}/>}

  </>;
}
function TaskRecording({ recording, time, observation, master, playback, audible, assignRef, sync, stop, sequential }: { recording: Recording; time: number; observation: Observation; master: boolean; playback:Playback; audible:boolean; assignRef: (media: HTMLMediaElement | null) => void; sync: (time: number) => void; stop: () => void; sequential:boolean }) {
  const {source,loading,error} = useRecordingSource(recording.fileKey, recording.src), ref = useRef<HTMLMediaElement | null>(null);
  const mediaTime = sequential&&!master?Math.max(0,observation.start+recording.offset):time + recording.offset;
  const unavailable = !sequential&&(mediaTime < 0 || recording.duration !== undefined && mediaTime >= recording.duration);
  React.useLayoutEffect(()=>{
    if(ref.current)applyPlayback(ref.current,playback,audible);
  },[source,playback,audible]);
  const props = { src: source, muted:playback.muted||!audible, preload: 'metadata', onLoadedMetadata: () => {
    if(!ref.current)return;
    applyPlayback(ref.current,playback,audible);
    ref.current.currentTime = Math.max(0, Math.min(mediaTime, ref.current.duration || 0));
  }, onTimeUpdate: master ? () => { if (ref.current) sync(ref.current.currentTime - recording.offset); } : undefined, onEnded: master ? stop : undefined };
  return <div className="qv-task-recording"><div className={`qv-task-media ${recording.kind === 'audio' ? 'audio' : ''}`}>{source ? recording.kind === 'audio' ? <><FileAudio size={42}/><span>Audio-only task recording</span><div className="qv-waveform" aria-hidden="true">{Array.from({ length: 24 }, (_, i) => <i key={i} style={{ height: 8 + (i * 17 % 35) }}/>)}</div><audio {...props} ref={media => { ref.current = media; assignRef(media); }}/></> : <video {...props} playsInline ref={media => { ref.current = media; assignRef(media); }}/> : <div className="qv-video-empty"><Video size={30}/><span>{loading?'Loading recording…':error?'Could not check browser storage':recording.fileKey?'Recording missing in this browser':'No recording attached'}</span>
    {!loading&&!error&&recording.fileKey&&<small>Open ⋯ and choose Restore original.</small>}</div>}{unavailable && <div className="qv-unavailable-frame">No recording at this task time</div>}<span className="qv-video-stamp">{clock(Math.max(0, mediaTime))}</span></div></div>;
}

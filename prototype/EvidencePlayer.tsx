import Help from './Help';
import {ClipLink} from './ClipLink';
import {codedIds,recordingLabel,shortRecording} from './recordingEvidence';
import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {FileAudio,Pause,Play,Repeat,Scissors,Volume2,VolumeX,X} from 'lucide-react';
import type {Evidence,Observation,Recording} from './model';
import {clock} from './model';
import {displayClipRange} from './clipEditing';
import {useRecordingSource} from './fileStore';
import {applyPlayback,Playback,playbackRates} from './playback';
import {ClipWindow,playableWindow,previewRange} from './evidencePlayback';
import './evidencePlayer.css';
import {RangeTimeline} from './RangeTimeline';

type Props={
  project:string;preferred?:string;clip:Evidence; observation:Observation; recordings:Recording[]; playback:Playback;
  close:()=>void;
  context?:string;save?:(excerpt?:Evidence['excerpt'])=>void;jump?:(id?:string)=>void;actions?:React.ReactNode;
};

export function EvidencePlayer({project,preferred,context,clip,observation,recordings,playback,save,close,jump,actions}:Props){
  const ids=codedIds(recordings,clip);
  const choices=recordings.filter(r=>ids.includes(r.id));
  const [sourceId,setSourceId]=useState(preferred&&ids.includes(preferred)?preferred:clip.excerpt?.recordingId);
  const recording=choices.find(r=>r.id===sourceId)??choices[0];
  const [title,setTitle]=useState(clip.excerpt?.title??'');
  const [windows,setWindows]=useState<Record<string,ClipWindow>>(()=>clip.excerpt?{[clip.excerpt.recordingId]:clip.excerpt}:{});
  const draft=recording&&windows[recording.id];
  const setDraft=(range?:ClipWindow)=>setWindows(old=>{
    const next={...old};
    if(range)next[recording.id]=range;else delete next[recording.id];
    return next;
  });
  const [settings,setSettings]=useState(playback);
  const [loop,setLoop]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const node=dialog.current!;
    node.showModal();
    return ()=>node.close();
  },[]);
  const sourcePicker=choices.length>1?<select aria-label="Clip recording" title={recordingLabel(recordings,recording.id)} value={recording.id} onChange={e=>setSourceId(e.target.value)}>
        {choices.map(r=><option key={r.id} value={r.id} title={recordingLabel(recordings,r.id)}>{shortRecording(recordings,r.id)}</option>)}
      </select>:<span title={recording?.label}>{recording&&shortRecording(recordings,recording.id)}</span>;
  return <dialog ref={dialog} aria-label="Evidence clip" className="ev-player" onCancel={e=>{e.preventDefault();e.stopPropagation();close()}}>
    <header><strong>{save?<Scissors size={17}/>:<Play size={17}/>}Evidence clip</strong>
      <span className="ev-person" title={observation.participantId+' · '+observation.task}>{context??[observation.participantId,observation.task].join(' · ')}</span>
      <button className="qv-icon-button" aria-label="Close clip" title="Close clip" onClick={close}><X size={18}/></button>
    </header>
    <div className="ev-context">
      {jump?<button className="qv-text-button" onClick={()=>jump(recording?.id)} title="Go to the original recording">{save?'Coded at':'Open in Workspace ·'} {displayClipRange(clip)} ↗</button>:<span>{displayClipRange(clip)}</span>}
      {jump&&<ClipLink project={project} id={clip.id}/>}
      {sourcePicker}
    </div>
    {recording?<Preview key={recording.id} {...{clip,observation,recording,draft,setDraft,settings,setSettings,loop,setLoop,title,setTitle,save,close}}/>:
      <p>No recording is attached to this evidence.</p>}
    {actions&&<footer className="rc-player-actions">{actions}</footer>}
  </dialog>;
}

type PreviewProps=Pick<Props,'clip'|'observation'|'save'|'close'>&{
  recording:Recording;draft?:ClipWindow;setDraft:(range?:ClipWindow)=>void;
  settings:Playback;setSettings:(p:Playback)=>void;loop:boolean;setLoop:(v:boolean)=>void;
  title:string;setTitle:(s:string)=>void;
};
function Preview({clip,observation,recording:r,draft,setDraft,settings,setSettings,loop,setLoop,title,setTitle,save,close}:PreviewProps){
  const {source,loading}=useRecordingSource(r.fileKey,r.src);
  const video=useRef<HTMLVideoElement>(null);
  const [duration,setDuration]=useState<number>();
  const [playing,setPlaying]=useState(false);
  const [error,setError]=useState('');
  const [time,setTime]=useState(clip.start);
  const limits=playableWindow(observation,r,duration);
  const range=previewRange(clip,limits,draft??null);
  const start=range?.start??limits.start,end=range?.end??limits.end;
  const ready=!!source&&!!range&&duration!==undefined&&!error;
  function seek(t:number){
    if(video.current)video.current.currentTime=Math.max(0,t+r.offset);
    setTime(t);
  }
  function play(){
    const v=video.current;
    if(!v)return;
    if(v.currentTime-r.offset<start||v.currentTime-r.offset>=end-.001)seek(start);
    void v.play().catch(e=>{if(e.name!=='AbortError'&&e.name!=='NotAllowedError')setError('Playback failed. Check this recording in Participants.')});
  }
  function finish(){
    if(loop){seek(start);play()}
    else {video.current?.pause();seek(end)}
  }
  useLayoutEffect(()=>{
    if(video.current)applyPlayback(video.current,settings,true);
  },[settings,source]);
  useEffect(()=>{
    const v=video.current;
    if(!v||!playing)return;
    // timeupdate alone can skip an entire sub-second mark.
    let frame=0;
    function tick(){
      if(!v||v.paused)return;
      const t=v.currentTime-r.offset;
      if(t>=end)finish();else setTime(t);
      frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
  },[playing,start,end,loop,r.offset]);
  useEffect(()=>{
    const v=video.current;
    return ()=>v?.pause();
  },[source]);
  const update=(next:ClipWindow,edge:'start'|'end')=>{
    video.current?.pause();
    setDraft(next);
    seek(next[edge]);
  };
  const failure=error||(!loading&&!source?'Recording unavailable. In Participants, choose ⋯ → Re-upload file.':
    !range?'This recording does not cover the selected time. Try another recording.':'');
  return <>
    <div className="ev-screen">
      {source&&range&&!error&&<video playsInline ref={video} src={source}
        onLoadedMetadata={e=>{
          const v=e.currentTarget;
          const length=Number.isFinite(v.duration)?v.duration:r.duration??observation.end+r.offset;
          setDuration(length);
          const initial=previewRange(clip,playableWindow(observation,r,length),draft??null);
          if(!initial)return;
          applyPlayback(v,settings,true);
          seek(initial.start);
          void v.play().catch(()=>setPlaying(false));
        }}
        onClick={()=>playing?video.current?.pause():play()}
        onPlay={()=>{setPlaying(true)}} onPause={()=>setPlaying(false)}
        onEnded={finish} onError={()=>setError('Cannot play this file. Check the recording in Participants.')}/>}
      {failure?<span role="alert">{failure}</span>:!ready?<span>Loading clip…</span>:r.kind==='audio'&&<span><FileAudio size={32}/> Audio recording</span>}
    </div>
    {ready&&<>
      <div className="ev-controls">
        <button className="qv-play" aria-label={playing?'Pause clip':'Play clip'} onClick={()=>playing?video.current?.pause():play()}>
          {playing?<Pause size={15}/>:<Play size={15}/>}
        </button>
        <output>{clock(time)}</output>
        <input type="range" aria-label="Clip position" step="any" min={start} max={end} value={time} onChange={e=>{seek(+e.target.value)}}/>
        <button className="qv-icon-button" aria-label={settings.muted?'Unmute clip':'Mute clip'} onClick={()=>setSettings({...settings,muted:!settings.muted})}>
          {settings.muted?<VolumeX size={16}/>:<Volume2 size={16}/>}</button>
        <select aria-label="Clip speed" value={settings.rate} onChange={e=>setSettings({...settings,rate:+e.target.value})}>
          {playbackRates.map(rate=><option key={rate} value={rate}>{rate}×</option>)}
        </select>
        <button className="qv-text-button" title="Restart at the beginning of the selection when playback reaches the end" aria-pressed={loop} onClick={()=>{if(!loop&&range&&(time<range.start||time>=range.end))seek(range.start);setLoop(!loop)}}><Repeat size={15}/>Repeat selection</button>
      </div>
      {save&&<RangeTimeline {...{limits,time,update}} range={{start,end}} seek={t=>{video.current?.pause();seek(t)}}/>}
    </>}
    {save&&<footer>
      <div className="ev-save">
        <Help label="Save clip">Only the preview changes. The original recording and coded times stay unchanged.</Help>
        <input aria-label="Clip title" placeholder="Clip title (optional)" maxLength={120} value={title} onChange={e=>setTitle(e.target.value)}/>
        {clip.excerpt&&<button className="qv-text-button" onClick={()=>save!(undefined)}>Reset to coded time</button>}
        <button className="qv-button" onClick={close}>Cancel</button>
        <button className="qv-button qv-primary" disabled={!ready} onClick={()=>save!({start,end,recordingId:r.id,title:title.trim()})}>{clip.excerpt?'Update clip':'Save clip'}</button>
      </div>
    </footer>}
  </>;
}

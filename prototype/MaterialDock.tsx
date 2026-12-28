import type {Panels} from './WorkspaceLayout';
import {canPinBelowVideo,codedIds,textFileLabel,textRecordingId} from './recordingEvidence';
import React, { useState } from 'react';
import {createPortal} from 'react-dom';
import {Pin,PinOff,Plus,X} from 'lucide-react';
import { Evidence, Material, Study, Observation } from './model';
import {outcomesFor} from './workspaceData';
import {InterviewOutcomeToggle} from './Outcome';

import { canPlaceRight, followsTaskClock } from './materialContent';
import MaterialViewer from './MaterialViewer';
import SourcePicker from './SourcePicker';
import ReaderTabs from './ReaderTabs';
import {closeTab,openTab,restoreTabs} from './readerTabState';
import {storagePrefix} from './site';
import {useDraftWarning} from './libraryStorage';
import TextReader,{type ExcerptDraft,type ReadingPosition} from './TextReader';

import {readerFiles,dockSources,textSource,preferredTranscript,type RecordItem} from './sourceEvidence';

import './sourceEvidence.css';

export default function MaterialDock({ readTime,scriptHost,pinned,passage,recordingFilter,targets,playClip,drafts,panels,target,dismiss,commit,notify,playingId,observation, materials, boardIds, addToBoard, study, setStudy, sessionId, observationStart, observationEnd, time, seek, stop, relink, configureAI }: {
  readTime:()=>number;scriptHost:HTMLDivElement|null;pinned:Material[];
  passage?:{row:Pick<RecordItem,'material'|'annotation'>};recordingFilter:string;targets:string[];playClip:(clip:Evidence,preferred?:string)=>void;drafts:Map<string,ExcerptDraft>;panels:Panels;target?:{id:string};dismiss:()=>void;commit:(s:Study)=>void;notify:(s:string)=>void; playingId?:string; observation:Observation; configureAI: () => void; materials: Material[]; boardIds: string[]; addToBoard: (m: Material, solo?: boolean) => void;
  study: Study; setStudy: React.Dispatch<React.SetStateAction<Study>>; sessionId: string;
  observationStart: number; observationEnd: number; time: number; seek: (time: number,recordingIds?:string[]) => void;
  stop: () => void; relink: (m: Material, file: File) => void;
}) {
  const session = study.sessions.find(s => s.id === sessionId)!;
  const sources=dockSources(materials,observation);
  const {scripts}=sources;
  const outcomeNames=React.useMemo(()=>new Map(outcomesFor(study,observation).flatMap(({value})=>
    value?.materialId?[[value.materialId,value.name?.trim()] as const]:[]
  )),[study,observation]);
  const available=readerFiles(sources,new Set(outcomeNames.keys()));
  const panelId=React.useId();
  const positions=React.useRef(new Map<string,ReadingPosition>());
  const tabKey=storagePrefix+'qv-reader:'+JSON.stringify([study.id,observation.id]);
  const [tabs,setTabs]=useState(()=>{
    const ids=available.map(m=>m.id);
    try{return restoreTabs(JSON.parse(localStorage.getItem(tabKey)??'null'),ids)}
    catch{return restoreTabs(null,ids)}
  });
  React.useEffect(()=>{
    try{localStorage.setItem(tabKey,JSON.stringify(tabs))}catch{}
  },[tabs,tabKey]);
  const [tools,showTools]=useState(false);
  const [followHost,setFollowHost]=useState<HTMLDivElement|null>(null);
  const [focus,focusOn]=useState<{id:string}>();
  const transcript=preferredTranscript(scripts,playingId||session.recordings[0]?.id);
  const primary=transcript??(!session.recordings.length?available[0]:undefined);
  const byId=new Map(available.map(m=>[m.id,m]));
  const extra=tabs.ids.flatMap(id=>id!==primary?.id&&byId.has(id)?[byId.get(id)!]:[]);
  const material=byId.get(tabs.active)??primary;
  const active=material&&material.id!==primary?.id?material.id:'';
  // A background tab can still hold an unsaved code or note.
  useDraftWarning([...drafts.keys()].some(id=>id!==material?.id&&!pinned.some(m=>m.id===id)));
  const source=session.recordings.find(r=>r.id===(material?.recordingId||playingId))??session.recordings[0];
  const reset=()=>{showTools(false);focusOn(undefined)};
  const open=(m?:Material)=>{
    reset();
    setTabs(prev=>{
      // If a newly uploaded timed script becomes the primary one, retain the
      // previous transcript as an ordinary tab so it remains reachable.
      const keep=primary&&m&&m.id!==primary.id&&textSource(m)==='Transcript'&&!byId.has(m.id)
        ?openTab(prev,primary.id):prev;
      return openTab(keep,m?.id??'',primary?.id);
    });
  };
  const switchTab=(id:string)=>{
    dismiss();
    open(byId.get(id));
    if(pinned.some(m=>m.id===(id||primary?.id)))panels.show('video');
  };
  const closeFile=(id:string)=>{
    if(drafts.has(id)){
      switchTab(id);
      notify('Save or cancel this excerpt before closing the tab.');
      return;
    }
    if(id===active){reset();dismiss()}
    setTabs(prev=>closeTab(prev,id,primary?.id));
  };
  React.useEffect(()=>{
    if(playingId&&material?.recordingId&&material.recordingId!==playingId)open();
  },[playingId]);
  React.useEffect(()=>{
    if(!passage?.row.material)return;
    open(passage.row.material);
    if(passage.row.annotation)focusOn({id:passage.row.annotation.id});
  },[passage]);
  const selectedTag=target&&study.assignments.find(a=>a.id===target.id);
  const selectedClip=selectedTag&&study.evidence.find(e=>e.id===selectedTag.evidenceId);
  React.useEffect(()=>{
    if(!selectedClip)return;
    const ids=codedIds(session.recordings,selectedClip);
    const matching=scripts.filter(t=>{
      const rid=textRecordingId(t,session.recordings);
      return rid?ids.includes(rid):session.recordings.length===1;
    });
    const preferred=matching.find(t=>textRecordingId(t,session.recordings)===recordingFilter)??matching.find(t=>t.id===transcript?.id)??matching[0];
    if(material?.kind==='text'&&(textSource(material)!=='Transcript'||!material.recordingId&&!followsTaskClock(material,sessionId)))return;
    if(preferred)open(preferred);
  },[target]);
  const viewer = (material: Material) => <MaterialViewer key={material.id} material={material} study={study} setStudy={setStudy} sessionId={sessionId} observationStart={observationStart} observationEnd={observationEnd} time={time} seek={seek} onPlay={stop} onRelink={file => relink(material, file)} side="right"/>;


  const isPinned=!!material&&pinned.some(m=>m.id===material.id);
  const returnToReader=(m:Material)=>{
    addToBoard(m);
    open(m);
  };
  const outcomeName=(m:Material)=>outcomeNames.get(m.id)||textFileLabel(m);
  const chooseSource=(m:Material)=>{
    stop();
    dismiss();
    open(m);
    if(pinned.some(file=>file.id===m.id))panels.show('video');
  };
  const panel=panels.panel('text');
  const tabsShown=extra.length>0&&!panel['data-folded'];
  const reader=(m:Material,belowVideo=false)=><TextReader key={m.id} positions={positions.current}
    followHost={belowVideo||tools?null:followHost}
    hideFileName={belowVideo?pinned.length===1&&textSource(m)==='Transcript':!!active||textSource(m)==='Transcript'}
    outcomeName={outcomeNames.has(m.id)?outcomeName(m):undefined} {...{readTime,targets,playClip,drafts,target,dismiss,commit,study,setStudy,notify,observation,time,seek,stop}}
    material={m} pinned={belowVideo?{unpin:()=>returnToReader(m),height:panels.scriptHeight(m.id),handle:panels.resize(m)}:undefined} focus={m.id===material?.id?focus:undefined}/>;
  return <>
  {scriptHost&&createPortal(pinned.map(m=><section key={m.id} className="wp-pinned se-dock">
    {reader(m,true)}
  </section>),scriptHost)}
  <section {...panel} className="qv-panel se-dock">
    <header className="wp-header sp-header" {...panels.header('text')}>
      {panels.fold('text')}
      {tabsShown?<ReaderTabs active={active} panelId={panelId} select={switchTab} close={closeFile}
        primaryName={primary&&outcomeName(primary)}
        files={extra.map(m=>({id:m.id,name:outcomeName(m),path:m.path}))}/>:<strong title={primary&&outcomeName(primary)}>Transcript</strong>}
      {material&&canPinBelowVideo(material)&&<button type="button" className="wp-action sp-pin"
        title={isPinned?'Move back to Transcript':'Pin below video'} aria-label={isPinned?'Move back to Transcript':'Pin below video'}
        onClick={()=>{reset();if(isPinned)returnToReader(material);else addToBoard(material)}}>
        {isPinned?<PinOff size={14}/>:<Pin size={14}/>}
        <span>{isPinned?'Move back':<>Pin<span> below video</span></>}</span>
      </button>}
      <div className="wp-toolbar" ref={setFollowHost}>
        <button className="qv-icon-button sp-trigger" aria-label={tools?'Close source menu':'Add or switch source'} aria-expanded={tools} onClick={()=>showTools(!tools)}>{tools?<X size={17}/>:<Plus size={18}/>}</button>
      </div>
      {panels.grip('text')}
    </header>
    <div className="wp-reader" id={panelId} role={tabsShown?'tabpanel':undefined}
      aria-label={tabsShown?(active&&material?outcomeName(material):'Transcript'):undefined} data-placeholder={isPinned&&!tools} onKeyDown={e=>{if(e.key==='Escape'&&tools)showTools(false)}}>
      {(tools||!material)&&<SourcePicker key={observation.id+(tools?'-pick':'-empty')} {...{study,setStudy,session,observation,sources,outcomeNames,configureAI,available}}
        close={()=>showTools(false)}
        empty={!material&&!tools} active={material} recordingId={source?.id} choose={chooseSource} actions={material&&(material.kind!=='text'||textSource(material)!=='Transcript')&&<>
        {material.kind!=='text'&&!isPinned&&<button className="qv-text-button" onClick={()=>{addToBoard(material);reset()}}>{boardIds.includes(material.id)?'Remove from video panel':'Show in video panel'}</button>}
        {material&&textSource(material)!=='Transcript'&&<InterviewOutcomeToggle study={study} setStudy={setStudy} id={material.id}/>}
        </>}/>}
      {!material?null:
        isPinned?<div className="wp-return"><span title={material.path}>Pinned below video</span></div>:
        material.kind!=='text'?<>{canPlaceRight(material)?viewer(material):<button className="qv-button" onClick={()=>addToBoard(material)}>{boardIds.includes(material.id)?'Hide from recordings':'View in recordings'}</button>}</>:
        reader(material)}
    </div>
    {(!isPinned||tools)&&panels.resize('text')}
  </section></>;
}

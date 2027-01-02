import React,{useState} from 'react';
import {useExperiment} from './experimentContext';
import {createPortal} from 'react-dom';
import {ArrowUpRight,Play} from 'lucide-react';
import {participantLabel,type Study,type Evidence,type Observation} from './model';
import {conditionTask} from './taskContext';
import {clipRange} from './clipEditing';
import {codedIds,preferredSources} from './recordingEvidence';
import {initialPlayback} from './playback';
import {RecodePicker} from './RecodePicker';
import {EvidencePlayer} from './EvidencePlayer';

export type OpenClip=(taskId:string,time:number,recordingIds?:string[])=>void;
export const WorkspaceJump=React.createContext<OpenClip|undefined>(undefined);

export function ClipButtons({label,description,play,jump}:{label:React.ReactNode;description:string;play:()=>void;jump?:()=>void}){
  return <span className="clip-actions">
    <button type="button" className="qv-text-button clip-play" title="Play clip" aria-label={'Play '+description} onClick={play}>
      <Play size={12} fill="currentColor"/>{label}
    </button>
    {jump&&<button type="button" className="qv-icon-button clip-jump" title="Open in Workspace" aria-label={'Open in Workspace · '+description} onClick={jump}>
      <ArrowUpRight size={15}/>
    </button>}
  </span>;
}

type Props={study:Study;assignmentId?:string;task:Observation;clip:Evidence;open:OpenClip;preferred?:string;label?:React.ReactNode;description?:string};

export function ClipPreview({study,task,clip,open,preferred,close,assignmentId}:Props&{close:()=>void}){
  const recordings=study.sessions.find(s=>s.id===task.sessionId)?.recordings??[];
  const context=[participantLabel(study,task.participantId),conditionTask(task,study)].filter(Boolean).join(' · ');
  // Keep chart, list and table styles away from the player controls.
  const player=<EvidencePlayer project={study.id} clip={clip} observation={task} recordings={recordings}
    preferred={preferred} playback={initialPlayback} context={context} close={close}
    actions={assignmentId&&<RecodePicker study={study} id={assignmentId} close={close}/>}
    jump={id=>{close();open(task.id,clip.start,preferredSources(codedIds(recordings,clip),id))}}/>;
  const root=document.querySelector('.qv-app.studio');
  return root?createPortal(player,root):player;
}

export function ClipActions(props:Props){
  const {study,task,clip,open,preferred,label,description}=props;
  const [playing,play]=useState(false);
  const experiment=useExperiment();
  const jump=()=>{
    const recordings=study.sessions.find(s=>s.id===task.sessionId)?.recordings??[];
    open(task.id,clip.start,preferredSources(codedIds(recordings,clip),preferred));
  };
  return <>
    <ClipButtons label={label??clipRange(clip)} description={description??[participantLabel(study,task.participantId),conditionTask(task,study),clipRange(clip)].join(' · ')}
      play={()=>{experiment.event('coding','Opened source',clip.id);play(true)}} jump={jump}/>
    {playing&&<ClipPreview {...props} close={()=>play(false)}/>}
  </>;
}

import React,{useState} from 'react';
import {Check,Link2,Unlink,Play} from 'lucide-react';
import type {Evidence,Observation,Study} from './model';
import {sourceKey} from './clipEditing';
import {clipOptions,excerptTime,type RecordItem} from './sourceEvidence';
import {materialCues,followsTaskClock} from './materialContent';

export type RenderMatch=(row:RecordItem,visible?:Set<string>)=>React.ReactNode;
type Props={row:RecordItem;study:Study;task:Observation;visible?:Set<string>;
  play:(e:Evidence,preferred?:string)=>void;toggle:(id:string,linked:boolean)=>void};

export default function EvidenceMatch({row,study,task,visible,play,toggle}:Props){
  const [more,setMore]=useState(false);
  const {annotation:a,material:m,code}=row;
  if(!a?.quote||!m||!code)return null;
  if(code.textOnly)return <small className="em-none">Text-only code</small>;
  const cue=a.cueId?materialCues(study,m).find(c=>c.id===a.cueId):undefined;
  const effective={...a,...excerptTime(a,cue)};
  const timed=row.source==='Transcript'&&followsTaskClock(m,task.sessionId)&&effective.start!==undefined;
  const options=clipOptions(study,m,effective,task).filter(x=>!visible||visible.has(x.clip.id));
  const linked=options.filter(x=>row.links?.includes(x.tag.id));
  const others=options.filter(x=>!row.links?.includes(x.tag.id));
  const recordings=study.sessions.find(s=>s.id===task.sessionId)?.recordings??[];
  // Prioritize overlapping times without moving a button when its link state changes.
  const ordered=options.sort((a,b)=>Number(b.overlap)-Number(a.overlap));
  const shown=ordered.filter((x,i)=>more||i<4||row.links?.includes(x.tag.id));
  const remaining=ordered.length-shown.length;
  const outside=(row.links?.length??0)-linked.length;
  return <div className="em-links">
    <div className="em-status">
      {linked.length?<strong className="em-confirmed"><Check size={14}/>Linked to {linked.length} {linked.length===1?'clip':'clips'}</strong>
        :row.linkedTasks?.length?null:<strong>{outside?'No clips in this selection':'No clip linked here'}</strong>}
      {!!outside&&<span>{outside} linked outside this selection</span>}
      {!!others.length&&<span>{others.length} {linked.length?'more ':''}{others.length===1?'clip':'clips'} with this code{timed&&!others.some(x=>x.overlap)?' at other times':''}</span>}
      {!options.length&&!outside&&<span>No matching clips in this selection</span>}
    </div>
    {options.length>0&&<div className="em-times">
      {shown.map(({tag,clip,range,recording,overlap})=>{
        const saved=row.links?.includes(tag.id);
        const label=sourceKey(recordings,clip);
        const role=tag.relation?.kind==='choice'?(tag.relation.rank?'Alternative':'Primary'):'';
        return <div className={'em-time'+(saved?' is-linked':'')} key={tag.id}>
          <button type="button" className="em-play" title={'Preview · '+recording} aria-label={'Preview '+range+' '+label} onClick={()=>play(clip,row.recordingIds[0])}>
            <Play size={11} fill="currentColor"/><span>{range}</span>
            {role&&<small>{role}</small>}
            {!saved&&overlap&&<small className="em-overlap">Overlaps</small>}
            <small className="em-origin">Coded on {recording}</small>
          </button>
          <button type="button" className="em-toggle" aria-label={(saved?'Unlink ':'Link ')+range+' '+label} onClick={()=>toggle(tag.id,!saved)}>
            {saved?<><Unlink size={13}/>Unlink</>:<><Link2 size={13}/>Link</>}
          </button>
        </div>
      })}
    </div>}
    {(more||remaining>0)&&<button className="qv-text-button" onClick={()=>setMore(!more)}>{more?'Show fewer':'Show '+remaining+' more '+(remaining===1?'clip':'clips')}</button>}
  </div>
}

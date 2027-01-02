import React from 'react';
import type {Study} from './model';
import {activityState,aiStageNames,projectAIActivities,type AIActivity} from './aiProvenance';
import {proposalCurrent,proposalOutputsAvailable} from './aiProposals';
import {transcriptionSourceCurrent} from './transcriptionReview';

const states={accepted:'Accepted',edited:'Edited and accepted',rejected:'Rejected',pending:'Awaiting review',failed:'Failed',canceled:'Canceled',incomplete:'No completed response'};
const events:Record<string,string>={requested:'Request sent',received:'Original draft received','draft-saved':'Human draft saved',accepted:'Accepted without edits',edited:'Edited and accepted',rejected:'Rejected',declined:'Rejected',failed:'Request failed',canceled:'Request canceled'};
const when=(at:string)=>Number.isFinite(Date.parse(at))?new Date(at).toLocaleString():'Time unavailable';
const json=(value:unknown)=><pre>{JSON.stringify(value,null,2)}</pre>;
export function AIActivityRecord({study,activity,open}:{study:Study;activity:AIActivity;open?:(id:string,time?:number)=>void}){
  const final=activity.events.at(-1)!;
  return <div className="ai-activity-record">
    <p><b>{states[activityState(activity)]}</b> · {final.model} · {when(final.at)}</p>
    {activity.kind==='proposal'?(()=>{
      const first=activity.events[0],draft=activity.events.find(e=>e.event==='received'),decision=activity.events.findLast(e=>['accepted','edited','rejected'].includes(e.event));
      const current=proposalCurrent(study,first.input),{codes,clips,texts}=first.input.context;
      return <>
        <p>{codes.length} code definitions · {clips.length} coded references · {texts.length} text sources. No original video or audio was sent by this proposal request.</p>
        <p>{current?'Recorded input still matches the project.':'Recorded input differs from the current project or its sources are unavailable.'} This check does not verify the AI interpretation.</p>
        {open&&first.input.taskId&&study.observations.some(o=>o.id===first.input.taskId)&&<button className="qv-text-button" onClick={()=>open(first.input.taskId!)}>Open source task</button>}
        {!!decision?.outputs?.length&&<p>{proposalOutputsAvailable(study,decision)?'Linked outputs are still present.':'A linked output was undone or removed. The decision remains recorded.'}</p>}
        <details><summary>Request and recorded sources</summary><p>{first.input.prompt}</p>{json({model:first.model,service:first.endpoint,input:first.input})}</details>
        {draft?.artifact&&<details><summary>Original AI draft</summary>{json(draft.artifact)}</details>}
        {activity.events.some(e=>e.event==='draft-saved'||e.event==='edited')&&<details><summary>Saved human edits</summary>{activity.events.filter(e=>e.event==='draft-saved'||e.event==='edited').map(e=><div key={e.id}><small>{when(e.at)} · {events[e.event]}</small>{json(e.artifact)}</div>)}</details>}
      </>;
    })():(()=>{
      const first=activity.events.find(e=>e.source)??activity.events[0],original=activity.events.find(e=>e.decision==='received'&&e.draftText),recording=study.sessions.flatMap(s=>s.recordings).find(r=>r.id===first.recordingId);
      const session=study.sessions.find(s=>s.recordings.some(r=>r.id===first.recordingId));
      return <>
        <p>Recorded source: {recording?.label??'Unavailable recording'}. {first.source&&first.provider?(transcriptionSourceCurrent(study,{...first,source:first.source})?'Source version still matches.':'Source changed or is unavailable.'):'Earlier record has no versioned source reference.'}</p>
        {open&&session&&study.observations.find(o=>o.sessionId===session.id)&&<button className="qv-text-button" onClick={()=>open(study.observations.find(o=>o.sessionId===session.id)!.id)}>Open source task</button>}
        <details><summary>Request and recorded sources</summary>{json({model:first.model,service:first.provider,language:first.language,source:first.source,estimate:first.estimate})}</details>
        {original&&<details><summary>Original AI draft</summary><pre>{original.draftText}</pre></details>}
        {activity.events.some(e=>e.reviewedText!==undefined)&&<details><summary>Saved human edits</summary>{activity.events.filter(e=>e.reviewedText!==undefined).map((e,i)=><div key={i}><small>{when(e.at)} · {events[e.decision]}</small><pre>{e.reviewedText}</pre></div>)}</details>}
      </>;
    })()}
    <details><summary>Decision timeline · {activity.events.length}</summary><ol>{activity.events.map((e,i)=><li key={i}>{when(e.at)} · {events['event' in e?e.event:e.decision]}{'message' in e&&e.message&&<p>{e.message}</p>}</li>)}</ol></details>
    <small>Project record only. Acceptance is a human decision, not verification of correctness.</small>
  </div>;
}
export function AIActivityHistory({study,open}:{study:Study;open?:(id:string,time?:number)=>void}){
  const activities=projectAIActivities(study);
  return <details className="ai-activity-history"><summary>AI activity · {activities.length}</summary>
    <p>Internal project records. Reports omit these details; exports can include a short AI use statement.</p>
    {!activities.length?<p>No AI activity is recorded in this project.</p>:activities.slice().reverse().map(a=><details key={a.kind+':'+a.id}><summary>{a.kind==='proposal'?aiStageNames[a.events[0].input.stage]:'transcription'} · {states[activityState(a)]} · {when(a.events[0].at)}</summary><AIActivityRecord study={study} activity={a} open={open}/></details>)}
  </details>;
}

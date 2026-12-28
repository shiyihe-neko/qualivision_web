import {isStudy, Material, Observation, Outcome, Study, uid} from './model';
import {parseTimedText} from './materialContent';
import {validateRecordingCues} from './recordingTranscripts';

export function setInterviewOutcome(s:Study,id:string,enabled:boolean):Study{
  const m=s.materials?.find(m=>m.id===id);
  if(!m||m.kind!=='text'||m.recordingId||m.transcriptSessionId)throw Error('Choose an independent text.');
  return {...s,materials:s.materials?.map(x=>x.id===id?{...x,interview:true,interviewOutcome:enabled}:x)};
}
export function outcomesFor(study:Study,o:Observation){
  const participant=study.participants.find(p=>p.id===o.participantId);
  const cameras=study.sessions.find(x=>x.id===o.sessionId)?.recordings??[];
  const interviews=(study.materials??[]).filter(m=>m.interviewOutcome&&m.participantId===o.participantId&&
    ![o.outcome,participant?.sharedOutcome,...Object.values(o.cameraOutcomes??{})].some(v=>v?.materialId===m.id));
  return [
    {id:'trial',label:'This task',value:o.outcome},
    {id:'participant',label:'Participant · '+o.participantId,value:participant?.sharedOutcome},
    ...cameras.map(r=>({id:r.id,label:r.label,value:o.cameraOutcomes?.[r.id]})),
    ...interviews.map(m=>({id:'interview:'+m.id,label:'Interview · '+m.label,value:{materialId:m.id,note:'',colors:[],evidenceIds:[]} as Outcome}))
  ];
}
export function hasOutcome(value?:Outcome){return !!(value?.colors.length||value?.materialId||value?.note)}
export function saveOutcome(s:Study,o:Observation,scope:string,value?:Outcome):Study{
  if(scope==='participant')return {...s,participants:s.participants.map(p=>p.id===o.participantId?{...p,sharedOutcome:value}:p)};
  return {...s,observations:s.observations.map(x=>{
    if(o.id!==x.id)return x;
    if(scope==='trial')return {...x,outcome:value};
    const cameraOutcomes={...x.cameraOutcomes};
    if(value)cameraOutcomes[scope]=value;else delete cameraOutcomes[scope];
    return {...x,cameraOutcomes};
  })};
}
export function addWorkspaceNote(s:Study,o:Pick<Observation,'participantId'> & Partial<Observation>,text:string,recordings:string[]=[],time?:number,end?:number):Study{
  const session=s.sessions.find(x=>x.id===o.sessionId)!;
  if(!text.trim())return s;
  if(time!==undefined&&(!session||!o.id||o.start===undefined||o.end===undefined||!Number.isFinite(time)||time<o.start||time>o.end||!recordings.length||
    recordings.some(id=>!session.recordings.some(r=>r.id===id))||(end!==undefined&&(!Number.isFinite(end)||end<=time||end>o.end))))throw Error('Check the selected times and recordings.');
  const note={id:uid('note'),participantId:o.participantId,text:text.trim(),...(time===undefined?{}:{observationId:o.id,recordingIds:recordings,start:time,end})};
  return {...s,workspaceNotes:[...(s.workspaceNotes??[]),note]};
}
export function replaceRecording(study:Study,id:string,fileKey:string,label:string,duration:number,kind:'audio'|'video'){
  const next=structuredClone(study);
  const session=next.sessions.find(s=>s.recordings.some(r=>r.id===id));
  if(!session||!Number.isFinite(duration)||duration<=0)throw Error('Choose a playable recording with a known duration.');
  const only=session.recordings.length===1;
  const trials=next.observations.filter(o=>o.sessionId===session.id);
  const ids=new Set(trials.map(o=>o.id));
  const singleFull=only&&trials.length===1&&trials[0].start===0&&trials[0].end===session.duration;
  if(!singleFull&&only&&trials.some(o=>o.end>duration))throw Error('This file is shorter than the existing trial boundaries. Import it as a new session.');
  const source=session.recordings.find(r=>r.id===id)!;
  Object.assign(source,{src:'',fileKey,path:label,label,duration,kind,offset:0});
  if(singleFull)trials[0].end=duration;
  if(only)session.duration=duration;
  const affected=(items?:string[])=>!items?.length||items.includes(id);
  const removed=new Set<string>();
  next.evidence=next.evidence.filter(e=>{
    if(!ids.has(e.observationId)||!affected(e.recordingIds))return true;
    const rest=(e.recordingIds??session.recordings.map(r=>r.id)).filter(x=>x!==id);
    if(!rest.length){removed.add(e.id);return false}
    e.recordingIds=rest;e.mediaTimes=e.mediaTimes?.filter(t=>t.recordingId!==id);
    return true;
  });
  next.assignments=next.assignments.filter(a=>!removed.has(a.evidenceId));
  next.workspaceNotes=(next.workspaceNotes??[]).filter(n=>{
    if(!n.observationId||!ids.has(n.observationId)||!n.recordingIds?.includes(id))return true;
    n.recordingIds=n.recordingIds.filter(r=>r!==id);
    return n.recordingIds.length>0;
  });
  for(const o of trials){
    o.reviewed=false;
    if(o.cameraOutcomes)delete o.cameraOutcomes[id];
    if(only)delete o.outcome;
    else if(o.outcome)o.outcome.evidenceIds=o.outcome.evidenceIds.filter(k=>!removed.has(k));
  }
  const linked=(m:Material)=>m.sessionId===session.id&&(m.recordingId===id||(only&&!!m.transcriptSessionId));
  const transcripts=next.materials?.filter(linked)??[];
  next.materials=next.materials?.filter(m=>!linked(m)).map(m=>m.sessionId===session.id&&m.id===id?
    {...m,src:'',fileKey,label,path:label,kind,duration,annotations:undefined}:m);
  next.transcripts=next.transcripts.filter(t=>t.sessionId!==session.id||(t.recordingId!==id&&(!only||!!t.recordingId)));
  if(!isStudy(next))throw Error('This change would invalidate study links. The original recording was kept.');
  const results=study.observations.filter(o=>ids.has(o.id)&&(hasOutcome(o.cameraOutcomes?.[id])||(only&&hasOutcome(o.outcome)))).length;
  const scriptCount=transcripts.length+Number(study.transcripts.length>next.transcripts.length&&!transcripts.some(m=>m.transcriptSessionId));
  const summary='Replace '+study.sessions.find(x=>x.id===session.id)!.recordings.find(r=>r.id===id)!.label+' with '+label+'? This clears '+removed.size+' single-source clips, '+((study.workspaceNotes?.length??0)-next.workspaceNotes.length)+' timed notes, '+scriptCount+' scripts with their annotations, and '+results+' linked outcomes. Shared clips keep their other sources. Participant notes and shared participant outcomes stay. All '+trials.length+' affected trials return to review.';
  return {next,summary};
}

export function replaceText(s:Study,m:Material,label:string,text:string):Study{
  const cues=parseTimedText(text);
  if(/\.(srt|vtt)$/i.test(label)&&!cues.length)throw Error('No readable timestamps in this transcript.');
  const session=s.sessions.find(x=>x.id===m.sessionId);
  if(m.recordingId&&session&&cues.length){
    const r=session.recordings.find(x=>x.id===m.recordingId)!;
    validateRecordingCues(cues,r.duration??session.duration+r.offset);
  }
  const next=structuredClone(s);
  if(m.transcriptSessionId)next.transcripts=next.transcripts.filter(t=>t.sessionId!==m.transcriptSessionId||t.recordingId!==m.recordingId);
  next.materials=[...(next.materials??[]).filter(x=>x.id!==m.id),{...m,label,path:label,text,src:'',fileKey:undefined,annotations:[],transcriptSessionId:undefined,transcriptOrigin:'uploaded',textMode:m.recordingId&&cues.length?'timed':'static'}];
  if(!isStudy(next))throw Error('Check the new file and its links.');
  return next;
}

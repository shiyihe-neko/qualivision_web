import {normalizeRelations} from './clipRelations';
import {detachRecordingVersions} from './streamVersions';
import {resetReviews} from './streamReviews';
import {Scope,conditionAxis,matchesCondition,appliesTo,materialScope,roleNames,isShared,isInterview} from './scopes';
import {isStudy, Material, Observation, Outcome, Study, uid} from './model';
import {hasTranscriptTimes,isTaskScript,parseTimedText} from './materialContent';
import {validateRecordingCues} from './recordingTranscripts';

export function setInterviewOutcome(s:Study,id:string,enabled:boolean):Study{
  const m=s.materials?.find(m=>m.id===id);
  if(!m||m.kind!=='text'||m.recordingId||m.transcriptSessionId)throw Error('Choose an independent text.');
  const interview=isInterview(m);
  return {...s,materials:s.materials?.map(x=>x.id===id?{...x,asOutcome:enabled,...(interview?{interview:true,interviewOutcome:enabled}:{})}:x)};
}
export interface OutcomeRow {
  id:string; scope:Scope; label:string; value?:Outcome; supplemental?:boolean;
}
function fileOutcome(m:Material,recording?:string):OutcomeRow{
  const role=isInterview(m)?'Interview':roleNames[m.materialRole??'reference'];
  return {id:'material:'+m.id,scope:materialScope(m),supplemental:true,
    label:m.submissionName?.trim()||[recording,m.materialRole==='submission'?'':role,m.label].filter(Boolean).join(' · '),
    value:{materialId:m.id,name:m.submissionName,note:m.outcomeNote??'',colors:[],evidenceIds:[]}};
}
export function sharedOutcomes(study:Study,people:string[],conditions?:Map<string,Set<string>>){
  const rows:{participantId:string;condition?:string;conditionLabel?:string;row:OutcomeRow}[]=[];
  const ids=new Set(people);
  for(const p of study.participants){
    if(!ids.has(p.id))continue;
    for(const c of p.conditionOutcomes??[]){
      if(hasOutcome(c.value)&&(!conditions||conditions.get(p.id)?.has(c.condition)))
        rows.push({participantId:p.id,condition:c.condition,conditionLabel:c.conditionLabel,row:{id:'condition',scope:'condition',label:c.value.name||'Outcome',value:c.value}});
    }
    if(hasOutcome(p.sharedOutcome))rows.push({participantId:p.id,row:{id:'participant',scope:'participant',label:p.sharedOutcome?.name||'Outcome',value:p.sharedOutcome}});
  }
  for(const m of study.materials??[]){
    if(!ids.has(m.participantId)||!(m.asOutcome??m.interviewOutcome)||!isShared(materialScope(m)))continue;
    if(m.scopeCondition&&conditions&&!conditions.get(m.participantId)?.has(m.scopeCondition))continue;
    if(study.participants.some(p=>p.id===m.participantId&&(p.sharedOutcome?.materialId===m.id||p.conditionOutcomes?.some(c=>c.value.materialId===m.id))))continue;
    rows.push({participantId:m.participantId,condition:m.scopeCondition,conditionLabel:m.scopeConditionLabel,row:fileOutcome(m)});
  }
  return rows;
}
export function outcomesFor(study:Study,o:Observation):OutcomeRow[]{
  const participant=study.participants.find(p=>p.id===o.participantId);
  const condition=participant?.conditionOutcomes?.find(c=>matchesCondition(o,c.condition,c.conditionLabel))?.value;
  const cameras=study.sessions.find(x=>x.id===o.sessionId)?.recordings??[];
  const extras=o.additionalSubmissions??[];
  const title=(v?:Outcome)=>v?.name?.trim()||study.materials?.find(m=>m.id===v?.materialId)?.label||'Outcome';
  const files=(study.materials??[]).filter(m=>(m.asOutcome??m.interviewOutcome)&&appliesTo(m,o)&&
    ![o.outcome,...extras.map(x=>x.value),participant?.sharedOutcome,condition,...Object.values(o.cameraOutcomes??{})].some(v=>v?.materialId===m.id));
  return [
    {id:'trial',scope:'task',label:title(o.outcome),value:o.outcome},
    ...extras.map(x=>({id:'submission:'+x.id,scope:'task' as const,label:title(x.value),value:x.value})),
    {id:'participant',scope:'participant',label:participant?.sharedOutcome?.name||'Outcome',value:participant?.sharedOutcome},
    ...(o.condition&&o.condition!=='Unspecified'?[{id:'condition',scope:'condition' as const,label:condition?.name||'Outcome',value:condition}]:[]),
    ...cameras.map(r=>({id:r.id,scope:'recording' as const,label:r.label,value:o.cameraOutcomes?.[r.id]})),
    ...files.map(m=>{
      const row=fileOutcome(m,cameras.find(r=>r.id===m.scopeRecordingId)?.label);
      row.value!.evidenceIds=study.evidence.filter(e=>e.observationId===o.id&&e.linkedMaterialIds?.includes(m.id)).map(e=>e.id);
      return row;
    })
  ];
}
export function hasOutcome(value?:Outcome){return !!(value?.colors.length||value?.materialId||value?.note)}
export function saveOutcome(s:Study,o:Observation,scope:string,value?:Outcome):Study{
  if(scope.startsWith('material:')){
    const id=scope.slice('material:'.length);
    return {...s,materials:s.materials?.map(m=>m.id!==id?m:value?
      {...m,submissionName:value.name,outcomeNote:value.note}:
      {...m,asOutcome:false,interviewOutcome:false})};
  }
  if(scope==='condition')return {...s,participants:s.participants.map(p=>{
    if(p.id!==o.participantId)return p;
    const conditionOutcomes=(p.conditionOutcomes??[]).filter(c=>!matchesCondition(o,c.condition,c.conditionLabel));
    if(value)conditionOutcomes.push({condition:o.condition,conditionLabel:conditionAxis(o),value});
    return {...p,conditionOutcomes};
  })};
  if(scope==='participant')return {...s,participants:s.participants.map(p=>p.id===o.participantId?{...p,sharedOutcome:value}:p)};
  return {...s,observations:s.observations.map(x=>{
    if(o.id!==x.id)return x;
    if(scope==='trial')return {...x,outcome:value};
    if(scope==='new-submission'||scope.startsWith('submission:')){
      const extras=x.additionalSubmissions??[];
      if(scope==='new-submission')return value?{...x,additionalSubmissions:[...extras,{id:uid('submission'),value}]}:x;
      const id=scope.slice('submission:'.length);
      return {...x,additionalSubmissions:value?extras.map(item=>item.id===id?{id,value}:item):extras.filter(item=>item.id!==id)};
    }
    const cameraOutcomes={...x.cameraOutcomes};
    if(value)cameraOutcomes[scope]=value;else delete cameraOutcomes[scope];
    return {...x,cameraOutcomes};
  })};
}
export function linkableOutcomes(s:Study,o:Observation){
  return outcomesFor(s,o).filter(r=>!isShared(r.scope)&&hasOutcome(r.value));
}
export function linkedClips(s:Study,o:Observation){
  return new Set(linkableOutcomes(s,o).flatMap(r=>r.value!.evidenceIds));
}
export function setClipLink(s:Study,observationId:string,id:string,target:string,linked:boolean):Study{
  const o=s.observations.find(x=>x.id===observationId);
  const row=o&&linkableOutcomes(s,o).find(x=>x.id===target);
  if(!o||!row?.value||!s.evidence.some(e=>e.id===id&&e.observationId===o.id))throw Error('Choose an outcome from this task.');
  const update=(list:string[],key:string)=>linked?[...new Set([...list,key])]:list.filter(x=>x!==key);
  if(row.supplemental){
    const materialId=row.value.materialId!;
    return {...s,evidence:s.evidence.map(e=>e.id===id?{...e,linkedMaterialIds:update(e.linkedMaterialIds??[],materialId)}:e)};
  }
  return saveOutcome(s,o,row.id,{...row.value,evidenceIds:update(row.value.evidenceIds,id)});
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
  const versionImpact=detachRecordingVersions(next,ids,id);
  const singleFull=only&&trials.length===1&&trials[0].start===0&&trials[0].end===session.duration;
  if(!singleFull&&only&&trials.some(o=>o.end>duration))throw Error('This file is shorter than the existing task boundaries. Import it as a new session.');
  const source=session.recordings.find(r=>r.id===id)!;
  Object.assign(source,{src:'',fileKey,path:label,label,duration,kind,offset:0});
  const clearCuts=only&&trials.some(task=>task.workspaceCuts?.length);
  if(clearCuts)for(const task of trials)delete task.workspaceCuts;
  if(singleFull)trials[0].end=duration;
  if(only)session.duration=duration;
  const affected=(items?:string[])=>!items?.length||items.includes(id);
  const removed=new Set<string>();
  next.evidence=next.evidence.filter(e=>{
    if(!ids.has(e.observationId)||!affected(e.recordingIds))return true;
    const rest=(e.recordingIds??session.recordings.map(r=>r.id)).filter(x=>x!==id);
    if(!rest.length){removed.add(e.id);return false}
    if(e.excerpt?.recordingId===id)delete e.excerpt;
    e.recordingIds=rest;e.mediaTimes=e.mediaTimes?.filter(t=>t.recordingId!==id);
    return true;
  });
  next.assignments=next.assignments.filter(a=>!removed.has(a.evidenceId));
  next.assignments=normalizeRelations(next).assignments;
  next.workspaceNotes=(next.workspaceNotes??[]).filter(n=>{
    if(!n.observationId||!ids.has(n.observationId)||!n.recordingIds?.includes(id))return true;
    n.recordingIds=n.recordingIds.filter(r=>r!==id);
    return n.recordingIds.length>0;
  });
  for(const o of trials){
    resetReviews(o);
    if(o.cameraOutcomes)delete o.cameraOutcomes[id];
    if(only){delete o.outcome;delete o.additionalSubmissions}
    else for(const v of [o.outcome,...(o.additionalSubmissions??[]).map(x=>x.value),...Object.values(o.cameraOutcomes??{})]){
      if(v)v.evidenceIds=v.evidenceIds.filter(k=>!removed.has(k));
    }
  }
  const linked=(m:Material)=>m.sessionId===session.id&&(m.recordingId===id||m.scopeRecordingId===id||(only&&!!m.transcriptSessionId));
  const transcripts=next.materials?.filter(linked)??[];
  next.materials=next.materials?.filter(m=>!linked(m)).map(m=>m.sessionId===session.id&&m.id===id?
    {...m,src:'',fileKey,label,path:label,kind,duration,annotations:undefined}:m);
  next.transcripts=next.transcripts.filter(t=>t.sessionId!==session.id||(t.recordingId!==id&&(!only||!!t.recordingId)));
  if(!isStudy(next))throw Error('This change would invalidate study links. The original recording was kept.');
  const results=study.observations.filter(o=>ids.has(o.id)).reduce((n,o)=>n+Number(hasOutcome(o.cameraOutcomes?.[id]))+
    (only?Number(hasOutcome(o.outcome))+(o.additionalSubmissions?.length??0):0),0);
  const scriptCount=transcripts.length+Number(study.transcripts.length>next.transcripts.length&&!transcripts.some(m=>m.transcriptSessionId));
  const summary='Replace '+study.sessions.find(x=>x.id===session.id)!.recordings.find(r=>r.id===id)!.label+' with '+label+'? This clears '+removed.size+' single-source clips, '+((study.workspaceNotes?.length??0)-next.workspaceNotes.length)+' timed notes, '+scriptCount+' recording files with their annotations, and '+results+' linked outcomes. Shared clips keep their other sources. Participant notes and shared participant outcomes stay. All '+trials.length+' affected tasks return to review.'+(clearCuts?' Workspace playback exclusions will be cleared.':'')+versionImpact;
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
  next.materials=[...(next.materials??[]).filter(x=>x.id!==m.id),{...m,label,path:label,text,src:'',fileKey:undefined,annotations:[],passageTimes:undefined,transcriptSessionId:undefined,transcriptOrigin:'uploaded',textMode:isTaskScript(m)&&hasTranscriptTimes(text)?'timed':'static'}];
  if(!isStudy(next))throw Error('Check the new file and its links.');
  return next;
}

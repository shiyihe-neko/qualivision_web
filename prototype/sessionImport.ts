import {applyImportNames,Batch,Source,checks,commitBatch,targetFor} from './assignment';
import {ImportItem} from './materials';
import {DisplayNames,Study,isStudy,conditionTitle} from './model';
import {Placement,toSlot} from './scopes';
import {hasTranscriptTimes,parseTimedText} from './materialContent';
import {matchedTranscriptRecording,validateRecordingCues} from './recordingTranscripts';

export type SessionItem=ImportItem & {assignment:Placement;task?:string};
export function sessionDefaults(f:ImportItem,primaryId?:string):Placement{
  if(f.role==='primary')return {scope:'task',materialRole:f.id===primaryId?'recording':'camera',asOutcome:false};
  if(f.recordingId)return {scope:'recording',materialRole:'transcript',recordingTarget:f.recordingId,asOutcome:false};
  if(f.kind==='text'&&/^((final[-_ ])?palette|colors)\.txt$/i.test(f.label))return {scope:'task',materialRole:'palette',asOutcome:true};
  if(['image','pdf','text'].includes(f.kind)&&/^(final|submission|outcome)([_. -]|$)/i.test(f.label))return {scope:'task',materialRole:'submission',asOutcome:true};
  const interview=['text','image','pdf'].includes(f.kind)&&/interview|debrief|post[-_ ]?task/i.test(f.label);
  return {scope:'participant',materialRole:interview?'interview':'reference',asOutcome:false};
}

// A matching basename is meaningful only within the same task.
export function suggestSession(items:(ImportItem & {task:string;assignment?:Placement})[]):SessionItem[]{
  const groups=new Map<string,typeof items>();
  for(const f of items){
    const key=JSON.stringify([f.participantId,f.task]);
    const group=groups.get(key)??[];
    group.push(f);
    groups.set(key,group);
  }
  const suggested=new Map<string,Placement>();
  for(const group of groups.values()){
    const media=group.filter(r=>r.kind==='audio'||r.kind==='video');
    const recordings=media.filter(r=>r.assignment?['recording','camera'].includes(r.assignment.materialRole):
      r.role==='primary'||(media.length===1&&r.kind==='audio'));
    const primary=recordings.find(r=>r.assignment?.materialRole==='recording')??
      recordings.filter(r=>!r.assignment).sort((a,b)=>b.duration-a.duration)[0];
    for(const f of group){
      if(f.assignment)continue;
      const recordingId=matchedTranscriptRecording(f.path,recordings);
      let a=sessionDefaults({...f,role:recordings.includes(f)?'primary':f.role,recordingId},primary?.id);
      if(a.materialRole==='reference'){
        if(f.kind==='image'||f.kind==='pdf'||/\.json$/i.test(f.label))
          a={scope:'task',materialRole:'submission',asOutcome:true};
        if(/\.(srt|vtt)$/i.test(f.label))
          a={scope:'recording',materialRole:'transcript',asOutcome:false};
      }
      suggested.set(f.id,a);
    }
  }
  return items.map(f=>({...f,assignment:f.assignment??suggested.get(f.id)!}));
}

export function prepareSession(study:Study,items:SessionItem[],label:string,condition:string){
  const fallback=label.trim()||'Task activity';
  const sources:Source[]=[];
  const existing:SessionItem[]=[];
  for(const f of items){
    const {assignment:a,participantId:participant,path,id,kind,duration,fileKey,text}=f;
    if(a.scope==='recording'&&a.recordingTarget&&study.sessions.some(s=>s.participantId===participant&&s.recordings.some(r=>r.id===a.recordingTarget))){
      existing.push(f);continue;
    }
    const task=f.task?.trim()||fallback;
    sources.push({participant,condition:condition.trim(),taskFolder:task,relative:id,label:f.label,path,id,kind,duration,fileKey,text,
      ...toSlot(a,targetFor(task))});
  }
  const batch:Batch={label:fallback,tasks:[...new Set(sources.map(s=>s.taskFolder))],condition:'',sequences:{},sources};
  const factor=conditionTitle(study);
  if(factor==='Tool')batch.axis='Tool';
  else if(factor!=='Condition'){batch.axis='Custom';batch.customLabel=factor}
  return {batch,existing};
}

export function commitSession(study:Study,items:SessionItem[],tags:string[],label:string,condition:string,names?:DisplayNames){
  const {batch,existing}=prepareSession(study,items,label,condition);
  const {errors,pending}=checks(batch,study);
  if(errors.size||pending.size)throw Error(errors.values().next().value||'Assign a role to each file.');
  const next=commitBatch(study,batch);
  if(study.assignmentDraft)next.assignmentDraft=study.assignmentDraft;
  for(const f of existing){
    const a=f.assignment;
    const session=next.sessions.find(s=>s.participantId===f.participantId&&s.recordings.some(r=>r.id===a.recordingTarget))!;
    const recording=session.recordings.find(r=>r.id===a.recordingTarget)!;
    const script=a.materialRole==='transcript';
    const timed=script&&/\.(srt|vtt)$/i.test(f.label);
    if(timed)validateRecordingCues(parseTimedText(f.text??''),recording.duration??session.duration+recording.offset);
    next.materials!.push({id:f.id,participantId:f.participantId,sessionId:session.id,kind:f.kind,fileKey:f.fileKey,
      label:f.label,path:f.path,text:f.text,src:'',role:f.kind==='text'?'transcript':'reference',scope:'recording',
      scopeRecordingId:recording.id,materialRole:a.materialRole,asOutcome:a.asOutcome,interview:a.materialRole==='interview',
      ...(script?{recordingId:recording.id,context:'task',transcriptOrigin:'uploaded',textMode:timed||hasTranscriptTimes(f.text??'')?'timed':'static'}:{})});
  }
  if(names){
    applyImportNames(next,names,batch.sources);
    for(const f of existing){
      const m=next.materials?.find(m=>m.id===f.id);
      if(m&&names.files&&Object.hasOwn(names.files,f.id))m.label=names.files[f.id];
    }
  }
  const people=new Set(items.map(f=>f.participantId));
  for(const p of next.participants)if(people.has(p.id))p.tags=[...new Set([...(p.tags??[]),...tags])];
  for(const s of next.sessions.slice(study.sessions.length))s.tags=tags;
  if(!isStudy(next))throw Error('Check the recording and file assignments.');
  return next;
}

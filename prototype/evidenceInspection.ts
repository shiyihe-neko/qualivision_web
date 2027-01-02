import {uid,clock,participantLabel,type Study,type Observation,type Recording,type Material,type AnalysisResult} from './model';
import {inputToken} from './analysisDependencies';
import {tasksInScope} from './analysisData';
import {codedIds} from './recordingEvidence';
import {readerPassages,taskTranscriptMaterials} from './materialContent';
import {sourceId,anchorIsCurrent} from './sourceVersions';
import {appliesTo} from './scopes';
import {mergedCuts} from './workspaceCuts';
import {matchesTags} from './materials';
import {textSource,type RecordItem,type EvidenceScope} from './sourceEvidence';
import {attach,evidenceResult} from './reporting';

export type InspectionTarget={kind:'time'|'text';participantId:string;taskId?:string;recordingId?:string;materialId?:string;cueId?:string;
 sourceId:string;sourceRevision?:string;token:string;start:number;end:number;quote:string};
export type InspectionRecord={version:1;id:string;at:string;actor:'local';target:InspectionTarget;note:string;
 rule:{version:1;order:'source-then-start';windowSeconds:number};findingId?:string;stance?:'support'|'counter'|'undecided'};
export type InspectionSource={key:string;label:string;task?:Observation}&({kind:'time';task:Observation;recording:Recording}|{kind:'text';material:Material});
export type InspectionUnit={key:string;target:InspectionTarget;label:string;coded:boolean;before?:string;after?:string};
const finite=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n);
const text=(v:unknown)=>typeof v==='string';
export function validInspections(value:unknown):value is InspectionRecord[]|undefined{
 if(value===undefined)return true;
 if(!Array.isArray(value)||new Set(value.map(r=>r?.id)).size!==value.length)return false;
 return value.every(r=>{const t=r?.target;return r?.version===1&&text(r.id)&&!!r.id&&text(r.at)&&Number.isFinite(Date.parse(r.at))&&r.actor==='local'&&text(r.note)&&
  !!t&&['time','text'].includes(t.kind)&&[t.participantId,t.sourceId,t.token,t.quote].every(text)&&!!t.participantId&&!!t.sourceId&&!!t.token&&
  [t.taskId,t.recordingId,t.materialId,t.cueId,t.sourceRevision].every(v=>v===undefined||text(v))&&finite(t.start)&&finite(t.end)&&t.start>=0&&t.end>t.start&&
  (t.kind==='time'?!!t.taskId&&!!t.recordingId&&!t.materialId&&!t.cueId:!!t.materialId&&Number.isInteger(t.start)&&Number.isInteger(t.end))&&
  r.rule?.version===1&&r.rule.order==='source-then-start'&&[10,20,30,60].includes(r.rule.windowSeconds)&&
  (r.findingId===undefined||text(r.findingId))&&(r.stance===undefined||['support','counter','undecided'].includes(r.stance));});
}
export function inspectionSources(study:Study,filter:EvidenceScope={}):InspectionSource[]{
 const tasks=tasksInScope(study,{participantIds:filter.participantIds??(filter.participant?[filter.participant]:[]),taskNames:filter.taskNames??(filter.task?[filter.task]:[]),conditionNames:filter.conditionNames??(filter.condition?[filter.condition]:[])},filter.tags??[])
  .filter(o=>(!filter.observationId||o.id===filter.observationId)&&(!filter.taskIds||filter.taskIds.has(o.id)));
 const allowed=new Set(tasks.map(t=>t.participantId)),scoped=!!filter.observationId||!!filter.taskIds||!!filter.taskNames?.length||!!filter.conditionNames?.length||!!filter.task||!!filter.condition;
 if(!scoped)for(const p of study.participants)if((!filter.participantIds?.length||filter.participantIds.includes(p.id))&&(!filter.participant||p.id===filter.participant)&&matchesTags(p.tags,filter.tags??[]))allowed.add(p.id);
 const out:InspectionSource[]=tasks.flatMap(task=>study.sessions.find(s=>s.id===task.sessionId)?.recordings.map(recording=>({kind:'time' as const,key:JSON.stringify(['time',task.id,recording.id]),task,recording,label:[participantLabel(study,task.participantId),task.condition,task.task,recording.label].join(' · ')}))??[]);
 const materials=[...study.materials??[]];
 for(const pid of allowed)for(const m of taskTranscriptMaterials(study,pid))if(!materials.some(v=>v.transcriptSessionId===m.transcriptSessionId&&v.recordingId===m.recordingId))materials.push(m);
 for(const material of materials)if(material.kind==='text'&&allowed.has(material.participantId)){
  const applicable=tasks.filter(t=>appliesTo(material,t)),task=filter.observationId?applicable.find(t=>t.id===filter.observationId):undefined;
  if(scoped&&!applicable.length)continue;
  out.push({kind:'text',key:JSON.stringify(['text',material.id,task?.id??'']),material,task,label:participantLabel(study,material.participantId)+' · '+material.label});
 }
 return out.sort((a,b)=>a.key.localeCompare(b.key));
}
const sourceItem=(s:InspectionSource)=>s.kind==='time'?s.recording:s.material;
function sourceToken(study:Study,s:InspectionSource){
 const item=sourceItem(s);
 return inputToken([sourceId(item),item.sourceRevision,item.fileKey,s.task&&[s.task.id,s.task.start,s.task.end,s.task.workspaceCuts],
  s.kind==='time'?[s.recording.offset,s.recording.duration]:readerPassages(study,s.material).map(p=>[p.id,p.text,p.offset,p.start,p.end])]);
}
function target(study:Study,s:InspectionSource,start:number,end:number,quote='',cueId?:string):InspectionTarget{
 const item=sourceItem(s);return {kind:s.kind,participantId:s.kind==='time'?s.task.participantId:s.material.participantId,taskId:s.task?.id,
  recordingId:s.kind==='time'?s.recording.id:undefined,materialId:s.kind==='text'?s.material.id:undefined,cueId,sourceId:sourceId(item),sourceRevision:item.sourceRevision,token:sourceToken(study,s),start,end,quote};
}
export function inspectionUnits(study:Study,s:InspectionSource,windowSeconds=20,coding=study):{units:InspectionUnit[];notice:string;excluded:number}{
 if(![10,20,30,60].includes(windowSeconds))throw Error('Choose a supported inspection window.');
 const base=target(study,s,0,1);
 const active=new Set(coding.codes.filter(c=>!c.archived&&!c.deletedAt).map(c=>c.id));
 if(s.kind==='text'){
  const passages=readerPassages(study,s.material).filter(p=>p.text.trim()),notes=(coding.materials?.find(m=>m.id===s.material.id)?.annotations??s.material.annotations??[]).filter(a=>a.codeId&&active.has(a.codeId)&&anchorIsCurrent(study,s.material,a));
  return {units:passages.map((p,i)=>({key:JSON.stringify([s.key,p.id,p.offset,p.text.length]),label:'Passage '+(i+1),target:{...base,start:p.offset,end:p.offset+p.text.length,quote:p.text,cueId:p.cueId??p.id},
   coded:notes.some(a=>a.cueId===(p.cueId??p.id)||!a.cueId&&a.from!==undefined&&a.to!==undefined&&a.from<p.offset+p.text.length&&a.to>p.offset),before:passages[i-1]?.text,after:passages[i+1]?.text})),notice:passages.length?'Text passages; no video duration is inferred.':'No readable text passages. Reconnect or add a transcript.',excluded:0};
 }
 const r=s.recording,o=s.task;
 if(!finite(r.duration)||r.duration<=0)return {units:[],notice:'Recording duration is unknown. Add or reconnect the recording; no time ranges were invented.',excluded:0};
 const start=Math.max(o.start,-r.offset),end=Math.min(o.end,r.duration-r.offset);
 if(end<=start)return {units:[],notice:'This recording has no reliable time range inside the task.',excluded:0};
 const cuts=mergedCuts(o.workspaceCuts??[],start,end),clips=new Map(coding.evidence.filter(e=>e.observationId===o.id).map(e=>[e.id,e]));
 const marked=coding.assignments.flatMap(a=>{const e=clips.get(a.evidenceId);return active.has(a.codeId)&&e?.end!==undefined&&!e.sourceAnchors?.some(v=>v.review)&&codedIds(study.sessions.find(s=>s.id===o.sessionId)!.recordings,e).includes(r.id)?[{start:e.start,end:e.end}]:[]});
 const boundaries=[...new Set([start,end,...cuts.flatMap(c=>[c.start,c.end]),...marked.flatMap(m=>[Math.max(start,m.start),Math.min(end,m.end)]).filter(t=>t>start&&t<end)])].sort((a,b)=>a-b),units:InspectionUnit[]=[];
 for(let i=1;i<boundaries.length;i++){
  const a=boundaries[i-1],b=boundaries[i];if(b<=a||cuts.some(c=>a<c.end&&b>c.start))continue;
  const coded=marked.some(m=>a<m.end&&b>m.start);
  for(let from=a;from<b;from+=windowSeconds){const to=Math.min(b,from+windowSeconds);units.push({key:JSON.stringify([s.key,from,to]),target:{...base,start:from,end:to},label:clock(from)+'–'+clock(to),coded});if(units.length>=5000)return {units,notice:'Showing the first 5,000 ranges in source/time order. Later ranges remain outside this displayed batch.',excluded:cuts.reduce((n,c)=>n+c.end-c.start,0)};}
 }
 return {units,notice:'Task range for this recording; interval coding only. Point events do not mark an entire interval as coded.',excluded:cuts.reduce((n,c)=>n+c.end-c.start,0)};
}
export function inspectionSource(study:Study,t:InspectionTarget){
 return inspectionSources(study,t.taskId?{observationId:t.taskId}:{participant:t.participantId}).find(s=>s.kind===t.kind&&sourceId(sourceItem(s))===t.sourceId&&(s.kind==='time'?s.recording.id===t.recordingId:s.material.id===t.materialId));
}
export function inspectionStatus(study:Study,record:InspectionRecord){
 const source=inspectionSource(study,record.target);return !source?'missing':sourceToken(study,source)===record.target.token?'current':'review';
}
export function inspected(study:Study,unit:InspectionUnit){
 const t=unit.target;return (study.evidenceInspections??[]).some(r=>r.target.token===t.token&&r.target.sourceId===t.sourceId&&r.target.taskId===t.taskId&&r.target.kind===t.kind&&r.target.cueId===t.cueId&&r.target.start<=t.start&&r.target.end>=t.end);
}
export function recordInspection(study:Study,unit:InspectionUnit,note:string,windowSeconds=20):{study:Study;record:InspectionRecord}{
 const s=inspectionSource(study,unit.target);if(!s||sourceToken(study,s)!==unit.target.token)throw Error('This source or range changed. Inspect its current version before recording a check.');
 const t=unit.target;
 if(!finite(t.start)||!finite(t.end)||t.participantId!==(s.kind==='time'?s.task.participantId:s.material.participantId))throw Error('Choose a valid source range.');
 if(![10,20,30,60].includes(windowSeconds))throw Error('Choose a supported inspection window.');
 if(s.kind==='time'){
  if(!finite(s.recording.duration)||t.start<Math.max(s.task.start,-s.recording.offset)||t.end>Math.min(s.task.end,s.recording.duration-s.recording.offset)||t.end<=t.start||t.end-t.start>windowSeconds||mergedCuts(s.task.workspaceCuts??[],t.start,t.end).length)throw Error('Choose an available source range.');
 }else if(!readerPassages(study,s.material).some(p=>(p.cueId??p.id)===t.cueId&&p.offset===t.start&&p.offset+p.text.length===t.end&&p.text===t.quote))throw Error('Choose a current text passage.');
 const record:InspectionRecord={version:1,id:uid('inspection'),at:new Date().toISOString(),actor:'local',target:JSON.parse(JSON.stringify(unit.target)),note:note.trim(),rule:{version:1,order:'source-then-start',windowSeconds}};
 return {study:{...study,evidenceInspections:[...study.evidenceInspections??[],record]},record};
}
export function inspectionRecordItem(study:Study,r:InspectionRecord):RecordItem{
 const t=r.target,task=study.observations.find(o=>o.id===t.taskId),source=inspectionSource(study,t),m=source?.kind==='text'?source.material:undefined;
 const anchors=t.sourceRevision&&study.sourceVersions?.some(v=>v.id===t.sourceRevision)?[{sourceId:t.sourceId,revision:t.sourceRevision,timeBasis:'session' as const,start:t.start,end:t.end}]:undefined;
 return {id:'inspection:'+r.id,source:t.kind==='time'?(source?.kind==='time'&&source.recording.kind==='audio'?'Audio':'Video'):m?textSource(m):'Other text',participant:t.participantId,task,scope:'Explicit inspection',file:source?.label??t.sourceId,
  range:t.kind==='time'?clock(t.start)+'–'+clock(t.end):'Passage · '+t.cueId,quote:t.quote,memo:r.note,recording:t.recordingId??'',recordingIds:t.recordingId?[t.recordingId]:[],sessionId:task?.sessionId,
  stale:inspectionStatus(study,r)!=='current',timing:t.kind==='time'?{start:t.start,end:t.end}:undefined,
  clip:t.kind==='time'&&task?{id:'inspection-range:'+r.id,observationId:task.id,start:t.start,end:t.end,memo:r.note,recordingIds:[t.recordingId!],sourceAnchors:anchors}:undefined};
}
export function amendInspectionNote(study:Study,id:string,note:string,expected:string):Study{
 const old=study.evidenceInspections?.find(r=>r.id===id);
 if(!old||old.note!==expected)throw Error('This inspection note changed. Review the current note before saving.');
 return {...study,evidenceInspections:study.evidenceInspections!.map(r=>r.id===id?{...r,note:note.trim()}:r)};
}
export function linkInspection(study:Study,id:string,findingId:string,stance:'support'|'counter'|'undecided'):Study{
 const r=study.evidenceInspections?.find(r=>r.id===id);if(!r||!study.report?.findings.some(f=>f.id===findingId))throw Error('Choose an existing finding and a recorded inspection.');
 if(stance!=='undecided'&&inspectionStatus(study,r)!=='current')throw Error('This source changed. Recheck its current version before adding evidence.');
 const itemId='inspection-item:'+id;
 let next:Study={...study,evidenceInspections:study.evidenceInspections!.map(v=>v.id===id?{...v,findingId,stance}:v),report:{...study.report,findings:study.report.findings.map(f=>({...f,items:f.items.filter(i=>i.id!==itemId)}))}};
 if(stance==='undecided')return next;
 const item:AnalysisResult={...evidenceResult(inspectionRecordItem(study,r),undefined,study),id:itemId,inspectionId:id,title:'Inspection · '+inspectionRecordItem(study,r).range,note:r.note,method:'Explicit researcher inspection; not a code assignment or evidence-completeness certificate.'};
 next={...next,analysisResults:[...next.analysisResults?.filter(a=>a.id!==itemId)??[],item]};next=attach(next,findingId,'',item);
 return {...next,report:{...next.report!,findings:next.report!.findings.map(f=>f.id===findingId?{...f,items:f.items.map(i=>i.id===itemId?{...i,counter:stance==='counter'}:i)}:f)}};
}

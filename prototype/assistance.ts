import type {Study} from './model';
import {storagePrefix} from './site';
import {validExperiment,type ExperimentConfiguration} from './experiment';

export const stages={
  preparation:['Data preparation','Transcribe recordings','Review the first timed segment against the recording before coding.'],
  codebook:['Codebook','Develop codes and definitions','Add a boundary case to distinguish exploration from refinement.'],
  coding:['Coding','Suggest codes for a clip','Consider “Exploration” when the participant tries several options.'],
  comparison:['Comparison','Review coding differences','Check whether the two coders used the same start and end points.'],
  analysis:['Analysis','Explore patterns and charts','Compare code frequency per minute across tasks of different lengths.'],
  reporting:['Reporting','Review findings and evidence','Include a contrasting example and describe which participants contributed evidence.']
} as const;
export const levels={off:'Off',demand:'On demand',proactive:'Proactive',automatic:'Automatic'};
export type Stage=keyof typeof stages;
export type Level=keyof typeof levels;
export type Plan={enabled:boolean;levels:Record<Stage,Level>};
export const stageIds=Object.keys(stages) as Stage[];
export const levelIds=Object.keys(levels) as Level[];
export function readPlan(raw:string|null):Plan{
  let v;
  try{v=JSON.parse(raw||'null')}catch{v=null}
  return {enabled:v?.enabled===true,levels:Object.fromEntries(stageIds.map(s=>[s,levelIds.includes(v?.levels?.[s])?v.levels[s]:'off'])) as Plan['levels']};
}
export const effective=(plan:Plan,stage:Stage):Level=>plan.enabled?plan.levels[stage]:'off';
// A first-time user gets one predictable preset. Existing per-stage choices
// survive the master switch, including the original research conditions.
export function toggleAssistance(plan:Plan,enabled:boolean):Plan{
  return {...plan,enabled,levels:enabled&&stageIds.every(s=>plan.levels[s]==='off')?
    Object.fromEntries(stageIds.map(s=>[s,'demand'])) as Plan['levels']:plan.levels};
}
export const onDemandPlan=(plan:Plan):Plan=>({...plan,levels:Object.fromEntries(stageIds.map(s=>[s,'demand'])) as Plan['levels']});
export const planKey=(id:string)=>storagePrefix+'qv-assistance-v1:'+JSON.stringify(id);
export const logPrefix=(id:string)=>storagePrefix+'qv-study-log-v1:'+JSON.stringify(id)+':';
export type Source='manual'|'example'|'transcription'|'proposal'|'system';
export type Action='Started session'|'Stopped session'|'Changed setup'|'Opened stage'|'Changed task'|'Opened view'|'Requested assistance'|'Offered suggestion'|'Showed draft'|'Accepted'|'Edited and accepted'|'Dismissed'|'Declined'|'Canceled'|'Sent request'|'Request failed'|'Received transcript'|'Imported transcript'|'Updated codes'|'Updated coding'|'Updated findings'|'Updated materials'|'Added result'|'Updated participants'|'Updated tasks'|'Updated comparison'|'Updated transcript'|'Inspected difference'|'Opened source'|'Returned to analysis'|'Confirmed design'|'Changed comparison intent'|'Reviewed finding'|'Opened checks'|'Displayed review reminder'|'Opened proposal'|'Changed task code'|'Activity paused'|'Activity resumed';
export type EventInfo={source?:Source;interaction?:string;model?:string;version?:string;count?:number;duration_ms?:number;view?:string;task_run?:number;object_run?:number;task_code?:string};
export type StudyEvent={time:string;elapsed_ms:number;stage:Stage|'settings';level:Level;action:Action;setup?:Plan}&EventInfo;
export type ResearchRun={id:string;condition:string;examples:boolean;started:string;events:StudyEvent[];configuration?:ExperimentConfiguration;build?:string};
export function newRun(condition:string,examples:boolean,configuration?:ExperimentConfiguration):ResearchRun{
  if(configuration&&!validExperiment(configuration))throw Error('Invalid experiment configuration.');
  return {id:crypto.randomUUID(),condition:condition.trim().slice(0,80),examples,started:new Date().toISOString(),events:[],...configuration?{configuration:structuredClone(configuration)}:{}};
}
export function record(run:ResearchRun,plan:Plan,stage:Stage|'settings',action:Action,info:EventInfo={},now=new Date()):StudyEvent{
  const {source='system',interaction,model,version,count,duration_ms,view,task_run,object_run,task_code}=info;
  return {time:now.toISOString(),elapsed_ms:Math.max(run.events.at(-1)?.elapsed_ms??0,now.getTime()-Date.parse(run.started),0),stage,action,
    level:stage==='settings'?'off':effective(plan,stage),source,interaction,model,version,count,duration_ms,view,task_run,
    ...Number.isSafeInteger(object_run)&&object_run!>0?{object_run}:{},...task_code&&run.configuration?.taskOrder.includes(task_code)?{task_code}:{},
    setup:action==='Started session'||action==='Changed setup'?plan:undefined};
}
export function loadRuns(storage:Storage,id:string){
  const prefix=logPrefix(id),runs:ResearchRun[]=[];
  for(let i=0;i<storage.length;i++){
    const key=storage.key(i);
    if(!key?.startsWith(prefix))continue;
    const run=JSON.parse(storage.getItem(key)!);
    if(!run||typeof run.id!=='string'||!Array.isArray(run.events))throw Error('Unreadable session');
    runs.push(run);
  }
  return runs.sort((a,b)=>b.started.localeCompare(a.started));
}
export function eventRows(runs:ResearchRun[]){
  const safe=(s:string)=>/^[\s]*[=+@-]/.test(s)?"'"+s:s;
  return runs.flatMap(r=>r.events.map((e,i)=>({
    session:r.id,condition:safe(r.condition),examples:r.examples,event:i+1,time:e.time,elapsed_ms:e.elapsed_ms,
    stage:e.stage,level:e.level,action:e.action,source:e.source??'',interaction:e.interaction??'',task_run:e.task_run??null,
    model:safe(e.model??''),version:e.version??'',count:e.count??null,duration_ms:e.duration_ms??null,view:e.view??'',
    setup:e.setup?JSON.stringify(e.setup):''
    ,object_run:e.object_run??null,task_code:e.task_code??'',protocol:r.configuration?.protocol??'',build:r.build??r.configuration?.build??'',dataset:r.configuration?.dataset??'',
    task_order:r.configuration?.taskOrder.join(',')??'',features:r.configuration?JSON.stringify(r.configuration.features):'',ai_contract:r.configuration?.ai?JSON.stringify(r.configuration.ai):''
  })));
}
// Compare committed project changes only. Never put project content, names or source IDs into the log.
export function activity(previous:Study,next:Study):[Stage,Action,number][]{
  const events:[Stage,Action,number][]=[];
  function changed(key:'participants'|'observations'|'codes'|'assignments'|'evidence'|'report'|'materials'|'streamPairs'){
    return previous[key]!==next[key]&&JSON.stringify(previous[key])!==JSON.stringify(next[key]);
  }
  if(changed('participants'))events.push(['preparation','Updated participants',next.participants.length]);
  if(changed('observations'))events.push(['preparation','Updated tasks',next.observations.length]);
  if(changed('codes'))events.push(['codebook','Updated codes',next.codes.length]);
  if(changed('assignments')||changed('evidence'))events.push(['coding','Updated coding',next.assignments.length]);
  if(changed('streamPairs'))events.push(['comparison','Updated comparison',next.streamPairs?.length??0]);
  if((next.analysisResults?.length??0)>(previous.analysisResults?.length??0))events.push(['reporting','Added result',next.analysisResults!.length]);
  if(changed('report'))events.push(['reporting','Updated findings',next.report?.findings.length??0]);
  if(changed('materials')){
    const edited=next.materials?.some(m=>m.transcriptOrigin==='ai'&&previous.materials?.some(p=>p.id===m.id&&p.text!==m.text));
    events.push(['preparation',edited?'Updated transcript':'Updated materials',next.materials?.length??0]);
  }
  return events;
}

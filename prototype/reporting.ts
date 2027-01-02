import {metricIncludesClip,descendantIds} from './analysisData';
import {conditionTask} from './taskContext';
import {uid,type Study,type Code,type Evidence,type ReviewMark,type EvidenceOrigins,type AnalysisResult,type ReportDraft,type ReportRef,type Row,type Finding} from './model';
import {bookOf} from './codeGroups';
import type {RecordItem} from './sourceEvidence';

export const draftFor=(study:Study):ReportDraft=>study.report??{title:study.title,question:'',findings:[]};
export const move=<T,>(arr:T[],from:number,step:number)=>{
  const to=from+step;
  if(from<0||to<0||from>=arr.length||to>=arr.length)return arr;
  const next=arr.slice();next.splice(to,0,...next.splice(from,1));return next;
};
export function attach(study:Study,target:string,title:string,result?:AnalysisResult){
  const draft=draftFor(study);
  const items=result?[{id:result.id}]:[];
  const findings=target?draft.findings.map(f=>f.id===target&&!f.items.some(i=>i.id===result?.id)?{...f,items:[...f.items,...items]}:f):
    [...draft.findings,{id:uid('finding'),title:title.trim(),interpretation:'',items,sentenceChecks:[]}];
  const pool=study.analysisResults??[];
  return {...study,report:{...draft,findings},analysisResults:result&&!pool.some(a=>a.id===result.id)?[...pool,result]:pool};
}
export function unused(study:Study){
  const used=new Set(study.report?.findings.flatMap(f=>f.items.map(i=>i.id)));
  return (study.analysisResults??[]).filter(a=>!used.has(a.id));
}
export function definitionUsed(study:Study|undefined,code:Code,version=code.version){
  return version===code.version?code.definition:study?.revisions.flatMap(r=>[r.before,r.after]).find(c=>c?.id===code.id&&c.version===version)?.definition??'Earlier definition unavailable';
}
export function evidenceResult(r:RecordItem,role?:string,study?:Study):AnalysisResult{
  return {id:uid('source'),created:new Date().toISOString(),title:r.code?.label||r.source+' note',scope:[r.code&&bookOf(r.code),role].filter(Boolean).join(' · '),
    origins:{participants:[r.participant],tasks:r.task?[r.task.task]:[],clips:r.clip?[r.clip.id]:[],marks:r.clip&&r.task?[snapshot(r.clip,r.task,r.code,r.recordingIds,undefined,r.version,study)]:undefined},
    definition:r.code?definitionUsed(study,r.code,r.version):undefined,note:'',rows:[],restricted:true,
    evidence:{codeId:r.code?.id,codeVersion:r.version,sourceAnchors:r.clip?.sourceAnchors??(r.annotation?.anchor?[r.annotation.anchor]:undefined),source:r.source,recordId:r.id,participant:r.participant,task:r.task?[conditionTask(r.task),'Trial '+r.task.trial].filter(Boolean).join(' · '):r.scope,
      range:r.range,quote:r.quote,observationId:r.clip?.observationId??r.task?.id,start:r.clip?.start??r.timing?.start,recordingIds:r.recordingIds}};
}

// Store membership when the snapshot is made. Later edits and filter changes
// must not change a saved figure's sample or double-count shared clips.
const distinct=(xs:unknown[])=>[...new Set(xs.filter((x):x is string=>typeof x==='string'&&!!x.trim()))];
export function rowOrigins(rows:Row[],clips:string[]=[]):EvidenceOrigins{
  return {participants:distinct(rows.map(r=>r.participant)),tasks:distinct(rows.map(r=>r.task)),clips:distinct(clips)};
}
// Only coding measures contribute clips. Numeric outcomes and external measures
// can have a valid participant sample without using any recording marks.
export function measureOrigins(rows:Row[],video:Study,keys:string[]):EvidenceOrigins{
  const runs=new Set(rows.map(r=>r.observation_id));
  const codeKeys=keys.filter(k=>k.startsWith('code:')),codeIds=new Set(codeKeys.flatMap(k=>[...descendantIds(video,k.slice(5))]));
  const matches=new Set(video.assignments.filter(a=>codeIds.has(a.codeId)).map(a=>a.evidenceId));
  const clips=video.evidence.filter(e=>runs.has(e.observationId)&&metricIncludesClip(keys,e.end===undefined)&&(!codeKeys.length||matches.has(e.id)));
  const chosen=new Set(clips.map(e=>e.id)),byId=new Map(clips.map(e=>[e.id,e])),codes=new Map(video.codes.map(c=>[c.id,c]));
  const marks=video.assignments.filter(a=>chosen.has(a.evidenceId)).map(a=>({clip:byId.get(a.evidenceId)!,code:codes.get(a.codeId),tag:a}));
  return {...rowOrigins(rows,clips.map(e=>e.id)),marks:markOrigins(video,marks).marks};

}
function snapshot(clip:Evidence,run:Study['observations'][number],code?:Code,ids?:string[],pair?:string,version=code?.version,study?:Study):ReviewMark{
  return {clipId:clip.id,trial:run.trial,run:run.id,participant:run.participantId,task:run.task,start:clip.start,end:clip.end,
    recordings:ids??clip.recordingIds??clip.mediaTimes?.map(m=>m.recordingId)??[],code:code?.label??'',
    stream:code?bookOf(code):'',definition:code?definitionUsed(study,code,version):'',codeId:code?.id,codeVersion:version,pair};
}
export function markOrigins(study:Study,marks:{clip:Pick<Evidence,'id'|'observationId'>&Partial<Evidence>;code?:Code;pair?:string;tag?:{codeVersion:number}}[]):EvidenceOrigins{
  const runs=new Set(marks.map(m=>m.clip.observationId));
  const tasks=new Map(study.observations.map(o=>[o.id,o]));
  const origins=rowOrigins(study.observations.filter(o=>runs.has(o.id)).map(o=>({participant:o.participantId,task:o.task})),marks.map(m=>m.clip.id));
  origins.marks=marks.flatMap(({clip,code,pair,tag})=>{
    const run=tasks.get(clip.observationId);
    return run&&clip.start!==undefined?[snapshot(clip as Evidence,run,code,undefined,pair,tag?.codeVersion,study)]:[];
  });
  return origins;
}
export function findingCoverage(study:Study,items:AnalysisResult[]){
  const people=new Set<string>(),tasks=new Set<string>(),clips=new Set<string>(),excerpts=new Set<string>();
  let unknown=0,live=0;
  for(const a of items){
    const e=a.evidence;
    if(e&&(!e.observationId||!['Video','Audio'].includes(e.source)))excerpts.add(e.recordId);
    if(a.origins){
      a.origins.participants.forEach(id=>people.add(id));
      a.origins.tasks.forEach(t=>tasks.add(t));
      a.origins.clips.forEach(id=>clips.add(id));
    }else if(e){
      // Older evidence used the assignment ID and a formatted task label.
      if(e.participant)people.add(e.participant);
      const task=study.observations.find(o=>o.id===e.observationId);
      if(task)tasks.add(task.task);
      else if(e.task.includes(' · Trial '))tasks.add(e.task.split(' · ')[0]);
      if(e.observationId)clips.add(study.assignments.find(a=>a.id===e.recordId)?.evidenceId??e.recordId);
    }else if(a.recipe)live++;
    else unknown++;
  }
  const count=(n:number,unit:string)=>n?n+' '+unit+(n===1?'':'s'):'';
  // origins.tasks stores distinct task names, not participant × task × attempt
  // instances. Old snapshots cannot safely reconstruct their original run count.
  const label=[count(people.size,'participant'),count(tasks.size,'task type'),count(clips.size,'clip'),count(excerpts.size,'excerpt')].filter(Boolean).join(' · ');
  return [label,unknown?(label?'Partial coverage':'Coverage unavailable'):live?(label?'More coverage in report preview':'Coverage in report preview'):''].filter(Boolean).join(' · ');
}

export const defaultReportOptions={
  findings:true,charts:true,evidence:true,counterexamples:true,methods:false,identifiers:false
};
export type ReportOptions=typeof defaultReportOptions;
export type PrintedItem={title:string;caption:string;counter:boolean;image?:string;rows:Row[];source:string;quote:string;note:string;details:string;definition:string;method:string};
export function reportContent(study:Study,options:ReportOptions,collect?:(a:AnalysisResult)=>void,collectFinding?:(f:Finding)=>void){
  const {identifiers,methods}=options,draft=draftFor(study);
  const pool=new Map(study.analysisResults?.map(a=>[a.id,a]));
  let withheld=0,preliminary=false;
  const findings=draft.findings.filter(f=>!f.excluded).flatMap(f=>{
    const visible:AnalysisResult[]=[];
    const items=f.items.flatMap((ref:ReportRef):PrintedItem[]=>{
      const a=pool.get(ref.id);if(!a)return [];
      const e=a.evidence;
      if(ref.counter&&!options.counterexamples)return [];
      if(!e&&!options.charts)return [];
      if(e&&!ref.counter&&!options.evidence)return [];
      // A saved image or arbitrary query cannot be safely relabelled after capture.
      if(!identifiers&&!e&&a.restricted!==false){withheld++;return []}
      visible.push(a);collect?.(a);
      const legacyQuery=!a.method&&/^(?:(?:select|with)\b|--|\/\*)/i.test(a.note.trim());
      return [{title:a.title,caption:ref.caption??'',counter:!!ref.counter,image:a.image,rows:a.image?[]:a.rows,
        source:e?[e.source,identifiers&&e.participant,identifiers?e.task:a.origins?.tasks[0],e.range].filter(Boolean).join(' · '):'',
        quote:e?.quote??'',note:legacyQuery?'Query result':a.note,
        details:[a.coverage,methods&&identifiers&&a.scope,methods&&new Date(a.created).toLocaleString()].filter(Boolean).join(' · '),
        definition:methods?a.definition??'':'',method:methods&&identifiers?a.method??(legacyQuery?a.note:''):''}];
    });
    if(!options.findings&&!items.length)return [];
    collectFinding?.(f);
    const relevant=options.findings?f.items.flatMap(ref=>pool.get(ref.id)??[]):visible;
    if(relevant.some(a=>a.preliminary??a.scope.includes('Preview')))preliminary=true;
    return [{title:options.findings?f.title.trim():'',interpretation:options.findings?f.interpretation:'',
      coverage:findingCoverage(study,visible),items}];
  });
  return {title:draft.title.trim()||study.title,question:draft.question,findings,withheld,preliminary,date:new Date().toLocaleDateString()};
}
export type ReportContent=ReturnType<typeof reportContent>&{aiStatement?:string};

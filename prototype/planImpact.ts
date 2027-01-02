import type {Study} from './model';
import {validComparisonIntent,type ComparisonIntent} from './comparisonIntent';
import {bookIdentity,resolveBookLabel} from './identityRegistry';
import {codingProjection,queryAnalysis,type AnalysisQuery} from './analysisEngine';
import {descendantIds} from './analysisData';
import {entries,expandLegacy,resolveReadings,type Entry} from './clipRelations';
import {distinctMarks} from './comparison';
import {both,pairedMetrics,taskDifference,streamLane,type Difference,type PairedData,type PairMetric,type TaskPair} from './pairedStreams';
import {taskTime,withTimeDefinition} from './measureDefinitions';

export type PlanComparison={version:1;bookId:string;first:string;second:string;intent?:ComparisonIntent};
export function validPlanComparison(value:unknown):value is PlanComparison{
  const v=value as PlanComparison;
  return !!v&&v.version===1&&typeof v.bookId==='string'&&!!v.bookId&&typeof v.first==='string'&&typeof v.second==='string'&&v.first!==v.second&&(v.intent===undefined||validComparisonIntent(v.intent));
}
export function comparisonPlans(study:Study,bookId:string){
  const book=bookIdentity(study,bookId),label=book?.label??resolveBookLabel(study,bookId);
  return [{id:'',label:'Original'},...study.codingPlans?.filter(p=>p.book===label).map(p=>({id:p.id,label:p.name}))??[]];
}
export function comparisonBook(study:Study,selection:PlanComparison){
  if(!validPlanComparison(selection))throw Error('Choose two different coding versions.');
  const book=bookIdentity(study,selection.bookId);
  if(!book)throw Error('This comparison codebook is no longer available.');
  const options=comparisonPlans(study,book.id);
  if(![selection.first,selection.second].every(id=>options.some(p=>p.id===id)))throw Error('A compared coding version is no longer available.');
  return book;
}

// Read-only two-sided projection. Task eligibility and the coverage denominator
// come from Original, independently of either compared plan. No setMain/editing
// state is changed and shared marks are not copied into the stored project.
export function comparePlans(study:Study,selection:PlanComparison,query:AnalysisQuery={}):PairedData{
  const book=comparisonBook(study,selection),definition=query.timeDefinition??taskTime;
  const other=(query.plans??[]).filter(([key])=>resolveBookLabel(study,key)!==book.label);
  const base={...query,book:book.label,stream:book.label,versionKey:undefined,swappedTasks:undefined};
  const selected=queryAnalysis(study,{...base,plans:[...other,[book.label,'']]});
  const projections=both(i=>codingProjection(study,{...base,plans:[...other,[book.label,i?selection.second:selection.first]]}).data);
  const codes=selected.codes.map(c=>projections.flatMap(p=>p.codes).find(v=>v.id===c.id&&!v.variantOf)??c);
  if(query.codeId&&query.codeId!=='all'&&!codes.some(c=>c.id===query.codeId))throw Error('Choose a code in the compared codebook.');
  const scope=query.codeId&&query.codeId!=='all'?descendantIds(study,query.codeId):new Set(codes.filter(c=>!c.variantOf).map(c=>c.id));
  const all=projections.map(p=>entries(p).filter(m=>codes.some(c=>c.id===m.code.id))) as [Entry[],Entry[]];
  const activeRows=selected.rows.filter(r=>Number(r.observed_seconds)>0&&(r.coding_reviewed===true||query.preview===true&&
    (r.coding_included===true||all.some(ms=>ms.some(m=>m.clip.observationId===r.observation_id&&scope.has(m.code.id))))));
  const taskIds=new Set(activeRows.map(r=>String(r.observation_id)));
  const coverage=both(i=>new Map(withTimeDefinition(activeRows.map(r=>({...r,coding_included:true})),projections[i],study,query.codeId??'all',definition,query.preview===true,scope).map(r=>[r.observation_id,r])));
  const eligibleCodes=definition.basis==='code'?descendantIds(study,definition.eligibleCodeId!):new Set<string>();
  const baseline=entries(resolveReadings(expandLegacy(study),[])).filter(m=>eligibleCodes.has(m.code.id));
  const pairs=new Map<string,TaskPair>();
  for(const task of study.observations)if(taskIds.has(task.id)){
    const lanes=both(i=>streamLane(task,distinctMarks(all[i].filter(m=>m.clip.observationId===task.id)),scope,codes));
    const first=coverage[0].get(task.id)!;
    pairs.set(task.id,{task,lanes,coverage:{denominator:typeof first.time_denominator_seconds==='number'?first.time_denominator_seconds:null,
      seconds:both(i=>{const n=coverage[i].get(task.id)?.duration_seconds;return typeof n==='number'?n:null}),marks:baseline.filter(m=>m.clip.observationId===task.id)}});
  }
  const options=comparisonPlans(study,book.id);
  return {planComparison:selection,labels:both(i=>options.find(p=>p.id===(i?selection.second:selection.first))!.label),
    codes:codes.filter(c=>scope.has(c.id)),rows:activeRows,pairs,saved:false,
    denominatorLabel:definition.basis==='task'?'Whole task duration':study.codes.find(c=>c.id===definition.eligibleCodeId)?.label??'Eligibility code unavailable'};
}

export function comparisonMatches(pair:TaskPair,row:Difference,metric:PairMetric,side:0|1):Entry[][]{
  const lane=pair.lanes[side];
  if(metric==='Transitions'||metric==='Probability'||row.key==='edges')return lane.edges.edges.filter(e=>!row.codeIds||
    e.from[0].code.id===row.codeIds[0]&&(metric==='Probability'||e.to[0].code.id===row.codeIds[1])).map(e=>[...e.from,...e.to]);
  return lane.marks.filter(m=>
    (metric==='Share'||!row.codeIds||row.codeIds.includes(m.code.id))&&
    (row.key!=='points'||m.clip.end===undefined)&&
    (!['Duration'].includes(metric)&&!['time','mean','coverage'].includes(row.key??'')||m.clip.end!==undefined)
  ).map(m=>[m]);
}
const signature=(matches:Entry[][])=>JSON.stringify(matches.map(ms=>ms.map(m=>[m.code.id,m.tag.codeVersion,m.clip.start,m.clip.end,
  [...m.clip.recordingIds??[]].sort(),m.clip.mediaTimes])).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b))));
// Include cancellations (aggregate delta=0), boundary edits with unchanged counts,
// and changed share/probability denominators. Stable IDs/display labels alone do
// not manufacture an analytical difference. Never invent an edge across ties.
export function impactEvidence(data:PairedData,tasks:TaskPair[],metric:PairMetric,key:string){
  const row=pairedMetrics(tasks,data.codes,metric).find(r=>r.key===key);
  if(!row)return [];
  return tasks.flatMap(pair=>{
    const matches=both(i=>comparisonMatches(pair,row,metric,i));
    const values=taskDifference(pair,data.codes,metric,row);
    return signature(matches[0])!==signature(matches[1])||values[0]!==values[1]?[{pair,matches,values}]:[];
  });
}

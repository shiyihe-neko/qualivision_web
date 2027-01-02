import type {Study,Row} from './model';
import {planStudy} from './codingPlans';
import {expandLegacy,resolveReadings} from './clipRelations';
import {versionOptions,versionStudy} from './streamVersions';
import {observationRows,participantMeasures,descendantIds} from './analysisData';
import {bookOf,primaryCode} from './codeGroups';
import {resolveBookLabel,resolveStreamLabel} from './identityRegistry';
import {selectedRuns} from './comparison';
import {clusterRows} from './clusterGroups';
import {taskTime,withTimeDefinition,type TimeDefinition} from './measureDefinitions';
import type {ReportRecipe} from './reportRecipe';

export const analysisEngineVersion='qv-core-2';
export type AnalysisQuery={book?:string;stream?:string;codeId?:string;datasetId?:string;preview?:boolean;
  plans?:[string,string][];readings?:[string,string][];versionKey?:string;swappedTasks?:string[];
  taskIds?:string[];participantIds?:string[];taskNames?:string[];conditionNames?:string[];tags?:string[];requireAllTasks?:boolean;
  timeDefinition?:TimeDefinition;clusterId?:string};

export function projectCodingPlans(study:Study,plans:[string,string][]=[]):Study{
  const selected=plans.map(([book,id]):[string,string]=>[resolveBookLabel(study,book),id]);
  const prior=planStudy(study,selected);
  const hidden=new Set(study.codingPlans?.filter(p=>selected.some(([,id])=>id===p.id)||p.primary&&!selected.some(([book])=>book===p.book)).flatMap(p=>p.edits.map(e=>e.source)));
  const groups=new Set(study.assignments.filter(a=>hidden.has(a.id)&&a.relation?.kind==='choice'&&!a.relation.rank).map(a=>a.relation!.id));
  return expandLegacy(groups.size?{...prior,assignments:prior.assignments.filter(a=>!a.relation||!groups.has(a.relation.id))}:prior);
}
export function codingProjection(study:Study,query:AnalysisQuery={}){
  const expanded=projectCodingPlans(study,query.plans);
  const choice=versionOptions(expanded).find(v=>v.key===resolveStreamLabel(study,query.versionKey??query.stream??''));
  const data=readCodingProjection(study,expanded,query.readings,choice,new Set(query.swappedTasks));
  return {expanded,data,choice};
}
export function readCodingProjection(study:Study,expanded:Study,readings:[string,string][]=[],choice?:ReturnType<typeof versionOptions>[number],swapped:ReadonlySet<string>=new Set()){
  return choice?versionStudy(study,choice.pair,choice.side,swapped):resolveReadings(expanded,readings);
}
// Compare shows uncoded clips too, but never reintroduces the unselected side of
// a coding choice. This is the same projection published by Analysis.
export function comparisonProjection(study:Study,projection:Study){
  const originallyCoded=new Set(study.assignments.map(a=>a.evidenceId)),included=new Set(projection.assignments.map(a=>a.evidenceId));
  return {...projection,evidence:projection.evidence.filter(e=>included.has(e.id)||!originallyCoded.has(e.id))};
}
export function queryAnalysis(study:Study,query:AnalysisQuery={}){
  const {data,expanded,choice}=codingProjection(study,query),codeId=query.codeId??'all';
  if(codeId!=='all'&&!study.codes.some(c=>c.id===codeId))throw Error('This analysis code is no longer available.');
  if(query.datasetId&&!study.datasets.some(d=>d.id===query.datasetId))throw Error('This analysis table is no longer available.');
  const book=resolveBookLabel(study,query.book??(codeId==='all'?'':bookOf(study.codes.find(c=>c.id===codeId)!))),stream=choice?.pair.stream??resolveStreamLabel(study,query.stream??'');
  const codes=data.codes.filter(c=>!c.textOnly&&!c.archived&&!c.deletedAt&&(!book||bookOf(c)===book)&&(!stream||bookOf(c)===stream));
  const dataset=study.datasets.find(d=>d.id===query.datasetId),tags=query.tags??[];
  const roster=!study.observations.length&&dataset?.grain==='participant';
  const rowStudy=book&&codeId!=='all'?{...data,codes:data.codes.filter(c=>bookOf(c)===book&&(!stream||bookOf(c)===stream))}:data;
  let rows:Row[]=roster?participantMeasures(study,dataset,tags):observationRows(rowStudy,{participant:'',task:'',condition:'',book,stream,tags,preview:query.preview===true&&!choice},codeId,query.datasetId??'');
  const definition=query.timeDefinition??taskTime;
  if(!roster&&definition.basis!=='task')rows=withTimeDefinition(rows,rowStudy,study,codeId,definition,!!query.preview&&!choice,new Set(codes.map(c=>c.id)));
  rows=clusterRows(rows,study.clusterSets?.find(c=>c.id===query.clusterId));
  rows=selectedRuns(rows,query.participantIds??[],query.taskNames??[],query.conditionNames??[],query.requireAllTasks).filter(r=>!query.taskIds||query.taskIds.includes(String(r.observation_id)));
  const taskIds=new Set(rows.map(r=>String(r.observation_id))),allowed=codeId==='all'?new Set(codes.filter(c=>book||stream||primaryCode(study,c)).map(c=>c.id)):descendantIds(data,codeId);
  const assignmentIds=new Set(data.assignments.filter(a=>allowed.has(a.codeId)).map(a=>a.evidenceId));
  const clips=data.evidence.filter(e=>taskIds.has(e.observationId)&&assignmentIds.has(e.id));
  return {data,expanded,choice,rows,codes,clips,taskIds};
}
export function queryFromRecipe(recipe:ReportRecipe):AnalysisQuery{
  const p=recipe.settings;
  return {book:String(p.requestedBook??''),stream:String(p.requestedStream??''),codeId:String(p.selectedCodeId??'all'),datasetId:String(p.datasetId??''),
    preview:p.preview===true,plans:p.plans as [string,string][]|undefined,readings:p.readings as [string,string][]|undefined,
    swappedTasks:p.swappedTasks as string[]|undefined,timeDefinition:p.timeDefinition as TimeDefinition|undefined,
    participantIds:recipe.participantIds,taskNames:recipe.taskNames,conditionNames:recipe.conditionNames,tags:recipe.tags,requireAllTasks:recipe.requireAllTasks,clusterId:recipe.clusterId};
}

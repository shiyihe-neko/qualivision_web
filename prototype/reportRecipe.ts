import type {AnalysisResult,Study} from './model';
import {validTimeDefinition} from './measureDefinitions';
import {validPlanComparison,comparisonBook} from './planImpact';
import {validGroupDesign} from './groupDesign';

export type ReportRecipe={
  bookIds?:string[];measureIds?:string[];
  version:1;figure:string;participantIds:string[];taskNames:string[];conditionNames:string[];
  requireAllTasks?:boolean;
  tags:string[];clusterId:string;settings:Record<string,unknown>;
};

export function validRecipe(r:ReportRecipe){
  return !!r&&r.version===1&&typeof r.figure==='string'&&typeof r.clusterId==='string'&&
    [r.bookIds,r.measureIds].every(v=>v===undefined||Array.isArray(v)&&v.every(x=>typeof x==='string'))&&
    (r.requireAllTasks===undefined||typeof r.requireAllTasks==='boolean')&&
    [r.participantIds,r.taskNames,r.conditionNames,r.tags].every(a=>Array.isArray(a)&&a.every(x=>typeof x==='string'))&&
    !!r.settings&&typeof r.settings==='object'&&!Array.isArray(r.settings)&&
    ['requestedBook','requestedStream','selectedCodeId','datasetId'].every(k=>r.settings[k]===undefined||typeof r.settings[k]==='string')&&
    ['plans','readings'].every(k=>r.settings[k]===undefined||Array.isArray(r.settings[k])&&(r.settings[k] as unknown[]).every(v=>Array.isArray(v)&&v.length===2&&v.every(x=>typeof x==='string')))&&
    (r.settings['stats.bindings']===undefined||Array.isArray(r.settings['stats.bindings'])&&(r.settings['stats.bindings'] as unknown[]).every(v=>!!v&&typeof v==='object'&&['id','key','label'].every(k=>typeof (v as Record<string,unknown>)[k]==='string')&&['code','measure'].includes((v as {kind:string}).kind)))&&
    (r.settings.planComparison===undefined||validPlanComparison(r.settings.planComparison))&&
    (r.settings['stats.design']===undefined||validGroupDesign(r.settings['stats.design']))&&
    (r.settings['stats.descriptiveOnly']===undefined||typeof r.settings['stats.descriptiveOnly']==='boolean')&&
    (r.settings.timeDefinition===undefined||validTimeDefinition(r.settings.timeDefinition))&&
    (r.settings['pattern.unit']===undefined||[.25,.5,1,2,5,10].includes(r.settings['pattern.unit'] as number))&&
    (r.settings['pattern.bins']===undefined||[5,10,20].includes(r.settings['pattern.bins'] as number));
}

// A report reference has no cached pixels, values, per-clip provenance or copied findings.
export function liveReference(source:AnalysisResult,recipe:ReportRecipe):AnalysisResult{
  const {id,title,created,restricted,dependencies}=source;
  return {id,title,created,restricted,dependencies,recipe,scope:'Live · Refreshes in report preview',note:'',rows:[]};
}

export function sourcesAvailable(s:Study,r:ReportRecipe){
  const p=r.settings;
  const bindings=p['stats.bindings'] as import('./statisticsData').StatVariable[]|undefined;
  if(bindings?.some(v=>v.source&&v.source!=='coding'&&!s.datasets.some(d=>d.id===v.source&&d.measures?.some(m=>JSON.stringify(['measure',d.id,m.id])===v.id))))return false;
  if(p.planComparison!==undefined){try{comparisonBook(s,p.planComparison as import('./planImpact').PlanComparison)}catch{return false}}
  return (!(p.timeDefinition as {basis?:string;eligibleCodeId?:string}|undefined)?.eligibleCodeId||s.codes.some(c=>c.id===(p.timeDefinition as {eligibleCodeId:string}).eligibleCodeId&&!c.archived&&!c.deletedAt))&&
    (!r.bookIds||r.bookIds.every(id=>s.books?.some(b=>b.id===id)))&&
    (!r.measureIds||r.measureIds.every(id=>s.datasets.some(d=>d.measures?.some(m=>m.id===id&&d.rows.some(row=>Object.hasOwn(row,m.key))))))&&
    (!r.clusterId||s.clusterSets?.some(c=>c.id===r.clusterId))&&
    r.participantIds.every(id=>s.participants.some(x=>x.id===id))&&
    (!p.datasetId||s.datasets.some(d=>d.id===p.datasetId))&&
    (!p.selectedCodeId||p.selectedCodeId==='all'||s.codes.some(c=>c.id===p.selectedCodeId&&!c.archived&&!c.deletedAt))&&
    (!p['timeline.task']||s.observations.some(o=>o.id===p['timeline.task']))&&
    (!p.observation||s.observations.some(o=>o.id===p.observation))&&
    (!p.pairId||s.streamPairs?.some(x=>x.id===p.pairId))&&
    (!p.plans||Array.isArray(p.plans)&&p.plans.every(a=>Array.isArray(a)&&(!a[1]||s.codingPlans?.some(x=>x.id===a[1]))))&&
    (!p.readings||Array.isArray(p.readings)&&p.readings.every(a=>Array.isArray(a)&&s.assignments.some(x=>x.relation?.id===a[0]&&x.id===a[1])));
}

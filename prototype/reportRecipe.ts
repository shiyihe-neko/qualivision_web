import type {AnalysisResult,Study} from './model';

export type ReportRecipe={
  version:1;figure:string;participantIds:string[];taskNames:string[];conditionNames:string[];
  requireAllTasks?:boolean;
  tags:string[];clusterId:string;settings:Record<string,unknown>;
};

export function validRecipe(r:ReportRecipe){
  return !!r&&r.version===1&&typeof r.figure==='string'&&typeof r.clusterId==='string'&&
    (r.requireAllTasks===undefined||typeof r.requireAllTasks==='boolean')&&
    [r.participantIds,r.taskNames,r.conditionNames,r.tags].every(a=>Array.isArray(a)&&a.every(x=>typeof x==='string'))&&
    !!r.settings&&typeof r.settings==='object'&&!Array.isArray(r.settings)&&
    (r.settings['pattern.unit']===undefined||[.25,.5,1,2,5,10].includes(r.settings['pattern.unit'] as number))&&
    (r.settings['pattern.bins']===undefined||[5,10,20].includes(r.settings['pattern.bins'] as number));
}

// A report reference has no cached pixels, values, per-clip provenance or copied findings.
export function liveReference(source:AnalysisResult,recipe:ReportRecipe):AnalysisResult{
  const {id,title,created,restricted}=source;
  return {id,title,created,restricted,recipe,scope:'Live · Refreshes in report preview',note:'',rows:[]};
}

export function sourcesAvailable(s:Study,r:ReportRecipe){
  const p=r.settings;
  return (!r.clusterId||s.clusterSets?.some(c=>c.id===r.clusterId))&&
    r.participantIds.every(id=>s.participants.some(x=>x.id===id))&&
    (!p.datasetId||s.datasets.some(d=>d.id===p.datasetId))&&
    (!p.selectedCodeId||p.selectedCodeId==='all'||s.codes.some(c=>c.id===p.selectedCodeId&&!c.archived&&!c.deletedAt))&&
    (!p['timeline.task']||s.observations.some(o=>o.id===p['timeline.task']))&&
    (!p.observation||s.observations.some(o=>o.id===p.observation))&&
    (!p.pairId||s.streamPairs?.some(x=>x.id===p.pairId))&&
    (!p.plans||Array.isArray(p.plans)&&p.plans.every(a=>Array.isArray(a)&&(!a[1]||s.codingPlans?.some(x=>x.id===a[1]))))&&
    (!p.readings||Array.isArray(p.readings)&&p.readings.every(a=>Array.isArray(a)&&s.assignments.some(x=>x.relation?.id===a[0]&&x.id===a[1])));
}

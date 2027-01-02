import {isStudy,type AnalysisResult,type Study} from './model';
import {comparePlans,type PlanComparison} from './planImpact';
import {queryFromRecipe,analysisEngineVersion} from './analysisEngine';
import {pairedMetrics,type PairedData,type PairMetric} from './pairedStreams';
import {canonicalInput} from './analysisDependencies';
import {validRecipe,type ReportRecipe} from './reportRecipe';

// Value-owned computational slice: no project history, reports or original bytes.
const keys=['id','codebookModel','identityVersion','books','participants','sessions','observations','codes','evidence','assignments','revisions','datasets','codingPlans','streamPairs','alternativeBooks','sourceVersions','clusterSets','taskAliases'] as const;
type Data=Pick<Study,typeof keys[number]>;
export type ComparisonInputs={version:1;engine:string;capturedAt:string;recipe:ReportRecipe;data:Data};
const limit=8*1024*1024;
export const comparisonMetrics:PairMetric[]=['Overview','Count','Duration','Share','Transitions','Probability'];
export function inputStudy(value:ComparisonInputs):Study{
 return {schemaVersion:1,title:'Saved comparison inputs',subtitle:'',transcripts:[],views:[],...value.data};
}
export function validComparisonInputs(value:unknown):value is ComparisonInputs{
 try{
  const v=value as ComparisonInputs;
  return !!v&&v.version===1&&typeof v.engine==='string'&&!!v.engine&&typeof v.capturedAt==='string'&&Number.isFinite(Date.parse(v.capturedAt))&&
   validRecipe(v.recipe)&&v.recipe.figure==='streams'&&!!v.recipe.settings.planComparison&&!!v.data&&typeof v.data==='object'&&
   Object.keys(v).every(k=>['version','engine','capturedAt','recipe','data'].includes(k))&&Object.keys(v.data).every(k=>keys.includes(k as typeof keys[number]))&&
   JSON.stringify(v).length<=limit&&isStudy(inputStudy(v));
 }catch{return false}
}
// Check computed values AND raw contribution evidence when bounding the slice.
function signature(data:PairedData){
 return canonicalInput([data.labels,data.codes,data.denominatorLabel,comparisonMetrics.map(m=>pairedMetrics([...data.pairs.values()],data.codes,m)),
  [...data.pairs].map(([id,p])=>{const {outcome,additionalSubmissions,cameraOutcomes,...task}=p.task;return [id,task,p.coverage,p.lanes.map(l=>[l.marks,l.edges.edges])]} )]);
}
export function captureComparisonInputs(study:Study,recipe:ReportRecipe):ComparisonInputs{
 if(recipe.figure!=='streams'||!recipe.settings.planComparison)throw Error('Only a two-plan coding comparison can save reproducible inputs.');
 const selection=recipe.settings.planComparison as PlanComparison,query=queryFromRecipe(recipe),current=comparePlans(study,selection,query);
 if(!current.pairs.size)throw Error('Choose a comparison with included tasks before saving inputs.');
 // Retain Original eligibility and require-all-task context for included people.
 const people=new Set(current.rows.map(r=>String(r.participant)));
 const selectedTasks=new Set(current.rows.map(r=>String(r.observation_id)));
 const observations=study.observations.filter(o=>query.requireAllTasks?people.has(o.participantId):selectedTasks.has(o.id)),tasks=new Set(observations.map(o=>o.id));
 const sessions=study.sessions.filter(s=>observations.some(o=>o.sessionId===s.id)).map(s=>({...s,recordings:s.recordings.map(r=>({...r,src:''}))}));
 const evidence=study.evidence.filter(e=>tasks.has(e.observationId)),clips=new Set(evidence.map(e=>e.id));
 const planIds=new Set([selection.first,selection.second,...query.plans?.map(p=>p[1])??[]]);
 const data:Data={id:study.id,codebookModel:study.codebookModel,identityVersion:study.identityVersion,books:study.books,
  participants:study.participants.filter(p=>people.has(p.id)).map(({sharedOutcome,conditionOutcomes,...p})=>p),
  sessions,observations:observations.map(({outcome,additionalSubmissions,cameraOutcomes,...o})=>o),
  codes:study.codes,evidence,assignments:study.assignments.filter(a=>clips.has(a.evidenceId)),revisions:study.revisions,
  datasets:study.datasets.filter(d=>d.id===query.datasetId).map(({edits,...d})=>({...d,rows:d.rows.filter(r=>(d.grain==='participant'?people:tasks).has(String(r[d.key])))})),
  codingPlans:study.codingPlans?.filter(p=>p.primary||planIds.has(p.id)).map(p=>({...p,edits:p.edits.filter(e=>tasks.has(e.observationId))})),
  streamPairs:study.streamPairs?.map(p=>({...p,tasks:p.tasks.filter(t=>tasks.has(t.observationId))})),alternativeBooks:study.alternativeBooks,
  sourceVersions:study.sourceVersions?.map(({text,cues,...v})=>v),
  clusterSets:study.clusterSets?.filter(c=>c.id===recipe.clusterId).map(({analysis,...c})=>({...c,groups:c.groups.map(g=>({...g,ids:g.ids.filter(id=>people.has(id))})).filter(g=>g.ids.length)})),
  taskAliases:study.taskAliases};
 const value=JSON.parse(JSON.stringify({version:1,engine:analysisEngineVersion,capturedAt:new Date().toISOString(),recipe,data})) as ComparisonInputs;
 if(!validComparisonInputs(value))throw Error('These inputs cannot be saved as a bounded comparison. Keep the live analysis and export a project backup.');
 const replay=comparePlans(inputStudy(value),selection,query),group=String(recipe.settings.group??'overall');
 const grouping=(d:PairedData)=>d.rows.map(r=>[r.observation_id,r.participant,r[group],r.participant_tags]);
 if(signature(current)!==signature(replay)||canonicalInput(grouping(current))!==canonicalInput(grouping(replay)))throw Error('This comparison uses inputs outside the supported saved scope. Export a project backup instead.');
 return value;
}
export function replayComparisonInputs(value:ComparisonInputs){
 if(!validComparisonInputs(value))throw Error('Saved comparison inputs are incomplete or unsupported.');
 if(value.engine!==analysisEngineVersion)throw Error('Saved calculation engine '+value.engine+' is unavailable. Current data will not be substituted.');
 const study=inputStudy(value),data=comparePlans(study,value.recipe.settings.planComparison as PlanComparison,queryFromRecipe(value.recipe));
 return {study,data};
}
// Reattach media only with exact source identity, revision and timeline mapping.
export function comparisonMedia(saved:Study,current:Study):Study{
 return {...saved,sessions:saved.sessions.map(s=>({...s,recordings:s.recordings.map(r=>{
  const now=current.sessions.find(x=>x.id===s.id)?.recordings.find(x=>x.id===r.id);
  const same=!!r.sourceId&&!!r.sourceRevision&&now?.sourceId===r.sourceId&&now.sourceRevision===r.sourceRevision&&now.offset===r.offset&&now.duration===r.duration;
  return {...r,src:same?now.src:'',fileKey:same?now.fileKey:undefined};
 })}))};
}
export function currentComparison(item:AnalysisResult,study:Study){
 const recipe=item.recipe;if(!recipe?.settings.planComparison)throw Error('Current comparison recipe unavailable.');
 return comparePlans(study,recipe.settings.planComparison as PlanComparison,queryFromRecipe(recipe));
}

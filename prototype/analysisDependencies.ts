import type {AnalysisResult,Study} from './model';
import type {ReportRecipe} from './reportRecipe';
import {analysisEngineVersion,queryAnalysis,queryFromRecipe} from './analysisEngine';
import {bookIdentity,measureLabel} from './identityRegistry';
import {bookOf} from './codeGroups';
import {descendantIds} from './analysisData';
import {resolveReadings,expandLegacy} from './clipRelations';
import {appliesTo} from './scopes';
import {comparePlans,comparisonBook,type PlanComparison} from './planImpact';
import {statisticsInputScope,statisticalExtraParticipants} from './statisticsData';

export type DependencyManifest={version:1;engine:string;values:string;labels:string;meaning:string;refs:{kind:string;id:string}[]};
export function canonicalInput(value:unknown):string{
  return JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().filter(k=>v[k]!==undefined).map(k=>[k,v[k]])):v);
}
// Cache freshness token, not a cryptographic proof. Reproduction still uses the
// stored recipe and project/source revisions; no derived values enter Study.
export function inputToken(value:unknown){
  const raw=canonicalInput(value);let a=2166136261,b=5381;
  for(let i=0;i<raw.length;i++){a=Math.imul(a^raw.charCodeAt(i),16777619);b=Math.imul(b,33)^raw.charCodeAt(i)}
  return (a>>>0).toString(16)+(b>>>0).toString(16)+'-'+raw.length;
}
const sorted=<T extends {id:string}>(rows:T[])=>rows.slice().sort((a,b)=>a.id.localeCompare(b.id));
export function analysisDependencies(study:Study,recipe:ReportRecipe):DependencyManifest{
  const q=queryFromRecipe(recipe);
  if(recipe.figure==='streams'&&recipe.settings.planComparison){
    const selection=recipe.settings.planComparison as PlanComparison,numericSelection={...selection,intent:undefined},book=comparisonBook(study,selection);
    const paired=comparePlans(study,selection,q),plans=[...q.plans?.filter(([b])=>bookIdentity(study,b)?.id!==book.id)??[],[book.label,'']] as [string,string][];
    const base=analysisDependencies(study,{...recipe,settings:{...recipe.settings,planComparison:undefined,plans}});
    const tasks=sorted([...paired.pairs.values()].map(p=>({...p,id:p.task.id})));
    const marks=tasks.flatMap(p=>p.lanes.flatMap(l=>l.marks));
    const sessions=study.sessions.filter(s=>tasks.some(p=>p.task.sessionId===s.id));
    // A/B dependencies follow their actual two projections. An overridden
    // Original mark is not a numerical input to either saved interpretation.
    const settings=Object.fromEntries(Object.entries({...recipe.settings,planComparison:numericSelection}).filter(([key])=>!['layout','timelineOrder','chartStyle','showLabels','width','height','legend','orientation','requestedBook','requestedStream','plans'].includes(key)));
    return {...base,values:inputToken([base.engine,{participants:recipe.participantIds,tasks:recipe.taskNames,conditions:recipe.conditionNames,tags:recipe.tags,cluster:recipe.clusterId,requireAll:recipe.requireAllTasks},settings,
      q.plans?.map(([b,id])=>[bookIdentity(study,b)?.id??b,id]),numericSelection,tasks.map(p=>[p.id,p.task.participantId,p.task.condition,p.task.task,p.task.trial,p.coverage?.denominator,p.coverage?.seconds,
        p.coverage?.marks.map(m=>[m.clip.id,m.clip.start,m.clip.end,m.code.id,m.tag.codeVersion]),p.lanes.map(l=>l.marks.map(m=>[m.clip.id,m.code.id,m.tag.codeVersion,m.clip.start,m.clip.end,m.clip.recordingIds,m.clip.mediaTimes]))])]),
      labels:inputToken([base.labels,paired.labels]),meaning:inputToken([paired.codes.map(c=>[c.id,c.version,c.definition]),marks.map(m=>[m.clip.id,m.clip.memo,m.clip.sourceAnchors]),
        sessions.flatMap(s=>s.recordings.map(r=>[r.id,r.sourceId,r.sourceRevision,r.offset])),...selection.intent?[selection.intent]:[]]),
      refs:[...tasks.map(t=>({kind:'task',id:t.id})),...paired.codes.map(c=>({kind:'code',id:c.id})),...marks.map(m=>({kind:'clip',id:m.clip.id})),...[selection.first,selection.second].filter(Boolean).map(id=>({kind:'coding-plan',id}))]};
  }

  // Custom SQL/DSL may intentionally query unfiltered tables. Until it has a
  // typed recipe, invalidate conservatively across its complete input tables.
  const custom=['builder','sql','dsl'].includes(recipe.figure)||recipe.settings.mode==='Compare';
  const selected=queryAnalysis(study,custom?{...q,participantIds:[],taskNames:[],conditionNames:[],tags:[],requireAllTasks:false}:q);
  const {bindings,metricKeys,numeric:numericSummary,usesTime}=statisticsInputScope(study,recipe.figure,recipe.settings);
  const usesCoding=!numericSummary;
  const usesReviewFilter=!bindings?.length&&!q.preview&&!selected.choice&&study.observations.length>0;
  const tasks=new Set(selected.taskIds),people=new Set(selected.rows.map(r=>String(r.participant)));
  if(numericSummary&&bindings?.every(v=>v.grain==='participant'))for(const row of statisticalExtraParticipants(study,selected.rows,q))people.add(String(row.participant));
  const observed=study.observations.filter(o=>tasks.has(o.id));
  const sessions=study.sessions.filter(s=>observed.some(o=>o.sessionId===s.id));
  const selectedBook=bookIdentity(study,q.book??''),book=q.book??'';
  const codes=study.codes.filter(c=>custom||!book||bookOf(c)===selectedBook?.label||bookOf(c)===book);
  const eligible=usesCoding||usesTime?q.timeDefinition?.eligibleCodeId:undefined,codeIds=new Set(codes.map(c=>c.id));
  if(eligible)for(const id of descendantIds(study,eligible))codeIds.add(id);
  const assignmentIds=new Set(selected.data.assignments.filter(a=>usesCoding&&codeIds.has(a.codeId)).map(a=>a.evidenceId));
  const clips=sorted(selected.data.evidence.filter(e=>tasks.has(e.observationId)&&assignmentIds.has(e.id)));
  const clipIds=new Set(clips.map(e=>e.id)),assignments=sorted(selected.data.assignments.filter(a=>clipIds.has(a.evidenceId)));
  const datasets=study.datasets.filter(d=>custom||d.id===q.datasetId||bindings?.some(v=>v.source===d.id));
  const numericColumns=(d:Study['datasets'][number])=>{
    if(!numericSummary)return undefined;
    if(bindings?.length)return new Set(d.measures?.filter(m=>bindings.some(v=>v.source===d.id&&(v.binding??v.id)===JSON.stringify(['measure',d.id,m.id]))).map(m=>m.key));
    return new Set(metricKeys.filter(k=>k.startsWith('external_')).map(k=>k.slice(9)));
  };
  const materials=(study.materials??[]).filter(m=>people.has(m.participantId)&&(!observed.length||observed.some(o=>appliesTo(m,o))));
  const eligibilitySource=eligible?resolveReadings(expandLegacy(study),[]):study;
  const eligibilityCodes=eligible?descendantIds(study,eligible):new Set<string>();
  const eligibilityAssignments=eligibilitySource.assignments.filter(a=>eligibilityCodes.has(a.codeId)&&eligibilitySource.evidence.some(e=>e.id===a.evidenceId&&tasks.has(e.observationId)));
  const eligibilityClips=new Set(eligibilityAssignments.map(a=>a.evidenceId));
  const presentation=new Set(['layout','timelineOrder','chartStyle','showLabels','width','height','legend','orientation']);
  const semanticSettings=Object.fromEntries(Object.entries(recipe.settings).filter(([key])=>!presentation.has(key)));
  for(const key of ['requestedBook','requestedStream'])if(typeof semanticSettings[key]==='string'){
    const value=semanticSettings[key] as string,choice=/^clip-choices:(.*):([01])$/.exec(value);
    semanticSettings[key]=choice?['choice',bookIdentity(study,choice[1])?.id??choice[1],choice[2]]:bookIdentity(study,value)?.id??value;
  }
  if(Array.isArray(semanticSettings.plans))semanticSettings.plans=semanticSettings.plans.map(([book,id])=>[bookIdentity(study,book)?.id??book,id]);
  const selectedRows=new Map(selected.rows.map(r=>[String(r.observation_id),r]));
  // Depend on the selected book's effective eligibility, not the append-only
  // review history of other books (including legacy reviewed=true migration).
  const reviews=(records:Study['observations'])=>records.map(o=>({id:o.id,start:usesCoding||usesTime?o.start:undefined,end:usesCoding||usesTime?o.end:undefined,
    reviewed:usesCoding||usesReviewFilter?selectedRows.get(o.id)?.coding_reviewed:undefined,included:usesCoding||usesReviewFilter?selectedRows.get(o.id)?.coding_included:undefined,task:o.task,condition:o.condition,trial:o.trial,
    participantId:o.participantId,workspaceCuts:usesCoding||usesTime?o.workspaceCuts:undefined}));
  const data={engine:analysisEngineVersion,recipe:{...recipe,settings:semanticSettings,measureIds:undefined,bookIds:undefined},people:sorted(study.participants.filter(p=>people.has(p.id))).map(p=>({id:p.id,group:p.group,tags:p.tags})),
    tasks:reviews(sorted(observed)),codes:usesCoding?sorted(study.codes.filter(c=>codeIds.has(c.id))).map(c=>({id:c.id,version:c.version,kind:c.kind,parentId:c.parentId,archived:c.archived,deletedAt:c.deletedAt,textOnly:c.textOnly,synthesizedFrom:c.synthesizedFrom})):undefined,
    clips:clips.map(e=>({id:e.id,observationId:e.observationId,start:e.start,end:e.end,recordingIds:e.recordingIds,mediaTimes:e.mediaTimes})),
    assignments:assignments.map(a=>({id:a.id,evidenceId:a.evidenceId,codeId:a.codeId,codeVersion:a.codeVersion,relation:a.relation,alternative:a.alternative,primaryForClip:a.primaryForClip})),
    datasets:datasets.map(d=>{const columns=numericColumns(d);return {id:d.id,grain:d.grain,key:d.key,schema:d.measures?.filter(m=>!columns||columns.has(m.key)).map(m=>[m.id,m.role,m.unit]),rows:d.rows.filter(r=>custom||(d.grain==='participant'?people.has(String(r[d.key])):tasks.has(String(r[d.key])))).map(r=>columns?Object.fromEntries(Object.entries(r).filter(([k])=>k===d.key||columns.has(k))):r)}}),
    eligibility:eligible?{assignments:eligibilityAssignments,clips:eligibilitySource.evidence.filter(e=>eligibilityClips.has(e.id))}:undefined,
    clusters:(study.clusterSets??[]).filter(c=>c.id===recipe.clusterId).map(c=>({id:c.id,groups:c.groups})),definition:q.timeDefinition};
  const labels={people:study.participants.filter(p=>people.has(p.id)).map(p=>[p.id,p.name]),codes:usesCoding?codes.map(c=>[c.id,c.label,c.color]):undefined,
    book:usesCoding?selectedBook?.label:undefined,tasks:observed.map(o=>[o.task,study.taskAliases?.[o.task]]),datasets:datasets.map(d=>[d.id,d.name,d.measures?.filter(m=>!numericSummary||numericColumns(d)?.has(m.key)).map(m=>[m.id,measureLabel(d,m.key)])]),
    versions:usesCoding?(study.codingPlans??[]).filter(p=>q.plans?.some(([,id])=>id===p.id)||p.primary).map(p=>[p.id,p.name]):undefined,choice:usesCoding?selected.choice?.pair.labels:undefined,
    files:usesCoding?sessions.flatMap(s=>s.recordings.map(r=>[r.id,r.label])):undefined,materials:usesCoding?materials.map(m=>[m.id,m.label]):undefined};
  const meaning=usesCoding?{codes:codes.map(c=>[c.id,c.definition]),clips:clips.map(c=>[c.id,c.memo,c.sourceAnchors]),
    files:sessions.flatMap(s=>s.recordings.map(r=>[r.id,r.sourceId,r.sourceRevision,r.offset])),
    materials:materials.map(m=>[m.id,m.sourceRevision,m.recordingAnchor,m.annotations]),
    notes:(study.workspaceNotes??[]).filter(n=>people.has(n.participantId)&&(!n.observationId||tasks.has(n.observationId)))}:{datasets:datasets.map(d=>[d.id,d.importedAt])};
  return {version:1,engine:analysisEngineVersion,values:inputToken(data),labels:inputToken(labels),meaning:inputToken(meaning),refs:[
    ...observed.map(o=>({kind:'task',id:o.id})),...(usesCoding?codes:study.codes.filter(c=>eligibilityCodes.has(c.id))).map(c=>({kind:'code',id:c.id})),...clips.map(c=>({kind:'clip',id:c.id})),
    ...datasets.map(d=>({kind:'dataset',id:d.id})),...(usesCoding?materials:[]).map(m=>({kind:'material',id:m.id}))]};
}
export function dependencyStatus(study:Study,result:AnalysisResult){
  if(!result.recipe||!result.dependencies)return {state:'legacy' as const,values:false,meaning:false,labels:false};
  try{
    const current=analysisDependencies(study,result.recipe),prior=result.dependencies;
    const values=current.engine!==prior.engine||current.values!==prior.values,meaning=current.meaning!==prior.meaning,labels=current.labels!==prior.labels;
    return {state:values||meaning?'review' as const:labels?'labels' as const:'current' as const,values,meaning,labels};
  }catch{return {state:'missing' as const,values:true,meaning:true,labels:false}}
}
export function reviewAnalysisResult(study:Study,id:string,expected:DependencyManifest):Study{
  const result=study.analysisResults?.find(a=>a.id===id);
  if(!result?.recipe)throw Error('This item has no live analysis recipe.');
  const current=analysisDependencies(study,result.recipe);
  if(canonicalInput(current)!==canonicalInput(expected))throw Error('The analysis changed again. Review its current data first.');
  return {...study,analysisResults:study.analysisResults!.map(a=>a.id===id?{...a,dependencies:current,reviewedAt:new Date().toISOString()}:a)};
}
export function validDependencyManifest(d:DependencyManifest){
  return !!d&&d.version===1&&[d.engine,d.values,d.labels,d.meaning].every(x=>typeof x==='string')&&Array.isArray(d.refs)&&d.refs.every(r=>r&&typeof r.kind==='string'&&typeof r.id==='string');
}

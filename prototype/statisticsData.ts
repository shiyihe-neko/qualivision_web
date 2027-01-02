import {measureLabel} from './identityRegistry';
import type {Code,Row,Study} from './model';
import {externalMetrics} from './analysisData';
import {featureTable} from './exploration';
import {compareGroups,correlation,strata} from './statistics';
import {columnRole} from './measureSchema';
import {matchesTags} from './materials';

export type StatVariable={id:string;label:string;kind:'code'|'measure';key:string;binding?:string;source?:string;grain?:'participant'|'observation';unit?:string;role?:string};
export type StatSource={id:string;label:string;detail:string;variables:StatVariable[];rows:Row[]};
export type StatStart={view:string;variables:StatVariable[];source:string;by:string;left:string;right:string};
export const hasValues=(rows:Row[],key:string)=>rows.some(r=>Number.isFinite(r[key]));
// Older recipes can contain a table's raw column key. Resolve it only against
// that explicitly selected table; never guess a column or shadow a built-in.
export function resolvedStatMetric(study:Study,datasetId:string,key:string){
  const builtins=new Set(['observed_seconds','mark_count','range_count','event_count','events_per_minute','duration_seconds','duration_percent']);
  const dataset=study.datasets.find(d=>d.id===datasetId);
  const keys=externalMetrics(dataset);
  return !builtins.has(key)&&!keys.includes(key)&&keys.includes('external_'+key)?'external_'+key:key;
}
export function statisticsInputScope(study:Study,figure:string,settings:Record<string,unknown>){
  const bindings=settings['stats.bindings'] as StatVariable[]|undefined,dataset=String(settings.datasetId??'');
  const metricKeys=[String(settings.metric??'mark_count'),...settings.statsTab==='Correlation'?[String(settings['stats.second']??'duration_seconds')]:[]]
    .map(key=>resolvedStatMetric(study,dataset,key));
  const numeric=figure==='statistics'&&['Descriptive','Group comparison','Correlation'].includes(String(settings.statsTab))&&
    (bindings?.length?bindings.every(v=>v.kind!=='code'&&(v.source!=='coding'||v.id==='observed_seconds')):
      metricKeys.every(k=>k==='observed_seconds'||externalMetrics(study.datasets.find(d=>d.id===dataset)).includes(k)));
  return {bindings,metricKeys,numeric,usesTime:bindings?.length?bindings.some(v=>v.id==='observed_seconds'):metricKeys.includes('observed_seconds')};
}
export function statisticalExtraParticipants(study:Study,rows:Row[],scope:{participantIds?:string[];taskNames?:string[];conditionNames?:string[];tags?:string[];requireAllTasks?:boolean}):Row[]{
  const present=new Set(rows.map(r=>r.participant));
  return !scope.taskNames?.length&&!scope.conditionNames?.length&&!scope.requireAllTasks?study.participants
    .filter(p=>!present.has(p.id)&&(!scope.participantIds?.length||scope.participantIds.includes(p.id))&&matchesTags(p.tags,scope.tags??[]))
    .map(p=>({participant:p.id,group:p.group,coding_included:false})):[];
}
export function availableStatMetrics(rows:Row[],metrics:Record<string,string>){
  return Object.fromEntries(Object.entries(metrics).filter(([key])=>hasValues(rows,key)));
}

// The catalogue is derived from linked records in the current scope, never demo column names.
export function statisticsSources(study:Study,rows:Row[],codes:Code[],label:string):StatSource[]{
  const active=codes.filter(c=>!c.archived&&!c.deletedAt&&!c.textOnly);
  const codeVars=active.map(c=>({id:'code:'+c.id,key:c.id,label:c.label+' · frequency',kind:'code' as const,source:'coding',grain:'observation' as const}));
  const features=featureTable(study,rows,active,'Count').records;
  const records=features.map(r=>({...r,...Object.fromEntries(active.map(c=>['code:'+c.id,
    r.coding_included===true?r[JSON.stringify(['Count',c.id])]:null]))}));
  const variables=codeVars.filter(v=>hasValues(records,v.id));
  const derived=[{id:'observed_seconds',key:'observed_seconds',label:'Task time (seconds)',kind:'measure' as const},
    {id:'mark_count',key:'mark_count',label:'Marks (ranges & points)',kind:'measure' as const},
    {id:'duration_seconds',key:'duration_seconds',label:'Coded coverage (seconds)',kind:'measure' as const}]
    .filter(v=>hasValues(records,v.id)&&(v.id!=='duration_seconds'||study.evidence.some(e=>e.end!==undefined))).map(v=>({...v,source:'coding',grain:'observation' as const}));
  const sources:StatSource[]=[];
  if(variables.length||derived.length){
    const tasks=new Set(rows.flatMap(r=>r.observation_id?[r.observation_id]:[])).size;
    sources.push({id:'coding',label:variables.length?label||'Coding':'Task measures',
      detail:[variables.length?variables.length+(variables.length===1?' code':' codes'):null,tasks?tasks+(tasks===1?' task':' tasks'):null].filter(Boolean).join(' · '),variables:[...variables,...derived],rows:records});
  }
  for(const dataset of study.datasets){
    const numeric=externalMetrics(dataset);
    if(!numeric.length)continue;
    const lookup=new Map(dataset.rows.map(r=>[String(r[dataset.key]),r]));
    const linked=records.map(r=>{
      const original=lookup.get(String(dataset.grain==='participant'?r.participant:r.observation_id));
      const base=Object.fromEntries(Object.entries(r).filter(([k])=>!k.startsWith('external_')));
      return {...base,...Object.fromEntries(numeric.map(k=>[k,original?.[k.slice(9)]??null]))};
    });
    const measures=numeric.filter(k=>hasValues(linked,k)).map(key=>{const m=dataset.measures?.find(m=>m.key===key.slice(9));return {id:key,key,label:measureLabel(dataset,key.slice(9)),kind:'measure' as const,
      source:dataset.id,grain:dataset.grain,binding:JSON.stringify(['measure',dataset.id,m?.id??key.slice(9)]),unit:m?.unit,role:columnRole(dataset,key.slice(9))}});
    for(const row of linked)for(const v of measures)row[v.binding!]=row[v.id];
    const matched=new Set(linked.filter(r=>numeric.some(k=>Number.isFinite(r[k])))
      .map(r=>dataset.grain==='participant'?r.participant:r.observation_id)).size;
    sources.push({id:dataset.id,label:dataset.name,
      detail:matched?matched+(dataset.grain==='participant'?(matched===1?' matched participant':' matched participants'):(matched===1?' matched task':' matched tasks')):'No numeric values in this selection',
      variables:measures,rows:linked});
  }
  return sources;
}

export const isCodingVariable=(v:StatVariable)=>v.kind==='code'||(v.source==='coding'&&v.id!=='observed_seconds');
export const variableIdentity=(v:StatVariable)=>v.binding??v.id;
export function executableVariable(v:StatVariable):StatVariable{return {...v,id:variableIdentity(v),key:v.kind==='code'?v.key:variableIdentity(v)}}
// Explicit joins use stable participant/task identifiers. Participant-only
// analyses contain one row per person, regardless of their number of tasks.
export function selectionRows(sources:StatSource[],selected:StatVariable[],base:Row[]):Row[]{
  if(!selected.length)return base;
  const participantOnly=selected.every(v=>v.grain==='participant');
  const scope:Row[]=participantOnly?[...new Map(base.map(r=>[String(r.participant),Object.fromEntries(Object.entries(r).filter(([key])=>['participant','participant_name','group'].includes(key)||key.startsWith('cluster_')))])).values()]:base.filter(r=>!!r.observation_id);
  const lookups=new Map(sources.map(s=>[s.id,new Map(s.rows.map(r=>[String(s.variables[0]?.grain==='participant'?r.participant:r.observation_id),r]))]));
  return scope.map(row=>({...row,...Object.fromEntries(selected.map(v=>{
    const source=sources.find(s=>s.id===(v.source??'coding'));
    const original=lookups.get(source?.id??'')?.get(String(v.grain==='participant'?row.participant:row.observation_id));
    return [variableIdentity(v),original?.[variableIdentity(v)]??original?.[v.id]??null];
  }))}));
}

export function statisticQuestion(view:string,variables:StatVariable[],rows:Row[],by:string,pair:string[]){
  const keys=variables.map(v=>v.id);
  if(!keys.length)return {enabled:false,hint:'Choose a measure first'};
  if(view==='Descriptive')return {enabled:keys.length===1&&hasValues(rows,keys[0]),hint:keys.length!==1?'Choose one measure for a summary':'Typical values and variation'};
  if(view==='Group comparison'){
    if(keys.length!==1)return {enabled:false,hint:'Choose one measure to compare groups'};
    if(pair.length!==2)return {enabled:false,hint:'Choose two groups above'};
    const split=strata(rows,by),test=compareGroups(split.get(pair[0])??[],split.get(pair[1])??[],keys[0]);
    return {enabled:!!test.estimate,hint:test.reason??'Compare the two groups selected above'};
  }
  if(view==='Matrix'){
    if(keys.length<2)return {enabled:false,hint:'Choose at least two measures'};
    if(keys.length>32)return {enabled:false,hint:'Choose up to 32 measures for a correlation matrix'};
    const valid=keys.some((a,i)=>keys.slice(i+1).some(b=>!!correlation(rows,a,b).estimate));
    return {enabled:valid,hint:valid?'See how the selected measures vary together':'Needs three participants with paired values and variation'};
  }
  const complete=rows.filter(r=>keys.every(k=>Number.isFinite(r[k])));
  const profiles=[...strata(complete,'participant').values()].map(rs=>keys.map(k=>rs.reduce((n,r)=>n+Number(r[k]),0)/rs.length));
  const varying=keys.some((_,i)=>new Set(profiles.map(p=>p[i])).size>1);
  return {enabled:profiles.length>=2&&varying,hint:profiles.length<2?'Needs two participants with all selected measures':!varying?'Selected measures do not vary between participants':'Group participants with similar profiles'};
}

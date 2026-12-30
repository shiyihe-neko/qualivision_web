import type {Code,Row,Study} from './model';
import {externalMetrics} from './analysisData';
import {featureTable} from './exploration';
import {compareGroups,correlation,strata} from './statistics';

export type StatVariable={id:string;label:string;kind:'code'|'measure';key:string};
export type StatSource={id:string;label:string;detail:string;variables:StatVariable[];rows:Row[]};
export type StatStart={view:string;variables:StatVariable[];source:string;by:string;left:string;right:string};
export const hasValues=(rows:Row[],key:string)=>rows.some(r=>Number.isFinite(r[key]));
export function availableStatMetrics(rows:Row[],metrics:Record<string,string>){
  return Object.fromEntries(Object.entries(metrics).filter(([key])=>hasValues(rows,key)));
}

// The catalogue is derived from linked records in the current scope, never demo column names.
export function statisticsSources(study:Study,rows:Row[],codes:Code[],label:string):StatSource[]{
  const active=codes.filter(c=>!c.archived&&!c.deletedAt&&!c.textOnly);
  const codeVars=active.map(c=>({id:'code:'+c.id,key:c.id,label:c.label+' · frequency',kind:'code' as const}));
  const features=featureTable(study,rows,active,'Count').records;
  const records=features.map(r=>({...r,...Object.fromEntries(active.map(c=>['code:'+c.id,
    r.coding_included===true?r[JSON.stringify(['Count',c.id])]:null]))}));
  const variables=codeVars.filter(v=>hasValues(records,v.id));
  const derived=[{id:'observed_seconds',key:'observed_seconds',label:'Task time (seconds)',kind:'measure' as const},
    {id:'mark_count',key:'mark_count',label:'Marks (ranges & points)',kind:'measure' as const},
    {id:'duration_seconds',key:'duration_seconds',label:'Coded coverage (seconds)',kind:'measure' as const}]
    .filter(v=>hasValues(records,v.id)&&(v.id!=='duration_seconds'||study.evidence.some(e=>e.end!==undefined)));
  const sources:StatSource[]=[];
  if(variables.length||derived.length){
    const tasks=new Set(rows.flatMap(r=>r.observation_id?[r.observation_id]:[])).size;
    sources.push({id:'coding',label:variables.length?label||'Coding':'Task measures',
      detail:[variables.length?variables.length+' codes':null,tasks?tasks+(tasks===1?' task':' tasks'):null].filter(Boolean).join(' · '),variables:[...variables,...derived],rows:records});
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
    const measures=numeric.filter(k=>hasValues(linked,k)).map(key=>({id:key,key,label:key.slice(9),kind:'measure' as const}));
    const matched=new Set(linked.filter(r=>numeric.some(k=>Number.isFinite(r[k])))
      .map(r=>dataset.grain==='participant'?r.participant:r.observation_id)).size;
    sources.push({id:dataset.id,label:dataset.name,
      detail:matched?matched+(dataset.grain==='participant'?(matched===1?' matched participant':' matched participants'):(matched===1?' matched task':' matched tasks')):'No numeric values in this selection',
      variables:measures.length?[...measures,...derived.filter(v=>v.id==='observed_seconds'),...variables]:[],rows:linked});
  }
  return sources;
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

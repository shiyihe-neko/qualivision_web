import type {Code,Evidence,Row,Study} from './model';
import type {Builder} from './chartBuilder';
import {entries} from './clipRelations';
import {metricIncludesClip,descendantIds} from './analysisData';

export type ChartMark={clip:Evidence;code:Code};
export type ChartSelection={rows?:Row[];fields?:Record<string,string>;title:string;items:ChartMark[][];taskIds?:string[];contextOnly?:boolean};

// A match can be an ordered transition. Never group by display name or task name.
export function comparisonCases(study:Study,selection:ChartSelection){
  const byTask=new Map<string,ChartMark[][]>();
  for(const id of selection.taskIds??[])byTask.set(id,[]);
  for(const match of selection.items){
    if(!match.length)continue;
    const id=match[0].clip.observationId;
    if(!byTask.has(id))byTask.set(id,[]);
    byTask.get(id)!.push(match);
  }
  const tasks=new Map(study.observations.map(o=>[o.id,o]));
  return [...byTask].flatMap(([id,items])=>{
    const task=tasks.get(id);
    return task?[{task,items}]:[];
  });
}

// Resolve only named fields carried by the plotted mark. Facets are part of its identity.
export function builderSelection(b:Builder,split:boolean,datum:Row,rows:Row[]){
  const point=b.kind==='scatter'||b.kind==='dot';
  const keys=[...(split?['analysis_group']:[]),...(point?['observation_id']:b.kind==='histogram'?[]:[b.x]),
    ...(b.kind==='heat'?[b.row]:[]),...(b.color?[b.color]:[])];
  if(keys.some(key=>datum[key]==null))return [];
  const matches=rows.filter(r=>keys.every(key=>r[key]===datum[key]));
  if(b.kind!=='histogram')return matches;
  const key=Object.keys(datum).find(k=>k.startsWith('bin_')&&typeof datum[k+'_end']==='number');
  if(!key||typeof datum[key]!=='number')return [];
  const low=Number(datum[key]),high=Number(datum[key+'_end']);
  const last=!matches.some(r=>Number(r[b.y])>high);
  return matches.filter(r=>Number(r[b.y])>=low&&(Number(r[b.y])<high||last&&Number(r[b.y])===high));
}

export function measureSelection(study:Study,rows:Row[],keys:string[],title:string):ChartSelection{
  const taskIds=[...new Set(rows.flatMap(r=>r.observation_id?[String(r.observation_id)]:[]))];
  const codes=new Map<string,Set<string>>();
  for(const r of rows){
    const id=String(r.observation_id);
    if(!codes.has(id))codes.set(id,new Set());
    if(r.code_id)codes.get(id)!.add(String(r.code_id));
  }
  const selectedCodes=new Set(keys.filter(k=>k.startsWith('code:')).flatMap(k=>[...descendantIds(study,k.slice(5))]));
  const contextOnly=!metricIncludesClip(keys,true)&&!metricIncludesClip(keys,false);
  const items=entries(study).filter(({clip,code})=>{
    const ids=codes.get(clip.observationId);
    return ids&&(!selectedCodes.size||selectedCodes.has(code.id))&&(!ids.size||ids.has(code.id))&&(contextOnly||metricIncludesClip(keys,clip.end===undefined));
  }).map(m=>[m]);
  return {title,taskIds,items,contextOnly,rows,fields:Object.fromEntries(keys.map(key=>[key,key.startsWith('external_')?key.slice(9):key]))};
}

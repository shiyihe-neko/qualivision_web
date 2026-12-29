import type {Row} from './model';
import type {Entry} from './clipRelations';
import {transitions} from './analysisPatterns';
import {correlation,strata} from './statistics';

export type LinkCodes={code:string;from:string;to:string};
export type LinkedPoint={id:string;tasks:string[];frequency:number;transition:number;outcome:number;hits:Entry[][];pairs:Entry[][]};

// Form edges on the full sequence, before selecting either endpoint. Removing
// intervening marks first would create transitions that never happened.
export function linkMeasures(rows:Row[],marks:Entry[],codes:LinkCodes,measure:string,perMinute=false){
  const hits=new Map<string,Map<string,Entry>>();
  const pairs=new Map<string,Entry[][]>();
  for(const m of marks)if(m.code.id===codes.code){
    const id=m.clip.observationId;
    if(!hits.has(id))hits.set(id,new Map());
    hits.get(id)!.set(m.clip.id,m);
  }
  for(const e of transitions(marks).edges){
    if(e.from[0].code.id!==codes.from||e.to[0].code.id!==codes.to)continue;
    const id=e.from[0].clip.observationId;
    if(!pairs.has(id))pairs.set(id,[]);
    pairs.get(id)!.push([...e.from,...e.to]);
  }
  const eligible=rows.filter(r=>r.coding_included);
  const valid=eligible.filter(r=>Number.isFinite(r[measure])&&(!perMinute||Number(r.observed_seconds)>0));
  const points:LinkedPoint[]=[];
  for(const [id,rs] of strata(valid,'participant')){
    const tasks=rs.map(r=>String(r.observation_id));
    const count=tasks.flatMap(k=>Array.from(hits.get(k)?.values()??[],m=>[m]));
    const edges=tasks.flatMap(k=>pairs.get(k)??[]);
    const denominator=perMinute?rs.reduce((s,r)=>s+Number(r.observed_seconds),0)/60:rs.length;
    points.push({id,tasks,hits:count,pairs:edges,frequency:count.length/denominator,transition:edges.length/denominator,
      outcome:rs.reduce((s,r)=>s+Number(r[measure]),0)/rs.length});
  }
  const values=points.map(({id,frequency,transition,outcome})=>({participant:id,frequency,transition,outcome}));
  return {points,valid,missing:eligible.length-valid.length,frequency:correlation(values,'frequency','outcome'),
    transition:correlation(values,'transition','outcome'),joint:correlation(values,'frequency','transition')};
}

// External values are looked up independently from the chart builder's dataset.
// Never match on display names, task labels, or the order of CSV rows.
export function matchOutcome(rows:Row[],dataset:import('./model').Dataset,key:string):Row[]{
  const lookup=new Map(dataset.rows.map(r=>[String(r[dataset.key]),r[key]]));
  return rows.map(r=>({...r,linked_value:lookup.get(String(dataset.grain==='participant'?r.participant:r.observation_id))??null}));
}

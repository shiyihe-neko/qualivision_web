import type {Evidence,Observation,Row,Study} from './model';
import {descendantIds,unionDuration} from './analysisData';
import {resolveReadings,expandLegacy} from './clipRelations';
import {reviewKey} from './codeGroups';
import {streamStatus} from './streamReviews';

export type TimeDefinition={version:1;basis:'task'|'code';eligibleCodeId?:string};
export const taskTime:TimeDefinition={version:1,basis:'task'};
export function validTimeDefinition(value:unknown):value is TimeDefinition{
  const v=value as TimeDefinition;
  return !!v&&v.version===1&&(v.basis==='task'||v.basis==='code'&&typeof v.eligibleCodeId==='string'&&!!v.eligibleCodeId);
}
type Interval=[number,number];
const ranges=(clips:Evidence[],o:Observation):Interval[]=>clips.flatMap(e=>e.end===undefined?[]:[[Math.max(o.start,e.start),Math.min(o.end,e.end)] as Interval]).filter(([a,b])=>b>a);
export function coverageMeasure(numerator:Interval[],eligible:Interval[]){
  const denominator=unionDuration(eligible);
  const seconds=unionDuration(numerator.flatMap(([a,b])=>eligible.flatMap(([c,d])=>Math.min(b,d)>Math.max(a,c)?[[Math.max(a,c),Math.min(b,d)] as Interval]:[])));
  return {seconds,denominator,share:denominator>0?seconds/denominator:null};
}
export function withTimeDefinition(rows:Row[],data:Study,baseline:Study,codeId:string,definition:TimeDefinition,preview:boolean,allowedCodes?:ReadonlySet<string>):Row[]{
  const ids=codeId==='all'?new Set(data.codes.filter(c=>!c.archived&&!c.deletedAt&&!c.textOnly&&!c.variantOf&&(!allowedCodes||allowedCodes.has(c.id))).map(c=>c.id)):descendantIds(data,codeId);
  const numeratorIds=new Set(data.assignments.filter(a=>ids.has(a.codeId)).map(a=>a.evidenceId));
  // Eligibility is independent of selected alternative readings/plans.
  const source=resolveReadings(expandLegacy(baseline),[]);
  const code=source.codes.find(c=>c.id===definition.eligibleCodeId&&!c.deletedAt&&!c.archived&&!c.textOnly);
  const denominatorCodes=code?descendantIds(source,code.id):new Set<string>();
  const denominatorIds=new Set(source.assignments.filter(a=>denominatorCodes.has(a.codeId)).map(a=>a.evidenceId));
  return rows.map(row=>{
    const o=data.observations.find(o=>o.id===row.observation_id);
    if(!o)return row;
    const baselineTask=baseline.observations.find(t=>t.id===o.id);
    const reviewed=definition.basis==='task'||!!code&&!!baselineTask&&streamStatus(baseline,baselineTask,reviewKey(code))==='complete';
    const eligible:Interval[]=definition.basis==='task'?[[o.start,o.end]]:
      code&&(preview||reviewed)?ranges(source.evidence.filter(e=>e.observationId===o.id&&denominatorIds.has(e.id)),o):[];
    const measure=coverageMeasure(ranges(data.evidence.filter(e=>e.observationId===o.id&&numeratorIds.has(e.id)),o),eligible);
    const valid=row.coding_included===true&&measure.share!==null;
    return {...row,time_denominator_seconds:measure.denominator||null,time_denominator_basis:definition.basis==='task'?'Whole task':code?.label??'Eligibility code unavailable',time_denominator_reviewed:reviewed,
      duration_seconds:valid?measure.seconds:null,duration_percent:valid?measure.share!*100:null};
  });
}

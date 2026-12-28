import {uid,type Study,type Evidence} from './model';
import {normalizeRelations} from './clipRelations';
import {segment,remapClipLinks} from './clipSegments';
import {excludeRange,intersectsCut} from './workspaceCuts';
import type {ClipWindow} from './evidencePlayback';

// A timeline button always works at the playhead. Only the separate range
// picker can assign an entire selection. Pausing never changes a button's job.
export function liveCodingStep(kind:'point'|'interval',at:number,bounds:ClipWindow,pendingId?:string){
  if(kind==='point')return {type:'point' as const,at:Math.max(bounds.start,Math.min(at,bounds.end-.001))};
  if(pendingId)return {type:'finish' as const,at};
  return {type:'start' as const,at:at>=bounds.end?bounds.start:at};
}

export function cutImpact(study:Study,task:string,range:ClipWindow){
  const ids=new Set(study.evidence.filter(e=>e.observationId===task&&intersectsCut([range],e.start,e.end)).map(e=>e.id));
  return study.assignments.filter(a=>ids.has(a.evidenceId)).length;
}

// Task playback is shared by its recordings. Subtract [start,end) from the
// editable video marks only; keep the source clock and saved analyses intact.
export function cutWithCoding(study:Study,task:string,range:ClipWindow):Study{
  const next=excludeRange(study,task,range);
  const remap=new Map<string,string[]>(),tags=new Map<string,string[]>();
  const evidence=study.evidence.flatMap((clip):Evidence[]=>{
    if(clip.observationId!==task||!intersectsCut([range],clip.start,clip.end))return [clip];
    const pieces:Evidence[]=[];
    function keep(start:number,end:number){
      const id=pieces.length?uid('evidence'):clip.id;
      pieces.push(segment(clip,start,end,id));
    }
    if(clip.start<range.start)keep(clip.start,range.start);
    if(clip.end!==undefined&&clip.end>range.end)keep(range.end,clip.end);
    remap.set(clip.id,pieces.map(e=>e.id));
    return pieces;
  });
  if(!remap.size)return next;
  const rightGroups=new Map<string,string>();
  for(const a of study.assignments){
    if(a.relation&&remap.get(a.evidenceId)?.length===2&&!rightGroups.has(a.relation.id))
      rightGroups.set(a.relation.id,uid('group'));
  }
  const byId=new Map(evidence.map(e=>[e.id,e]));
  const assignments=study.assignments.flatMap(a=>{
    const ids=remap.get(a.evidenceId)??[a.evidenceId];
    const parts=ids.map((evidenceId,i)=>{
      const group=a.relation&&rightGroups.get(a.relation.id);
      const relation=a.relation&&group&&byId.get(evidenceId)!.start>=range.end?{...a.relation,id:group}:a.relation;
      return i||relation!==a.relation?{...a,id:i?uid('assignment'):a.id,evidenceId,relation}:a;
    });
    if(parts.length!==1)tags.set(a.id,parts.map(x=>x.id));
    return parts;
  });
  const observations=next.observations.map(o=>o.id!==task?o:{...o,reviewed:false,streamReviews:undefined});
  return normalizeRelations(remapClipLinks({...next,observations,evidence,assignments},task,remap,tags));
}

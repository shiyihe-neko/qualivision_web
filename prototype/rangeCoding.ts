import {uid,type Study,type Evidence,type Outcome} from './model';
import {normalizeRelations} from './clipRelations';
import {linkIds} from './sourceEvidence';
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
  const replacements=(ids:string[],map:Map<string,string[]>)=>ids.flatMap(id=>map.get(id)??[id]);
  const evidence=study.evidence.flatMap((clip):Evidence[]=>{
    if(clip.observationId!==task||!intersectsCut([range],clip.start,clip.end))return [clip];
    const pieces:Evidence[]=[];
    function keep(start:number,end:number){
      const id=pieces.length?uid('evidence'):clip.id;
      // Retain each source's offset at coding time, including older projects.
      const mediaTimes=clip.mediaTimes?.map(m=>{
        const offset=m.start-clip.start;
        return {...m,start:start+offset,end:end+offset};
      });
      const preview=clip.excerpt;
      const excerpt=preview&&preview.start<end&&preview.end>start?
        {...preview,start:Math.max(start,preview.start),end:Math.min(end,preview.end)}:undefined;
      pieces.push({...clip,id,start,end,mediaTimes,excerpt});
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
  const update=(v:Outcome):Outcome=>({...v,evidenceIds:replacements(v.evidenceIds,remap)});
  const observations=next.observations.map(o=>o.id!==task?o:{
    ...o,reviewed:false,streamReviews:undefined,
    outcome:o.outcome&&update(o.outcome),
    cameraOutcomes:o.cameraOutcomes&&Object.fromEntries(Object.entries(o.cameraOutcomes).map(([k,v])=>[k,update(v)])),
    additionalSubmissions:o.additionalSubmissions?.map(x=>({...x,value:update(x.value)}))
  });
  const materials=study.materials?.map(m=>!m.annotations?m:{...m,annotations:m.annotations.map(a=>{
    const old=linkIds(a);
    if(!old.some(id=>tags.has(id)))return a;
    const ids=replacements(old,tags);
    return {...a,assignmentId:undefined,assignmentIds:ids.length?ids:undefined};
  })});
  return normalizeRelations({...next,observations,evidence,assignments,materials});
}

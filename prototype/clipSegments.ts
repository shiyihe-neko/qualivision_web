import {uid,type Evidence,type Outcome,type Study} from './model';
import {linkIds} from './sourceEvidence';

// Keep the original recording offsets, even if playback settings changed later.
export function segment(clip:Evidence,start:number,end:number,id:string):Evidence{
  const mediaTimes=clip.mediaTimes?.map(m=>{
    const offset=m.start-clip.start;
    return {...m,start:start+offset,end:end+offset};
  });
  const preview=clip.excerpt;
  const excerpt=preview&&preview.start<end&&preview.end>start?
    {...preview,start:Math.max(start,preview.start),end:Math.min(end,preview.end)}:undefined;
  return {...clip,id,start,end,mediaTimes,excerpt};
}

// Outcomes link to evidence, while transcript annotations link to assignments.
export function remapClipLinks(study:Study,task:string,clips:Map<string,string[]>,tags:Map<string,string[]>){
  const replacements=(ids:string[],map:Map<string,string[]>)=>ids.flatMap(id=>map.get(id)??[id]);
  const update=(v:Outcome):Outcome=>({...v,evidenceIds:replacements(v.evidenceIds,clips)});
  const observations=study.observations.map(o=>o.id!==task?o:{
    ...o,outcome:o.outcome&&update(o.outcome),
    cameraOutcomes:o.cameraOutcomes&&Object.fromEntries(Object.entries(o.cameraOutcomes).map(([k,v])=>[k,update(v)])),
    additionalSubmissions:o.additionalSubmissions?.map(x=>({...x,value:update(x.value)}))
  });
  const materials=study.materials?.map(m=>!m.annotations?m:{...m,annotations:m.annotations.map(a=>{
    const old=linkIds(a);
    if(!old.some(id=>tags.has(id)))return a;
    const ids=replacements(old,tags);
    return {...a,assignmentId:undefined,assignmentIds:ids.length?ids:undefined};
  })});
  return {...study,observations,materials};
}

type Bounds=Pick<Evidence,'start'|'end'>;
export function sharedInterval(clips:readonly Bounds[]){
  if(clips.length<2||clips.some(c=>c.end===undefined))return;
  const start=Math.max(...clips.map(c=>c.start)),end=Math.min(...clips.map(c=>c.end!));
  if(start<end&&clips.some(c=>c.start!==start||c.end!==end))return {start,end};
}

// Preserve the selected assignment IDs on the common interval. Other codes on
// the same evidence retain the original clip, including its full time range.
export function splitOverlap(s:Study,ids:string[]):Study{
  const selected=new Set(ids);
  const target=new Set(s.assignments.filter(a=>selected.has(a.id)).map(a=>a.evidenceId));
  const untouched=new Set(s.assignments.filter(a=>!selected.has(a.id)).map(a=>a.evidenceId));
  const clips=s.evidence.filter(c=>target.has(c.id));
  const common=sharedInterval(clips);
  if(!common)throw Error('Choose intervals with a shared section and different boundaries.');
  const {start,end}=common;
  const remap=new Map<string,string[]>(),tags=new Map<string,string[]>();
  const centers=new Map<string,string>();
  const evidence=s.evidence.flatMap(clip=>{
    if(!target.has(clip.id)||clip.start===start&&clip.end===end)return [clip];
    const keep=untouched.has(clip.id);
    const middle=keep?uid('evidence'):clip.id;
    centers.set(clip.id,middle);
    const pieces:Evidence[]=[];
    if(clip.start<start)pieces.push(segment(clip,clip.start,start,uid('evidence')));
    pieces.push(segment(clip,start,end,middle));
    if(end<clip.end!)pieces.push(segment(clip,end,clip.end!,uid('evidence')));
    if(keep)pieces.unshift(clip);
    remap.set(clip.id,pieces.map(c=>c.id));
    return pieces;
  });
  const assignments=s.assignments.flatMap(a=>{
    const middle=centers.get(a.evidenceId);
    if(!selected.has(a.id)||!middle)return [a];
    const parts=remap.get(a.evidenceId)!.filter(id=>middle===a.evidenceId||id!==a.evidenceId).map(evidenceId=>
      evidenceId===middle?{...a,evidenceId}:{...a,id:uid('assignment'),evidenceId,relation:undefined,alternative:undefined});
    tags.set(a.id,parts.map(p=>p.id));
    return parts;
  });
  // A saved version replacing a whole assignment must also hide its new ends.
  const codingPlans=s.codingPlans?.map(p=>({...p,edits:p.edits.flatMap(e=>{
    const extra=e.source?tags.get(e.source)?.filter(id=>id!==e.source):undefined;
    return !extra?[e]:[e,...extra.map(source=>({id:uid('edit'),observationId:e.observationId,source,marks:[]}))];
  })}));
  return remapClipLinks({...s,evidence,assignments,codingPlans},clips[0].observationId,remap,tags);
}

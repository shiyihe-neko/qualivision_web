import {entries,type Entry} from './clipRelations';
import {codedIds} from './recordingEvidence';
import type {Study} from './model';
import type {ClipWindow} from './evidencePlayback';

export function recordingMarks(study:Study,observationId:string,recordingId:string){
  const observation=study.observations.find(o=>o.id===observationId);
  const recordings=study.sessions.find(s=>s.id===observation?.sessionId)?.recordings??[];
  return entries(study).filter(({clip,code})=>clip.observationId===observationId
    &&!code.deletedAt&&codedIds(recordings,clip).includes(recordingId))
    .sort((a,b)=>a.clip.start-b.clip.start);
}

// Adjacent selections share an edge. Count an event on that edge only once.
export function marksInSelection(marks:Entry[],range:ClipWindow){
  return marks.filter(({clip})=>clip.start<range.end&&
    (clip.end===undefined?clip.start>=range.start:clip.end>range.start));
}

export function exactRange(clip:Entry['clip'],range:ClipWindow){
  const ms=(t:number)=>Math.round(t*1000);
  return clip.end!==undefined&&ms(clip.start)===ms(range.start)&&ms(clip.end)===ms(range.end);
}
export function hasExactMark(marks:Entry[],range:ClipWindow,codeId:string){
  return marks.some(({code,clip})=>code.id===codeId&&exactRange(clip,range));
}

// The same instant on different cameras can represent different observations.
export function codesForSelection(study:Study,task:string,targets:string[],range?:ClipWindow){
  const applied=new Set<string>();
  if(!range||!targets.length)return applied;
  const sessionId=study.observations.find(o=>o.id===task)?.sessionId;
  const recordings=study.sessions.find(s=>s.id===sessionId)?.recordings??[];
  const clips=new Set(study.evidence.filter(clip=>{
    if(clip.observationId!==task||!exactRange(clip,range))return false;
    const ids=codedIds(recordings,clip);
    return ids.length===targets.length&&ids.every(id=>targets.includes(id));
  }).map(c=>c.id));
  for(const a of study.assignments)if(clips.has(a.evidenceId))applied.add(a.codeId);
  return applied;
}

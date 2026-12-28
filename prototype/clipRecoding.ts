import type {Study,Evidence,Observation} from './model';
import {applyClipCode,readingKey} from './clipEditing';
import {entries,recordRemovals,type Entry} from './clipRelations';
import {canRecode} from './codeGroups';
import {trackReplacements} from './reviewQueue';

export type Match=Entry&{task:Observation};
export function matchingClips(study:Study,from:string,to:string):Match[]{
  const target=study.codes.find(c=>c.id===to);
  if(!target||target.archived||target.deletedAt||target.synthesizedFrom||target.textOnly||from===to)return [];
  const tasks=new Map(study.observations.map(t=>[t.id,t]));
  const taken=new Set<string>(),groups=new Set<string>();
  const all=entries(study);
  for(const {tag:a,clip} of all){
    if(a.codeId===to||a.alternative?.codeId===to)taken.add(a.evidenceId);
    if(a.codeId===to&&a.relation)groups.add(readingKey(a.relation.id,clip));
  }
  return all.flatMap(row=>{
    const {tag,clip,code}=row,task=tasks.get(clip.observationId);
    if(code.id!==from||!task||taken.has(clip.id)||tag.relation&&groups.has(readingKey(tag.relation.id,clip))||
       target.kind!==(clip.end===undefined?'point':'interval')||!canRecode(study,tag.id,code,target))return [];
    return [{...row,task}];
  });
}

// Validate the entire selection against the live assignments before committing.
// A code definition, another tag on this clip and unselected matches stay intact.
export function recodeClips(study:Study,from:string,to:string,ids:string[]){
  const selected=new Set(ids);
  const rows=matchingClips(study,from,to).filter(r=>selected.has(r.tag.id));
  if(!ids.length||rows.length!==ids.length)throw Error('Check the selected clips and try again.');
  let next=study;
  for(const {tag,task} of rows)next=applyClipCode(next,tag.id,'replace',to,task.end);
  return trackReplacements(study,recordRemovals(study,next));
}

// A future ranker may prioritize existing matches, never select or mutate them.
const features=(clip:Evidence)=>({note:clip.memo,duration:clip.end===undefined?0:clip.end-clip.start});
export type MatchAdvisor=(input:{
  from:string;to:string;example:ReturnType<typeof features>;
  candidates:ReadonlyArray<ReturnType<typeof features>&{id:string}>;
},signal:AbortSignal)=>Promise<readonly string[]>;
export function rankedMatches(rows:Match[],order:readonly string[]){
  const rank=new Map(order.map((id,i)=>[id,i]));
  return [...rows].sort((a,b)=>(rank.get(a.tag.id)??order.length)-(rank.get(b.tag.id)??order.length));
}
export function matchInput(from:string,to:string,example:Evidence,rows:Match[]){
  return {from,to,example:features(example),candidates:rows.map(r=>({id:r.tag.id,...features(r.clip)}))};
}

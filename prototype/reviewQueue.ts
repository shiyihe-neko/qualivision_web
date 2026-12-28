import type {Assignment,ClipReviewDecision,Code,Evidence,Observation,Study} from './model';
import {recordRemovals} from './clipRelations';
import {bookOf} from './codeGroups';
import {applyClipCode,clipCodeOptions} from './clipEditing';
import {activeStreams,markStream,reopenStream,streamStatus} from './streamReviews';

export type ReviewItem={tag:Assignment;clip:Evidence;code:Code;task:Observation;previousId:string;previousVersion:number};
export type ReviewTask={task:Observation;stale:boolean;items:ReviewItem[];clips:Evidence[]};
export type Decision='apply'|'keep'|'replace';

// An optional, read-only suggestion provider. No media, identifiers or project
// data leave the browser by default. Suggestions never commit a decision.
export type ReviewAdvisor=(input:Readonly<{
  previous:string;current:string;note:string;options:readonly Readonly<{id:string;label:string}>[];
}>,signal:AbortSignal)=>Promise<{action:Decision;codeId?:string;reason:string}>;

function pending(tag:Assignment){
  const last=tag.reviewLog?.at(-1);
  return last?.action==='pending'&&last.toId===tag.codeId?last:undefined;
}
function record(tag:Assignment,entry:Omit<ClipReviewDecision,'at'>):Assignment{
  return {...tag,reviewLog:[...tag.reviewLog??[],{...entry,at:new Date().toISOString()}]};
}

// A manual replacement is already a decision. Retain the audit trail and
// reopen coding progress without asking the coder to approve it again.
export function trackReplacements(before:Study,next:Study):Study{
  if(before.assignments===next.assignments)return next;
  const prior=new Map(before.assignments.map(a=>[a.id,a]));
  const changed=next.assignments.filter(a=>{
    const old=prior.get(a.id);
    return old&&old.evidenceId===a.evidenceId&&old.codeId!==a.codeId;
  });
  if(!changed.length)return next;
  const updates=new Map<string,Assignment>();
  for(const tag of changed){
    const old=prior.get(tag.id)!;
    const task=next.evidence.find(e=>e.id===tag.evidenceId)?.observationId;
    const code=next.codes.find(c=>c.id===tag.codeId);
    if(!task||!code)continue;
    updates.set(tag.id,record(tag,{action:'replace',fromId:old.codeId,fromVersion:old.codeVersion,
      toId:tag.codeId,toVersion:tag.codeVersion}));
    next=reopenStream(next,task,bookOf(code));
    const source=before.codes.find(c=>c.id===old.codeId);
    if(source&&bookOf(source)!==bookOf(code))next=reopenStream(next,task,bookOf(source));
  }
  return {...next,assignments:next.assignments.map(a=>updates.get(a.id)??a)};
}

export function reviewQueue(study:Study,book:string,taskId?:string):ReviewTask[]{
  if(!activeStreams(study).includes(book))return [];
  const codes=new Map(study.codes.filter(c=>bookOf(c)===book&&!c.textOnly&&!c.synthesizedFrom).map(c=>[c.id,c]));
  const clips=new Map(study.evidence.filter(e=>!taskId||e.observationId===taskId).map(e=>[e.id,e]));
  const tasks=new Map<string,ReviewTask>();
  for(const task of study.observations){
    if((taskId&&task.id!==taskId)||task.end<=task.start)continue;
    tasks.set(task.id,{task,stale:streamStatus(study,task,book)==='stale',items:[],clips:[]});
  }
  const seen=new Set<string>();
  for(const tag of study.assignments){
    const code=codes.get(tag.codeId),clip=clips.get(tag.evidenceId);
    const group=clip&&tasks.get(clip.observationId);
    if(!code||!clip||!group)continue;
    if(!seen.has(clip.id)){group.clips.push(clip);seen.add(clip.id)}
    const prior=pending(tag);
    const last=tag.reviewLog?.at(-1);
    const checked=group.task.streamReviews?.findLast(r=>r.stream===book&&r.complete)?.versions.find(v=>v.id===code.id);
    if(!prior&&(code.archived||tag.codeVersion>=code.version||checked?.version===code.version||
        (last?.action==='keep'&&last.toId===code.id&&last.toVersion===code.version)))continue;
    group.items.push({tag,clip,code,task:group.task,previousId:prior?.fromId??tag.codeId,
      previousVersion:prior?.fromVersion??tag.codeVersion});
  }
  return [...tasks.values()].filter(g=>g.stale||g.items.length).map(g=>{
    g.items.sort((a,b)=>a.clip.start-b.clip.start);
    g.clips.sort((a,b)=>a.start-b.start);
    return g;
  });
}

export function replacements(study:Study,item:ReviewItem){
  return clipCodeOptions(study,item.tag,item.clip,item.code,'replace').filter(c=>bookOf(c)===bookOf(item.code));
}

// Re-read the live assignments, and fail the entire batch if any selection
// became invalid. Decisions never alter the clip, the group rank or its links.
export function decideReview(study:Study,book:string,ids:string[],action:Decision,target?:string):Study{
  const wanted=new Set(ids);
  const items=reviewQueue(study,book).flatMap(g=>g.items).filter(i=>wanted.has(i.tag.id));
  if(!items.length||items.length!==wanted.size)throw Error('The selection changed. Select the clips again.');
  let next=study;
  const updates=new Map<string,Assignment>();
  for(const {tag,task,previousId,previousVersion,code} of items){
    const restore=action==='keep'&&previousId!==code.id;
    const id=restore?previousId:action==='replace'?target:code.id;
    if(!id)throw Error('Choose a replacement code.');
    if(id!==code.id){
      if(!restore&&!next.codes.some(c=>c.id===id&&bookOf(c)===book))throw Error('Choose a code in this codebook.');
      next=applyClipCode(next,tag.id,'replace',id,task.end);
    }
    const after=id===code.id?tag:next.assignments.find(a=>a.id===tag.id)!;
    const version=action==='keep'?previousVersion:next.codes.find(c=>c.id===id)!.version;
    updates.set(tag.id,record({...after,codeVersion:version},{action,fromId:previousId,fromVersion:previousVersion,
      toId:action==='replace'?id:code.id,toVersion:action==='replace'?version:code.version}));
  }
  if(next.assignments!==study.assignments)next=recordRemovals(study,next);
  return {...next,assignments:next.assignments.map(a=>updates.get(a.id)??a)};
}

// Completion records coding progress. Freeze outstanding version differences
// before markStream updates the task's version snapshot. Old project snapshots
// and previously pending decisions retain their existing meaning.
export function confirmBook(study:Study,taskId:string,book:string,complete:boolean){
  if(complete){
    const waiting=new Map(reviewQueue(study,book,taskId).flatMap(g=>g.items)
      .filter(item=>!pending(item.tag)).map(item=>[item.tag.id,item]));
    if(waiting.size)study={...study,assignments:study.assignments.map(tag=>{
      const item=waiting.get(tag.id);
      return item?record(tag,{action:'pending',fromId:item.previousId,fromVersion:item.previousVersion,
        toId:item.code.id,toVersion:item.code.version}):tag;
    })};
  }
  return markStream(study,taskId,book,complete);
}

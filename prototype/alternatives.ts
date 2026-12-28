import {uid,type AlternativeBook,type Code,type Study} from './model';
import {bookOf,booksOf,localStream,streamKey,streamCollision,colorChoices,reviewKey} from './codeGroups';
import {reviseStreams,streamStatus} from './streamReviews';
import {unionDuration,descendantIds} from './analysisData';

export type AlternativeOptions=Pick<AlternativeBook,'name'|'scope'|'mode'|'reason'>&{codeId:string;label?:string;definition?:string};

export function createAlternative(s:Study,options:AlternativeOptions){
  const {mode,scope,codeId}=options;
  const source=s.codes.find(c=>c.id===codeId&&!c.archived);
  if(!source)throw Error('Choose an active code.');
  const name=options.name.trim(),reason=options.reason.trim();
  if(scope==='book'&&(!name||booksOf(s.codes).some(b=>b.toLowerCase()===name.toLowerCase())))throw Error('Choose a new codebook name.');
  if(!reason)throw Error('Describe the idea you want to test.');
  const label=options.label?.trim()||name;
  if(scope==='code'&&(!label||s.codes.some(c=>streamKey(c)===streamKey(source)&&c.label.toLowerCase()===label.toLowerCase())))
    throw Error('Give this code a distinct name in '+localStream(source)+'.');
  const originals=scope==='code'?[source]:s.codes.filter(c=>!c.archived&&bookOf(c)===bookOf(source));
  const ids=new Map(originals.map(c=>[c.id,uid('code')]));
  const copies:Code[]=originals.map(c=>({
    ...c,id:ids.get(c.id)!,book:scope==='book'?name:bookOf(c),version:1,
    alternativeOf:scope==='book'?{id:c.id,version:c.version}:undefined,
    variantOf:scope==='code'?{id:c.id,version:c.version}:c.variantOf&&ids.has(c.variantOf.id)?{id:ids.get(c.variantOf.id)!,version:1}:undefined,
    synthesizedFrom:scope==='book'?c.synthesizedFrom?.flatMap(id=>ids.has(id)?[ids.get(id)!]:[]):undefined,
    parentId:c.parentId?ids.get(c.parentId):undefined,
    label:scope==='code'?label:c.label,
    definition:scope==='code'?options.definition?.trim()??c.definition:c.definition
  }));
  if(scope==='code')copies[0].color=colorChoices(s.codes,copies[0])[0]??copies[0].color;
  if(copies.some(c=>streamCollision(s.codes,c)))throw Error('This name conflicts with an existing stream. Choose another name.');
  const at=new Date().toISOString();
  const branch={name,source:bookOf(source),mode,scope,reason,at};
  const next:Study={...s,codes:[...s.codes,...copies],alternativeBooks:scope==='book'?[...s.alternativeBooks??[],branch]:s.alternativeBooks,
    revisions:[...s.revisions,...copies.map(after=>({id:uid('revision'),codeId:after.id,before:null,after,at,reason}))]};
  if(mode==='copy'){
    const tags=s.assignments.filter(a=>ids.has(a.codeId));
    const clips=new Map([...new Set(tags.map(a=>a.evidenceId))].map(id=>[id,uid('clip')]));
    next.evidence=[...s.evidence,...s.evidence.filter(e=>clips.has(e.id)).map(e=>({...structuredClone(e),id:clips.get(e.id)!}))];
    const groups=new Map<string,string>();
    next.assignments=[...s.assignments,...tags.map(a=>{
      const r=scope==='book'?a.relation:undefined;
      if(r&&!groups.has(r.id))groups.set(r.id,uid('group'));
      return {id:uid('assignment'),evidenceId:clips.get(a.evidenceId)!,codeId:ids.get(a.codeId)!,codeVersion:1,
        primaryForClip:a.primaryForClip,relation:r?{...r,id:groups.get(r.id)!}:undefined};
    })];
    next.materials=s.materials?.map(m=>!m.annotations?m:{...m,annotations:[...m.annotations,...m.annotations
      .filter(a=>a.codeId&&ids.has(a.codeId)).map(a=>({...a,id:uid('annotation'),codeId:ids.get(a.codeId!)!,codeVersion:1}))]});
  }
  return {study:reviseStreams(s,next),code:copies.find(c=>c.id===ids.get(codeId))!};
}

// Match by explicit provenance only. Equal names in independent books carry no mapping.
export function compareDefinitions(s:Study,left:string,right:string){
  const codes=new Map(s.codes.map(c=>[c.id,c]));
  const origin=(c:Code):string=>c.alternativeOf?origin(codes.get(c.alternativeOf.id)!):c.id;
  const parent=(c:Code)=>c.parentId?origin(codes.get(c.parentId)!):'';
  const rightCodes=new Map(s.codes.filter(c=>bookOf(c)===right).map(c=>[origin(c),c]));
  const pairs:{a?:Code;b?:Code;changes:string[]}[]=[];
  for(const a of s.codes.filter(c=>bookOf(c)===left)){
    const b=rightCodes.get(origin(a));
    rightCodes.delete(origin(a));
    const changes:string[]=[];
    if(b){
      if(a.label!==b.label)changes.push('Name');
      if(a.definition!==b.definition)changes.push('Definition');
      if(parent(a)!==parent(b))changes.push('Parent');
      if(localStream(a)!==localStream(b))changes.push('Stream');
      if(a.kind!==b.kind)changes.push('Type');
      if(a.color!==b.color)changes.push('Color');
      if(a.archived!==b.archived)changes.push('Status');
    }
    pairs.push({a,b,changes});
  }
  rightCodes.forEach(b=>pairs.push({b,changes:[]}));
  return pairs;
}

export function pairedResults(s:Study,observations:Set<string>,left:Code[],right:Code[]){
  const tasks=s.observations.filter(o=>observations.has(o.id)&&o.end>o.start);
  const prepare=(codes:Code[])=>{
    const family=codes.length===1&&codes[0].synthesizedFrom?descendantIds(s,codes[0].id):null;
    const active=(family?s.codes.filter(c=>family.has(c.id)):codes).filter(c=>!c.archived&&!c.synthesizedFrom&&(!c.variantOf||codes.length===1));
    const streams=[...new Set(active.map(reviewKey))];
    const ids=new Set([...active,...codes.filter(c=>c.synthesizedFrom&&!c.archived)].map(c=>c.id));
    const assigned=new Set(s.assignments.filter(a=>ids.has(a.codeId)).map(a=>a.evidenceId));
    const reviewed=new Set(tasks.filter(o=>streams.length&&streams.every(k=>streamStatus(s,o,k)==='complete')).map(o=>o.id));
    return {assigned,reviewed};
  };
  const a=prepare(left),b=prepare(right);
  const paired=tasks.filter(o=>a.reviewed.has(o.id)&&b.reviewed.has(o.id));
  function metrics({assigned,reviewed}:ReturnType<typeof prepare>){
    const clips=s.evidence.filter(e=>assigned.has(e.id));
    const rows=paired.map(o=>{
      const found=clips.filter(e=>e.observationId===o.id);
      return {task:o,clips:found.length,events:found.filter(e=>e.end===undefined).length,
        seconds:unionDuration(found.flatMap(e=>e.end===undefined?[]:[[Math.max(o.start,e.start),Math.min(o.end,e.end)]]))};
    });
    return {reviewed:reviewed.size,rows,clips:rows.reduce((n,r)=>n+r.clips,0),
      events:rows.reduce((n,r)=>n+r.events,0),seconds:rows.reduce((n,r)=>n+r.seconds,0)};
  }
  return {total:tasks.length,count:paired.length,left:metrics(a),right:metrics(b)};
}

// Older builds put one alternative in a book of its own. Only fold genuine
// singletons back, preserving IDs, revisions, review state and all annotations.
export function restoreCodeAlternatives(s:Study):Study{
  let next=s;
  for(const b of s.alternativeBooks??[]){
    if(b.scope!=='code')continue;
    const group=next.codes.filter(c=>bookOf(c)===b.name),old=group[0];
    const source=next.codes.find(c=>c.id===old?.alternativeOf?.id);
    if(group.length!==1||!source||!old.alternativeOf)continue;
    const now:Code={...old,book:bookOf(source),stream:localStream(source),variantOf:old.alternativeOf,alternativeOf:undefined,
      label:old.label===source.label?b.name:old.label};
    if(now.color===source.color)now.color=colorChoices(next.codes,now)[0]??now.color;
    const move=(c:Code)=>c.id!==old.id?c:{...c,book:now.book,stream:now.stream,variantOf:now.variantOf,alternativeOf:undefined,
      label:c.label===old.label?now.label:c.label,color:c.color===old.color?now.color:c.color};
    next={...next,codes:next.codes.map(move),
      revisions:next.revisions.map(r=>r.codeId===old.id?{...r,before:r.before&&move(r.before),after:move(r.after)}:r),
      alternativeBooks:next.alternativeBooks?.filter(x=>x.name!==b.name).map(x=>x.source===b.name?{...x,source:bookOf(source)}:x),
      views:next.views.map(v=>v.stream===streamKey(old)?{...v,stream:streamKey(now),codeId:now.id}:v),
      observations:next.observations.map(o=>({...o,streamReviews:o.streamReviews?.map(r=>r.stream===streamKey(old)?{...r,stream:reviewKey(now)}:r)}))};
  }
  return next;
}

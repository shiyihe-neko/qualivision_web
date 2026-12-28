import {uid,type Study,type Code,type Evidence,type Assignment,type Outcome,type Revision,type VersionMark} from './model';
import {bookOf,streamKey} from './codeGroups';
import {entries,normalizeRelations} from './clipRelations';
import {codedIds} from './recordingEvidence';
import {allowsText,linkIds,textSource} from './sourceEvidence';
import {reviseStreams,streamStatus} from './streamReviews';

type Candidate={id:string;clipId:string;group?:string;kind:Code['kind'];rank?:number};
// Keep manual choices across searches. Take at most one source from each clip
// and group, preferring the primary among the matching rows.
export function selectMatchingClips(all:Candidate[],rows:Candidate[],selection:string[],kind?:Code['kind']){
  const picked=new Set(selection),groups=new Set<string>(),clips=new Set<string>();
  function add(c:Candidate){
    if(c.group)groups.add(c.group);
    clips.add(c.clipId);
    picked.add(c.id);
    kind=c.kind;
  }
  for(const c of all)if(picked.has(c.id))add(c);
  for(const c of [...rows].sort((a,b)=>(a.rank??0)-(b.rank??0))){
    if(kind&&c.kind!==kind||clips.has(c.clipId)||c.group&&groups.has(c.group))continue;
    add(c);
  }
  return [...picked];
}

export function mergePreview(s:Study,from:Code,to:Code){
  if(from.id===to.id||bookOf(from)!==bookOf(to)||[from,to].some(c=>c.archived||c.deletedAt||c.synthesizedFrom))
    throw Error('Choose two different active codes in this codebook.');
  const tasks=new Map(s.observations.map(o=>[o.id,o]));
  const recordings=new Map(s.sessions.map(session=>[session.id,session.recordings]));
  const uses=entries(s).filter(m=>m.code.id===from.id||m.code.id===to.id);
  const source=uses.filter(m=>m.code.id===from.id);
  const people=new Set(source.map(m=>tasks.get(m.clip.observationId)!.participantId));
  const issues=new Set<string>();
  let excerpts=0;
  for(const m of s.materials??[])for(const a of m.annotations??[])if(a.codeId===from.id){
    excerpts++;people.add(m.participantId);
    if(!allowsText(to,m))issues.add('Enable '+textSource(m)+' on “'+to.label+'” first.');
  }
  const saved=[...s.codingPlans?.flatMap(p=>p.edits.flatMap(e=>e.marks))??[],...s.streamPairs?.flatMap(p=>p.tasks.flatMap(t=>t.marks.flat()))??[]];
  const savedUses=saved.filter(m=>m.tag.codeId===from.id||m.tag.alternative?.codeId===from.id);
  for(const m of savedUses){
    const o=tasks.get(m.clip.observationId);
    if(o)people.add(o.participantId);
  }
  if(source.length||savedUses.length){
    if(to.textOnly)issues.add('The destination needs to accept video or audio.');
    if(from.kind!==to.kind)issues.add('Points and duration clips need different codes. Choose a matching type to preserve timing.');
  }
  if(savedUses.length&&streamKey(from)!==streamKey(to))issues.add('Saved coding uses this code. Choose a destination in the same codebook.');
  const clipKey=({clip,tag}:typeof uses[number])=>{
    const rs=recordings.get(tasks.get(clip.observationId)!.sessionId)??[];
    const ids=codedIds(rs,clip);
    return JSON.stringify([clip.observationId,clip.start,clip.end,ids.length?ids:clip.id,tag.relation?.id]);
  };
  const destinations=new Map(uses.filter(m=>m.code.id===to.id).map(m=>[clipKey(m),m]));
  const duplicates=new Map<string,string>(),clipMoves=new Map<string,string>(),ranks=new Map<string,number>();
  const protectedMarks=new Set(s.codingPlans?.flatMap(p=>p.edits.map(e=>e.source)));
  const shared=new Set(s.assignments.filter(a=>a.codeId!==from.id).map(a=>a.evidenceId));
  const previews=new Map<string,Evidence['excerpt']>();
  for(const m of source){
    const hit=destinations.get(clipKey(m));
    if(!hit)continue;
    if(protectedMarks.has(m.tag.id)||protectedMarks.has(hit.tag.id)){
      issues.add('A matching clip has independent saved edits. Resolve those edits before merging.');continue;
    }
    if(m.clip.id!==hit.clip.id){
      const excerpt=previews.get(hit.clip.id)??hit.clip.excerpt;
      if(excerpt&&m.clip.excerpt&&JSON.stringify(excerpt)!==JSON.stringify(m.clip.excerpt)){
        issues.add('Two matching clips have different saved previews. Review them in Workspace first.');continue;
      }
      previews.set(hit.clip.id,excerpt??m.clip.excerpt);
      if(!shared.has(m.clip.id))clipMoves.set(m.clip.id,hit.clip.id);
    }
    duplicates.set(m.tag.id,hit.tag.id);
    if(hit.tag.relation&&m.tag.relation)ranks.set(hit.tag.id,Math.min(ranks.get(hit.tag.id)??hit.tag.relation.rank,m.tag.relation.rank));
  }
  const parents=new Map<string,string|undefined>(),summaries=new Map<string,string[]>();
  const byId=new Map(s.codes.map(c=>[c.id,c]));
  const path=new Set<string>();
  for(let p:Code|undefined=to;p&&!path.has(p.id);p=p.parentId?byId.get(p.parentId):undefined)path.add(p.id);
  for(const c of s.codes){
    if(c.parentId===from.id){
      // Lift the branch containing the destination before moving any siblings.
      const parentId=path.has(c.id)||streamKey(from)!==streamKey(to)||to.textOnly&&!c.textOnly?from.parentId:to.id;
      parents.set(c.id,parentId);
    }
    if(c.synthesizedFrom?.includes(from.id)){
      if(path.has(c.id))issues.add('Move the destination out of “'+c.label+'” first to avoid a circular parent.');
      summaries.set(c.id,[...new Set(c.synthesizedFrom.map(id=>id===from.id?to.id:id))]);
    }
  }
  const streams=new Set([from,...s.codes.filter(c=>parents.has(c.id))].filter(c=>!c.textOnly).map(streamKey));
  const reviews=s.observations.filter(o=>[...streams].some(k=>streamStatus(s,o,k)==='complete'&&s.codes.some(c=>c.id!==from.id&&!c.archived&&!c.textOnly&&!c.synthesizedFrom&&streamKey(c)===k))).length;
  return {source,excerpts,participants:people.size,duplicates,clipMoves,ranks,parents,summaries,reviews,saved:savedUses.length,issues:[...issues]};
}

export function mergeCodes(s:Study,fromId:string,toId:string):Study{
  const from=s.codes.find(c=>c.id===fromId),to=s.codes.find(c=>c.id===toId);
  if(!from||!to)throw Error('Choose two existing codes.');
  const plan=mergePreview(s,from,to);
  if(plan.issues.length)throw Error(plan.issues.join(' '));
  const {duplicates,clipMoves,ranks,parents,summaries}=plan;
  const at=new Date().toISOString(),revisions:Revision[]=[];
  const reason='Merged “'+from.label+'” into “'+to.label+'” · Clip marks '+plan.source.length+' · Text excerpts '+plan.excerpts+' · Duplicates combined '+duplicates.size;
  const codes=s.codes.map(c=>{
    if(c.id!==fromId&&!parents.has(c.id)&&!summaries.has(c.id))return c;
    const after={...c,version:c.version+1,...(c.id===fromId?{archived:true}:{}),
      ...(parents.has(c.id)?{parentId:parents.get(c.id)}:{}),...(summaries.has(c.id)?{synthesizedFrom:summaries.get(c.id)}:{})};
    revisions.push({id:uid('revision'),at,reason,codeId:c.id,before:c,after,...(c.id===fromId?{merge:{targetId:to.id,targetLabel:to.label}}:{})});
    return after;
  });
  const target={codeId:to.id,codeVersion:codes.find(c=>c.id===to.id)!.version};
  const recode=(a:Assignment)=>{
    const tag=a.codeId===fromId?{...a,...target}:a;
    const alt=tag.alternative?.codeId===fromId?target:tag.alternative;
    const relation=tag.relation&&ranks.has(tag.id)?{...tag.relation,rank:ranks.get(tag.id)!}:tag.relation;
    return {...tag,relation,alternative:alt?.codeId===tag.codeId?undefined:alt};
  };
  const assignments=s.assignments.filter(a=>!duplicates.has(a.id)).map(recode);
  const merged=new Map(s.evidence.map(e=>[e.id,e]));
  const tags=new Map(assignments.map(a=>[a.id,a]));
  const links=new Map<string,Set<string>>();
  for(const m of plan.source){
    const id=duplicates.get(m.tag.id);
    if(!id)continue;
    const dest=tags.get(id)!.evidenceId;
    if(dest===m.clip.id)continue;
    const existing=merged.get(dest)!;
    const memo=[...new Set([existing.memo,m.clip.memo].filter(Boolean))].join('\n');
    const materials=[...new Set([...existing.linkedMaterialIds??[],...m.clip.linkedMaterialIds??[]])];
    merged.set(dest,{...existing,memo,excerpt:existing.excerpt??m.clip.excerpt,linkedMaterialIds:materials.length?materials:undefined});
    if(!links.has(m.clip.id))links.set(m.clip.id,new Set());
    links.get(m.clip.id)!.add(dest);
  }
  const evidence=[...merged.values()].filter(e=>!clipMoves.has(e.id));
  const remap=(o:Outcome)=>({...o,evidenceIds:[...new Set(o.evidenceIds.flatMap(id=>{
    const targets=links.get(id)??[];
    return clipMoves.has(id)?[...targets]:[id,...targets];
  }))]});
  const observations=links.size?s.observations.map(o=>({...o,outcome:o.outcome&&remap(o.outcome),
    cameraOutcomes:o.cameraOutcomes&&Object.fromEntries(Object.entries(o.cameraOutcomes).map(([k,v])=>[k,remap(v)])),
    additionalSubmissions:o.additionalSubmissions?.map(v=>({...v,value:remap(v.value)}))})):s.observations;
  const materials=s.materials?.map(m=>({...m,annotations:m.annotations?.map(a=>{
    const ids=linkIds(a);
    const annotation=a.codeId===fromId?{...a,...target}:a;
    if(!ids.some(id=>duplicates.has(id)))return annotation;
    return {...annotation,assignmentId:undefined,assignmentIds:[...new Set(ids.map(id=>duplicates.get(id)??id))]};
  })}));
  const views=s.views.map(v=>({...v,...(v.codeId===fromId?{codeId:to.id,stream:v.stream===streamKey(from)?streamKey(to):v.stream}:{}),
    readings:v.readings?.map(([k,id]):[string,string]=>[k,duplicates.get(id)??id])}));
  const remapMark=(m:VersionMark)=>({...m,tag:recode(m.tag)});
  const codingPlans=s.codingPlans?.map(p=>({...p,edits:p.edits.map(e=>({...e,marks:e.marks.map(remapMark)}))}));
  const streamPairs=s.streamPairs?.map(p=>({...p,tasks:p.tasks.map(t=>({...t,marks:[t.marks[0].map(remapMark),t.marks[1].map(remapMark)] as typeof t.marks}))}));
  const next={...s,codes,assignments,evidence,observations,materials,views,codingPlans,streamPairs,revisions:[...s.revisions,...revisions]};
  return reviseStreams(s,ranks.size?normalizeRelations(next):next);
}

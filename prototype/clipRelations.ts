import {splitOverlap} from './clipSegments';
import {recordingNames,codedIds} from './recordingEvidence';
import {codingTargets} from './materials';
import {uid,type Assignment,type Study,type Code,type Evidence,type ClipRelation} from './model';
import {bookOf,colorChoices} from './codeGroups';
import {overlaps,editMark} from './clipEditing';
import {applyParent,distinctCodes} from './clipParents';
import {reviseStreams} from './streamReviews';

export type Entry={tag:Assignment;code:Code;clip:Evidence};
export function entries(s:Study){
  const codes=new Map(s.codes.map(c=>[c.id,c])),clips=new Map(s.evidence.map(e=>[e.id,e]));
  return s.assignments.flatMap(tag=>{
    const code=codes.get(tag.codeId),clip=clips.get(tag.evidenceId);
    return code&&clip?[{tag,code,clip}]:[];
  });
}
export function relations(s:Study,activeOnly=false){
  const map=new Map<string,Entry[]>();
  for(const x of entries(s)){
    const r=x.tag.relation;
    if(!r||activeOnly&&x.code.archived)continue;
    if(!map.has(r.id))map.set(r.id,[]);
    map.get(r.id)!.push(x);
  }
  for(const members of map.values())members.sort((a,b)=>a.tag.relation!.rank-b.tag.relation!.rank);
  return map;
}
export function codingAlternatives(s:Study,tasks:Set<string>,book:string,scopeIds:Set<string>){
  const groups=new Map<string,Entry[]>();
  for(const [id,members] of relations(s,true)){
    if(members[0].tag.relation?.kind!=='choice')continue;
    const choices=members.filter(({code,clip})=>!code.deletedAt&&tasks.has(clip.observationId)&&(!book||bookOf(code)===book));
    if(choices.length>1&&choices.some(m=>scopeIds.has(m.code.id)))groups.set(id,choices);
  }
  return groups;
}

export function nearby(s:Study,a:Assignment){
  const all=entries(s),first=all.find(x=>x.tag.id===a.id)!;
  const members=a.relation?relations(s).get(a.relation.id)!:[first];
  return [...members,...all.filter(x=>!x.code.archived&&!x.tag.relation&&x.tag.id!==a.id&&bookOf(x.code)===bookOf(first.code)
    &&members.some(m=>m.clip.id===x.clip.id||overlaps(m.clip,x.clip)))];
}
function log(s:Study,action:string,list:Entry[],groupId?:string):Study{
  if(!list.length)return s;
  const byTask=new Map<string,Entry[]>();
  for(const row of list){
    const id=row.clip.observationId;
    if(!byTask.has(id))byTask.set(id,[]);
    byTask.get(id)!.push(row);
  }
  const events=[...byTask].map(([task,rows])=>{
    const session=s.observations.find(o=>o.id===task)?.sessionId;
    const rs=s.sessions.find(r=>r.id===session)?.recordings??[];
    return {id:uid('event'),task,at:new Date().toISOString(),action,
      items:rows.map(({tag,code,clip})=>{
        const replacementId=action==='Replaced mark'?s.assignments.find(a=>a.id===tag.id)?.codeId:undefined;
        return {groupId:groupId??tag.relation?.id,assignmentId:tag.id,clipId:clip.id,codeId:code.id,label:code.label,
          replacementId,replacementLabel:replacementId?s.codes.find(c=>c.id===replacementId)?.label:undefined,
          start:clip.start,end:clip.end,source:recordingNames(rs,codedIds(rs,clip))||undefined};
      })};
  });
  return {...s,clipEvents:[...s.clipEvents??[],...events]};
}

// Older events do not have group IDs. Only classify explicit grouping actions.
export function clipActionKind(action:string){
  if(action==='Alternatives · primary first')return 'choice';
  if(action==='Kept together')return 'keep';
  return undefined;
}
export function normalizeRelations(s:Study):Study{
  const ranks=new Map<string,ClipRelation>();
  for(const list of relations(s).values()){
    const tasks=new Set(list.map(m=>m.clip.observationId));
    for(const task of tasks){
      const part=list.filter(m=>m.clip.observationId===task);
      if(part.length<2)continue;
      const id=task===list[0].clip.observationId?list[0].tag.relation!.id:uid('group');
      part.forEach(({tag},rank)=>ranks.set(tag.id,{...tag.relation!,id,rank}));
    }
  }
  return {...s,assignments:s.assignments.map(a=>a.relation?{...a,relation:ranks.get(a.id)}:a)};
}
export function recordRemovals(before:Study,next:Study){
  const now=new Map(next.assignments.map(a=>[a.id,a]));
  const old=entries(before);
  const removed=old.filter(({tag})=>!now.has(tag.id));
  const recoded=old.filter(({tag})=>now.has(tag.id)&&now.get(tag.id)?.codeId!==tag.codeId);
  return log(log(removed.length?normalizeRelations(next):next,'Deleted mark',removed),'Replaced mark',recoded);
}
// Reverting an edit restores the prior annotations, never an older copy of
// the event stream. Log the restored order if the group itself changed.
export function restoreCoding(current:Study,prior:Study){
  let next=recordRemovals(current,{...prior,clipEvents:current.clipEvents});
  const active=relations(current),restored=relations(prior);
  for(const [id,members] of active){
    if(!restored.has(id)&&members[0].tag.relation?.kind==='choice')next=log(next,'Removed alternative relationship',members,id);
  }
  for(const [id,members] of restored){
    if(members[0].tag.relation?.kind!=='choice')continue;
    const last=active.get(id);
    if(last?.length===members.length&&last.every((m,i)=>m.tag.id===members[i].tag.id))continue;
    next=log(next,'Alternatives · primary first',members,id);
  }
  return next;
}
export function groupClips(s:Study,ids:string[],kind:ClipRelation['kind'],primary=ids[0],allowSeparate=false):Study{
  const all=new Map(entries(s).map(x=>[x.tag.id,x]));
  const order=[primary,...ids.filter(id=>id!==primary)];
  const rows=order.map(id=>all.get(id)!);
  if(ids.length<2||!ids.includes(primary)||new Set(ids).size!==ids.length||rows.some(x=>!x||x.code.archived||
    x.clip.observationId!==rows[0].clip.observationId||bookOf(x.code)!==bookOf(rows[0].code)))throw Error('Select two or more active marks in this task and codebook.');
  const previous=new Set(rows.flatMap(x=>x.tag.relation?[x.tag.relation.id]:[]));
  if(!allowSeparate&&!previous.size&&!rows.every(x=>x===rows[0]||x.clip.id===rows[0].clip.id||overlaps(rows[0].clip,x.clip)))throw Error('Choose overlapping marks.');
  if(previous.size>1)throw Error('Remove the other relationship first.');
  const id=[...previous][0]??uid('group');
  const inactive=relations(s).get(id)?.filter(m=>m.code.archived)??[];
  order.push(...inactive.map(m=>m.tag.id));
  const assignments=s.assignments.map(a=>{
    const rank=order.indexOf(a.id);
    if(rank>=0)return {...a,relation:{id,kind,rank},primaryForClip:true};
    return a.relation?.id===id?{...a,relation:undefined}:a;
  });
  return log({...s,assignments},kind==='keep'?'Kept together':'Alternatives · primary first',rows,id);
}
export type AlternativeScope='entire'|'overlap';
export function setAlternatives(s:Study,ids:string[],primary:string,scope:AlternativeScope,allowSeparate=false){
  if(scope==='entire')return groupClips(s,ids,'choice',primary,allowSeparate);
  const selected=new Set(ids);
  const groups=new Set(s.assignments.flatMap(a=>selected.has(a.id)&&a.relation?[a.relation.id]:[]));
  if(s.assignments.some(a=>a.relation&&groups.has(a.relation.id)&&!selected.has(a.id)))
    throw Error('Include every mark in this group before splitting it.');
  const split=splitOverlap(s,ids);
  return groupClips(split,ids,'choice',primary);
}
export function unlink(s:Study,a:Assignment,one=false){
  if(!a.relation)return s;
  const members=relations(s).get(a.relation.id)!;
  const assignments=s.assignments.map(x=>x.relation?.id===a.relation!.id&&(!one||x.id===a.id)?{...x,relation:undefined}:x);
  return log(normalizeRelations({...s,assignments}),one?'Separated mark':a.relation.kind==='choice'?'Removed alternative relationship':'Removed group relationship',one?members.filter(m=>m.tag.id===a.id):members);
}
function duplicateClip(s:Study,clip:Evidence,id=uid('clip')){
  const copy={...clip,id};
  const link=(o:NonNullable<Study['observations'][number]['outcome']>)=>o.evidenceIds.includes(clip.id)?{...o,evidenceIds:[...o.evidenceIds,id]}:o;
  return {copy,study:{...s,evidence:[...s.evidence,copy],observations:s.observations.map(o=>o.id!==clip.observationId?o:
    {...o,outcome:o.outcome&&link(o.outcome),cameraOutcomes:o.cameraOutcomes&&Object.fromEntries(Object.entries(o.cameraOutcomes).map(([key,v])=>[key,link(v)])),additionalSubmissions:o.additionalSubmissions?.map(x=>({...x,value:link(x.value)}))})}};
}
export function retime(s:Study,a:Assignment,code:string,start:number,end:number|undefined,limit:number){
  const clip=s.evidence.find(e=>e.id===a.evidenceId)!;
  const book=bookOf(s.codes.find(c=>c.id===a.codeId)!);
  if(!s.codes.some(c=>c.id===code&&bookOf(c)===book))throw Error('Choose a code in this codebook.');
  if(start!==clip.start||end!==clip.end){
    const ids=new Set(s.codes.filter(c=>bookOf(c)===book).map(c=>c.id));
    const moves=(x:Assignment)=>x.evidenceId===clip.id&&(a.relation?x.id===a.id:ids.has(x.codeId));
    if(s.assignments.some(x=>x.evidenceId===clip.id&&!moves(x))){
      const {study,copy}=duplicateClip(s,clip);
      s={...study,assignments:study.assignments.map(x=>moves(x)?{...x,evidenceId:copy.id}:x)};
    }
  }
  return editMark(s,a.id,code,start,end,limit);
}
// Reuse an independent mark when the suggested interpretation already exists.
// Matching only the times would conflate different camera selections.
export function matchingOverlap(list:Entry[],source:Entry,code:Code,start:number,end?:number){
  const recordings=(clip:Evidence)=>JSON.stringify([...(clip.recordingIds??[])].sort());
  return list.find(m=>m.tag.id!==source.tag.id&&!m.tag.relation&&m.code.id===code.id&&
    m.clip.observationId===source.clip.observationId&&m.clip.start===start&&m.clip.end===end&&
    recordings(m.clip)===recordings(source.clip));
}
export function addReading(s:Study,a:Assignment,code:Code,start:number,end:number|undefined,limit:number,scope:AlternativeScope='entire'){
  const members=a.relation?relations(s,true).get(a.relation.id)!:entries(s).filter(x=>x.tag.id===a.id);
  if(code.textOnly)throw Error('Select a video code.');
  if(a.relation?.kind==='keep')throw Error('Remove the group relationship before adding alternatives.');
  if(members.some(m=>m.code.id===code.id&&m.clip.start===start&&m.clip.end===end))throw Error('This interpretation already exists.');
  const {study,copy}=duplicateClip(s,s.evidence.find(e=>e.id===a.evidenceId)!);
  copy.end=code.kind==='point'?undefined:copy.end??Math.min(copy.start+1,limit);
  const tag:Assignment={id:uid('assignment'),evidenceId:copy.id,codeId:code.id,codeVersion:code.version,primaryForClip:true};
  const next=editMark({...study,assignments:[...s.assignments,tag]},tag.id,code.id,start,end,limit);
  if(code.kind!==s.codes.find(c=>c.id===a.codeId)?.kind&&copy.recordingIds?.length){
    const o=s.observations.find(x=>x.id===copy.observationId)!;
    const rec=s.sessions.find(x=>x.id===o.sessionId)!.recordings;
    const e=next.evidence.find(x=>x.id===copy.id)!;
    e.mediaTimes=codingTargets(rec,copy.recordingIds,start,end);
  }
  return setAlternatives(next,[...members.map(x=>x.tag.id),tag.id],members[0].tag.id,scope,true);
}

// Older projects stored two labels on one assignment. Give each reading its own editable time.
export function expandLegacy(s:Study):Study{
  for(const a of s.assignments.filter(x=>x.alternative)){
    const alt=a.alternative!,clip=s.evidence.find(x=>x.id===a.evidenceId)!;
    const id='pair:'+a.id;
    const existing=entries(s).find(x=>x.code.id===alt.codeId&&x.code.variantOf?.id===a.codeId&&!x.tag.relation&&!x.tag.alternative&&
      x.clip.observationId===clip.observationId&&x.clip.start===clip.start&&x.clip.end===clip.end&&JSON.stringify(x.clip.recordingIds)===JSON.stringify(clip.recordingIds));
    const relation:ClipRelation={id,kind:'choice',rank:1};
    const assignments:Assignment[]=s.assignments.map(x=>x.id===a.id?{...x,alternative:undefined,relation:{...relation,rank:0}}:
      x===existing?.tag?{...x,relation,primaryForClip:true}:x);
    if(!existing){
      const result=duplicateClip(s,clip,'reading:'+a.id);
      s=result.study;
      assignments.push({...alt,id:'alternative:'+a.id,evidenceId:result.copy.id,relation,primaryForClip:true});
    }
    s={...s,assignments};
  }
  return s;
}
export function resolveReadings(s:Study,picks:[string,string][]=[]):Study{
  const selected=new Map(picks),omit=new Set<string>();
  for(const [id,list] of relations(s)){
    if(list[0].tag.relation?.kind!=='choice')continue;
    const active=list.filter(m=>!m.code.archived);
    const use=active.find(m=>m.tag.id===selected.get(id))??active[0];
    for(const m of list)if(m!==use)omit.add(m.tag.id);
  }
  if(!omit.size)return s;
  const assignments=s.assignments.filter(a=>!omit.has(a.id));
  const used=new Set(assignments.map(a=>a.evidenceId));
  return {...s,assignments,evidence:s.evidence.filter(e=>used.has(e.id))};
}
function parentMembers(s:Study,a:Assignment){
  const list=a.relation&&relations(s,true).get(a.relation.id);
  if(!list||!list.some(m=>m.tag.id===a.id)||new Set(list.map(m=>bookOf(m.code))).size!==1)
    throw Error('Group marks from one codebook first.');
  return list;
}
export function setClipParent(s:Study,a:Assignment,parentId:string){
  const list=parentMembers(s,a);
  const parent=s.codes.find(c=>c.id===parentId);
  if(!parent)throw Error('Choose a parent code.');
  const next=applyParent(s,distinctCodes(list),parent);
  return log(next,'Set parent · '+parent.label,list);
}
// Combining preserves each source code and its hierarchy. Only explicit targets
// get a separate alternative, with their own original recording/time coordinates.
export function combineCodes(s:Study,sourceIds:string[],name:string,targets:string[]=[],convertKept?:string){
  const ids=[...new Set(sourceIds)];
  const codes=ids.map(id=>s.codes.find(c=>c.id===id)!);
  if(ids.length<2||codes.some(c=>!c||c.archived||c.deletedAt||c.synthesizedFrom||bookOf(c)!==bookOf(codes[0])))
    throw Error('Choose at least two active codes from the same codebook.');
  const label=name.trim(),source=codes[0],book=bookOf(source);
  if(!label||s.codes.some(c=>bookOf(c)===book&&c.label.toLowerCase()===label.toLowerCase()))throw Error('Enter a unique parent name in this codebook.');
  const all=new Map(entries(s).map(m=>[m.tag.id,m]));
  const groups=relations(s);
  const anchors=targets.map(id=>all.get(id)!);
  if(anchors.some(m=>!m||!ids.includes(m.code.id)||m.code.textOnly||m.tag.alternative))
    throw Error('Choose a clip marked with one of these codes.');
  if(new Set(anchors.map(m=>m.clip.id)).size!==anchors.length)throw Error('Choose one source per clip.');
  if(anchors.some(m=>m.code.kind!==anchors[0].code.kind))throw Error('Choose either points or duration clips for this parent.');
  const code:Code={id:uid('code'),book,label,definition:'',version:1,archived:false,
    kind:anchors[0]?.code.kind??(codes.some(c=>c.kind==='interval')?'interval':'point'),
    synthesizedFrom:ids,color:'#397B73',
    ...(codes.every(c=>c.textOnly)?{textOnly:true}:{})};
  code.color=colorChoices(s.codes,code)[0]??code.color;
  const reason='Combined '+codes.map(c=>c.label).join(' + ')+(anchors.length?' · Added as an alternative to '+anchors.length+' clip'+(anchors.length===1?'':'s'):' · No clips changed');
  const next=reviseStreams(s,{...s,codes:[...s.codes,code],revisions:[...s.revisions,{id:uid('revision'),codeId:code.id,at:new Date().toISOString(),reason,before:null,after:code}]});
  if(!anchors.length)return next;
  const updated=new Map<string,Assignment>(),added:Entry[]=[],changes:Entry[][]=[];
  for(const anchor of anchors){
    const {tag,clip}=anchor,rel=tag.relation;
    if(updated.has(tag.id))throw Error('Choose one source per group.');
    if(rel?.kind==='keep'&&rel.id!==convertKept)throw Error('Confirm the switch to alternatives first.');
    const members=rel?groups.get(rel.id)!:[anchor];
    const ordered=rel?.kind==='keep'?[anchor,...members.filter(m=>m.tag.id!==tag.id)]:members;
    const id=rel?.id??uid('group');
    ordered.forEach(({tag:t},rank)=>updated.set(t.id,{...t,primaryForClip:true,relation:{id,kind:'choice',rank}}));
    const copy:Evidence={id:uid('clip'),observationId:clip.observationId,start:clip.start,end:clip.end,
      recordingIds:clip.recordingIds?.slice(),mediaTimes:clip.mediaTimes?.map(t=>({...t})),memo:''};
    const reading={code,clip:copy,tag:{id:uid('assignment'),codeId:code.id,codeVersion:code.version,evidenceId:copy.id,
      primaryForClip:true,relation:{id,kind:'choice' as const,rank:ordered.length}}};
    added.push(reading);
    changes.push([...ordered.filter(m=>!m.code.archived),reading]);
  }
  const events=changes.flatMap(list=>log({...next,clipEvents:[]},'Alternatives · primary first',list,list.at(-1)!.tag.relation!.id).clipEvents??[]);
  return {...next,assignments:[...s.assignments.map(a=>updated.get(a.id)??a),...added.map(m=>m.tag)],
    evidence:[...s.evidence,...added.map(m=>m.clip)],clipEvents:[...s.clipEvents??[],...events]};
}

export function synthesize(s:Study,a:Assignment,name:string,anchorId?:string,convertKept=false){
  const list=parentMembers(s,a);
  if(anchorId&&!list.some(m=>m.tag.id===anchorId))throw Error('Select a clip in this group.');
  const next=combineCodes(s,list.map(m=>m.code.id),name,anchorId?[anchorId]:[],convertKept?a.relation?.id:undefined);
  return log(next,'Created parent · '+name.trim(),list);
}

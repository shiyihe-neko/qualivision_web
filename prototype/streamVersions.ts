import {clipPairs} from './clipChoices';
import {resolveReadings} from './clipRelations';
import {type Study,type StreamPair,type VersionMark,type Evidence,type VersionTask,uid} from './model';
import {codingTargets} from './materials';
import {streamKey} from './codeGroups';
import {streamStatus} from './streamReviews';

const source=(e:Evidence)=>JSON.stringify([...(e.recordingIds??[])].sort());
export function taskMarks(study:Study,observationId:string,stream:string){
  const codes=new Set(study.codes.filter(c=>!c.textOnly&&!c.archived&&streamKey(c)===stream).map(c=>c.id));
  const clips=new Map(study.evidence.filter(e=>e.observationId===observationId).map(e=>[e.id,e]));
  return study.assignments.flatMap(tag=>{
    const clip=clips.get(tag.evidenceId);
    return clip&&codes.has(tag.codeId)?[{tag,clip}]:[];
  }).sort((a,b)=>a.clip.start-b.clip.start);
}

// Only actual time intersections suggest a second reading. Pixel packing, zoom
// and unrelated recording sets must never change a saved interpretation.
export function initialB(study:Study,marks:VersionMark[]){
  const selected=new Set<string>();
  const ends=new Map<string,number>(),points=new Map<string,number>(),variants=new Set(study.codes.filter(c=>c.variantOf).map(c=>c.id));
  for(const {tag,clip} of marks){
    const key=source(clip);
    if(variants.has(tag.codeId)||clip.start<(ends.get(key)??-1)||points.get(key)===clip.start)selected.add(tag.id);
    else if(clip.end===undefined)points.set(key,clip.start);
    else ends.set(key,clip.end);
  }
  return selected;
}
function uncovered(mark:VersionMark,mask:Evidence[]):VersionMark[]{
  const {clip,tag}=mark;
  if(clip.end===undefined)return mask.some(m=>m.end===undefined?m.start===clip.start:m.start<=clip.start&&clip.start<m.end)?[]:[mark];
  const ranges:[number,number][]=[];
  let at=clip.start;
  for(const m of mask){
    if(m.end===undefined||m.end<=at||m.start>=clip.end)continue;
    if(m.start>at)ranges.push([at,m.start]);
    at=Math.max(at,m.end);
  }
  if(at<clip.end)ranges.push([at,clip.end]);
  return ranges.map(([start,end])=>{
    if(start===clip.start&&end===clip.end)return mark;
    const id=JSON.stringify([clip.id,start,end]);
    const mediaTimes=clip.mediaTimes?.map(t=>({...t,start:t.start+start-clip.start,end:t.start+end-clip.start}));
    return {clip:{...clip,id,start,end,mediaTimes},tag:{...tag,id:JSON.stringify([tag.id,start,end]),evidenceId:id}};
  });
}

export function splitVersions(marks:VersionMark[],chosen:Set<string>,fill:boolean):VersionTask['marks']{
  const a=marks.filter(m=>!chosen.has(m.tag.id)),b=marks.filter(m=>chosen.has(m.tag.id));
  if(!fill)return [a,b];
  return [a,fillVersion(a,b)];
}

export function fillVersion(a:VersionMark[],b:VersionMark[]){
  const masks=new Map<string,Evidence[]>();
  for(const {clip} of b){
    const key=source(clip);
    if(!masks.has(key))masks.set(key,[]);
    masks.get(key)!.push(clip);
  }
  masks.forEach(m=>m.sort((x,y)=>x.start-y.start));
  return [...b,...structuredClone(a.flatMap(m=>uncovered(m,masks.get(source(m.clip))??[])))].sort((x,y)=>x.clip.start-y.clip.start);
}

export function savePair(s:Study,stream:string,labels:[string,string],task:VersionTask,existing?:string,replace=false,kind?:'coders'){
  const pairs=s.streamPairs??[];
  const pair=pairs.find(p=>p.id===existing&&p.stream===stream);
  if(existing&&!pair)throw Error('Choose a saved pair.');
  if(!replace&&pair?.tasks.some(t=>t.observationId===task.observationId))throw Error('This task already has a snapshot. Choose new labels to save another pair.');
  const names=labels.map(n=>n.trim().toLowerCase());
  if(!pair&&(!names[0]||!names[1]||names[0]===names[1]||pairs.some(p=>p.stream===stream&&p.labels.some(n=>names.includes(n.toLowerCase())))))
    throw Error('Choose two distinct, unused labels for this codebook.');
  const saved:StreamPair={stream,kind:pair?.kind??kind,id:pair?.id??uid('versions'),labels:pair?.labels??[labels[0].trim(),labels[1].trim()],
    tasks:[...(pair?.tasks??[]).filter(t=>t.observationId!==task.observationId),structuredClone(task)]};
  return {study:{...s,streamPairs:[...pairs.filter(p=>p!==pair),saved]},saved};
}
export const versionKey=(pair:StreamPair,side:number)=>pair.id+':'+side;
export function versionOptions(s:Study){
  return [...clipPairs(s),...s.streamPairs??[]].flatMap(pair=>pair.labels.map((label,side)=>({pair,side,key:versionKey(pair,side),label:pair.stream+' · '+(pair.kind==='coders'?'Coder · ':'')+label})));
}

// A projection for chart, table, query and clip inspection. The working study
// is never replaced. Independent coder tracks never borrow working marks.
export function versionStudy(s:Study,pair:StreamPair,side:number,swapped:ReadonlySet<string>=new Set()):Study{
  const tasks=new Map(pair.tasks.map(t=>[t.observationId,t]));
  const codes=s.codes.filter(c=>!c.textOnly&&streamKey(c)===pair.stream);
  const primary=new Set(codes.filter(c=>pair.kind==='clips'?!c.archived:!c.variantOf).map(c=>c.id));
  const evidence=new Map<string,Evidence>();
  const originals=new Map(s.evidence.map(e=>[e.id,e]));
  // Tasks outside a saved pair retain one default reading per choice group.
  const assignments=pair.kind==='coders'?[]:resolveReadings(s).assignments.filter(a=>{
    const e=originals.get(a.evidenceId)!;
    if(tasks.has(e.observationId)||!primary.has(a.codeId))return false;
    evidence.set(e.id,e);return true;
  });
  for(const task of tasks.values())for(const {clip,tag} of task.marks[swapped.has(task.observationId)?1-side:side]){
    evidence.set(clip.id,clip);assignments.push(tag);
  }
  const used=new Set(assignments.map(a=>a.codeId));
  const projected:Study={...s,codes:codes.map(c=>({...c,variantOf:undefined,archived:c.archived&&!used.has(c.id)})),assignments,evidence:[...evidence.values()]};
  const versions=projected.codes.filter(c=>!c.archived).map(c=>({id:c.id,version:c.version})).sort((a,b)=>a.id.localeCompare(b.id));
  projected.observations=s.observations.map(o=>{
    const task=tasks.get(o.id);
    const complete=task?task.reviewed:pair.kind!=='coders'&&streamStatus(s,o,pair.stream)==='complete';
    return {...o,reviewed:complete,streamReviews:[{stream:pair.stream,complete,versions}]};
  });
  return projected;
}

// Called on the detached preview of a file replacement or removal.
export function detachRecordingVersions(s:Study,ids:Set<string>,recordingId:string){
  let affected=0,changed=0;
  const detach=(marks:VersionMark[],taskId:string)=>{
    const o=s.observations.find(o=>o.id===taskId);
    const sources=s.sessions.find(x=>x.id===o?.sessionId)?.recordings.map(r=>r.id)??[];
    return marks.flatMap(({clip,tag})=>{
      const views=clip.recordingIds??sources;
      if(!views.includes(recordingId))return [{clip,tag}];
      const rest=views.filter(v=>v!==recordingId);
      return rest.length?[{tag,clip:{...clip,recordingIds:rest,mediaTimes:clip.mediaTimes?.filter(m=>m.recordingId!==recordingId)}}]:[];
    });
  };
  const detachedSources=new Set(s.evidence.filter(e=>ids.has(e.observationId)&&
    (e.recordingIds??s.sessions.find(ss=>ss.id===s.observations.find(o=>o.id===e.observationId)?.sessionId)?.recordings.map(r=>r.id))
      ?.every(id=>id===recordingId)).map(e=>e.id));
  const detachedTags=new Set(s.assignments.filter(a=>detachedSources.has(a.evidenceId)).map(a=>a.id));
  for(const p of s.codingPlans??[]){
    p.edits=p.edits.filter(edit=>{
      if(!ids.has(edit.observationId))return true;
      const updated=detach(edit.marks,edit.observationId);
      const lost=edit.source&&detachedTags.has(edit.source);
      if(lost)delete edit.source;
      if(lost||updated.length!==edit.marks.length||updated.some((m,i)=>m.clip!==edit.marks[i].clip))changed++;
      edit.marks=updated;
      return !!updated.length||!!edit.source;
    });
  }
  for(const pair of s.streamPairs??[])for(const task of pair.tasks){
    if(!ids.has(task.observationId))continue;
    task.marks=[detach(task.marks[0],task.observationId),detach(task.marks[1],task.observationId)];
    task.reviewed=false;affected++;
  }
  if(s.streamPairs)s.streamPairs=s.streamPairs.map(p=>({...p,tasks:p.tasks.filter(t=>t.marks.some(m=>m.length))})).filter(p=>p.tasks.length);
  return (changed?' Coding version edits affected by removing this recording: '+changed+'.':'')+(affected?' Saved version pairs affected: '+affected+'. Their clips lose this recording. Empty pairs are removed and remaining pairs need review.':'');
}

export function startVersions(marks:VersionMark[],duplicate:boolean):VersionTask['marks'] {
  return [structuredClone(marks),duplicate?structuredClone(marks):[]];
}

// Ignore database IDs when comparing independently edited copies.
export function markSignature({clip,tag}:VersionMark){
  return JSON.stringify([tag.codeId,tag.codeVersion,clip.start,clip.end,source(clip)]);
}
// A different label on the same span is distinct from a span only one person marked.
export function compareMarks([left,right]:VersionTask['marks']){
  const byRange=new Map<string,[VersionMark[],VersionMark[]]>();
  for(const [side,marks] of [left,right].entries())for(const m of marks){
    const key=JSON.stringify([m.clip.start,m.clip.end,source(m.clip)]);
    if(!byRange.has(key))byRange.set(key,[[],[]]);
    byRange.get(key)![side].push(m);
  }
  const same=[new Set<string>(),new Set<string>()];
  const differences:{clip:Evidence;marks:[VersionMark[],VersionMark[]]}[]=[];
  for(const [a,b] of byRange.values()){
    const remaining=b.slice();
    const unmatched=a.filter(m=>{
      const i=remaining.findIndex(other=>markSignature(other)===markSignature(m));
      if(i===-1)return true;
      same[0].add(m.tag.id);
      same[1].add(remaining.splice(i,1)[0].tag.id);
      return false;
    });
    if(unmatched.length||remaining.length)differences.push({clip:(a[0]??b[0]).clip,marks:[unmatched,remaining]});
  }
  differences.sort((a,b)=>a.clip.start-b.clip.start);
  return {same,differences};
}
export function writeVersionMark(study:Study,observationId:string,stream:string,marks:VersionMark[],
  input:{id?:string;codeId:string;start:number;end?:number;recordingIds:string[]}):VersionMark[]{
  const o=study.observations.find(x=>x.id===observationId);
  const code=study.codes.find(c=>c.id===input.codeId&&!c.textOnly&&!c.archived&&streamKey(c)===stream);
  const before=input.id?marks.find(m=>m.tag.id===input.id):undefined;
  const session=study.sessions.find(s=>s.id===o?.sessionId);
  if(!o||!code||!session||(input.id&&!before))throw Error('Choose an active code in this codebook.');
  const {start,recordingIds}=input,end=code.kind==='point'?undefined:input.end;
  if(!Number.isFinite(start)||start<o.start||start>=o.end||
     (code.kind==='interval'&&(end===undefined||!Number.isFinite(end)||end<=start||end>o.end)))
    throw Error('Choose a time inside the task. An interval must end after it starts.');
  const mediaTimes=recordingIds.length?codingTargets(session.recordings,recordingIds,start,end):undefined;
  const id=uid('clip');
  const next={clip:{...before?.clip,id,observationId,memo:before?.clip.memo??'',start,end,recordingIds,mediaTimes},
    tag:{id:uid('assignment'),codeId:code.id,codeVersion:before?.tag.codeId===code.id?before.tag.codeVersion:code.version,evidenceId:id}};
  const rest=marks.filter(m=>m!==before);
  if(rest.some(m=>markSignature(m)===markSignature(next)))throw Error('This version already has that mark.');
  return [...rest,next].sort((a,b)=>a.clip.start-b.clip.start);
}

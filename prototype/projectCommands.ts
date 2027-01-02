import {isStudy,type Study} from './model';
import {upgradeProject} from './projectHistory';
import {reviseStreams} from './streamReviews';
import {preserveFrozenReports} from './reportVersions';

export type CommandActor={kind:'local'|'user'|'ai'|'system';id:string};
export type FieldPath=(string|{id:string;key:string})[];
export type FieldChange={path:FieldPath;before?:unknown;after?:unknown;beforeIndex?:number;afterIndex?:number};
export type ProjectOperation={version:1;id:string;at:string;baseRevision?:string;actor:CommandActor;
  origin:'human'|'sheet'|'import'|'ai'|'undo'|'redo';label:string;reason?:string;originRunId?:string;
  compensates?:string;undoable:boolean;changes:FieldChange[];areas:string[];sourceRevisions:string[]};
export type CommandMeta={id?:string;actor:CommandActor;origin?:ProjectOperation['origin'];label?:string;reason?:string;originRunId?:string;compensates?:string};
const reserved=new Set(['__proto__','prototype','constructor']);
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
export function equalCommandValue(a:unknown,b:unknown):boolean{
  if(Object.is(a,b))return true;
  if(Array.isArray(a)||Array.isArray(b))return Array.isArray(a)&&Array.isArray(b)&&a.length===b.length&&a.every((x,i)=>equalCommandValue(x,b[i]));
  if(!object(a)||!object(b))return false;
  const keys=new Set([...Object.keys(a),...Object.keys(b)]);
  return [...keys].every(k=>equalCommandValue(a[k],b[k]));
}
const appendOnly=new Set(['operations','sourceVersions','revisions','clipEvents','aiReviews','aiProposals','reportVersions']);
const supported=new Set(['evidenceInspections','assignments','evidence','datasets','materials','transcripts','observations','workspaceNotes','sessions',
  'participants','codes','books','alternativeBooks','codingPlans','editingPlan','streamPairs','clusterSets','views','analysisResults','report',
  'title','subtitle','taskAliases','assignmentDraft','assignmentTemplate']);
const title=(areas:string[])=>areas.includes('assignments')?'Change coding':areas.includes('evidence')?'Edit clips':
  areas.includes('reportVersions')?'Freeze report version':
  areas.includes('datasets')?'Edit measures':areas.includes('transcripts')||areas.includes('materials')?'Edit source':
  areas.includes('codes')?'Edit codebook':areas.includes('workspaceNotes')?'Edit notes':areas.some(a=>a==='report'||a==='analysisResults')?'Update report':'Update project';

function changesBetween(before:Study,after:Study){
  const changes:FieldChange[]=[];
  const add=(path:FieldPath,a:unknown,b:unknown,beforeIndex?:number,afterIndex?:number)=>changes.push({path,before:structuredClone(a),after:structuredClone(b),beforeIndex,afterIndex});
  function walk(a:unknown,b:unknown,path:FieldPath,key='id'){
    if(equalCommandValue(a,b))return;
    if(path.length===1&&appendOnly.has(String(path[0]))||path[0]==='datasets'&&path.at(-1)==='edits'||path[0]==='assignments'&&path.at(-1)==='reviewLog')return;
    if(object(a)&&object(b)){
      for(const field of new Set([...Object.keys(a),...Object.keys(b)])){
        if(reserved.has(field))throw Error('Unsupported field in project edit.');
        walk(a[field],b[field],[...path,field],field==='rows'&&typeof a.key==='string'&&a.key===b.key?a.key:'id');
      }return;
    }
    if(Array.isArray(a)&&Array.isArray(b)){
      const indexed=(xs:unknown[])=>xs.every(x=>object(x)&&['string','number'].includes(typeof x[key]))&&new Set(xs.map(x=>String((x as Record<string,unknown>)[key]))).size===xs.length;
      if(indexed(a)&&indexed(b)){
        const map=(xs:unknown[])=>new Map(xs.map((x,i)=>[String((x as Record<string,unknown>)[key]),{value:x,index:i}]));
        const left=map(a),right=map(b),common=[...left.keys()].filter(id=>right.has(id));
        if(!equalCommandValue(common,[...right.keys()].filter(id=>left.has(id)))){add(path,a,b);return}
        for(const id of new Set([...left.keys(),...right.keys()])){
          const l=left.get(id),r=right.get(id),next=[...path,{id,key}];
          if(!l||!r)add(next,l?.value,r?.value,l?.index,r?.index);else walk(l.value,r.value,next);
        }return;
      }
    }
    add(path,a,b);
  }
  walk(before,after,[]);return changes;
}

// No snapshots are restored over the live project. Only the fields actually
// changed by the transaction are inverted, after checking their current value.
export function commitProjectCommand(before:Study,candidate:Study,meta:CommandMeta){
  if(before.id!==candidate.id)throw Error('An edit cannot change the project identity.');
  preserveFrozenReports(before,candidate);
  const prior=upgradeProject(before);
  let normalized=upgradeProject(candidate);
  // Legacy module Undo can supply an old code snapshot. Restore its meaning as
  // a NEW definition version, never recycle a number used by earlier coding.
  const reversals=normalized.codes.flatMap(code=>{
    const old=prior.codes.find(c=>c.id===code.id)??prior.revisions.filter(r=>r.codeId===code.id).map(r=>r.after).sort((a,b)=>b.version-a.version)[0];
    const semantic=old&&['definition','kind','textOnly','textSources','parentId','synthesizedFrom','variantOf','alternativeOf'].some(key=>!equalCommandValue(old[key as keyof typeof old],code[key as keyof typeof code]));
    return old&&(code.version<old.version||semantic&&code.version===old.version)?[{before:old,after:{...code,version:old.version+1}}]:[];
  });
  if(reversals.length){
    const versions=new Map(reversals.map(r=>[r.after.id,r.after]));
    normalized=reviseStreams(prior,{...normalized,codes:normalized.codes.map(c=>versions.get(c.id)??c),revisions:[...normalized.revisions,
      ...reversals.map(r=>({id:'revision:'+crypto.randomUUID(),codeId:r.after.id,at:new Date().toISOString(),reason:meta.reason??'Restore earlier definition',...r}))]});
  }
  const union=<T extends {id:string}>(a:T[]|undefined,b:T[]|undefined)=>{
    if(a===undefined&&b===undefined)return undefined;
    const rows=new Map((a??[]).map(v=>[v.id,v]));
    for(const row of b??[])if(!rows.has(row.id))rows.set(row.id,row);
    return [...rows.values()];
  };
  const versions=union(prior.sourceVersions,normalized.sourceVersions)??[];
  const next={...normalized,sourceVersions:versions,operations:prior.operations,
    assignments:normalized.assignments.map(a=>{
      const old=prior.assignments.find(x=>x.id===a.id)?.reviewLog;
      return old?.length?{...a,reviewLog:[...new Map([...old,...a.reviewLog??[]].map(r=>[JSON.stringify(r),r])).values()]}:a;
    }),
    revisions:union(prior.revisions,normalized.revisions)!,clipEvents:union(prior.clipEvents,normalized.clipEvents),
    aiReviews:prior.aiReviews===undefined&&normalized.aiReviews===undefined?undefined:[...new Map([...prior.aiReviews??[],...normalized.aiReviews??[]].map(v=>[JSON.stringify(v),v])).values()],
    aiProposals:union(prior.aiProposals,normalized.aiProposals),
    datasets:normalized.datasets.map(d=>({...d,edits:union(prior.datasets.find(x=>x.id===d.id)?.edits,d.edits)}))};
  const changes=changesBetween(prior,next);
  const sources=versions.map(v=>v.id).filter(id=>!prior.sourceVersions?.some(v=>v.id===id));
  const audits=[...appendOnly].filter(k=>k!=='operations'&&!equalCommandValue(prior[k as keyof Study],next[k as keyof Study]));
  if(next.assignments.some(a=>!equalCommandValue(a.reviewLog,prior.assignments.find(x=>x.id===a.id)?.reviewLog)))audits.push('assignments');
  if(next.datasets.some(d=>!equalCommandValue(d.edits,prior.datasets.find(x=>x.id===d.id)?.edits)))audits.push('datasets');
  if(!changes.length&&!sources.length&&!audits.length)return {study:prior,operation:undefined};
  const areas=[...new Set([...changes.map(c=>String(c.path[0])),...audits])];
  const correction=normalized.datasets.flatMap(d=>d.edits??[]).findLast(e=>!prior.datasets.some(d=>d.edits?.some(old=>old.id===e.id)));
  const proposal=normalized.aiProposals?.findLast(e=>!prior.aiProposals?.some(p=>p.id===e.id));
  const operation:ProjectOperation={version:1,id:meta.id??'operation:'+crypto.randomUUID(),at:new Date().toISOString(),
    baseRevision:prior.operations?.at(-1)?.id,actor:meta.actor,origin:meta.origin??(proposal&&!['accepted','edited','rejected'].includes(proposal.event)?'ai':audits.includes('aiReviews')&&!['accepted','edited','declined','draft-saved'].includes(next.aiReviews?.at(-1)?.decision??'')?'ai':'human'),label:meta.label??(proposal?['accepted','edited'].includes(proposal.event)?'Review AI proposal':'AI proposal · '+proposal.event:title(areas)),
    reason:meta.reason??correction?.reason,originRunId:meta.originRunId??proposal?.run,compensates:meta.compensates,
    undoable:changes.length>0&&changes.every(c=>supported.has(String(c.path[0]))),changes,areas,sourceRevisions:sources};
  const study={...next,operations:[...prior.operations??[],operation]};
  if(!isStudy(study))throw Error('This edit would break project links. No changes were applied.');
  return {study,operation};
}
function locate(root:Study,path:FieldPath){
  let current:unknown=root;
  for(const part of path.slice(0,-1)){
    if(typeof part==='string')current=object(current)?current[part]:undefined;
    else current=Array.isArray(current)?current.find(x=>object(x)&&String(x[part.key])===part.id):undefined;
  }
  const last=path.at(-1)!;
  if(typeof last==='string'){
    if(!object(current))throw Error('A referenced record was removed. Review the current project before undoing.');
    return {value:current[last],write:(v:unknown)=>{if(v===undefined)delete (current as Record<string,unknown>)[last];else (current as Record<string,unknown>)[last]=structuredClone(v)}};
  }
  if(!Array.isArray(current))throw Error('A referenced table was removed. Review the current project before undoing.');
  const list=current,index=list.findIndex(x=>object(x)&&String(x[last.key])===last.id);
  return {value:list[index],write:(v:unknown,position?:number)=>{
    if(v===undefined){if(index>=0)list.splice(index,1)}
    else if(index>=0)list[index]=structuredClone(v);
    else list.splice(Math.min(position??list.length,list.length),0,structuredClone(v));
  }};
}
export function compensateProjectCommand(study:Study,id:string,meta:CommandMeta,origin:'undo'|'redo'='undo'){
  const operation=study.operations?.find(o=>o.id===id);
  if(!operation?.undoable)throw Error('Use the module history or a project version for this change.');
  if(study.operations?.some(o=>o.compensates===id))throw Error('This operation was already reversed.');
  const next=structuredClone(study);
  for(const change of operation.changes){
    const target=locate(next,change.path);
    if(!equalCommandValue(target.value,change.after))throw Error('A changed field was edited again. Your newer work was kept; review it before undoing.');
    target.write(change.before,change.beforeIndex);
  }
  // Append-only histories stay intact, including source revisions and manual
  // correction records. The inverse itself is another auditable transaction.
  return commitProjectCommand(study,next,{...meta,origin,compensates:id,label:operation.label,reason:origin==='undo'?'Undo '+operation.label:'Redo '+operation.label});
}
export function sameCommandState(candidate:Study,current:Study){
  if(candidate===current)return true;
  const {operations:a,...before}=upgradeProject(candidate),{operations:b,...after}=upgradeProject(current);
  return equalCommandValue(before,after);
}
export function validOperations(study:Study){
  const rows=study.operations;if(rows===undefined)return true;
  if(!Array.isArray(rows)||new Set(rows.map(o=>o?.id)).size!==rows.length)return false;
  const seen=new Set<string>();
  for(const o of rows){
    if(!o||o.version!==1||typeof o.id!=='string'||!Number.isFinite(Date.parse(o.at))||typeof o.label!=='string'||typeof o.undoable!=='boolean'||
      !o.actor||!['local','user','ai','system'].includes(o.actor.kind)||typeof o.actor.id!=='string'||
      !['human','sheet','import','ai','undo','redo'].includes(o.origin)||o.baseRevision!==undefined&&!seen.has(o.baseRevision)||
      o.compensates!==undefined&&!seen.has(o.compensates)||!Array.isArray(o.areas)||o.areas.some(a=>typeof a!=='string')||
      !Array.isArray(o.sourceRevisions)||o.sourceRevisions.some(id=>!study.sourceVersions?.some(v=>v.id===id))||
      !Array.isArray(o.changes)||o.changes.some(c=>!c||!Array.isArray(c.path)||!c.path.length||
        (o.undoable&&!supported.has(String(c.path[0])))||c.path.some(p=>typeof p==='string'?reserved.has(p):!p||typeof p.id!=='string'||typeof p.key!=='string'||reserved.has(p.key))))return false;
    seen.add(o.id);
  }
  return true;
}

import type {Evidence,Material,MaterialAnnotation,Recording,Study} from './model';
import {parseTimedText,type TextCue} from './transcriptFormat';
import {legacyIdentity} from './identityRegistry';

export type SourceVersion={id:string;sourceId:string;parent?:string;reason:'baseline'|'edit'|'replace';offset?:number;
  path:string;fileKey?:string;kind:string;duration?:number;text?:string;cues?:TextCue[]};
export type SourceAnchor={sourceId:string;revision:string;timeBasis:'source'|'session'|'text';
  cueId?:string;from?:number;to?:number;quote?:string;start?:number;end?:number;review?:'required';
  previous?:Omit<SourceAnchor,'previous'>[]};
type SourceItem=Material|Recording;
export const sourceId=(item:SourceItem)=>item.sourceId??legacyIdentity('source',item.id);
export const currentSource=(s:Study,item:SourceItem)=>s.sourceVersions?.find(v=>v.id===item.sourceRevision&&v.sourceId===sourceId(item));
export function originalSource(study:Study,item:SourceItem){
  let current=currentSource(study,item);const seen=new Set<string>();
  while(current?.reason==='edit'&&current.parent&&!seen.has(current.id)){
    seen.add(current.id);current=study.sourceVersions?.find(v=>v.id===current!.parent&&v.sourceId===sourceId(item));
  }
  return current;
}
export const cueIdentity=(item:Material,id:string)=>legacyIdentity('cue',sourceId(item),id);
const allClips=(s:Study)=>[...s.evidence,...s.codingPlans?.flatMap(p=>p.edits.flatMap(e=>e.marks.map(m=>m.clip)))??[],
  ...s.streamPairs?.flatMap(p=>p.tasks.flatMap(t=>t.marks.flatMap(ms=>ms.map(m=>m.clip))))??[]];
export function sourceCues(study:Study,m:Material):TextCue[]{
  return m.transcriptSessionId?study.transcripts.filter(t=>t.sessionId===m.transcriptSessionId&&t.recordingId===m.recordingId).map(t=>({...t})):
    parseTimedText(m.text??'').map((c,i)=>({...c,id:m.cueIds?.[i]??c.id}));
}
// Change token only, never a security/content-identity claim. Matching still
// compares full text/timestamps, not this checksum. Stable across repeated reads.
function changeToken(text:string){
  let a=2166136261,b=5381;
  for(let i=0;i<text.length;i++){a=Math.imul(a^text.charCodeAt(i),16777619);b=Math.imul(b,33)^text.charCodeAt(i)}
  return (a>>>0).toString(16)+(b>>>0).toString(16)+'-'+text.length;
}
const versionFor=(s:Study,item:SourceItem,reason:SourceVersion['reason'],id:string):SourceVersion=>{
  const m=item as Material;
  return {id,sourceId:sourceId(item),reason,path:item.path||item.label,fileKey:item.fileKey,kind:m.kind??'video',
    duration:item.duration,...('offset' in item?{offset:item.offset}:{}),...(m.kind==='text'?{text:m.text,cues:sourceCues(s,m)}:{})};
};
export function annotationAnchor(s:Study,m:Material,a:MaterialAnnotation):SourceAnchor|undefined{
  if(!m.sourceRevision)return undefined;
  return {sourceId:sourceId(m),revision:m.sourceRevision,timeBasis:a.cueId?'source':'text',cueId:a.cueId,
    from:a.from,to:a.to,quote:a.quote,start:a.start,end:a.end};
}

// Metadata-only, deterministic and idempotent migration. The caller's legacy
// object is untouched, so project history can retain the exact pre-upgrade copy.
export function upgradeSources(study:Study):Study{
  const next=structuredClone(study),versions=next.sourceVersions??=[];
  const attach=(item:SourceItem)=>{
    item.sourceId=sourceId(item);
    item.sourceRevision??=legacyIdentity('source-revision',item.sourceId,'0');
    if(!versions.some(v=>v.id===item.sourceRevision))versions.push(versionFor(next,item,'baseline',item.sourceRevision));
  };
  for(const session of next.sessions)for(const r of session.recordings){
    r.sourceId??=legacyIdentity('source','recording',session.id,r.id);attach(r);
  }
  for(const m of next.materials??[]){
    const recording=m.role==='primary'?next.sessions.find(s=>s.id===m.sessionId)?.recordings.find(r=>r.id===m.id):undefined;
    if(recording){m.sourceId=recording.sourceId;m.sourceRevision=recording.sourceRevision;continue}
    if(m.kind==='text'&&!m.transcriptSessionId){
      const raw=parseTimedText(m.text??'');
      if(raw.length){
        m.cueIds??=raw.map(c=>c.id);
      }
    }
    attach(m);
    for(const a of m.annotations??[])a.anchor??=annotationAnchor(next,m,a);
    const version=currentSource(next,m)!;
    const raw=sourceCues(next,m);
    if(m.kind==='text'&&(version.text!==m.text||JSON.stringify(version.cues)!==JSON.stringify(raw))){
      // External edits retain their prior revision in the Sheet. Do not treat
      // an unchanged positional cue number as proof of unchanged content.
      const id=legacyIdentity('source-revision',sourceId(m),version.id,changeToken(JSON.stringify([m.text,raw])));
      if(!m.transcriptSessionId)m.cueIds=replacementCueIds(version.cues??[],parseTimedText(m.text??''),m,id);
      for(const a of m.annotations??[])if(a.anchor)a.anchor=retain(a.anchor);
      m.sourceRevision=id;
      if(!versions.some(v=>v.id===id))versions.push({...versionFor(next,m,'replace',id),parent:version.id});
    }
  }
  // Session transcript materials can be virtual in legacy projects. Materialize
  // metadata only when first edited/annotated; Transcript IDs already persist.
  for(const e of allClips(next)){
    const session=next.sessions.find(s=>s.id===next.observations.find(o=>o.id===e.observationId)?.sessionId);
    e.sourceAnchors??=session?.recordings.filter(r=>!e.recordingIds||e.recordingIds.includes(r.id)).map(r=>({
      sourceId:sourceId(r),revision:r.sourceRevision!,timeBasis:'session',start:e.start,end:e.end}));
    e.sourceAnchors=e.sourceAnchors?.map(a=>{
      if(a.review||a.start===e.start&&a.end===e.end)return a;
      const {previous,...prior}=a;return {...a,start:e.start,end:e.end,previous:[...previous??[],prior]};
    });
  }
  return JSON.stringify(next)===JSON.stringify(study)?study:next;
}

export function nextSourceRevision(study:Study,item:SourceItem){
  const prefix=legacyIdentity('source-revision',sourceId(item));
  let n=1;
  while(study.sourceVersions?.some(v=>v.id===prefix+':'+n))n++;
  // Random suffix prevents two offline writers from minting the same revision.
  return prefix+':'+n+':'+crypto.randomUUID();
}
export function appendSourceVersion(study:Study,item:SourceItem,reason:'edit'|'replace',previous:string|undefined){
  const id=nextSourceRevision(study,item);
  item.sourceId=sourceId(item);item.sourceRevision=id;
  (study.sourceVersions??=[]).push({...versionFor(study,item,reason,id),parent:previous});
  return id;
}
const retain=(anchor:SourceAnchor):SourceAnchor=>({...anchor,review:'required'});

// Match only a unique exact passage (text AND original timestamps). Index or
// subtitle numbering is never enough to move an old quote to a new passage.
export function replacementCueIds(old:TextCue[],incoming:TextCue[],m:Material,revision:string){
  const signature=(c:TextCue)=>JSON.stringify([c.start,c.end,c.text]);
  const index=(xs:TextCue[])=>{const map=new Map<string,TextCue[]>();for(const c of xs){const key=signature(c);map.set(key,[...map.get(key)??[],c])}return map};
  const before=index(old),after=index(incoming);
  return incoming.map((c,i)=>{
    const key=signature(c),matches=before.get(key)??[];
    return matches.length===1&&after.get(key)!.length===1?matches[0].id:cueIdentity(m,revision+':'+i);
  });
}
export function replaceTextSource(study:Study,material:Material,label:string,text:string,reason:'edit'|'replace'='replace'):Study{
  const next=upgradeSources(study),s=next===study?structuredClone(next):next;
  // Virtual session transcripts become persistent file entries on replacement.
  let m=s.materials?.find(m=>m.id===material.id);
  if(!m){(s.materials??=[]).push({...material});return replaceTextSource(s,material,label,text,reason)}
  const previous=m.sourceRevision!,old=sourceCues(s,m),incoming=parseTimedText(text);
  const token=nextSourceRevision(s,m);
  const cueIds=replacementCueIds(old,incoming,m,token);
  if(m.transcriptSessionId)s.transcripts=s.transcripts.filter(t=>t.sessionId!==m!.transcriptSessionId||t.recordingId!==m!.recordingId);
  Object.assign(m,{...(reason==='replace'?{label,path:label,src:'',fileKey:undefined}:{}),text,cueIds:incoming.length?cueIds:undefined,
    passageTimes:undefined,transcriptSessionId:undefined,...(reason==='replace'?{transcriptOrigin:'uploaded'}:{})});
  appendSourceVersion(s,m,reason,previous);
  for(const a of m.annotations??[]){
    const unchanged=a.cueId?cueIds.includes(a.cueId):text===material.text;
    a.anchor=unchanged?{...a.anchor!,revision:m.sourceRevision!,review:undefined}:retain(a.anchor!);
  }
  return s;
}

export function recordTextEdit(before:Study,after:Study,material:Material):Study{
  // The editor has deliberately corrected one known passage and maintained its
  // offsets. Preserve that cue ID, retain the old text revision, and bind the
  // corrected excerpts to the new revision without clearing clip links.
  const base=upgradeSources(before.materials?.some(m=>m.id===material.id)?before:{...before,materials:[...before.materials??[],material]}),next=structuredClone(after);
  next.sourceVersions=structuredClone(base.sourceVersions);
  const old=base.materials?.find(m=>m.id===material.id);
  if(!next.materials?.some(m=>m.id===material.id))(next.materials??=[]).push(structuredClone(material));
  const m=next.materials?.find(m=>m.id===material.id);
  if(!m||!old)return after;
  m.sourceId=old.sourceId;m.sourceRevision=old.sourceRevision;m.cueIds=old.cueIds;
  if(m.cueIds)for(const a of m.annotations??[]){
    const original=(material.annotations??[]).find(x=>x.id===a.id);
    const raw=parseTimedText(material.text??'').findIndex(c=>c.id===a.cueId);
    if(raw>=0)a.cueId=m.cueIds[raw];
    a.anchor=old.annotations?.find(x=>x.id===a.id)?.anchor??original?.anchor;
  }
  appendSourceVersion(next,m,'edit',old.sourceRevision);
  for(const a of m.annotations??[]){
    // Unresolved references to an earlier replacement must stay unresolved.
    if(a.anchor?.review==='required')continue;
    const anchor=annotationAnchor(next,m,a)!;
    const {previous,...prior}=a.anchor??anchor;
    a.anchor={...anchor,previous:a.anchor?[...previous??[],prior]:undefined};
  }
  return next;
}

export function flagRecordingReferences(s:Study,recording:Recording,oldRevision:string){
  const id=sourceId(recording);
  for(const e of allClips(s))if(e.sourceAnchors?.some(a=>a.sourceId===id))
    e.sourceAnchors=e.sourceAnchors.map(a=>a.sourceId===id&&a.revision===oldRevision?retain(a):a);
  for(const m of s.materials??[])if(m.recordingId===recording.id||m.scopeRecordingId===recording.id){
    m.recordingAnchor={sourceId:id,revision:oldRevision,timeBasis:'source',review:'required'};
  }
  for(const n of s.workspaceNotes??[])if(n.recordingIds?.includes(recording.id))
    n.sourceAnchors=[...n.sourceAnchors?.filter(a=>a.sourceId!==id)??[],{sourceId:id,revision:oldRevision,timeBasis:'session',start:n.start,end:n.end,review:'required'}];
}
export const sourceNeedsReview=(m:Material)=>!!(m.recordingAnchor?.review||m.annotations?.some(a=>a.anchor?.review));
export function sourceReviewCount(study:Study,recording:Recording){
  return new Set(allClips(study).filter(e=>e.sourceAnchors?.some(a=>a.sourceId===sourceId(recording)&&a.review)).map(e=>e.id)).size+
    (study.materials??[]).filter(m=>m.recordingAnchor?.sourceId===sourceId(recording)&&m.recordingAnchor.review).length+
    (study.workspaceNotes??[]).filter(n=>n.sourceAnchors?.some(a=>a.sourceId===sourceId(recording)&&a.review)).length;
}
export function anchorIsCurrent(s:Study,m:Material,a:MaterialAnnotation){
  return !a.anchor||!a.anchor.review&&a.anchor.revision===m.sourceRevision;
}

export function confirmRecordingSource(study:Study,recordingId:string,expected:string):Study{
  const next=structuredClone(study),r=next.sessions.flatMap(s=>s.recordings).find(r=>r.id===recordingId);
  if(!r||r.sourceRevision!==expected)throw Error('This source changed. Review it again.');
  const accept=(a:SourceAnchor)=>{
    const {previous,...prior}=a;
    return {...a,revision:expected,review:undefined,previous:[...previous??[],prior]};
  };
  for(const e of allClips(next))e.sourceAnchors=e.sourceAnchors?.map(a=>a.sourceId===r.sourceId&&a.review?accept(a):a);
  for(const m of next.materials??[])if(m.recordingAnchor&&m.recordingAnchor.sourceId===r.sourceId&&m.recordingAnchor.review)m.recordingAnchor=accept(m.recordingAnchor);
  for(const n of next.workspaceNotes??[])n.sourceAnchors=n.sourceAnchors?.map(a=>a.sourceId===r.sourceId&&a.review?accept(a):a);
  return next;
}
export function confirmMaterialReference(study:Study,materialId:string,annotationId:string,expected:string):Study{
  const next=structuredClone(study),m=next.materials?.find(m=>m.id===materialId),a=m?.annotations?.find(a=>a.id===annotationId);
  if(!m||m.kind==='text'||m.sourceRevision!==expected||!a?.anchor?.review)throw Error('This reference changed. Review its current source first.');
  const {previous,...prior}=a.anchor;
  a.anchor={...prior,revision:expected,review:undefined,previous:[...previous??[],prior]};
  return next;
}

export function validSources(study:Study){
  const vs=study.sourceVersions;
  if(vs!==undefined&&(!Array.isArray(vs)||new Set(vs.map(v=>v?.id)).size!==vs.length||vs.some(v=>!v||
    [v.id,v.sourceId,v.path,v.kind].some(x=>typeof x!=='string')||!v.id||!v.sourceId||!['baseline','edit','replace'].includes(v.reason)||
    v.duration!==undefined&&(!Number.isFinite(v.duration)||v.duration<0)||v.offset!==undefined&&!Number.isFinite(v.offset)||
    v.text!==undefined&&typeof v.text!=='string'||v.parent!==undefined&&!vs.some(p=>p.id===v.parent&&p.sourceId===v.sourceId)||
    v.cues!==undefined&&(!Array.isArray(v.cues)||new Set(v.cues.map(c=>c.id)).size!==v.cues.length||v.cues.some(c=>typeof c.id!=='string'||typeof c.text!=='string'||!Number.isFinite(c.start)||!Number.isFinite(c.end)||c.end<=c.start)))))return false;
  const byId=new Map(vs?.map(v=>[v.id,v])),done=new Set<string>();
  for(const version of vs??[]){
    const seen=new Set<string>();let current:SourceVersion|undefined=version;
    while(current&&!done.has(current.id)){if(seen.has(current.id))return false;seen.add(current.id);current=byId.get(current.parent!)}
    for(const id of seen)done.add(id);
  }
  const baseAnchor=(a:Omit<SourceAnchor,'previous'>)=>a&&typeof a.sourceId==='string'&&!!vs?.some(v=>v.sourceId===a.sourceId&&v.id===a.revision)&&
    ['source','session','text'].includes(a.timeBasis)&&(a.review===undefined||a.review==='required')&&
    [a.from,a.to,a.start,a.end].every(n=>n===undefined||Number.isFinite(n))&&(a.quote===undefined||typeof a.quote==='string');
  const anchor=(a:SourceAnchor)=>baseAnchor(a)&&(a.previous===undefined||Array.isArray(a.previous)&&a.previous.every(baseAnchor));
  const item=(m:SourceItem)=>m.sourceRevision===undefined&&m.sourceId===undefined||typeof m.sourceId==='string'&&!!vs?.some(v=>v.id===m.sourceRevision&&v.sourceId===m.sourceId);
  return study.sessions.every(s=>s.recordings.every(item))&&(study.materials??[]).every(m=>item(m)&&
    (m.cueIds===undefined||Array.isArray(m.cueIds)&&m.cueIds.every(c=>typeof c==='string')&&new Set(m.cueIds).size===m.cueIds.length)&&
    (!m.recordingAnchor||anchor(m.recordingAnchor))&&(m.annotations??[]).every(a=>!a.anchor||anchor(a.anchor)))&&
    study.evidence.every(e=>e.sourceAnchors===undefined||Array.isArray(e.sourceAnchors)&&e.sourceAnchors.every(anchor))&&
    (study.workspaceNotes??[]).every(n=>n.sourceAnchors===undefined||Array.isArray(n.sourceAnchors)&&n.sourceAnchors.every(anchor))&&
    (study.analysisResults??[]).every(a=>a.evidence?.sourceAnchors===undefined||Array.isArray(a.evidence.sourceAnchors)&&a.evidence.sourceAnchors.every(anchor));
}

import type {Study,Code,Observation} from './model';
import {streamKey} from './codeGroups';
import {entries,relations,expandLegacy} from './clipRelations';
import {restoreCodeAlternatives} from './alternatives';
import {reviseStreams,streamStatus} from './streamReviews';
import {textSource,excerptTime} from './sourceEvidence';
import {materialCues} from './materialContent';
import {codedIds,recordingNames,textRecordingId} from './recordingEvidence';
import {scopeCaption} from './scopes';
import {clipRange,timeLabel} from './clipEditing';
import {descendantIds} from './analysisData';

// Expand only explicitly saved choices before retiring legacy definition trials.
// Never infer a choice from matching names, ranges, or recording IDs.
export function independentCodes(input:Study):Study{
  const expanded=expandLegacy(restoreCodeAlternatives(input));
  // Keep both never changed analysis. Retire the old UI grouping on both
  // local load and JSON import, retaining the exact membership for provenance.
  const kept=expanded.assignments.flatMap(a=>a.relation?.kind==='keep'?
    [{assignmentId:a.id,groupId:a.relation.id,rank:a.relation.rank}]:[]);
  const s=kept.length?{...expanded,legacyKeptMarks:[...expanded.legacyKeptMarks??[],...kept],
    assignments:expanded.assignments.map(a=>{
      if(a.relation?.kind!=='keep')return a;
      const {relation,...independent}=a;
      return independent;
    })}:expanded;
  if(!s.codes.some(c=>c.variantOf))return s;
  const codes=s.codes.map(c=>{
    if(!c.variantOf)return c;
    const {variantOf,...independent}=c;
    return independent;
  });
  // Old review snapshots and revision records retain their original meaning.
  return reviseStreams(s,{...s,codes});
}

export type Usage={
  id:string;participant:string;task?:Observation;version?:number;role:'Independent'|'Primary'|'Alternative';
  source:string;location:string;range:string;note:string;start?:number;ids:string[];group?:string;peers?:string;primaryLabel?:string;
  clipId?:string;label:string;
};

export function codeUsage(study:Study,code:Code){
  const tasks=new Map(study.observations.map(o=>[o.id,o]));
  const sessions=new Map(study.sessions.map(s=>[s.id,s.recordings]));
  const groups=relations(study);
  const uses:Usage[]=[];
  const included=code.synthesizedFrom?descendantIds(study,code.id):new Set([code.id]);
  const seen=new Set<string>();
  for(const {tag,clip,code:c} of entries(study)){
    if(!included.has(c.id)||seen.has(clip.id))continue;
    const task=tasks.get(clip.observationId);
    if(!task)continue;
    seen.add(clip.id);
    const rs=sessions.get(task.sessionId)??[],ids=codedIds(rs,clip);
    const rel=tag.relation?.kind==='choice'?tag.relation:undefined,members=rel&&groups.get(rel.id);
    const primary=members?.find(m=>!m.code.archived);
    const role=!rel?'Independent':(primary?primary.tag.id===tag.id:rel.rank===0)?'Primary':'Alternative';
    uses.push({id:tag.id,label:c.label,clipId:clip.id,participant:task.participantId,task,version:tag.codeVersion,role,
      source:ids.length&&rs.filter(r=>ids.includes(r.id)).every(r=>r.kind==='audio')?'Audio':'Video',
      location:recordingNames(rs,ids)||'Recording unspecified',ids,start:clip.start,range:clipRange(clip),note:clip.memo,
      group:rel?.id,primaryLabel:rel?.kind==='choice'?primary?.code.label:undefined,
      peers:members?.filter(m=>m.tag.id!==tag.id&&!m.code.archived&&(role!=='Alternative'||m!==primary)).map(m=>m.code.label).join(', ')});
  }
  const bySession=new Map<string,Observation[]>();
  for(const o of study.observations){
    if(!bySession.has(o.sessionId))bySession.set(o.sessionId,[]);
    bySession.get(o.sessionId)!.push(o);
  }
  const labels=new Map(study.codes.map(c=>[c.id,c.label]));
  for(const m of study.materials??[]){
    const matches=m.annotations?.filter(a=>a.codeId&&included.has(a.codeId));
    if(!matches?.length)continue;
    const cues=new Map(materialCues(study,m).map(c=>[c.id,c]));
    const rs=sessions.get(m.sessionId??'')??[],rid=textRecordingId(m,rs),ids=rid?[rid]:[];
    for(const a of matches){
      const {start,end}=excerptTime(a,cues.get(a.cueId??''));
      const taskId=a.taskId??m.scopeObservationId;
      const task=taskId?tasks.get(taskId):start!==undefined&&m.context!=='independent'?
        bySession.get(m.sessionId??'')?.find(o=>start>=o.start&&start<o.end):undefined;
      uses.push({id:m.id+'/'+a.id,label:labels.get(a.codeId!)!,participant:m.participantId,task,version:a.codeVersion,
        role:'Independent',source:textSource(m),location:[m.label,recordingNames(rs,ids),!task&&scopeCaption(m)].filter(Boolean).join(' · '),
        ids,start:m.context==='independent'?undefined:start,range:start===undefined?'':timeLabel(start)+(end===undefined?'':'–'+timeLabel(end)),
        note:[a.quote,a.text].filter(Boolean).join(' · ')});
    }
  }
  return uses;
}

export function usageCounts(rows:Usage[]){
  const clips=rows.filter(r=>r.clipId).length;
  return {participants:new Set(rows.map(r=>r.participant)).size,clips,quotes:rows.length-clips,
    choices:new Set(rows.filter(r=>r.role==='Alternative'||r.role==='Primary').map(r=>r.group)).size};
}

export function reviewTasks(study:Study,code:Code,status:'complete'|'stale'){
  if(code.textOnly||code.synthesizedFrom)return [];
  const key=streamKey(code);
  return study.observations.filter(o=>streamStatus(study,o,key)===status);
}

export function groupUsage(rows:Usage[]){
  const people=new Map<string,Usage[]>();
  for(const row of rows){
    if(!people.has(row.participant))people.set(row.participant,[]);
    people.get(row.participant)!.push(row);
  }
  return [...people].sort(([a],[b])=>a.localeCompare(b,undefined,{numeric:true}));
}

// Propose editable fields only. A former parent may now be archived, moved,
// or a child of this code. Never revive that edge without checking it.
export function restoreDraft(study:Study,current:Code,snapshot:Code){
  if(current.id!==snapshot.id)throw Error('Select a version of this code.');
  const parent=study.codes.find(c=>c.id===snapshot.parentId);
  const allowed=!snapshot.parentId||parent&&!parent.archived&&!parent.synthesizedFrom&&
    (!parent.textOnly||current.textOnly)&&streamKey(parent)===streamKey(current)&&
    !descendantIds(study,current.id).has(parent.id);
  return {...current,label:snapshot.label,definition:snapshot.definition,color:snapshot.color,
    parentId:allowed?snapshot.parentId:current.parentId};
}

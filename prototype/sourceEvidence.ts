import {anchorIsCurrent} from './sourceVersions';
import {type Study,type Material,type MaterialAnnotation,type Observation,type Evidence,type Code,type Row,toCsv,uid} from './model';
import {selectedConditions} from './taskContext';
import {bookOf} from './codeGroups';
import {appliesTo,isInterview,materialScope,scopeCaption} from './scopes';
import {clipRange,timeLabel} from './clipEditing';
import {saveCodingNote} from './codingNotes';
import {followsTaskClock,materialCues,patchMaterial} from './materialContent';
import {matchesTags} from './materials';
import {codedIds,recordingNames,textRecordingId} from './recordingEvidence';

export function textSource(m:Material){
  if(isInterview(m))return 'Interview';
  return m.recordingId||m.transcriptSessionId||m.materialRole==='transcript'?'Transcript':'Other text';
}
export function dockSources(materials:Material[],o:Observation){
  const scripts:Material[]=[],interviews:Material[]=[],files:Material[]=[];
  for(const m of materials){
    if(m.role==='primary'||!appliesTo(m,o)||m.recordingId&&m.sessionId!==o.sessionId)continue;
    if(isInterview(m))interviews.push(m);
    else if(m.kind==='text'&&textSource(m)==='Transcript'){
      if(!m.sessionId||m.sessionId===o.sessionId)scripts.push(m);
    }else files.push(m);
  }
  return {scripts,interviews,files};
}
// Outcomes share the original material and its annotations. Interviews and transcripts
// already have their own reader, so only partition the remaining scoped files.
export function dockFileGroups(files:Material[],outcomeIds:ReadonlySet<string|undefined>){
  return {
    outcomes:files.filter(m=>m.kind==='text'&&outcomeIds.has(m.id)),
    references:files.filter(m=>!outcomeIds.has(m.id))
  };
}
// The picker lists each usable document once. Roles still govern coding and links.
export function readerFiles({scripts,interviews,files}:ReturnType<typeof dockSources>,outcomeIds:ReadonlySet<string|undefined>){
  const {outcomes,references}=dockFileGroups(files,outcomeIds);
  return [...scripts,...interviews,...outcomes,...references];
}
// Pick a document that can actually be read, never an empty recording slot.
export function preferredTranscript(scripts:Material[],recordingId?:string,requestedId?:string){
  const requested=scripts.find(m=>m.id===requestedId);
  if(requested)return requested;
  const matching=recordingId?scripts.filter(m=>m.recordingId===recordingId):[];
  // Prefer a synced script over an untimed upload for the same recording.
  return matching.find(m=>m.textMode==='timed'&&m.transcriptOrigin==='uploaded')??
    matching.find(m=>m.textMode==='timed')??matching.find(m=>m.transcriptOrigin==='uploaded')??matching[0]??
    scripts.find(m=>!m.recordingId)??scripts[0];
}
export type Source='Video'|'Audio'|ReturnType<typeof textSource>;
export type RecordItem={
  timing?:{start:number;end:number};
  id:string;source:Source;participant:string;code?:Code;version?:number;task?:Observation;
  scope:string;file:string;range:string;quote:string;memo:string;material?:Material;annotation?:MaterialAnnotation;
  clip?:Evidence;links?:string[];linkedTasks?:Observation[];stale?:boolean;recording:string;recordingIds:string[];sessionId?:string;
};
function recordingsFor(s:Study,sessionId?:string){
  return s.sessions.find(x=>x.id===sessionId)?.recordings??[];
}
export const textKinds=['Transcript','Interview','Other text'] as const;
export const allowsText=(c:Code,m:Material)=>!c.textSources||c.textSources.includes(textSource(m));
export function linkIds(a:MaterialAnnotation){
  return [...new Set(a.assignmentIds??(a.assignmentId?[a.assignmentId]:[]))];
}
export function excerptTime(a:MaterialAnnotation,cue?:{start:number;end:number}){
  if(!a.customTime&&cue)return {start:Math.max(0,cue.start),end:cue.end};
  return {start:a.start,end:a.end};
}
export function overlaps(start:number,end:number|undefined,from:number,to:number){
  return end===undefined?start>=from&&start<to:start<to&&end>from;
}
function eligible(s:Study,m:Material,a:MaterialAnnotation,o:Observation,clip:Evidence,codeId:string){
  if(!a.codeId||!a.quote||codeId!==a.codeId||clip.observationId!==o.id||
    !appliesTo(m,o)||a.taskId&&a.taskId!==o.id)return false;
  const rs=recordingsFor(s,o.sessionId),ids=codedIds(rs,clip);
  const recording=textRecordingId(m,rs);
  if(!ids.length||m.sessionId&&recording&&m.sessionId!==o.sessionId)return false;
  if(textSource(m)==='Transcript'&&!recording&&rs.length>1)return false;
  return !recording||ids.includes(recording);
}
function usesSessionTime(m:Material){
  return m.context!=='independent'||!!m.sessionId&&followsTaskClock(m,m.sessionId);
}
// Overlap suggests a link. An explicit link survives later changes to either time range.
export function clipOptions(s:Study,m:Material,a:MaterialAnnotation,o:Observation){
  const timed=textSource(m)==='Transcript'&&usesSessionTime(m)&&a.start!==undefined&&a.end!==undefined;
  const rs=recordingsFor(s,o.sessionId);
  const clips=new Map(s.evidence.filter(e=>e.observationId===o.id).map(e=>[e.id,e]));
  return s.assignments.flatMap(tag=>{
    const clip=clips.get(tag.evidenceId);
    if(!clip||!eligible(s,m,a,o,clip,tag.codeId))return [];
    return [{tag,clip,overlap:timed&&overlaps(clip.start,clip.end,a.start!,a.end!),
      recording:recordingNames(rs,codedIds(rs,clip)),range:clipRange(clip)}];
  }).sort((x,y)=>x.clip.start-y.clip.start);
}
export function videoMatches(s:Study,m:Material,a:MaterialAnnotation,o:Observation){
  const timed=textSource(m)==='Transcript'&&usesSessionTime(m)&&a.start!==undefined&&a.end!==undefined;
  return clipOptions(s,m,a,o).filter(x=>!timed||x.overlap);
}
// A debrief has its own clock. Only explicit choices connect it to task runs.
export function interviewTasks(s:Study,m:Material,a:MaterialAnnotation){
  return isInterview(m)?s.observations.filter(o=>appliesTo(m,o)&&(!a.taskId||o.id===a.taskId)):[];
}
export type NewClip={start:number;end?:number;recordingId:string;recordingIds?:string[]};
export function saveExcerptLinks(s:Study,m:Material,a:MaterialAnnotation,o?:Observation,create?:NewClip){
  const target=s.materials?.find(x=>x.id===m.id)??m;
  const items=target.annotations??[];
  const previous=items.find(n=>n.id===a.id);
  const code=s.codes.find(c=>c.id===a.codeId&&!c.archived&&!c.deletedAt&&!c.synthesizedFrom);
  if(a.codeId&&(!code||!allowsText(code,target)))throw Error('Choose a code available for this source.');
  if(!code&&!a.text.trim())throw Error('Choose a code or write a note.');
  if(a.customTime&&(!Number.isFinite(a.start)||!Number.isFinite(a.end)||a.start!<0||a.end!<=a.start!||
    a.taskId&&o&&(a.start!<o.start||a.end!>o.end)))throw Error('Check the excerpt start and end times.');
  const ids=code?linkIds(a):[];
  const prior=new Set(previous?.codeId===a.codeId&&previous?linkIds(previous):[]);
  const tasks=interviewTasks(s,target,a);
  const observationIds=[...new Set(a.observationIds)];
  if(observationIds.some(id=>!tasks.some(t=>t.id===id)))throw Error('Choose a task covered by this interview.');
  const available=isInterview(target)?(ids.length?tasks.flatMap(t=>clipOptions(s,target,a,t)):[]):o&&code?clipOptions(s,target,a,o):[];
  if(ids.some(id=>!prior.has(id)&&!available.some(x=>x.tag.id===id)))throw Error('Choose a matching clip in this task.');
  if(create){
    if(!o||!code||code.textOnly||!a.quote||!appliesTo(target,o)||a.taskId!==o.id||
      textSource(target)!=='Transcript'||target.context==='independent'||target.recordingId!==create.recordingId)
      throw Error('Choose a timed transcript for this recording.');
    const selected=create.recordingIds??[create.recordingId];
    if(!selected.includes(create.recordingId))throw Error('Select the transcript recording under Code on before creating this clip.');
    const rs=recordingsFor(s,o.sessionId);
    if(available.some(x=>x.clip.start===create.start&&x.clip.end===create.end&&
      codedIds(rs,x.clip).length===selected.length&&selected.every(id=>codedIds(rs,x.clip).includes(id))))
      throw Error('This clip already exists. Select it under Link clips.');
    s=saveCodingNote(s,o.id,{codeId:code.id,start:create.start,end:create.end,ids:[...selected],text:'',limit:o.end});
    ids.push(s.assignments.at(-1)!.id);
  }
  const saved={...a,observationIds:observationIds.length?observationIds:undefined,id:a.id||uid('annotation'),assignmentId:undefined,assignmentIds:ids.length?ids:undefined};
  return patchMaterial(s,target,{annotations:previous?items.map(n=>n.id===a.id?saved:n):[...items,saved]});
}
export type EvidenceScope={participantIds?:string[];taskNames?:string[];conditionNames?:string[];taskIds?:Set<string>;participant?:string;task?:string;condition?:string;tags?:string[];observationId?:string};
export function collectEvidence(s:Study,filter:EvidenceScope={}):RecordItem[]{
  const people=new Set(s.participants.filter(p=>(!filter.participantIds?.length||filter.participantIds.includes(p.id))&&(!filter.participant||p.id===filter.participant)&&matchesTags(p.tags,filter.tags??[])).map(p=>p.id));
  const conditions=new Set(selectedConditions(filter));
  const tasks=s.observations.filter(o=>(!filter.taskIds||filter.taskIds.has(o.id))&&people.has(o.participantId)&&(!filter.taskNames?.length||filter.taskNames.includes(o.task))&&(!filter.task||o.task===filter.task)&&(!conditions.size||conditions.has(o.condition))&&(!filter.observationId||o.id===filter.observationId));
  const byTask=new Map(tasks.map(o=>[o.id,o]));
  const codes=new Map(s.codes.filter(c=>!c.archived&&!c.deletedAt).map(c=>[c.id,c]));
  const clips=new Map(s.evidence.map(e=>[e.id,e]));
  const result:RecordItem[]=[];
  for(const tag of s.assignments){
    const clip=clips.get(tag.evidenceId),code=codes.get(tag.codeId);
    const task=clip&&byTask.get(clip.observationId);
    if(!clip||!task||!code)continue;
    const session=recordingsFor(s,task.sessionId);
    const ids=codedIds(session,clip);
    const recording=recordingNames(session,ids)||'Recording unspecified';
    const rs=session.filter(r=>ids.includes(r.id));
    result.push({id:tag.id,stale:clip.sourceAnchors?.some(a=>!!a.review),source:rs?.length&&rs.every(r=>r.kind==='audio')?'Audio':'Video',code,version:tag.codeVersion,participant:task.participantId,task,scope:'Task',file:recording,recording,recordingIds:ids,sessionId:task.sessionId,range:clipRange(clip),memo:clip.memo,quote:'',clip});
  }
  const video=new Map(result.map(r=>[r.id,r]));
  const tags=new Map(s.assignments.map(tag=>[tag.id,tag]));
  const observations=new Map(s.observations.map(o=>[o.id,o]));
  for(const m of s.materials??[]){
    if(m.kind!=='text'||!people.has(m.participantId)||!m.annotations?.length)continue;
    const source=textSource(m),scope=materialScope(m),shared=scope==='participant'||scope==='condition';
    const applicable=tasks.filter(o=>appliesTo(m,o));
    if(!applicable.length&&(filter.taskIds||!shared||filter.taskNames?.length||filter.task||filter.observationId||conditions.size))continue;
    const cues=materialCues(s,m);
    for(const a of m.annotations){
      const code=a.codeId?codes.get(a.codeId):undefined;
      if(a.codeId&&!code)continue;
      const cue=anchorIsCurrent(s,m,a)?cues.find(c=>c.id===a.cueId):undefined;
      const aligned=source==='Transcript'&&usesSessionTime(m);
      const {start,end}=excerptTime(a,cue);
      const relevant=applicable.filter(o=>(!a.taskId||a.taskId===o.id)&&(!aligned||start===undefined||overlaps(start,end,o.start,o.end)));
      if((a.taskId||!shared)&&!relevant.length)continue;
      const task=(!shared||a.taskId)&&relevant.length===1?relevant[0]:undefined;
      const requested=linkIds(a);
      const links=requested.filter(id=>{
        const mark=video.get(id);
        return mark?.task&&mark.clip&&mark.code&&relevant.some(o=>o.id===mark.task!.id)
          &&eligible(s,m,a,mark.task,mark.clip,mark.code.id);
      });
      const linkedTasks=source==='Interview'?relevant.filter(o=>a.observationIds?.includes(o.id)):[];
      // A link outside the visible filter is still valid.
      const stale=!anchorIsCurrent(s,m,a)||!!m.recordingAnchor?.review||requested.some(id=>{
        if(links.includes(id))return false;
        const tag=tags.get(id),clip=tag&&clips.get(tag.evidenceId),task=clip&&observations.get(clip.observationId);
        return !tag||!clip||!task||!eligible(s,m,a,task,clip,tag.codeId);
      });
      const rs=recordingsFor(s,m.sessionId);
      const rid=textRecordingId(m,rs);
      const range=start!==undefined?timeLabel(Math.max(0,start))+(end!==undefined?'–'+timeLabel(end):''):cue?timeLabel(cue.start)+'–'+timeLabel(cue.end):a.from!==undefined?'Chars '+(a.from+1)+'–'+a.to:'';
      const timing=anchorIsCurrent(s,m,a)&&!m.recordingAnchor?.review&&aligned&&m.sessionId&&followsTaskClock(m,m.sessionId)&&start!==undefined&&end!==undefined&&end>start&&
        (!a.cueId||cue||a.customTime)?{start,end}:undefined;
      result.push({id:m.id+'/'+a.id,source,timing,participant:m.participantId,task,scope:scopeCaption(m),code,version:a.codeVersion,quote:a.quote??'',memo:a.text,material:m,annotation:a,
        file:m.path.split(/[\\/]/).pop()||m.label,recording:rid?recordingNames(rs,[rid])||'Recording unavailable':source==='Transcript'?'No recording assigned':'',
        recordingIds:rid?[rid]:[],sessionId:m.sessionId,range,links,linkedTasks,stale});
    }
  }
  return result;
}
export function evidenceTotals(rows:RecordItem[]){
  const clips=new Set(rows.flatMap(r=>r.clip?[r.clip.id]:[]));
  const quotes=rows.filter(r=>r.annotation&&r.code);
  return {clips:clips.size,quotes:quotes.length,linked:quotes.filter(r=>r.links?.length).length,notes:rows.filter(r=>!r.code).length};
}
export function evidenceCSV(rows:RecordItem[],all:RecordItem[],scope?:string,roles?:Map<string,string>,groups?:Map<string,string[]>){
  const clips=new Map(all.filter(r=>r.clip).map(r=>[r.id,r]));
  const quotes=all.filter(r=>r.annotation&&r.links?.length);
  const data:Row[]=rows.map(r=>{
    const parents=(r.links??[]).flatMap(id=>clips.get(id)??[]);
    const children=r.clip?quotes.filter(q=>q.links!.includes(r.id)):[];
    const joined=(fn:(p:RecordItem)=>string|undefined)=>parents.map(fn).join(' | ');
    const fields:Row={...(groups?{comparison_group:groups.get(r.id)?.join(' | ')??''}:{}),...(scope?{analysis_scope:scope,clip_choice:roles?.get(r.id)??""}:{}),source:r.source,participant:r.participant,scope:r.scope,condition:r.task?.condition??r.material?.scopeCondition??'',task:r.task?.task??'',task_id:r.task?.id??'',
      codebook:r.code?bookOf(r.code):'',code:r.code?.label??'',code_id:r.code?.id??'',code_version:r.version??null,
      record_id:r.id,session_id:r.sessionId??'',recording_ids:r.recordingIds.join(' | '),material_id:r.material?.id??'',cue_id:r.annotation?.cueId??'',quote_from:r.annotation?.from??null,quote_to:r.annotation?.to??null,transcript_origin:r.material?.transcriptOrigin??'',clip_id:r.clip?.id??'',filename:r.file,recording:r.recording,position:r.range,quote:r.quote,note:r.memo,
      whole_task_ids:r.linkedTasks?.map(t=>t.id).join(' | ')??'',whole_tasks:r.linkedTasks?.map(t=>t.task).join(' | ')??'',
      linked_clip_id:joined(p=>p.clip?.id),linked_mark_id:joined(p=>p.id),linked_task:joined(p=>p.task?.task),linked_position:joined(p=>p.range),linked_recording:joined(p=>p.recording),linked_recording_ids:joined(p=>p.recordingIds.join(' + ')),
      linked_excerpt_recordings:children.map(q=>q.recording||q.scope).join(' | '),linked_excerpt_recording_ids:children.map(q=>q.recordingIds.join(' + ')).join(' | '),
      linked_excerpt_ids:children.map(q=>q.id).join(' | '),linked_excerpt_sources:children.map(q=>q.source).join(' | '),
      link_count:parents.length+children.length+(r.linkedTasks?.length??0),link_status:r.stale?'Check link':parents.length||children.length||r.linkedTasks?.length?'Linked':''};
    for(const [k,v] of Object.entries(fields))if(typeof v==='string'&&/^\s*[=+@-]/.test(v))fields[k]="'"+v;
    return fields;
  });
  return toCsv(data);
}

// Keep each source record once, even when several clips and excerpts form one group.
export function groupEvidence(rows:RecordItem[]){
  const clips=new Map(rows.filter(r=>r.clip).map(r=>[r.id,r]));
  const adjacent=new Map<RecordItem,RecordItem[]>();
  const connect=(a:RecordItem,b:RecordItem)=>{
    const edges=adjacent.get(a)??[];
    edges.push(b);adjacent.set(a,edges);
  };
  for(const row of rows)for(const id of row.links??[]){
    const clip=clips.get(id);
    if(clip){connect(clip,row);connect(row,clip)}
  }
  const seen=new Set<RecordItem>(),groups:RecordItem[][]=[];
  for(const row of rows){
    if(seen.has(row))continue;
    const group=[row];seen.add(row);
    for(const item of group)for(const next of adjacent.get(item)??[]){
      if(!seen.has(next)){seen.add(next);group.push(next)}
    }
    groups.push(group.sort((a,b)=>Number(!!b.clip)-Number(!!a.clip)||(a.clip?.start??0)-(b.clip?.start??0)));
  }
  return groups.sort(([a],[b])=>Number(adjacent.has(b))-Number(adjacent.has(a))||Number(!!a.clip)-Number(!!b.clip)||a.participant.localeCompare(b.participant)||(a.clip?.start??0)-(b.clip?.start??0));
}

// Quick linking from Evidence never edits a quote or either time range.
export function setExcerptClipLink(s:Study,materialId:string,annotationId:string,o:Observation,assignmentId:string,linked:boolean){
  const m=s.materials?.find(item=>item.id===materialId);
  const a=m?.annotations?.find(item=>item.id===annotationId);
  if(!m||!a||!clipOptions(s,m,a,o).some(x=>x.tag.id===assignmentId))
    throw Error('This mark is no longer available for this excerpt.');
  const ids=new Set(linkIds(a));
  if(linked)ids.add(assignmentId);else ids.delete(assignmentId);
  return saveExcerptLinks(s,m,{...a,assignmentIds:[...ids]},o);
}

// Scope by the recorded IDs, never by filename or the current coding selection.
export function evidenceForRecording(rows:RecordItem[],sessionId:string,recordingId:string){
  const belongs=(r:RecordItem)=>r.sessionId===sessionId&&r.recordingIds.includes(recordingId);
  const visible=new Set(rows.filter(r=>r.clip&&belongs(r)).map(r=>r.id));
  return rows.flatMap(row=>{
    if(row.clip)return visible.has(row.id)?[row]:[];
    const links=(row.links??[]).filter(id=>visible.has(id));
    // A shared interview can support a clip without becoming that recording's transcript.
    if(!belongs(row)&&(row.recordingIds.length||!links.length))return [];
    return [{...row,links}];
  });
}

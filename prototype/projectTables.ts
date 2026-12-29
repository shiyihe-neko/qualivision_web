import {participantMaterials} from './materials';
import {dockSources} from './sourceEvidence';
import {isShared} from './scopes';
import {outcomesFor,hasOutcome} from './workspaceData';
import {textFileLabel} from './recordingEvidence';
import {conditionName} from './taskContext';
import {workspaceLength} from './workspaceCuts';
import {progress} from './streamReviews';
import {repeatedTasks,repeatField} from './taskRepetitions';
import type {Recording,Row,Study} from './model';

export const groupName=(group?:string)=>group==='Ungrouped'?'':group?.trim()||'';
export {conditionName};
export type FileCheck=Set<string>|'error'|undefined;
export function recordingStatus(r:Recording,keys:FileCheck){
  if(r.fileKey){
    if(!keys)return 'Checking…';
    if(keys==='error')return 'Could not check';
    if(keys.has(r.fileKey))return 'Saved in this browser';
  }
  if(r.src)return /^\.?\/samples\//.test(r.src)?'Sample recording':'Linked source';
  return r.fileKey?'Missing in this browser':'No file attached';
}
export function orderedAttempts(study:Study){
  const compare=(a:string,b:string)=>a.localeCompare(b,'en',{numeric:true});
  return [...study.observations].sort((a,b)=>compare(a.participantId,b.participantId)||
    (a.order??Infinity)-(b.order??Infinity)||compare(a.condition,b.condition)||compare(a.task,b.task)||a.trial-b.trial);
}
export function projectRows(study:Study,active:string,keys:FileCheck,attempts=active==='observations'?orderedAttempts(study):[]):Row[]{
  if(active==='participants')return study.participants.map(p=>({
    participant_id:p.id,name:p.name,group:groupName(p.group),tags:p.tags?.join(', ')||''
  }));
  if(active==='observations'){
    const repeats=repeatedTasks(study.observations);
    const people=new Map(study.participants.map(p=>[p.id,p]));
    const sessions=new Map(study.sessions.map(s=>[s.id,s]));
    const files=new Map([...new Set(attempts.map(o=>o.participantId))].map(id=>[id,participantMaterials(study,id)]));
    return attempts.map(o=>{
    const sources=files.get(o.participantId)!;
    const recording=sessions.get(o.sessionId)?.recordings.map(r=>r.label).join(', ')??'';
    const transcript=dockSources(sources,o).scripts.map(textFileLabel).join(', ');
    const outcome=outcomesFor(study,o).filter(r=>!isShared(r.scope)&&hasOutcome(r.value)).map(r=>{
      const file=sources.find(s=>s.id===r.value?.materialId)?.label;
      return file&&r.label.endsWith(file)?r.label:[r.label,file||r.value?.colors.join(' ')||r.value?.note].filter(Boolean).join(' · ');
    }).join(' / ');
    const status=progress(study,o);
    const kept=workspaceLength(o);
    return {
    observation_id:o.id,participant_id:o.participantId,session_id:o.sessionId,
    condition_label:o.conditionLabel||'Condition',condition:conditionName(o.condition),task:o.task,...repeatField(repeats,o.id),
    execution_order:o.order??null,start_s:o.start,end_s:o.end,original_s:o.end-o.start,workspace_s:kept,excluded_s:+(o.end-o.start-kept).toFixed(6),coding_reviewed:status.complete,
    completed_codebooks:status.done.join(', '),pending_codebooks:status.remaining.join(', '),
    group:groupName(people.get(o.participantId)?.group),recording,transcript,outcome
    }});
  }
  if(active==='media')return study.sessions.flatMap(s=>{
    const records:(Recording|undefined)[]=s.recordings.length?s.recordings:[undefined];
    return records.map(r=>({session_id:s.id,participant_id:s.participantId,session:s.label,
      recording_id:r?.id??'',view:r?.label??'',source:r?.src||(r?.fileKey?'Browser storage':''),
      file_status:r?recordingStatus(r,keys):'No recording',offset_s:r?.offset??null,duration_s:s.duration,
      recording_duration_s:r?.duration??null}));
  });
  return study.datasets.find(d=>d.id===active)?.rows??[];
}

// Keep the on-screen order. Multiple condition memberships still refer to
// one participant/session, and sessions export one record per recording.
export function filteredProjectRows(study:Study,view:string,keys:FileCheck,matched:Set<string>){
  function selected<T extends {id:string}>(items:T[]){
    const index=new Map(items.map(item=>[item.id,item]));
    return [...matched].flatMap(id=>index.get(id)??[]);
  }
  if(view==='participants')return projectRows({...study,participants:selected(study.participants)},view,keys);
  if(view==='media')return projectRows({...study,sessions:selected(study.sessions)},view,keys);
  return projectRows(study,view,keys,selected(study.observations));
}

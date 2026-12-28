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
export function projectRows(study:Study,active:string,keys:FileCheck):Row[]{
  if(active==='participants')return study.participants.map(p=>({
    participant_id:p.id,name:p.name,group:groupName(p.group),tags:p.tags?.join(', ')||''
  }));
  if(active==='observations'){
    const repeats=repeatedTasks(study.observations);
    return orderedAttempts(study).map(o=>{
    const status=progress(study,o);
    const kept=workspaceLength(o);
    return {
    observation_id:o.id,participant_id:o.participantId,session_id:o.sessionId,
    condition_label:o.conditionLabel||'Condition',condition:conditionName(o.condition),task:o.task,...repeatField(repeats,o.id),
    execution_order:o.order??null,start_s:o.start,end_s:o.end,original_s:o.end-o.start,workspace_s:kept,excluded_s:+(o.end-o.start-kept).toFixed(6),coding_reviewed:status.complete,
    completed_codebooks:status.done.join(', '),pending_codebooks:status.remaining.join(', ')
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

import type {Study} from './model';
import {numericColumns} from './measureSchema';
import {missingTranscripts} from './transcriptionInventory';
export function projectReadiness(study:Study){
 const sessions=new Map(study.sessions.map(s=>[s.id,s])),people=new Set(study.participants.map(p=>p.id)),tasks=new Set(study.observations.map(o=>o.id));
 const timed=study.observations.filter(o=>o.end>o.start&&!o.awaitingMaterials),recorded=timed.filter(o=>sessions.get(o.sessionId)?.recordings.length);
 const tableKeys=study.datasets.map(d=>{const columns=numericColumns(d),known=d.grain==='participant'?people:tasks;return {id:d.id,name:d.name,grain:d.grain,columns:columns.length,
   missing:d.rows.filter(r=>columns.some(k=>r[k]===null||r[k]===undefined)).length,
   unmatched:d.rows.filter(r=>!known.has(String(r[d.key]))).length}});
 return {participants:study.participants.length,tasks:study.observations.length,timed:timed.length,recorded:recorded.length,
   withoutRecording:study.observations.filter(o=>!sessions.get(o.sessionId)?.recordings.length),
   withoutTime:study.observations.filter(o=>o.end<=o.start||o.awaitingMaterials),transcripts:missingTranscripts(study).length,
   sources:(study.materials??[]).length,tableKeys};
}

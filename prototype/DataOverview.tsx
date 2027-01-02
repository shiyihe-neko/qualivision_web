import React from 'react';
import type {Study} from './model';
import {participantLabel,taskLabel} from './model';
import {projectReadiness} from './projectReadiness';
export function ProjectReadiness({study,open,tables}:{study:Study;open:(id:string)=>void;tables:()=>void}){
 const r=projectReadiness(study);
 return <details className="qv-panel qx-method" style={{marginBottom:12,padding:14}}><summary>Project data overview · {r.participants} participants · {r.tasks} tasks · {r.tableKeys.length} {r.tableKeys.length===1?'table':'tables'}</summary>
   <p>{r.timed} timed tasks · {r.recorded} timed tasks with recording links · {r.sources} source documents. Recording links may still need reconnecting on this computer.</p>
   {!!r.transcripts&&<p>{r.transcripts} recordings have no linked transcript. Transcripts are optional; you can code directly from a recording.</p>}
   {!!r.withoutRecording.length&&<details><summary>{r.withoutRecording.length} tasks without recording links</summary>{r.withoutRecording.map(o=><p key={o.id}><button className="qv-text-button" onClick={()=>open(o.id)}>{participantLabel(study,o.participantId)} · {taskLabel(study,o.task)}</button></p>)}<small>These tasks may still have text or numerical data. Missing media does not mean they should be deleted.</small></details>}
   {!!r.withoutTime.length&&<p>{r.withoutTime.length} tasks have no usable time range. They can contribute imported measures; time-based analyses need a valid range.</p>}
   {r.tableKeys.map(d=><p key={d.id}>{d.name} · {d.grain==='participant'?'Participant':'Task'} rows · {d.columns} numeric columns{d.missing?' · '+d.missing+' rows have missing measures':''}{d.unmatched?' · '+d.unmatched+' unmatched IDs':''}</p>)}
   {!!r.tableKeys.length&&<button className="qv-text-button" onClick={tables}>Review tables &amp; column types</button>}
 </details>;
}

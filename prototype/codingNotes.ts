import {codingTargets} from './materials';
import {Study,uid} from './model';
import {coverTime} from './playlist';
import {addWorkspaceNote} from './workspaceData';

type Input={text:string;start:number;end?:number;ids:string[];limit:number;codeId?:string;clipId?:string;noteId?:string};
export function saveCodingNote(s:Study,observationId:string,input:Input):Study{
  const o=s.observations.find(x=>x.id===observationId);
  if(!o)throw Error('Select a task.');
  const {start,end,ids,limit,codeId,clipId,noteId}=input;
  const text=input.text.trim();
  if(clipId){
    const clip=s.evidence.find(e=>e.id===clipId&&e.observationId===o.id);
    if(!clip||!text||noteId||codeId)throw Error('Select a clip from this task and write a memo.');
    return {...s,evidence:s.evidence.map(e=>e===clip?{...e,memo:[e.memo,text].filter(Boolean).join('\n')}:e)};
  }
  if(noteId){
    const note=s.workspaceNotes?.find(n=>n.id===noteId&&n.observationId===o.id);
    if(!note||!codeId||!text||note.start!==start||(note.end!==undefined&&note.end!==end)||
      note.recordingIds?.length!==ids.length||!note.recordingIds.every((id,i)=>id===ids[i]))
      throw Error('Select a code and keep the original note’s time and recordings.');
  }
  if(!Number.isFinite(start)||!Number.isFinite(limit)||start<o.start||start>limit||
    (end!==undefined&&(!Number.isFinite(end)||end<=start||end>limit)))throw Error('Check the start and end times.');
  const base=(end??start)>=o.end&&limit>o.end?coverTime(s,o,limit):s;
  if(!codeId)return addWorkspaceNote(base,base.observations.find(x=>x.id===o.id)!,text,ids,start,end);
  const code=s.codes.find(c=>c.id===codeId&&!c.textOnly&&!c.archived);
  if(!code)throw Error('Choose an active code.');
  if(start>=limit)throw Error('Choose a time before the end of the recording.');
  if(code.kind==='interval'&&end===undefined)throw Error('Set an end time for this duration code.');
  if(code.kind==='point'&&end!==undefined)throw Error('Choose a duration code for a time range.');
  const session=s.sessions.find(x=>x.id===o.sessionId)!;
  const mediaTimes=codingTargets(session.recordings,ids,start,end),id=uid('evidence');
  return {...base,
    workspaceNotes:noteId?base.workspaceNotes?.filter(n=>n.id!==noteId):base.workspaceNotes,
    evidence:[...base.evidence,{id,observationId,start,end,memo:text,recordingIds:[...ids],mediaTimes}],
    assignments:[...base.assignments,{id:uid('assignment'),evidenceId:id,codeId,codeVersion:code.version,...code.variantOf?{primaryForClip:true}:{}}]
  };
}

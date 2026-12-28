import type {Evidence,Study} from './model';
import type {RecordItem} from './sourceEvidence';
import {bookOf} from './codeGroups';
import {streamOf} from './outcomes';
import {codedIds} from './recordingEvidence';

export const clamp=(n:number,min:number,max:number)=>Math.max(min,Math.min(max,n));
export function timeWindow(start:number,end:number,zoom:number,center:number){
  end=Math.max(start+.001,end);
  const span=(end-start)/Math.max(1,zoom);
  const left=clamp(center-span/2,start,end-span);
  return {left,right:Math.min(end,left+span),span};
}
export function trimRange(s:Study,clip:Evidence,edge:'start'|'end',t:number,limit:number){
  const task=s.observations.find(o=>o.id===clip.observationId);
  const session=s.sessions.find(r=>r.id===task?.sessionId);
  if(!task||!session||clip.end===undefined||!Number.isFinite(t))throw Error('Select a valid interval.');
  const ids=codedIds(session.recordings,clip);
  const rs=session.recordings.filter(r=>ids.includes(r.id));
  const from=Math.max(task.start,...rs.map(r=>-r.offset));
  const until=Math.min(limit,...rs.map(r=>(r.duration??Infinity)-r.offset));
  const gap=Math.min(.001,(clip.end-clip.start)/2);
  const value=Math.round(t*1000)/1000;
  return edge==='start'?{start:clamp(value,from,clip.end-gap),end:clip.end}:
    {start:clip.start,end:clamp(value,clip.start+gap,until)};
}

export function transcriptBars(rows:RecordItem[],book:string,stream:string,start:number,end:number,minSpan:number){
  const ends:number[]=[];
  return rows.flatMap(row=>{
    if(row.source!=='Transcript'||!row.timing||!row.code||row.code.archived||row.code.deletedAt||
      book&&bookOf(row.code)!==book||stream&&streamOf(row.code)!==stream)return [];
    const from=Math.max(start,row.timing.start),to=Math.min(end,row.timing.end);
    if(!(to>from))return [];
    return [{row,code:row.code,from,to}];
  }).sort((a,b)=>a.from-b.from).map(item=>{
    const free=ends.findIndex(t=>t<=item.from),lane=free<0?ends.length:free;
    ends[lane]=Math.max(item.to,item.from+minSpan);
    return {...item,lane};
  });
}

import type {Observation,Recording,Study} from './model';

// The playlist clock is a display coordinate. Stored clips always use the
// recording's task clock, independent of visibility and playback order.
export function playlist(recordings:Recording[],o:Observation,whole:boolean){
  let total=0;
  const parts=recordings.flatMap(r=>{
    const from=Math.max(o.start,-r.offset);
    const until=r.duration===undefined?o.end:r.duration-r.offset;
    const to=whole?until:Math.min(o.end,until);
    if(!(to>from))return [];
    const part={id:r.id,from,to,begin:total,end:total+(to-from)};
    total=part.end;
    return [part];
  });
  return {parts,total};
}
export type Part=ReturnType<typeof playlist>['parts'][number];
export function atPosition(parts:Part[],position:number){
  const part=parts.find(p=>position<p.end)??parts.at(-1);
  if(!part)return;
  return {part,time:Math.min(part.to,part.from+Math.max(0,position-part.begin))};
}

// Extend a single full-session task only if a saved annotation needs that
// coverage. Never change the boundaries between tasks in a shared session.
export function coverTime(s:Study,o:Observation,until:number){
  if(until<=o.end)return s;
  const session=s.sessions.find(x=>x.id===o.sessionId)!;
  if(o.start!==0||session.duration!==o.end||s.observations.some(x=>x.id!==o.id&&x.sessionId===session.id)||
    !session.recordings.some(r=>r.duration!==undefined&&r.duration-r.offset>=until))throw Error('Time outside this task.');
  return {...s,sessions:s.sessions.map(x=>x.id===session.id?{...x,duration:until}:x),
    observations:s.observations.map(x=>x.id===o.id?{...x,end:until}:x)};
}

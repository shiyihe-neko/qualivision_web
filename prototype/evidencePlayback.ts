import type {Evidence, Observation, Recording, Study} from './model';

export type ClipWindow = {start:number;end:number};
export function playableWindow(o:Observation,r:Recording,duration=r.duration):ClipWindow {
  return {start:Math.max(o.start,-r.offset),end:Math.min(o.end,duration===undefined?o.end:Math.min(duration,r.duration??duration)-r.offset)};
}
export function previewRange(e:Evidence,limits:ClipWindow,saved:ClipWindow|null|undefined=e.excerpt):ClipWindow|undefined{
  // Point codes get context on both sides, without changing their event counts.
  const start=Math.max(limits.start,saved?.start??(e.end===undefined?e.start-2:e.start));
  const end=Math.min(limits.end,saved?.end??e.end??e.start+3);
  return end>start?{start,end}:undefined;
}
export function saveExcerpt(s:Study,id:string,excerpt?:Evidence['excerpt']):Study{
  const clip=s.evidence.find(e=>e.id===id);
  const o=s.observations.find(o=>o.id===clip?.observationId);
  if(!clip||!o)throw Error('Evidence not found.');
  if(excerpt){
    const {start,end,recordingId}=excerpt;
    const r=s.sessions.find(session=>session.id===o.sessionId)?.recordings.find(rec=>rec.id===recordingId);
    if(!r||clip.recordingIds&&!clip.recordingIds.includes(recordingId))throw Error('Choose a recording for this evidence.');
    const limits=playableWindow(o,r);
    if(!Number.isFinite(start)||!Number.isFinite(end)||start<limits.start||end>limits.end||start>=end)
      throw Error('Choose a range within this recording.');
  }
  return {...s,evidence:s.evidence.map(e=>e.id===id?{...e,excerpt}:e)};
}

export function initialClip(time:number,limits:ClipWindow):ClipWindow{
  const start=Math.max(limits.start,Math.round(time*1000)/1000);
  // At the end of a recording, offer the last few seconds for review.
  if(start>=limits.end)return {start:Math.max(limits.start,limits.end-5),end:limits.end};
  return {start,end:Math.min(limits.end,start+5)};
}

export function clipDetailWindow(limits:ClipWindow,range:ClipWindow):ClipWindow{
  const pad=Math.max(.25,(range.end-range.start)/5);
  return {start:Math.max(limits.start,range.start-pad),end:Math.min(limits.end,range.end+pad)};
}

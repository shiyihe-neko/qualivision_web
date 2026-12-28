import type {ClipWindow} from './evidencePlayback';
import {codedIds} from './recordingEvidence';
import {clamp,timeWindow,trimRange} from './timelineTools';
import type {Entry} from './clipRelations';
import type {Code,Study} from './model';
import {bookOf,streamKey,codeHierarchy} from './codeGroups';
import {marksInSelection} from './selectionMarks';

export const spanOf=(w:ClipWindow)=>w.end-w.start;
export const position=(w:ClipWindow,t:number)=>100*(t-w.start)/spanOf(w)+'%';
export const maxScale=(w:ClipWindow)=>clamp(spanOf(w)/.1,1,4096);
export const ms=(t:number)=>Math.round(t*1000)/1000;
export function windowAt(limits:ClipWindow,scale:number,center:number){
  if(scale<=1)return limits;
  const {left,right}=timeWindow(limits.start,limits.end,Math.min(scale,maxScale(limits)),center);
  return {start:left,end:right};
}
// Clicking a track or inspecting a mark moves only the playhead. A drag is
// handled separately so both interactions preserve the original brush bounds.
export function seekInRange(time:number,selection?:ClipWindow){
  return selection?clamp(time,selection.start,selection.end):time;
}

export function moveRange(limits:ClipWindow,range:ClipWindow,delta:number){
  const span=spanOf(range);
  if(range.start+delta<=limits.start)return {start:limits.start,end:limits.start+span};
  if(range.end+delta>=limits.end)return {start:limits.end-span,end:limits.end};
  const start=clamp(ms(range.start+delta),limits.start,limits.end-span);
  return {start,end:Math.min(limits.end,start+span)};
}
export function brushRange(view:ClipWindow,from:number,to:number){
  const start=clamp(ms(Math.min(from,to)),view.start,view.end);
  const end=clamp(ms(Math.max(from,to)),view.start,view.end);
  return end-start>=.000999?{start,end}:undefined;
}

// Pack by original time, not by pixel width. Adjacent intervals can share a
// lane. For equal starts keep the longest bar above the shorter ones.
export function overviewLanes<T extends {clip:{start:number;end?:number}}>(marks:readonly T[],view:ClipWindow){
  const stops:{time:number;point:boolean}[]=[];
  const bars=marks.filter(({clip:c})=>c.start<view.end&&(c.end===undefined?c.start>=view.start:c.end>view.start))
    .sort(({clip:a},{clip:b})=>a.start-b.start||(b.end??b.start)-(a.end??a.start))
    .map(mark=>{
      const {start,end}=mark.clip;
      const free=stops.findIndex(s=>s.time<start||s.time===start&&!s.point);
      const lane=free<0?stops.length:free;
      stops[lane]={time:end??start,point:end===undefined};
      return {mark,lane,from:Math.max(start,view.start),to:Math.min(end??start,view.end)};
    });
  return {bars,count:stops.length};
}

// Only the elapsed part of a live mark can overlap a saved mark.
export function codingLanes<T extends {clip:{start:number;end?:number}}>(
  marks:readonly T[],view:ClipWindow,liveStart:number|undefined,time:number
){
  const items:{clip:{start:number;end?:number};saved?:T}[]=marks.map(saved=>({clip:saved.clip,saved}));
  if(liveStart!==undefined&&time>liveStart)items.push({clip:{start:liveStart,end:time}});
  const {bars,count}=overviewLanes(items,view);
  return {count,bars:bars.map(({mark,...bar})=>({...bar,mark:mark.saved}))};
}

// Keep empty streams available for coding and stack overlapping marks in each stream.
export function rangeStreams(codes:Code[],marks:Entry[],view:ClipWindow,width:number){
  const streams=new Map<string,{codes:Code[];entries:Entry[]}>();
  const group=(c:Code)=>{
    const key=streamKey(c);
    if(!streams.has(key))streams.set(key,{codes:[],entries:[]});
    return streams.get(key)!;
  };
  for(const c of codes)group(c).codes.push(c);
  for(const entry of marksInSelection(marks,view))group(entry.code).entries.push(entry);
  const minimum=spanOf(view)*12/Math.max(1,width);
  return [...streams].map(([key,stream])=>{
    const ends:number[]=[];
    const bars=stream.entries.map(entry=>{
      const {clip}=entry;
      const left=Math.max(view.start,clip.start)-(clip.end===undefined?minimum/2:0);
      const next=ends.findIndex(t=>t<=left);
      const lane=next===-1?ends.length:next;
      ends[lane]=Math.max(left+minimum,clip.end??left);
      return {...entry,lane};
    });
    return {key,codes:codeHierarchy(stream.codes).ordered,bars,height:Math.max(1,ends.length)};
  });
}

export function readClock(value:string){
  const m=/^(?:(\d+):([0-5]?\d)|(\d+))$/.exec(value.trim());
  return m?m[3]===undefined?Number(m[1])*60+Number(m[2]):Number(m[3]):undefined;
}
export const durationLabel=(seconds:number)=>seconds<1?'<1 s':Math.round(seconds)+' s';

export type MarkDrag='start'|'end'|'move';
export function dragTiming(study:Study,entry:Pick<Entry,'clip'>,edge:MarkDrag,delta:number,limits:ClipWindow){
  const {clip}=entry;
  if(edge!=='move'&&clip.end!==undefined)
    return trimRange(study,clip,edge,clip[edge]!+delta,limits.end);
  const o=study.observations.find(o=>o.id===clip.observationId)!;
  const all=study.sessions.find(s=>s.id===o.sessionId)!.recordings;
  const ids=codedIds(all,clip);
  const sources=all.filter(r=>ids.includes(r.id));
  const start=Math.max(limits.start,...sources.map(r=>-r.offset));
  const end=Math.min(limits.end,...sources.map(r=>(r.duration??Infinity)-r.offset));
  if(clip.end===undefined)return {start:clamp(ms(clip.start+delta),start,Math.max(start,end-.001)),end:undefined};
  return moveRange({start,end},{start:clip.start,end:clip.end},delta);
}
export function matchingCodes(codes:Code[],query:string,live:boolean){
  const words=query.trim().toLowerCase().split(/\s+/);
  return codes.filter(c=>{
    if(c.archived||c.deletedAt||c.synthesizedFrom||c.textOnly||(!live&&c.kind!=='interval'))return false;
    const text=[c.label,c.definition,bookOf(c),streamKey(c)].join(' ').toLowerCase();
    return words.every(w=>text.includes(w));
  });
}

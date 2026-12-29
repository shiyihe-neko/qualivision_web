import type {Mark} from './codeGroups';

export type TimeFilter='all'|'overlap'|'separate';
export type TimePart={start:number;end?:number};
export type VisibleMark=Mark & {part:TimePart};

export function visibleTimes(marks:Mark[],filter:TimeFilter):VisibleMark[]{
  if(filter==='all')return marks.map(mark=>({...mark,part:mark.clip}));
  // Split display spans only. Each mark still refers to its original clip and assignment.
  const events=new Map<number,{starts:Mark[];ends:Mark[];points:Mark[]}>();
  function event(at:number){
    if(!events.has(at))events.set(at,{starts:[],ends:[],points:[]});
    return events.get(at)!;
  }
  for(const mark of marks){
    const {start,end}=mark.clip;
    if(end===undefined)event(start).points.push(mark);
    else{event(start).starts.push(mark);event(end).ends.push(mark)}
  }
  const active=new Set<Mark>(),counts=new Map<string,number>();
  const displayed=new Map<Mark,TimePart[]>();
  const include=(overlapping:boolean)=>overlapping===(filter==='overlap');
  function add(mark:Mark,start:number,end?:number){
    const spans=displayed.get(mark)??[];
    const previous=spans.at(-1);
    if(end!==undefined&&previous?.end===start)previous.end=end;
    else spans.push({start,end});
    displayed.set(mark,spans);
  }
  const times=[...events.keys()].sort((a,b)=>a-b);
  times.forEach((at,i)=>{
    const {starts,ends,points}=events.get(at)!;
    // Endpoints are exclusive. Consecutive intervals do not overlap.
    for(const mark of ends){
      active.delete(mark);
      const id=mark.code.id,n=counts.get(id)!-1;
      if(n)counts.set(id,n);else counts.delete(id);
    }
    for(const mark of starts){
      active.add(mark);
      const id=mark.code.id;
      counts.set(id,(counts.get(id)??0)+1);
    }
    if(points.length){
      const simultaneous=new Set([...counts.keys(),...points.map(m=>m.code.id)]).size>1;
      if(include(simultaneous))for(const mark of points)add(mark,at);
      // Show a tick in a duration lane where a second code occurs at an instant.
      if(filter==='overlap'&&simultaneous&&counts.size===1)
        for(const mark of active)add(mark,at);
    }
    const until=times[i+1];
    if(until!==undefined&&include(counts.size>1))for(const mark of active)add(mark,at,until);
  });
  return marks.flatMap(mark=>(displayed.get(mark)??[]).map(part=>({...mark,part})));
}

// Keep original timestamps for review, even when gaps are hidden.
export function codedSpans<T extends Pick<Mark,'clip'|'code'>>(marks:T[],task:{start:number;end:number},includeGaps=false){
  const events=new Map<number,{start:T[];end:T[]}>();
  function at(time:number){
    if(!events.has(time))events.set(time,{start:[],end:[]});
    return events.get(time)!;
  }
  for(const mark of marks){
    const start=Math.max(mark.clip.start,task.start);
    const end=Math.min(mark.clip.end??mark.clip.start,task.end);
    if(end>start){
      at(start).start.push(mark);
      at(end).end.push(mark);
    }
  }
  // The last boundary includes trailing space, even for a task with no intervals.
  if(includeGaps&&task.end>task.start)at(task.end);
  const active=new Set<T>();
  const spans:{start:number;end:number;marks:T[]}[]=[];
  let previous=task.start,total=0;
  for(const time of [...events.keys()].sort((a,b)=>a-b)){
    if((includeGaps||active.size)&&time>previous){
      spans.push({start:previous,end:time,marks:[...active]});
      total+=time-previous;
    }
    const event=events.get(time)!;
    for(const m of event.end)active.delete(m);
    for(const m of event.start)active.add(m);
    previous=time;
  }
  return {spans,total};
}

type TimedMark=Pick<Mark,'clip'|'code'>;
type Segment<T extends TimedMark>={start:number;duration:number;marks:T[];codes:T['code'][]};

// A chronological span occupies its elapsed width even if several codes overlap.
// In a code summary, each distinct active code receives that span once.
export function timelineStack<T extends TimedMark>(marks:T[],task:{start:number;end:number},codes:{id:string}[],byCode:boolean,includeGaps:boolean){
  const {spans}=codedSpans(marks,task,includeGaps);
  const segments:Segment<T>[]=[];
  const groups=new Map<string,{start:number;duration:number;marks:Set<T>;code:T['code']}>();
  let gap:Segment<T>|undefined;
  for(const {start,end,marks} of spans){
    const duration=end-start;
    if(!byCode){
      const active=[...new Map(marks.map(m=>[m.code.id,m.code])).values()];
      segments.push({start,duration,marks,codes:active});
      continue;
    }
    if(!marks.length){
      gap??={start,duration:0,marks:[],codes:[]};
      gap.duration+=duration;
      continue;
    }
    const counted=new Set<string>();
    for(const mark of marks){
      const id=mark.code.id;
      if(!groups.has(id))groups.set(id,{start,code:mark.code,duration:0,marks:new Set()});
      const group=groups.get(id)!;
      group.marks.add(mark);
      if(!counted.has(id))group.duration+=duration;
      counted.add(id);
    }
  }
  if(byCode){
    for(const {id} of codes){
      const group=groups.get(id);
      if(group)segments.push({start:group.start,duration:group.duration,codes:[group.code],marks:[...group.marks]});
    }
    if(gap)segments.push(gap);
  }
  const total=segments.reduce((sum,s)=>sum+s.duration,0);
  return {total,segments:segments.map(s=>({...s,fraction:s.duration/total}))};
}

// Choose the axis before grouping so a second has the same width in every row.
export function timelineScale(bars:Iterable<{total:number}>,normalized:boolean){
  let peak=0;
  for(const bar of bars)peak=Math.max(peak,bar.total);
  const max=normalized?1:peak||1;
  return {
    ticks:[0,.25,.5,.75,1].map(f=>({position:f*100,value:max*f})),
    width:(duration:number,total:number)=>100*duration/(normalized?total:max)
  };
}

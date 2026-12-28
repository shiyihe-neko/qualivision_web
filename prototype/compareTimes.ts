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

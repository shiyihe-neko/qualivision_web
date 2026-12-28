export type TimelineItem = {
  clip:{start:number;end?:number};
  choice?:{id:string;rank:number};
};

// Place primaries first, then independent marks, then alternatives. A later
// primary can occupy a lane before we place a mark that starts earlier.
export function stackTimeline(marks:readonly TimelineItem[],minimum=0){
  type Span={start:number;end:number;point:boolean};
  const lanes:Span[][]=[];
  const primaryLanes=new Map<string,number>();
  const positions:number[]=[];
  const order=marks.map(({clip,choice},i)=>({
    i,clip,choice,priority:choice?(choice.rank===0?0:2):1
  })).sort((a,b)=>a.priority-b.priority||a.clip.start-b.clip.start||
    (b.clip.end??b.clip.start)-(a.clip.end??a.clip.start));
  for(const {i,clip,choice} of order){
    const start=clip.start-(clip.end===undefined?minimum/2:0);
    const span={start,end:Math.max(start+minimum,clip.end??start),point:clip.end===undefined&&!minimum};
    let lane=choice?.rank?(primaryLanes.get(choice.id)??-1)+1:0;
    for(;;lane++){
      const row=lanes[lane]??=[];
      // Check both neighbours, including a primary which starts in the future.
      let lo=0,hi=row.length;
      while(lo<hi){
        const mid=(lo+hi)>>>1;
        if(row[mid].start<start)lo=mid+1;else hi=mid;
      }
      if(lo&&row[lo-1].end>start)continue;
      if(lo<row.length&&(row[lo].start<span.end||span.point&&row[lo].start===start))continue;
      row.splice(lo,0,span);
      break;
    }
    positions[i]=lane;
    if(choice?.rank===0)primaryLanes.set(choice.id,lane);
  }
  return {positions,count:lanes.length};
}

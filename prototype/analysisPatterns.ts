import {participantLabel} from './model';
import {conditionTask} from './taskContext';
import {streamKey} from './codeGroups';
import {codedIds,shortRecording} from './recordingEvidence';
import {type Study,type StreamPair,type Code,type Evidence} from './model';
import {type Entry} from './clipRelations';

export function describe(values:number[]){
  const sorted=[...values].sort((a,b)=>a-b), n=sorted.length;
  if(!n)return null;
  const mean=sorted.reduce((a,b)=>a+b,0)/n;
  return {n,mean,median:(sorted[Math.floor((n-1)/2)]+sorted[Math.floor(n/2)])/2,
    sd:n>1?Math.sqrt(sorted.reduce((a,x)=>a+(x-mean)**2,0)/(n-1)):null};
}

// One direct use per code and clip, irrespective of the number of cameras or text links.
export function codeSeries(marks:Entry[]){
  const groups=new Map<string,{code:Code;clips:Map<string,Evidence>}>();
  for(const {clip,code} of marks){
    if(!groups.has(code.id))groups.set(code.id,{code,clips:new Map()});
    groups.get(code.id)!.clips.set(clip.id,clip);
  }
  return [...groups.values()].map(({code,clips})=>{
    const items=[...clips.values()];
    const durations=items.flatMap(c=>c.end===undefined?[]:[c.end-c.start]);
    return {code,items,count:items.length,seconds:durations.reduce((a,b)=>a+b,0),durations};
  }).sort((a,b)=>b.count-a.count||a.code.label.localeCompare(b.code.label));
}

// A tied onset has no natural order. Do not invent an edge across it.
export function transitions(marks:Entry[],visible?:ReadonlySet<string>){
  const groups=new Map<string,Map<number,Map<string,Entry[]>>>();
  for(const mark of marks){
    const {code,clip}=mark;
    const key=JSON.stringify([clip.observationId,streamKey(code)]);
    if(!groups.has(key))groups.set(key,new Map());
    const series=groups.get(key)!;
    if(!series.has(clip.start))series.set(clip.start,new Map());
    const onset=series.get(clip.start)!;
    if(!onset.has(code.id))onset.set(code.id,[]);
    onset.get(code.id)!.push(mark);
  }
  const matrix=new Map<string,Map<string,number>>();
  const edges:{from:Entry[];to:Entry[]}[]=[];
  let total=0,skipped=0;
  for(const series of groups.values()){
    const starts=[...series].sort(([a],[b])=>a-b).map(([,ids])=>[...ids.values()]);
    for(let i=1;i<starts.length;i++){
      const prev=starts[i-1],next=starts[i];
      if(visible&&(!prev.some(ms=>visible.has(ms[0].code.id))||!next.some(ms=>visible.has(ms[0].code.id))))continue;
      if(prev.length!==1||next.length!==1){skipped++;continue}
      const a=prev[0][0].code.id,b=next[0][0].code.id;
      edges.push({from:prev[0],to:next[0]});
      if(!matrix.has(a))matrix.set(a,new Map());
      const row=matrix.get(a)!;
      row.set(b,(row.get(b)??0)+1);total++;
    }
  }
  return {matrix,total,skipped,edges};
}

export function coderSources(study:Study,pair:StreamPair,ids:Set<string>){
  if(pair.kind!=='coders')return [];
  return pair.tasks.flatMap(t=>{
    const o=study.observations.find(x=>x.id===t.observationId);
    if(!o||!ids.has(o.id)||!t.reviewed||t.fill)return [];
    const rs=study.sessions.find(x=>x.id===o.sessionId)?.recordings??[];
    return rs.flatMap(r=>{
      const tracks=t.marks.map(ms=>ms.filter(m=>codedIds(rs,m.clip).includes(r.id)));
      const start=Math.max(o.start,-r.offset),end=Math.min(o.end,(r.duration??Infinity)-r.offset);
      if(!tracks.every(ms=>ms.length)||end<=start)return [];
      return [{observationId:o.id,key:JSON.stringify([o.id,r.id]),name:[participantLabel(study,o.participantId),conditionTask(o,study),'Trial '+o.trial,shortRecording(rs,r.id)].join(' · '),tracks,start,end}];
    });
  });
}

// Merge half-open runs of occupied units. Memory scales with marks, not video length.
export function agreement(source:ReturnType<typeof coderSources>[number],codeId:string,seconds:number){
  const {start,end,tracks}=source;
  const n=Math.floor((end-start)/seconds+1e-9);
  if(n<1||!Number.isFinite(n)||seconds<=0)return null;
  const occupied=tracks.map(track=>{
    const runs=track.filter(m=>m.tag.codeId===codeId).map(({clip})=>{
      const a=Math.floor((clip.start-start)/seconds+1e-9);
      const b=clip.end===undefined?a+1:Math.ceil((clip.end-start)/seconds-1e-9);
      return [Math.max(0,a),Math.min(n,b)];
    }).sort(([a],[b])=>a-b);
    let until=0;
    return runs.flatMap(([a,b])=>{
      const from=Math.max(until,a);
      if(b<=from)return [];
      until=b;return [[from,b]];
    });
  });
  const [a,b]=occupied;
  let i=0,j=0,both=0;
  while(i<a.length&&j<b.length){
    both+=Math.max(0,Math.min(a[i][1],b[j][1])-Math.max(a[i][0],b[j][0]));
    if(a[i][1]<b[j][1])i++;else j++;
  }
  const [left,right]=occupied.map(r=>r.reduce((sum,[x,y])=>sum+y-x,0));
  return pooledAgreement([{both,onlyA:left-both,onlyB:right-both,neither:n-left-right+both}]);
}

export function pooledAgreement(parts:{both:number;onlyA:number;onlyB:number;neither:number}[]){
  const sum=(key:keyof typeof parts[number])=>parts.reduce((s,p)=>s+p[key],0);
  const both=sum('both'),onlyA=sum('onlyA'),onlyB=sum('onlyB'),neither=sum('neither');
  const n=both+onlyA+onlyB+neither;
  if(!n)return null;
  const left=both+onlyA,right=both+onlyB,observed=(both+neither)/n;
  const expected=(left*right+(n-left)*(n-right))/(n*n);
  return {n,both,onlyA,onlyB,neither,observed,kappa:expected===1?null:(observed-expected)/(1-expected)};
}

// Bin long series on a linear time axis. The statistics always use the original values.
export function durationProfile(values:number[]){
  const stats=describe(values);
  if(!stats)return null;
  const min=values.reduce((a,b)=>Math.min(a,b)),max=values.reduce((a,b)=>Math.max(a,b));
  const bins=new Map<number,{position:number;count:number;low:number;high:number}>();
  for(const value of values){
    const position=min===max?0:Math.round(32*(value-min)/(max-min))*100/32;
    const point=bins.get(position)??{position,count:0,low:value,high:value};
    point.count++;
    point.low=Math.min(point.low,value);
    point.high=Math.max(point.high,value);
    bins.set(position,point);
  }
  return {...stats,min,max,points:[...bins.values()].sort((a,b)=>a.position-b.position)};
}

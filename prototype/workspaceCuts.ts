import type {Observation,Study} from './model';
import type {ClipWindow} from './evidencePlayback';

// All stored times use the original task clock, including synchronized views.
// Keep individual edits for Restore, but skip/count their union only once.
export function mergedCuts(cuts:ClipWindow[],start:number,end:number){
  const result:ClipWindow[]=[];
  for(const cut of [...cuts].sort((a,b)=>a.start-b.start)){
    const a=Math.max(start,cut.start),b=Math.min(end,cut.end);
    if(b<=a)continue;
    const last=result.at(-1);
    if(last&&last.end>=a)last.end=Math.max(last.end,b);
    else result.push({start:a,end:b});
  }
  return result;
}
export function workspaceLength(o:Pick<Observation,'start'|'end'|'workspaceCuts'>){
  const skipped=mergedCuts(o.workspaceCuts??[],o.start,o.end).reduce((sum,r)=>sum+r.end-r.start,0);
  return Math.max(0,+(o.end-o.start-skipped).toFixed(6));
}
export function skipCuts(time:number,cuts:ClipWindow[]){
  return cuts.find(r=>time>=r.start&&time<r.end)?.end??time;
}
export function intersectsCut(cuts:ClipWindow[],start:number,end?:number){
  return cuts.some(c=>start<c.end&&(end===undefined?start>=c.start:end>c.start));
}
export function cutProblem(o:Observation,range:ClipWindow){
  if(!Number.isFinite(range.start)||!Number.isFinite(range.end)||range.start<o.start||range.end>o.end||range.end<=range.start)
    return 'Choose a range inside this task.';
  const before=workspaceLength(o);
  const after=workspaceLength({...o,workspaceCuts:[...o.workspaceCuts??[],range]});
  if(after<=0)return 'Keep part of the task for playback.';
  if(after>=before)return 'This range is already excluded.';
  return '';
}
export function excludeRange(study:Study,id:string,range:ClipWindow):Study{
  const o=study.observations.find(x=>x.id===id);
  if(!o)throw Error('Select a task.');
  const problem=cutProblem(o,range);
  if(problem)throw Error(problem);
  const workspaceCuts=[...o.workspaceCuts??[],{start:range.start,end:range.end}].sort((a,b)=>a.start-b.start);
  return {...study,observations:study.observations.map(x=>x===o?{...x,workspaceCuts}:x)};
}
export function restoreRange(study:Study,id:string,index:number):Study{
  return {...study,observations:study.observations.map(o=>{
    if(o.id!==id||!o.workspaceCuts?.[index])return o;
    const remaining=o.workspaceCuts.filter((_,i)=>i!==index);
    const {workspaceCuts,...original}=o;
    return remaining.length?{...original,workspaceCuts:remaining}:original;
  })};
}

// The player runs on elapsed time. Annotations, transcripts and links always
// use source time. At a splice the first kept frame after the cut wins.
export function playbackSpans(parts:{id:string;from:number;to:number}[],cuts:ClipWindow[]){
  const spans:{id:string;from:number;to:number;begin:number;end:number}[]=[];
  let total=0;
  for(const part of parts){
    let from=part.from;
    function keep(to:number){
      if(to<=from)return;
      const begin=total;
      total+=to-from;
      spans.push({id:part.id,from,to,begin,end:total});
    }
    for(const cut of mergedCuts(cuts,part.from,part.to)){
      keep(cut.start);
      from=cut.end;
    }
    keep(part.to);
  }
  return {spans,total:+total.toFixed(6)};
}
export function elapsedTime(spans:ReturnType<typeof playbackSpans>['spans'],id:string,time:number){
  let end=0;
  for(const span of spans){
    if(span.id!==id)continue;
    if(time<span.to)return span.begin+Math.max(0,time-span.from);
    end=span.end;
  }
  return end;
}

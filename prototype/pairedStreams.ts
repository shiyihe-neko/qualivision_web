import {entries,resolveReadings,type Entry} from './clipRelations';
import {distinctMarks} from './comparison';
import {chartCodes,bookOf} from './codeGroups';
import {transitions} from './analysisPatterns';
import {codedSpans,timelineStack} from './compareTimes';
import {participantLabel,type Study,type Observation,type Code,type Row} from './model';
import type {CodingPerson,Track} from './streamArrangement';

export type Pair<T>=[T,T];
export const both=<T>(fn:(side:0|1)=>T):Pair<T>=>[fn(0),fn(1)];
export type StreamLane={marks:Entry[];seconds:number;counts:Map<string,number>;duration:Map<string,number>;edges:ReturnType<typeof transitions>};
export type TaskPair={task:Observation;lanes:Pair<StreamLane>;coverage?:{denominator:number|null;seconds:Pair<number|null>;marks:Entry[]}};
export type PairedData={labels:Pair<string>;codes:Code[];pairs:Map<string,TaskPair>;rows:Row[];saved:boolean;
  planComparison?:{version:1;bookId:string;first:string;second:string};denominatorLabel?:string};

export function streamLane(task:Observation,all:Entry[],ids:Set<string>,codes:Code[]):StreamLane{
  const marks=all.filter(m=>ids.has(m.code.id));
  const counts=new Map<string,number>();
  for(const m of marks)counts.set(m.code.id,(counts.get(m.code.id)??0)+1);
  const duration=new Map(timelineStack(marks,task,codes,true,false).segments.map(s=>[s.codes[0].id,s.duration]));
  // Preserve intervening onsets when a code is filtered out.
  return {marks,counts,duration,seconds:codedSpans(marks,task).total,edges:transitions(all,ids)};
}

// Pair by observation ID, never participant name or task label. An empty reviewed
// lane is a valid zero. A task without a second interpretation is not a pair.
export function pairedStreams(study:Study,people:CodingPerson[],rows:Row[],book:string,scope:Set<string>,
  readings:[string,string][],track?:Track):PairedData{
  const visible=new Set(rows.map(r=>String(r.observation_id)));
  const items=people.flatMap(p=>p.items).filter(item=>visible.has(item.task.id));
  const tasks=new Map(items.map(item=>[item.task.id,item.task]));
  const codes=chartCodes(study.codes).filter(c=>!c.deletedAt&&!c.textOnly&&(!book||bookOf(c)===book));
  const names=new Map(codes.map(c=>[c.id,c]));
  const marks=both(()=>new Map<string,Entry[]>());
  const choices=new Map(readings);
  if(track){
    for(const item of items)item.options.forEach((option,i)=>{
      marks[i].set(item.task.id,option.marks.flatMap(m=>{
        const code=names.get(m.tag.codeId);
        return code?[{...m,code}]:[];
      }));
    });
  }else{
    // Other marks are shared by both projections, including choices outside the code filter.
    const picks=both(()=>new Map(readings));
    for(const item of items){
      const alternative=item.options.slice(1).find(o=>o.id===choices.get(item.id))??item.options[1];
      picks[0].set(item.id,item.options[0].id);
      picks[1].set(item.id,alternative.id);
    }
    marks.forEach((map,i)=>{
      for(const m of entries(resolveReadings(study,[...picks[i]]))){
        const id=m.clip.observationId,code=names.get(m.code.id);
        if(!tasks.has(id)||!code||code.archived||code.variantOf)continue;
        if(!map.has(id))map.set(id,[]);
        map.get(id)!.push({...m,code});
      }
    });
  }
  const pairs=new Map<string,TaskPair>();
  const used=new Set<string>();
  for(const [id,task] of tasks){
    if(task.end<=task.start)continue;
    const lanes=both(i=>streamLane(task,distinctMarks(marks[i].get(id)??[]),scope,codes));
    lanes.forEach(l=>l.marks.forEach(m=>used.add(m.code.id)));
    pairs.set(id,{task,lanes});
  }
  return {labels:track?.pair.labels??['Primary','Alternative'],codes:codes.filter(c=>used.has(c.id)),pairs,
    rows:rows.filter(r=>pairs.has(String(r.observation_id))),saved:!!track};
}

export type Difference={key?:string;codeIds?:string[];name:string;values:Pair<number|null>;unit:string;color?:string};
export type PairMetric='Overview'|'Count'|'Duration'|'Share'|'Transitions'|'Probability';
export function pairedMetrics(tasks:TaskPair[],codes:Code[],metric:PairMetric):Difference[]{
  const sums=both(i=>tasks.reduce((n,t)=>n+t.lanes[i].marks.length,0));
  if(metric==='Overview'){
    const valid=tasks.filter(t=>!t.coverage||t.coverage.denominator!==null&&t.coverage.seconds.every(v=>v!==null));
    const length=valid.reduce((n,t)=>n+(t.coverage?t.coverage.denominator!:t.task.end-t.task.start),0);
    const covered=both(i=>valid.reduce((n,t)=>n+(t.coverage?t.coverage.seconds[i]!:t.lanes[i].seconds),0));
    const seconds=both(i=>tasks.reduce((n,t)=>n+t.lanes[i].seconds,0));
    return [
      {key:'marks',name:tasks.some(t=>t.coverage)?'Code assignments':'Marks',values:sums,unit:''},
      {key:'time',name:'Coded time',values:seconds,unit:' s'},
      {key:'coverage',name:tasks.some(t=>t.coverage)?'Coverage (pooled time)':'Task coverage',values:both(i=>length?covered[i]/length*100:null),unit:'%'},
      {key:'mean',name:'Mean coded time per task',values:both(i=>tasks.length?seconds[i]/tasks.length:null),unit:' s'},
      {key:'points',name:'Point events',values:both(i=>tasks.reduce((n,t)=>n+t.lanes[i].marks.filter(m=>m.clip.end===undefined).length,0)),unit:''},
      {key:'edges',name:'Transitions',values:both(i=>tasks.reduce((n,t)=>n+t.lanes[i].edges.total,0)),unit:''}
    ];
  }
  if(metric==='Transitions'||metric==='Probability'){
    const links=new Map<string,{from:Code;to:Code;counts:Pair<number>}>();
    const outgoing=both(()=>new Map<string,number>());
    for(const task of tasks)task.lanes.forEach(({edges},i)=>{
      for(const edge of edges.edges){
        const from=edge.from[0].code,to=edge.to[0].code,key=JSON.stringify([from.id,to.id]);
        if(!links.has(key))links.set(key,{from,to,counts:[0,0]});
        links.get(key)!.counts[i]++;
        outgoing[i].set(from.id,(outgoing[i].get(from.id)??0)+1);
      }
    });
    return [...links.values()].map(({from,to,counts})=>({
      key:JSON.stringify([from.id,to.id]),codeIds:[from.id,to.id],name:from.label+' → '+to.label,color:from.color,unit:metric==='Probability'?'%':'',
      values:both(i=>metric==='Transitions'?counts[i]:outgoing[i].has(from.id)?100*counts[i]/outgoing[i].get(from.id)!:null)
    }));
  }
  return codes.map(({label,id,color})=>({
    key:id,codeIds:[id],name:label,color,unit:metric==='Duration'?' s':metric==='Share'?'%':'',
    values:both(i=>{
      const value=tasks.reduce((n,t)=>n+((metric==='Duration'?t.lanes[i].duration:t.lanes[i].counts).get(id)??0),0);
      return metric==='Share'?sums[i]?100*value/sums[i]:null:value;
    })
  }));
}

export function taskDifference(pair:TaskPair,codes:Code[],metric:PairMetric,row:Difference):Pair<number|null>{
  if(metric==='Probability'&&row.codeIds){
    const [from,to]=row.codeIds;
    return both(i=>{const outgoing=pair.lanes[i].edges.edges.filter(e=>e.from[0].code.id===from);
      return outgoing.length?100*outgoing.filter(e=>e.to[0].code.id===to).length/outgoing.length:null});
  }
  return pairedMetrics([pair],codes,metric).find(r=>r.key===row.key)?.values??[0,0];
}

// Export one record per task and metric, independent of display grouping (tags may overlap).
export function comparisonRecords(study:Study,data:PairedData,measures:PairMetric[]):Row[]{
  const global=new Map(measures.map(metric=>[metric,pairedMetrics([...data.pairs.values()],data.codes,metric)]));
  return [...data.pairs.values()].flatMap(pair=>{
    const {task}=pair;
    return measures.flatMap(measure=>(data.planComparison?global.get(measure)!:pairedMetrics([pair],data.codes,measure)).map(row=>{
      const {name,unit}=row,[a,b]=data.planComparison?taskDifference(pair,data.codes,measure,row):row.values;
      return {
      participant:participantLabel(study,task.participantId),condition:task.condition,task:task.task,trial:task.trial,
      observation_id:task.id,measure,item:name,unit:unit.trim(),first_stream:data.labels[0],first_value:a,
      second_stream:data.labels[1],second_value:b,difference:a===null||b===null?null:+(b-a).toFixed(6),
      difference_unit:unit==='%'?'pp':unit.trim(),
      ...(data.planComparison?{first_plan_id:data.planComparison.first||'original',second_plan_id:data.planComparison.second||'original',codebook_id:data.planComparison.bookId,
        item_key:row.key??null,code_ids:row.codeIds?JSON.stringify(row.codeIds):'',
        first_task_clip_ids:JSON.stringify([...new Set(pair.lanes[0].marks.map(m=>m.clip.id))]),second_task_clip_ids:JSON.stringify([...new Set(pair.lanes[1].marks.map(m=>m.clip.id))]),
        denominator:data.denominatorLabel??'Whole task',denominator_seconds:pair.coverage?.denominator??null,coverage_included:pair.coverage?.denominator!=null}:{} )
    }}));
  });
}

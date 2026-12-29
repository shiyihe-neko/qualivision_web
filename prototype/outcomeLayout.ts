import {participantLabel,type Study,type Observation} from './model';
import {conditionKey} from './taskRepetitions';
import {conditionName} from './taskContext';
import {isShared} from './scopes';
import {originalFilename} from './recordingEvidence';
import {outcomesFor,hasOutcome,type OutcomeRow} from './workspaceData';

const previewKinds=['Image','Palette','PDF','Text','Data'] as const;
type PreviewKind=typeof previewKinds[number];
export type PreviewItem=OutcomeRow & {kind:PreviewKind};

export function outcomePreviews(study:Study,task:Observation,localOnly=false):PreviewItem[]{
  return outcomesFor(study,task).filter(r=>hasOutcome(r.value)&&(!localOnly||!isShared(r.scope))).map(row=>{
    const m=study.materials?.find(m=>m.id===row.value?.materialId);
    const kind:PreviewKind=m?.kind==='image'?'Image':row.value?.colors.length?'Palette':m?.kind==='pdf'?'PDF':
      m&&/\.(json|csv|tsv)$/i.test(originalFilename(m))?'Data':'Text';
    return {...row,kind};
  }).sort((a,b)=>Number(isShared(a.scope))-Number(isShared(b.scope))||previewKinds.indexOf(a.kind)-previewKinds.indexOf(b.kind));
}

export type MatrixRow={person:string;condition:string;cells:Map<string,Observation[]>};
export function matrixRows(study:Study,tasks:Observation[],groupBy?:(o:Observation)=>string){
  const columns=new Set<string>();
  const groups=new Map<string,{name:string;rows:Map<string,MatrixRow>;count:number}>();
  for(const o of tasks){
    const condition=conditionName(o.condition);
    const name=groupBy?groupBy(o):condition;
    const key=groupBy?name:conditionKey(o);
    if(!groups.has(key))groups.set(key,{name,rows:new Map(),count:0});
    const group=groups.get(key)!;
    const id=JSON.stringify([o.participantId,conditionKey(o)]);
    if(!group.rows.has(id))group.rows.set(id,{person:o.participantId,condition,cells:new Map()});
    const row=group.rows.get(id)!;
    columns.add(o.task);
    if(!row.cells.has(o.task))row.cells.set(o.task,[]);
    row.cells.get(o.task)!.push(o);
    group.count++;
  }
  const sections=[...groups].map(([key,{name,rows,count}])=>({
    key,name,count,rows:[...rows].sort(([,a],[,b])=>participantLabel(study,a.person).localeCompare(participantLabel(study,b.person),'en',{numeric:true}))
  }));
  return {columns:[...columns],sections};
}

// Each measurement has its own zero-based scale shared by the visible tasks.
export function metricScales(values:Record<string,number>[]){
  const ranges=new Map<string,{min:number;max:number}>();
  for(const row of values)for(const [field,value] of Object.entries(row)){
    if(!Number.isFinite(value))continue;
    const range=ranges.get(field)??{min:0,max:0};
    range.min=Math.min(range.min,value);
    range.max=Math.max(range.max,value);
    ranges.set(field,range);
  }
  return ranges;
}

// Keep full source text available in the expanded view. Never parse large imports on every render.
export function jsonPreview(text:string){
  if(text.length>200000)return;
  try{
    const data:unknown=JSON.parse(text);
    if(!data||typeof data!=='object'||Array.isArray(data))return;
    const fields=Object.entries(data);
    if(!fields.length)return;
    return fields.map(([name,value])=>{
      const nested=value&&typeof value==='object';
      const label=Array.isArray(value)?value.length+' items':nested?Object.keys(value).length+' fields':String(value);
      return {name,label};
    });
  }catch{return}
}

// Require each requested task in the same matrix row. Extra trials cannot fill a missing column.
export function completeOutcomeRows(tasks:Observation[],columns:string[],group?:(o:Observation)=>string){
  const key=(o:Observation)=>JSON.stringify([group?.(o),o.participantId,conditionKey(o)]);
  const seen=new Map<string,Set<string>>();
  for(const o of tasks){
    const id=key(o);
    if(!seen.has(id))seen.set(id,new Set());
    seen.get(id)!.add(o.task);
  }
  const complete=new Set([...seen].filter(([,names])=>columns.every(t=>names.has(t))).map(([id])=>id));
  return tasks.filter(o=>complete.has(key(o)));
}

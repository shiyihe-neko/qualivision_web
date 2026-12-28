import {participantLabels,type Observation,type Study} from './model';
import {collectEvidence,type RecordItem} from './sourceEvidence';
import {resolveReadings} from './clipRelations';
import {conditionTask} from './taskContext';
import {repeatLabel,repeatedTasks} from './taskRepetitions';
import {appliesTo} from './scopes';

import {bookOf} from './codeGroups';
import {textFileLabel} from './recordingEvidence';

export function evidenceSummary(clips:number,quotes:number,notes=0){
  return [[clips,'clip'],[quotes,'excerpt'],[notes,'note']]
    .filter(([n])=>n).map(([n,label])=>n+' '+label+(n===1?'':'s')).join(' · ');
}

const normalize=(s:string)=>s.normalize('NFKC').toLowerCase();
export function evidenceQuery(query:string){
  const terms=normalize(query).trim().split(/\s+/).filter(Boolean);
  return (row:RecordItem,context='')=>{
    if(!terms.length)return true;
    const text=normalize([row.code?.label,row.code&&bookOf(row.code),row.memo,row.quote,
      row.clip?.excerpt?.title,row.file,row.material&&textFileLabel(row.material),row.source,context].join(' '));
    return terms.every(word=>text.includes(word));
  };
}

type Hit={row:RecordItem;next?:RecordItem};
export type SearchMode='shared'|'sequence'|'all';
export type SearchScope='tasks'|'others';
type Options={scope:SearchScope;mode:SearchMode;query:string;codeId:string;sameTask:boolean;pattern?:string};

// Only adjacent, distinct start times in the same recording establish order.
// Simultaneous labels have no implicit order. Never join across tasks.
function pairs(rows:RecordItem[]){
  const streams=new Map<string,RecordItem[]>();
  for(const r of rows){
    if(!r.clip||!r.task||!r.code)continue;
    for(const source of r.recordingIds.length?r.recordingIds:['']){
      const key=JSON.stringify([r.task.id,source]);
      if(!streams.has(key))streams.set(key,[]);
      streams.get(key)!.push(r);
    }
  }
  const result=new Map<string,Required<Hit>>();
  for(const stream of streams.values()){
    stream.sort((a,b)=>a.clip!.start-b.clip!.start);
    let previous:RecordItem[]=[],current:RecordItem[]=[];
    for(const next of stream){
      if(current.length&&current[0].clip!.start!==next.clip!.start){previous=current;current=[]}
      current.push(next);
      for(const row of previous)if(row.code!.id!==next.code!.id)
        result.set(JSON.stringify([row.id,next.id]),{row,next});
    }
  }
  return Array.from(result.values());
}
export const pairKey=({row,next}:Required<Hit>)=>JSON.stringify([row.code!.id,next.code!.id]);

export function evidenceIndex(study:Study,origin:Observation,seedIds:string[],tags:string[]=[]){
  const primaryIds=new Set(resolveReadings(study).assignments.map(a=>a.id));
  const records=collectEvidence(study,{tags});
  const seed=new Set(seedIds);
  const primary=(r:RecordItem)=>!r.clip||primaryIds.has(r.id);
  const shared=new Set(records.flatMap(r=>r.code&&seed.has(r.id)&&primary(r)?[r.code.id]:[]));
  const patterns=new Map(pairs(records.filter(r=>r.task?.id===origin.id&&primary(r)))
    .filter(({row,next})=>seed.has(row.id)&&seed.has(next.id)).map(pair=>[pairKey(pair),pair]));
  const people=participantLabels(study.participants);
  const repeats=repeatedTasks(study.observations);
  const candidates=records.filter(r=>r.participant!==origin.participantId||
    (r.task?r.task.id!==origin.id:!!r.material&&!appliesTo(r.material,origin)));
  const sequences=pairs(candidates.filter(primary)).filter(pair=>patterns.has(pairKey(pair)));
  const hits:Hit[]=candidates.map(row=>({row}));
  const labels=new Map<string,string>();
  for(const r of candidates){
    const context=r.task?[conditionTask(r.task,study),repeatLabel(repeats,r.task.id)]:[r.scope];
    labels.set(r.id,[people.get(r.participant),...context].filter(Boolean).join(' · '));
  }
  return {hits,sequences,shared,patterns,labels,origin,records,primary};
}

type EvidenceIndex=ReturnType<typeof evidenceIndex>;
type ScopeOptions=Pick<Options,'scope'|'sameTask'>;

function inScope(row:RecordItem,origin:Observation,{scope,sameTask}:ScopeOptions){
  if(scope==='tasks')return row.participant===origin.participantId;
  return row.participant!==origin.participantId&&(!sameTask||row.task?.task===origin.task);
}

// A single code picker only needs distinct choices within the selected task scope.
export function evidenceChoices(index:EvidenceIndex,scope:ScopeOptions){
  const rows=index.hits.filter(h=>inScope(h.row,index.origin,scope));
  const codes=new Set(rows.flatMap(({row})=>row.code?[row.code.id]:[]));
  const hasNotes=rows.some(({row})=>!row.code);
  const sharedDiffers=index.shared.size>0&&rows.some(({row})=>
    !row.code||!index.shared.has(row.code.id)||!index.primary(row));
  const sequences=new Set(index.sequences.filter(h=>inScope(h.row,index.origin,scope)).map(pairKey));
  return {codes,sharedDiffers,showCodes:codes.size>1||hasNotes,sequences};
}

export function searchEvidence(index:ReturnType<typeof evidenceIndex>,options:Options){
  const {hits,sequences,shared,origin,labels}=index;
  const {mode,query,codeId}=options;
  const matches=evidenceQuery(query);
  const rows=mode==='sequence'?sequences:hits;
  return rows.filter(({row,next})=>{
    if(!inScope(row,origin,options))return false;
    if(mode==='shared'&&(!row.code||!shared.has(row.code.id)||!index.primary(row)))return false;
    if(next&&options.pattern&&pairKey({row,next})!==options.pattern)return false;
    if(codeId&&row.code?.id!==codeId&&next?.code?.id!==codeId)return false;
    const context=[labels.get(row.id),row.participant,row.task?.task].join(' ');
    return matches(row,context+' '+[next?.code?.label,next?.memo,next?.file].join(' '));
  }).sort((a,b)=>{
    const x=a.row,y=b.row;
    return Number(y.task?.task===origin.task)-Number(x.task?.task===origin.task)||
      Number(y.task?.condition===origin.condition)-Number(x.task?.condition===origin.condition)||
      labels.get(x.id)!.localeCompare(labels.get(y.id)!,undefined,{numeric:true})||
      x.participant.localeCompare(y.participant)||(x.task?.id??'').localeCompare(y.task?.id??'')||
      (x.clip?.start??x.timing?.start??Infinity)-(y.clip?.start??y.timing?.start??Infinity);
  });
}

// Preserve the order in which books and codes first appear, even for interleaved imports.
export function evidenceBooks<T>(items:T[],codeOf:(item:T)=>RecordItem['code']){
  const books=new Map<string,T[]>();
  for(const item of items){
    const code=codeOf(item);
    const book=code?bookOf(code):'';
    if(!books.has(book))books.set(book,[]);
    books.get(book)!.push(item);
  }
  return Array.from(books,([book,items])=>({book,items}));
}

// Group repeated matches without losing their individual preview and source targets.
export function matchGroups(hits:Hit[]){
  const contexts=new Map<string,Map<string,Hit[]>>();
  for(const hit of hits){
    const {row,next}=hit;
    const context=JSON.stringify([row.participant,row.task?.id,row.task?'':row.scope]);
    if(!contexts.has(context))contexts.set(context,new Map());
    const groups=contexts.get(context)!;
    const key=JSON.stringify([row.code?.id,next?.code?.id]);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key)!.push(hit);
  }
  return Array.from(contexts,([key,groups])=>({key,groups:Array.from(groups.values())}));
}

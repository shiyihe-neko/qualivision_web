import {compareClusterNames} from './clusterGroups';
import {participantLabel,taskLabel} from './model';
import {conditionTask} from './taskContext';
import type {Code, Row, Study} from './model';
import type {Entry} from './clipRelations';
import {bookOf,primaryCode,streamKey} from './codeGroups';
import {transitions} from './analysisPatterns';

export const units={total:'Total',participant:'Per participant',task:'Per task',minute:'Per minute'};
export type Unit=keyof typeof units;
export type Settings={
  unit:Unit; duration:boolean; splitTypes?:boolean; frequency:'Bars'|'Heatmap'|'Box plot';
  share:'Pie'|'Sunburst'|'Stacked'; branch:string[]; stackTotals:boolean;
  transition:'Count'|'Probability'|'Flow'|'Difference'; left:string;right:string;
};
export const initialSettings:Settings={unit:'total',duration:false,frequency:'Bars',share:'Pie',
  branch:[],stackTotals:false,transition:'Count',left:'',right:''};
// Only choose a default when the user changes grouping. Manual chart choices
// stay in place while the other filters change.
export function frequencyLayout(groups:number,codes:number,current:Settings['frequency']):Settings['frequency']{
  if(current==='Box plot')return current;
  return groups>=5||groups>=3&&codes>=3?'Heatmap':'Bars';
}
export type Section={key?:string;label:string;rows:Row[];marks:Entry[];people:number;minutes:number};
// An empty selection means all. Multiple values on the same axis are alternatives.
export function selectedRuns(rows:Row[],participantIds:string[],taskNames:string[],conditionNames:string[]=[],requireAllTasks=false){
  const people=new Set(participantIds),tasks=new Set(taskNames),conditions=new Set(conditionNames);
  const selected=rows.filter(r=>(!people.size||people.has(String(r.participant)))&&(!tasks.size||tasks.has(String(r.task)))
    &&(!conditions.size||conditions.has(String(r.condition))));
  if(!requireAllTasks||tasks.size<2)return selected;
  const key=(r:Row)=>JSON.stringify([r.participant,r.condition_label||'Condition',r.condition]);
  const coverage=new Map<string,Set<string>>();
  for(const row of selected){
    const id=key(row);
    if(!coverage.has(id))coverage.set(id,new Set());
    coverage.get(id)!.add(String(row.task));
  }
  return selected.filter(r=>coverage.get(key(r))!.size===tasks.size);
}
// Count the options users can switch to, keeping the other pickers in effect.
export function runCounts(rows:Row[],axis:'participant'|'task'|'condition',ids:string[],names:string[],conditions:string[]=[]){
  const counts=new Map<string,number>();
  for(const row of selectedRuns(rows,axis==='participant'?[]:ids,axis==='task'?[]:names,axis==='condition'?[]:conditions)){
    const key=String(row[axis]);
    counts.set(key,(counts.get(key)??0)+1);
  }
  return counts;
}
export function runContext(rows:Row[]){
  const unique=(key:string)=>[...new Set(rows.map(r=>String(r[key]??'')).filter(v=>v&&v!=='Unspecified'))];
  const people=unique('participant'),tasks=unique('task');
  return {
    people:people.length,tasks:tasks.length,
    label:[people.length===1&&people[0],tasks.length===1&&tasks[0]].filter(Boolean).join(' · ')
  };
}
// Offer comparisons only when the current selection has actual groups to compare.
export function comparisonOptions(rows:Row[],condition:string,custom=false){
  const options:Record<string,string>={overall:'Overall'};
  const value=(r:Row,k:string)=>String(r[k]??'').trim();
  const distinct=(key:string)=>new Set(rows.map(r=>value(r,key)).filter(v=>v&&v!=='Unspecified')).size;
  for(const [key,label] of Object.entries({participant:'Participant',condition,task:'Task',group:'Participant group'})){
    if(distinct(key)>1)options[key]=label;
  }
  // A different session ID for each participant alone does not imply repeated sessions.
  const first=new Map<string,string>();
  for(const row of rows){
    const person=value(row,'participant'),session=value(row,'session');
    if(!person||!session||session==='Unspecified')continue;
    if(first.has(person)&&first.get(person)!==session){options.session='Session';break}
    first.set(person,session);
  }
  if(custom&&distinct('execution_order')>1)options.execution_order='Execution order';
  return options;
}
export function labels(row:Row,by:string){
  if(by==='overall')return ['Overall'];
  if(by==='tag')return [...new Set(String(row.participant_tags||'Untagged').split(', '))];
  if(by==='observation_id')return [[row.participant,conditionTask({condition:String(row.condition??''),task:String(row.task??'')}),'Trial '+row.trial,row.session].join(' · ')];
  return [String(row[by]||(by==='group'?'No group assigned':'Unspecified'))];
}
// Pass only eligible observations. Reviewed tasks with no marks remain valid denominators.
export function groupDisplayName(study:Study,by:string,label:string){
  if(by==='participant')return participantLabel(study,label);
  if(by==='task'){
    const name=taskLabel(study,label);
    return study.observations.some(o=>o.task!==label&&taskLabel(study,o.task)===name)?name+' · '+label:name;
  }
  return label;
}
export function sections(rows:Row[],marks:Entry[],by:string,study?:Study){
  const groups=new Map<string,Section>(),index=new Map<string,Entry[]>();
  for(const m of marks){
    const id=m.clip.observationId;
    if(!index.has(id))index.set(id,[]);
    index.get(id)!.push(m);
  }
  for(const row of rows)for(const label of labels(row,by)){
    const key=by==='observation_id'?String(row.observation_id):label;
    if(!groups.has(key))groups.set(key,{label,rows:[],marks:[],people:0,minutes:0});
    const g=groups.get(key)!;
    g.rows.push(row);
    g.minutes+=Number(row.observed_seconds)/60;
    for(const mark of index.get(String(row.observation_id))??[])g.marks.push(mark);
  }
  return [...groups].map(([key,g])=>{
    const row=g.rows[0];
    const label=study&&by==='observation_id'?[participantLabel(study,String(row.participant)),
      conditionTask({condition:String(row.condition??''),task:String(row.task??'')},study),'Trial '+row.trial,row.session].join(' · ')
      :study?groupDisplayName(study,by,g.label):g.label;
    return {...g,...(study?{key}:{}),label,people:new Set(g.rows.map(r=>r.participant)).size};
  })
    .sort((a,b)=>by.startsWith('cluster_')?compareClusterNames(a.label,b.label):a.label.localeCompare(b.label,'en',{numeric:true}));
}
export function divisor(g:Section,unit:Unit){
  return unit==='participant'?g.people:unit==='task'?g.rows.length:unit==='minute'?g.minutes:1;
}
export function distinctMarks(ms:Entry[]){
  return [...new Map(ms.map(m=>[JSON.stringify([m.code.id,m.clip.id]),m])).values()];
}
export const weight=(m:Entry,duration:boolean)=>duration?(m.clip.end??m.clip.start)-m.clip.start:1;
export function cell(t:ReturnType<typeof transitions>,a:string,b:string){
  const row=t.matrix.get(a),count=row?.get(b)??0;
  const out=[...row?.values()??[]].reduce((n,x)=>n+x,0);
  return {count,out,probability:out?count/out:null};
}
export function distribution(values:number[]){
  if(!values.length)return null;
  const xs=[...values].sort((a,b)=>a-b);
  const q=(p:number)=>{const k=p*(xs.length-1),i=Math.floor(k);return xs[i]+(k-i)*(xs[Math.ceil(k)]-xs[i])};
  return {min:xs[0],q1:q(.25),median:q(.5),q3:q(.75),max:xs.at(-1)!};
}
export type AnalysisScope={book:string;key:string;name:string};
// Keep the initial choice stable across participant filters, measurements and grouping.
// Explicit choices, including a stream that currently has no marks, always take priority.
export function analysisOptions(study:Study,book='',stream='',codeId='all',includeText=false){
  const codes=study.codes.filter(c=>(includeText||!c.textOnly)&&!c.deletedAt&&!c.archived&&!c.variantOf);
  const used=new Set(study.assignments.map(a=>a.codeId));
  const scopes=new Map<string,AnalysisScope>();
  for(const c of codes)scopes.set(streamKey(c),{book:bookOf(c),key:streamKey(c),name:bookOf(c)});
  const books=[...new Set(codes.map(bookOf))];
  const requested=codes.find(c=>c.id===codeId)??codes.find(c=>streamKey(c)===stream);
  const primary=codes.filter(c=>primaryCode(study,c));
  const chosenBook=requested?bookOf(requested):books.includes(book)?book:
    bookOf(primary.find(c=>used.has(c.id))??primary[0]??codes.find(c=>used.has(c.id))??codes[0]??{});
  const streams=[...scopes.values()].filter(s=>s.book===chosenBook);

  const selected=requested?scopes.get(streamKey(requested)):
    streams[0];
  return {books,streams,selected,groups:[...scopes.values()]};
}

export type Tree={
  id:string;name:string;color:string;kind:'root'|'code'|'direct';
  value:number;children:Map<string,Tree>;marks:Entry[];
};
function node(kind:Tree['kind'],id:string,name:string,color:string):Tree{
  return {kind,id,name,color,value:0,children:new Map(),marks:[]};
}

// A summary may include an existing branch. Never move an explicitly parented
// code or choose arbitrarily between two summaries to fit a circular chart.
function codeParents(codes:Code[]){
  const byId=new Map(codes.map(c=>[c.id,c]));
  const parents=new Map<string,Code>();
  const summaries=new Map<string,Code[]>();
  for(const c of codes){
    if(c.archived||c.deletedAt)continue;
    for(const id of c.synthesizedFrom??[]){
      const source=byId.get(id);
      if(source&&streamKey(source)===streamKey(c))summaries.set(id,[...summaries.get(id)??[],c]);
    }
  }
  for(const c of codes){
    const candidates=summaries.get(c.id);
    const parent=c.parentId?byId.get(c.parentId):candidates?.length===1?candidates[0]:undefined;
    if(parent&&!parent.deletedAt&&streamKey(c)===streamKey(parent))parents.set(c.id,parent);
  }
  return parents;
}

export function hierarchy(study:Study,marks:Entry[],scope:AnalysisScope,layout:'codebook'|'code',duration:boolean){
  const matches=(c:Code)=>bookOf(c)===scope.book&&streamKey(c)===scope.key;
  const parents=codeParents(study.codes.filter(matches));
  const branches=new Set([...parents.values()].map(c=>c.id));
  const root=node('root',scope.key,scope.name,'');
  function add(parent:Tree,part:Tree,m:Entry,v:number){
    if(!parent.children.has(part.id))parent.children.set(part.id,part);
    const n=parent.children.get(part.id)!;
    n.value+=v;n.marks.push(m);
    return n;
  }
  for(const m of distinctMarks(marks)){
    const {code}=m,v=weight(m,duration);
    if(!matches(code)||v<=0)continue;
    root.value+=v;root.marks.push(m);
    let current=root;
    const chain=[code];
    if(layout==='codebook'){
      const seen=new Set([code.id]);
      for(let parent=parents.get(code.id);parent&&!seen.has(parent.id);parent=parents.get(parent.id)){
        seen.add(parent.id);chain.unshift(parent);
      }
    }
    for(const c of chain)current=add(current,node('code',c.id,c.label,c.color),m,v);
    if(layout==='codebook'&&branches.has(code.id)){
      // Split direct labels from descendant totals, even if only one group has children in use.
      add(current,node('direct','direct:'+code.id,code.label,code.color),m,v);
    }
  }
  function sort(n:Tree){
    n.children=new Map([...n.children].sort(([,a],[,b])=>Number(b.kind==='direct')-Number(a.kind==='direct')
      ||a.name.localeCompare(b.name,'en',{numeric:true})));
    n.children.forEach(sort);
  }
  sort(root);return root;
}

// A single navigation path is applied to all comparison panels. Absent branches
// stay empty in their panel instead of silently reverting it to the whole group.
export function focusBranches(roots:Tree[],path:string[]){
  let visible:(Tree|undefined)[]=roots;
  const crumbs:Tree[]=[];
  for(const id of path){
    const children=visible.map(t=>t?.children.get(id));
    const branch=children.find(t=>t?.children.size);
    if(!branch)break;
    crumbs.push(branch);visible=children;
  }
  return {crumbs,visible};
}

import {transitions} from './analysisPatterns';
import {distinctMarks} from './comparison';
import {entries,type Entry} from './clipRelations';
import {codedSpans} from './compareTimes';
import {participantLabel,type Code,type Row,type Study} from './model';
import {bookOf} from './codeGroups';
import {strata} from './statistics';
import {descendantIds} from './analysisData';

export type Proximity='Overlap'|'Within'|'Same task';
export type Feature={id:string;label:string;color?:string;codes:string[]};
export type Profile={id:string;label:string;values:number[];rows:Row[];codes:string[]};
export const avg=(values:number[])=>values.reduce((s,x)=>s+x,0)/values.length;
export function indexMarks(marks:Entry[]){
  const tasks=new Map<string,Entry[]>();
  for(const m of distinctMarks(marks)){
    const id=m.clip.observationId;
    if(!tasks.has(id))tasks.set(id,[]);
    tasks.get(id)!.push(m);
  }
  return tasks;
}
function near(a:Entry,b:Entry,mode:Proximity,seconds:number){
  const x=a.clip,y=b.clip;
  if(mode==='Same task')return true;
  if(mode==='Within')return Math.max(x.start,y.start)-Math.min(x.end??x.start,y.end??y.start)<=seconds;
  if(x.start===y.start)return true;
  return x.start<y.start?(x.end??x.start)>y.start:(y.end??y.start)>x.start;
}
// One hit per task for each pair. Retain matching source marks, not a Cartesian product of clips.
export function cooccurrences(marks:Entry[],left:Code[],right:Code[],mode:Proximity,seconds:number){
  const aIds=new Set(left.map(c=>c.id)),bIds=new Set(right.map(c=>c.id));
  const result=new Map<string,Map<string,Entry[]>>();
  for(const [task,list] of indexMarks(marks)){
    const byCode=new Map<string,Entry[]>();
    for(const m of list){
      if(!byCode.has(m.code.id))byCode.set(m.code.id,[]);
      byCode.get(m.code.id)!.push(m);
    }
    for(const [a,x] of byCode)if(aIds.has(a))for(const [b,y] of byCode)if(bIds.has(b)&&a!==b){
      const key=JSON.stringify([a,b]);
      const matching=mode==='Same task'?[...x,...y]:[
        ...x.filter(m=>y.some(n=>near(m,n,mode,seconds))),...y.filter(n=>x.some(m=>near(m,n,mode,seconds)))];
      if(!matching.length)continue;
      if(!result.has(key))result.set(key,new Map());
      result.get(key)!.set(task,matching);
    }
  }
  return (a:string,b:string)=>result.get(JSON.stringify([a,b]))??new Map<string,Entry[]>();
}

export function phases(study:Study,rows:Row[],marks:Entry[],codes:Code[],bins:number,coverage:boolean){
  const tasks=new Map(study.observations.map(t=>[t.id,t]));
  const selected=rows.flatMap(r=>tasks.get(String(r.observation_id))??[]).filter(t=>t.end>t.start);
  const series=new Map(codes.map(c=>[c.id,Array.from({length:bins},()=>({value:0,items:[] as Entry[]}))]));
  const index=indexMarks(marks);
  for(const t of selected){
    const width=(t.end-t.start)/bins;
    const groups=new Map<string,Entry[]>();
    for(const m of index.get(t.id)??[]){
      const cells=series.get(m.code.id);
      if(!cells)continue;
      if(!coverage){
        const bin=Math.floor((m.clip.start-t.start)/width);
        if(cells[bin]){cells[bin].items.push(m);cells[bin].value++}
      }else if(m.clip.end!==undefined){
        if(!groups.has(m.code.id))groups.set(m.code.id,[]);
        groups.get(m.code.id)!.push(m);
      }
    }
    for(const [id,list] of groups)series.get(id)!.forEach((cell,i)=>{
      const start=t.start+width*i,end=t.start+width*(i+1);
      const hits=list.filter(m=>m.clip.start<end&&m.clip.end!>start);
      cell.items.push(...hits);
      cell.value+=100*codedSpans(hits,{start,end}).total/width;
    });
  }
  for(const cells of series.values())for(const cell of cells)cell.value/=selected.length||1;
  return series;
}

export type Behavior='Count'|'Duration'|'Transitions'|'Presence'|'Combined';
export function featureTable(study:Study,rows:Row[],codes:Code[],behavior:Behavior,sequence:Study=study):{fields:Feature[];records:Row[]}{
  if(behavior==='Combined'){
    const records=rows.map(r=>({...r})),fields:Feature[]=[];
    for(const measure of ['Count','Duration','Transitions'] as const){
      const part=featureTable(study,rows,codes,measure,sequence);
      for(const f of part.fields){
        fields.push({...f,label:f.label+(measure==='Duration'?' (s)':measure==='Count'?' (count)':'')});
        for(let i=0;i<records.length;i++)records[i][f.id]=part.records[i][f.id];
      }
    }
    return {records,fields};
  }
  const ids=new Set(codes.flatMap(c=>behavior==='Transitions'?[c.id]:[...descendantIds(study,c.id)])),tasks=new Set(rows.map(r=>String(r.observation_id)));
  const marks=behavior==='Transitions'?new Map<string,Entry[]>():indexMarks(entries(study).filter(m=>tasks.has(m.clip.observationId)&&ids.has(m.code.id)));
  const observations=new Map(study.observations.map(o=>[o.id,o]));
  const fields=new Map<string,Feature>();
  const records=rows.map(r=>({...r}));
  const index=new Map(records.map(r=>[String(r.observation_id),r]));
  if(behavior==='Transitions'){
    const all=entries(sequence).filter(m=>tasks.has(m.clip.observationId)&&!m.code.archived&&!m.code.deletedAt&&!m.code.textOnly&&!m.code.variantOf&&bookOf(m.code)===bookOf(codes[0]??{}));
    for(const {from,to} of transitions(all,ids).edges){
      const a=from[0].code,b=to[0].code,id=JSON.stringify(['edge',a.id,b.id]);
      fields.set(id,{id,label:a.label+' → '+b.label,color:a.color,codes:[a.id,b.id]});
      const row=index.get(from[0].clip.observationId)!;
      row[id]=Number(row[id]??0)+1;
    }
  }else for(const code of codes){
    if(behavior==='Duration'&&code.kind==='point')continue;
    const id=JSON.stringify([behavior,code.id]);
    const included=descendantIds(study,code.id);
    fields.set(id,{id,label:code.label,color:code.color,codes:[...included]});
    for(const [key,list] of marks){
      const ms=list.filter(m=>included.has(m.code.id));
      if(!ms.length)continue;
      index.get(key)![id]=behavior==='Duration'?codedSpans(ms,observations.get(key)!).total:behavior==='Presence'?1:new Set(ms.map(m=>m.clip.id)).size;
    }
  }
  for(const r of records)for(const key of fields.keys())r[key]??=0;
  return {fields:[...fields.values()],records};
}

export function profiles(study:Study,records:Row[],features:Feature[],byCode:boolean,byTask=false){
  const complete=records.filter(r=>features.every(f=>Number.isFinite(r[f.id])));
  const people=[...strata(complete,'participant')].map(([id,rows]):Profile=>({
    id,label:participantLabel(study,id),rows,codes:[],
    values:features.map(f=>avg(rows.map(r=>Number(r[f.id]))))
  }));
  if(!byCode)return {samples:people,columns:features,missing:records.length-complete.length};
  const basis=byTask?complete.map(r=>({id:String(r.observation_id),
    label:[participantLabel(study,String(r.participant)),r.condition,r.task,r.trial].filter(Boolean).join(' · '),values:features.map(f=>Number(r[f.id]))})):people;
  const columns=basis.map(p=>({id:p.id,label:p.label,codes:[] as string[]}));
  const samples=features.map((f,j):Profile=>({...f,values:basis.map(p=>p.values[j]),rows:complete.filter(r=>Number(r[f.id])>0)}));
  return {samples,columns,missing:0};
}

export type Branch={id:number;leaves:number[];height:number;children?:[Branch,Branch]};
// UPGMA. Distances between groups are weighted by the number of original observations.
export function hierarchyTree(samples:number[][]){
  const n=samples.length;
  if(n<2||n>500||!samples[0].length)return null;
  if(!samples.every(row=>row.length===samples[0].length&&row.every(Number.isFinite)))return null;
  // Normalize magnitudes before centering to avoid under/overflow. A change of
  // units must not drop a nonconstant variable through an absolute cutoff.
  const columns=samples[0].map((_,i)=>{
    const peak=Math.max(...samples.map(row=>Math.abs(row[i])))||1;
    const values=samples.map(row=>row[i]/peak),center=avg(values);
    const differences=values.map(v=>v-center);
    const scale=Math.hypot(...differences)/Math.sqrt(n);
    return {differences,scale};
  });
  if(!columns.some(c=>c.scale>0))return null;
  const z=samples.map((_,i)=>columns.map(c=>c.scale>0?c.differences[i]/c.scale:0));
  const active=new Map<number,Branch>(z.map((_,i)=>[i,{id:i,leaves:[i],height:0}]));
  const d=z.map(()=>new Float64Array(n));
  for(let i=0;i<n;i++)for(let j=0;j<i;j++)d[i][j]=d[j][i]=Math.sqrt(z[i].reduce((s,v,k)=>s+(v-z[j][k])**2,0));
  const cuts:Branch[]=[];
  while(active.size>1){
    let a=0,b=0,min=Infinity;
    const keys=[...active.keys()];
    for(let i=0;i<keys.length;i++)for(let j=i+1;j<keys.length;j++){
      const v=d[keys[i]][keys[j]];
      if(v<min){a=keys[i];b=keys[j];min=v}
    }
    const x=active.get(a)!,y=active.get(b)!;
    const node:Branch={id:n+cuts.length,leaves:x.leaves.concat(y.leaves),height:min,children:[x,y]};
    for(const k of keys)if(k!==a&&k!==b)d[a][k]=d[k][a]=(d[a][k]*x.leaves.length+d[b][k]*y.leaves.length)/node.leaves.length;
    active.delete(b);active.set(a,node);cuts.push(node);
  }
  const root=cuts.at(-1)!;
  return {root,z};
}
export function cutTree(root:Branch,k:number){
  const groups=[root];
  while(groups.length<k){
    const next=groups.reduce((a,b)=>a.id>b.id?a:b);
    if(!next.children)break;
    groups.splice(groups.indexOf(next),1,...next.children);
  }
  return groups;
}

// Reusable result rows keep figure exports and later analysis assistants on the same sample.
export function groupAverages(samples:Profile[],key:string){
  const values=samples.flatMap(s=>{
    const points=s.rows.filter(r=>Number.isFinite(r[key])).map(r=>Number(r[key]));
    return points.length?[avg(points)]:[];
  });
  return {n:values.length,value:values.length?avg(values):null};
}

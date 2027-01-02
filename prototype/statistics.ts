import jStat from 'jstat';
import type {Row} from './model';
import {describe} from './analysisPatterns';
import {distribution} from './comparison';

const mean=(xs:number[])=>xs.reduce((s,x)=>s+x,0)/xs.length;
export function strata(rows:Row[],by:string){
  const out=new Map<string,Row[]>();
  for(const row of rows){
    const key=by==='overall'?'Overall':String(row[by]||(by==='group'?'No group assigned':'Unspecified'));
    if(!out.has(key))out.set(key,[]);
    out.get(key)!.push(row);
  }
  return out;
}
function personMeans(rows:Row[],key:string){
  const people=strata(rows,'participant'),values=new Map<string,number>();
  for(const [id,runs] of people){
    const xs=runs.map(r=>r[key]).filter((v):v is number=>Number.isFinite(v));
    if(xs.length)values.set(id,mean(xs));
  }
  return values;
}
export function describeGroup(rows:Row[],metric:string,perPerson:boolean){
  const runs=rows.map(r=>r[metric]).filter((v):v is number=>Number.isFinite(v));
  const people=personMeans(rows,metric);
  const xs=perPerson?[...people.values()]:runs;
  return {n:xs.length,people:people.size,missing:rows.length-runs.length,runs:runs.length,
    ...describe(xs),...distribution(xs)};
}
const pValue=(t:number,df:number)=>Math.min(1,2*jStat.studentt.cdf(-Math.abs(t),df));
export function compareGroups(left:Row[],right:Row[],key:string,design?:'paired'|'independent'){
  // Determine overlap before excluding missing values. A missing measure must not turn a repeated design into independent groups.
  const ids=new Set(left.map(r=>r.participant));
  const overlap=right.some(r=>ids.has(r.participant));
  if(design==='independent'&&overlap)throw Error('Shared participants cannot be treated as independent groups.');
  const paired=design?design==='paired':overlap;
  const a=personMeans(left,key),b=personMeans(right,key);
  const common=[...a.keys()].filter(id=>b.has(id));
  const xs=paired?common.map(id=>a.get(id)!):[...a.values()];
  const ys=paired?common.map(id=>b.get(id)!):[...b.values()];
  const info={paired,nA:xs.length,nB:ys.length,excluded:new Set([...left,...right].map(r=>r.participant)).size-(paired?xs.length:xs.length+ys.length)};
  const A=describe(xs),B=describe(ys);
  if(!A||!B||A.sd===null||B.sd===null)return {...info,estimate:undefined,reason:paired?
    'At least two participants need valid values in both groups.':'Each group needs at least two different participants with valid values.'};
  const va=A.sd**2/A.n,vb=B.sd**2/B.n;
  const diff=paired?describe(xs.map((x,i)=>x-ys[i])):null;
  const se=diff?diff.sd!/Math.sqrt(diff.n):Math.sqrt(va+vb);
  if(!Number.isFinite(se)||se<=10*Number.EPSILON*Math.max(Math.abs(A.mean),Math.abs(B.mean)))
    return {...info,estimate:undefined,reason:paired?'The paired differences have no usable variation.':'The group values have no usable variation.'};
  const df=diff?diff.n-1:(va+vb)**2/(va**2/(A.n-1)+vb**2/(B.n-1));
  const difference=diff?.mean??(A.mean-B.mean),t=difference/se,margin=jStat.studentt.inv(.975,df)*se;
  return {...info,reason:undefined,estimate:{meanA:A.mean,meanB:B.mean,difference,t,df,p:pValue(t,df),low:difference-margin,high:difference+margin}};
}

export function correlation(rows:Row[],x:string,y:string){
  const valid=rows.filter(r=>Number.isFinite(r[x])&&Number.isFinite(r[y]));
  const points=[...strata(valid,'participant')].map(([id,runs])=>({
    id,x:mean(runs.map(r=>Number(r[x]))),y:mean(runs.map(r=>Number(r[y])))
  }));
  const n=points.length,info={points,n,missing:rows.length-valid.length};
  if(x===y)return {...info,estimate:undefined,reason:'Choose two different measures.'};
  if(n<3)return {...info,estimate:undefined,reason:'At least three participants need paired values.'};
  const mx=mean(points.map(p=>p.x)),my=mean(points.map(p=>p.y));
  let xx=0,yy=0,xy=0;
  for(const p of points){xx+=(p.x-mx)**2;yy+=(p.y-my)**2;xy+=(p.x-mx)*(p.y-my)}
  if(!xx||!yy)return {...info,estimate:undefined,reason:'Both measures need to vary across participants.'};
  const r=Math.max(-1,Math.min(1,xy/Math.sqrt(xx*yy)));
  const p=Math.abs(r)===1?0:pValue(r*Math.sqrt((n-2)/(1-r*r)),n-2);
  return {...info,reason:undefined,estimate:{r,p}};
}

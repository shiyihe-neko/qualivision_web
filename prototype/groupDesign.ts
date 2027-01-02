import type {Row} from './model';
import {inputToken} from './analysisDependencies';
import {compareGroups,describeGroup} from './statistics';
export type GroupDesign={version:1;method:'paired'|'independent';scope:string;exploratory?:boolean};
export function validGroupDesign(value:unknown):value is GroupDesign{
 const v=value as GroupDesign;return !!v&&Object.keys(v).every(k=>['version','method','scope','exploratory'].includes(k))&&v.version===1&&['paired','independent'].includes(v.method)&&typeof v.scope==='string'&&!!v.scope&&(v.exploratory===undefined||typeof v.exploratory==='boolean');
}
const people=(rows:Row[])=>new Set(rows.map(r=>String(r.participant)));
export function groupSample(left:Row[],right:Row[],key:string){
 const a=people(left),b=people(right),validA=people(left.filter(r=>Number.isFinite(r[key]))),validB=people(right.filter(r=>Number.isFinite(r[key])));
 const paired=[...validA].filter(id=>validB.has(id));
 return {left:a.size,right:b.size,shared:[...a].filter(id=>b.has(id)).length,validLeft:validA.size,validRight:validB.size,pairs:paired.length,
   pairedExcluded:new Set([...a,...b]).size-paired.length,independentExcluded:a.size+b.size-validA.size-validB.size};
}
export function groupDesignScope(left:Row[],right:Row[],key:string,context:unknown){
 const rows=(rs:Row[])=>rs.map(r=>[r.participant,r.observation_id??null,Number.isFinite(r[key])]).sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
 return inputToken([context,key,rows(left),rows(right)]);
}
export function confirmGroupDesign(left:Row[],right:Row[],key:string,context:unknown,method:GroupDesign['method'],exploratory=false):GroupDesign{
 const sample=groupSample(left,right,key);
 if(method==='independent'&&sample.shared)throw Error('Shared participants cannot be treated as independent groups. Use complete pairs or change the selection.');
 if(method==='paired'&&!sample.shared)throw Error('There are no shared participants to pair. Choose independent groups or change the selection.');
 return {version:1,method,scope:groupDesignScope(left,right,key,context),...exploratory?{exploratory:true}:{}};
}
export function groupComparison(left:Row[],right:Row[],key:string,context:unknown,design:GroupDesign|undefined,legacy=false,descriptiveOnly=false){
 const sample=groupSample(left,right,key),scope=groupDesignScope(left,right,key,context);
 const state=!design?(legacy?'legacy':'confirm'):!validGroupDesign(design)||design.scope!==scope?'changed':'confirmed';
 if(state==='confirmed')confirmGroupDesign(left,right,key,context,design!.method,design!.exploratory);
 const paired=state==='confirmed'?design!.method==='paired':state==='legacy'&&sample.shared>0;
 const valid=(rs:Row[])=>rs.filter(r=>Number.isFinite(r[key]));
 const a=valid(left),b=valid(right),aIds=people(a),bIds=people(b);
 const includedLeft=paired?a.filter(r=>bIds.has(String(r.participant))):a;
 const includedRight=paired?b.filter(r=>aIds.has(String(r.participant))):b;
 return {sample,scope,state,paired,includedLeft,includedRight,summary:[describeGroup(includedLeft,key,true),describeGroup(includedRight,key,true)],
   test:!descriptiveOnly&&(state==='legacy'||state==='confirmed')?compareGroups(left,right,key,state==='confirmed'?design!.method:undefined):undefined};
}

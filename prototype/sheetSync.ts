import {isStudy,participantLabel,type Study} from './model';
import {preserveFrozenReports} from './reportVersions';
import {reportSentences,sentenceKey} from './sentenceReview';

export type SyncChoice='local'|'remote';
export type SyncConflict={path:string;label:string;base:unknown;local:unknown;remote:unknown};
const same=(a:unknown,b:unknown):boolean=>{
  if(Object.is(a,b))return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  const ka=Object.keys(a),kb=Object.keys(b);
  return ka.length===kb.length&&ka.every(k=>Object.hasOwn(b,k)&&same((a as Record<string,unknown>)[k],(b as Record<string,unknown>)[k]));
};
export const sameProject=(a:Study,b:Study)=>same(a,b);
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);

export function sheetConflictLabel(study:Study,conflict:SyncConflict){
  let path:string[];try{path=JSON.parse(conflict.path)}catch{return conflict.label}
  const intentField=(field:string|undefined)=>({kind:'Comparison purpose',reason:'Comparison reason',decision:'Comparison decision'} as Record<string,string>)[field??'']??'Comparison purpose';
  if(path[0]==='evidenceInspections')return 'Evidence inspection · '+(path[2]==='target'?'Checked source range':path.at(-1));
  if(path[0]==='analysisResults'&&path[2]==='comparisonInputs')return (study.analysisResults?.find(a=>a.id===path[1])?.title||'Analysis')+' · Saved comparison inputs';
  if(path[0]==='views'&&path[2]==='planComparison'&&path[3]==='intent')return [study.views.find(v=>v.id===path[1])?.name||'Saved view',intentField(path[4])].join(' · ');
  if(path[0]==='analysisResults'&&path[2]==='recipe'&&path[3]==='settings'){
    const title=study.analysisResults?.find(a=>a.id===path[1])?.title||'Analysis';
    if(path[4]==='planComparison'&&path[5]==='intent')return [title,intentField(path[6])].join(' · ');
    if(path[4]==='stats.design')return [title,({method:'Study design',scope:'Confirmed sample',exploratory:'Exploratory test'} as Record<string,string>)[path[5]]??'Study design'].join(' · ');
    if(path[4]==='stats.descriptiveOnly')return title+' · Descriptive comparison';
  }
  if(path[0]==='report'&&path[1]==='findings'&&path[3]==='sentenceChecks'){
    const finding=study.report?.findings.find(f=>f.id===path[2]),check=finding?.sentenceChecks?.find(c=>c.id===path[4]);
    const index=finding&&check?reportSentences(finding.interpretation).findIndex(s=>s.key===sentenceKey(check.anchor)):-1;
    const field=({quoteNote:'Quote check note',numbers:'Number checks',sourceIds:'Source links',contextOnly:'Context-only decision',review:'Review decision',anchor:'Sentence wording'} as Record<string,string>)[path[5]]??'Sentence check';
    return [finding?.title||'Finding',index>=0?'Sentence '+(index+1):check?'Earlier wording':'Sentence check',field].join(' · ');
  }
  if(path[0]==='datasets'){
    const d=study.datasets.find(d=>d.id===path[1]);if(!d)return conflict.label;
    if(path[2]==='measures'){
      const m=d.measures?.find(m=>m.id===path[3]);
      const field=({unit:'Unit',role:'Column type',label:'Display name',aliases:'Former names'} as Record<string,string>)[path[4]]??path[4];
      return [d.name,m?.label??'Column',field].filter(Boolean).join(' · ');
    }
    if(path[2]==='rows'){
      const task=d.grain==='observation'?study.observations.find(o=>o.id===path[3]):undefined;
      const row=task?[participantLabel(study,task.participantId),task.task,task.trial?'Attempt '+task.trial:''].filter(Boolean).join(' · '):participantLabel(study,path[3]);
      return [d.name,row,d.measures?.find(m=>m.key===path[4])?.label??path[4]].filter(Boolean).join(' · ');
    }
    return [d.name,path.at(-1)].join(' · ');
  }
  return conflict.label;
}

// Conservative three-way merge. Lists without stable IDs remain atomic.
// This detects divergence; it is not a distributed transaction or a remote lock.
export function mergeSheetProject(base:Study,local:Study,remote:Study,choices:Record<string,SyncChoice>={}){
  if(base.id!==local.id||base.id!==remote.id)throw Error('These versions belong to different projects.');
  const conflicts:SyncConflict[]=[];
  let localChanges=0,remoteChanges=0;
  function conflict(path:string[],b:unknown,l:unknown,r:unknown){
    const key=JSON.stringify(path);conflicts.push({path:key,label:path.join(' › '),base:b,local:l,remote:r});
    return choices[key]==='remote'?r:l;
  }
  function walk(b:unknown,l:unknown,r:unknown,path:string[],rowKey?:string):unknown{
    // Legacy projects omit optional record lists. Two first edits still have
    // stable record IDs; absence is the empty baseline for merging these lists.
    if(b===undefined&&['evidenceInspections','operations','aiProposals','sourceVersions','edits','clipEvents','revisions','reportVersions','sentenceChecks'].includes(path.at(-1)??'')&&Array.isArray(l)&&Array.isArray(r))b=[];
    if(same(l,r))return l;
    if(same(l,b)){remoteChanges++;return r}
    if(same(r,b)){localChanges++;return l}
    // A saved computational slice is one coherent input edition. Never splice
    // different coding/sample/engine snapshots into a fictitious third edition.
    if(path[0]==='analysisResults'&&path[2]==='comparisonInputs')return conflict(path,b,l,r);
    if(path[0]==='evidenceInspections'&&path[2]==='target')return conflict(path,b,l,r);
    if(object(b)&&object(l)&&object(r)){
      const result:Record<string,unknown>={};
      for(const key of new Set([...Object.keys(b),...Object.keys(l),...Object.keys(r)])){
        if(['__proto__','prototype','constructor'].includes(key))throw Error('Unsupported field in spreadsheet.');
        const value=walk(b[key],l[key],r[key],[...path,key],key==='rows'&&typeof l.key==='string'&&l.key===r.key&&l.key===b.key?l.key:undefined);
        if(value!==undefined)result[key]=value;
      }
      return result;
    }
    if(Array.isArray(b)&&Array.isArray(l)&&Array.isArray(r)){
      const key=rowKey??'id';
      const keyed=(items:unknown[])=>items.every(item=>object(item)&&typeof item[key]==='string')&&new Set(items.map(item=>(item as Record<string,unknown>)[key])).size===items.length;
      if(keyed(b)&&keyed(l)&&keyed(r)){
        const maps=[b,l,r].map(items=>new Map(items.map(item=>[(item as Record<string,unknown>)[key] as string,item])));
        const ids=(items:unknown[])=>items.map(item=>String((item as Record<string,unknown>)[key]));
        const common=ids(b).filter(id=>maps[1].has(id)&&maps[2].has(id));
        const orders=[b,l,r].map(items=>ids(items).filter(id=>common.includes(id)));
        if(!same(orders[1],orders[0])&&!same(orders[2],orders[0])&&!same(orders[1],orders[2]))return conflict(path,b,l,r);
        const primary=same(orders[1],orders[0])?r:l;
        const order=[...new Set([...ids(primary),...ids(l),...ids(r),...ids(b)])];
        return order.flatMap(id=>{
          const value=walk(maps[0].get(id),maps[1].get(id),maps[2].get(id),[...path,id]);
          return value===undefined?[]:[value];
        });
      }
    }
    return conflict(path,b,l,r);
  }
  const study=walk(base,local,remote,[]) as Study;
  const unresolved=conflicts.filter(c=>!Object.hasOwn(choices,c.path));
  let editionsValid=true;try{preserveFrozenReports(base,study)}catch{editionsValid=false}
  return {study,conflicts,unresolved,localChanges,remoteChanges,valid:editionsValid&&isStudy(study)};
}

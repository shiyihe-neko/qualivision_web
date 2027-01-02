import type {Study,Row} from './model';
import {validRecipe,type ReportRecipe} from './reportRecipe';
import {analysisDependencies,validDependencyManifest,type DependencyManifest} from './analysisDependencies';

// A frozen partition by stable participant ID. Never replace the project's experimental groups.
export type ClusterSet={
  id:string;name:string;created:string;source:string;variables:string[];
  analysis?:{version:1;algorithm:'average-euclidean-zscore-v1';recipe:ReportRecipe;dependencies:DependencyManifest};
  groups:{name:string;ids:string[]}[];
};
export type GroupDestination='Code summary'|'Timeline'|'Statistics'|'Outcomes';
export const outsideCluster='Not clustered';

export function validClusterSets(sets:ClusterSet[]|undefined,people:Set<string>){
  if(sets===undefined)return true;
  if(!Array.isArray(sets))return false;
  const ids=new Set<string>(),names=new Set<string>();
  const text=(s:unknown)=>typeof s==='string'&&!!s.trim();
  for(const set of sets){
    if(!set||typeof set.id!=='string'||!/^cluster_[a-zA-Z0-9_-]+$/.test(set.id)||ids.has(set.id)||
      !text(set.name)||names.has(set.name.trim().toLowerCase())||!text(set.created)||!text(set.source)||
      !Array.isArray(set.variables)||!set.variables.length||!set.variables.every(text)||
      !Array.isArray(set.groups)||!set.groups.length)return false;
    ids.add(set.id);names.add(set.name.trim().toLowerCase());
    if(set.analysis&&(!set.analysis||set.analysis.version!==1||set.analysis.algorithm!=='average-euclidean-zscore-v1'||!validRecipe(set.analysis.recipe)||!validDependencyManifest(set.analysis.dependencies)))return false;
    const used=new Set<string>(),labels=new Set([outsideCluster.toLowerCase(),'unspecified','no group assigned']);
    for(const g of set.groups){
      if(!g||!text(g.name)||labels.has(g.name.trim().toLowerCase())||!Array.isArray(g.ids)||!g.ids.length)return false;
      labels.add(g.name.trim().toLowerCase());
      for(const id of g.ids){
        if(!people.has(id)||used.has(id))return false;
        used.add(id);
      }
    }
  }
  return true;
}
export function clusterMembers(set:ClusterSet){
  return new Map(set.groups.flatMap(g=>g.ids.map(id=>[id,g.name] as const)));
}
export function compareClusterNames(a:string,b:string){
  return Number(a===outsideCluster)-Number(b===outsideCluster)||a.localeCompare(b,'en',{numeric:true});
}
export function clusterRows(rows:Row[],set?:ClusterSet){
  if(!set)return rows;
  const labels=clusterMembers(set);
  return rows.map((r):Row=>({...r,[set.id]:labels.get(String(r.participant))??outsideCluster})).sort((a,b)=>compareClusterNames(String(a[set.id]),String(b[set.id])));
}
export function clusterOptions(study:Study){
  return (study.clusterSets??[]).map(set=>({id:set.id,label:'Clusters · '+set.name,
    hint:clusterSourceStatus(study,set)+' · '+set.source+' · '+set.variables.join(', ')+' · '+set.groups.map(g=>g.name+' ('+g.ids.length+')').join(', ')}));
}
export function clusterSourceStatus(study:Study,set:ClusterSet){
  if(!set.analysis)return 'Legacy membership · Original recipe unavailable';
  try{const d=analysisDependencies(study,set.analysis.recipe),before=set.analysis.dependencies;return d.engine!==before.engine||d.values!==before.values||d.meaning!==before.meaning?'Source changed · Membership kept':'Source current · Membership fixed'}catch{return 'Source unavailable · Membership kept'}
}
export function withoutClusterParticipant(sets:ClusterSet[]|undefined,id:string){
  return sets?.map(s=>({...s,groups:s.groups.map(g=>({...g,ids:g.ids.filter(x=>x!==id)})).filter(g=>g.ids.length)})).filter(s=>s.groups.length);
}

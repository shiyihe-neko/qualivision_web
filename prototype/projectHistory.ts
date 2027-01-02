import {upgradeIdentities} from './identityRegistry';
import {upgradeSources} from './sourceVersions';
import {isStudy,type Study} from './model';
import {upgradeCodebooks} from './codebookMigration';
import {independentCodes} from './codeUsage';
import {upgradeMaterials} from './materials';
import {migrateSampleToEnglish} from './sampleMigration';
import {version} from '../package.json';

export const appVersion=version;
export type Decision={interaction:string;model:string;at:string;recordingId:string;materialId?:string;
  operation:'transcribe-v1';decision:'requested'|'received'|'draft-saved'|'failed'|'canceled'|'accepted'|'edited'|'declined';
  source?:import('./transcriptionReview').TranscriptionSource;draftText?:string;reviewedText?:string;
  provider?:string;language?:string;estimate?:{currency:string;cost:number;basis:string}};
export type Intent={kind:'import'|'restore'|'checkpoint';from?:string;label?:string};
export type Library={active:string;projects:Study[];intent?:Intent};
type TrackChange={pair:string;task:string;stream:string;labels:string[]};
export type Revision={
  id:string;project:string;parent?:string;at:string;app:string;schema:number;
  actor:{kind:'local'|'system'|'user';id:string};
  kind:Intent['kind']|'created'|'upgrade'|'edit'|'baseline'|'ai-review';
  from?:string;label?:string;areas:string[];decision?:Decision;
  tracks?:TrackChange[];
  counts:{people:number;tasks:number;marks:number};
};
export type Journal={project:string;entries:Revision[]};
type Stored={active:string;projects:Study[];storageVersion?:number;appVersion?:string;journals?:Journal[]};
export const invalid='Cannot safely open this library. Its original data has been kept.';
export function upgradeProject(raw:unknown){
  if(!isStudy(raw))throw Error('Choose a supported QualiVision project with valid links.');
  const study=upgradeSources(upgradeIdentities(independentCodes(upgradeCodebooks(upgradeMaterials(migrateSampleToEnglish(raw))))));
  if(!isStudy(study)||study.id!==raw.id)throw Error(invalid);
  return study;
}
export function validLibrary(lib:Library){
  return Array.isArray(lib.projects)&&lib.projects.length>0&&lib.projects.every(isStudy)&&
    new Set(lib.projects.map(p=>p.id)).size===lib.projects.length&&lib.projects.some(p=>p.id===lib.active);
}
export function parseStored(json:string):Stored{
  const saved=JSON.parse(json);
  if(!saved||!validLibrary(saved))throw Error(invalid);
  if(saved.storageVersion===undefined&&saved.journals===undefined)return saved;
  if(saved.storageVersion!==1||typeof saved.appVersion!=='string'||!Array.isArray(saved.journals)||
    saved.journals.length!==saved.projects.length)throw Error(invalid);
  // An older build must not silently downgrade a newer writer's library.
  const parts=saved.appVersion.split('.').map(Number),current=version.split('.').map(Number);
  if(parts.length!==3||!parts.every(Number.isInteger))throw Error(invalid);
  const index=parts.findIndex((n:number,i:number)=>n!==current[i]);
  if(index>=0&&parts[index]>current[index])throw Error(invalid);
  const seen=new Set<string>();
  for(const p of saved.projects){
    const j=saved.journals.find((v:Journal)=>v.project===p.id);
    if(!j||!Array.isArray(j.entries)||!j.entries.length)throw Error(invalid);
    for(const r of j.entries){
      if(r.project!==p.id||typeof r.id!=='string'||!/^rev_[a-zA-Z0-9-]+$/.test(r.id)||seen.has(r.id)||
        !Array.isArray(r.areas)||!r.areas.every((a:unknown)=>typeof a==='string')||typeof r.actor?.id!=='string'||
        !Number.isFinite(Date.parse(r.at))||!r.counts||typeof r.kind!=='string'||typeof r.app!=='string'||
        (r.tracks!==undefined&&(!Array.isArray(r.tracks)||r.tracks.some((t:TrackChange)=>
          !t||typeof t.stream!=='string'||!Array.isArray(t.labels)||!t.labels.every(x=>typeof x==='string')))))throw Error(invalid);
      seen.add(r.id);
    }
  }
  return saved;
}
export function loadLibrary(json:string|null):Library{
  if(json===null)return {active:'',projects:[]};
  const saved=parseStored(json);
  return {active:saved.active,projects:saved.projects.map(upgradeProject)};
}
const areas:Partial<Record<keyof Study,string>>={
  evidenceInspections:'Inspection checks',operations:'Operations',books:'Codebook',sourceVersions:'Files',title:'Project',participants:'Participants',observations:'Tasks',sessions:'Sessions',codes:'Codebook',
  revisions:'Codebook',assignments:'Coding',evidence:'Clips',materials:'Files',datasets:'Measures',
  views:'Views',analysisResults:'Results',reportVersions:'Report versions',clusterSets:'Clusters',streamPairs:'Coding tracks',
  alternativeBooks:'Alternative books',clipEvents:'Clip events',codingPlans:'Coding plans',transcripts:'Transcripts',report:'Report',workspaceNotes:'Notes',aiReviews:'AI review',aiProposals:'AI proposals'
};
export function changedAreas(a:Study,b:Study){
  return [...new Set((Object.keys(areas) as (keyof Study)[]).filter(k=>a[k]!==b[k]&&JSON.stringify(a[k])!==JSON.stringify(b[k])).map(k=>areas[k]!))];
}
// Keep recent saves, daily anchors and a separate allowance for recovery boundaries.
export function keepRevisions(list:Revision[]){
  const days=new Set<string>();
  let special=0,upgrades=0;
  return list.filter((r,i)=>{
    const day=r.at.slice(0,10),daily=!days.has(day)&&days.size<7;
    days.add(day);
    const pinned=['checkpoint','import','restore'].includes(r.kind)&&++special<=10;
    const migration=['baseline','upgrade'].includes(r.kind)&&++upgrades<=4;
    return i<30||daily||pinned||migration;
  });
}
function trackChanges(before:Study,after:Study){
  const changes:TrackChange[]=[];
  for(const pair of after.streamPairs??[]){
    if(pair.kind!=='coders')continue;
    const old=before.streamPairs?.find(v=>v.id===pair.id);
    for(const task of pair.tasks){
      const previous=old?.tasks.find(t=>t.observationId===task.observationId);
      if(task.at===previous?.at)continue;
      const labels=pair.labels.filter((_,i)=>JSON.stringify(previous?.marks[i])!==JSON.stringify(task.marks[i]));
      changes.push({pair:pair.id,task:task.observationId,stream:pair.stream,labels});
    }
  }
  return changes.length?changes:undefined;
}
export function prepareSave(previous:string|null,next:Library,actor:string){
  if(!validLibrary(next))throw Error(invalid);
  const old=previous===null?undefined:parseStored(previous);
  const upgrading=!!old&&old.appVersion!==version;
  const additions=new Map<string,string>(),remove:string[]=[];
  const journals=next.projects.map(p=>{
    const before=old?.projects.find(x=>x.id===p.id);
    const metadataUpgrade=!!before&&(before.identityVersion!==1&&p.identityVersion===1||before.sourceVersions===undefined&&p.sourceVersions!==undefined);
    const prior=old?.journals?.find(j=>j.project===p.id)?.entries??[];
    const all=prior.slice();
    function add(study:Study,kind:Revision['kind'],extra:Partial<Revision>={}){
      const id='rev_'+crypto.randomUUID();
      const system=kind==='baseline'||kind==='upgrade';
      all.unshift({id,project:p.id,parent:all[0]?.id,at:new Date().toISOString(),app:version,schema:study.schemaVersion,
        actor:system?{kind:'system',id:'migration'}:{kind:'local',id:actor},kind,areas:[],
        counts:{people:study.participants.length,tasks:study.observations.length,marks:study.assignments.length},...extra});
      additions.set(id,JSON.stringify(study));
    }
    if(before&&(!prior.length||upgrading||metadataUpgrade))add(before,'baseline',{app:old?.appVersion??'legacy'});
    const intent=p.id===next.active?next.intent:undefined;
    if(!before)add(p,intent?.kind??'created',intent);
    else if(intent||JSON.stringify(before)!==JSON.stringify(p)){
      const decision=!intent&&(p.aiReviews?.length??0)>(before.aiReviews?.length??0)?p.aiReviews?.at(-1):undefined;
      add(p,intent?.kind??(upgrading||metadataUpgrade?'upgrade':decision?'ai-review':'edit'),{
        ...intent,areas:changedAreas(before,p),decision,tracks:intent?undefined:trackChanges(before,p)
      });
    }
    const entries=keepRevisions(all);
    for(const r of prior)if(!entries.includes(r))remove.push(r.id);
    return {project:p.id,entries};
  });
  if(old?.projects.some(p=>!next.projects.some(x=>x.id===p.id)))throw Error(invalid);
  const json=JSON.stringify({...old,active:next.active,projects:next.projects,storageVersion:1,appVersion:version,journals});
  return {json,journals,additions,remove};
}
export function projectBackup(raw:unknown){
  const doc=raw as {format?:string;revision?:Revision;project?:unknown};
  if(doc?.format!=='qualivision-backup-v1')return {study:upgradeProject(raw),from:undefined};
  const study=upgradeProject(doc.project);
  if(doc.revision?.project!==study.id||typeof doc.revision.id!=='string')throw Error(invalid);
  return {study,from:doc.revision.id};
}

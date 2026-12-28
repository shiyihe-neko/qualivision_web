import {assignedMaterial,blockKey,conditionValue,recordingFor,resolve,unique,type Batch,type Source} from './assignment';
import {alias,type DisplayNames,type Material,type Study} from './model';
import {isShared,placement} from './scopes';
import type {SessionItem} from './sessionImport';

export {suggestedTask} from './taskNaming';

export function withAliases(study:Study,names:DisplayNames):Study{
  return {...study,participants:study.participants.map(p=>{
    const name=alias(names.participants,p.id);
    return name?{...p,name}:p;
  }),taskAliases:{...study.taskAliases,...names.tasks}};
}

// Project the pending assignments without storing files, allocating IDs or requiring a valid import yet.
export function namingPreview(study:Study,batch:Batch,existing:SessionItem[]=[]){
  const participants=unique([...batch.sources.map(f=>f.participant),...existing.map(f=>f.participantId)]);
  const tasks=unique([...batch.tasks,...batch.sources.map(f=>resolve(f,batch))].filter(Boolean));
  const preview:Study={...study,participants:[...study.participants],sessions:[...study.sessions],observations:[...study.observations]};
  for(const id of participants)if(!preview.participants.some(p=>p.id===id))
    preview.participants.push({id,name:id,group:''});
  const files:Material[]=[];
  const groups=new Map<string,Source[]>();
  for(const f of batch.sources){
    if(isShared(placement(f).scope)){
      files.push(assignedMaterial(f,conditionValue(batch,f)));
      continue;
    }
    const key=JSON.stringify([blockKey(f),resolve(f,batch)||f.taskFolder]);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key)!.push(f);
  }
  for(const group of groups.values()){
    const first=group[0],task=resolve(first,batch)||first.taskFolder,condition=conditionValue(batch,first);
    const id='preview-'+first.id,participantId=first.participant;
    const views=[...group.filter(f=>f.purpose==='recording'),...group.filter(f=>f.purpose==='camera')];
    preview.sessions.push({id,participantId,label:task,duration:0,recordings:views.map(f=>({
      id:f.id,label:f.label,path:f.path,src:'',offset:0,kind:f.kind==='audio'?'audio':'video'
    }))});
    preview.observations.push({id,sessionId:id,participantId,task,condition,start:0,end:0,trial:1,reviewed:false});
    for(const f of group){
      const view=placement(f).scope==='recording'?recordingFor(views,f):undefined;
      const file=assignedMaterial(f,condition,id,f.purpose==='transcript'?view?.id:undefined,id,view?.id);
      if(f.purpose==='pending')file.materialRole=undefined;
      files.push(file);
    }
  }
  for(const f of existing){
    const a=f.assignment,session=study.sessions.find(s=>s.recordings.some(r=>r.id===a.recordingTarget));
    files.push({id:f.id,participantId:f.participantId,sessionId:session?.id,path:f.path,label:f.label,kind:f.kind,
      role:f.kind==='text'?'transcript':'reference',scope:'recording',materialRole:a.materialRole,scopeRecordingId:a.recordingTarget,src:''});
  }
  return {study:preview,files,participants,tasks};
}

// A custom numbered prefix (e.g. P001) can be reused without copying the same literal to every row.
export function sequenceName(input:string,from:number,to:number){
  const match=input.match(/^(.*?)(\d+)(\D*)$/);
  if(match){
    const value=Number(match[2])+to-from;
    if(value<0)return '';
    return match[1]+String(value).padStart(match[2].startsWith('0')?match[2].length:1,'0')+match[3];
  }
  const letter=input.match(/^(.*\s)([a-z])$/i);
  if(!letter)return '';
  const value=letter[2].toUpperCase().charCodeAt(0)+to-from;
  if(value<65||value>90)return '';
  const key=String.fromCharCode(value);
  return letter[1]+(letter[2]===letter[2].toLowerCase()?key.toLowerCase():key);
}

// Continue a saved numbering scheme only if the examples agree. Never infer from raw IDs.
export function participantSuggestions(people:Study['participants']){
  const examples=people.flatMap((p,index)=>p.name&&p.name!==p.id&&/\d+$/.test(p.name)?[{name:p.name,index}]:[]);
  const seed=examples[0];
  const consistent=seed&&examples.every(e=>sequenceName(seed.name,seed.index,e.index)===e.name);
  return people.map((p,index)=>{
    if(p.name&&p.name!==p.id)return p.name;
    return (consistent&&sequenceName(seed.name,seed.index,index))||'Participant '+(index+1);
  });
}

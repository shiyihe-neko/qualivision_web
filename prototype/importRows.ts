import {Scope,FileRole,scopeNames,roleNames,toSlot,allowedScopes,isShared} from './scopes';
import {Batch,Purpose,Source,targetFor,unique} from './assignment';

export const titles:Record<Purpose,string>={'task-reference':'Task reference',camera:'Additional recording',shared:'Participant outcome',interview:'Interview script','interview-outcome':'Interview outcome',pending:'Unassigned',recording:'Recording',transcript:'Transcript',outcome:'Outcome',palette:'HEX palette',reference:'Participant reference'};
export function createBatch(sources:Source[],label:string):Batch{
  return {sources,label,condition:'',tasks:unique(sources.map(f=>f.taskFolder).filter(Boolean)),sequences:{}};
}
export function parseOnlineRow(line:string){
  const fields=line.split('\t').map(v=>v.trim());
  const [person,condition,task]=fields;
  const legacy=fields.length===6;
  const [name,link,recordingTarget]=fields.slice(legacy?4:6);
  if(![6,8,9].includes(fields.length)||!person||!name||!link||/[\\/]/.test(person+name))
    throw Error('Paste one tab-separated row per file. Include the filename and URL.');
  const target=task?targetFor(task):'';
  if(legacy){
    if(!Object.hasOwn(titles,fields[3]))throw Error('Unknown role · '+fields[3]);
    return {person,condition,task,name,link,slot:{purpose:fields[3] as Purpose,target}};
  }
  const scope=fields[3].toLowerCase() as Scope;
  // Accept the older project key as well as the role shown in the import table.
  const role=fields[4].toLowerCase();
  const materialRole=role==='outcome'?'submission':role as FileRole;
  if(!Object.hasOwn(scopeNames,scope)||!Object.hasOwn(roleNames,materialRole)||!allowedScopes(materialRole).includes(scope))
    throw Error(name+' · Check scope and role.');
  if(!/^(yes|no|true|false|1|0|)$/i.test(fields[5]))throw Error(name+' · In Outcomes must be yes or no.');
  if(scope!=='recording'&&recordingTarget)throw Error(name+' · Use a recording filename only for Recording scope.');
  const slot=toSlot({scope,materialRole,asOutcome:role==='outcome'&&!fields[5]||/^(yes|true|1)$/i.test(fields[5]),recordingTarget},target);
  return {person,condition:scope==='participant'?'':condition,task:isShared(scope)?'':task,name,link,slot};
}

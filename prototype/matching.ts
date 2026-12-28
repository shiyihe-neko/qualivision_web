import {copySlot,placement,isShared,fileRoles} from './scopes';
import {Batch, Source, Slot, blockKey, checks, roles, templateKey, targetFor, resolve} from './assignment';

// Preserve every part of the path except an isolated participant ID.
// P01 may match P02, but P01 must never consume part of P010.
export function patternKey(s:Source){
  const id=s.originalParticipant||s.participant;
  if(!id)return templateKey(s);
  const parts=s.relative.split(id);
  if(parts.length===1)return templateKey(s);
  const chunks=[parts[0]];
  for(let i=1;i<parts.length;i++){
    if(!/[\p{L}\p{N}]$/u.test(parts[i-1])&&!/^[\p{L}\p{N}]/u.test(parts[i]))chunks.push(parts[i]);
    else chunks[chunks.length-1]+=id+parts[i];
  }
  return chunks.length===1?templateKey(s):JSON.stringify([s.taskFolder,chunks]);
}

export function sourceTask(s:Source,b:Batch){return s.taskFolder||resolve(s,b)}
// Keep the folder (including the task) fixed. Never pair files by list position.
function extensionKey(s:Source){
  const end=s.relative.lastIndexOf('/');
  const leaf=s.relative.slice(end+1);
  const dot=leaf.lastIndexOf('.');
  if(dot<=0||dot===leaf.length-1)return '';
  return 'extension:'+JSON.stringify([s.taskFolder,s.relative.slice(0,end+1),leaf.slice(dot).toLowerCase()]);
}
function frequency(files:Source[],key:(s:Source)=>string){
  const counts=new Map<string,number>();
  for(const file of files){
    const k=key(file);
    counts.set(k,(counts.get(k)??0)+1);
  }
  return counts;
}
// A participant may have completed only a subset of the study tasks.
// Reuse a file's role across folders only if all examples agree. Never copy the task.
const roleKey=(f:Source)=>'task-file:'+patternKey({...f,taskFolder:''});
export function saveRules(files:Source[],allFiles=files){
  const types=frequency(allFiles,extensionKey);
  const paths=frequency(allFiles,patternKey);
  const rules=new Map<string,Slot>(), colliding=new Set<string>();
  for(const s of files){
    if(s.purpose==='pending')continue;
    const slot=copySlot(s);
    if(s.taskFolder){
      const key=roleKey(s),existing=rules.get(key);
      if(placement(s).scope!=='task'||s.target!==targetFor(s.taskFolder)||paths.get(patternKey(s))!==1||
        (existing&&JSON.stringify(placement(existing))!==JSON.stringify(placement(slot))))colliding.add(key);
      else rules.set(key,slot);
    }
    const type=extensionKey(s);
    if(type&&types.get(type)===1)rules.set(type,slot);
    for(const key of new Set([templateKey(s),patternKey(s)])){
      if(rules.has(key))colliding.add(key);
      rules.set(key,slot);
    }
  }
  for(const key of colliding)rules.delete(key);
  return Object.fromEntries(rules);
}

export type Proposal={file:Source;slot:Slot;protected:boolean;reason:string};
export function propose(b:Batch,model:Source,local:boolean,task:string,stored?:Record<string,Slot>,byExtension=false){
  const inScope=(s:Source)=>!task||sourceTask(s,b)===task;
  const current=blockKey(model);
  const {errors:invalid,pending}=checks(b);
  const origin=b.sources.filter(f=>blockKey(f)===current&&inScope(f));
  const blocked=new Set(origin.filter(f=>invalid.has(f.id)).map(patternKey));
  const examples=origin.filter(f=>!invalid.has(f.id));
  const sourceBlock=b.sources.filter(f=>blockKey(f)===current);
  const rules=stored??saveRules(examples,sourceBlock);
  const originTypes=frequency(sourceBlock,extensionKey);
  const targetTypes=frequency(b.sources,s=>blockKey(s)+extensionKey(s));
  const changes:Proposal[]=[],skipped:{file:Source;reason:string}[]=[];
  const canFillRole=(f:Source)=>!task&&!!f.taskFolder&&f.purpose==='pending'&&
    (!f.target||f.target===targetFor(f.taskFolder))&&placement(f).scope==='task';
  const possible=b.sources.filter(f=>(stored||blockKey(f)!==current||canFillRole(f))&&
    (!local||f.condition===model.condition)&&(inScope(f)||(!stored&&!f.taskFolder&&!f.target&&pending.has(f.id))));
  const counts=new Map<string,number>();
  for(const f of possible){
    const id=blockKey(f)+patternKey(f);
    counts.set(id,(counts.get(id)??0)+1);
  }
  for(const f of possible){
    const exact=rules[templateKey(f)],pattern=rules[patternKey(f)];
    const type=extensionKey(f);
    const sharedRole=canFillRole(f)&&!exact&&!pattern?rules[roleKey(f)]:undefined;
    const role=sharedRole?{...sharedRole,target:targetFor(f.taskFolder)}:undefined;
    const fallback=byExtension&&type&&(stored||blockKey(f)!==current)?rules[type]:undefined;
    const slot=exact??pattern??role??fallback;
    const loose=!exact&&!pattern&&!role;
    let reason='';
    if(!stored&&blocked.has(patternKey(f)))reason='Resolve the source conflict first';
    else if(loose&&byExtension&&type&&((!stored&&(originTypes.get(type)??0)>1)||
      (fallback&&(targetTypes.get(blockKey(f)+type)??0)>1)))reason='Multiple files with this extension';
    else if(!slot)reason='No matching path';
    else if(counts.get(blockKey(f)+patternKey(f))!>1)reason='Ambiguous path';
    else if(stored&&task&&!f.taskFolder&&resolve({...f,...slot},b)!==task)reason='Outside selected task';
    else if(!roles(f.kind).includes(slot.purpose)||!fileRoles(f.kind).includes(placement(slot).materialRole))reason='Different file type';
    else if(!isShared(placement(slot).scope)&&!(slot.target.startsWith('task:')?b.tasks.includes(slot.target.slice(5)):
        /^order:[1-9]\d*$/.test(slot.target)&&Number(slot.target.slice(6))<=b.tasks.length))reason='Task unavailable';
    else if(JSON.stringify(placement(f))===JSON.stringify(placement(slot))&&(isShared(placement(slot).scope)||slot.target===f.target))reason='Already matches';
    if(reason||!slot){skipped.push({file:f,reason});continue}
    const protect=f.suggested===false||(f.suggested===undefined&&f.purpose!=='pending');
    changes.push({file:f,slot,protected:protect,reason:exact?'Exact path':pattern?'Participant ID':role?'Same file across tasks':'Unique extension'});
  }
  return {changes,skipped};
}
export function applyProposals(b:Batch,changes:Proposal[],selected:Set<string>){
  const chosen=new Map(changes.filter(c=>selected.has(c.file.id)).map(c=>[c.file.id,c]));
  return {...b,sources:b.sources.map(f=>{
    const change=chosen.get(f.id);
    if(!change||change.file!==f)return f;
    return {...f,...change.slot,suggested:false};
  })};
}

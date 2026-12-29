import {taskNumber} from './taskRepetitions';
import {Placement,placement,copySlot,isShared,allowedScopes,fileRoles,canShow} from './scopes';
import { alias, DisplayNames, isStudy, Material, MaterialKind, Observation, Outcome, Session, Study, uid } from './model';
import { hasTranscriptTimes, parseTimedText } from './materialContent';
import { parsePalette } from './outcomes';
import { validateRecordingCues } from './recordingTranscripts';

export const layouts = {
  participant: 'Participant',
  group: 'Group / Participant',
  task: 'Participant / Task',
  nested: 'Participant / Condition',
  full: 'Participant / Condition / Task',
  groupedTask: 'Group / Participant / Task',
};
export type Layout = keyof typeof layouts;
export type Purpose = 'task-reference' | 'interview-outcome' | 'shared' | 'interview' | 'camera' | 'recording' | 'transcript' | 'outcome' | 'palette' | 'reference' | 'pending';
export interface Slot extends Partial<Placement> { purpose: Purpose; target: string }
export type Axis = 'Tool'|'Condition'|'Group'|'Custom';
export interface Source extends Slot {
  sourceIdentity?:string; suggested?:boolean; originalParticipant?:string;
  id: string; participant: string; condition: string; taskFolder: string;
  relative: string; path: string; label: string; kind: MaterialKind;
  duration: number; fileKey?: string; src?: string; text?: string;
}
export interface Batch {
  names?:DisplayNames;
  axis?:Axis; customLabel?:string; layout?:Layout;
  sources: Source[]; tasks: string[]; sequences: Record<string,string[]>;
  label: string; condition: string; demo?: boolean;
}
export const blockKey = (s: Source) => JSON.stringify([s.participant,s.condition]);
export const templateKey = (s: Source) => JSON.stringify([s.taskFolder,s.relative]);
export const unique = (values:string[]) => [...new Set(values)];
export function splitPath(path:string,layout:Layout) {
  const parts=path.split('/');
  const outer=layout==='group'||layout==='groupedTask';
  const inner=layout==='full'||layout==='nested';
  const taskLevel=['task','full','groupedTask'].includes(layout);
  const dirs=parts.slice(1,-1);
  if(dirs.length<(outer?2:1)) throw Error('Expected '+layouts[layout]+' inside the selected folder. Check '+path);
  const participant=dirs[outer?1:0];
  const condition=outer?dirs[0]:inner?dirs[1]||'':'';
  const taskFolder=taskLevel?dirs[outer||inner?2:1]||'':'';
  if (!participant.trim()) throw Error('Empty participant ID in '+path);
  const relative=parts.slice(2+Number(outer||!!(inner&&condition))+Number(!!taskFolder)).join('/');
  return {participant,condition,taskFolder,relative};
}
export function roles(kind:MaterialKind):Purpose[] {
  const options:Purpose[]=['pending','reference','task-reference'];
  if(kind==='video'||kind==='audio') options.push('recording','camera');
  if(kind==='text') options.push('transcript','palette','interview','interview-outcome');
  if(['image','text','pdf'].includes(kind)) options.push('outcome','shared');
  return options;
}
export const personRole=(p:Purpose)=>['shared','reference','interview','interview-outcome'].includes(p);
export const targetFor = (task:string) => 'task:'+task;
export function resolve(s:Source,b:Batch){
  if(s.purpose==='pending'||isShared(placement(s).scope))return '';
  if(s.target.startsWith('order:'))return b.sequences[blockKey(s)]?.[Number(s.target.slice(6))-1]||'';
  return s.target.startsWith('task:')?s.target.slice(5):'';
}
export function parseSequences(input:string,b:Batch) {
  const sequences={...b.sequences}, seen=new Set<string>();
  const tasks=b.tasks;
  for(const line of input.trim().split(/\r?\n/).filter(l=>l.trim())){
    const [participant,...cols]=line.split(/[\t,]/).map(v=>v.trim());
    const blocks=unique(b.sources.filter(s=>s.participant===participant&&!isShared(placement(s).scope)).map(blockKey));
    const key=cols.length===tasks.length+1?JSON.stringify([participant,cols.shift()]):blocks.length===1?blocks[0]:'';
    if(!blocks.includes(key)||seen.has(key))throw Error('Unknown or ambiguous ID / condition: '+participant);
    const values=cols.map(t=>tasks.includes(t)?t:tasks.filter(x=>x[0].toUpperCase()===t.toUpperCase()).length===1?tasks.find(x=>x[0].toUpperCase()===t.toUpperCase())!:t);
    if(values.length!==tasks.length||unique(values).length!==tasks.length||values.some(t=>!tasks.includes(t)))
      throw Error(participant+' needs each task once. Use full names or unique initials.');
    seen.add(key);sequences[key]=values;
  }
  return sequences;
}
export function assignTemplate(b:Batch,model:string,onlyCondition=false,stored?:Record<string,Slot>){
  const origin=b.sources.filter(s=>blockKey(s)===model);
  const slots=stored??Object.fromEntries(origin.filter(s=>s.purpose!=='pending').map(s=>[templateKey(s),copySlot(s)]));
  let count=0;
  const sources=b.sources.map(s=>{
    const slot=slots[templateKey(s)];
    if(!slot||s.purpose!=='pending'||!roles(s.kind).includes(slot.purpose)||(onlyCondition&&origin[0]?.condition!==s.condition))return s;
    count++;return {...s,...slot};
  });
  return {sources,count};
}
export function axisTitle(b:Pick<Batch,'axis'|'customLabel'>){
  return b.axis==='Custom'?b.customLabel?.trim()||'Condition':b.axis||'Condition';
}
export function conditionValue(b:Batch,f:Source){
  return (b.axis==='Group'?'':f.condition)||b.condition.trim()||'Unspecified';
}
export function recordingFor(group:Source[],f:Source){
  const views=group.filter(v=>v.purpose==='recording'||v.purpose==='camera');
  if(!f.recordingTarget)return views.length===1?views[0]:undefined;
  const matched=views.filter(v=>v.relative===f.recordingTarget);
  return matched.length===1?matched[0]:undefined;
}
export function checks(b:Batch,study?:Study) {
  const errors=new Map<string,string>(), pending=new Set<string>(), keys=new Map<string,Source[]>();
  const trials=new Map<string,Source[]>();
  const memberships=new Map<string,Set<string>>();
  if(b.axis==='Group'){
    for(const p of study?.participants??[])if(p.group&&p.group!=='Ungrouped')memberships.set(p.id,new Set([p.group]));
    for(const f of b.sources)if(f.condition){
      const groups=memberships.get(f.participant)??new Set<string>();
      groups.add(f.condition);memberships.set(f.participant,groups);
    }
  }
  for(const f of b.sources){
    const task=resolve(f,b),a=placement(f);
    if(!allowedScopes(a.materialRole).includes(a.scope)||!fileRoles(f.kind).includes(a.materialRole)||(a.asOutcome&&!canShow(f.kind,a.materialRole)))
      errors.set(f.id,'Check scope and role');
    if(a.scope==='condition'&&conditionValue(b,f)==='Unspecified')errors.set(f.id,'Enter a condition');
    if(f.purpose==='pending'||(!isShared(a.scope)&&(!task||!b.tasks.includes(task)))){
      if(errors.has(f.id))continue;
      pending.add(f.id); continue;
    }
    if(isShared(a.scope)){
      if(f.purpose==='shared'){
        const slot='shared:'+f.participant;
        keys.set(slot,[...(keys.get(slot)??[]),f]);
      }
      continue;
    }
    const k=JSON.stringify([blockKey(f),task]);
    const group=trials.get(k)??[];group.push(f);trials.set(k,group);
    if(['recording','camera'].includes(f.purpose)&&!(f.duration>0&&Number.isFinite(f.duration)))errors.set(f.id,'Check duration');
    if(f.purpose==='camera'||f.purpose==='task-reference'||f.purpose==='transcript')continue;
    // A trial can contain many submissions. Only a repeated source conflicts.
    const slot=f.purpose==='outcome'?JSON.stringify([k,'submission',f.sourceIdentity??f.path]):k+f.purpose;
    const files=keys.get(slot)??[];files.push(f);keys.set(slot,files);
    if(f.purpose==='palette')try{if(!parsePalette(f.text??'').length)throw Error()}catch{errors.set(f.id,'Invalid HEX list')}
  }
  for(const files of keys.values())if(files.length>1){
    const first=files[0],task=resolve(first,b);
    const help:Partial<Record<Purpose,string>>={
      recording:'primary recordings. Set the other files to Additional recording.',
      transcript:'transcripts. Keep one and use Reference for extras.',
      outcome:'copies of the same file. Keep one copy or assign it to a different task.',
      palette:'HEX palettes. Keep one and use Reference for extras.',
      shared:'participant outcomes. Keep one or choose Interview for interviews.'
    };
    for(const f of files)errors.set(f.id,(task||first.participant)+' · '+files.length+' '+help[f.purpose]);
  }
  for(const group of trials.values()){
    const r=group.find(f=>f.purpose==='recording');
    if(!r)for(const f of group.filter(f=>f.purpose==='camera'))errors.set(f.id,'Choose a primary recording first');
    const scripts=new Map<string,Source>();
    for(const f of group){
      const a=placement(f);
      if(a.scope!=='recording'&&f.purpose!=='transcript')continue;
      const view=a.scope==='recording'?recordingFor(group,f):r;
      if(!view&&(a.scope==='recording'||/\.(srt|vtt)$/i.test(f.label)))errors.set(f.id,'Choose a recording in this task');
      if(f.purpose!=='transcript')continue;
      const key=view?.id??'static';
      const other=scripts.get(key);
      if(other)for(const script of [f,other])errors.set(script.id,'Choose one transcript per recording');
      scripts.set(key,f);
      if(view&&/\.(srt|vtt)$/i.test(f.label))try{validateRecordingCues(parseTimedText(f.text??''),view.duration)}catch{errors.set(f.id,'Check timestamps')}
    }
  }
  for(const f of b.sources)if((memberships.get(f.participant)?.size??0)>1)
    errors.set(f.id,'Multiple groups for '+f.participant+'. Edit ID for different people or choose Condition for repeated measures.');
  return {errors,pending,trials};
}
export function assignedMaterial(f:Source,condition:string,sessionId?:string,recordingId?:string,scopeObservationId?:string,scopeRecordingId?:string):Material{
    const {scope,materialRole,asOutcome}=placement(f);
    const interview=materialRole==='interview';
    const supplemental=['outcome','palette','shared'].includes(f.purpose)?undefined:asOutcome;
    const timed=materialRole==='transcript'&&!!sessionId&&hasTranscriptTimes(f.text??'');
    return {id:f.id,participantId:f.participant,sessionId,recordingId,scopeObservationId,scopeRecordingId,
      scope,materialRole,asOutcome:supplemental,...(scope==='condition'?{scopeCondition:condition}:{}),
      ...(interview?{interview,interviewOutcome:asOutcome&&f.kind==='text'}:{}),kind:f.kind,path:f.path,label:f.label,...(f.purpose==='task-reference'?{taskReference:true}:{}),
      src:f.src??'',fileKey:f.fileKey,text:f.text,duration:f.duration||undefined,
      role:['recording','camera'].includes(f.purpose)?'primary':f.kind==='text'?'transcript':'reference',context:recordingId||timed?'task':'independent',
      textMode:timed?'timed':'static',...(recordingId?{transcriptOrigin:'uploaded' as const}:{})};
  }

export function commitBatch(study:Study,b:Batch):Study{
  const {errors,pending,trials}=checks(b,study);
  if(errors.size||pending.size)throw Error('Resolve conflicts and pending files first, or save a draft.');
  const next=structuredClone(study);
  delete next.assignmentDraft;
  next.materials??=[];
  for(const f of b.sources){
    if(!f.participant.trim()||!roles(f.kind).includes(f.purpose))throw Error('Check participant and role for '+f.path);
    const person=next.participants.find(p=>p.id===f.participant);
    const group=b.axis==='Group'?f.condition:'';
    if(!person)next.participants.push({id:f.participant,name:f.participant,group:group||'Ungrouped',tags:[]});
    else if(group)person.group=group;
  }
  for(const f of b.sources.filter(f=>isShared(placement(f).scope))){
    const m=assignedMaterial(f,conditionValue(b,f));
    if(m.scope==='condition')m.scopeConditionLabel=b.axis==='Group'?'Condition':axisTitle(b);
    next.materials.push(m);
    if(f.purpose==='shared'){
      const person=next.participants.find(p=>p.id===f.participant)!;
      if(person.sharedOutcome)throw Error('A participant outcome already exists for '+person.id+'. Replace it in Workspace.');
      person.sharedOutcome={materialId:f.id,colors:[],evidenceIds:[],note:''};
    }
  }
  for(const group of trials.values()){
    const first=group[0],participantId=first.participant,condition=conditionValue(b,first);
    const task=resolve(first,b), pos=(b.sequences[blockKey(first)]??[]).indexOf(task);
    const r=group.find(f=>f.purpose==='recording'), palette=group.find(f=>f.purpose==='palette');
    const [outcome,...others]=group.filter(f=>f.purpose==='outcome');
    const submission=(f?:Source):Outcome=>({
      name:f?.submissionName?.trim()||undefined,materialId:f?.id,colors:[],note:'',evidenceIds:[]
    });
    const matching=next.observations.filter(o=>o.awaitingMaterials===true&&o.participantId===participantId&&o.task===task&&o.condition===condition);
    const slot=matching.length===1?matching[0]:undefined;
    const empty=slot&&next.sessions.find(s=>s.id===slot.sessionId&&!s.duration&&!s.recordings.length);
    const reuse=slot&&empty&&!slot.outcome&&!slot.additionalSubmissions?.length&&!slot.cameraOutcomes&&
      !next.materials.some(m=>m.sessionId===empty.id||m.scopeObservationId===slot.id)&&
      !next.observations.some(o=>o!==slot&&o.sessionId===empty.id);
    const sessionId=reuse?empty.id:uid('session'), duration=r?.duration??0;
    const views=r?[r,...group.filter(f=>f.purpose==='camera')]:[];
    const session:Session={id:sessionId,participantId,label:condition==='Unspecified'?task:condition+' · '+task,duration,recordings:views.map(view=>({
      id:view.id,label:view.label,src:view.src??'',fileKey:view.fileKey,path:view.path,kind:view.kind==='audio'?'audio':'video',duration:view.duration,offset:0}))};
    if(reuse)Object.assign(empty,session);
    else next.sessions.push(session);
    const context={participantId,task,condition,...(b.axis==='Tool'||b.axis==='Custom'?{conditionLabel:axisTitle(b)}:{})};
    const trial:Observation={id:reuse?slot.id:uid('obs'),sessionId,...context,trial:reuse?slot.trial:taskNumber(next.observations,context),
      order:pos>=0?pos+1:undefined,start:0,end:duration,reviewed:false,
      ...(outcome||palette?{outcome:{...submission(outcome),colors:parsePalette(palette?.text??'')}}:{}),
      ...(others.length?{additionalSubmissions:others.map(f=>({id:uid('submission'),value:submission(f)}))}:{})};
    if(reuse){
      delete slot.awaitingMaterials;
      Object.assign(slot,trial);
    }else next.observations.push(trial);
    for(const f of group){
      const view=placement(f).scope==='recording'?recordingFor(group,f):undefined;
      next.materials.push(assignedMaterial(f,condition,sessionId,f.purpose==='transcript'?(view??r)?.id:undefined,trial.id,view?.id));
    }
  }
  if(b.names)applyImportNames(next,b.names,b.sources);
  if(!isStudy(next))throw Error('Check task links and source formats. Nothing imported.');
  return next;
}


// Keep incomplete participant blocks together. No index in the source list determines a trial.
export function splitReady(b:Batch,study?:Study){
  const {errors,pending}=checks(b,study);
  const held=new Set(b.sources.filter(f=>errors.has(f.id)||pending.has(f.id)).map(blockKey));
  const select=(flag:boolean)=>({...b,sources:b.sources.filter(f=>held.has(blockKey(f))===flag)});
  return {ready:select(false),remaining:select(true)};
}
export function remapBlock(b:Batch,source:Source,id:string):Batch{
  const previous=blockKey(source),destination=blockKey({...source,participant:id});
  if(previous===destination)return b;
  if(!id.trim()||b.sources.some(f=>blockKey(f)===destination))throw Error('Use an ID not already assigned within this condition.');
  const sequences={...b.sequences};
  if(sequences[previous])sequences[destination]=sequences[previous];
  delete sequences[previous];
  return {...b,sequences,sources:b.sources.map(f=>blockKey(f)===previous?{...f,originalParticipant:f.originalParticipant??f.participant,participant:id}:f)};
}


// Called only on an uncommitted copy. Use raw names throughout matching and parsing.
export function applyImportNames(next:Study,names:DisplayNames,sources:Source[]){
  const ids=new Set(sources.map(f=>f.id));
  const participants=new Set(sources.map(f=>f.participant));
  for(const p of next.participants){
    const name=alias(names.participants,p.id);
    if(name&&participants.has(p.id))p.name=name;
  }
  for(const o of next.observations){
    const name=alias(names.tasks,o.task);
    if(name&&participants.has(o.participantId))(next.taskAliases??=Object.create(null))[o.task]=name;
  }
  for(const file of [...(next.materials??[]),...next.sessions.flatMap(s=>s.recordings)]){
    const name=alias(names.files,file.id);
    if(name&&ids.has(file.id))file.label=name;
  }
}

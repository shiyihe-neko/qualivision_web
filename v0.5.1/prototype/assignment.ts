import { isStudy, Material, MaterialKind, Observation, Study, uid } from './model';
import { parseTimedText } from './materialContent';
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
export type Purpose = 'interview-outcome' | 'shared' | 'interview' | 'camera' | 'recording' | 'transcript' | 'outcome' | 'palette' | 'reference' | 'pending';
export interface Slot { purpose: Purpose; target: string }
export interface Source extends Slot {
  id: string; participant: string; condition: string; taskFolder: string;
  relative: string; path: string; label: string; kind: MaterialKind;
  duration: number; fileKey?: string; src?: string; text?: string;
}
export interface Batch {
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
  const options:Purpose[]=['pending','reference'];
  if(kind==='video'||kind==='audio') options.push('recording','camera');
  if(kind==='text') options.push('transcript','palette','interview','interview-outcome');
  if(['image','text','pdf'].includes(kind)) options.push('outcome','shared');
  return options;
}
export const personRole=(p:Purpose)=>['shared','reference','interview','interview-outcome'].includes(p);
export const targetFor = (task:string) => 'task:'+task;
export function resolve(s:Source,b:Batch){
  if(s.purpose==='pending'||personRole(s.purpose))return '';
  if(s.target.startsWith('order:'))return b.sequences[blockKey(s)]?.[Number(s.target.slice(6))-1]||'';
  return s.target.startsWith('task:')?s.target.slice(5):'';
}
export function parseSequences(input:string,b:Batch) {
  const sequences={...b.sequences}, seen=new Set<string>();
  const tasks=b.tasks;
  for(const line of input.trim().split(/\r?\n/).filter(l=>l.trim())){
    const [participant,...cols]=line.split(/[\t,]/).map(v=>v.trim());
    const blocks=unique(b.sources.filter(s=>s.participant===participant).map(blockKey));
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
  const slots=stored??Object.fromEntries(origin.filter(s=>s.purpose!=='pending').map(s=>[templateKey(s),{purpose:s.purpose,target:s.target}]));
  let count=0;
  const sources=b.sources.map(s=>{
    const slot=slots[templateKey(s)];
    if(!slot||s.purpose!=='pending'||!roles(s.kind).includes(slot.purpose)||(onlyCondition&&origin[0]?.condition!==s.condition))return s;
    count++;return {...s,...slot};
  });
  return {sources,count};
}
export function checks(b:Batch) {
  const errors=new Map<string,string>(), pending=new Set<string>(), keys=new Map<string,Source[]>();
  const trials=new Map<string,Source[]>();
  for(const f of b.sources){
    const task=resolve(f,b);
    if(f.purpose==='pending'||(!personRole(f.purpose)&&(!task||!b.tasks.includes(task)))){
      pending.add(f.id); continue;
    }
    if(personRole(f.purpose)){
      if(f.purpose==='shared'){
        const slot='shared:'+f.participant;
        keys.set(slot,[...(keys.get(slot)??[]),f]);
      }
      continue;
    }
    const k=JSON.stringify([blockKey(f),task]);
    const group=trials.get(k)??[];group.push(f);trials.set(k,group);
    const slot=k+f.purpose+(f.purpose==='camera'?f.id:'');
    const files=keys.get(slot)??[];files.push(f);keys.set(slot,files);
    if(['recording','camera'].includes(f.purpose)&&!(f.duration>0&&Number.isFinite(f.duration)))errors.set(f.id,'Check duration');
    if(f.purpose==='palette')try{if(!parsePalette(f.text??'').length)throw Error()}catch{errors.set(f.id,'Invalid HEX list')}
  }
  for(const files of keys.values())if(files.length>1)for(const f of files)errors.set(f.id,'Duplicate slot');
  for(const group of trials.values()){
    const r=group.find(f=>f.purpose==='recording');
    if(!r)for(const f of group.filter(f=>f.purpose==='camera'))errors.set(f.id,'Choose a primary recording first');
    for(const f of group.filter(f=>f.purpose==='transcript'&&/\.(srt|vtt)$/i.test(f.label))){
      if(!r)errors.set(f.id,'Needs recording');
      else try{validateRecordingCues(parseTimedText(f.text??''),r.duration)}catch{errors.set(f.id,'Check timestamps')}
    }
  }
  return {errors,pending,trials};
}
export function commitBatch(study:Study,b:Batch):Study{
  const {errors,pending,trials}=checks(b);
  if(errors.size||pending.size)throw Error('Resolve conflicts and pending files first, or save a draft.');
  const next=structuredClone(study);
  delete next.assignmentDraft;
  next.materials??=[];
  for(const f of b.sources){
    if(!f.participant.trim()||!roles(f.kind).includes(f.purpose))throw Error('Check participant and role for '+f.path);
    if(!next.participants.some(p=>p.id===f.participant))next.participants.push({id:f.participant,name:f.participant,group:'Ungrouped',tags:[]});
  }
  function material(f:Source,sessionId?:string,recordingId?:string):Material{
    const timed=!!recordingId&&/\.(srt|vtt)$/i.test(f.label);
    return {id:f.id,participantId:f.participant,sessionId,recordingId,kind:f.kind,path:f.path,label:f.label,
      src:f.src??'',fileKey:f.fileKey,text:f.text,duration:f.duration||undefined,
      role:['recording','camera'].includes(f.purpose)?'primary':f.kind==='text'?'transcript':'reference',context:recordingId?'task':'independent',
      textMode:timed?'timed':'static',...(recordingId?{transcriptOrigin:'uploaded' as const}:{})};
  }
  for(const f of b.sources.filter(f=>personRole(f.purpose))){
    next.materials.push({...material(f),interview:f.purpose==='interview'||f.purpose==='interview-outcome',interviewOutcome:f.purpose==='interview-outcome'});
    if(f.purpose==='shared'){
      const person=next.participants.find(p=>p.id===f.participant)!;
      if(person.sharedOutcome)throw Error('A participant outcome already exists for '+person.id+'. Replace it in Workspace.');
      person.sharedOutcome={materialId:f.id,colors:[],evidenceIds:[],note:''};
    }
  }
  for(const group of trials.values()){
    const first=group[0],participantId=first.participant,condition=first.condition||b.condition.trim()||'Unspecified';
    const task=resolve(first,b), pos=(b.sequences[blockKey(first)]??[]).indexOf(task);
    const r=group.find(f=>f.purpose==='recording'), outcome=group.find(f=>f.purpose==='outcome'), palette=group.find(f=>f.purpose==='palette');
    const sessionId=uid('session'), duration=r?.duration??0;
    const views=r?[r,...group.filter(f=>f.purpose==='camera')]:[];
    next.sessions.push({id:sessionId,participantId,label:condition+' · '+task,duration,recordings:views.map(view=>({
      id:view.id,label:view.label,src:view.src??'',fileKey:view.fileKey,path:view.path,kind:view.kind==='audio'?'audio':'video',duration:view.duration,offset:0}))});
    const previous=next.observations.filter(o=>o.participantId===participantId&&o.condition===condition&&o.task===task);
    const trial:Observation={id:uid('obs'),sessionId,participantId,task,condition,trial:Math.max(0,...previous.map(o=>o.trial))+1,
      order:pos>=0?pos+1:undefined,start:0,end:duration,reviewed:false,
      ...(outcome||palette?{outcome:{materialId:outcome?.id,colors:parsePalette(palette?.text??''),note:'',evidenceIds:[]}}:{})};
    next.observations.push(trial);
    for(const f of group)next.materials.push(material(f,sessionId,f.purpose==='transcript'?r?.id:undefined));
  }
  if(!isStudy(next))throw Error('Check trial links and source formats. Nothing imported.');
  return next;
}


// Keep incomplete participant blocks together. No index in the source list determines a trial.
export function splitReady(b:Batch){
  const {errors,pending}=checks(b);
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
  return {...b,sequences,sources:b.sources.map(f=>blockKey(f)===previous?{...f,participant:id}:f)};
}

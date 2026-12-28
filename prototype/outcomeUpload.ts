import {assignedMaterial,targetFor} from './assignment';
import {materialKind} from './materials';
import {parseTimedText} from './materialContent';
import type {Material,MaterialKind,Observation,Recording,Study} from './model';
import {matchedTranscriptRecording,validateRecordingCues} from './recordingTranscripts';
import {conditionAxis,canShow,fileRoles,isShared,toSlot,type Placement} from './scopes';

export function outcomeFileKind(file:Pick<File,'name'|'size'>){
  const kind=/\.(json|csv|tsv)$/i.test(file.name)?'text':materialKind(file.name);
  if(kind==='video'||kind==='audio')throw Error('Add video or audio in Recordings.');
  if(kind==='file')throw Error('Choose an image, PDF, text or data file.');
  if(kind==='text'&&file.size>2*1024*1024)throw Error('Choose a text file up to 2 MB.');
  return kind;
}

export function uploadPlacement(name:string,recordings:Recording[]):Placement{
  if(/\.(srt|vtt)$/i.test(name)&&recordings.length)
    return {scope:'recording',materialRole:'transcript',asOutcome:true,
      recordingTarget:matchedTranscriptRecording(name,recordings)??(recordings.length===1?recordings[0].id:undefined)};
  return {scope:'task',materialRole:'submission',asOutcome:true};
}

// Use the importer's role and scope mapping, but attach to the current observation.
export function outcomeMaterial(study:Study,o:Observation,placement:Omit<Placement,'asOutcome'>,file:{id:string;label:string;kind:MaterialKind;text?:string},direct:boolean):Material{
  const m=sourceMaterial(study,o,{...placement,asOutcome:true},file);
  // Direct submissions already have a card. Don't recreate it when the card is removed.
  return {...m,asOutcome:direct?undefined:true};
}

export function sourceMaterial(study:Study,o:Observation,a:Placement,file:{id:string;label:string;kind:MaterialKind;text?:string}):Material{
  if(!fileRoles(file.kind).includes(a.materialRole)||!canShow(file.kind,a.materialRole))
    throw Error('Choose a role for this file.');
  const session=study.sessions.find(s=>s.id===o.sessionId);
  const recording=a.scope==='recording'?session?.recordings.find(r=>r.id===a.recordingTarget):undefined;
  if(a.scope==='recording'&&!recording)throw Error('Choose a recording.');
  const script=a.materialRole==='transcript'&&recording;
  if(a.materialRole==='transcript'&&/\.(srt|vtt)$/i.test(file.label)){
    if(!script||!session)throw Error('Choose a recording for these subtitles.');
    validateRecordingCues(parseTimedText(file.text??''),script.duration??session.duration+script.offset);
  }
  const shared=isShared(a.scope);
  const m=assignedMaterial({...toSlot(a,targetFor(o.task)),...file,path:file.label,relative:file.label,
    fileKey:file.id,participant:o.participantId,condition:o.condition,taskFolder:o.task,duration:0},
    o.condition,shared?undefined:o.sessionId,script?script.id:undefined,shared?undefined:o.id,recording?.id);
  // The batch importer creates a separate outcome row. A standalone source needs its own flag.
  return {...m,...(a.scope==='condition'?{scopeConditionLabel:conditionAxis(o)}:{}),asOutcome:a.asOutcome,...(script&&!a.asOutcome?{scopeObservationId:undefined}:{})};
}

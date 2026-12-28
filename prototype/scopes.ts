import type {Material, MaterialKind, Observation} from './model';
import type {Slot, Purpose} from './assignment';

export const scopeNames = {participant:'Participant',condition:'Condition',task:'Task',recording:'Recording'};
export const roleNames = {
  pending:'Unassigned',recording:'Recording',camera:'Additional recording',transcript:'Transcript',
  interview:'Interview',submission:'Outcome',palette:'HEX palette',questionnaire:'Questionnaire',log:'Log',reference:'Reference'
};
export type Scope = keyof typeof scopeNames;
export type FileRole = keyof typeof roleNames;
export interface Placement {submissionName?:string; scope:Scope; materialRole:FileRole; asOutcome:boolean; recordingTarget?:string}
export const isShared=(scope:Scope)=>scope==='participant'||scope==='condition';
export function fileRoles(kind:MaterialKind):FileRole[]{
  const roles:FileRole[]=['pending'];
  if(kind==='video'||kind==='audio')roles.push('recording','camera');
  if(kind==='text')roles.push('transcript','palette');
  if(['text','image','pdf'].includes(kind))roles.push('interview','submission','questionnaire','log');
  return [...roles,'reference'];
}
export function allowedScopes(role:FileRole):Scope[]{
  if(['recording','camera','palette'].includes(role))return ['task'];
  return ['participant','condition','task','recording'];
}
export function canShow(kind:MaterialKind,role:FileRole){
  return ['text','image','pdf'].includes(kind)&&role!=='pending';
}
// Translate old drafts and saved rules without rewriting the user's project.
export function placement(s:Slot):Placement{
  const p=s.purpose;
  const materialRole=s.materialRole??(p==='shared'||p==='outcome'?'submission':p==='interview-outcome'?'interview':p==='task-reference'?'reference':p);
  const scope=s.scope??(['shared','reference','interview','interview-outcome'].includes(p)?'participant':'task');
  return {...(s.submissionName?{submissionName:s.submissionName}:{}),scope,materialRole,asOutcome:s.asOutcome??['shared','interview-outcome','outcome','palette'].includes(p),recordingTarget:s.recordingTarget};
}
export function toSlot(a:Placement,target:string):Slot{
  const {scope,materialRole:role,asOutcome}=a;
  let purpose:Purpose=isShared(scope)?'reference':'task-reference';
  if(role==='pending'||role==='camera'||role==='recording')purpose=role;
  else if(role==='palette'&&asOutcome)purpose='palette';
  else if(role==='submission'&&asOutcome&&scope==='task')purpose='outcome';
  else if(role==='submission'&&asOutcome&&scope==='participant')purpose='shared';
  else if(role==='transcript'&&scope==='recording')purpose='transcript';
  return {...a,submissionName:role==='submission'?a.submissionName:undefined,purpose,target:isShared(scope)?'':target,recordingTarget:scope==='recording'?a.recordingTarget:undefined};
}
export function copySlot(s:Slot):Slot{
  const {purpose,scope,materialRole,asOutcome,recordingTarget}=s;
  return {purpose,scope,materialRole,asOutcome,recordingTarget,submissionName:s.submissionName,target:isShared(placement(s).scope)?'':s.target};
}
export function isInterview(m:Material){
  if(m.materialRole)return m.materialRole==='interview';
  // Older projects used a flag or only a file label for independent interviews.
  return m.interview??(!m.recordingId&&!m.transcriptSessionId&&!/\.json$/i.test(m.label)&&/interview|debrief|访谈/i.test(m.label));
}
export function materialScope(m:Material):Scope{
  return m.scope??(m.interviewOutcome||m.interview?'participant':m.recordingId?'recording':m.sessionId?'task':'participant');
}
export function conditionAxis(o:Pick<Observation,'conditionLabel'>){
  return o.conditionLabel?.trim()||'Condition';
}
// Older files only stored the value. Preserve their original reach when reopening a project.
export function matchesCondition(o:Observation,value?:string,axis?:string){
  return o.condition===value&&(axis===undefined||conditionAxis(o)===axis);
}
export function appliesTo(m:Material,o:Observation){
  if(m.participantId!==o.participantId)return false;
  switch(materialScope(m)){
    case 'participant':return true;
    case 'condition':return matchesCondition(o,m.scopeCondition,m.scopeConditionLabel);
    default:return m.sessionId===o.sessionId&&(!m.scopeObservationId||m.scopeObservationId===o.id);
  }
}
export function scopeCaption(m:Material){
  const scope=materialScope(m);
  return scope==='condition'?'Condition · '+m.scopeCondition:scopeNames[scope];
}

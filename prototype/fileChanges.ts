import {upgradeSources,appendSourceVersion,originalSource} from './sourceVersions';
import {isInterview} from './scopes';
import {originalFilename} from './recordingEvidence';
import {normalizeRelations} from './clipRelations';
import {detachRecordingVersions} from './streamVersions';
import {resetReviews} from './streamReviews';
import {isStudy,Material,Observation,Outcome,Recording,Study,uid} from './model';
import {selectedFileKind,participantMaterials} from './materials';
import {replaceRecording,replaceText} from './workspaceData';
import {parsePalette} from './outcomes';

export type FileChange={next:Study;summary:string};
const amount=(n:number,unit:string)=>n?n+' '+unit+(n===1?'':'s'):'';
function checked(next:Study,summary:string):FileChange{
  if(!isStudy(next))throw Error('This change would break existing links. The original file is unchanged.');
  return {next,summary};
}
// Direct outcomes and older imports can carry a second copy of the display name.
function linkedOutcomes(study:Study){
  return [
    ...study.participants.flatMap(p=>[p.sharedOutcome,...(p.conditionOutcomes??[]).map(c=>c.value)]),
    ...study.observations.flatMap(o=>[o.outcome,...(o.additionalSubmissions??[]).map(x=>x.value),...Object.values(o.cameraOutcomes??{})])
  ].filter((v):v is Outcome=>!!v?.materialId);
}

export function addRecording(study:Study,participantId:string,observationId:string|undefined,recording:Recording){
  const next=structuredClone(study);
  let o=next.observations.find(x=>x.id===observationId&&x.participantId===participantId);
  if(!o&&!observationId&&!next.observations.some(x=>x.participantId===participantId)){
    const sessionId=uid('session');
    next.sessions.push({id:sessionId,participantId,label:'Session 1',recordings:[],duration:0});
    o={id:uid('task'),sessionId,participantId,condition:'Unspecified',task:'Task activity',trial:1,start:0,end:0,reviewed:false};
    next.observations.push(o);
  }
  const session=next.sessions.find(x=>x.id===o?.sessionId);
  if(!o||!session||!recording.duration)throw Error('Choose a playable recording and an existing participant.');
  if(!session.recordings.length&&!session.duration){
    session.duration=recording.duration;
    o.end=session.duration;
  }
  session.recordings.push(recording);
  next.observations.filter(x=>x.sessionId===session.id).forEach(resetReviews);
  return checked(next,'Recording added').next;
}

function clearFileLinks(next:Study,ids:Set<string>){
  for(const e of next.evidence)if(e.linkedMaterialIds)e.linkedMaterialIds=e.linkedMaterialIds.filter(id=>!ids.has(id));
  const linked=(v?:Outcome)=>!!v?.materialId&&ids.has(v.materialId);
  for(const p of next.participants){
    if(linked(p.sharedOutcome))delete p.sharedOutcome;
    p.conditionOutcomes=p.conditionOutcomes?.filter(c=>!linked(c.value));
  }
  for(const o of next.observations){
    if(linked(o.outcome))delete o.outcome;
    o.additionalSubmissions=o.additionalSubmissions?.filter(x=>!linked(x.value));
    for(const [id,v] of Object.entries(o.cameraOutcomes??{}))if(linked(v))delete o.cameraOutcomes![id];
  }
}

export function removeFile(study:Study,m:Material):FileChange{
  if(m.role==='primary')return changeRecording(study,m.id);
  const next=structuredClone(study);
  const item=participantMaterials(next,m.participantId).find(x=>x.id===m.id);
  if(!item)throw Error('This file is no longer available.');
  const count=linkedOutcomes(next).filter(v=>v.materialId===m.id).length;
  const links=next.evidence.filter(e=>e.linkedMaterialIds?.includes(m.id)).length;
  next.materials=next.materials?.filter(x=>x.id!==m.id);
  if(item.transcriptSessionId)next.transcripts=next.transcripts.filter(t=>t.sessionId!==item.transcriptSessionId||t.recordingId!==item.recordingId);
  clearFileLinks(next,new Set([m.id]));
  const impact=[amount(item.annotations?.length??0,'file annotation'),amount(count||Number(!!(item.asOutcome||item.interviewOutcome)),'outcome'),amount(links,'clip link')].filter(Boolean);
  return checked(next,'Delete “'+item.label+'” from the project?\n'+(impact.length?'Also removed — '+impact.join(', ')+'.\n':'')+'The original file stays on disk.');
}

export type FileRename={file:Material;name:string};
export function renameFiles(study:Study,changes:FileRename[]):FileChange{
  const next=structuredClone(study);
  const recordings=new Map(next.sessions.flatMap(s=>s.recordings.map(r=>[r.id,r] as const)));
  const materials=new Map(next.materials?.map(m=>[m.id,m]));
  const labels=new Map<string,string>();
  for(const {file,name} of changes){
    labels.set(file.id,name.trim());
    const label=name.trim();
    if(!label||label.length>140)throw Error('Enter a name of up to 140 characters.');
    const r=recordings.get(file.id),stored=materials.get(file.id);
    // Keep the original source on both copies, including legacy recordings without a path.
    const path=file.path||originalFilename(file);
    if(r){r.path||=path;r.label=label}
    if(stored){
      // Legacy projects inferred interview status from the first label.
      if(stored.kind==='text'&&!stored.materialRole&&stored.interview===undefined&&
        isInterview(stored)!==isInterview({...stored,label}))stored.interview=isInterview(stored);
      stored.path||=path;stored.label=label;
      if(stored.submissionName)stored.submissionName=label;
    }
    else if(!r)(next.materials??=[]).push({...file,path,label});
  }
  for(const v of linkedOutcomes(next))if(labels.has(v.materialId!))v.name=labels.get(v.materialId!);
  return checked(next,'Only display names change. Original files and coding stay intact.');
}
export function renameFile(study:Study,m:Material,name:string){
  return renameFiles(study,[{file:m,name}]);
}

function unlinkClips(o:Observation,ids:Set<string>){
  const values=[o.outcome,...(o.additionalSubmissions??[]).map(x=>x.value),...Object.values(o.cameraOutcomes??{})];
  for(const value of values)if(value)value.evidenceIds=value.evidenceIds.filter(id=>!ids.has(id));
}

// A recording belongs to a session. Shared evidence stays with the remaining views.
export function changeRecording(study:Study,id:string,destination?:string):FileChange{
  const next=structuredClone(study);
  const source=next.sessions.find(s=>s.recordings.some(r=>r.id===id));
  if(!source)throw Error('Recording no longer available.');
  const recording=source.recordings.find(r=>r.id===id)!;
  const tasks=next.observations.filter(o=>o.sessionId===source.id);
  const taskIds=new Set(tasks.map(o=>o.id));
  const versionImpact=detachRecordingVersions(next,taskIds,id);
  const target=destination?next.observations.find(o=>o.id===destination):undefined;
  const to=next.sessions.find(s=>s.id===target?.sessionId);
  if(destination&&(!to||!target||source===to))throw Error('Choose a different session.');
  const only=source.recordings.length===1;
  const linked=(m:Material)=>m.sessionId===source.id&&(m.recordingId===id||m.scopeRecordingId===id||(only&&!!m.transcriptSessionId));
  const files=participantMaterials(study,source.participantId).filter(linked);
  const attached=new Set(files.map(x=>x.id));
  const annotations=files.reduce((sum,m)=>sum+(m.annotations?.length??0),0);
  const removed=new Set<string>();
  let shared=0,notes=0,sharedNotes=0,outcomes=files.filter(m=>m.asOutcome||m.interviewOutcome).length;
  const remaining=source.recordings.filter(r=>r.id!==id);
  if(target&&to){
    if(!to.recordings.length&&!to.duration){
      to.duration=recording.duration??source.duration;
      target.end=to.duration;
    }
    to.recordings.push({...recording,duration:recording.duration??source.duration+recording.offset});
    next.observations.filter(o=>o.sessionId===to.id).forEach(resetReviews);
  }
  const fits=(start:number,end?:number)=>!target||(start>=target.start&&start<target.end&&(end??start)<=target.end);
  next.evidence=next.evidence.filter(e=>{
    if(!taskIds.has(e.observationId)||e.recordingIds&&!e.recordingIds.includes(id))return true;
    const rest=(e.recordingIds??source.recordings.map(r=>r.id)).filter(x=>x!==id);
    if(rest.length){
      shared++;
      if(e.excerpt?.recordingId===id)delete e.excerpt;
      e.recordingIds=rest;e.mediaTimes=e.mediaTimes?.filter(t=>t.recordingId!==id);
      return true;
    }
    removed.add(e.id);
    if(!target)return false;
    if(!fits(e.start,e.end))throw Error('A coded clip falls outside the destination task. Choose a task that covers its timestamps.');
    e.observationId=target.id;e.recordingIds=[id];
    return true;
  });
  if(!target)next.assignments=next.assignments.filter(a=>!removed.has(a.evidenceId));
  next.assignments=normalizeRelations(next).assignments;
  next.workspaceNotes=next.workspaceNotes?.filter(n=>{
    if(!n.observationId||!taskIds.has(n.observationId)||!n.recordingIds?.includes(id))return true;
    n.recordingIds=n.recordingIds.filter(x=>x!==id);
    if(n.recordingIds.length){sharedNotes++;return true}
    notes++;
    if(!target)return false;
    if(!fits(n.start!,n.end))throw Error('A time note falls outside the destination task. Choose a task that covers its timestamps.');
    n.participantId=target.participantId;n.observationId=target.id;n.recordingIds=[id];return true;
  });
  for(const o of tasks){
    resetReviews(o);
    const value=o.cameraOutcomes?.[id];
    if(value){
      outcomes++;
      if(target){
        if(target.cameraOutcomes?.[id])throw Error('Two recording outcomes would overlap at the destination.');
        (target.cameraOutcomes??={})[id]=value;
        value.evidenceIds=value.evidenceIds.filter(k=>removed.has(k));
        if(value.materialId)attached.add(value.materialId);
      }
      delete o.cameraOutcomes![id];
    }
    unlinkClips(o,removed);
    if(only){o.start=o.end=0;delete o.workspaceCuts}
  }
  next.materials=next.materials?.filter(m=>{
    if(m.id!==id&&!attached.has(m.id))return true;
    if(!target||!to)return false;
    m.sessionId=to.id;m.participantId=target.participantId;
    if(m.transcriptSessionId)m.transcriptSessionId=to.id;
    if(m.scopeObservationId)m.scopeObservationId=target.id;
    if(m.id===id)m.materialRole=to.recordings.length>1?'camera':'recording';
    else if(!m.recordingId&&!m.scopeRecordingId){m.scopeRecordingId=id;m.scope='recording'}
    return true;
  });
  next.transcripts=next.transcripts.filter(t=>{
    if(t.sessionId!==source.id||t.recordingId!==id&&(!only||t.recordingId))return true;
    if(!to)return false;
    t.sessionId=to.id;t.recordingId=id;return true;
  });
  if(!target)clearFileLinks(next,new Set([...attached,id]));
  source.recordings=remaining;
  if(only)source.duration=0;
  else if(remaining.length===1&&tasks.length===1&&tasks[0].start===0&&tasks[0].end===source.duration){
    const last=remaining[0],end=(last.duration??source.duration+last.offset)-last.offset;
    if(end>0&&!tasks[0].workspaceCuts?.length&&next.evidence.every(e=>!taskIds.has(e.observationId)||e.start<end&&(e.end??0)<=end)&&
      !next.codingPlans?.some(p=>p.edits.some(e=>e.observationId===tasks[0].id&&e.marks.some(m=>m.clip.start>=end||(m.clip.end??0)>end)))&&
      !next.workspaceNotes?.some(n=>n.observationId===tasks[0].id&&(n.end??n.start??0)>end))
      tasks[0].end=source.duration=end;
  }
  const primary=next.materials?.find(m=>m.id===remaining[0]?.id);
  if(primary)primary.materialRole='recording';
  const affected=[amount(removed.size,'clip'),amount(notes,'time note'),amount(files.length,'linked file'),amount(annotations,'file annotation'),amount(outcomes,'recording outcome')].filter(Boolean);
  const kept=[amount(shared,'shared clip'),amount(sharedNotes,'shared time note')].filter(Boolean);
  const summary=[
    versionImpact,
    affected.length?(target?'Moving with the recording':'Also removed')+' — '+affected.join(', ')+'.':'No linked coding, notes or materials will change.',
    kept.length?'Keeping with other recordings — '+kept.join(', ')+'.':'',
    'Task outcomes and general notes stay in place.',
    only&&study.observations.some(o=>taskIds.has(o.id)&&o.workspaceCuts?.length)?'Playback exclusions on the source task will be cleared.':'',
    only?'The source session will have no recordings. Its tasks will be available without a timeline.':'',
    to&&next.observations.filter(o=>o.sessionId===to.id).length>1?'All tasks in the destination session will share this recording.':'',
    !target?'The original file stays on disk.':'',
  ].filter(Boolean).join('\n');
  return checked(next,summary);
}

export function replaceFile(study:Study,m:Material,key:string,fileName:string,duration:number,text?:string):FileChange{
  const kind=selectedFileKind(fileName);
  if(m.role==='primary'){
    if(kind!=='video'&&kind!=='audio')throw Error('Choose a recording.');
    const result=replaceRecording(study,m.id,key,fileName,duration,kind);
    const session=study.sessions.find(s=>s.id===m.sessionId)!;
    const shared=study.evidence.filter(e=>study.observations.some(o=>o.sessionId===session.id&&o.id===e.observationId)&&
      (e.recordingIds?e.recordingIds.includes(m.id)&&e.recordingIds.length>1:session.recordings.length>1)).length;
    return {...result,summary:result.summary+'\nShared clips kept — '+shared+'.'};
  }
  const outcomeOnly=m.materialRole==='submission'&&['text','image','pdf'].includes(kind);
  if(kind!==m.kind&&!outcomeOnly)throw Error('Choose another '+m.kind+' file for this item.');
  if((kind==='video'||kind==='audio')&&!duration)throw Error('Choose a playable recording.');
  const next=kind==='text'?replaceText(study,m,fileName,text??''):structuredClone(upgradeSources(study));
  const item=next.materials?.find(x=>x.id===m.id);
  if(!item)throw Error('This file is no longer available.');
  if(kind!==m.kind){
    item.kind=kind;item.role=kind==='text'?'transcript':'reference';
    if(kind!=='text'){delete item.text;delete item.textMode;delete item.passageTimes}
  }
  const previous=item.sourceRevision;
  Object.assign(item,{label:fileName,path:fileName,fileKey:key,src:'',duration:duration||undefined});
  if(kind!=='text'){
    appendSourceVersion(next,item,'replace',previous);
    for(const a of item.annotations??[])if(a.anchor)a.anchor={...a.anchor,review:'required'};
  }else {
    const version=next.sourceVersions?.find(v=>v.id===item.sourceRevision);
    if(version)version.fileKey=key;
  }
  if(item.submissionName)item.submissionName=fileName;
  const supplemental=item.asOutcome||item.interviewOutcome;
  if(supplemental){
    // Preserve authored notes and evidence links across source revisions.
  }
  let count=0;
  function update(v?:Outcome){
    if(v?.materialId!==m.id)return;
    count++;v.name=fileName;
  }
  for(const p of next.participants){update(p.sharedOutcome);p.conditionOutcomes?.forEach(c=>update(c.value))}
  for(const o of next.observations){
    update(o.outcome);o.additionalSubmissions?.forEach(x=>update(x.value));Object.values(o.cameraOutcomes??{}).forEach(update);
    if(m.materialRole==='palette'&&o.sessionId===m.sessionId&&(!m.scopeObservationId||m.scopeObservationId===o.id)&&o.outcome){
      const colors=parsePalette(text??'');
      if(!colors.length)throw Error('Choose a file containing HEX colors.');
      o.outcome.colors=colors;
    }
  }
  return checked(next,'Replace '+m.label+' with '+fileName+'?\nRetain '+(m.annotations?.length??0)+' file annotations and keep notes and clip links on '+(count||Number(!!supplemental))+' linked outcomes. Changed source references need review.\nKeep the file assignment, video coding and other files.');
}

// Matching metadata is only a hint. The user confirms the original before committing.
// A revised file, including one with identical metadata, needs the full impact preview.
export function reviewUpload(study:Study,m:Material,key:string,name:string,duration:number,text?:string,revised=false){
  const media=m.kind==='audio'||m.kind==='video';
  const sameDuration=!media||duration>0&&(!m.duration||Math.abs(m.duration-duration)<=0.1);
  const textMatches=m.kind==='text'&&text!==undefined&&(text===m.text||text===originalSource(study,m)?.text);
  const sameText=m.kind!=='text'||textMatches;
  const explicit=study.materials?.find(x=>x.id===m.id&&x.participantId===m.participantId);
  if(!revised&&(name===originalFilename(m)||textMatches)&&sameDuration&&sameText&&(explicit||m.role==='primary')){
    const next=structuredClone(study);
    const recording=m.role==='primary'&&next.sessions.find(s=>s.id===m.sessionId&&s.participantId===m.participantId)?.recordings.find(r=>r.id===m.id);
    if(m.role==='primary'&&!recording)throw Error('This recording is no longer available.');
    if(recording)Object.assign(recording,{fileKey:key,src:''});
    if(explicit)Object.assign(next.materials!.find(x=>x.id===m.id)!,{fileKey:key,src:''});
    const match=media?'The filename and duration match.':m.kind==='text'?'The source text matches. Local text edits are kept.':'The filename matches.';
    return {original:true,change:checked(next,match+' Confirm this is the unchanged original to keep all coding, notes and links.')};
  }
  return {original:false,change:replaceFile(study,m,key,name,duration,text)};
}

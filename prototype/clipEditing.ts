import {clock} from './model';
import {codedIds} from './recordingEvidence';
import type {Assignment,Code,Evidence,Recording,Study} from './model';
import {bookOf,localStream,canRecode} from './codeGroups';
import {codingTargets} from './materials';
import {coverTime} from './playlist';
import {removeEvidence} from './outcomes';

export function codePath(study:Study,c:Code){
  const path=[c.label],seen=new Set([c.id]);
  let parent=c.parentId;
  while(parent&&!seen.has(parent)){
    const node=study.codes.find(x=>x.id===parent);
    if(!node)break;
    path.unshift(node.label);seen.add(parent);parent=node.parentId;
  }
  return [bookOf(c),localStream(c),...path].join(' / ');
}

export function sourceKey(recordings:Recording[],clip:Evidence){
  const ids=codedIds(recordings,clip);
  return recordings.flatMap((r,i)=>ids.includes(r.id)?['#'+(i+1)]:[]).join(' + ')||(recordings.length?'Recording unspecified':'Task time');
}

export function timeLabel(time:number){
  const ms=Math.round(time*1000);
  return [Math.floor(ms/60000),Math.floor(ms/1000)%60].map(n=>String(n).padStart(2,'0')).join(':')+
    (ms%1000?'.'+String(ms%1000).padStart(3,'0').replace(/0+$/,''):'');
}
export const displayClipRange=(e:Evidence)=>clock(e.start)+(e.end===undefined?'':'–'+clock(e.end));
export const clipRange=(e:Evidence)=>timeLabel(e.start)+(e.end===undefined?'':'–'+timeLabel(e.end));

export function overlaps(a:Evidence,b:Evidence){
  if(a.id===b.id||a.observationId!==b.observationId)return false;
  if(a.end===undefined&&b.end===undefined)return a.start===b.start;
  if(a.end===undefined)return a.start>=b.start&&a.start<b.end!;
  if(b.end===undefined)return b.start>=a.start&&b.start<a.end;
  return a.start<b.end&&b.start<a.end;
}

export function editMark(study:Study,assignmentId:string,codeId:string,start:number,end?:number,limit?:number):Study{
  const tag=study.assignments.find(a=>a.id===assignmentId);
  const clip=study.evidence.find(e=>e.id===tag?.evidenceId);
  const o=study.observations.find(x=>x.id===clip?.observationId);
  const session=study.sessions.find(x=>x.id===o?.sessionId);
  const code=study.codes.find(c=>c.id===codeId);
  if(!o||!tag||!clip||!session||!code||code.textOnly||code.archived)throw Error('Select an active code and clip.');
  if(!canRecode(study,assignmentId,study.codes.find(c=>c.id===tag.codeId)!,code))throw Error('Keep alternative coding in its own book.');
  if((end===undefined)!==(clip.end===undefined)||code.kind!==(end===undefined?'point':'interval'))
    throw Error('Choose a code with the same timing type.');
  if(study.assignments.some(a=>a.id!==assignmentId&&a.evidenceId===clip.id&&(a.codeId===codeId||a.alternative?.codeId===codeId)))
    throw Error('This clip already has that code.');
  const bound=limit??o.end;
  if(!Number.isFinite(bound)||!Number.isFinite(start)||start<o.start||start>=bound||
     (end!==undefined&&(!Number.isFinite(end)||end<=start||end>bound)))throw Error('Keep the times inside this task, with the end after the start.');
  const base=bound>o.end&&(end??start)>=o.end?coverTime(study,o,bound):study;
  const moved=start!==clip.start||end!==clip.end;
  const mediaTimes=moved&&clip.recordingIds?.length?codingTargets(session.recordings,clip.recordingIds,start,end):clip.mediaTimes;
  return {...base,
    evidence:moved?base.evidence.map(e=>e.id===clip.id?{...e,start,end,mediaTimes}:e):base.evidence,
    assignments:codeId===tag.codeId?base.assignments:base.assignments.map(a=>a.id===tag.id?{...a,alternative:undefined,codeId,codeVersion:code.version}:a)
  };
}

export function removeMark(study:Study,tag:Assignment){
  if(!study.assignments.some(a=>a.id===tag.id&&a.evidenceId===tag.evidenceId))return study;
  return study.assignments.some(a=>a.id!==tag.id&&a.evidenceId===tag.evidenceId)
    ?{...study,assignments:study.assignments.filter(a=>a.id!==tag.id)}
    :removeEvidence(study,tag.evidenceId);
}

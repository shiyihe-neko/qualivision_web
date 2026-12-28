import {taskLabel,type Observation,type Session,type Study} from './model';
import {shortRecording} from './recordingEvidence';
import {conditionAxis,matchesCondition,type Scope} from './scopes';
import {conditionName} from './taskContext';
import {repeatedTasks,repeatLabel} from './taskRepetitions';

type Link = {value:string;label:string;scope:Scope;recordingTarget?:string};

export function sourceLinks(study:Study,session:Session,current:Observation){
  const rows=study.observations.filter(o=>o.participantId===current.participantId);
  const name=taskLabel(study,current.task).trim();
  const named=!!name&&name!=='Task activity';
  const bySession=(study.template==='sessions'||!named)&&
    new Set(rows.map(o=>o.sessionId)).size===rows.length;
  const unit=bySession?'session':'task';
  const title=bySession?session.label.trim():name;
  const local:Link={value:'task',scope:'task',label:'This '+unit+
    (title&&title!=='Task activity'?' · '+title:'')};
  const participant:Link={value:'participant',scope:'participant',label:'This participant'};
  const options:Link[]=[participant];
  const recordings:Link[]=session.recordings.map(r=>({
    value:'recording:'+r.id,scope:'recording',recordingTarget:r.id,label:shortRecording(session.recordings,r.id)
  }));
  const group=conditionName(current.condition);
  const axis=conditionAxis(current);
  const matches=group?rows.filter(o=>matchesCondition(o,current.condition,axis)):[];
  const repeats=repeatedTasks(matches);
  const sessions=bySession?new Map(study.sessions.map(s=>[s.id,s.label])):undefined;
  const preview=matches.map(o=>{
    const title=sessions?.get(o.sessionId)||taskLabel(study,o.task);
    return {id:o.id,label:[title,repeatLabel(repeats,o.id)].filter(Boolean).join(' · ')};
  });
  const count=preview.length+' '+unit+(preview.length===1?'':'s');
  // A named condition still has its own scope when all current tasks happen to match.
  if(preview.length){
    options.push({value:'condition',scope:'condition',label:'This condition · '+group+' ('+count+')'});
  }
  options.push(local,...recordings);
  return {options,local,participant,unit,preview,count};
}

export function defaultSourceLink(links:ReturnType<typeof sourceLinks>,role?:string,recordingId?:string){
  const recording=role==='transcript'&&recordingId&&links.options.find(link=>link.recordingTarget===recordingId);
  return recording||links.local;
}

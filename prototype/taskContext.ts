import {taskLabel,type Observation,type Study} from './model';

export function conditionName(value?:string){
  const name=value?.trim();
  return !name||name==='Unspecified'?'':name;
}

// A missing condition should leave neither a placeholder nor an extra separator.
export function conditionTask(o:Pick<Observation,'condition'|'task'>,study?:Study){
  const condition=conditionName(o.condition);
  const task=study?taskLabel(study,o.task):o.task;
  if(condition&&task==='Task activity')return condition;
  return condition&&condition!==task?[condition,task].filter(Boolean).join(' · '):task;
}

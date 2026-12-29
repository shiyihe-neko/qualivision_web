import {taskLabel,type Observation,type Study} from './model';

// Older saved views store one condition. An explicit empty list clears that restriction.
export function selectedConditions(scope:{conditionNames?:string[];condition?:string}){
  return scope.conditionNames??(scope.condition?[scope.condition]:[]);
}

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

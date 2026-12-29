import type {Observation,Row} from './model';

import {conditionAxis} from './scopes';
import {conditionName} from './taskContext';

type Task=Pick<Observation,'participantId'|'condition'|'conditionLabel'|'task'>;
export function conditionKey(o:Pick<Task,'condition'|'conditionLabel'>){
  const value=conditionName(o.condition);
  return value?JSON.stringify([conditionAxis(o),value]):'';
}
const key=(o:Task)=>JSON.stringify([o.participantId,conditionKey(o),o.task.trim()]);

// Execution order and repeat number are independent. A legacy trial of 2
// alone is not proof that the task was repeated under this condition.
export function repeatedTasks(observations:Observation[]){
  const groups=new Map<string,Observation[]>();
  for(const o of observations){
    const k=key(o);
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k)!.push(o);
  }
  const numbers=new Map<string,number>();
  for(const group of groups.values()){
    if(group.length<2)continue;
    // Older manual entries may share a number. Break ties by insertion order.
    group.sort((a,b)=>a.trial-b.trial);
    group.forEach((o,i)=>numbers.set(o.id,i+1));
  }
  return numbers;
}

export function taskNumber(observations:Observation[],task:Task,id?:string){
  const k=key(task);
  let highest=0;
  for(const o of observations){
    if(key(o)!==k)continue;
    if(o.id===id)return o.trial;
    highest=Math.max(highest,o.trial);
  }
  return highest+1;
}

export function repeatLabel(numbers:Map<string,number>,id:string){
  return numbers.has(id)?'Attempt '+numbers.get(id):'';
}

// Omit the column altogether when the exported selection has no repeats.
export function repeatField(numbers:Map<string,number>,id:string):Row{
  return numbers.has(id)?{attempt:numbers.get(id)!}:{};
}

export function taskCount(n:number){return n+(n===1?' task':' tasks')}
export function taskMatchLabel(n:number){return n?taskCount(n):'No matches'}

import {participantLabels,type Study,type Observation} from './model';
import {conditionName} from './taskContext';
import {conditionAxis} from './scopes';
import {conditionKey} from './taskRepetitions';

export const natural=(a:string,b:string)=>a.localeCompare(b,'en',{numeric:true});
type Group<T>={key:string;label:string;items:{item:T;tasks:Observation[]}[]};

// Membership comes from tasks, never the participant's independent group field.
// A shared entity occurs once per condition, with only that condition's tasks.
export function conditionGroups<T>(items:T[],tasksFor:(item:T)=>Observation[],projectTasks:Observation[]){
  const axes=new Set(projectTasks.filter(o=>conditionKey(o)).map(conditionAxis));
  const groups=new Map<string,Group<T>>();
  for(const item of items){
    const membership=new Map<string,Observation[]>();
    for(const task of tasksFor(item)){
      const key=conditionKey(task);
      if(!membership.has(key))membership.set(key,[]);
      membership.get(key)!.push(task);
    }
    if(!membership.size)membership.set('',[]);
    for(const [key,tasks] of membership){
      if(!groups.has(key)){
        const label=key?(axes.size>1?conditionAxis(tasks[0])+' · ':'')+conditionName(tasks[0].condition):'No condition';
        groups.set(key,{key,label,items:[]});
      }
      groups.get(key)!.items.push({item,tasks});
    }
  }
  return [...groups.values()].sort((a,b)=>Number(!a.key)-Number(!b.key)||natural(a.label,b.label));
}

export function peopleByCondition(study:Study){
  const names=participantLabels(study.participants);
  const byPerson=new Map<string,Observation[]>();
  for(const task of study.observations){
    if(!byPerson.has(task.participantId))byPerson.set(task.participantId,[]);
    byPerson.get(task.participantId)!.push(task);
  }
  const people=[...study.participants].sort((a,b)=>natural(names.get(a.id)!,names.get(b.id)!));
  return conditionGroups(people,p=>byPerson.get(p.id)??[],study.observations);
}

import {taskLabel,type Observation,type Study} from './model';
import {conditionName} from './taskContext';
import {conditionAxis} from './scopes';
import {conditionKey,repeatedTasks} from './taskRepetitions';

export type WorkspaceOption={id:string;label:string;title?:string};

function groups(rows:Observation[],key:(o:Observation)=>string){
  const map=new Map<string,Observation[]>();
  for(const row of rows){
    const k=key(row);
    if(!map.has(k))map.set(k,[]);
    map.get(k)!.push(row);
  }
  return map;
}

// Each choice points at a real observation so external evidence links and
// changes in the workspace always share the same selection.
function taskTarget(rows:Observation[],current:Observation,attempts:Map<string,number>){
  const task=rows.some(o=>o.task===current.task)?current.task:rows[0].task;
  const matches=rows.filter(o=>o.task===task);
  const n=task===current.task?attempts.get(current.id):undefined;
  return (n&&matches.find(o=>attempts.get(o.id)===n))||matches.find(o=>attempts.get(o.id)===1)||matches[0];
}

export function participantTarget(rows:Observation[],id:string,current?:Observation){
  const candidates=rows.filter(o=>o.participantId===id);
  if(!current||!candidates.length)return candidates[0];
  const sameCondition=candidates.filter(o=>conditionKey(o)===conditionKey(current));
  const pool=sameCondition.length?sameCondition:candidates;
  const first=pool.find(o=>o.task===current.task)??pool[0];
  return taskTarget(pool.filter(o=>conditionKey(o)===conditionKey(first)),current,repeatedTasks(rows));
}

export function workspaceSelection(study:Study,current:Observation){
  const rows=study.observations.filter(o=>o.participantId===current.participantId);
  const byCondition=groups(rows,conditionKey);
  const inCondition=byCondition.get(conditionKey(current))!;
  const byTask=groups(inCondition,o=>o.task);
  const numbers=repeatedTasks(rows);
  const conditions:WorkspaceOption[]=[];
  const tasks:WorkspaceOption[]=[];
  const attempts:WorkspaceOption[]=[];
  const axes=new Set(rows.filter(o=>conditionName(o.condition)).map(conditionAxis));
  for(const [key,items] of byCondition){
    if(!key&&byCondition.size===1)continue;
    const o=items[0];
    const label=key?(axes.size>1?conditionAxis(o)+' · ':'')+conditionName(o.condition):'No condition';
    conditions.push({id:taskTarget(items,current,numbers).id,label});
  }
  const labels=new Map<string,number>();
  for(const task of byTask.keys()){
    const name=taskLabel(study,task);
    labels.set(name,(labels.get(name)??0)+1);
  }
  for(const [task,items] of byTask){
    const name=taskLabel(study,task);
    const label=name==='Task activity'||!name.trim()?'':name;
    if(byTask.size===1&&(!label||label===conditionName(current.condition)))continue;
    tasks.push({id:taskTarget(items,current,numbers).id,title:task,
      label:!label?'No task':labels.get(name)!>1?label+' · '+task:label});
  }
  const runs=byTask.get(current.task)!;
  if(runs.length>1){
    for(const o of runs)attempts.push({id:o.id,label:String(numbers.get(o.id))});
    attempts.sort((a,b)=>Number(a.label)-Number(b.label));
  }
  return {conditions,tasks,attempts};
}

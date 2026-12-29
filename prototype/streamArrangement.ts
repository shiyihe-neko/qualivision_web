import {codingAlternatives} from './clipRelations';
import {sections} from './comparison';
import {participantLabels,type Row,type Study,type Observation,type VersionMark} from './model';
import type {versionOptions} from './streamVersions';

export type Track = ReturnType<typeof versionOptions>[number];
export type CodingItem={id:string;task:Observation;options:{id:string;marks:VersionMark[]}[]};
export type CodingPerson={id:string;name:string;items:CodingItem[]};
export type Arrangement={readings:[string,string][];swappedTasks:string[];order:string[]};

export function codingRows(study:Study,tasks:Set<string>,book:string,scope:Set<string>,track?:Track){
  const labels=participantLabels(study.participants);
  const rows=new Map<string,CodingPerson>();
  const tasksById=new Map(study.observations.map(o=>[o.id,o]));
  function add(taskId:string,id:string,options:CodingItem['options']){
    const task=tasksById.get(taskId);
    if(!task)return;
    const person=task.participantId;
    if(!rows.has(person))rows.set(person,{id:person,name:labels.get(person)??person,items:[]});
    rows.get(person)!.items.push({id,task,options});
  }
  if(track){
    for(const t of track.pair.tasks){
      if(!tasks.has(t.observationId)||!t.reviewed)continue;
      add(t.observationId,t.observationId,t.marks.map((marks,i)=>({id:String(i),marks})));
    }
  }else{
    for(const [id,group] of codingAlternatives(study,tasks,book,scope)){
      add(group[0].clip.observationId,id,group.map(m=>({id:m.tag.id,marks:[m]})));
    }
  }
  const positions=new Map(study.observations.map((o,i)=>[o.id,i]));
  for(const p of rows.values())p.items.sort((a,b)=>positions.get(a.task.id)!-positions.get(b.task.id)!||
    (a.options[0].marks[0]?.clip.start??0)-(b.options[0].marks[0]?.clip.start??0));
  return [...rows.values()].sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true}));
}

export function selectedSides(people:CodingPerson[],draft:Arrangement,track?:Track){
  const picks=new Map(draft.readings),swapped=new Set(draft.swappedTasks);
  const sides=new Map<string,number>();
  for(const {items} of people)for(const row of items){
    sides.set(row.id,track?(swapped.has(row.id)?1-track.side:track.side):
      Math.max(0,row.options.findIndex(o=>o.id===picks.get(row.id))));
  }
  return sides;
}

// Editing a subset must not change hidden tasks or other codebooks.
export function arrangeCoding(people:CodingPerson[],draft:Arrangement,sides:Map<string,number>,track?:Track):Arrangement{
  const picks=new Map(draft.readings),swapped=new Set(draft.swappedTasks);
  for(const {items} of people)for(const row of items){
    const side=sides.get(row.id);
    if(side===undefined||!row.options[side])continue;
    if(track){
      if(side===track.side)swapped.delete(row.id);else swapped.add(row.id);
    }else if(side===0)picks.delete(row.id);
    else picks.set(row.id,row.options[side].id);
  }
  return {...draft,readings:[...picks],swappedTasks:[...swapped]};
}

export function inParticipantOrder<T>(list:T[],order:string[],key:(item:T)=>string){
  if(!order.length)return list;
  const rank=new Map(order.map((id,i)=>[id,i]));
  return [...list].sort((a,b)=>(rank.get(key(a))??order.length)-(rank.get(key(b))??order.length));
}

export function timelineSections(rows:Row[],by:string,study:Study,order:string[]){
  const groups=sections(inParticipantOrder(rows,order,r=>String(r.participant)),[],by,study);
  return by==='participant'?inParticipantOrder(groups,order,g=>String(g.rows[0].participant)):groups;
}

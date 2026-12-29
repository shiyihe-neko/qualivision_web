import {participantMaterials} from './materials';
import {taskLabel,type Material,type Observation,type Study,type Outcome} from './model';
import {conditionTask} from './taskContext';
import {repeatedTasks,repeatLabel} from './taskRepetitions';
import {appliesTo} from './scopes';
import {outcomesFor} from './workspaceData';

type FileSection={label:string;task?:Observation;files:Material[]};

// The overview counts each file once. A single task also shows its shared sources.
export function participantTasks(study:Study,id:string){
  const tasks=study.observations.filter(o=>o.participantId===id);
  const repeats=repeatedTasks(tasks);
  const files=participantMaterials(study,id).sort((a,b)=>Number(b.role==='primary')-Number(a.role==='primary'));
  const outcomes=new Map<string,Outcome>();
  const sections=tasks.map(task=>{
    const repeat=repeatLabel(repeats,task.id);
    const shortLabel=[taskLabel(study,task.task),repeat].filter(Boolean).join(' · ');
    const label=[conditionTask(task,study),repeat].filter(Boolean).join(' · ');
    const linked=new Set<string>();
    for(const {value} of outcomesFor(study,task))if(value?.materialId){
      linked.add(value.materialId);
      outcomes.set(value.materialId,value);
    }
    return {task,label,shortLabel,files:files.filter(m=>linked.has(m.id)||(m.role==='primary'?m.sessionId===task.sessionId:appliesTo(m,task)))};
  });
  const names=new Set(sections.map(s=>s.label));
  if(names.size<sections.length){
    const labels=sections.map(s=>s.label);
    sections.forEach((s,i)=>{if(labels.indexOf(s.label)!==labels.lastIndexOf(s.label)){
      const suffix=' · '+s.task.task+' ('+(i+1)+')';
      s.label+=suffix;s.shortLabel+=suffix;
    }});
  }
  const counts=new Map<string,number>();
  for(const section of sections)for(const m of section.files)counts.set(m.id,(counts.get(m.id)??0)+1);
  const overview:FileSection[]=sections.map(s=>({...s,files:s.files.filter(m=>counts.get(m.id)===1)}));
  const shared=files.filter(m=>(counts.get(m.id)??0)>1);
  const other=files.filter(m=>!counts.has(m.id));
  if(shared.length)overview.push({label:'Shared files',files:shared});
  if(other.length)overview.push({label:tasks.length?'Other files':'Files',files:other});
  return {sections,overview,files,outcomes};
}

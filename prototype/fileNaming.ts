import {suggestedTask} from './taskNaming';
import {type Material,type Study,taskLabel} from './model';
import {participantMaterials} from './materials';
import {materialScope,roleNames} from './scopes';
import {originalFilename} from './recordingEvidence';
import type {FileRename} from './fileChanges';

type NamingContext={person:string;participantId:string;task:string;rawTask:string;condition:string;detail:string};
const uniqueTasks=(s:Study)=>[...new Set(s.observations.map(o=>o.task))];
function context(s:Study,m:Material):NamingContext{
  const index=s.participants.findIndex(p=>p.id===m.participantId);
  const nickname=s.participants[index]?.name?.trim();
  const person=nickname&&nickname!==m.participantId?nickname:'Participant '+(index+1);
  const session=s.sessions.find(x=>x.id===m.sessionId);
  const observations=s.observations.filter(o=>o.sessionId===m.sessionId&&(!m.scopeObservationId||m.scopeObservationId===o.id));
  const tasks=new Set(observations.map(o=>o.task));
  const task=tasks.size===1?observations[0].task:session?.label||'';
  const condition=m.scopeCondition||(observations.length===1?observations[0].condition:'');
  const parts:string[]=[];
  if(condition&&condition!=='Unspecified'&&(!task||s.observations.some(o=>o.participantId===m.participantId&&o.task===task&&o.sessionId!==m.sessionId)))parts.push(condition);
  const view=session?.recordings.findIndex(r=>r.id===(m.recordingId||m.scopeRecordingId||m.id))??-1;
  if(session&&session.recordings.length>1&&view>=0)parts.push((session.recordings[view].kind==='audio'?'Audio ':'Video ')+(view+1));
  if(m.role!=='primary'){
    const ext=originalFilename(m).split('.').pop()?.toUpperCase();
    parts.push(m.materialRole==='submission'&&ext&&ext.length<=5?ext:
      m.materialRole?roleNames[m.materialRole]:m.kind==='text'?'Transcript':m.kind==='image'?'Image':m.kind==='video'?'Video':m.kind==='audio'?'Audio':'File');
  }
  const label=taskLabel(s,task);
  const display=task&&label===task?suggestedTask(task,()=>Math.max(0,uniqueTasks(s).indexOf(task))):label;
  return {person,participantId:m.participantId,rawTask:task,task:display,condition,detail:parts.join(' · ')};
}
function suggested(c:NamingContext){
  return [c.person,c.task,c.detail].filter(Boolean).join(' · ').slice(0,100).trim();
}
export const suggestedFileName=(study:Study,file:Material)=>suggested(context(study,file));

// Substitutions must be complete tokens: P01 never matches the beginning of P010.
function substitute(input:string,from:NamingContext,to:NamingContext){
  const tokens=(['person','participantId','task','rawTask','condition','detail'] as const)
    .filter(key=>from[key]).sort((a,b)=>from[b].length-from[a].length);
  const escape=(s:string)=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  const pattern=new RegExp('(?<![\\p{L}\\p{N}])('+tokens.map(key=>escape(from[key])).join('|')+')(?![\\p{L}\\p{N}])','giu');
  return input.replace(pattern,match=>{
    const key=tokens.find(k=>from[k].toLowerCase()===match.toLowerCase());
    return key?to[key]:match;
  });
}
function signature(m:Material,c:NamingContext){
  const original=originalFilename(m);
  const stem=original.replace(/\.[^.]+$/,'');
  const shape=substitute(stem,c,{person:'@p',participantId:'@p',task:'@t',rawTask:'@t',condition:'@c',detail:c.detail})
    .toLowerCase().replace(/[\s._-]+/g,'-').replace(/\d+/g,'#');
  return JSON.stringify([m.kind,m.materialRole||m.role,materialScope(m),original.slice(stem.length).toLowerCase(),shape]);
}

export function similarFileNames(study:Study,source:Material,input:string,files?:Material[]):FileRename[]{
  const name=input.trim(),base=context(study,source);
  const useSuggestion=name===suggested(base);
  if(!name||(!useSuggestion&&name===source.label&&source.label===originalFilename(source)))return [];
  if(!useSuggestion&&substitute(name,base,{person:'',participantId:'',task:'',rawTask:'',condition:'',detail:''})===name)return [];
  const key=signature(source,base);
  const result:FileRename[]=[];
  for(const file of files??study.participants.flatMap(p=>participantMaterials(study,p.id))){
      if(file.id===source.id||file.kind!==source.kind)continue;
      const next=context(study,file);
      if(signature(file,next)!==key)continue;
      const label=useSuggestion?suggested(next):substitute(name,base,next).trim();
      if(!label||label===name||label===file.label||label.length>140)continue;
      result.push({file,name:label});
  }
  return result;
}

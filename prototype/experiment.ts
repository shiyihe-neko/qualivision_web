import type {Study} from './model';
import {inputToken} from './analysisDependencies';
import type {ResearchRun} from './assistance';

export type ExperimentFeatures={ai:boolean;impactPreview:boolean;findingReminders:boolean};
export type ExperimentAI={service:string;model:string;language:'en'|'zh'|'auto';proposal:'propose-v1';transcription:'transcribe-v1'};
export type ExperimentConfiguration={version:1;protocol:string;build:string;dataset:string;taskOrder:string[];features:ExperimentFeatures;ai?:ExperimentAI};
export const ordinaryFeatures:ExperimentFeatures={ai:true,impactPreview:true,findingReminders:true};
export const experimentFeatures=(configuration?:ExperimentConfiguration):ExperimentFeatures=>configuration?.features??ordinaryFeatures;
const code=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,99}$/.test(v);
export function validExperiment(value:unknown):value is ExperimentConfiguration{
  const c=value as ExperimentConfiguration;
  return !!c&&c.version===1&&Object.keys(c).every(k=>['version','protocol','build','dataset','taskOrder','features','ai'].includes(k))&&
    [c.protocol,c.build,c.dataset].every(code)&&Array.isArray(c.taskOrder)&&c.taskOrder.length>0&&c.taskOrder.length<=50&&c.taskOrder.every(code)&&new Set(c.taskOrder).size===c.taskOrder.length&&
    !!c.features&&Object.keys(c.features).length===3&&['ai','impactPreview','findingReminders'].every(k=>typeof c.features[k as keyof ExperimentFeatures]==='boolean')&&
    (!c.features.ai||!!c.ai)&&(!c.ai||Object.keys(c.ai).length===5&&code(c.ai.service)&&code(c.ai.model)&&['en','zh','auto'].includes(c.ai.language)&&c.ai.proposal==='propose-v1'&&c.ai.transcription==='transcribe-v1');
}
export function readExperiment(raw:string|null):ExperimentConfiguration|undefined{
  if(raw===null)return undefined;
  const value=JSON.parse(raw);if(!validExperiment(value))throw Error('Experiment configuration is invalid. Review it before starting a session.');return value;
}
export function requireExperimentFeature<T>(features:ExperimentFeatures,key:keyof ExperimentFeatures,action:()=>T):T{
  if(!features[key])throw Error('This action is disabled for the current research session.');
  return action();
}
export function validateExperimentStart(configuration:ExperimentConfiguration|undefined,build:string){
  if(configuration&&(!validExperiment(configuration)||configuration.build!==build))throw Error('The build changed. Review and save the experiment configuration before starting.');
}

// Observational windows can overlap. They are not summed to infer effort.
export function researchTiming(run:ResearchRun){
  const requests=new Map<string,number>(),drafts=new Map<string,number>();let waiting=0,review=0,idle=0,idleAt:number|undefined;
  for(const e of run.events){
    if(e.action==='Sent request'&&e.interaction)requests.set(e.interaction,e.elapsed_ms);
    if(['Showed draft','Received transcript','Request failed','Canceled'].includes(e.action)&&e.interaction){
      const start=requests.get(e.interaction);if(start!==undefined){waiting+=Math.max(0,e.elapsed_ms-start);requests.delete(e.interaction)}
    }
    if(['Showed draft','Received transcript','Opened proposal'].includes(e.action)&&e.interaction&&!drafts.has(e.interaction))drafts.set(e.interaction,e.elapsed_ms);
    if(['Accepted','Edited and accepted','Declined','Imported transcript'].includes(e.action)&&e.interaction){
      const start=drafts.get(e.interaction);if(start!==undefined){review+=Math.max(0,e.elapsed_ms-start);drafts.delete(e.interaction)}
    }
    if(e.action==='Activity paused'&&idleAt===undefined)idleAt=e.elapsed_ms;
    if(['Activity resumed','Stopped session'].includes(e.action)&&idleAt!==undefined){idle+=Math.max(0,e.elapsed_ms-idleAt);idleAt=undefined}
  }
  const elapsed=run.events.at(-1)?.elapsed_ms??0;
  return {elapsed_ms:elapsed,observed_idle_ms:idle,observed_active_ms:Math.max(0,elapsed-idle),request_wait_ms:waiting,review_window_ms:review,
    open_requests:requests.size,open_reviews:drafts.size};
}
export function configuredTask(configuration:ExperimentConfiguration|undefined,task:string|undefined){
  if(task!==undefined&&!configuration?.taskOrder.includes(task))throw Error('Choose a task code from this experiment configuration.');
  return task;
}

export function guardExperimentAI(configuration:ExperimentConfiguration|undefined,config:{endpoint:string;model:string;language:string},version:'propose-v1'|'transcribe-v1'){
 if(!configuration)return;
 requireExperimentFeature(configuration.features,'ai',()=>{});
 const frozen=configuration.ai;
 if(!frozen||frozen.service!==inputToken([config.endpoint])||frozen.model!==config.model||frozen.language!==config.language||frozen[version==='propose-v1'?'proposal':'transcription']!==version)throw Error('The AI service, model or protocol changed. Stop the session and save the reviewed experiment configuration again.');
}

export const experimentService=(endpoint:string)=>inputToken([endpoint]);

// Content-bearing IDs remain in memory; the provider exports session-local aliases.
export function committedFindingReviews(previous:Study,next:Study){
 const operation=next.operations?.at(-1);
 if(operation&&operation.id!==previous.operations?.at(-1)?.id&&operation.origin!=='human')return [];
 return (next.report?.findings??[]).filter(f=>f.review?.at&&f.review.at!==previous.report?.findings.find(p=>p.id===f.id)?.review?.at).map(f=>f.id);
}

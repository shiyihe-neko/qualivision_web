import {ProposalAssist} from './ProposalAssist';
import {ExperimentContext} from './experimentContext';
import {readExperiment,committedFindingReviews,guardExperimentAI,validExperiment,experimentFeatures,validateExperimentStart,configuredTask,type ExperimentConfiguration} from './experiment';
import {buildIdentity} from './buildIdentity';
import {storagePrefix} from './site';
import React,{createContext,useCallback,useContext,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {Activity,Sparkles,X} from 'lucide-react';
import type {Study} from './model';
import {activity,effective,levels,loadRuns,logPrefix,newRun,planKey,readPlan,record,stages,
  type Action,type EventInfo,type Plan,type ResearchRun,type Stage} from './assistance';
import './assistance.css';

type Research={
  study:Study;setStudy:React.Dispatch<React.SetStateAction<Study>>;openEvidence:(id:string,time?:number)=>void;
  plan:Plan;change:(p:Plan)=>void;active?:ResearchRun;error:string;
  start:(condition:string,examples:boolean)=>void;stop:()=>void;
  track:(stage:Stage|'settings',event:Action,info?:EventInfo)=>void;
  configuration?:ExperimentConfiguration;configure:(c?:ExperimentConfiguration)=>void;taskCode?:string;chooseTaskCode:(code:string)=>void;
  guardRequest:(config:{endpoint:string;model:string;language:string},version:'propose-v1'|'transcribe-v1')=>void;
  taskNumber:(task:string)=>number;history:()=>ResearchRun[];clear:(ids:string[])=>void;
};
const Context=createContext<Research|null>(null);
export const useResearch=()=>useContext(Context)!;
export function ResearchProvider({study,setStudy,openEvidence,children}:{study:Study;setStudy:React.Dispatch<React.SetStateAction<Study>>;openEvidence:(id:string,time?:number)=>void;children:React.ReactNode}){
  const id=study.id,experimentKey=storagePrefix+'qv-experiment-v1:'+JSON.stringify(id);
  const [storedPlan,setPlan]=useState(()=>{try{return readPlan(localStorage.getItem(planKey(id)))}catch{return readPlan(null)}});
  const [experiment,setExperiment]=useState<{value?:ExperimentConfiguration;error:string}>(()=>{try{return {value:readExperiment(localStorage.getItem(experimentKey)),error:''}}catch{return {error:'Could not read experiment configuration. Review it before starting a session.'}}});
  const [error,warn]=useState(experiment.error),[active,display]=useState<ResearchRun>();
  const current=useRef<ResearchRun>(),settings=useRef(storedPlan),previous=useRef(study);
  const tasks=useRef(new Map<string,number>()),objects=useRef(new Map<string,number>()),taskCodeRef=useRef<string>();
  const [taskCode,setTaskCode]=useState<string>();
  const plan=active?.configuration?.features.ai===false?{...storedPlan,enabled:false}:storedPlan;
  const taskNumber=useCallback((key:string)=>{if(!tasks.current.has(key))tasks.current.set(key,tasks.current.size+1);return tasks.current.get(key)!},[]);
  const track=useCallback<Research['track']>((stage,action,info)=>{
    const run=current.current;if(!run)return;
    const effectivePlan=run.configuration?.features.ai===false?{...settings.current,enabled:false}:settings.current;
    const e=record(run,effectivePlan,stage,action,{...info,task_code:info?.task_code??taskCodeRef.current});
    const last=run.events.at(-1);
    const coalesce=last?.action===action&&action.startsWith('Updated')&&last.count===e.count&&e.elapsed_ms-last.elapsed_ms<1000;
    const next={...run,events:[...(coalesce?run.events.slice(0,-1):run.events),e]};
    try{localStorage.setItem(logPrefix(id)+run.id,JSON.stringify(next));current.current=next;display(next)}
    catch{current.current=undefined;display(undefined);warn('Logging stopped. Browser storage is unavailable or full. Export your saved sessions before continuing.')}
  },[id]);
  const event=useCallback((stage:Stage|'settings',action:Action,object?:string)=>{
    if(!current.current)return;
    let object_run:number|undefined;
    if(object){if(!objects.current.has(object))objects.current.set(object,objects.current.size+1);object_run=objects.current.get(object)}
    track(stage,action,{source:'manual',object_run});
  },[track]);
  const stop=useCallback(()=>{if(!current.current)return;track('settings','Stopped session');current.current=undefined;display(undefined)},[track]);
  useEffect(()=>{window.addEventListener('pagehide',stop);return ()=>{window.removeEventListener('pagehide',stop);stop()}},[stop]);
  useEffect(()=>{
    if(!active?.id)return;
    let idle=false,timer:ReturnType<typeof setTimeout>;
    const pause=()=>{if(!idle){idle=true;track('settings','Activity paused')}};
    const resume=()=>{if(idle){idle=false;track('settings','Activity resumed')}clearTimeout(timer);timer=setTimeout(pause,60000)};
    const visibility=()=>{if(document.hidden){clearTimeout(timer);pause()}else resume()};
    visibility();window.addEventListener('pointerdown',resume,{passive:true});window.addEventListener('keydown',resume);document.addEventListener('visibilitychange',visibility);
    return ()=>{clearTimeout(timer);window.removeEventListener('pointerdown',resume);window.removeEventListener('keydown',resume);document.removeEventListener('visibilitychange',visibility)};
  },[active?.id,track]);
  useLayoutEffect(()=>{
    if(current.current){
      for(const [stage,action,count] of activity(previous.current,study))track(stage,action,{source:'manual',count});
      for(const id of committedFindingReviews(previous.current,study))event('reporting','Reviewed finding',id);
    }
    previous.current=study;
  },[study,track,event]);
  function change(p:Plan){
    if(current.current?.configuration){warn('Stop the session before changing its fixed assistance settings.');return}
    try{localStorage.setItem(planKey(id),JSON.stringify(p))}catch{warn('Could not save AI settings. Check local browser storage.');return}
    settings.current=p;setPlan(p);track('settings','Changed setup');
  }
  function configure(value?:ExperimentConfiguration){
    if(current.current){warn('Stop the session before changing its configuration.');return}
    if(value&&!validExperiment(value)){warn('Use protocol, dataset and task codes without names, paths or spaces.');return}
    try{if(value)localStorage.setItem(experimentKey,JSON.stringify(value));else localStorage.removeItem(experimentKey);setExperiment({value,error:''});warn('')}
    catch{warn('Could not save experiment configuration.')}
  }
  function start(condition:string,examples:boolean){
    if(current.current)return;
    try{if(experiment.error)throw Error(experiment.error);validateExperimentStart(experiment.value,buildIdentity)}catch(e){warn((e as Error).message);return}
    if(experiment.value&&examples){warn('Use a normal session for a fixed experiment. Practice remains separate.');return}
    warn('');tasks.current.clear();objects.current.clear();taskCodeRef.current=experiment.value?.taskOrder[0];setTaskCode(taskCodeRef.current);
    current.current={...newRun(condition,examples,experiment.value),build:buildIdentity};track('settings','Started session');
  }
  function chooseTaskCode(code:string){try{taskCodeRef.current=configuredTask(current.current?.configuration,code);setTaskCode(code);track('settings','Changed task code')}catch(e){warn((e as Error).message)}}
  const history=useCallback(()=>{try{return loadRuns(localStorage,id)}catch{warn('Could not read the local interaction log.');return []}},[id]);
  function clear(ids:string[]){if(current.current)return;try{for(const key of ids)localStorage.removeItem(logPrefix(id)+key);warn('')}catch{warn('Could not clear the selected sessions.')}}
  const guardRequest=useCallback<Research['guardRequest']>((config,version)=>guardExperimentAI(current.current?.configuration,config,version),[]);
  const runtime=React.useMemo(()=>({features:experimentFeatures(active?.configuration),event}),[active?.configuration,event]);
  return <Context.Provider value={{study,setStudy,openEvidence,plan,change,active,error,start,stop,track,taskNumber,history,clear,configuration:experiment.value,configure,taskCode,chooseTaskCode,guardRequest}}><ExperimentContext.Provider value={runtime}>{children}</ExperimentContext.Provider></Context.Provider>;
}

export function ResearchStatus({open}:{open:()=>void}){
  const {active,error,plan}=useResearch();
  if(!active&&!error&&!plan.enabled)return null;
  return <button className={'ai-status'+(active?' live':'')} onClick={open} aria-label="Open AI and research settings">
    {active?<Activity size={14}/>:<Sparkles size={14}/>}{error?'Check settings':active?(active.examples?'Practice':'Research')+' · '+active.events.length+(active.events.length===1?' event':' events'):effective(plan,'preparation')!=='off'?'AI on':'AI settings'}</button>;
}

export function StageAssist({stage,view,task}:{stage:Stage;view?:string;task?:string}){
  const {plan,active,track,taskNumber}=useResearch();
  const mode=effective(plan,stage),session=active?.id;
  const previous=useRef<{session:string;stage:Stage;view?:string;task?:string}>();
  useLayoutEffect(()=>{
    if(!session){previous.current=undefined;return}
    const prev=previous.current;
    const action=!prev||prev.stage!==stage||prev.session!==session?'Opened stage':
      prev.task!==task?'Changed task':prev.view!==view?'Opened view':null;
    if(action)track(stage,action,{view,source:'manual',task_run:task?taskNumber(task):undefined});
    previous.current={session,stage,view,task};
  },[stage,session,view,task,track,taskNumber]);
  if(mode==='off')return null;
  if(!active?.examples)return stage==='preparation'?null:<ProposalAssist key={JSON.stringify([stage,task])} stage={stage} task={task}/>;
  return <Example key={JSON.stringify([session,stage,mode,task])} stage={stage} mode={mode} task={task} view={view}/>;
}
function Example({stage,mode,task,view}:{task?:string;view?:string;stage:Stage;mode:'demand'|'proactive'|'automatic'}){
  const {track,taskNumber}=useResearch();
  const [name,,example]=stages[stage];
  const [state,set]=useState<'idle'|'offered'|'draft'|'edit'|'done'>(mode==='automatic'?'draft':mode==='proactive'?'offered':'idle');
  const [text,edit]=useState<string>(example);
  const interaction=useRef(''),since=useRef(0),initialized=useRef(false);
  function event(action:Action){
    if(!interaction.current){interaction.current=crypto.randomUUID();since.current=Date.now()}
    track(stage,action,{source:'example',view,task_run:task?taskNumber(task):undefined,interaction:interaction.current,version:stage+'-example-v1',duration_ms:Date.now()-since.current});
  }
  useEffect(()=>{
    if(initialized.current)return;
    initialized.current=true;
    if(mode==='automatic')event('Showed draft');
    if(mode==='proactive')event('Offered suggestion');
  },[]);
  function show(){
    if(state==='done')interaction.current='';
    event('Requested assistance');event('Showed draft');edit(example);set('draft');
  }
  function finish(action:Action){event(action);set('done')}
  const reviewing=state==='draft'||state==='edit';
  return <section className="ai-practice" aria-label={name+' example'}>
    <div><Sparkles size={15}/><strong>Practice · {name}</strong><span>{levels[mode]}</span>
      <small>{state==='done'?'Decision logged. Project unchanged.':'Scripted example. No model call or project changes.'}</small>
      {!reviewing&&<button className="qv-text-button" onClick={show}>{state==='offered'?'View suggestion':state==='done'?'Try again':'Ask for a suggestion'}</button>}
      {state==='offered'&&<button className="qv-icon-button" aria-label="Dismiss example" onClick={()=>finish('Dismissed')}><X size={15}/></button>}
    </div>
    {reviewing&&<><div>{state==='edit'?<textarea aria-label="Edit example" value={text} onChange={e=>edit(e.target.value)}/>:<p>{example}</p>}</div>
      <div><button className="qv-button qv-primary" disabled={!text.trim()} onClick={()=>finish(text===example?'Accepted':'Edited and accepted')}>{text===example?'Accept':'Accept edit'}</button>
        {state==='draft'&&<button className="qv-button" onClick={()=>set('edit')}>Edit</button>}
        <button className="qv-text-button" onClick={()=>finish('Declined')}>Reject</button></div></>}
  </section>;
}

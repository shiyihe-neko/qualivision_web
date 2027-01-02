import React,{createContext,useContext} from 'react';
import {ordinaryFeatures,type ExperimentFeatures,requireExperimentFeature} from './experiment';
import type {Action,Stage} from './assistance';
export type ExperimentRuntime={features:ExperimentFeatures;event:(stage:Stage|'settings',action:Action,object?:string)=>void};
export const ExperimentContext=createContext<ExperimentRuntime>({features:ordinaryFeatures,event:()=>{}});
export const useExperiment=()=>useContext(ExperimentContext);
export function withExperiment<T>(runtime:ExperimentRuntime,key:keyof ExperimentFeatures,action:()=>T){return requireExperimentFeature(runtime.features,key,action)}
export function ExperimentEvent({stage,action,object}:{stage:Stage;action:Action;object?:string}){
  const {event}=useExperiment();React.useEffect(()=>{event(stage,action,object)},[stage,action,object,event]);return null;
}
export function ResearchNavigation({page,task,tick}:{page:string;task:string;tick:number}){
  const {event}=useExperiment(),previous=React.useRef<{page:string;task:string;tick:number}>();
  React.useEffect(()=>{
    const old=previous.current;previous.current={page,task,tick};if(!old)return;
    if(page==='workspace'&&(old.page!=='workspace'||old.tick!==tick||old.task!==task))event('coding','Opened source',task);
    if(old.page==='workspace'&&['analysis','compare'].includes(page))event('analysis','Returned to analysis');
  },[page,task,tick,event]);return null;
}

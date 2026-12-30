import React,{createContext,useContext,useEffect,useLayoutEffect,useState} from 'react';
import type {AnalysisResult,Study} from './model';
import {sourcesAvailable,type ReportRecipe} from './reportRecipe';

type Runtime={matched?:boolean;settings:Map<string,unknown>;replay?:ReportRecipe;finish?:(value?:AnalysisResult)=>void};
export const ReportRuntime=createContext<Runtime|null>(null);

// Register only visualization controls, never data, open dialogs, hover state or executable input.
export function useSetting<T>(key:string,initial:T|(()=>T)){
  const runtime=useContext(ReportRuntime);
  const state=useState<T>(()=>{
    const saved=runtime?.replay?.settings;
    if(saved&&Object.hasOwn(saved,key))return saved[key] as T;
    return typeof initial==='function'?(initial as ()=>T)():initial;
  });
  useLayoutEffect(()=>{
    if(!runtime||runtime.replay)return;
    if(state[0]!==undefined)runtime.settings.set(key,state[0]);
    return ()=>{runtime.settings.delete(key)};
  },[runtime,key,state[0]]);
  return state;
}

// Render only the requested figure. No synthetic user events or writes to the project.
export function useRefresh(figure:string,run:()=>void,ready=true){
  const runtime=useContext(ReportRuntime);
  const active=runtime?.replay?.figure===figure;
  useLayoutEffect(()=>{
    if(active&&runtime&&(ready||figure==='builder'))runtime.matched=true;
  },[active,runtime,ready,figure]);
  useEffect(()=>{
    if(!ready||!active)return;
    const id=requestAnimationFrame(run);
    return ()=>cancelAnimationFrame(id);
  },[ready,active]);
}

class Guard extends React.Component<{fail:()=>void;children:React.ReactNode},{failed:boolean}>{
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true}}
  componentDidCatch(){this.props.fail()}
  render(){return this.state.failed?null:this.props.children}
}

function Generate({item,study,done,render}:{item:AnalysisResult;study:Study;done:(a:AnalysisResult)=>void;render:(r:ReportRecipe)=>React.ReactNode}){
  const [runtime]=useState<Runtime>(()=>{
    let settled=false;
    return {settings:new Map(),replay:item.recipe,finish:value=>{
      if(settled)return;
      settled=true;
      done(value?{...value,id:item.id,created:item.created,restricted:item.restricted||value.restricted}:
        {...item,restricted:true,scope:'',note:'Source unavailable. Review the filters and add this figure again.'});
    }};
  });
  const recipe=item.recipe!;
  const available=sourcesAvailable(study,recipe);
  useEffect(()=>{
    const id=setTimeout(()=>runtime.finish!(),available&&runtime.matched?15000:0);
    return ()=>clearTimeout(id);
  },[available,runtime]);
  return available?<Guard fail={()=>runtime.finish!()}><ReportRuntime.Provider value={runtime}>
    <div aria-hidden="true" style={{position:'absolute',left:-12000,top:0,width:1100,pointerEvents:'none'}} {...{inert:""}}>
      {render(recipe)}
    </div>
  </ReportRuntime.Provider></Guard>:null;
}

type Props={study:Study;render:(r:ReportRecipe)=>React.ReactNode;children:(s:Study)=>React.ReactNode};
export function LivePreview(props:Props){
  const [source,setSource]=useState({study:props.study,key:0});
  if(source.study!==props.study)setSource({study:props.study,key:source.key+1});
  return <Queue key={source.key} {...props}/>;
}
function Queue({study,render,children}:Props){
  const [results,setResults]=useState<AnalysisResult[]>([]);
  const used=new Set(study.report?.findings.filter(f=>!f.excluded).flatMap(f=>f.items.map(i=>i.id)));
  const jobs=study.analysisResults?.filter(a=>a.recipe&&used.has(a.id))??[];
  const item=jobs[results.length];
  if(item)return <><div className="qa-empty" role="status">Updating report · {results.length+1} of {jobs.length}</div>
    <Generate key={item.id} item={item} study={study} render={render} done={a=>setResults(prev=>[...prev,a])}/></>;
  if(!results.length)return children(study);
  const refreshed=new Map(results.map(a=>[a.id,a]));
  return <>{results.some(r=>r.recipe)&&<div role="alert" className="qr-notice">Could not refresh {results.filter(r=>r.recipe).map(r=>r.title).join(', ')}. Check the source data before exporting.</div>}
    {children({...study,analysisResults:study.analysisResults?.map(a=>refreshed.get(a.id)??a)})}</>;
}

export function RefreshAction({figure,run,children,disabled}:{figure:string;run:()=>void;children:React.ReactNode;disabled?:boolean}){
  useRefresh(figure,run,!disabled);
  return <button className="qv-button" onClick={run} disabled={disabled}>{children}</button>;
}

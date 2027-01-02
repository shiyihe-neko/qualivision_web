import {canAliasRecipe} from './reportAliases';
import {analysisDependencies,canonicalInput} from './analysisDependencies';
import React,{createContext,useContext,useEffect,useLayoutEffect,useState,useRef} from 'react';
import type {AnalysisResult,Study} from './model';
import {sourcesAvailable,type ReportRecipe} from './reportRecipe';
import {useAnalysisState} from './analysisContext';
import {resolvedStatMetric} from './statisticsData';

type Runtime={matched?:boolean;settings:Map<string,unknown>;replay?:ReportRecipe;finish?:(value?:AnalysisResult)=>void};
export const ReportRuntime=createContext<Runtime|null>(null);

// Register only visualization controls, never data, open dialogs, hover state or executable input.
export function useSetting<T>(key:string,initial:T|(()=>T)){
  const runtime=useContext(ReportRuntime);
  const state=useAnalysisState<T>('setting:'+key,()=>{
    const saved=runtime?.replay?.settings;
    if(saved&&Object.hasOwn(saved,key))return saved[key] as T;
    return typeof initial==='function'?(initial as ()=>T)():initial;
  },!runtime?.replay);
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

type Cache=Map<string,AnalysisResult>;
function Generate({item,study,done,render,cache,aliases=false}:{aliases?:boolean;item:AnalysisResult;study:Study;done:(a:AnalysisResult)=>void;render:(r:ReportRecipe,aliases?:boolean)=>React.ReactNode;cache:Cache}){
  // Normalize only the transient replay. Saved recipes and frozen editions stay intact.
  if(item.recipe?.figure==='statistics'){
    const r=item.recipe,p=r.settings,dataset=String(p.datasetId??'');
    item={...item,recipe:{...r,settings:{...p,metric:resolvedStatMetric(study,dataset,String(p.metric??'mark_count')),
      ...p['stats.second']!==undefined?{'stats.second':resolvedStatMetric(study,dataset,String(p['stats.second']))}:{}}}};
  }
  const aliased=aliases&&canAliasRecipe(item.recipe!);
  let cacheKey='';
  try{const d=analysisDependencies(study,item.recipe!);cacheKey=canonicalInput([study.id,item.recipe,d.engine,d.values,d.labels,d.meaning,aliased])}catch{}
  const cached=cacheKey?cache.get(cacheKey):undefined;
  const [runtime]=useState<Runtime>(()=>{
    let settled=false;
    return {settings:new Map(),replay:item.recipe,finish:value=>{
      if(settled)return;
      settled=true;
      if(value&&cacheKey){cache.set(cacheKey,value);if(cache.size>32)cache.delete(cache.keys().next().value!)}
      done(value?{...value,id:item.id,created:item.created,restricted:aliased&&!!value.image?false:item.restricted||value.restricted}:
        {...item,restricted:true,scope:'',note:'Source unavailable. Review the filters and add this figure again.'});
    }};
  });
  const recipe=item.recipe!;
  const available=sourcesAvailable(study,recipe);
  useEffect(()=>{if(cached)runtime.finish!(cached)},[cached,runtime]);
  useEffect(()=>{
    const id=setTimeout(()=>runtime.finish!(),available&&runtime.matched?15000:0);
    return ()=>clearTimeout(id);
  },[available,runtime]);
  return available&&!cached?<Guard fail={()=>runtime.finish!()}><ReportRuntime.Provider value={runtime}>
    <div aria-hidden="true" style={{position:'absolute',left:-12000,top:0,width:1100,pointerEvents:'none'}} {...{inert:""}}>
      {render(recipe,aliased)}
    </div>
  </ReportRuntime.Provider></Guard>:null;
}

type Props={aliases?:boolean;study:Study;render:(r:ReportRecipe,aliases?:boolean)=>React.ReactNode;children:(s:Study)=>React.ReactNode};
// Use the same replay in Findings. Generated pixels stay out of project data.
export function LiveChart({study,item,render}:Omit<Props,'children'>&{item:AnalysisResult}){
  const [value,setValue]=useState<{key:string;item:AnalysisResult}>(),[attempt,retry]=useState(0);
  const cache=useRef<Cache>(new Map());
  while(cache.current.size>2)cache.current.delete(cache.current.keys().next().value!);
  let key=canonicalInput([item.recipe,attempt]);
  try{key=canonicalInput([key,analysisDependencies(study,item.recipe!)])}catch{}
  const current=value?.key===key?value.item:undefined;
  return <div className="qr-live-chart">
    {!current&&<><small role="status">Updating chart…</small><Generate key={key} study={study} item={item} render={render} cache={cache.current} done={a=>setValue({key,item:a})}/></>}
    {current?.image&&<><img src={current.image} alt={item.title}/><small>Live chart · Updates with source data. Freeze a report edition to keep this version.</small></>}
    {current&&!current.image&&<><p role="status">{current.recipe?'Chart unavailable. Check its source data or filters.':'No chart image. The available results are shown below.'}</p>
      {!!current.rows.length&&<div className="qv-table-scroll"><table className="qv-table"><thead><tr>{Object.keys(current.rows[0]).map(k=><th key={k}>{k}</th>)}</tr></thead><tbody>{current.rows.map((r,i)=><tr key={i}>{Object.values(r).map((v,j)=><td key={j}>{String(v??'—')}</td>)}</tr>)}</tbody></table></div>}
      <button className="qv-text-button" onClick={()=>retry(n=>n+1)}>Retry chart</button></>}
  </div>;
}
export function LivePreview(props:Props){
  const [source,setSource]=useState({study:props.study,aliases:props.aliases,key:0});
  if(source.study!==props.study||source.aliases!==props.aliases)setSource({study:props.study,aliases:props.aliases,key:source.key+1});
  const cache=useRef<Cache>(new Map());
  return <Queue key={source.key} {...props} cache={cache.current}/>;
}
function Queue({study,render,children,cache,aliases}:Props&{cache:Cache}){
  const [results,setResults]=useState<AnalysisResult[]>([]);
  const used=new Set(study.report?.findings.filter(f=>!f.excluded).flatMap(f=>f.items.map(i=>i.id)));
  const jobs=study.analysisResults?.filter(a=>a.recipe&&used.has(a.id))??[];
  const item=jobs[results.length];
  if(item)return <><div className="qa-empty" role="status">Updating report · {results.length+1} of {jobs.length}</div>
    <Generate key={item.id} item={item} study={study} render={render} cache={cache} aliases={aliases} done={a=>setResults(prev=>[...prev,a])}/></>;
  if(!results.length)return children(study);
  const refreshed=new Map(results.map(a=>[a.id,a]));
  return <>{results.some(r=>r.recipe)&&<div role="alert" className="qr-notice">Could not refresh {results.filter(r=>r.recipe).map(r=>r.title).join(', ')}. Check the source data before exporting.</div>}
    {children({...study,analysisResults:study.analysisResults?.map(a=>refreshed.get(a.id)??a)})}</>;
}

export function RefreshAction({figure,run,children,disabled}:{figure:string;run:()=>void;children:React.ReactNode;disabled?:boolean}){
  useRefresh(figure,run,!disabled);
  return <button className="qv-button" onClick={run} disabled={disabled}>{children}</button>;
}

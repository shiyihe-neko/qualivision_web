import React,{createContext,useContext,useLayoutEffect,useState} from 'react';

// View state only: never enters project backups, sync, or the research data model.
const AnalysisContext=createContext<Map<string,unknown>|null>(null);
export function AnalysisContextProvider({children}:{children:React.ReactNode}){
  const [values]=useState(()=>new Map<string,unknown>());
  return <AnalysisContext.Provider value={values}>{children}</AnalysisContext.Provider>;
}
export function useAnalysisState<T>(key:string,initial:T|(()=>T),enabled=true){
  const values=useContext(AnalysisContext);
  const state=useState<T>(()=>enabled&&values?.has(key)?values.get(key) as T:
    typeof initial==='function'?(initial as ()=>T)():initial);
  useLayoutEffect(()=>{if(enabled)values?.set(key,state[0])},[values,key,state[0],enabled]);
  return state;
}
// Return from source evidence to the same analytical reading position. This
// stays in the local view context and never enters project data or a report.
export function useViewScroll(key:string,enabled=true){
  const values=useContext(AnalysisContext);
  useLayoutEffect(()=>{
    if(!enabled||!values)return;
    const token='scroll:'+key,top=Number(values.get(token)??0);
    let ready=false;
    const frame=requestAnimationFrame(()=>{window.scrollTo(0,top);ready=true});
    const save=()=>{if(ready)values.set(token,window.scrollY)};
    window.addEventListener('scroll',save,{passive:true});
    return ()=>{save();cancelAnimationFrame(frame);window.removeEventListener('scroll',save)};
  },[values,key,enabled]);
}

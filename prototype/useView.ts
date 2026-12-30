import {useSetting} from './LiveReport';
import {storagePrefix} from './site';
import {layoutKeys} from './codeGroups';

export function useView<T extends string>(id:string,section:string,choices:readonly T[]){
  const key=storagePrefix+'qv-view:'+id+':'+section;
  const [view,setView]=useSetting<T>(section,()=>{
    try{const saved=localStorage.getItem(key) as T;if(choices.includes(saved))return saved}catch{}
    return choices[0];
  });
  return [view,(v:T)=>{setView(v);try{localStorage.setItem(key,v)}catch{}}] as const;
}

export function useTimelineLayout(id:string){
  return useView(id,'timeline-layout',layoutKeys);
}

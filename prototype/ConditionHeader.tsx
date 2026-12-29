import React,{useState} from 'react';
import {ChevronDown,ChevronRight} from 'lucide-react';

export function useConditionSections(scope=''){
  const [closed,setClosed]=useState<string[]>([]);
  return (key:string,label:string,count:React.ReactNode,summary?:React.ReactNode)=>{
    key=JSON.stringify([scope,key]);
    const expanded=!closed.includes(key);
    const header=<button className="qv-condition-header" aria-expanded={expanded}
      onClick={()=>setClosed(prev=>prev.includes(key)?prev.filter(k=>k!==key):[...prev,key])}>
      {expanded?<ChevronDown size={14}/>:<ChevronRight size={14}/>}
      <strong>{label}</strong>{count!=null&&<span>{count}</span>}{summary}
    </button>;
    return {expanded,header};
  };
}

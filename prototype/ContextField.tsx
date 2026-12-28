import React from 'react';
import {ChevronDown} from 'lucide-react';
import type {WorkspaceOption} from './workspaceSelection';

export default function ContextField({label,options,value,change,prefix='Workspace'}:{prefix?:string;label:string;options:WorkspaceOption[];value:string;change:(id:string)=>void}){
  if(!options.length)return null;
  const current=options.find(o=>o.id===value)??options[0];
  if(options.length===1)return <span className="ws-context-value" title={current.title||current.label}>
    <span>{label}</span><strong>{current.label}</strong>
  </span>;
  return <label><span>{label}</span>
    <select aria-label={prefix+' '+label.toLowerCase()} title={current.title||current.label} value={current.id} onChange={e=>change(e.target.value)}>
      {options.map(o=><option key={o.id} value={o.id} title={o.title}>{o.label}</option>)}
    </select>
    <ChevronDown className="context-chevron" size={14} strokeWidth={2.25} aria-hidden="true"/>
  </label>;
}

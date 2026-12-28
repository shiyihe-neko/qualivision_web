import React,{useContext,useState} from 'react';
import type {Study} from './model';
import {clipCodeOptions} from './clipEditing';
import {addClipCode} from './clipChoices';
import {recodeClips} from './clipRecoding';
import {CodeOptions} from './EvidenceControls';

export type RecodeArea='codebook'|'evidence';
export type RecodeOrigin=RecodeArea|'annotations';
export const RecodeContext=React.createContext<{
  offer:(before:Study,after:Study,area:RecodeOrigin)=>void;
  notice?:{area:RecodeArea;taskId?:string;content:React.ReactNode};
  save:(next:Study)=>void;
}|undefined>(undefined);

export function RecodeNotice({area,taskId}:{area:RecodeArea;taskId?:string}){
  const notice=useContext(RecodeContext)?.notice;
  return notice?.area===area&&(!notice.taskId||notice.taskId===taskId)?<>{notice.content}</>:null;
}

export function RecodePicker({study,id,close}:{study:Study;id:string;close:()=>void}){
  const actions=useContext(RecodeContext);
  const [value,choose]=useState(''),[name,rename]=useState(''),[error,fail]=useState('');
  const tag=study.assignments.find(a=>a.id===id);
  const clip=study.evidence.find(c=>c.id===tag?.evidenceId);
  const source=study.codes.find(c=>c.id===tag?.codeId);
  if(!actions||!tag||!clip||!source||source.archived||source.deletedAt)return null;
  const options=clipCodeOptions(study,tag,clip,source,'replace');
  function replace(){
    try{
      const added=value==='new'?addClipCode(study,source!,name):undefined;
      const next=recodeClips(added?.study??study,source!.id,added?.code.id??value.slice(5),[id]);
      actions!.save(next);
      close();
    }catch(e){fail((e as Error).message)}
  }
  return <div className="rc-picker">
    <strong><i style={{background:source.color}}/>{source.label}</strong>
    <select aria-label="Replace code" value={value} onChange={e=>{choose(e.target.value);fail('')}}>
      <option value="">Replace code</option>
      <CodeOptions codes={options} prefix="code:"/>
      <option value="new">+ New code</option>
    </select>
    {value==='new'&&<input autoFocus aria-label="Code name" placeholder="Code name" value={name} onChange={e=>{rename(e.target.value);fail('')}}/>}
    {value&&<button type="button" className="qv-button qv-primary" disabled={value==='new'&&!name.trim()} onClick={replace}>Replace on this clip</button>}
    {error&&<span role="alert">{error}</span>}
  </div>;
}

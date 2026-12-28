import React,{useState} from 'react';
import {GitFork} from 'lucide-react';
import type {Assignment,Code,Evidence,Study} from './model';
import {applyClipCode,clipCodeOptions,type ClipCodeAction} from './clipEditing';
import {addClipCode} from './clipChoices';
import {bookOf} from './codeGroups';
import {CodeOptions} from './EvidenceControls';
import {AlternativeForm} from './RelationEditor';
import {useDraftWarning} from './libraryStorage';

export type CodePanel=ClipCodeAction|'alternative';
type Props={study:Study;tag:Assignment;code:Code;limit:number;commit:(next:Study)=>void};
const actions={replace:'Replace code',additional:'Add another code'} as const;

export function ClipCodeActions({study,tag,clip,code,limit,commit,open}:Props&{clip:Evidence;open:(action:CodePanel)=>void}){
  const [error,setError]=useState('');
  const picker=(action:ClipCodeAction)=>{
    const options=clipCodeOptions(study,tag,clip,code,action);
    const hint=action==='replace'?'Replace “'+code.label+'” on this clip only.':'Keep “'+code.label+'” and apply another code independently.';
    return <select aria-label={actions[action]} data-hint={hint} value="" onChange={e=>{
      setError('');
      if(e.target.value==='new')return open(action);
      try{commit(applyClipCode(study,tag.id,action,e.target.value.slice(5),limit))}
      catch(e){setError((e as Error).message)}
    }}>
      <option value="" disabled>{actions[action]}</option>
      <CodeOptions codes={options} prefix="code:"/>
      {!code.variantOf&&<option value="new">+ New code</option>}
    </select>;
  };
  return <div className="clip-code-actions" role="group" aria-label={'Coding actions for '+code.label}>
    {picker('replace')}{picker('additional')}
    <button className="qv-text-button" data-hint="Add a competing interpretation. Analysis uses the primary by default." onClick={()=>open('alternative')}>
      <GitFork size={14}/>Add alternative
    </button>
    {error&&<span role="alert">{error}</span>}
  </div>;
}

export function ClipCodeForm({panel,close,...props}:Props&{panel:CodePanel;close:()=>void}){
  const {study,tag,code,limit,commit}=props;
  const [name,setName]=useState(''),[error,setError]=useState('');
  useDraftWarning(!!name.trim());
  if(panel==='alternative')return <AlternativeForm {...props} close={close}/>;
  return <form className="rel-form" onSubmit={e=>{
    e.preventDefault();
    try{
      const fresh=addClipCode(study,code,name);
      commit(applyClipCode(fresh.study,tag.id,panel,fresh.code.id,limit));close();
    }catch(e){setError((e as Error).message)}
  }}>
    <label>New code · {bookOf(code)}<input autoFocus placeholder="Code name" required value={name} onChange={e=>setName(e.target.value)}/></label>
    <button className="qv-button qv-primary" disabled={!name.trim()}>{panel==='replace'?'Create & replace':'Create & add'}</button>
    <button type="button" className="qv-text-button" onClick={close}>Cancel</button>
    {error&&<span role="alert">{error}</span>}
  </form>;
}

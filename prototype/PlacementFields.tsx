import React from 'react';
import {MaterialKind} from './model';
import {Placement,Scope,FileRole,allowedScopes,canShow,fileRoles,roleNames,scopeNames} from './scopes';

type Props={kind:MaterialKind;path:string;value:Placement;change:(a:Placement)=>void};
export default function PlacementFields({kind,path,value,change}:Props){
  const {scope,materialRole,asOutcome}=value;
  const scopes=allowedScopes(materialRole);
  function setRole(role:FileRole){
    const options=allowedScopes(role);
    const next=role==='transcript'&&materialRole==='pending'&&/\.(srt|vtt)$/i.test(path)?'recording':
      options.includes(scope)?scope:options[0];
    change({scope:next,materialRole:role,asOutcome:canShow(kind,role)&&(role==='submission'||role==='palette'||asOutcome&&materialRole!=='submission'&&materialRole!=='palette'),
      recordingTarget:next==='recording'?value.recordingTarget:undefined});
  }
  return <>
    <td><select aria-label={'Link to · '+path} value={scope} disabled={scopes.length===1}
      onChange={e=>change({...value,scope:e.target.value as Scope,recordingTarget:undefined})}>
      {scopes.map(s=><option key={s} value={s}>{scopeNames[s]}</option>)}
    </select></td>
    <td><select aria-label={'File type · '+path} value={materialRole} onChange={e=>setRole(e.target.value as FileRole)}>
      {fileRoles(kind).map(role=><option key={role} value={role}>{roleNames[role]}</option>)}
    </select>
    {materialRole==='submission'&&scope==='task'&&<input type="text" className="ba-submission-name" maxLength={100}
      aria-label={'Outcome name · '+path} placeholder="Name (optional)" value={value.submissionName??''}
      onChange={e=>change({...value,submissionName:e.target.value})}/>}</td>
    <td className="ba-outcome">{canShow(kind,materialRole)?<input aria-label={'Show as outcome · '+path} type="checkbox"
      checked={asOutcome} onChange={e=>change({...value,asOutcome:e.target.checked})}/>: '—'}</td>
  </>;
}

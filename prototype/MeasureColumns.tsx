import React from 'react';
import type {Dataset,Study} from './model';
import {upgradeIdentities,measureLabel} from './identityRegistry';
import {columnRole,measureRoles,setMeasureSchema,type MeasureRole} from './measureSchema';
export function MeasureColumns({study,dataset,save,notify}:{study:Study;dataset:Dataset;save:(dataset:Dataset)=>void;notify:(text:string)=>void}){
 const normalized=upgradeIdentities({...study,datasets:[{...dataset,measures:dataset.measures?.filter(m=>m.key!==dataset.key)}]}),d=normalized.datasets[0];
 const columns=[...new Set(d.rows.flatMap(Object.keys))].filter(k=>k!==d.key);
 function update(key:string,role:MeasureRole,unit:string){try{save(setMeasureSchema(normalized,d.id,key,role,unit).datasets[0])}catch(e){notify((e as Error).message)}}
 return <details className="qx-method"><summary>Columns &amp; units</summary><p>Identifiers and categories stay in the table. Select a numeric role to use a column in Statistics. Imported numbers remain unchanged.</p>
   {columns.map(key=><div className="pt-toolbar" key={key}><strong>{measureLabel(d,key)}</strong><select aria-label={'Role of '+measureLabel(d,key)} value={columnRole(d,key)} onChange={e=>update(key,e.target.value as MeasureRole,d.measures?.find(m=>m.key===key)?.unit??'')}>{Object.entries(measureRoles).map(([role,label])=><option key={role} value={role}>{label}</option>)}</select>
   <input key={d.measures?.find(m=>m.key===key)?.unit??''} aria-label={'Unit of '+measureLabel(d,key)} placeholder="Unit · optional" maxLength={80} defaultValue={d.measures?.find(m=>m.key===key)?.unit??''} onBlur={e=>{const unit=e.target.value.trim();if(unit!==(d.measures?.find(m=>m.key===key)?.unit??''))update(key,columnRole(d,key),unit)}}/></div>)}
 </details>;
}

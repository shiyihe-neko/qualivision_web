import React,{useState} from 'react';
import {mergeSheetProject,sheetConflictLabel,type SyncChoice} from './sheetSync';
import type {Study} from './model';

const show=(value:unknown)=>value===undefined?'Deleted / absent':JSON.stringify(value);
function Value({value,path}:{value:unknown;path:string}){
 let saved=false;try{saved=JSON.parse(path)[2]==='comparisonInputs'}catch{}
 const v=value as {engine?:string;capturedAt?:string;data?:{participants?:unknown[];observations?:unknown[]}}|undefined;
 if(saved&&v)return <div><small>{v.engine} · {v.capturedAt} · {v.data?.participants?.length??0} participants · {v.data?.observations?.length??0} task records</small><details><summary>Advanced · input contents</summary><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:160,overflow:'auto'}}>{show(value)}</pre></details></div>;
 return <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:160,overflow:'auto'}}>{show(value)}</pre>;
}
export function SheetChanges({base,local,remote,blocked,back,apply}:{base?:Study;local:Study;remote:Study;blocked:boolean;back:()=>void;apply:(study:Study)=>Promise<void>}){
  const [choices,choose]=useState<Record<string,SyncChoice>>({}),[busy,work]=useState(false),[error,warn]=useState('');
  if(!base)return <section className="vh-review"><h3>No shared baseline yet</h3><p>Keep a local backup, then use Review sheet to restore the version you want. Automatic merging starts after a successful save or restore from this browser.</p><button className="qv-button" onClick={back}>Back</button></section>;
  const result=mergeSheetProject(base,local,remote,choices);
  return <section className="vh-review"><h3>Compare sheet changes</h3><p>{result.localChanges} local changes · {result.remoteChanges} sheet changes · {result.conflicts.length} conflicts</p>
    <p>Independent changes are combined. Choose a version for conflicting fields. Nothing changes until you apply.</p>
    {result.conflicts.some(c=>{try{return JSON.parse(c.path).includes('stats.design')}catch{return false}})&&<p>Study-design records refer to a particular sample. Changed selections or missing values require confirmation again before a test can be calculated.</p>}
    {result.conflicts.map(c=><div className="vh-confirm" key={c.path}><strong>{sheetConflictLabel(local,c)}</strong>
      {sheetConflictLabel(local,c)!==c.label&&<details><summary>Advanced · field path</summary><small>{c.label}</small></details>}
      <details><summary>Previous value</summary><Value path={c.path} value={c.base}/></details>
      {(['local','remote'] as const).map(side=><label className="qv-field" key={side}><span><input type="radio" name={c.path} checked={choices[c.path]===side} onChange={()=>choose({...choices,[c.path]:side})}/>{side==='local'?'Keep local':'Keep sheet'}</span><Value path={c.path} value={c[side]}/></label>)}
    </div>)}
    {!result.unresolved.length&&!result.valid&&<p role="alert">These choices would leave invalid links or values. Review related changes together, or restore a complete version.</p>}
    {error&&<p role="alert">{error}</p>}
    <div className="vh-tools"><button className="qv-button" disabled={busy} onClick={back}>Cancel</button>
      <button className="qv-button qv-primary" disabled={busy||blocked||!!result.unresolved.length||!result.valid} onClick={async()=>{
        work(true);warn('');try{await apply(result.study)}catch(e){warn((e as Error).message)}finally{work(false)}
      }}>{busy?'Checking latest version…':'Apply reviewed changes'}</button></div>
    <p>Previous local data stays in Version history. Uploads remain paused until you resume.</p>
  </section>;
}

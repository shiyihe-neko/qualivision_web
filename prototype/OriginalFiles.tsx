import React,{useEffect,useRef,useState} from 'react';
import {storedFileKeys,storeMissingFile} from './fileStore';
import {matchFolder,originals,sizeLabel,type DriveOriginal} from './originals';
import type {Study} from './model';
import type {DriveSession} from './driveBackup';
import {downloadOriginals} from './driveOriginals';
import Help from './Help';

export function ReconnectFolder({study}:{study:Study}){
  const [missing,setMissing]=useState<ReturnType<typeof originals>>([]);
  const [matches,review]=useState<ReturnType<typeof matchFolder>>([]);
  const [message,show]=useState(''),[busy,work]=useState(false);
  useEffect(()=>{
    let active=true;
    const files=originals(study);
    review([]);show('');
    void storedFileKeys(files.map(f=>f.fileKey)).then(keys=>{
      if(active)setMissing(files.filter(f=>!keys.has(f.fileKey)));
    }).catch(()=>{if(active)show('Local storage is unavailable.')});
    return ()=>{active=false};
  },[study]);
  async function attach(){
    work(true);
    try{
      for(const m of matches)await storeMissingFile(m.fileKey,m.file);
      setMissing(p=>p.filter(f=>!matches.some(m=>m.fileKey===f.fileKey)));
      show(matches.length+' originals reconnected locally.');review([]);
    }catch(e){show((e as Error).message)}finally{work(false)}
  }
  if(!missing.length&&!message)return null;
  return <section className="vh-files">
    {!!missing.length&&<div className="vh-tools"><span>{missing.length} originals missing here</span>
      <label className="qv-button qv-file-link">Locate folder<input hidden type="file" multiple disabled={busy} {...{webkitdirectory:''}} onChange={e=>{
        const found=matchFolder(missing,Array.from(e.target.files??[]));e.target.value='';
        review(found);show(found.length?'':'No unique paths matched. Select the original folder or reconnect files individually.');
      }}/></label></div>}
    {!!matches.length&&<>
      <p>Confirm these are the unchanged originals. Files stay on this device.</p>
      <ul>{matches.map(m=><li key={m.fileKey}>{m.path} → {m.file.webkitRelativePath||m.file.name}</li>)}</ul>
      <div className="vh-tools"><button className="qv-text-button" disabled={busy} onClick={()=>review([])}>Cancel</button>
      <button className="qv-button" disabled={busy} onClick={()=>void attach()}>Reconnect {matches.length} files</button></div>
    </>}
    {message&&<p role="status">{message}</p>}
  </section>;
}

export function RestoreFiles({session,study,links,blocked,back,apply,label,current}:{
  session?:DriveSession;study:Study;current?:Study;links?:DriveOriginal[];blocked?:boolean;back:()=>void;apply:()=>void;label:string
}){
  const [include,choose]=useState(true),[status,show]=useState(''),[error,warn]=useState('');
  const [busy,work]=useState(false);
  const controller=useRef<AbortController>();
  useEffect(()=>()=>controller.current?.abort(),[]);
  const total=originals(study).length;
  const [available,found]=useState<Set<string>>();
  useEffect(()=>{
    if(!links?.length)return;
    let active=true;
    void storedFileKeys(links.map(f=>f.fileKey)).then(keys=>{if(active)found(keys)}).catch(()=>{});
    return ()=>{active=false};
  },[links]);
  const missing=(links??[]).filter(f=>!available?.has(f.fileKey));
  const localKeys=new Set(current?.id===study.id?originals(current).map(f=>f.fileKey):[]);
  const shared=missing.filter(f=>localKeys.has(f.fileKey));
  async function restore(filesOnly=false){
    if(!filesOnly&&(!include||!missing.length)){apply();return}
    if(!session){warn('Reconnect to Google and review this version again.');return}
    const active=new AbortController();controller.current=active;work(true);warn('');
    try{
      await downloadOriginals(session,study.id,filesOnly?shared:missing,active.signal,show);
      if(!active.signal.aborted){
        if(filesOnly){
          found(prev=>new Set([...(prev??[]),...shared.map(f=>f.fileKey)]));
          show('Originals downloaded. Your local project is unchanged.');
        }else apply();
      }
    }catch(e){
      if(!active.signal.aborted)warn((e as Error).message+' Retry, or uncheck originals to open the project alone.');
    }finally{work(false);if(active.signal.aborted)show('')}
  }
  return <>
    {!!missing.length&&<div className="vh-check"><label><input type="checkbox" disabled={busy} checked={include} onChange={e=>choose(e.target.checked)}/>{' '}
      Download {missing.length} missing {missing.length===1?'original':'originals'} · {sizeLabel(missing.reduce((sum,f)=>sum+f.bytes,0))}</label>
      <Help label="Drive originals">Download missing files to this browser for offline use. Existing local files are kept. Retry skips files already restored.</Help></div>}
    {session&&total>(links?.length??0)&&<p>{total-(links?.length??0)} files have local paths only. Use Locate folder in Version history if needed.</p>}
    {!busy&&!error&&status&&<p role="status">{status}</p>}
    {error&&<p role="alert">{error}</p>}
    <div className="vh-tools">
      {busy?<><span role="status">{status}</span><button className="qv-button" onClick={()=>controller.current?.abort()}>Cancel</button></>:
        <><button className="qv-text-button" disabled={blocked} onClick={back}>Back</button>
        {session&&!!shared.length&&<button className="qv-button" disabled={blocked} onClick={()=>void restore(true)}>Get missing files only ({shared.length})</button>}
        <button className="qv-button qv-primary" disabled={blocked} onClick={()=>void restore()}>{label}</button></>}
    </div>
  </>;
}

import React,{useEffect,useRef,useState} from 'react';
import {ArrowUpFromLine,X} from 'lucide-react';
import {readDirectoryBackup} from './directoryBackup';
type Backup=Awaited<ReturnType<typeof readDirectoryBackup>>;
// The empty-library entry needs the same integrity check and explicit decision
// as an existing project's backup dialog. Never cache/import on selection alone.
export function FolderRestore({restore}:{restore:(backup:Backup)=>Promise<void>}){
 const [open,show]=useState(false),[busy,work]=useState(false),[restoring,setRestoring]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[preview,setPreview]=useState<Backup>();
 const dialog=useRef<HTMLDialogElement>(null),abort=useRef<AbortController>();
 useEffect(()=>{if(open&&!dialog.current?.open)dialog.current?.showModal()},[open]);
 useEffect(()=>()=>abort.current?.abort(),[]);
 const close=()=>{if(restoring)return;abort.current?.abort();show(false);setPreview(undefined);setError('')};
 async function check(files:File[]){
  if(!files.length)return;work(true);setRestoring(false);show(true);setPreview(undefined);setError('');setMessage('Checking folder backup…');
  const controller=new AbortController();abort.current=controller;
  try{const value=await readDirectoryBackup(files,{signal:controller.signal,progress:setMessage});controller.signal.throwIfAborted();setPreview(value);setMessage('')}
  catch(e){if(!controller.signal.aborted)setError((e as Error).message)}
  finally{if(abort.current===controller)abort.current=undefined;work(false)}
 }
 async function apply(){
  if(!preview)return;work(true);setRestoring(true);setError('');setMessage('Restoring project and originals…');
  try{await restore(preview);show(false);setPreview(undefined)}catch(e){setError((e as Error).message)}finally{work(false);setRestoring(false)}
 }
 return <><label className="qv-file-link"><ArrowUpFromLine size={15}/>Restore folder backup
  <input type="file" aria-label="Restore folder backup" hidden disabled={busy} multiple {...{webkitdirectory:''}} onChange={e=>{const files=[...e.target.files??[]];e.target.value='';void check(files)}}/>
 </label>{open&&<dialog className="qv-modal" ref={dialog} aria-labelledby="folder-restore-title" onCancel={e=>{e.preventDefault();close()}}>
  <button className="qv-modal-close" aria-label="Close folder restore" disabled={restoring} onClick={close}><X size={18}/></button>
  <h2 id="folder-restore-title">Restore folder backup</h2>
  {message&&!error&&<p role="status">{message}</p>}
  {error&&<p role="alert">{error}</p>}
  {preview&&<><strong>{preview.study.title}</strong><p>{preview.study.participants.length} {preview.study.participants.length===1?'participant':'participants'} · {preview.study.observations.length} {preview.study.observations.length===1?'task':'tasks'} · {preview.files.length} {preview.files.length===1?'original':'originals'}</p><p>Restores this project in this browser. Nothing is uploaded to Google.</p></>}
  <div className="qv-actions"><button className="qv-button" disabled={restoring} onClick={close}>{busy&&!restoring?'Cancel check':'Cancel'}</button>
   {preview&&<button className="qv-button qv-primary" disabled={busy} onClick={()=>void apply()}>Restore backup</button>}</div>
 </dialog>}</>;
}

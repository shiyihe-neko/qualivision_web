import React,{useRef,useState,useEffect} from 'react';
import {Download,X} from 'lucide-react';
import {download,type Study} from './model';
import {backupInventory,localArchive} from './projectArchive';
import {readFile} from './fileStore';

export function LocalBackup({study,disabled=false}:{study:Study;disabled?:boolean}){
  const [open,show]=useState(false),[include,setInclude]=useState(false),[busy,work]=useState(false),[message,setMessage]=useState('');
  const ref=useRef<HTMLDialogElement>(null);
  const count=backupInventory(study).length;
  useEffect(()=>{if(open)ref.current?.showModal()},[open]);
  const close=()=>{if(!busy){show(false);setMessage('')}};
  async function save(){
    work(true);setMessage('');
    try{
      const name=study.id+'-'+new Date().toISOString().replace(/[:.]/g,'-')+'-backup';
      if(include&&count){
        const blob=await localArchive(study,readFile,setMessage),url=URL.createObjectURL(blob);
        const a=document.createElement('a');a.href=url;a.download=name+'.zip';a.click();
        setTimeout(()=>URL.revokeObjectURL(url),10000);
      }else download(name+'.json',JSON.stringify(study,null,2),'application/json');
      show(false);setMessage('');
    }catch(e){setMessage(e instanceof Error?e.message:'Could not create backup. Your project is unchanged.')}
    finally{work(false)}
  }
  return <>
    <button disabled={disabled} className="qv-button export" title="Download a local project backup. No Google account required." aria-label="Export project" onClick={()=>{setInclude(false);show(true)}}><Download size={15}/><span>Back up</span></button>
    {open&&<dialog className="qv-modal" ref={ref} aria-labelledby="local-backup-title" onCancel={e=>{if(busy)e.preventDefault();else close()}}>
      <button className="qv-modal-close" aria-label="Close backup" disabled={busy} onClick={close}><X size={18}/></button>
      <h2 id="local-backup-title">Local project backup</h2>
      <p>Coding, alternatives, codebook history, scripts, scores, groups and saved analyses are included. No Google account is needed.</p>
      {!!count&&<label className="qv-field"><span><input type="checkbox" checked={include} disabled={busy} onChange={e=>setInclude(e.target.checked)}/> Include original files · {count}</span></label>}
      <p>{include&&count?'Downloads a ZIP containing the project and available originals (up to 500 MB). Restore it with Restore project backup.':'Downloads project data as JSON. Keep original recordings, images and documents separately.'}</p>
      <p>Browser autosave versions can be downloaded separately from Version history → Export history.</p>
      {message&&<p role={busy?'status':'alert'}>{message}</p>}
      <button className="qv-button qv-primary" disabled={busy} onClick={()=>void save()}>{busy?'Preparing…':'Download backup'}</button>
    </dialog>}
  </>;
}

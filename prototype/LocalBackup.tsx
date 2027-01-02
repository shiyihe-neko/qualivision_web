import {writeDirectoryBackup,readDirectoryBackup,type BackupDirectory} from './directoryBackup';
import React,{useRef,useState,useEffect} from 'react';
import {Download,X} from 'lucide-react';
import {download,type Study} from './model';
import {backupInventory,inspectBackup,localArchive} from './projectArchive';
import {readFile} from './fileStore';

export function LocalBackup({study,disabled=false,restore}:{study:Study;disabled?:boolean;restore?:(value:Awaited<ReturnType<typeof readDirectoryBackup>>)=>Promise<void>}){
  const [open,show]=useState(false),[include,setInclude]=useState(false),[busy,work]=useState(false),[message,setMessage]=useState('');
  const [folderPreview,previewFolder]=useState<Awaited<ReturnType<typeof readDirectoryBackup>>>();
  const [checkingFolder,setCheckingFolder]=useState(false);
  const ref=useRef<HTMLDialogElement>(null);
  const count=backupInventory(study).length,folderInput=useRef<HTMLInputElement>(null),folderAbort=useRef<AbortController>();
  const picker=(window as Window&{showDirectoryPicker?:(options:{mode:'readwrite'})=>Promise<BackupDirectory>}).showDirectoryPicker;
  const [inventory,setInventory]=useState<Awaited<ReturnType<typeof inspectBackup>>>();
  useEffect(()=>{
    if(!open)return;
    let active=true;setInventory(undefined);
    void inspectBackup(study,readFile).then(value=>{if(active)setInventory(value)}).catch(()=>{if(active)setMessage('Could not inspect originals. You can still export project JSON and keep your original folder.')});
    return ()=>{active=false};
  },[open,study]);
  useEffect(()=>{if(open)ref.current?.showModal()},[open]);
  const close=()=>{if(!busy){show(false);setMessage('');previewFolder(undefined)}};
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
  async function saveFolder(){
    if(!picker)return;setMessage('');work(true);
    try{const parent=await picker.call(window,{mode:'readwrite'});folderAbort.current=new AbortController();const result=await writeDirectoryBackup(study,parent,readFile,setMessage,folderAbort.current.signal);setMessage('Saved '+result.name+' · '+result.files+' originals.');}
    catch(e){setMessage((e as Error).name==='AbortError'?'Canceled. Any partial folder has no completed manifest; your project is unchanged.':(e as Error).message)}finally{folderAbort.current=undefined;work(false)}
  }
  return <>
    <button disabled={disabled} className="qv-button export" title="Download a local project backup. No Google account required." aria-label="Export project" onClick={()=>{setInclude(false);show(true)}}><Download size={15}/><span>Back up</span></button>
    {open&&<dialog className="qv-modal" ref={ref} aria-labelledby="local-backup-title" onCancel={e=>{if(busy)e.preventDefault();else close()}}>
      <button className="qv-modal-close" aria-label="Close backup" disabled={busy} onClick={close}><X size={18}/></button>
      <h2 id="local-backup-title">Local project backup</h2>
      <p>Coding, alternatives, codebook history, scripts, scores, groups and saved analyses are included. No Google account is needed.</p>
      {!!count&&<label className="qv-field"><span><input type="checkbox" checked={include} disabled={busy||!inventory?.canArchive} onChange={e=>setInclude(e.target.checked)}/> Include original files · {count}</span></label>}
      {inventory&&!inventory.canArchive&&<p role="status">{inventory.missing?inventory.missing+(inventory.missing===1?' original needs reconnecting.':' originals need reconnecting.')+' Reconnect missing originals, or download project JSON and keep the original folder.':'Originals exceed the 500 MB ZIP limit. Use Save backup folder, or download project JSON and keep your original folder.'} JSON alone does not contain your original files.</p>}
      {!!count&&inventory&&<button className="qv-text-button" disabled={busy} onClick={()=>download(study.id+'-originals-checklist.json',JSON.stringify(inventory,null,2),'application/json')}>Download original file checklist</button>}
      <p>{include&&count?'Downloads a ZIP containing the project and available originals (up to 500 MB). Restore it with Restore project backup.':'Downloads project data as JSON. Keep original recordings, images and documents separately.'}</p>
      <details><summary>Folder backup · large projects</summary><p>Saves project data and each available original to a new folder, without building one large ZIP. A completed manifest is written last. Keep the whole folder for recovery.</p>
        {picker?<button className="qv-button" disabled={busy||!!inventory?.missing||!!folderPreview} onClick={()=>void saveFolder()}>Save backup folder</button>:<p>This browser does not support saving folders. Use Chrome or Edge, or keep JSON and originals together manually.</p>}
        {restore&&<button className="qv-text-button" disabled={busy} onClick={()=>folderInput.current?.click()}>Restore folder backup</button>}
        <input hidden ref={folderInput} aria-label="Folder backup to restore" type="file" multiple {...{webkitdirectory:''}} onChange={async e=>{const files=[...e.target.files??[]];e.target.value='';if(!files.length||!restore)return;work(true);setCheckingFolder(true);folderAbort.current=new AbortController();setMessage('Checking folder backup…');previewFolder(undefined);try{previewFolder(await readDirectoryBackup(files,{signal:folderAbort.current.signal,progress:setMessage}));setMessage('')}catch(error){setMessage((error as Error).name==='AbortError'?'Check canceled. Your project is unchanged.':(error as Error).message)}finally{folderAbort.current=undefined;setCheckingFolder(false);work(false)}}}/>
        {folderPreview&&<section aria-label="Folder restore preview" className="vh-confirm"><h3>Restore this folder backup?</h3><strong>{folderPreview.study.title}</strong><p>{folderPreview.study.participants.length} participants · {folderPreview.study.observations.length} tasks · {folderPreview.files.length} originals</p><p>A matching project becomes a new version. Your current work stays in Version history.</p><div className="qv-actions"><button className="qv-button" disabled={busy} onClick={()=>{previewFolder(undefined);setMessage('Restore canceled. Your project is unchanged.')}}>Cancel restore</button><button className="qv-button qv-primary" disabled={busy} onClick={async()=>{if(!restore)return;work(true);setMessage('Restoring folder backup…');try{await restore(folderPreview);show(false);previewFolder(undefined);setMessage('')}catch(error){setMessage((error as Error).message)}finally{work(false)}}}>Restore backup</button></div></section>}
      </details>
      <p>Browser autosave versions can be downloaded separately from Version history → Export history.</p>
      {message&&<p role={busy?'status':'alert'}>{message}</p>}{busy&&folderAbort.current&&<button className="qv-text-button" onClick={()=>folderAbort.current?.abort()}>{checkingFolder?'Cancel check':'Cancel folder backup'}</button>}
      <button className="qv-button qv-primary" disabled={busy||!!folderPreview} onClick={()=>void save()}>{busy?'Preparing…':'Download backup'}</button>
    </dialog>}
  </>;
}

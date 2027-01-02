/// <reference types="vite/client" />
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {isSpreadsheet,connectDrive,loadGoogle,listBackups,listRevisions,readDriveRevision,DriveConflict,checkSheetChanges,setSheetEditing,syncBaseline,acknowledgeAppliedSheetMerge,type DriveRevision,uploadVersion,readDriveBackup,type DriveSession,type DriveFile,type SheetBaseline,type HistoricalSource} from './driveBackup';
import Help from './Help';
import {originals,type DriveOriginal} from './originals';
import {uploadOriginals} from './driveOriginals';
import type {Revision} from './projectHistory';
import type {Study} from './model';
import {confirmAction} from './dialogs';

const clientId=import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
export const driveConfigured=!!clientId;
const message=(e:unknown)=>e instanceof Error?e.message:'Drive unavailable. Check your connection.';
export type RemoteProject={study:Study;originals?:DriveOriginal[];from?:string;modified?:string;baseline?:SheetBaseline;historical?:HistoricalSource};

// The session and the opt-in live in this project tab only. Never persist credentials.
export function useDrive(study?:Study,head?:Revision){
  const [session,connect]=useState<DriveSession>();
  const [enabled,enable]=useState(false),[last,mark]=useState<{id:string;time:string}>();
  const [error,warn]=useState(''),[busy,working]=useState(false);
  const [transfer,progress]=useState(''),[summary,report]=useState('');
  const [conflict,setConflict]=useState<DriveFile>();
  const [incoming,setIncoming]=useState<Awaited<ReturnType<typeof checkSheetChanges>>>();
  const [checking,setChecking]=useState(false),[editing,setEditing]=useState(false);
  const controller=useRef<AbortController>();
  const files=useMemo(()=>study?originals(study):[],[study?.sessions,study?.materials]);
  const inventory=JSON.stringify(files.map(f=>f.fileKey));
  useEffect(()=>report(''),[inventory]);
  const latest=useRef({study,head});
  useEffect(()=>{latest.current={study,head}},[study,head]);
  useEffect(()=>{if(session&&study&&head)void acknowledgeAppliedSheetMerge(session,study,head).catch(e=>warn(message(e)))},[session,study,head?.id]);
  useEffect(()=>()=>controller.current?.abort(),[]);
  useEffect(()=>{
    let active=true;
    if(session&&study)void syncBaseline(session,study.id).then(record=>{if(active)setEditing(!!record?.editing)}).catch(e=>{if(active)warn(message(e))});
    return ()=>{active=false};
  },[session,study?.id]);
  useEffect(()=>{
    if(!session)return;
    const timer=setTimeout(()=>{stop();warn('Drive session expired. Reconnect to resume backups.')},Math.max(0,session.expires-Date.now()));
    return ()=>clearTimeout(timer);
  },[session]);
  function pause(){
    controller.current?.abort();controller.current=undefined;working(false);setChecking(false);mark(undefined);
    enable(false);setConflict(undefined);warn('');progress('');report('');
  }
  async function check(){
    const project=latest.current.study;
    if(!session||!project||controller.current)return;
    const active=new AbortController();controller.current=active;setChecking(true);warn('');
    try{
      await acknowledgeAppliedSheetMerge(session,project,latest.current.head);
      const value=await checkSheetChanges(session,project.id,active.signal,project);
      if(!active.signal.aborted){setIncoming(value);if(value){enable(false);setConflict(value.file)}
        else if(editing){await setSheetEditing(session,project.id,false);setEditing(false)}}
    }catch(e){if(!active.signal.aborted)warn(message(e))}
    finally{if(controller.current===active){controller.current=undefined;setChecking(false)}}
  }
  function editSheet(){pause();setEditing(true);if(session&&study)void setSheetEditing(session,study.id,true).catch(e=>warn(message(e)))}
  function stop(){
    pause();connect(undefined);setIncoming(undefined);setEditing(false);
  }
  function reviewComplete(){pause();setEditing(false);setIncoming(undefined)}
  async function save(confirmed?:DriveFile,withFiles=false){
    const {study,head}=latest.current;
    if(!session||!study||!head||controller.current)return;
    const active=new AbortController();
    controller.current=active;working(true);warn('');setConflict(undefined);
    try{
      let result='';
      if(withFiles)report('');
      await uploadVersion(session,study,head,active.signal,confirmed,withFiles?async prior=>{
        const files=originals(study);
        const links=await uploadOriginals(session,study.id,study.title,files,prior,active.signal,text=>{
          if(!active.signal.aborted){progress(text);result=text}
        });
        result=result||links.length+' originals linked in Sheets.';
        return links;
      }:undefined);
      if(withFiles&&!active.signal.aborted)report(result);
      if(!active.signal.aborted)mark({id:head.id,time:new Date().toLocaleTimeString()});
    }catch(e){if(!active.signal.aborted){
      if(e instanceof DriveConflict){
        enable(false);setConflict(e.file);
        try{const value=await checkSheetChanges(session,study.id,active.signal,study);if(!active.signal.aborted){setIncoming(value);if(value)setConflict(value.file)}}catch{/* Keep the conflict visible if the follow-up read fails. */}
      }
      warn(message(e));
    }}
    finally{if(controller.current===active){controller.current=undefined;working(false);progress('')}}
  }
  const pending=!head||head.id!==last?.id;
  useEffect(()=>{
    if(!enabled||!pending||busy||!session||error)return;
    // Schedule on the first dirty save so continuous editing cannot postpone backup forever.
    const timer=setInterval(()=>void save(),60000);
    return ()=>clearInterval(timer);
  },[enabled,pending,busy,session,error]);
  useEffect(()=>{
    if(!session||!enabled||conflict)return;
    const resume=()=>{if(latest.current.head?.id!==last?.id)void save()};
    window.addEventListener('online',resume);
    return ()=>window.removeEventListener('online',resume);
  },[session,enabled,conflict,last]);
  useEffect(()=>{
    if(!session||!study||!enabled||conflict)return;
    const inspect=()=>{if(document.visibilityState==='visible'&&navigator.onLine)void check()};
    const timer=setInterval(inspect,60000);
    window.addEventListener('focus',inspect);
    return ()=>{clearInterval(timer);window.removeEventListener('focus',inspect)};
  },[session,study?.id,enabled,conflict,editing]);
  return {session,connect,enabled,enable,stop,pause,save,busy,last,pending,error,conflict,project:study?.id,ready:!!head,
    transfer,summary,count:files.length,incoming,check,checking,editing,editSheet,reviewComplete};
}

const when=(at:string)=>new Date(at).toLocaleString();
export default function DrivePanel({drive,preview,merge}:{drive:ReturnType<typeof useDrive>;preview:(p:RemoteProject)=>void;merge?:(p:NonNullable<ReturnType<typeof useDrive>['incoming']>)=>void}){
  const [ready,setReady]=useState(false),[error,warn]=useState(''),[busy,work]=useState(false);
  const [files,show]=useState<DriveFile[]>(),[refresh,reload]=useState(0);
  const [history,select]=useState<{file:DriveFile;versions:DriveRevision[]}>();
  const [upload,confirmUpload]=useState(false);
  const [pin,ask]=useState<string>();
  const {session,enabled,last,conflict,project}=drive;
  const mounted=useRef(true);
  const reading=useRef<AbortController>();
  const confirmation=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(pin)confirmation.current?.scrollIntoView({block:'nearest'})},[pin]);
  useEffect(()=>{
    mounted.current=true;
    void loadGoogle().then(()=>setReady(true)).catch(e=>warn(message(e)));
    return ()=>{mounted.current=false;reading.current?.abort()};
  },[]);
  useEffect(()=>{
    let active=true;
    show(undefined);select(undefined);ask(undefined);warn('');
    if(session)void listBackups(session,project).then(rows=>{
      if(active)show(rows);
    }).catch(e=>{if(active)warn(message(e))});
    return ()=>{active=false};
  },[session,project,refresh,last,conflict]);
  async function run(fn:()=>Promise<void>){
    work(true);warn('');
    try{await fn()}catch(e){if((e as Error).name!=='AbortError')warn(message(e))}finally{work(false)}
  }
  useEffect(()=>confirmUpload(false),[session,project,enabled,drive.count]);
  const blocked=busy||drive.busy||drive.checking;
  function review(file:DriveFile,version?:DriveRevision){
    if(!session)return;
    drive.pause();
    const active=new AbortController();reading.current?.abort();reading.current=active;
    void run(async()=>{
      try{
        const value=version?await readDriveRevision(session,file,version,pin===version.id,active.signal):await readDriveBackup(session,file,active.signal);
        if(active.signal.aborted||!mounted.current||Date.now()>=session.expires)return;
        preview({...value,modified:version?.modifiedTime??file.modifiedTime});
      }finally{if(reading.current===active)reading.current=undefined}
    });
  }
  return <section className="vh-drive">
    {busy&&reading.current&&<div className="vh-tools" role="status">Preparing version preview…<button className="qv-text-button" onClick={()=>reading.current?.abort()}>Cancel preview</button></div>}
    {!session?<><p>Connect to review your projects. Uploads stay off until you enable saving.</p>
      <button className="qv-button" disabled={!ready||busy} onClick={()=>run(async()=>{
        const account=await connectDrive(clientId!);
        if(mounted.current)drive.connect(account);
      })}>Connect Google Sheets</button></>:
      <><div className="vh-tools"><strong>{session.account}</strong>
      <button className="qv-text-button" disabled={busy} onClick={drive.stop}>Disconnect</button></div>
      {project&&<>
        {!enabled&&<p>Save this project to one Google spreadsheet, including transcripts, notes and decisions. New originals stay local unless you upload them.</p>}
        <div className="vh-tools">
          <div className="vh-drive-toggle"><button className="qv-button" disabled={!enabled&&(!drive.ready||blocked||drive.editing||!!conflict)} onClick={()=>{
            warn('');if(enabled)drive.pause();else{drive.enable(true);void drive.save()}
          }}>{enabled?'Pause saving':'Enable autosave'}</button>
          <Help label="Sheets sync">One researcher edits from one place at a time. Uploads and foreground checks run about once a minute. Opening Edit in Sheets pauses uploads. Check changes before resuming. Reconnect after reloading. Local saves continue offline.</Help></div>
          {enabled&&!conflict&&<button className="qv-text-button" disabled={blocked||!drive.ready||!drive.pending} onClick={()=>{warn('');void drive.save()}}>Save now</button>}
          <button className="qv-text-button" disabled={blocked} onClick={()=>{warn('');void drive.check()}}>{drive.checking?'Checking…':'Check sheet changes'}</button>
        </div>
        {drive.editing&&<p role="status">Uploads paused for sheet editing. When finished, check sheet changes.</p>}
        {enabled&&<p role="status">{drive.busy?drive.transfer||'Saving to Sheets…':drive.error?'Saving paused':drive.pending?'Changes pending':last?'Saved to Sheets at '+last.time:''}</p>}
        {!!drive.count&&enabled&&!conflict&&<div className="vh-media">
          <div className="vh-tools"><div className="vh-drive-toggle">Original files · {drive.count}
            <Help label="Where originals are stored">Sheets stores file paths and existing Drive links. Upload available recordings, images, PDFs, text originals and attachments to your own Drive. Text edited in the app stays separate from the original file. Repeat after adding files. Nothing is shared publicly.</Help></div>
            {!upload&&<button className="qv-button" disabled={blocked||!drive.ready} onClick={()=>confirmUpload(true)}>Upload originals</button>}
          </div>
          {upload?<><p>Copy available originals to {session.account} using your Drive storage? Existing copies are reused.</p>
            <div className="vh-tools"><button className="qv-text-button" onClick={()=>confirmUpload(false)}>Cancel</button>
            <button className="qv-button qv-primary" disabled={blocked||!drive.ready} onClick={()=>{confirmUpload(false);void drive.save(undefined,true)}}>Upload to Drive</button></div></>:
            !drive.transfer&&<p role="status">{drive.summary||'Autosave keeps paths and existing links. New originals stay local.'}</p>}
        </div>}
      </>}
      {conflict&&<div className="vh-confirm">
        <strong>Spreadsheet changed · {when(conflict.modifiedTime)}</strong>
        <p>Uploads are paused. Compare changes before choosing what to keep.</p>
        <div className="vh-tools"><button className="qv-button" disabled={blocked} onClick={()=>review(conflict)}>Review sheet</button>
        {drive.incoming&&merge&&<button className="qv-button qv-primary" disabled={blocked||!drive.ready} onClick={()=>merge(drive.incoming!)}>Compare changes</button>}</div>
        <details><summary>Advanced replacement</summary><p>Replace the sheet with the entire local project. Sheet-only edits will be removed; keep a backup first.</p>
          <button className="qv-button" disabled={blocked||!drive.ready||drive.editing} onClick={async()=>{if(await confirmAction('Replace the entire spreadsheet with the local project? Sheet-only changes will be lost from its current version.'))void drive.save(conflict)}}>Save local as next version</button>
        </details>
      </div>}
      <div className="vh-tools"><strong>Project files</strong>
        <button className="qv-text-button" disabled={blocked} onClick={()=>reload(n=>n+1)}>Refresh</button></div>
      {!files&&!error&&<p role="status">Checking Google Sheets…</p>}
      {files&&!files.length&&<p>{project?'No spreadsheet yet for this project.':'No QualiVision files found.'}</p>}
      {files?.map(file=><div key={file.id} className="vh-remote-file">
        <div className="vh-tools"><span>{file.name}<small>{when(file.modifiedTime)} · {isSpreadsheet(file)?'Google Sheets':'Older JSON backup'}</small></span>
          <button className="qv-button" disabled={blocked} onClick={()=>review(file)}>Review</button>
        </div>
        {isSpreadsheet(file)&&<a className="qv-text-button" onClick={drive.editSheet} href={'https://docs.google.com/spreadsheets/d/'+encodeURIComponent(file.id)+'/edit'} target="_blank" rel="noopener noreferrer">Edit in Sheets ↗</a>}
        <button className="qv-text-button" disabled={blocked} aria-expanded={history?.file.id===file.id} onClick={()=>{
          ask(undefined);
          if(history?.file.id===file.id)select(undefined);
          else void run(async()=>select({file,versions:await listRevisions(session,file)}));
        }}>{history?.file.id===file.id?'Hide earlier versions':'Earlier versions'}</button>
        {history?.file.id===file.id&&<>
          <p>Google may combine revisions. For the full history, open the spreadsheet. If an in-browser preview fails, download the chosen version as Excel and open it here.</p>
          <div className="vh-tools"><a className="qv-text-button" href={'https://docs.google.com/spreadsheets/d/'+encodeURIComponent(file.id)+'/edit#history'} target="_blank" rel="noopener noreferrer">Open Google version history ↗</a>
            <label className="qv-button">Open downloaded version<input type="file" hidden accept=".xlsx" disabled={blocked} onChange={e=>{
              const selected=e.target.files?.[0];e.target.value='';
              if(selected)void run(async()=>{
                if(selected.size>50*1024*1024)throw Error('Choose an Excel export smaller than 50 MB.');
                const {workbookRevision}=await import('./sheetRevision');
                const value=await workbookRevision(await selected.arrayBuffer());
                if(project&&value.study.id!==project)throw Error('This spreadsheet export belongs to another project.');
                preview({...value});
              });
            }}/></label>
          </div>
          {!history.versions.length&&<p>No earlier versions available.</p>}
          {history.versions.map(v=><div key={v.id} className="vh-remote-row">
            <div className="vh-tools"><span>{when(v.modifiedTime)}{!isSpreadsheet(file)&&v.keepForever&&<small>Kept forever</small>}</span>
              <button className="qv-button" disabled={blocked} onClick={()=>isSpreadsheet(file)||v.keepForever?review(file,v):ask(v.id)}>Preview</button></div>
            {pin===v.id&&<div ref={confirmation} className="vh-confirm">
              <p>Google requires “Keep forever” to read this version. It will use Drive storage and one of 200 slots, even if you cancel the restore.</p>
              <div className="vh-tools"><button className="qv-text-button" disabled={busy} onClick={()=>ask(undefined)}>Cancel</button>
                <button className="qv-button" disabled={blocked} onClick={()=>review(file,v)}>Keep forever and review</button></div>
            </div>}
          </div>)}
        </>}
      </div>)}
      </>}
    {(error||(!conflict&&drive.error))&&<p role="alert">{error==='Failed to fetch'&&history?'Google did not deliver this revision to the browser. Open Google version history, export the version as Excel, then choose Open downloaded version. Your local project is unchanged.':error||drive.error}</p>}
  </section>;
}

/// <reference types="vite/client" />
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {isSpreadsheet,connectDrive,loadGoogle,listBackups,listRevisions,readDriveRevision,DriveConflict,type DriveRevision,uploadVersion,readDriveBackup,type DriveSession,type DriveFile,type SheetBaseline} from './driveBackup';
import Help from './Help';
import {originals,type DriveOriginal} from './originals';
import {uploadOriginals} from './driveOriginals';
import type {Revision} from './projectHistory';
import type {Study} from './model';

const clientId=import.meta.env.VITE_GOOGLE_CLIENT_ID?.trim();
export const driveConfigured=!!clientId;
const message=(e:unknown)=>e instanceof Error?e.message:'Drive unavailable. Check your connection.';
export type RemoteProject={study:Study;originals?:DriveOriginal[];from?:string;modified?:string;baseline?:SheetBaseline};

// The session and the opt-in live in this project tab only. Never persist credentials.
export function useDrive(study?:Study,head?:Revision){
  const [session,connect]=useState<DriveSession>();
  const [enabled,enable]=useState(false),[last,mark]=useState<{id:string;time:string}>();
  const [error,warn]=useState(''),[busy,working]=useState(false);
  const [transfer,progress]=useState(''),[summary,report]=useState('');
  const [conflict,setConflict]=useState<DriveFile>();
  const controller=useRef<AbortController>();
  const files=useMemo(()=>study?originals(study):[],[study?.sessions,study?.materials]);
  const inventory=JSON.stringify(files.map(f=>f.fileKey));
  useEffect(()=>report(''),[inventory]);
  const latest=useRef({study,head});
  useEffect(()=>{latest.current={study,head}},[study,head]);
  useEffect(()=>()=>controller.current?.abort(),[]);
  useEffect(()=>{
    if(!session)return;
    const timer=setTimeout(()=>{stop();warn('Drive session expired. Reconnect to resume backups.')},Math.max(0,session.expires-Date.now()));
    return ()=>clearTimeout(timer);
  },[session]);
  function pause(){
    controller.current?.abort();controller.current=undefined;working(false);mark(undefined);
    enable(false);setConflict(undefined);warn('');progress('');report('');
  }
  function stop(){
    pause();connect(undefined);
  }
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
      if(e instanceof DriveConflict)setConflict(e.file);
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
  return {session,connect,enabled,enable,stop,pause,save,busy,last,pending,error,conflict,project:study?.id,ready:!!head,
    transfer,summary,count:files.length};
}

const when=(at:string)=>new Date(at).toLocaleString();
export default function DrivePanel({drive,preview}:{drive:ReturnType<typeof useDrive>;preview:(p:RemoteProject)=>void}){
  const [ready,setReady]=useState(false),[error,warn]=useState(''),[busy,work]=useState(false);
  const [files,show]=useState<DriveFile[]>(),[refresh,reload]=useState(0);
  const [history,select]=useState<{file:DriveFile;versions:DriveRevision[]}>();
  const [upload,confirmUpload]=useState(false);
  const [pin,ask]=useState<string>();
  const {session,enabled,last,conflict,project}=drive;
  const mounted=useRef(true);
  const confirmation=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(pin)confirmation.current?.scrollIntoView({block:'nearest'})},[pin]);
  useEffect(()=>{
    mounted.current=true;
    void loadGoogle().then(()=>setReady(true)).catch(e=>warn(message(e)));
    return ()=>{mounted.current=false};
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
    try{await fn()}catch(e){warn(message(e))}finally{work(false)}
  }
  useEffect(()=>confirmUpload(false),[session,project,enabled,drive.count]);
  const blocked=busy||drive.busy;
  function review(file:DriveFile,version?:DriveRevision){
    if(!session)return;
    void run(async()=>{
      const value=version?await readDriveRevision(session,file,version,pin===version.id):await readDriveBackup(session,file);
      if(!mounted.current||Date.now()>=session.expires)return;
      preview({...value,modified:version?.modifiedTime??file.modifiedTime});
    });
  }
  return <section className="vh-drive">
    {!session?<><p>Connect to review your projects. Uploads stay off until you enable saving.</p>
      <button className="qv-button" disabled={!ready||busy} onClick={()=>run(async()=>{
        const account=await connectDrive(clientId!);
        if(mounted.current)drive.connect(account);
      })}>Connect Google Sheets</button></>:
      <><div className="vh-tools"><strong>{session.account}</strong>
      <button className="qv-text-button" disabled={busy} onClick={drive.stop}>Disconnect</button></div>
      {project&&<>
        {!enabled&&<p>Save this project to one Google spreadsheet, including transcripts, notes and decisions. New media stays local unless you upload originals.</p>}
        <div className="vh-tools">
          <div className="vh-drive-toggle"><button className="qv-button" disabled={!enabled&&(!drive.ready||busy)} onClick={()=>{
            if(enabled)drive.pause();else{drive.enable(true);void drive.save()}
          }}>{enabled?'Pause saving':'Enable autosave'}</button>
          <Help label="Automatic backup">Changes save to one spreadsheet about once a minute. Select Review to bring sheet edits into this browser. Reconnect after reloading or changing projects. Local saves continue offline.</Help></div>
          {enabled&&!conflict&&<button className="qv-text-button" disabled={blocked||!drive.ready||!drive.pending} onClick={()=>void drive.save()}>Save now</button>}
        </div>
        {enabled&&<p role="status">{drive.busy?drive.transfer||'Saving to Sheets…':drive.error?'Saving paused':drive.pending?'Changes pending':last?'Saved to Sheets at '+last.time:''}</p>}
        {!!drive.count&&enabled&&!conflict&&<div className="vh-media">
          <div className="vh-tools"><div className="vh-drive-toggle">Original files · {drive.count}
            <Help label="Where originals are stored">Sheets stores file paths and any existing Drive links. Upload once to back up available recordings, images and PDFs in your own Drive. Repeat after adding files. Nothing is shared publicly.</Help></div>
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
        <p>Review the sheet or save your local project as the next version. Changes will not merge.</p>
        <div className="vh-tools"><button className="qv-button" disabled={blocked} onClick={()=>review(conflict)}>Review sheet</button>
        <button className="qv-button" disabled={blocked||!drive.ready} onClick={()=>void drive.save(conflict)}>Save local as next version</button></div>
      </div>}
      <div className="vh-tools"><strong>Project files</strong>
        <button className="qv-text-button" disabled={blocked} onClick={()=>reload(n=>n+1)}>Refresh</button></div>
      {!files&&!error&&<p role="status">Checking Google Sheets…</p>}
      {files&&!files.length&&<p>{project?'No spreadsheet yet for this project.':'No QualiVision files found.'}</p>}
      {files?.map(file=><div key={file.id} className="vh-remote-file">
        <div className="vh-tools"><span>{file.name}<small>{when(file.modifiedTime)} · {isSpreadsheet(file)?'Google Sheets':'Older JSON backup'}</small></span>
          <button className="qv-button" disabled={blocked} onClick={()=>review(file)}>Review</button>
        </div>
        {isSpreadsheet(file)&&<a className="qv-text-button" href={'https://docs.google.com/spreadsheets/d/'+encodeURIComponent(file.id)+'/edit'} target="_blank" rel="noopener noreferrer">Open spreadsheet ↗</a>}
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
              <button className="qv-button" disabled={blocked} onClick={()=>isSpreadsheet(file)||v.keepForever?review(file,v):ask(v.id)}>Review</button></div>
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

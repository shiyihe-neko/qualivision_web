import {ReconnectFolder,RestoreFiles} from './OriginalFiles';
import React,{useEffect,useRef,useState} from 'react';
import {History,Sheet,Download,X,RotateCcw,Check} from 'lucide-react';
import {download,type Study} from './model';
import {readRecovery,readLibrary,readVersion} from './libraryStorage';
import {parseStored,type Intent,type Revision} from './projectHistory';
import DrivePanel,{driveConfigured,useDrive,type RemoteProject} from './DrivePanel';
import Help from './Help';
import {approveSheetMerge,approveHistoricalRestore,readDriveBackup} from './driveBackup';
import {SheetChanges} from './SheetChanges';
import {VersionContents} from './VersionContents';
import './versionHistory.css';

const labels:Record<Revision['kind'],string>={created:'Project created',edit:'Automatic save',restore:'Restored version',
  import:'Imported backup',baseline:'Before upgrade',upgrade:'Upgraded project',checkpoint:'Named version','ai-review':'AI transcript review'};
const date=(at:string)=>new Date(at).toLocaleString();
const versionName=(r:Revision)=>r.label||labels[r.kind];
async function archive(entries:Revision[]){
  const {default:Zip}=await import('jszip');
  const zip=new Zip();
  zip.file('history.json',JSON.stringify({format:'qualivision-history-v1',entries},null,2));
  for(const r of entries)zip.file('versions/'+r.id+'.json',(await readVersion(r)).json);
  const url=URL.createObjectURL(await zip.generateAsync({type:'blob',compression:'DEFLATE'}));
  const a=document.createElement('a');a.href=url;a.download='QualiVision-history-'+new Date().toISOString().slice(0,10)+'.zip';
  a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
}

type Props={study:Study;entries:Revision[];ready:boolean;draft:boolean;apply:(p:Study,i:Intent,preserveContext?:boolean)=>void};
export function VersionHistory({study,entries,ready,draft,apply}:Props){
  const [visible,show]=useState(false),[remote,cloud]=useState(false);
  const [label,name]=useState(''),[busy,work]=useState(false),[error,warn]=useState('');
  const [preview,review]=useState<(RemoteProject&{revision?:Revision})>();
  const ref=useRef<HTMLDialogElement>(null);
  const drive=useDrive(study,ready?entries[0]:undefined);
  const [merge,compare]=useState<NonNullable<typeof drive.incoming>>();
  const current=useRef({study,draft,ready});current.current={study,draft,ready};
  useEffect(()=>{if(visible&&ref.current){
    ref.current.querySelector('input')?.setAttribute('autofocus','');
    ref.current.showModal();
  }},[visible]);
  const close=()=>{show(false);review(undefined);compare(undefined);name('');warn('');cloud(false)};
  async function run(fn:()=>Promise<void>){
    work(true);warn('');
    try{await fn()}catch(e){warn((e instanceof Error?e.message:'Could not read this version.')+' Your current project is unchanged.')}finally{work(false)}
  }
  const status=drive.error?'Sheets paused':drive.busy?'Saving to Sheets…':drive.enabled?drive.pending?'Sheets pending':'Saved to Sheets':'';
  const blocked=busy||!ready||draft;
  return <>
    <button className="qv-icon-button vh-trigger" aria-label="Version history" title="Version history and backups" onClick={()=>show(true)}>
      <History size={17}/>{status&&<small role="status">{status}</small>}</button>
    {visible&&<dialog className="vh-dialog" ref={ref} aria-labelledby="vh-title" onCancel={e=>{if(busy)e.preventDefault();else close()}}>
      <header><div><h2><span id="vh-title">Version history</span> <Help label="Version history">Automatic versions stay in this browser. Keep the latest 30 saves, seven recent days, ten named or recovery versions and four upgrade records. Export a copy before changing browsers or clearing site data. The ZIP contains project JSON files and a history index. Media stays separate.</Help></h2>
        <span>{study.title} · {remote?'Google Sheets':'This browser'}</span></div>
        <button className="qv-icon-button" aria-label="Close history" disabled={busy} onClick={close}><X size={18}/></button></header>
      {merge?<SheetChanges base={merge.base} local={study} remote={merge.study} blocked={blocked} back={()=>compare(undefined)} apply={async next=>{
        work(true);
        try{
        const snapshot=study,session=drive.session;
        if(!session||!merge.baseline)throw Error('Reconnect and check the sheet again.');
        const latest=await readDriveBackup(session,merge.file);
        if(latest.baseline?.fingerprint!==merge.baseline.fingerprint)throw Error('Sheet changed again. Cancel and check the latest changes.');
        if(current.current.study!==snapshot||current.current.draft||!current.current.ready)throw Error('Local project changed or is not saved. Review the comparison again.');
        await approveSheetMerge(session,merge.baseline,merge.study,next);
        if(current.current.study!==snapshot||current.current.draft||!current.current.ready)throw Error('Local project changed. Check changes before continuing.');
        drive.reviewComplete();apply(next,{kind:'restore',from:merge.from,label:'Reviewed Sheets changes'},true);close();
        }finally{work(false)}
      }}/>:preview?<section className="vh-review">
        <h3>{preview.revision?versionName(preview.revision):preview.historical?'Google historical version':'Cloud version'}</h3>
        <p>{preview.study.title} {preview.revision?' · '+date(preview.revision.at):preview.modified&&' · '+date(preview.modified)}</p>
        <div className="vh-counts"><strong>{preview.study.participants.length} participants</strong>
          <strong>{preview.study.observations.length} tasks</strong><strong>{preview.study.assignments.length} marks</strong></div>
        <VersionContents selected={preview.study} current={study}/>
        <p>Restoring creates a new version. You can return to the current version from this history.</p>
        {remote&&<p>Only the local project changes. Reconnect and enable autosave to update Google Sheets.</p>}
        <RestoreFiles current={study} study={preview.study} links={preview.originals} session={remote?drive.session:undefined} blocked={blocked}
          label="Restore this version" back={()=>review(undefined)} apply={()=>{void run(async()=>{
            const snapshot=current.current.study;
            if(remote&&preview.historical){
              if(!drive.session)throw Error('Reconnect Google Sheets and preview the version again.');
              await approveHistoricalRestore(drive.session,preview.historical,preview.study,preview.originals);
            }else if(remote&&drive.session&&preview.baseline)await approveSheetMerge(drive.session,preview.baseline,preview.study,preview.study);
            if(current.current.study!==snapshot||current.current.draft||!current.current.ready)throw Error('Your local project changed. Preview this version again before restoring.');
            const source=preview.historical;
            drive.reviewComplete();apply(preview.study,{kind:'restore',from:source?'google:'+source.fileId+':'+source.revisionId:preview.from,
              ...(source?{label:'Restored Google version · '+(preview.modified?date(preview.modified):source.revisionId)}:{})});close();
          });
          }}/>
        {error&&<p role="alert">{error}</p>}
      </section>:<>
      <div className="vh-tools vh-bar">
        {!remote&&<><form onSubmit={e=>{e.preventDefault();if(label.trim()&&!blocked){apply(study,{kind:'checkpoint',label:label.trim()});name('')}}}>
          <input aria-label="Version name" placeholder="Name this version" maxLength={80} value={label} onChange={e=>name(e.target.value)}/>
          <button className="qv-button" disabled={blocked||!label.trim()}>Save</button>
        </form>
        <button className="qv-text-button" disabled={busy||!entries.length} onClick={()=>run(()=>archive(entries))}><Download size={15}/>Export history</button></>}
        {driveConfigured&&<button className="qv-text-button" onClick={()=>{warn('');cloud(!remote)}}>{remote?<><History size={15}/>Local history</>:<><Sheet size={15}/>Google Sheets</>}</button>}
      </div>
      {remote&&<DrivePanel drive={drive} merge={compare} preview={value=>{
        if(value.study.id!==study.id){warn('This backup belongs to another project. Download it from Drive and use Restore project backup.');return}
        warn('');review(value);
      }}/>}
      {error&&<p role="alert">{error}</p>}
      {!remote&&<ReconnectFolder study={study}/>}
      {!remote&&!!study.operations?.length&&<details className="qx-method" style={{margin:'12px 0'}}><summary>Operation log · {study.operations.length}</summary>
        {study.operations.slice(-20).reverse().map(o=><p key={o.id}><strong>{o.origin==='undo'?'Undo · ':o.origin==='redo'?'Redo · ':''}{o.label}</strong> · {date(o.at)} · {o.actor.kind}{o.reason&&<><br/>{o.reason}</>}</p>)}
      </details>}
      {!remote&&<div className="vh-list">
        {entries.map((r,i)=><article key={r.id}>
          <div><strong>{versionName(r)}</strong>{i===0&&ready&&<b><Check size={12}/>Current</b>}
            <p>{date(r.at)}{r.areas.length?' · '+r.areas.slice(0,3).join(', ')+(r.areas.length>3?' +'+(r.areas.length-3):''):''}</p>
            <details><summary>{r.counts.people} participants · {r.counts.tasks} tasks · {r.counts.marks} marks</summary>
              <p>{r.actor.kind==='system'?'Migration':'Local browser '+r.actor.id.slice(0,8)} · {r.app==='legacy'?'Earlier version':'v'+r.app} · Schema {r.schema}</p>
              <p>Version {r.id}{r.parent&&<><br/>Parent {r.parent}</>}{r.from&&<><br/>Source {r.from}</>}</p>
              {r.tracks?.map(t=><p key={JSON.stringify([t.pair,t.task])}>{t.stream} · {t.labels.join(' / ')||'Track review'} · {t.task}</p>)}
              {r.decision&&<p>{r.decision.model} · {r.decision.decision} · {r.decision.operation} · {r.decision.interaction}</p>}
            </details>
          </div>
          <div className="vh-actions">
            <button className="qv-icon-button" title="Download project JSON" aria-label={'Download '+versionName(r)} disabled={busy} onClick={()=>run(async()=>download(r.id+'.json',(await readVersion(r)).json,'application/json'))}><Download size={16}/></button>
            {i>0&&<button className="qv-button" disabled={blocked} onClick={()=>run(async()=>review({study:(await readVersion(r)).study,from:r.id,revision:r}))}><RotateCcw size={14}/>Restore</button>}
          </div>
        </article>)}
        {!entries.length&&<p>No local versions yet. Use Export JSON to keep a separate copy.</p>}
      </div>}</>}
      <footer>{draft?'Save or cancel your draft before restoring.':!ready?'Waiting for the project to save.':remote?'For full history, open the spreadsheet and choose File → Version history.':'Local versions share this browser’s storage. Keep a separate copy and the original recordings.'}</footer>
    </dialog>}
  </>;
}

// If a pointer or library is unreadable, never overwrite it with an empty project.
export function Recovery({unavailable,create,cloudOnly=false}:{unavailable:boolean;create:(p:Study,i:Intent)=>void;cloudOnly?:boolean}){
  const [raw,setRaw]=useState<string>(),[previous,setPrevious]=useState<string>();
  const [remote,show]=useState(false),[preview,review]=useState<RemoteProject>();
  const [busy,work]=useState(false),[error,warn]=useState('');
  const selected=useRef(preview);selected.current=preview;
  const drive=useDrive();
  useEffect(()=>{
    if(unavailable)void readLibrary().then(r=>setRaw(r.json??undefined)).catch(()=>{});
    if(!cloudOnly)void readRecovery().then(setPrevious).catch(()=>{});
  },[unavailable]);
  let projects:Study[]=[];
  if(previous)try{projects=parseStored(previous).projects}catch{}
  return <div className="vh-recovery">
    {raw&&<button className="qv-button" onClick={()=>download('original-library.json',raw,'application/json')}>Download original library</button>}
    {previous&&<details open={unavailable}><summary>Recover previous local projects</summary>
      <p>Download a project JSON to restore in another browser. Original files stay separate.</p>
      {projects.map(p=><button key={p.id} className="qv-text-button" onClick={()=>download(p.id+'.json',JSON.stringify(p),'application/json')}>Download {p.title}</button>)}
      <button className="qv-text-button" onClick={()=>download('previous-library.json',previous,'application/json')}>Download previous library</button>
    </details>}
    {!unavailable&&driveConfigured&&<><button className="qv-text-button" onClick={()=>{review(undefined);show(!remote)}}>Restore from Google Sheets</button>
      {remote&&!preview&&<DrivePanel drive={drive} preview={review}/>}
      {preview&&<><p>{preview.modified&&date(preview.modified)} · {preview.study.observations.length} tasks · {preview.study.assignments.length} marks</p>
        <VersionContents selected={preview.study}/><RestoreFiles study={preview.study} links={preview.originals} session={drive.session} blocked={busy}
        label={'Restore '+preview.study.title} back={()=>{warn('');review(undefined)}} apply={()=>{void (async()=>{
          work(true);warn('');
          try{
            if(preview.historical){
              if(!drive.session)throw Error('Reconnect Google Sheets and preview the version again.');
              await approveHistoricalRestore(drive.session,preview.historical,preview.study,preview.originals);
            }
            if(selected.current!==preview)throw Error('Preview the version again before restoring.');
            const source=preview.historical;
            create(preview.study,{kind:'import',from:source?'google:'+source.fileId+':'+source.revisionId:preview.from});
          }catch(e){warn((e as Error).message)}finally{work(false)}
        })()}}/>{error&&<p role="alert">{error}</p>}</>}</>}
  </div>;
}

import Help from './Help';
import {MeasureColumns} from './MeasureColumns';
import {projectWithMeasures,readMeasures} from './projectMeasures';
import StudioBrand,{appVersion} from './StudioBrand';
import {upgradeCodebooks} from './codebookMigration';
import {projectBackup,type Intent} from './projectHistory';
import {pages} from './site';
import {createSample} from './samples';
import React, {useState} from 'react';
import {ArrowRight, ArrowUpFromLine, X} from 'lucide-react';
import {Study, newStudy, type Dataset} from './model';
import {upgradeMaterials} from './materials';
import {readLocalArchive,type BackupFile} from './projectArchive';
import {storeMissingFile} from './fileStore';
import {readDirectoryBackup} from './directoryBackup';


export async function projectFromFile(file:File):Promise<{study:Study;from?:string;files?:BackupFile[]}>{
  if(/\.zip$/i.test(file.name))return readLocalArchive(file);
  return projectBackup(JSON.parse(await file.text()));
}
export async function restoreBackupFiles(value:Awaited<ReturnType<typeof projectFromFile>>){
  if(value.files)for(const {key,file} of value.files)await storeMissingFile(key,file);
}

type Props={onCreate:(study:Study,intent?:Intent)=>void;onClose?:()=>void};
export function ProjectForm({onCreate,onClose}:Props){
  const [name,setName]=useState('');
  const input=React.useRef<HTMLInputElement>(null);
  const [table,setTable]=useState<Dataset>();
  const [key,setKey]=useState('');
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(false);
  const stagingStudy=React.useMemo(()=>newStudy('Import preview'),[]);
  async function upload(file:File){
    setLoading(true);setError('');
    try{
      const data=await readMeasures(file);
      setKey('participant_id' in data.rows[0]?'participant_id':'');
      setTable(data);
    }catch(e){setError(e instanceof Error?e.message:'Could not read CSV.')}
    finally{setLoading(false)}
  }
  const preview=React.useMemo<{study?:Study;measures?:string[];error?:string}>(()=>{
    if(!table||!key)return {};
    try{return projectWithMeasures(table,key)}
    catch(e){return {error:e instanceof Error?e.message:'Check the CSV file.'}}
  },[table,key]);
  const ready=!!name.trim()&&!loading&&(!table||!!preview?.study)&&!error;
  return <form className="project-form" onSubmit={event=>{
    event.preventDefault();
    if(ready)onCreate(preview?.study?{...preview.study,title:name.trim()}:newStudy(name));
  }}>
    {onClose&&<button type="button" className="qv-modal-close" aria-label="Close" onClick={onClose}><X size={18}/></button>}
    <h2>New project</h2>
    <label className="qv-field">Project name
      <input autoFocus required autoComplete="off" value={name} onChange={e=>setName(e.target.value)}/>
    </label>
    <div className="setup-measures">
      <input hidden ref={input} type="file" accept=".csv,text/csv" aria-label="Project measures CSV" onChange={e=>{
        const file=e.target.files?.[0];e.target.value='';if(file)void upload(file);
      }}/>
      <div>
        {table?<strong>{table.name}.csv</strong>:<button type="button" className="qv-text-button" disabled={loading} onClick={()=>input.current?.click()}>
          <ArrowUpFromLine size={15}/>{loading?'Reading CSV…':'Add scores or times (CSV)'}
        </button>}
        <Help label="Project measures">Use one row per participant with participant_id and numeric columns such as score or time. For task scores, include task and, if applicable, condition and trial. Match these IDs and names when adding recordings. You can also upload later in Analysis → Data.</Help>
        {(table||error)&&<button type="button" className="qv-icon-button" aria-label="Remove CSV" onClick={()=>{setTable(undefined);setError('')}}><X size={15}/></button>}
      </div>
      {table&& !('participant_id' in table.rows[0])&&<label>Participant ID column <select value={key} onChange={e=>setKey(e.target.value)}>
        <option value="">Choose column</option>
        {Object.keys(table.rows[0]).filter(k=>!['task','condition','Condition','trial','observation_id'].includes(k)).map(k=><option key={k}>{k}</option>)}
      </select></label>}
      {preview?.study&&<span role="status">{preview.study.participants.length} participant{preview.study.participants.length===1?'':'s'}
        {preview.study.observations.length>0&&' · '+preview.study.observations.length+(preview.study.observations.length===1?' task':' tasks')} · {preview.measures?.join(', ')}</span>}
      {table&&<MeasureColumns study={stagingStudy} dataset={table} save={setTable} notify={setError}/>}
      {(error||preview?.error)&&<span className="qv-error" role="alert">{error||preview?.error}</span>}
    </div>
    <button className="qv-button qv-primary" type="submit" disabled={!ready}>Create project <ArrowRight size={16}/></button>
  </form>;
}

export function ProjectStart({onCreate,unavailable,recovery}:{onCreate:Props['onCreate'];unavailable:boolean;recovery?:React.ReactNode}){
  const [error,setError]=useState('');
  return <div className="qv-app studio">
    <header className="app-header">
      <StudioBrand/>
      <small className="version-label">v{appVersion}</small><div className="spacer"/>
      {!pages&&<a className="qv-text-button" href="/v0.5.1/">Open v0.5.1 ↗</a>}
    </header>
    <main className="project-start">
      <section className="qv-panel">
        {unavailable?<div role="alert">Could not open your local projects. Saving is paused to protect them. Reopen this page in the original browser.</div>:<>
          {location.hash.startsWith('#clip=')&&<p role="status">This clip link needs its original project. Open it in the original browser or restore the project backup and reconnect its media.</p>}
          <ProjectForm onCreate={onCreate}/>
          <footer>
            <label className="qv-file-link"><ArrowUpFromLine size={15}/>Restore project backup
              <input type="file" aria-label="Restore project backup" accept=".json,.zip" hidden onChange={e=>{
                const f=e.target.files?.[0];e.target.value='';
                if(f)void projectFromFile(f).then(async value=>{await restoreBackupFiles(value);onCreate(value.study,{kind:'import',from:value.from})}).catch(e=>setError(e instanceof Error?e.message:'Choose a valid QualiVision backup.'));
              }}/>
            </label>
            <label className="qv-file-link"><ArrowUpFromLine size={15}/>Restore folder backup
              <input type="file" aria-label="Restore folder backup" hidden multiple {...{webkitdirectory:''}} onChange={e=>{
                const files=[...e.target.files??[]];e.target.value='';if(!files.length)return;
                void readDirectoryBackup(files).then(async value=>{await restoreBackupFiles(value);onCreate(value.study,{kind:'import',from:value.from})}).catch(error=>setError(error instanceof Error?error.message:'Choose a complete QualiVision backup folder.'));
              }}/>
            </label>
            <button className="qv-text-button" style={{marginTop:12}} onClick={()=>onCreate(upgradeCodebooks(upgradeMaterials({...createSample('tasks'),materials:[]})))}>Try a sample project</button>
            <small style={{marginTop:16,color:'#506774',textAlign:'center'}}>Projects save in this browser. Use Back up to download project data, with optional originals.</small>
            {error&&<p role="alert">{error}</p>}
          </footer>
        </>}
        {recovery}
      </section>
    </main>
  </div>
}

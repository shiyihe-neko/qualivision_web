import {upgradeCodebooks} from './codebookMigration';
import {independentCodes} from './codeUsage';
import {pages} from './site';
import {createSample} from './samples';
import React, {useState} from 'react';
import {ArrowRight, ArrowUpFromLine, PanelsTopLeft, X} from 'lucide-react';
import {isStudy, Study, newStudy} from './model';
import {upgradeMaterials} from './materials';
import {migrateSampleToEnglish} from './sampleMigration';

export async function projectFromFile(file:File){
  const parsed=JSON.parse(await file.text());
  if(!isStudy(parsed))throw Error('Choose a QualiVision JSON backup with valid project links.');
  const study=independentCodes(upgradeCodebooks(upgradeMaterials(migrateSampleToEnglish(parsed))));
  if(!isStudy(study))throw Error('The backup could not be upgraded safely.');
  return study;
}

type Props={onCreate:(study:Study)=>void;onClose?:()=>void};
export function ProjectForm({onCreate,onClose}:Props){
  const [name,setName]=useState('');
  return <form className="project-form" onSubmit={event=>{
    event.preventDefault();
    if(name.trim())onCreate(newStudy(name));
  }}>
    {onClose&&<button type="button" className="qv-modal-close" aria-label="Close" onClick={onClose}><X size={18}/></button>}
    <h2>New project</h2>
    <label className="qv-field">Project name
      <input autoFocus required autoComplete="off" value={name} onChange={e=>setName(e.target.value)}/>
    </label>
    <button className="qv-button qv-primary" type="submit" disabled={!name.trim()}>Create project <ArrowRight size={16}/></button>
  </form>;
}

export function ProjectStart({onCreate,unavailable}:{onCreate:Props['onCreate'];unavailable:boolean}){
  const [error,setError]=useState('');
  return <div className="qv-app studio">
    <header className="app-header">
      <div className="studio-brand"><span><PanelsTopLeft size={19}/></span>QualiVision</div>
      <small className="version-label">v0.7.70</small><div className="spacer"/>
      {!pages&&<a className="qv-text-button" href="/v0.5.1/">Open v0.5.1 ↗</a>}
    </header>
    <main className="project-start">
      <section className="qv-panel">
        {unavailable?<div role="alert">Could not open your local projects. Saving is paused to protect them. Reopen this page in the original browser.</div>:<>
          {location.hash.startsWith('#clip=')&&<p role="status">This clip link needs its original project. Open it in the original browser or restore the project backup and reconnect its media.</p>}
          <ProjectForm onCreate={onCreate}/>
          <footer>
            <label className="qv-file-link"><ArrowUpFromLine size={15}/>Restore project backup
              <input type="file" aria-label="Restore project backup" accept=".json" hidden onChange={e=>{
                const f=e.target.files?.[0];e.target.value='';
                if(f)void projectFromFile(f).then(onCreate).catch(()=>setError('Choose a valid QualiVision JSON backup.'));
              }}/>
            </label>
            <button className="qv-text-button" style={{marginTop:12}} onClick={()=>onCreate(upgradeCodebooks(upgradeMaterials({...createSample('tasks'),materials:[]})))}>Try a sample project</button>
            <small style={{marginTop:16,color:'#506774',textAlign:'center'}}>Projects save in this browser. Export JSON for a backup and keep your recordings separately.</small>
            {error&&<p role="alert">{error}</p>}
          </footer>
        </>}
      </section>
    </main>
  </div>
}

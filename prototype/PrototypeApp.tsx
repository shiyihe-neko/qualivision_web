import {ResearchNavigation} from './experimentContext';
import {projectLanding} from './projectLanding';
import {commitProjectCommand,compensateProjectCommand} from './projectCommands';
import {CommandContext} from './commandContext';
import StudioBrand,{appVersion} from './StudioBrand';
import {useIconHints} from './iconHints';
import {participantTarget} from './workspaceSelection';
import {resolveClipLink} from './evidenceLinks';
import {storagePrefix} from './site';

import FileManager from './FileManager';
import {taskCount} from './taskRepetitions';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, ChartNoAxesCombined, Check, CircleHelp, Database, Film, GitBranch, Plus, Settings2, Undo2, Redo2, X } from 'lucide-react';
import {ProjectForm,ProjectStart,projectFromFile,restoreBackupFiles} from './ProjectForm';
import {retainFrozenReports} from './reportVersions';
import {LocalBackup} from './LocalBackup';
import { download, Page, participantLabel, Study } from './model';
import {RecodeProvider} from './ClipRecode';
import {WorkspaceJump} from './ClipActions';
import Workspace,{type WorkspaceSeek} from './Workspace';
import Codebook from './Codebook';
import ParticipantLibrary from './ParticipantLibrary';
import BatchImport from './BatchImport';
import TranscriptPreparation from './RecordingPreparation';
import ParticipantImport from './ParticipantImport';
import Analysis from './Analysis';
import AISettings from './AISettings';
import {ResearchProvider,ResearchStatus,StageAssist} from './Research';
import Guide from './Guide';
import { confirmAction, DialogHost } from './dialogs';
import './prototype.css';
import './studio.css';
import './projectUI.css';
import './chevrons.css';
import Compare from './Compare';
import {AnalysisContextProvider} from './analysisContext';

import {useAnalysisSelection} from './AnalysisSelection';

import {Library,readLibrary,useLibrarySave,useHasDraft} from './libraryStorage';

import {loadLibrary,type Intent} from './projectHistory';
import {VersionHistory,Recovery} from './VersionHistory';
const pages: { id: Page; label: string; icon: typeof Film }[] = [
  { id:'workspace', label:'Workspace', icon:Film },
  { id:'codes', label:'Codebook', icon:GitBranch },
  { id:'analysis', label:'Analysis', icon:ChartNoAxesCombined },
  { id:'data', label:'Data', icon:Database },
];
export default function PrototypeApp() {
  useIconHints();
  const [initial,setInitial]=useState<Initial>();
  useEffect(()=>{
    let current=true;
    void readLibrary().then(({token,json})=>{
      if(current)setInitial({library:loadLibrary(json),token,json,readOnly:false});
    }).catch(()=>{
      if(current)setInitial({library:{active:'',projects:[]},token:null,json:null,readOnly:true});
    });
    return ()=>{current=false};
  },[]);
  if(!initial)return <p role="status">Opening local projects…</p>;
  if(!initial.library.projects.length){
    const create=(p:Study,intent?:Intent)=>setInitial({...initial,library:{active:p.id,projects:[p],intent}});
    return <ProjectStart unavailable={initial.readOnly} onCreate={create} recovery={<Recovery unavailable={initial.readOnly} create={create}/>}/>;
  }
  return <ProjectApp initial={initial}/>;
}
type Initial={library:Library;token:string|null;json:string|null;readOnly:boolean};
function lastTask(study:Study){
  let id:string|null=null;
  try{id=sessionStorage.getItem(storagePrefix+'qv-current-task:'+study.id)}catch{}
  return study.observations.find(o=>o.id===id)??study.observations[0];
}
export function ProjectApp({initial}:{initial:Initial}){
  const [library, setLibrary] = useState<Library>(initial.library);
  const [focusIds,setFocusIds] = useState<string[]>([]);
  const [comparedStudy,setComparedStudy] = useState('');
  const study = library.projects.find(p => p.id === library.active)!;
  const [importing, setImporting] = useState<boolean|'single'|'demo'>(false);
  const [undo,setUndo]=useState<{before:Study;next:Study}>();
  const [removal,setRemoval]=useState<{before:Study;next:Study;name:string;context:string;tags:string[]}>();
  useEffect(()=>{if(removal&&removal.next!==study)setRemoval(undefined)},[study,removal]);
  const dismissImport=()=>setImporting(false);
  const [page, storePage] = useState<Page>(()=>projectLanding(study));
  const lastAnalysis=useRef<{project:string;page:'analysis'|'compare'}>({project:study.id,page:'analysis'});
  if(lastAnalysis.current.project!==study.id)lastAnalysis.current={project:study.id,page:'analysis'};
  const scrolls=useRef(new Map<Page,number>());
  const [returnTo,setReturnTo]=useState<'analysis'|'compare'>();
  const setPage=(next:Page)=>{if(next!==page)scrolls.current.set(page,window.scrollY);if(next==='analysis'||next==='compare')lastAnalysis.current.page=next;storePage(next)};
  const [projection,setProjection]=useState<{source:Study;data:Study}>();
  const publishProjection=useCallback((source:Study,data:Study)=>setProjection(prior=>prior?.source===source&&prior.data===data?prior:{source,data}),[]);
  const [trackedBook,setTrackedBook]=useState('');
  const analysisFilters=useAnalysisSelection();
  const [filterTags, setFilterTags] = useState<string[]>([]);
  const [observationId, setObservationId] = useState(()=>lastTask(study)?.id ?? '');
  const [seek, setSeek] = useState<WorkspaceSeek>({ time: 0, tick: 0 });
  const [toast, setToast] = useState('');
  const [restoreError,setRestoreError]=useState('');
  const hasDraft=useHasDraft();
  const canLeave=async()=>!hasDraft||await confirmAction('Leave this view and discard unsaved drafts? Saved work will stay in this browser.');
  const changeAnalysisView=async(next:'analysis'|'compare',ids:string[]=[])=>{
    if(page!==next&&!await canLeave())return false;
    setFocusIds(ids);setPage(next);return true;
  };
  const {error:saveError,time:savedAt,journals,retry}=useLibrarySave(library,initial);
  const [generation,remount]=useState(0);
  const versions=journals.find(j=>j.project===study.id)?.entries??[];
  const [newProject, setNewProject] = useState(false);
  const importRef = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const notify = (message: string) => { setToast(message); clearTimeout(timer.current); timer.current = setTimeout(() => setToast(''), 4500); };
  const [commandActor]=useState(()=>({kind:'local' as const,id:'browser:'+crypto.randomUUID()}));
  const commandStack=useRef({project:study.id,undo:[] as string[],redo:[] as string[]});
  if(commandStack.current.project!==study.id)commandStack.current={project:study.id,undo:[],redo:[]};
  const lastOperation=study.operations?.find(o=>o.id===commandStack.current.undo.at(-1));
  const canUndo=!!lastOperation?.undoable&&!hasDraft&&!saveError;
  const canRedo=!!commandStack.current.redo.length&&!hasDraft&&!saveError;
  const canUndoCoding=canUndo&&!!lastOperation?.areas.some(a=>a==='evidence'||a==='assignments');
  const setStudy: React.Dispatch<React.SetStateAction<Study>> = change => {
    const id='operation:'+crypto.randomUUID();
    setLibrary(previous=>({active:previous.active,projects:previous.projects.map(p=>{
      if(p.id!==previous.active)return p;
      try{
        const result=commitProjectCommand(p,typeof change==='function'?change(p):change,{id,actor:commandActor});
        if(result.operation?.undoable&&!commandStack.current.undo.includes(id)){
          commandStack.current.undo.push(id);commandStack.current.redo=[];
        }
        return result.study;
      }catch(e){queueMicrotask(()=>notify((e as Error).message));return p}
    })}));
  };
  function reverseCommand(redo=false){
    if(hasDraft||saveError)return;
    const stack=commandStack.current,from=redo?stack.redo:stack.undo,to=redo?stack.undo:stack.redo,id=from.at(-1);
    if(!id)return;
    const operationId='operation:'+crypto.randomUUID();
    setLibrary(previous=>({active:previous.active,projects:previous.projects.map(p=>{
      if(p.id!==previous.active||p.id!==stack.project)return p;
      try{
        const result=compensateProjectCommand(p,id,{id:operationId,actor:commandActor},redo?'redo':'undo');
        if(result.operation&&from.at(-1)===id){from.pop();to.push(result.operation.id)}
        return result.study;
      }catch(e){queueMicrotask(()=>notify((e as Error).message));return p}
    })}));
  }
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      const target=e.target as HTMLElement;
      if(e.defaultPrevented||e.isComposing||!((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='z')||
        target.closest('input,textarea,select,[contenteditable="true"],dialog,[role="dialog"]'))return;
      if(e.shiftKey?canRedo:canUndo){e.preventDefault();reverseCommand(e.shiftKey)}
    };
    window.addEventListener('keydown',key);return ()=>window.removeEventListener('keydown',key);
  },[study,hasDraft,saveError,canUndo,canRedo]);
  useEffect(()=>{
    if(page==='compare')setComparedStudy(study.id);else document.querySelectorAll<HTMLMediaElement>('.case-media video').forEach(v=>v.pause());
    const frame=requestAnimationFrame(()=>window.scrollTo(0,scrolls.current.get(page)??0));
    return ()=>cancelAnimationFrame(frame);
  },[page,study.id]);
  useEffect(() => {
    const task=lastTask(study);
    scrolls.current.clear();setReturnTo(undefined);
    analysisFilters.reset();analysisFilters.setClusterId('');setFocusIds([]);setFilterTags([]);setTrackedBook('');setObservationId(task?.id??'');
    setSeek({time:task?.start??0,tick:Date.now()});
  },[study.id]);
  // A clip request is consumed on mount. Subsequent navigation must not reopen it.
  useEffect(()=>{
    if((seek.clipId||seek.materialId)&&page==='workspace'&&seek.observationId===observationId)
      setSeek(prev=>prev===seek?{...prev,clipId:undefined,materialId:undefined,annotationId:undefined}:prev);
  },[page,observationId,seek]);
  const [incoming,readLink]=useState(()=>location.hash);
  useEffect(()=>{
    const changed=()=>readLink(location.hash);
    window.addEventListener('hashchange',changed);
    return ()=>window.removeEventListener('hashchange',changed);
  },[]);
  useEffect(()=>{
    const target=resolveClipLink(library.projects,incoming);
    if(target===undefined)return;
    if(!target){
      notify('Clip unavailable. Restore the matching project in this browser or check the link.');
      return;
    }
    if(hasDraft){notify('Save or cancel your draft to open the linked clip.');return}
    if(study.id!==target.project){
      setLibrary(l=>({projects:l.projects,active:target.project}));
      return;
    }
    const {clip}=target;
    setFilterTags([]);setPage('workspace');setObservationId(clip.observationId);
    setSeek({observationId:clip.observationId,clipId:clip.id,recordingIds:clip.recordingIds,time:clip.start,tick:Date.now()});
    readLink('');
    history.replaceState(history.state,'',location.pathname+location.search);
  },[incoming,study.id,hasDraft,library.projects.length]);

  useEffect(()=>{
    if(study.observations.some(o=>o.id===observationId)){
      try{sessionStorage.setItem(storagePrefix+'qv-current-task:'+study.id,observationId)}catch{}
    }
  },[study.id,observationId]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const openEvidence = (id: string, time?: number, recordingIds?: string[]) => {
    if(page==='analysis'||page==='compare')setReturnTo(page);
    const person=study.observations.find(o=>o.id===id)?.participantId;
    if(filterTags.some(tag=>!study.participants.find(p=>p.id===person)?.tags?.includes(tag))) setFilterTags([]);
    setObservationId(id); setSeek({ observationId:id, time: time ?? study.observations.find(o => o.id === id)!.start, tick: Date.now(), recordingIds }); setPage('workspace'); };
  const resetParticipant=(context:string,tags:string[])=>{
    analysisFilters.reset();setObservationId(context);setFilterTags(tags);setFocusIds([]);setComparedStudy('');
    setSeek({time:0,tick:Date.now()});setUndo(undefined);
    try{sessionStorage.removeItem(storagePrefix+'qv-current-task:'+study.id)}catch{}
  };
  function applyVersion(value:Study,intent:Intent,preserveContext=false){
    if(!savedAt||saveError||hasDraft)return;
    commandStack.current={project:value.id,undo:[],redo:[]};
    setLibrary(l=>{
      try{return {active:value.id,intent,projects:l.projects.some(p=>p.id===value.id)
        ?l.projects.map(p=>p.id===value.id?retainFrozenReports(p,value):p):[...l.projects,value]}}
      catch(e){queueMicrotask(()=>notify((e as Error).message));return l}
    });
    if(intent.kind==='checkpoint'||preserveContext)return;
    lastAnalysis.current={project:value.id,page:'analysis'};
    resetParticipant(lastTask(value)?.id??'',[]);setRemoval(undefined);setTrackedBook('');
    analysisFilters.setClusterId('');setPage(projectLanding(value));
    setComparedStudy('');setImporting(false);remount(i=>i+1);
  }
  const importBackup = async (file: File) => {
    setRestoreError('');
    try {
      const backup=await projectFromFile(file),{study:value,from}=backup;
      if(library.projects.some(p=>p.id===value.id)&&!await confirmAction('Restore this backup as a new version? Your current project will remain in Version history.'))return;
      await restoreBackupFiles(backup);
      applyVersion(value,{kind:'import',from});
    } catch (error) { setRestoreError(error instanceof Error ? error.message : 'Could not restore the backup.'); }
  };
  const create=(p:Study)=>{
    setLibrary(l=>({active:p.id,projects:[...l.projects,p]}));
    setNewProject(false);setPage('data');
  };
  const openParticipant = (id: string) => { const observation = participantTarget(study.observations,id,study.observations.find(o=>o.id===observationId)); if (observation) openEvidence(observation.id); else {setObservationId('materials:'+id);setPage('workspace');} };
  return <CommandContext.Provider value={{undo:()=>reverseCommand(),canUndoCoding}}><ResearchProvider study={study} setStudy={setStudy} openEvidence={openEvidence} key={JSON.stringify([study.id,generation])}><div className="qv-app studio">
    <ResearchNavigation page={page} task={observationId} tick={seek.tick}/>
    <header className="app-header">
      <StudioBrand/>
      <small className="version-label">v{appVersion}</small>
      <div className="study-select"><select aria-label="Current study" value={study.id} onChange={async e=>{
        const active=e.target.value;
        if(!await canLeave())return;
        setLibrary(l=>({projects:l.projects,active}));setPage(projectLanding(library.projects.find(p=>p.id===active)!));
      }}>{library.projects.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></div>
      {study.id.startsWith('sample-')&&<span className="sample-tag">Synthetic</span>}
      <button className="qv-icon-button" title="New project" aria-label="New project" onClick={()=>setNewProject(true)}><Plus size={17}/></button>
      <div className="spacer"/>
      {saveError?<span role="alert" className="qv-save-error">{saveError} <button className="qv-text-button" onClick={retry}>Retry</button></span>:hasDraft?<span className="qv-draft-warning" role="status" title="Save drafts before leaving this workspace">Unsaved draft</span>:<span role="status" className="qv-save" title={savedAt?'Project saved in this browser at '+savedAt+'. Export a separate copy for recovery.':'Writing changes to this browser'}>{savedAt?<><Check size={14}/>Saved locally</>:'Saving…'}</span>}
      <VersionHistory study={study} entries={versions} draft={hasDraft} ready={!!savedAt&&!saveError} apply={applyVersion}/>
      <button disabled={!!saveError||!savedAt||hasDraft} className="qv-icon-button" title="Restore project backup" aria-label="Restore project backup" onClick={()=>importRef.current?.click()}><ArrowUpFromLine size={17}/></button>
      {!!study.operations?.length&&<>
        <button className="qv-icon-button" aria-label="Undo project edit" disabled={!canUndo} title={lastOperation&&!lastOperation.undoable?'Use module history for this change':lastOperation?'Undo '+lastOperation.label:'Undo'} onClick={()=>reverseCommand()}><Undo2 size={17}/></button>
        <button className="qv-icon-button" aria-label="Redo project edit" disabled={!canRedo} title="Redo project edit" onClick={()=>reverseCommand(true)}><Redo2 size={17}/></button>
      </>}
      <LocalBackup study={study} restore={async backup=>{await restoreBackupFiles(backup);applyVersion(backup.study,{kind:'import',from:backup.from})}} disabled={!!saveError||!savedAt||hasDraft}/>
      <input hidden ref={importRef} type="file" accept=".json,.zip" onChange={e=>{if(e.target.files?.[0])void importBackup(e.target.files[0]);e.target.value=''}}/>
    </header>
    <nav className="app-tabs" aria-label="Project">
      {pages.map(p=><button key={p.id} aria-current={page===p.id||(p.id==='analysis'&&page==='compare')?'page':undefined} onClick={async()=>{const next=p.id==='analysis'?lastAnalysis.current.page:p.id;if(page!==next&&!await canLeave())return;setFocusIds([]);setPage(next)}}><p.icon size={16}/>{p.label}</button>)}
      <div className="spacer"/>
      <ResearchStatus open={async()=>{if(await canLeave())setPage('ai')}}/>
      <button title="Settings" aria-label="Settings" aria-current={page==='ai'?'page':undefined} onClick={async()=>{if(await canLeave())setPage('ai')}}><Settings2 size={17}/></button>
      <button title="Guide" aria-label="Guide" aria-current={page==='guide'?'page':undefined} onClick={async()=>{if(await canLeave())setPage('guide')}}><CircleHelp size={17}/></button>
    </nav>
    <AnalysisContextProvider key={JSON.stringify([study.id,generation])}><main className="qv-content" key={study.id}>
      {returnTo&&page!=='analysis'&&page!=='compare'&&<button className="qv-text-button" onClick={async()=>{if(await canLeave())setPage(returnTo)}}>← Return to {returnTo==='compare'?'outcomes':'analysis'}</button>}
      {page==='workspace'&&<StageAssist stage="coding" task={observationId}/>}
      {page==='codes'&&<StageAssist stage="codebook"/>}
      {page==='data'&&<StageAssist stage="preparation"/>}
      <WorkspaceJump.Provider value={async(id,t,ids)=>{if(await canLeave())openEvidence(id,t,ids)}}>
      <RecodeProvider {...{study,page,setStudy}} open={async(...args)=>{if(await canLeave())openEvidence(...args)}}>
      <FileManager study={study} setStudy={setStudy} hasDraft={hasDraft}>
      {(page==='workspace'||page==='data')&&<TranscriptPreparation key={'transcript-preparation-'+study.id} study={study} setStudy={setStudy} configureAI={()=>setPage('ai')}/>}
      {(page==='analysis'||page==='compare')&&<Analysis {...{study,setStudy,openEvidence,notify,filterTags,setFilterTags,analysisFilters}}
        publishProjection={publishProjection} outcomes={page==='compare'} changeSection={changeAnalysisView}/>}
      {(page==='compare'||comparedStudy===study.id)&&<div hidden={page!=='compare'}><Compare key={study.id} codingStudy={projection?.source===study?projection.data:undefined} {...{study,setStudy,openEvidence,filterTags,setFilterTags,focusIds,analysisFilters}} clearFocus={()=>setFocusIds([])} onImport={()=>setImporting(true)}/></div>}
        {page === 'workspace' && <Workspace configureAI={() => setPage('ai')} filterTags={filterTags} setFilterTags={setFilterTags} key={study.id} study={study} setStudy={setStudy} observationId={observationId} setObservationId={async (id,row)=>{
          if(!await canLeave())return;
          setObservationId(id);
          if(row)setSeek({observationId:id,materialId:row.material?.id,annotationId:row.annotation?.id,
            time:row.clip?.start??row.timing?.start??study.observations.find(o=>o.id===id)?.start??0,
            recordingIds:row.recordingIds,tick:Date.now()});
        }} seek={seek} notify={notify} onImport={() => setImporting(true)}/>}
        {page === 'codes' && <Codebook study={study} setStudy={setStudy} openEvidence={openEvidence} notify={notify}/>}
        {page==='data'&&undo?.next===study&&<div className="ba-undo">Latest import · {taskCount(study.observations.length-undo.before.observations.length)}<button className="qv-text-button" onClick={()=>{setStudy(undo.before);setUndo(undefined);setObservationId(undo.before.observations[0]?.id??'');setFocusIds([]);notify('Batch undone.')}}>Undo batch</button></div>}
        {removal?.next===study&&<div className="fm-undo" role="status">
          <span>Deleted {removal.name}</span>
          <button className="qv-text-button" disabled={hasDraft} onClick={()=>{
            setStudy(s=>s===removal.next?removal.before:s);resetParticipant(removal.context,removal.tags);setRemoval(undefined);
          }}>Undo</button>
          <button className="qv-icon-button" aria-label="Dismiss undo" onClick={()=>setRemoval(undefined)}><X size={14}/></button>
        </div>}
        {page === 'data' && <ParticipantLibrary book={trackedBook} setBook={setTrackedBook}
          blocked={saveError|| (hasDraft?'Save or cancel drafts first.':undefined)}
          removed={(next,id,context,tags)=>{
            const original=study.observations.find(o=>o.id===observationId&&o.participantId===id)??study.observations.find(o=>o.participantId===id);
            setRemoval({before:study,next,name:participantLabel(study,id),context:original?.id??'materials:'+id,tags:filterTags});
            setStudy(s=>s===study?next:s);resetParticipant(context,tags);
          }} observationId={observationId} selectContext={setObservationId} single={()=>setImporting('single')} openTrial={id=>openEvidence(id)} filterTags={filterTags} setFilterTags={setFilterTags} study={study} setStudy={setStudy} notify={notify} onImport={() => setImporting(true)} openParticipant={openParticipant}/>}
        {page === 'ai' && <AISettings notify={notify}/>}
        {page === 'guide' && <Guide navigate={setPage} demo={()=>setImporting('demo')}/>}
      </FileManager>
      </RecodeProvider>
      </WorkspaceJump.Provider>
    </main></AnalysisContextProvider>
    <DialogHost/>
    {restoreError&&<div className="qv-toast" role="alert"><span>Backup not restored. {restoreError}</span><button aria-label="Dismiss restore error" onClick={()=>setRestoreError('')}><X size={15}/></button></div>}
    {(importing===true||importing==='demo')&&<BatchImport key={'batch-'+study.id} study={study} setStudy={setStudy} close={dismissImport} demo={importing==='demo'} single={()=>setImporting('single')} done={(before,next)=>{
      setStudy(next);setFilterTags([]);setUndo({before,next});setPage('data');dismissImport();
      const n=next.observations.length-before.observations.length;
      const files=(next.materials?.length??0)-(before.materials?.length??0);
      notify('Imported '+files+(files===1?' file':' files')+(n?' · '+taskCount(n):'')+'.');
    }}/>}
    {importing==='single' && <ParticipantImport study={study} setStudy={setStudy} close={() => setImporting(false)} notify={notify} openParticipant={(_id, observationId) => { setFilterTags([]); setPage('workspace'); setObservationId(observationId ?? ''); setSeek({ time: 0, tick: Date.now() }); }}/> }
    {toast && !importing && <div className="qv-toast" role="status"><Check size={17}/>{toast}<button aria-label="Dismiss notification" onClick={() => setToast('')}><X size={15}/></button></div>}
    {newProject&&<div className="qv-modal-backdrop"><section className="qv-modal" role="dialog" aria-modal="true" aria-label="New project">
      <ProjectForm onCreate={create} onClose={()=>setNewProject(false)}/>
      {!!savedAt&&!saveError&&!hasDraft&&<Recovery cloudOnly unavailable={false} create={async(p,intent)=>{
        if(library.projects.some(existing=>existing.id===p.id)&&!await confirmAction('Restore as a new version of this project? The current version stays in Version history.'))return;
        setNewProject(false);applyVersion(p,intent);
      }}/>}
    </section></div>}
  </div></ResearchProvider></CommandContext.Provider>;
}

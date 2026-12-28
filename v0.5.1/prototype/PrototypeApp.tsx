import React, { useEffect, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpFromLine, ChartNoAxesCombined, Check, ChevronDown, CircleHelp, Database, Film, GitBranch, LayoutDashboard, Plus, RotateCcw, Settings2, X } from 'lucide-react';
import { createSample } from './samples';
import { migrateSampleToEnglish } from './sampleMigration';
import { download, isStudy, Page, Study } from './model';
import Workspace from './Workspace';
import Codebook from './Codebook';
import ParticipantLibrary from './ParticipantLibrary';
import BatchImport from './BatchImport';
import ParticipantImport from './ParticipantImport';
import { upgradeMaterials } from './materials';
import Analysis from './Analysis';
import AISettings from './AISettings';
import Guide from './Guide';
import { confirmAction, DialogHost } from './dialogs';
import './prototype.css';
import './studio.css';
import Compare from './Compare';
import { colorStudy, COLOR_ID } from './colorStudy';
import { Columns2, PanelsTopLeft } from 'lucide-react';

import {Library,readLibrary,useLibrarySave,useHasDraft} from './libraryStorage';

function loadLibrary(raw:string|null): Library {
  const sample=colorStudy();
  if (raw) {
    const saved: Library = JSON.parse(raw);
    if (!saved.projects?.length || !saved.projects.every(isStudy) || !saved.projects.some(p=>p.id===saved.active))
      throw new Error('Invalid project library');
    const projects=saved.projects.map(p=>upgradeMaterials(migrateSampleToEnglish(p)));
    if (!projects.some(p=>p.id===COLOR_ID)) projects.unshift(sample);
    return {active:saved.active, projects};
  }
  return { active:COLOR_ID, projects:[sample,upgradeMaterials(createSample('tasks')),upgradeMaterials(createSample('sessions'))] };
}
const pages: { id: Page; label: string; icon: typeof Film }[] = [
  { id:'workspace', label:'Workspace', icon:Film },
  { id:'compare', label:'Compare', icon:Columns2 },
  { id:'codes', label:'Codebook', icon:GitBranch },
  { id:'analysis', label:'Analysis', icon:ChartNoAxesCombined },
  { id:'data', label:'Participants', icon:Database },
];
const demoLink=new URLSearchParams(location.search).get('demo')==='assignment';
const colorLink = new URLSearchParams(location.search).get('study') === 'color';
export default function PrototypeApp() {
  const [initial,setInitial]=useState<Initial>();
  useEffect(()=>{
    let current=true;
    void readLibrary().then(({token,json})=>{
      if(current)setInitial({library:loadLibrary(json),token,json,readOnly:false});
    }).catch(()=>{
      if(current)setInitial({library:{active:COLOR_ID,projects:[colorStudy()]},token:null,json:null,readOnly:true});
    });
    return ()=>{current=false};
  },[]);
  return initial?<ProjectApp initial={initial}/>:<p role="status">Opening local projects…</p>;
}
type Initial={library:Library;token:string|null;json:string|null;readOnly:boolean};
function ProjectApp({initial}:{initial:Initial}){
  const [library, setLibrary] = useState<Library>(()=>colorLink?{...initial.library,active:COLOR_ID}:initial.library);
  function clearStudyLink(){if(colorLink)history.replaceState(null,'',location.pathname)}
  const [focusId,setFocusId] = useState('');
  const [comparedStudy,setComparedStudy] = useState('');
  const study = library.projects.find(p => p.id === library.active)!;
  const [importing, setImporting] = useState<boolean|'legacy'|'demo'>(demoLink?'demo':false);
  const [undo,setUndo]=useState<{before:Study;next:Study}>();
  const dismissImport=()=>{setImporting(false);if(demoLink)history.replaceState(null,'',location.pathname)};
  const [page, setPage] = useState<Page>(demoLink?'data':new URLSearchParams(location.search).get('view')==='workspace'?'workspace':study.id===COLOR_ID?'compare':'workspace');
  const [filterTags, setFilterTags] = useState<string[]>([]);
  const [observationId, setObservationId] = useState(study.observations[0]?.id ?? '');
  const [seek, setSeek] = useState<{ observationId?:string; time: number; tick: number; recordingIds?: string[] }>({ time: 0, tick: 0 });
  const [toast, setToast] = useState('');
  const hasDraft=useHasDraft();
  const {error:saveError,time:savedAt}=useLibrarySave(library,initial);
  const [newProject, setNewProject] = useState(false);
  const [projectName, setProjectName] = useState("");
  const [template, setTemplate] = useState<Study['template']|'color'>('color');
  const importRef = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const notify = (message: string) => { setToast(message); clearTimeout(timer.current); timer.current = setTimeout(() => setToast(''), 4500); };
  const setStudy: React.Dispatch<React.SetStateAction<Study>> = change => setLibrary(previous => ({ ...previous, projects: previous.projects.map(p => p.id === previous.active ? (typeof change === 'function' ? change(p) : change) : p) }));
  useEffect(()=>{if(page==='compare')setComparedStudy(study.id);else document.querySelectorAll<HTMLMediaElement>('.case-media video').forEach(v=>v.pause()); window.scrollTo(0,0);},[page,study.id]);
  useEffect(() => { setFocusId('');setFilterTags([]); setObservationId(study.observations[0]?.id ?? ''); setSeek({ time: study.observations[0]?.start ?? 0, tick: Date.now() }); }, [study.id]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const openEvidence = (id: string, time?: number, recordingIds?: string[]) => {
    const person=study.observations.find(o=>o.id===id)?.participantId;
    if(filterTags.some(tag=>!study.participants.find(p=>p.id===person)?.tags?.includes(tag))) setFilterTags([]);
    setObservationId(id); setSeek({ observationId:id, time: time ?? study.observations.find(o => o.id === id)!.start, tick: Date.now(), recordingIds }); setPage('workspace'); };
  const reset = async () => {
    if (!await confirmAction("Resetting this sample removes its local edits. Export a backup first to keep your changes. Continue?")) return;
    setFocusId('');setStudy(study.id===COLOR_ID?colorStudy():upgradeMaterials(createSample(study.template))); notify("Sample restored to its initial state.");
  };
  const importBackup = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text());
      const value = isStudy(parsed) ? upgradeMaterials(migrateSampleToEnglish(parsed)) : parsed;
      if (!isStudy(value)) throw new Error("This is not a valid QualiVision v1 backup, or its links/time ranges are invalid.");
      if (library.projects.some(p => p.id === value.id) && !await confirmAction("Replace the local project with the same ID?")) return;
      clearStudyLink();setPage(value.id===COLOR_ID?'compare':'workspace');setFocusId('');setLibrary(p => ({ active: value.id, projects: [...p.projects.filter(x => x.id !== value.id), value] })); notify("Project loaded. JSON backups do not include original media files.");
    } catch (error) { notify(error instanceof Error ? error.message : "Could not restore the backup."); }
  };
  const create = () => {
    const sample = template==='color'?colorStudy():createSample(template), id = `project-${crypto.randomUUID()}`;
    const p: Study = { ...sample, id, title: projectName.trim(), subtitle: "Personal project · Customize participants, sessions, and observations", evidence: [], assignments: [], revisions: [], datasets: [], transcripts: [], views: [],
      participants: [], sessions: [], observations: [], materials: [] };
    clearStudyLink();setLibrary(l => ({ active: id, projects: [...l.projects, p] })); setNewProject(false); setPage('data'); notify("Project created.");
  };
  const openParticipant = (id: string) => { const observation = study.observations.find(o => o.participantId === id); if (observation) openEvidence(observation.id); else {setObservationId('materials:'+id);setPage('workspace');} };
  return <div className="qv-app studio">
    <header className="app-header">
      <div className="studio-brand"><span><PanelsTopLeft size={19}/></span>QualiVision</div>
      <div className="study-select"><select aria-label="Current study" value={study.id} onChange={e=>{
        const active=e.target.value;
        setLibrary(l=>({...l,active}));setPage(active===COLOR_ID?'compare':'workspace');
        clearStudyLink();
      }}>{library.projects.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select><ChevronDown size={14}/></div>
      {study.id.startsWith('sample-')&&<span className="sample-tag">Synthetic</span>}
      <button className="qv-icon-button" title="New project" aria-label="New project" onClick={()=>setNewProject(true)}><Plus size={17}/></button>
      <div className="spacer"/>
      {saveError?<span role="alert" className="qv-save-error">{saveError}</span>:hasDraft?<span className="qv-draft-warning" role="status" title="Save drafts before leaving this workspace">Unsaved draft</span>:<span role="status" className="qv-save" title={savedAt?'Project saved in this browser at '+savedAt+'. Export a separate copy for recovery.':'Writing changes to this browser'}>{savedAt?<><Check size={14}/>Saved locally · {savedAt}</>:'Saving…'}</span>}
      {study.id.startsWith('sample-')&&<button className="qv-icon-button" title="Reset sample" aria-label="Reset sample" onClick={reset}><RotateCcw size={16}/></button>}
      <button className="qv-icon-button" title="Restore project backup" aria-label="Restore project backup" onClick={()=>importRef.current?.click()}><ArrowUpFromLine size={17}/></button>
      <button className="qv-button export" title="Save a JSON backup including text, coding, notes and analysis views. Keep media files separately." aria-label="Export project" onClick={()=>download(study.id+'-'+new Date().toISOString().replace(/[:.]/g,'-')+'-backup.json',JSON.stringify(study,null,2),'application/json')}><ArrowDownToLine size={15}/><span>Export JSON</span></button>
      <input hidden ref={importRef} type="file" accept=".json" onChange={e=>{if(e.target.files?.[0])void importBackup(e.target.files[0]);e.target.value=''}}/>
    </header>
    <nav className="app-tabs" aria-label="Project">
      {pages.map(p=><button key={p.id} aria-current={page===p.id?'page':undefined} onClick={()=>{setFocusId('');setPage(p.id)}}><p.icon size={16}/>{p.label}</button>)}
      <div className="spacer"/>
      <button title="Settings" aria-label="Settings" aria-current={page==='ai'?'page':undefined} onClick={()=>setPage('ai')}><Settings2 size={17}/></button>
      <button title="Guide" aria-label="Guide" aria-current={page==='guide'?'page':undefined} onClick={()=>setPage('guide')}><CircleHelp size={17}/></button>
    </nav>
    <main className="qv-content" key={study.id}>
      {(page==='compare'||comparedStudy===study.id)&&<div hidden={page!=='compare'}><Compare key={study.id} {...{study,setStudy,openEvidence,filterTags,setFilterTags,focusId}} clearFocus={()=>setFocusId('')} onImport={()=>setImporting(true)}/></div>}
        {page === 'workspace' && <Workspace compare={()=>{setFocusId(observationId);setPage('compare')}} configureAI={() => setPage('ai')} filterTags={filterTags} setFilterTags={setFilterTags} key={study.id} study={study} setStudy={setStudy} observationId={observationId} setObservationId={setObservationId} seek={seek} notify={notify} onImport={() => setImporting(true)}/>}
        {page === 'codes' && <Codebook study={study} setStudy={setStudy} openEvidence={openEvidence} notify={notify}/>}
        {page==='data'&&undo?.next===study&&<div className="ba-undo">Latest import · {study.observations.length-undo.before.observations.length} trials<button className="qv-text-button" onClick={()=>{setStudy(undo.before);setUndo(undefined);setObservationId(undo.before.observations[0]?.id??'');setFocusId('');notify('Batch undone.')}}>Undo batch</button></div>}
        {page === 'data' && <ParticipantLibrary demo={()=>setImporting('demo')} single={()=>setImporting('legacy')} openTrial={id=>openEvidence(id)} filterTags={filterTags} setFilterTags={setFilterTags} study={study} setStudy={setStudy} notify={notify} onImport={() => setImporting(true)} openParticipant={openParticipant}/>}
        {page === 'analysis' && <Analysis inspect={id=>{setFocusId(id);setPage('compare')}} filterTags={filterTags} setFilterTags={setFilterTags} study={study} setStudy={setStudy} openEvidence={openEvidence} notify={notify}/>}
        {page === 'ai' && <AISettings study={study} setStudy={setStudy} notify={notify}/>}
        {page === 'guide' && <><a className="qv-text-button" href="/legacy">Original workspace ↗</a><Guide template={study.template} navigate={setPage}/></>}
    </main>
    <DialogHost/>
    {(importing===true||importing==='demo')&&<BatchImport key={study.id} study={study} setStudy={setStudy} close={dismissImport} demo={importing==='demo'} legacy={()=>setImporting('legacy')} done={(before,next)=>{
      setStudy(next);setFilterTags([]);setUndo({before,next});setPage('data');dismissImport();
      notify('Imported '+(next.observations.length-before.observations.length)+' trials.');
    }}/>}
    {importing==='legacy' && <ParticipantImport study={study} setStudy={setStudy} close={() => setImporting(false)} notify={notify} openParticipant={(_id, observationId) => { setPage('workspace'); setObservationId(observationId ?? ''); setSeek({ time: 0, tick: Date.now() }); }}/> }
    {toast && !importing && <div className="qv-toast" role="status"><Check size={17}/>{toast}<button aria-label="Dismiss notification" onClick={() => setToast('')}><X size={15}/></button></div>}
    {newProject && <div className="qv-modal-backdrop"><section className="qv-modal" role="dialog" aria-modal="true" aria-label="New project"><button className="qv-modal-close" aria-label="Close" onClick={() => setNewProject(false)}><X size={20}/></button><h2>New project</h2><label className="qv-field">Project name<input placeholder="Study name" value={projectName} onChange={e => setProjectName(e.target.value)}/></label><div className="qv-template-options">{(['color','tasks','sessions'] as const).map(t => <button key={t} onClick={() => setTemplate(t)} className={template === t ? 'selected' : ''}><LayoutDashboard size={22}/><strong>{t === 'color'?'Color study':t === 'tasks' ? "Tasks & conditions" : "Participants & sessions"}</strong><span>{t === 'color'?'Palettes and four coding streams':t === 'tasks' ? "Repeated tasks, conditions, and performance" : "Free use, reflection, and longitudinal observation"}</span></button>)}</div><button className="qv-button qv-primary" disabled={!projectName.trim()} onClick={create}><Plus size={16}/>Create project</button></section></div>}
  </div>;
}

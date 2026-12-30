import NameEditor from './NameEditor';
import {alias,type DisplayNames} from './model';
import {Placement} from './scopes';
import PlacementFields from './PlacementFields';
import {suggestSession,prepareSession,commitSession} from './sessionImport';
import React, { useRef, useState } from 'react';
import { AlertCircle, Check, FolderOpen, Files, Loader2, X } from 'lucide-react';
import { ImportItem, materialKind, selectedFileKind, parseTags, suggestedRole } from './materials';
import { Study, uid } from './model';
import { mediaDuration, storeFiles } from './fileStore';
import Help,{AssignmentHeaders} from './Help';
import {checks} from './assignment';
import {confirmAction} from './dialogs';
import {useDraftWarning} from './libraryStorage';

interface StagedFile extends Omit<ImportItem, 'participantId'> { file: File; assignment?:Placement; task?:string }
export default function ParticipantImport({ study, setStudy, close, notify, openParticipant }: { study: Study; setStudy: React.Dispatch<React.SetStateAction<Study>>; close: () => void; notify: (s: string) => void; openParticipant: (id: string, observationId?: string) => void }) {
  const folder = useRef<HTMLInputElement>(null), loose = useRef<HTMLInputElement>(null);
  const [fromFolder,setFromFolder]=useState(true),[files,setFiles]=useState<StagedFile[]>([]);
  const [names,setNames]=useState<DisplayNames>();
  const [naming,setNaming]=useState<string>();
  const [byFolder,setByFolder]=useState(false);
  const [id, setId] = useState(''), [tags, setTags] = useState(''), [task, setTask] = useState(''), [condition, setCondition] = useState('');
  const [busy, setBusy] = useState(false), [progress, setProgress] = useState(''), [error, setError] = useState('');
  const [folderFilter,setFolderFilter]=useState('');
  const person=id.trim(),hasFolders=files.some(f=>f.path.split('/').length>2);
  const folderTask=(path:string)=>byFolder&&hasFolders&&path.split('/').length>2?path.split('/')[1]:'';
  const folderNames=[...new Set(files.map(f=>folderTask(f.path)))];
  const activeFilter=byFolder&&hasFolders&&folderNames.includes(folderFilter.slice(1))?folderFilter:'';
  const taskFor=(f:StagedFile)=>f.task?.trim()||folderTask(f.path)||task.trim()||'Task activity';
  const items=suggestSession(files.map(f=>({...f,participantId:person,task:taskFor(f)})));
  const {batch,existing}=prepareSession(study,items,task,condition);
  const {errors,pending,trials}=checks(batch,study);
  const tasks=[...new Set([...study.observations.map(o=>o.task),...batch.tasks])];
  const sessions=study.sessions.filter(s=>s.participantId===person);
  let nextNumber=study.participants.length+1;
  while(study.participants.some(p=>[p.id,p.name].includes('Participant '+nextNumber)))nextNumber++;
  const suggestedPerson='Participant '+nextNumber;
  const known=study.participants.some(p=>p.id===person);
  const canClear=async()=>!files.length||await confirmAction('Discard these file assignments? Your project will stay unchanged.');
  useDraftWarning(!!files.length);
  const switchMode=async(folderMode:boolean)=>{
    if(fromFolder===folderMode||!await canClear())return;
    setNames(undefined);setFiles([]);setFolderFilter('');setError('');setByFolder(false);setFromFolder(folderMode);setId('');setTask('');
  };
  const read = async (list: FileList | null, isFolder: boolean) => {
    if (!list?.length) return;
    setBusy(true); setError('');
    const selected = Array.from(list).filter(f => !(f.webkitRelativePath || f.name).split('/').some(p => p.startsWith('.') || p === '__MACOSX'));

    try {
      if(!selected.length)throw Error('No visible files in this selection.');
      const result: StagedFile[] = isFolder?[]:[...files];
      for (let i = 0; i < selected.length; i++) {
        const file = selected[i]; setProgress(`Reading ${i + 1} / ${selected.length}: ${file.name}`);
        const kind = !isFolder?selectedFileKind(file.name):/\.(json|csv|tsv)$/i.test(file.name)?'text':materialKind(file.name), path = file.webkitRelativePath || file.name;
        if (kind === 'text' && file.size > 2 * 1024 * 1024) throw new Error(`${file.name}: text files must be smaller than 2 MB.`);
        result.push({ id: uid('material'), fileKey: uid('file'), path, label: file.name, kind, role: suggestedRole(file.name, kind), context: /interview|debrief|post[-_ ]?task/i.test(file.name) ? 'independent' : 'task', duration: ['audio', 'video'].includes(kind) ? await mediaDuration(file) : 0, text: kind === 'text' ? await file.text() : undefined, file });
      }
      if(isFolder){
        setNames(undefined);setFolderFilter('');
        setId(result[0].path.split('/')[0]);
        setByFolder(result.some(f=>f.path.split('/').length>2));
        result.sort((a,b)=>a.path.localeCompare(b.path,'en',{numeric:true}));
      }
      setFiles(result);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not read the selected files.'); }
    finally { setBusy(false); setProgress(''); }
  };
  const update = (fileId:string,changes:Partial<StagedFile>)=>{
    setError('');
    setFiles(previous=>previous.map(f=>f.id===fileId?{...f,...changes}:f));
  };
  const commit = async () => {
    setBusy(true); setError(''); setProgress('Saving files in this browser…');
    try {
      const next = commitSession(study, items, parseTags(tags), task, condition,names);
      await storeFiles(files.map(f=>({key:f.fileKey,file:f.file})));
      setStudy(next);close();notify(person+' · '+files.length+(files.length===1?' file':' files')+' imported.');
      openParticipant(person,next.observations.filter(o=>o.participantId===person).at(-1)?.id??'materials:'+person);
    } catch (e) { setError(e instanceof Error ? e.message : 'Import failed. No project records were changed.'); }
    finally { setBusy(false); setProgress(''); }
  };
  if(naming!==undefined)return <NameEditor study={study} batch={{...batch,names}} existing={existing}
    initial="files" focus={naming} close={()=>setNaming(undefined)} save={plan=>{setNames(plan);setNaming(undefined)}}/>;
  return <div className="qv-modal-backdrop"><section className={'qv-modal ba single-import'+(files.length?' ba-wide':'')} role="dialog" aria-modal="true" aria-label="Add participant">
    <button className="qv-modal-close" aria-label="Close importer" disabled={busy} onClick={async()=>{if(await canClear())close()}}><X size={20}/></button>
    <h2>Add participant<Help label="Participant import">Files stay in this browser. Choose one participant’s folder or select one or more individual files. Use the study folder importer for multiple participants.</Help></h2>
    <fieldset disabled={busy}>
      <div className="ba-bar">
        <div className="switcher">
          <button aria-pressed={fromFolder} onClick={()=>void switchMode(true)}><FolderOpen size={16}/>Participant folder</button>
          <button aria-pressed={!fromFolder} onClick={()=>void switchMode(false)}><Files size={16}/>Individual files</button>
        </div>
        {byFolder&&hasFolders&&<select className="single-folder-filter" aria-label="Filter source folder" value={activeFilter} onChange={e=>setFolderFilter(e.target.value)}>
          <option value="">All folders</option>
          {folderNames.map(name=><option key={name} value={'/'+name}>{name||'Participant root'} · {files.filter(f=>folderTask(f.path)===name).length}</option>)}
        </select>}
        {!!files.length&&<span>{files.length} {files.length===1?'file':'files'} · {trials.size} {trials.size===1?'task':'tasks'}</span>}
        {!!files.length&&<button className="qv-text-button name-offer" disabled={!person} title={person?'Review suggestions':'Enter a participant ID first'} onClick={()=>setNaming('')}>Suggested names</button>}
      </div>
      <input hidden multiple type="file" ref={folder} {...{webkitdirectory:'',directory:''}} onChange={e=>{void read(e.target.files,true);e.target.value=''}}/>
      <input hidden multiple type="file" ref={loose} onChange={e=>{void read(e.target.files,false);e.target.value=''}}/>
      {(!fromFolder||!!files.length)&&<div className="ba-batch-options">
        <label className="qv-field"><span>Participant ID<Help label="Participant ID">{fromFolder?'The folder name supplies the ID. Change it here if needed.':'Enter an ID or choose an existing participant. All selected files belong to this person.'}</Help></span>
          <span className="name-id-input"><input required aria-label="Participant ID" list="single-people" value={id} onChange={e=>setId(e.target.value)} placeholder={suggestedPerson}/>
          {!person&&<button type="button" aria-label={'Use '+suggestedPerson} className="qv-text-button single-suggestion" onClick={()=>setId(suggestedPerson)}>Use</button>}</span></label>
        {fromFolder&&hasFolders?<label className="qv-field"><span>Subfolders<Help label="Subfolders">Use one task per immediate subfolder, or combine all folders as a single session for synchronized camera views. Check the assignments below.</Help></span>
          <select aria-label="Subfolders" value={byFolder?'tasks':'session'} onChange={e=>{setFolderFilter('');setByFolder(e.target.value==='tasks')}}>
            <option value="tasks">One task per folder</option><option value="session">One session</option>
          </select></label>:null}
        <label className="qv-field"><span>Condition<Help label="Condition">Optional for tasks. Required for files shared at the condition level.</Help></span>
          <input aria-label="Condition" value={condition} onChange={e=>setCondition(e.target.value)} placeholder="Optional"/></label>
        {(!byFolder||!hasFolders)&&<label className="qv-field"><span>Default task<Help label="Default task">Applies to files without a task override. Change individual tasks in Assign to. Use Recording for the first file and Additional recording for the rest. Choose playback in Workspace.</Help></span>
          <input aria-label="Default task" list="single-tasks" value={task} onChange={e=>setTask(e.target.value)} placeholder="Task activity"/>
          </label>}
        <label className="qv-field"><span>Tags<Help label="Participant tags">Separate tags with commas. These are added to this participant.</Help></span>
          <input aria-label="Participant tags" value={tags} onChange={e=>setTags(e.target.value)} placeholder="Optional"/></label>
      </div>}
      <datalist id="single-people">{study.participants.map(p=><option value={p.id} key={p.id}/>)}</datalist>
      <datalist id="single-tasks">{tasks.map(t=><option value={t} key={t}/>)}</datalist>
      {known&&<div className="ba-info">Adding to existing participant · {person}</div>}
      {(!fromFolder||!files.length)&&<button className={'qv-button'+(files.length?'':' qv-primary')} onClick={()=>(fromFolder?folder:loose).current?.click()}>
        {fromFolder?<><FolderOpen size={16}/>Choose participant folder</>:<><Files size={16}/>{files.length?'Add more files':'Choose files'}</>}
      </button>}
      {!!files.length&&<div className="ba-scroll ba-placements"><table>
        <thead><tr><th>File<Help label="File naming">Pair recording.mp4 with recording.srt or recording.vtt in the same task. The interview can sit at the participant folder’s root. Review file roles before importing.</Help></th><AssignmentHeaders/></tr></thead>
        <tbody>{items.map((f,i)=>{
          if(activeFilter&&'/'+folderTask(f.path)!==activeFilter)return null;
          const a=f.assignment,raw=files[i];
          const views=items.filter(v=>v.task===f.task&&['recording','camera'].includes(v.assignment.materialRole));
          const attached=sessions.some(s=>s.recordings.some(r=>r.id===a.recordingTarget));
          const target=attached||views.some(v=>v.id===a.recordingTarget)?a.recordingTarget:!a.recordingTarget&&views.length===1?views[0].id:'';
          return <tr key={f.id}><td>
            <button className="qv-icon-button" aria-label={'Remove '+f.path} onClick={()=>{setError('');setFiles(files.filter(x=>x.id!==f.id))}}><X size={13}/></button>
            <button className="qv-text-button name-source" disabled={!person} title="Edit display name" onClick={()=>setNaming(f.id)}>
              {alias(names?.files,f.id)||(fromFolder?f.path.split('/').slice(1).join(' / '):f.label)}
            </button>
            {alias(names?.files,f.id)&&<small>{f.label}</small>}
            {['recording','camera'].includes(a.materialRole)&&<label className="ba-time"><input aria-label={'Duration for '+f.path} type="number" min="0" step="any" value={Number(f.duration.toFixed(3))} onChange={e=>update(f.id,{duration:Number(e.target.value)})}/>s</label>}
            {(errors.has(f.id)||pending.has(f.id))&&<small className="ba-warn">{errors.get(f.id)||'Choose a file type'}</small>}
          </td>
          <PlacementFields kind={f.kind} path={f.path} value={a} change={assignment=>update(f.id,{assignment})}/>
          <td>{a.scope==='participant'?person||'Enter ID':a.scope==='condition'?condition||'Enter condition':<>
            {!attached&&<input className="single-task" aria-label={'Task · '+f.path} list="single-tasks" value={raw.task??folderTask(f.path)} placeholder={task.trim()||'Task activity'}
              onChange={e=>update(f.id,{task:e.target.value,assignment:raw.assignment?{...a,recordingTarget:undefined}:undefined})}/>}
            {a.scope==='recording'&&<select aria-label={'Recording · '+f.path}
              value={target} onChange={e=>update(f.id,{assignment:{...a,recordingTarget:e.target.value||undefined}})}>
              <option value="">Choose recording…</option>
              {views.map(r=><option key={r.id} value={r.id}>{fromFolder&&!byFolder?r.path.split('/').slice(1).join(' / '):r.label}</option>)}
              {sessions.flatMap(s=>s.recordings.map(r=><option key={r.id} value={r.id}>{s.label} / {r.label}</option>))}
            </select>}
          </>}</td></tr>;
        })}</tbody>
      </table></div>}
    </fieldset>
    {error&&<div className="qv-error" role="alert"><AlertCircle size={15}/>{error}</div>}
    {busy&&<div role="status"><Loader2 size={15} className="qv-spin"/>{progress}</div>}
    {!!files.length&&<div className="ba-foot">
      <span className={errors.size||pending.size||!person?'ba-warn':''}>{!person?'Enter a participant ID':(files.length-errors.size-pending.size)+' / '+files.length+' ready'}</span>
      {fromFolder&&<button className="qv-text-button" disabled={busy} onClick={async()=>{if(await canClear())folder.current?.click()}}>Change folder</button>}
      <button className="qv-button qv-primary" disabled={busy||!person||!!errors.size||!!pending.size} onClick={()=>void commit()}><Check size={15}/>{known?'Add files':'Import participant'}</button>
    </div>}
  </section></div>;
}

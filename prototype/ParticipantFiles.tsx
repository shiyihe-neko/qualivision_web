import {TaskProgress,TaskStatus} from './CodingStatus';
import type {CodingProgress} from './codingProgress';
import {conditionGroups} from './conditionGroups';
import {conditionKey} from './taskRepetitions';
import {useConditionSections} from './ConditionHeader';
import RemoveParticipant from './RemoveParticipant';
import {participantLabel} from './model';
import React,{useRef,useState} from 'react';
import {ArrowUpRight,Ellipsis,FileImage,FileText,File as FileIcon,Music,Pencil,Plus,Search,Video,X} from 'lucide-react';
import {isStudy,uid,type Study,type Observation,type Material,type MaterialKind} from './model';
import {selectedFileKind,scriptFile} from './materials';
import {fileRoles,roleNames,scopeCaption,isInterview,type FileRole} from './scopes';
import {originalFilename,shortRecording,textFileLabel} from './recordingEvidence';
import {participantTasks} from './participantTasks';
import {mediaDuration,storeFiles} from './fileStore';
import {sourceMaterial,outcomeFileKind} from './outcomeUpload';
import {sourceLinks,defaultSourceLink} from './sourceLinks';
import {textSource} from './sourceEvidence';
import ContextField from './ContextField';
import {addRecording} from './fileChanges';
import {useFiles} from './fileContext';

type Props={
  coding:CodingProgress;
  study:Study;setStudy:React.Dispatch<React.SetStateAction<Study>>;participantId:string;
  remove:(next:Study)=>void;blocked?:string;
  o?:Observation;selectContext:(id:string)=>void;open:(id?:string)=>void;
};
const icons={video:Video,audio:Music,text:FileText,image:FileImage,pdf:FileIcon,file:FileIcon};

export default function ParticipantFiles(props:Props){
  const {study,coding,participantId,o,selectContext,open}=props;
  const person=study.participants.find(p=>p.id===participantId)!;
  const manager=useFiles();
  const [upload,setUpload]=useState<File>();
  const input=useRef<HTMLInputElement>(null);
  const [single,setSingle]=useState('');
  const [query,setQuery]=useState('');
  const {sections,overview,outcomes,files}=React.useMemo(()=>participantTasks(study,participantId),[study,participantId]);
  const canBrowse=sections.length>1||sections.length===1&&sections[0].files.length<files.length;
  const current=sections.find(s=>s.task.id===o?.id);
  const grouped=canBrowse&&(!current||single!==current.task.id);
  const choices=sections.map(s=>({id:s.task.id,label:s.label}));
  if(canBrowse)choices.unshift({id:'',label:'All tasks'});
  const term=query.trim().toLowerCase();
  const groups=grouped?overview:[{label:current?.label??'',files:current?.files??files,task:o}];
  const sharedWith=(m:Material)=>sections.filter(s=>s.files.includes(m));
  const matchingTasks=new Set(sections.filter(s=>s.label.toLowerCase().includes(term)).flatMap(s=>s.files));
  const shown=groups.map(g=>({...g,files:g.files.filter(m=>!term||matchingTasks.has(m)||
    [g.label,m.label,m.path,originalFilename(m),m.submissionName,outcomes.get(m.id)?.name,
      m.role==='primary'?shortRecording(study.sessions.find(s=>s.id===m.sessionId)?.recordings??[],m.id):''].join(' ').toLowerCase().includes(term))}))
    .filter(g=>!term||g.files.length||g.label.toLowerCase().includes(term));
  const count=shown.reduce((total,g)=>total+g.files.length,0);
  const activeKey=o?conditionKey(o):'';
  const section=useConditionSections(JSON.stringify([term,activeKey]));
  const buckets=conditionGroups(shown.filter(g=>g.task),g=>[g.task!],study.observations)
    .sort((a,b)=>Number(b.key===activeKey)-Number(a.key===activeKey));
  const common=shown.filter(g=>!g.task);
  function choose(id:string){
    setSingle(id);setQuery('');
    if(id)selectContext(id);
  }
  const renderFiles=(group:typeof shown[number])=><React.Fragment key={group.task?'task:'+group.task.id:group.label}>
      {grouped&&<div className="pf-task"><strong>{group.task?sections.find(s=>s.task.id===group.task!.id)?.shortLabel:group.label}</strong>
        {group.task&&<TaskStatus coding={coding} task={group.task}/> }
        {group.task&&!group.files.length&&<button className="qv-text-button pf-related" onClick={()=>choose(group.task!.id)}>
          {sections.find(s=>s.task.id===group.task!.id)?.files.length?'View shared files':'No files'}
        </button>}
        <div className="spacer"/>
        {group.task&&<button className="qv-text-button" onClick={()=>open(group.task!.id)}>Open workspace <ArrowUpRight size={13}/></button>}
      </div>}
      {group.files.map(m=>{
      const recordings=study.sessions.find(s=>s.id===(m.sessionId??group.task?.sessionId))?.recordings??[];
      const Icon=icons[m.kind],primary=m.role==='primary',outcome=outcomes.get(m.id);
      const name=primary?shortRecording(recordings,m.id):outcome?.name||m.submissionName||textFileLabel(m);
      const type=primary?'Recording':isInterview(m)?'Interview':m.materialRole&&m.materialRole!=='submission'?roleNames[m.materialRole]:
        outcome||m.asOutcome?'Outcome':textSource(m)==='Transcript'?'Transcript':'Reference';
      const target=m.recordingId||m.scopeRecordingId;
      const owners=grouped&&!group.task?sharedWith(m):[];
      const scope=owners.length>1?owners.length+' tasks':target?shortRecording(recordings,target):scopeCaption(m);
      return <div className="pf-row" key={m.id}>
        <Icon size={17}/><div title={m.path||originalFilename(m)}><strong>{name}</strong></div>
        <span title={owners.map(s=>s.label).join(' / ')}>{type}{outcome&&type!=='Outcome'?' · Outcome':''}
          {scope&&scope!=='Task'&&' · '+scope}</span>
        <button className="qv-icon-button" title="Rename" aria-label={'Rename '+name} onClick={()=>manager.open({m,action:'rename'})}><Pencil size={14}/></button>
        <button className="qv-icon-button" title="File options" aria-label={'File options for '+name} onClick={()=>manager.open({m,action:'menu'})}><Ellipsis size={17}/></button>
      </div>
    })}</React.Fragment>;
  return <section className="qv-panel pf-detail">
    <header>
      <h2 title={person.id}>{participantLabel(study,person.id)}</h2>
      <button className="qv-icon-button" title="Edit display names" aria-label="Edit display names"
        onClick={()=>manager.names({initial:'participants',focus:participantId,taskFocus:o?.task})}><Pencil size={14}/></button>
      <div className="spacer"/>
      {!grouped&&o&&<TaskStatus coding={coding} task={o}/>}
      {!grouped&&<button className="qv-text-button" onClick={()=>open(o?.id)} disabled={!o&&!files.length}>Open workspace <ArrowUpRight size={14}/></button>}
      <RemoveParticipant {...{study,participantId}} remove={props.remove} blocked={props.blocked}/>
    </header>
    <div className="pf-bar qv-contextbar">
      {!!choices.length&&<ContextField prefix="Participants" label="Task" options={choices} value={grouped?'':o?.id??''} change={choose}/>}
      <span className="pf-count">{count} {count===1?'file':'files'}</span>
      <div className="spacer"/>
      <label className="pf-search"><Search size={15}/><input type="search" aria-label="Find file or task" placeholder="Find file or task" value={query} onChange={e=>setQuery(e.target.value)}/></label>
      <input type="file" hidden ref={input} aria-label="Add participant file" onChange={e=>{setUpload(e.target.files?.[0]);e.target.value=''}}/>
      <button className="qv-text-button" onClick={()=>input.current?.click()}><Plus size={15}/>Add file</button>
    </div>
    <div className="pf-rows" key={grouped?'all:'+activeKey:o?.id}>
      {buckets.map(g=>{
        const tasks=g.items.flatMap(e=>e.tasks);
        const timed=coding.summary(tasks).total;
        const {header,expanded}=section(g.key,g.label,timed===tasks.length?null:tasks.length+(tasks.length===1?' task':' tasks'),
          <TaskProgress coding={coding} tasks={tasks} size="detail"/>);
        const titled=grouped&&(!!g.key||buckets.length>1);
        return <div key={g.key} role="group" aria-label={g.label} className="pf-condition">{titled&&header}
          {(!titled||expanded)&&g.items.map(({item})=>renderFiles(item))}</div>;
      })}
      {common.map(renderFiles)}
      {!count&&(term||!grouped)&&<div className="qv-empty">{term?'No matching files':'No files'}</div>}
    </div>
    {upload&&<AddFile {...props} tasks={grouped?sections:[]} file={upload} close={()=>setUpload(undefined)}/>}
  </section>;
}

function AddFile({study,setStudy,o:context,participantId,file,close,selectContext,tasks}:Props&{file:File;close:()=>void;tasks:{label:string;task:Observation}[]}){
  const [destination,setDestination]=useState('');
  const o=tasks.length?tasks.find(s=>s.task.id===destination)?.task:context;
  const session=study.sessions.find(s=>s.id===o?.sessionId);
  const links=o&&session?sourceLinks(study,session,o):undefined;
  const kind:MaterialKind=selectedFileKind(file.name);
  const media=kind==='video'||kind==='audio';
  const subtitle=/\.(srt|vtt)$/i.test(file.name);
  const [role,setRole]=useState<FileRole>(media?'recording':scriptFile(file.name)?'reference':subtitle?'transcript':/\.(json|csv|tsv)$/i.test(file.name)?'submission':kind==='text'?'transcript':'reference');
  const [link,setLink]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const owner=links&&(links.options.find(x=>x.value===link)??defaultSourceLink(links,role,session?.recordings.length===1?session.recordings[0].id:undefined));
  async function save(){
    setBusy(true);setError('');
    try{
      const id=uid('file'),label=file.name;
      let next:Study;
      if(media){
        const duration=await mediaDuration(file);
        next=addRecording(study,participantId,o?.id,{id,label,kind,duration,path:label,offset:0,src:'',fileKey:id});
      }else{
        outcomeFileKind(file);
        if(subtitle&&role==='transcript'&&!owner?.recordingTarget)throw Error('Link subtitles to a recording.');
        const text=kind==='text'?await file.text():undefined;
        if(kind==='text'&&!text?.trim())throw Error('This file has no text.');
        const assignment={materialRole:role,asOutcome:role==='submission'};
        const m:Material=o&&owner?sourceMaterial(study,o,{...assignment,scope:owner.scope,recordingTarget:owner.recordingTarget},{id,label,kind,text}):
          {...assignment,id,label,path:label,fileKey:id,participantId,scope:'participant',role:kind==='text'?'transcript':'reference',src:'',kind,text};
        next={...study,materials:[...(study.materials??[]),m]};
      }
      if(!isStudy(next))throw Error('Check the file type and link.');
      await storeFiles([{key:id,file}]);
      setStudy(current=>current===study?next:current);
      selectContext(o?.id??next.observations.find(x=>x.participantId===participantId)?.id??'materials:'+participantId);
      close();
    }catch(err){setError((err as Error).message);setBusy(false)}
  }
  return <div className="qv-modal-backdrop"><section className="qv-modal fm-dialog" role="dialog" aria-modal="true" aria-label="Add file">
    <button className="qv-modal-close" disabled={busy} aria-label="Close" onClick={close}><X size={17}/></button>
    <h2>Add file</h2>
    <div className="fm-context"><strong>{file.name}</strong><small>{study.participants.find(p=>p.id===participantId)?.name||participantId}</small></div>
    {!!tasks.length&&<label className="qv-field">Task<select value={destination} disabled={busy} onChange={e=>{setDestination(e.target.value);setLink('')}}>
      <option value="">Choose a task</option>
      {!media&&!subtitle&&<option value="participant:shared">Shared across tasks</option>}
      {tasks.map(s=><option key={s.task.id} value={s.task.id}>{s.label}</option>)}
    </select></label>}
    {media?(o||!tasks.length)&&<div className="qv-field">Recording · {links?.local.label||'New session'}</div>:<>
      <label className="qv-field">File type<select value={role} onChange={e=>{setRole(e.target.value as FileRole);setLink('')}}>
        {fileRoles(kind).filter(r=>r!=='pending'&&r!=='palette').map(r=><option key={r} value={r}>{roleNames[r]}</option>)}
      </select></label>
      {links&&<label className="qv-field">Link to<select value={owner?.value} onChange={e=>setLink(e.target.value)}>
        {links.options.map(x=><option key={x.value} value={x.value}>{x.label}</option>)}
      </select></label>}
    </>}
    {error&&<div className="qv-error" role="alert">{error}</div>}
    <footer><button className="qv-button" disabled={busy} onClick={close}>Cancel</button>
    <button className="qv-button qv-primary" disabled={busy||!!tasks.length&&!destination} onClick={save}>Add file</button></footer>
  </section></div>;
}

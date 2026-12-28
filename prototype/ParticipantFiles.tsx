import {participantLabel} from './model';
import React,{useRef,useState} from 'react';
import {ArrowUpRight,Ellipsis,FileImage,FileText,File as FileIcon,Music,Pencil,Plus,Video,X} from 'lucide-react';
import {isStudy,uid,type Study,type Observation,type Material,type MaterialKind} from './model';
import {participantMaterials,materialKind} from './materials';
import {appliesTo,fileRoles,roleNames,scopeCaption,isInterview,type FileRole} from './scopes';
import {originalFilename,shortRecording,textFileLabel} from './recordingEvidence';
import {outcomesFor} from './workspaceData';
import {mediaDuration,storeFiles} from './fileStore';
import {sourceMaterial,outcomeFileKind} from './outcomeUpload';
import {sourceLinks,defaultSourceLink} from './sourceLinks';
import {textSource} from './sourceEvidence';
import {workspaceSelection} from './workspaceSelection';
import ContextField from './ContextField';
import {addRecording} from './fileChanges';
import {useFiles} from './fileContext';

type Props={
  study:Study;setStudy:React.Dispatch<React.SetStateAction<Study>>;participantId:string;
  o?:Observation;selectContext:(id:string)=>void;open:()=>void;
};
const icons={video:Video,audio:Music,text:FileText,image:FileImage,pdf:FileIcon,file:FileIcon};

export default function ParticipantFiles(props:Props){
  const {study,participantId,o,selectContext,open}=props;
  const person=study.participants.find(p=>p.id===participantId)!;
  const manager=useFiles();
  const [upload,setUpload]=useState<File>();
  const input=useRef<HTMLInputElement>(null);
  const options=o&&workspaceSelection(study,o);
  const recordings=study.sessions.find(s=>s.id===o?.sessionId)?.recordings??[];
  const outcomes=new Map((o?outcomesFor(study,o):[]).flatMap(r=>r.value?.materialId?[[r.value.materialId,r.value] as const]:[]));
  const all=participantMaterials(study,participantId);
  const files=all.filter(m=>!o||outcomes.has(m.id)||(m.role==='primary'?m.sessionId===o.sessionId:appliesTo(m,o)))
    .sort((a,b)=>Number(b.role==='primary')-Number(a.role==='primary'));
  return <section className="qv-panel pf-detail">
    <header>
      <h2 title={person.id}>{participantLabel(study,person.id)}</h2>
      <button className="qv-icon-button" title="Edit display names" aria-label="Edit display names"
        onClick={()=>manager.names({initial:'participants',focus:participantId,taskFocus:o?.task})}><Pencil size={14}/></button>
      <div className="spacer"/>
      <button className="qv-text-button" onClick={open} disabled={!o&&!files.length}>Open workspace <ArrowUpRight size={14}/></button>
    </header>
    {options&&o&&!!(options.conditions.length+options.tasks.length+options.attempts.length)&&
      <div className="qv-contextbar qv-participant-context">
        {([['Condition',options.conditions],['Task',options.tasks],['Attempt',options.attempts]] as const).map(([label,items])=>
          <ContextField key={label} prefix="Participants" label={label} options={items} value={o.id} change={selectContext}/>)}
      </div>}
    <div className="pf-bar"><strong>Files</strong><span className="pf-count">{files.length}</span><div className="spacer"/>
      {all.length>files.length&&<button className="qv-text-button" onClick={()=>manager.list(person.id)}>All files ({all.length})</button>}
      <input type="file" hidden ref={input} aria-label="Add participant file" onChange={e=>{setUpload(e.target.files?.[0]);e.target.value=''}}/>
      <button className="qv-text-button" onClick={()=>input.current?.click()}><Plus size={15}/>Add file</button>
    </div>
    <div className="pf-rows">{files.map(m=>{
      const Icon=icons[m.kind],primary=m.role==='primary',outcome=outcomes.get(m.id);
      const name=primary?shortRecording(recordings,m.id):outcome?.name||m.submissionName||textFileLabel(m);
      const type=primary?'Recording':isInterview(m)?'Interview':m.materialRole&&m.materialRole!=='submission'?roleNames[m.materialRole]:
        outcome||m.asOutcome?'Outcome':textSource(m)==='Transcript'?'Transcript':'Reference';
      const target=m.recordingId||m.scopeRecordingId;
      const scope=target?shortRecording(recordings,target):primary&&!options?.tasks.length?
        (options?.conditions.length?'Condition':'Session'):scopeCaption(m);
      return <div className="pf-row" key={m.id}>
        <Icon size={17}/><div title={m.path}><strong>{name}</strong>
        {originalFilename(m)!==name&&<small>Original · {originalFilename(m)}</small>}</div>
        <span>{type}{outcome&&type!=='Outcome'?' · Outcome':''}</span>
        <span>{scope}</span>
        <button className="qv-icon-button" title="Rename" aria-label={'Rename '+name} onClick={()=>manager.open({m,action:'rename'})}><Pencil size={14}/></button>
        <button className="qv-icon-button" title="File options" aria-label={'File options for '+name} onClick={()=>manager.open({m,action:'menu'})}><Ellipsis size={17}/></button>
      </div>
    })}{!files.length&&<div className="qv-empty">No files</div>}</div>
    {upload&&<AddFile {...props} file={upload} close={()=>setUpload(undefined)}/>}
  </section>;
}

function AddFile({study,setStudy,o,participantId,file,close,selectContext}:Props&{file:File;close:()=>void}){
  const session=study.sessions.find(s=>s.id===o?.sessionId);
  const links=o&&session?sourceLinks(study,session,o):undefined;
  const kind:MaterialKind=/\.(json|csv|tsv)$/i.test(file.name)?'text':materialKind(file.name);
  const media=kind==='video'||kind==='audio';
  const subtitle=/\.(srt|vtt)$/i.test(file.name);
  const [role,setRole]=useState<FileRole>(media?'recording':subtitle?'transcript':/\.(json|csv|tsv)$/i.test(file.name)?'submission':kind==='text'?'transcript':'reference');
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
    {media?<div className="qv-field">Recording · {links?.local.label||'New session'}</div>:<>
      <label className="qv-field">File type<select value={role} onChange={e=>{setRole(e.target.value as FileRole);setLink('')}}>
        {fileRoles(kind).filter(r=>r!=='pending'&&r!=='palette').map(r=><option key={r} value={r}>{roleNames[r]}</option>)}
      </select></label>
      {links&&<label className="qv-field">Link to<select value={owner?.value} onChange={e=>setLink(e.target.value)}>
        {links.options.map(x=><option key={x.value} value={x.value}>{x.label}</option>)}
      </select></label>}
    </>}
    {error&&<div className="qv-error" role="alert">{error}</div>}
    <footer><button className="qv-button" disabled={busy} onClick={close}>Cancel</button>
    <button className="qv-button qv-primary" disabled={busy} onClick={save}>Add file</button></footer>
  </section></div>;
}

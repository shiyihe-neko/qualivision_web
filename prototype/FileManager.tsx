import {conditionTask} from './taskContext';
import React,{useState} from 'react';
import {Manager,type Action,type Request,type NameTarget} from './fileContext';
import {ArrowRightLeft,Ellipsis,Pencil,Trash2,Upload,X,Undo2} from 'lucide-react';
import {Study,Material,uid,clock,Observation,alias,participantLabel} from './model';
import {materialKind,participantMaterials} from './materials';
import {roleNames,scopeCaption,isInterview} from './scopes';
import {repeatedTasks,repeatLabel} from './taskRepetitions';
import {mediaDuration,storeFiles} from './fileStore';
import {changeRecording,removeFile,FileChange,renameFiles,reviewUpload} from './fileChanges';
import {originalFilename} from './recordingEvidence';
import {similarFileNames,suggestedFileName} from './fileNaming';
import NameEditor from './NameEditor';
import {withAliases} from './stagedNames';
import './fileManager.css';

type Props={study:Study;setStudy:React.Dispatch<React.SetStateAction<Study>>;children:React.ReactNode;hasDraft:boolean};
const headings={menu:'File options',move:'Move recording',rename:'Rename',remove:'Delete file',replace:'Re-upload file'};
const accepts={video:'video/*,audio/*',audio:'audio/*,video/*',text:'.txt,.md,.srt,.vtt,.json,.csv,.tsv',image:'.jpg,.jpeg,.png,.webp,.gif,.bmp,.svg',pdf:'.pdf',file:''};
function location(study:Study,m:Material){
  const session=study.sessions.find(s=>s.id===m.sessionId);
  const position=session?.recordings.findIndex(r=>r.id===(m.recordingId||m.scopeRecordingId||m.id))??-1;
  const role=m.role==='primary'?'Recording':m.materialRole?roleNames[m.materialRole]:isInterview(m)?'Interview':
    m.transcriptSessionId||m.recordingId?'Transcript':'';
  return [role,session?.label,position>=0&&session!.recordings.length>1?'#'+(position+1):'',m.role==='primary'?clock(m.duration??session?.duration??0):scopeCaption(m)].filter(Boolean).join(' · ');
}
export default function FileManager({study,setStudy,children,hasDraft}:Props){
  const [request,open]=useState<Request>();
  const [target,names]=useState<NameTarget>();
  const [undo,setUndo]=useState<{before:Study;next:Study;message:string}>();
  const undoBar=undo?.next===study&&<div className="fm-undo" role="status"><span>{undo.message}</span>
    <button className="qv-text-button" onClick={()=>{setStudy(s=>s===undo.next?undo.before:s);setUndo(undefined)}}><Undo2 size={15}/>Undo</button>
    <button className="qv-icon-button" aria-label="Dismiss undo" onClick={()=>setUndo(undefined)}><X size={14}/></button>
  </div>;
  return <Manager.Provider value={{names,open}}>
    {children}
    {target&&<NameEditor study={study} {...target} close={()=>names(undefined)} save={plan=>{
      const updated=withAliases(study,plan);
      const changes=plan.files?study.participants.flatMap(p=>participantMaterials(study,p.id)).flatMap(file=>{
        const name=alias(plan.files,file.id);
        return name?[{file,name}]:[];
      }):[];
      const next=changes.length?renameFiles(updated,changes).next:updated;
      setUndo({before:study,next,message:'Display names updated'});setStudy(next);names(undefined);
    }}/>}
    {!request&&!target&&undoBar}
    {request&&<FileDialog key={request.action} study={study} request={request} open={open} hasDraft={hasDraft} close={()=>open(undefined)} commit={(next,message)=>{
      setUndo({before:study,next,message});setStudy(s=>s===study?next:s);open(undefined);
    }}/>}
  </Manager.Provider>
}
function FileDialog({study,request,open,close,commit,hasDraft}:{study:Study;request:Request;open:(r:Request)=>void;close:()=>void;commit:(s:Study,msg:string)=>void;hasDraft:boolean}){
  const {m,action}=request;
  const [file,setFile]=useState(request.file);
  const [participant,setParticipant]=useState(m.participantId),[task,setTask]=useState('');
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const [preview,setPreview]=useState<{change:FileChange;key?:string;before:Study;original?:boolean}>();
  const repeats=repeatedTasks(study.observations);
  const destinations=study.observations.filter(o=>o.sessionId!==m.sessionId);
  const targetName=(o:Observation)=>[conditionTask(o,study),o.order?'Order '+o.order:'',repeatLabel(repeats,o.id)].filter(Boolean).join(' · ');
  const actions:Action[]=m.role==='primary'?['rename','replace','move','remove']:['rename','replace','remove'];
  const icons={menu:Ellipsis,rename:Pencil,move:ArrowRightLeft,remove:Trash2,replace:Upload};
  const pick=action==='replace';
  async function review(revised=false){
    setBusy(true);setError('');
    try{
      if(pick){
        if(revised)setPreview(undefined);
        if(!file)throw Error('Select a file.');
        const text=materialKind(file.name)==='text'||/\.(json|csv|tsv)$/i.test(file.name);
        if(text&&file.size>2*1024*1024)throw Error('Choose a text file up to 2 MB.');
        const duration=m.kind==='video'||m.kind==='audio'?await mediaDuration(file):0;
        const key=uid('file');
        const upload=reviewUpload(study,m,key,file.name,duration,text?await file.text():undefined,revised);
        setPreview({before:study,key,...upload});
      }else{
        const change=action==='move'?changeRecording(study,m.id,task):removeFile(study,m);
        setPreview({before:study,change});
      }
    }catch(e){setError((e as Error).message)}finally{setBusy(false)}
  }
  React.useEffect(()=>{if(action==='remove')void review()},[action,study]);
  async function apply(){
    if(!preview)return;
    setBusy(true);
    try{
      if(preview.before!==study)throw Error('The project changed. Review this operation again.');
      if(preview.key&&file)await storeFiles([{key:preview.key,file}]);
      commit(preview.change.next,m.label+' · '+({rename:'Renamed',replace:preview.original?'Reconnected':'Replaced',remove:'Deleted',move:'Moved',menu:''})[action]);
    }catch(e){setError((e as Error).message);setBusy(false)}
  }
  if(action==='rename')return <RenameDialog study={study} file={m} close={close} commit={commit} hasDraft={hasDraft}/>;
  const title=headings[action];
  return <div className="qv-modal-backdrop"><section className="qv-modal fm-dialog" role="dialog" aria-modal="true" aria-label={title}>
    <button className="qv-modal-close" disabled={busy} aria-label="Close file options" onClick={close}><X size={18}/></button>
    <h2>{title}</h2>
    <div className="fm-context"><strong>{m.label}</strong>{pick&&<small>Original · {originalFilename(m)}{file&&' → '+file.name}</small>}<small>{study.participants.find(p=>p.id===m.participantId)?.name||m.participantId} · {location(study,m)}</small>
      {preview&&action==='move'&&<strong className="fm-destination">→ {participant} · {targetName(destinations.find(o=>o.id===task)!)}</strong>}
    </div>
    {action==='menu'?<div className="fm-menu">{actions.map(a=>{
      const Icon=icons[a];
      return <button key={a} className={a==='remove'?'fm-danger':''} onClick={()=>open({m,action:a})}><Icon size={16}/>{headings[a]}</button>
    })}</div>:<>
      {preview?<div className="fm-review">{preview.change.summary.split('\n').map((t,i)=><p key={i}>{t}</p>)}

        {preview.original&&<button className="qv-text-button" disabled={busy} onClick={()=>review(true)}>This is a revised file</button>}
        {hasDraft&&<p className="fm-danger">Unsaved workspace drafts may be lost. Save them before continuing.</p>}
      </div>:<fieldset disabled={busy}>
        {pick&&<label className="qv-field">{'Choose file'}<input type="file" aria-label="Choose file" accept={action==='replace'&&m.materialRole==='submission'?[accepts.text,accepts.image,accepts.pdf].join(','):accepts[m.kind]} onChange={e=>{setFile(e.target.files?.[0]);setError('')}}/></label>}
        {action==='move'&&<>
          <label className="qv-field">Participant<select aria-label="Destination participant" value={participant} onChange={e=>{setParticipant(e.target.value);setTask('')}}>{study.participants.map(p=><option key={p.id} value={p.id}>{participantLabel(study,p.id)}</option>)}</select></label>
          <label className="qv-field">Task<select aria-label="Destination task" value={task} onChange={e=>setTask(e.target.value)}><option value="">Choose a different session</option>{destinations.filter(o=>o.participantId===participant).map(o=><option key={o.id} value={o.id}>{targetName(o)}</option>)}</select></label>
        </>}
        {action==='remove'&&<p>Delete this file from the project? The original stays on disk.</p>}
      </fieldset>}
      {error&&<div role="alert" className="qv-error">{error}</div>}
      <footer><button className="qv-button" disabled={busy} onClick={()=>{if(preview&&action!=='remove'){setPreview(undefined);setError('')}else close()}}>{preview&&action!=='remove'?'Back':'Cancel'}</button>
        <button className={'qv-button '+(preview&&action==='remove'?'fm-delete':'qv-primary')} disabled={busy||(pick&&!file)||(action==='move'&&!task)} onClick={()=>preview?apply():review()}>{!preview?'Review changes':pick?(preview.original?'Confirm original':'Replace file'):headings[action]}</button>
      </footer>
    </>}
  </section></div>
}

function RenameDialog({study,file,close,commit,hasDraft}:{study:Study;file:Material;close:()=>void;commit:(s:Study,msg:string)=>void;hasDraft:boolean}){
  const [name,setName]=useState(file.label);
  const [batch,setBatch]=useState(false);
  const [excluded,setExcluded]=useState<string[]>([]);
  const [error,setError]=useState('');
  const suggestion=suggestedFileName(study,file);
  const matches=React.useMemo(()=>similarFileNames(study,file,name),[study,file,name]);
  const selected=batch?matches.filter(row=>!excluded.includes(row.file.id)):[];
  const changes=name.trim()===file.label?selected:[{file,name},...selected];
  function update(value:string){
    setName(value);setBatch(false);setExcluded([]);setError('');
  }
  return <div className="qv-modal-backdrop"><section className="qv-modal fm-dialog fm-rename" role="dialog" aria-modal="true" aria-label="Rename file">
    <button className="qv-modal-close" aria-label="Close" onClick={close}><X size={18}/></button>
    <h2>Rename file</h2>
    <div className="fm-original" title={file.path}>Original · {originalFilename(file)}</div>
    <form onSubmit={e=>{
      e.preventDefault();
      if(!name.trim()||!changes.length)return;
      try{commit(renameFiles(study,changes).next,changes.length===1?'File renamed':changes.length+' files renamed')}
      catch(err){setError((err as Error).message)}
    }}>
      <label className="qv-field">Display name<input autoFocus value={name} maxLength={140} onFocus={e=>e.target.select()} onChange={e=>update(e.target.value)}/></label>
      {name.trim()!==suggestion&&<div className="fm-suggestion">Suggested
        <button type="button" className="qv-text-button" onClick={()=>update(suggestion)}>{suggestion}</button>
      </div>}
      {!!matches.length&&<label className="fm-batch"><input type="checkbox" checked={batch} onChange={e=>setBatch(e.target.checked)}/>
        Apply to {matches.length} similar {matches.length===1?'file':'files'}
      </label>}
      {batch&&!!matches.length&&<div className="fm-preview">{matches.map(({file:m,name:label})=>
        <label key={m.id} title={m.path}><input type="checkbox" checked={!excluded.includes(m.id)}
          onChange={e=>setExcluded(e.target.checked?excluded.filter(id=>id!==m.id):[...excluded,m.id])}/>
          <span><small>{m.label}</small>{label}</span>
        </label>)}</div>}
      {hasDraft&&<p className="fm-danger">Unsaved workspace drafts may be lost. Save them before continuing.</p>}
      {error&&<div role="alert" className="qv-error">{error}</div>}
      <footer><button type="button" className="qv-button" onClick={close}>Cancel</button>
        <button className="qv-button qv-primary" disabled={!name.trim()||!changes.length}>{changes.length>1?'Rename '+changes.length+' files':'Rename'}</button>
      </footer>
    </form>
  </section></div>
}

import {useFiles} from './fileContext';
import {renameFile,replaceFile} from './fileChanges';
import {suggestedFileName} from './fileNaming';
import {compactFileName,shortRecording,originalFilename} from './recordingEvidence';
import type {Panels} from './WorkspaceLayout';
import {appliesTo,fileRoles,FileRole,roleNames,isShared,scopeNames,Scope,scopeCaption} from './scopes';
import {useDraftWarning} from './libraryStorage';
import React, {useRef, useState} from 'react';
import {outcomeFileKind,outcomeMaterial,uploadPlacement} from './outcomeUpload';
import {Ellipsis,Upload, File as FileIcon, ChevronDown, Maximize2, Minimize2, FileImage, Link2, Pencil, Plus, X} from 'lucide-react';
import {Evidence,taskLabel,clock, Material, Observation, Outcome, Study, uid} from './model';
import {linkableOutcomes,setClipLink,outcomesFor,hasOutcome,saveOutcome,setInterviewOutcome} from './workspaceData';
import {confirmAction} from './dialogs';
import {emptyOutcome, parsePalette, relativeLuminance} from './outcomes';
import {storeFiles, useFileSource} from './fileStore';

export type CaseProps = { study: Study; o: Observation; setStudy: React.Dispatch<React.SetStateAction<Study>> };
export function Result({study,o,chart=false,large=false,localOnly=false}: Pick<CaseProps,'study'|'o'> & {chart?:boolean;large?:boolean;localOnly?:boolean}){
  const results=outcomesFor(study,o).filter(r=>hasOutcome(r.value)&&(!localOnly||!isShared(r.scope)));
  if(!results.length)return <div className="no-result">No task outcome</div>;
  return <>{results.map(r=><div className="ws-single-result" key={r.id}>
    <small>{scopeNames[r.scope]} · {r.label}</small>
    <SingleResult study={study} value={r.value} chart={chart} large={large}/>
    {(!large||r.id!=='trial')&&r.value?.note&&<p>{r.value.note}</p>}
  </div>)}</>
}
export function SingleResult({study,value,chart=false,large=false}:{study:Study;value?:Outcome;chart?:boolean;large?:boolean}) {
  const m = study.materials?.find(x=>x.id===value?.materialId);
  const src = useFileSource(m?.fileKey,m?.src);
  const colors = value?.colors ?? [];
  const dataFile=/\.(json|csv|tsv)$/i.test(m?originalFilename(m):'');
  const showFile=!!m&&!(chart&&colors.length);
  const showColors=!!colors.length&&(chart||m?.kind!=='image'||!src);
  return <div className={'result'+(large?' full':'')}>
    {showFile && m && (m.kind === 'text' ? <div className={'result-text'+(dataFile?' result-data':'')}>{m.text}</div> : !src ? <span title={m.label}>Re-upload {compactFileName(m.label)}</span> :
      m.kind === 'image' ? <img alt={m.label} src={src}/> : large ? <object data={src} type="application/pdf"><a href={src} download={m.label}>Open PDF</a></object> : <span title={m.label}>{compactFileName(m.label)} · PDF</span>)}
    {showColors && <div className={chart?'swatches bars':'swatches'} role="img" aria-label={colors.join(', ')}>
      {colors.map((color,i)=><div key={i} style={{backgroundColor:color,height:chart?relativeLuminance(color)*100+'%':'100%'}} title={chart?color+' · Relative luminance '+relativeLuminance(color).toFixed(3):color}/>)}
    </div>}
    {large && !!colors.length && <div className="hex-list">{colors.map((c,i)=><span key={i}>{c}</span>)}</div>}
    {!colors.length && !m && !value?.note && <div className="no-result"><FileImage size={20}/>No outcome</div>}
  </div>
}
export function EditOutcome({study,o,setStudy,close,initialScope='trial'}:CaseProps & {close:()=>void;initialScope?:string}) {
  const rows=outcomesFor(study,o);
  const original=rows.find(r=>r.id===initialScope);
  const initial=original?.value??emptyOutcome(), editing=hasOutcome(initial);
  const recordings=study.sessions.find(s=>s.id===o.sessionId)?.recordings??[];
  const taskTarget=hasOutcome(o.outcome)?'new-submission':'trial';
  const [target,setTarget]=useState(initialScope);
  const selected=rows.find(r=>r.id===target);
  const level:Scope=selected?.scope??(target==='pick-recording'?'recording':'task');
  const supplemental=!!original?.supplemental;
  const [dragging,setDragging]=useState(false);
  const fileInput=useRef<HTMLInputElement>(null);
  const previous=study.materials?.find(m=>m.id===initial.materialId);
  const initialName=initial.name??(previous&&previous.label!==originalFilename(previous)?previous.label:'');
  const [name,setName]=useState(initialName);
  const [hex,setHex]=useState(initial.colors.join(' ')), [note,setNote]=useState(initial.note);
  const [material,setMaterial]=useState(initial.materialId??'');
  const [upload,setUpload]=useState<File>();
  const [role,setRole]=useState<FileRole>('submission');
  const [manualScope,setManualScope]=useState(false);
  const [error,setError]=useState(''), [busy,setBusy]=useState(false);
  const [writing,setWriting]=useState(!initial.materialId&&!initial.colors.length&&!!initial.note);
  const [draft,setDraft]=useState('');
  const [asColors,setAsColors]=useState(false);
  const kind=upload&&outcomeFileKind(upload);
  const materialId=upload||writing?'':material;
  const attached=study.materials?.find(m=>m.id===materialId);
  const currentName=upload?.name||attached?.label;
  const namingFile:Material|undefined=attached??(upload&&kind?{
    id:'',participantId:o.participantId,label:upload.name,path:upload.name,kind,role:'reference',src:'',
    materialRole:role,scope:level,scopeRecordingId:level==='recording'?target:undefined,
    scopeCondition:level==='condition'?o.condition:undefined,
    sessionId:isShared(level)?undefined:o.sessionId,scopeObservationId:isShared(level)?undefined:o.id,
  }:undefined);
  const suggestion=namingFile?suggestedFileName(study,namingFile):'';
  const replacing=editing&&(!!upload||materialId!==(initial.materialId??''));
  const includeColors=!!initial.colors.length&&!replacing;
  const content=writing&&(!editing||replacing)?draft:note;
  const [replacementNote,setReplacementNote]=useState(initial.materialId?initial.note:'');
  const fileNote=replacing?replacementNote:note;
  const direct=!upload||editing||(role==='submission'&&!hasOutcome(selected?.value));
  const ready=target!=='pick-recording'&&(writing?!!content.trim():!!currentName||includeColors&&!!hex.trim());
  const dirty=replacementNote!==(initial.materialId?initial.note:'')||!!draft||name!==initialName||!!upload||material!==(initial.materialId??'')||note!==initial.note||hex!==initial.colors.join(' ');
  useDraftWarning(dirty);
  const used=new Set(rows.map(r=>r.value?.materialId));
  const sources=study.materials?.filter(m=>!used.has(m.id)&&appliesTo(m,o)&&['image','pdf','text'].includes(m.kind)&&
    !m.recordingId&&!m.transcriptSessionId&&!m.asOutcome&&!m.interviewOutcome&&
    (!m.scope||(level===m.scope&&(level!=='recording'||m.scopeRecordingId===target))))??[];
  const participant=study.participants.find(p=>p.id===o.participantId)?.name?.trim()||o.participantId;
  const shortName=participant.length>20?participant.slice(0,8)+'…'+participant.slice(-6):participant;
  const labelFor=(id:string)=>id==='participant'?'Participant · all tasks':id==='condition'?'Condition · '+o.condition:
    recordings.some(r=>r.id===id)?'Recording · '+shortRecording(recordings,id):'Task · '+taskLabel(study,o.task);
  const choices=[taskTarget,...rows.filter(r=>!r.supplemental&&r.scope!=='task'&&(!!upload||!hasOutcome(r.value))).map(r=>r.id)];
  const heading=editing?'Edit outcome':'Add outcome';
  const scopeLabel=labelFor(supplemental?attached?.scopeRecordingId||level:target);
  const fixedRole=attached?.materialRole??(writing?'text':includeColors?'palette':'submission');
  const fixedLabel=fixedRole==='text'?'Text':roleNames[fixedRole];
  const empty=!writing&&!currentName&&!includeColors;
  const paletteText=writing&&!editing&&/^\s*#[a-f\d]{6}(?:[\s,;]+#[a-f\d]{6})*\s*$/i.test(content);
  function resetFile(){
    setUpload(undefined);setMaterial(initial.materialId??'');setError('');
    if(!editing&&(!manualScope||hasOutcome(selected?.value)))setTarget(initialScope);
    setRole('submission');setWriting(editing&&!initial.materialId&&!initial.colors.length);
  }
  function chooseFile(files:FileList|null){
    if(!files?.length)return;
    if(files.length!==1){setError('Choose one file at a time.');return}
    try {
      const file=files[0];
      outcomeFileKind(file);
      if(!editing){
        const a=uploadPlacement(file.name,recordings);
        if(!manualScope)setTarget(a.scope==='recording'?a.recordingTarget??'pick-recording':taskTarget);
        setRole(a.materialRole);
      }
      setError('');setWriting(false);setUpload(file);
    } catch(e){setError((e as Error).message)}
  }
  async function save(){
    if(!ready||busy)return;
    setBusy(true);setError('');
    try {
      const colors=includeColors?parsePalette(hex):paletteText&&asColors?parsePalette(content):[];
      const key=upload?uid('file'):'';
      const text=kind==='text'?await upload?.text():undefined;
      const replacement=upload&&previous?replaceFile(study,previous,key,upload.name,0,text):undefined;
      if(replacing&&!await confirmAction(replacement?.summary??'Replace this outcome and clear its clip links?')){setBusy(false);return}
      const file=upload&&kind&&!replacement?outcomeMaterial(study,o,{scope:level,recordingTarget:level==='recording'?target:undefined,materialRole:role},
        {id:key,label:upload.name,kind,text},direct):undefined;
      const base=replacement?.next??(file?{...study,materials:[...(study.materials??[]),file]}:study);
      const item=file??(replacement?base.materials?.find(m=>m.id===previous!.id):attached);
      const display=name.trim()||undefined;
      const value={name:display,colors,note:writing?(colors.length?'':content):fileNote,
        materialId:item?.id,evidenceIds:replacing?[]:initial.evidenceIds};
      let next=saveOutcome(base,o,file&&!direct?'material:'+file.id:target,value);
      if(item&&(display||initialName)){
        next=renameFile(next,item,display||originalFilename(item)).next;
      }
      if(upload)await storeFiles([{key,file:upload}]);
      setStudy(s=>s===study?next:s);
      close();
    } catch(e){setError(e instanceof Error?e.message:'Could not save outcome.');setBusy(false)}
  }
  const scopeField=<label className="qv-field">Link to
    {editing||attached?<span className="outcome-fixed" title={scopeLabel}>{scopeLabel}</span>:
      <span className="outcome-destination">
        <select value={target} aria-label="Link to" onChange={e=>{setManualScope(true);setTarget(e.target.value);setError('')}}>
          {target==='pick-recording'&&<option value="pick-recording" disabled>Choose recording…</option>}
          {choices.map(id=><option key={id} value={id}>{labelFor(id)}</option>)}
        </select>
      </span>}
  </label>;
  return <div className="qv-modal-backdrop"><form className="qv-modal outcome-form" role="dialog" aria-label={heading} aria-modal="true" onSubmit={e=>{e.preventDefault();void save()}}
    onKeyDown={e=>{if(e.key==='Escape'&&!busy&&!e.nativeEvent.isComposing){e.stopPropagation();close()}}}>
    <button type="button" aria-label="Close" disabled={busy} className="qv-modal-close" onClick={close}><X size={18}/></button>
    <div className="outcome-heading"><h2>{heading}</h2><span className="outcome-context" title={o.participantId}>{shortName}</span></div>
    <fieldset disabled={busy}>
      <input hidden ref={fileInput} type="file" aria-label="Outcome file" accept=".png,.jpg,.jpeg,.webp,.gif,.svg,.bmp,.pdf,.txt,.md,.json,.csv,.tsv,.srt,.vtt,.py,.r,.js,.ts,.sql,.sh"
        onChange={e=>{chooseFile(e.target.files);e.target.value=''}}/>
      {supplemental&&attached&&<div className="outcome-linked-file" title={attached.label}><FileIcon size={18}/>{compactFileName(attached.label)}</div>}
      {!supplemental&&!writing&&(empty||currentName)&&<div className="outcome-drop" data-dragging={dragging} data-selected={!!currentName}
        onDragOver={e=>{e.preventDefault();e.stopPropagation();if(!busy)setDragging(true)}}
        onDragLeave={e=>{if(!(e.relatedTarget instanceof Node)||!e.currentTarget.contains(e.relatedTarget))setDragging(false)}}
        onDrop={e=>{e.preventDefault();e.stopPropagation();setDragging(false);if(!busy)chooseFile(e.dataTransfer.files)}}>
        <button type="button" aria-label={currentName?'Change file':'Choose a file'} onClick={()=>fileInput.current?.click()}>
          {currentName?<><FileIcon size={18}/><strong title={currentName}>{compactFileName(currentName)}</strong><small>Change</small></>:
            <><Upload size={23} strokeWidth={1.7}/><span><b>Choose a file</b> or drop it here</span><small>Images, PDFs, text or data files</small></>}
        </button>
        {(upload||attached&&!editing)&&<button type="button" className="qv-icon-button" aria-label={editing?'Cancel replacement':'Remove file'} onClick={resetFile}><X size={15}/></button>}
      </div>}
      {empty&&<div className="outcome-alternatives">
        <button type="button" className="qv-text-button" onClick={()=>{setWriting(true);setError('')}}><Pencil size={14}/>Enter text</button>
        {!!sources.length&&<label className="outcome-reuse">Use an imported file<ChevronDown size={13}/>
          <select aria-label="Use an imported file" value="" onChange={e=>{setMaterial(e.target.value);setError('')}}>
            <option value="" disabled>Choose an imported file</option>
            {sources.map(m=><option key={m.id} value={m.id}>{compactFileName(m.label)} · {roleNames[m.materialRole??'reference']}</option>)}
          </select>
        </label>}
      </div>}
      <div className="outcome-placement">
        {scopeField}
        <label className="qv-field">File type
          {kind&&!editing?<span className="outcome-destination">
            <select aria-label="File type" value={role} onChange={e=>{setRole(e.target.value as FileRole);setError('')}}>
              {fileRoles(kind).filter(r=>r!=='pending'&&r!=='palette').map(r=><option key={r} value={r}>{roleNames[r]}</option>)}
            </select>
          </span>:<span className="outcome-fixed">{fixedLabel}</span>}
        </label>
      </div>
      <label className="qv-field">Name<input value={name} maxLength={100} onChange={e=>setName(e.target.value)} placeholder={currentName||'Optional'}/></label>
      {suggestion&&suggestion!==name.trim()&&<div className="fm-suggestion">Suggested
        <button type="button" className="qv-text-button" onClick={()=>setName(suggestion)}>{suggestion}</button>
      </div>}
      {includeColors&&<label className="qv-field">HEX colors<textarea rows={3} value={hex} onChange={e=>{setHex(e.target.value);setError('')}}/></label>}
      {writing&&<label className="qv-field">Outcome text<textarea rows={4} autoFocus placeholder="Write or paste text" value={content}
        onChange={e=>(editing&&!replacing?setNote:setDraft)(e.target.value)}/></label>}
      {paletteText&&<label className="outcome-color-option"><input type="checkbox" checked={asColors} onChange={e=>setAsColors(e.target.checked)}/>Show as color swatches</label>}
      {!writing&&<label className="qv-field">Note<textarea rows={2} placeholder="Optional" value={fileNote} onChange={e=>(replacing?setReplacementNote:setNote)(e.target.value)}/></label>}
      {error&&<div className="qv-error" role="alert">{error}</div>}
      <footer>
        {writing&&!editing&&<button type="button" className="qv-text-button" onClick={resetFile}>Back</button>}
        {editing&&(writing||includeColors&&!attached)&&<button type="button" className="qv-text-button" onClick={()=>fileInput.current?.click()}>Replace with file</button>}
        {editing&&<button className="qv-text-button outcome-remove" type="button" onClick={async()=>{if(await confirmAction(supplemental?'Remove this outcome? The imported file and its coding will stay.':'Remove this outcome and its note and links from this scope?')){setStudy(s=>saveOutcome(s,o,initialScope));close()}}}>{previous?'Unlink outcome':'Remove outcome'}</button>}
        <button type="submit" className="qv-button qv-primary" disabled={!ready}>{busy?'Saving…':editing?'Save':'Add outcome'}</button>
      </footer>
    </fieldset>
  </form></div>
}
export function InterviewOutcomeToggle({study,setStudy,id}:Pick<CaseProps,'study'|'setStudy'>&{id:string}){
  const m=study.materials?.find(m=>m.id===id);
  if(!m||m.kind!=='text'||m.recordingId||m.transcriptSessionId)return null;
  if(study.participants.some(p=>p.sharedOutcome?.materialId===id||p.conditionOutcomes?.some(c=>c.value.materialId===id))||study.observations.some(o=>o.outcome?.materialId===id||o.additionalSubmissions?.some(x=>x.value.materialId===id)||Object.values(o.cameraOutcomes??{}).some(x=>x.materialId===id)))return null;
  const enabled=!!(m.asOutcome??m.interviewOutcome);
  return <button className="qv-text-button" aria-pressed={enabled} title={scopeCaption(m)} onClick={()=>setStudy(s=>setInterviewOutcome(s,id,!enabled))}>{enabled?'✓ In outcomes':'+ Show as outcome'}</button>
}
export function OutcomeStrip({panels,study,o,setStudy,playClip}:CaseProps & {panels:Panels;playClip:(e:Evidence)=>void}){
  const manager=useFiles();
  const hidden=panels.panel('outcome')['data-folded'];
  const [editing,setEditing]=useState('');
  const [expanded,setExpanded]=useState('');
  const items=outcomesFor(study,o).filter(r=>hasOutcome(r.value));

  return <section {...panels.panel('outcome')} className="outcome-strip qv-panel"  aria-label="Outcomes">
    <header {...panels.header('outcome')} className="outcome-tools wp-header">
      {panels.fold('outcome')}<strong>Outcomes</strong>{!!items.length&&<span className="qv-count">{items.length}</span>}
      <div className="wp-toolbar">
        {!!items.length&&<button className="qv-icon-button" title="Add outcome" aria-label="Add outcome" onClick={()=>setEditing(hasOutcome(o.outcome)?'new-submission':'trial')}><Plus size={16}/></button>}
      </div>
      {panels.grip('outcome')}
    </header>
    <div id="outcome-previews"  hidden={hidden}>
    {!hidden&&!items.length&&<button className="wp-empty-outcome qv-text-button" aria-label="Add outcome" onClick={()=>setEditing('trial')}><Plus size={14}/>Add outcome</button>}
    {!hidden&&(['participant','condition','task','recording'] as Scope[]).map(scope=>{
      const rows=items.filter(r=>r.scope===scope);
      if(!rows.length)return null;
      const title={participant:'Participant · '+(study.participants.find(p=>p.id===o.participantId)?.name||o.participantId),condition:'Condition · '+o.condition,task:'Task · '+taskLabel(study,o.task),recording:'Recording'}[scope];
      return <div className="outcome-group" data-scope={scope} key={scope}>{(scope!=='task'||rows.length!==items.length)&&<h4>{title}</h4>}
        <div className="outcome-grid">{rows.map(r=>{
          const links=study.evidence.filter(e=>e.observationId===o.id&&r.value?.evidenceIds.includes(e.id)).sort((a,b)=>a.start-b.start);
          const wide=expanded===r.id;
          const m=study.materials?.find(m=>m.id===r.value?.materialId);
          const label=(r.supplemental||r.scope==='task')?r.label:[r.scope==='recording'?r.label:'',r.value?.name||m?.label||'Outcome'].filter(Boolean).join(' · ');
          const toggle=()=>setExpanded(wide?'':r.id);
          const action=wide?'Restore':'Expand';
          const content=<SingleResult study={study} value={r.value} large={wide}/>;
          return <article className={'outcome-card'+(wide?' expanded':'')} key={r.id}>
            <header>
              <strong title={m?.path||label}>{compactFileName(label)}</strong>
              {m&&<button className="qv-icon-button" title="File options" aria-label={'File options for '+label} onClick={()=>manager.open({m,action:'menu'})}><Ellipsis size={16}/></button>}
              <button className="qv-icon-button" title="Edit outcome"  aria-label={'Edit outcome · '+label} onClick={()=>setEditing(r.id)}><Pencil size={14}/></button>
              <button className="qv-icon-button" aria-label={action+' '+label} title={action} aria-expanded={wide} onClick={toggle}>{wide?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button>
            </header>
            {m?.kind==='image'?<button className="outcome-image" tabIndex={-1} aria-label={action+' image preview'} onClick={toggle}>{content}</button>:content}
            {r.value?.note&&<p>{r.value.note}</p>}
            {!!links.length&&<div className="clip-list"><small>Linked clips</small>{links.map(e=><button key={e.id} title={e.memo} onClick={()=>playClip(e)}><Link2 size={13}/>{e.excerpt?.title||clock(e.excerpt?.start??e.start)}</button>)}</div>}
          </article>
        })}</div>
      </div>})}
    </div>
    {!hidden&&panels.resize('outcome')}
    {editing&&<EditOutcome study={study} initialScope={editing} o={o} setStudy={setStudy} close={()=>setEditing('')}/>}
  </section>
}
export function LinkClip({study,setStudy,o,id}:CaseProps & {id:string}){
  const rows=linkableOutcomes(study,o);
  if(!rows.length)return null;
  const linked=rows.filter(r=>r.value!.evidenceIds.includes(id));
  const label=linked.length?'Linked to '+linked.map(r=>r.label).join(', '):'Link clip to an outcome';
  return <details className="clip-outcomes" data-linked={!!linked.length}>
    <summary title={label} aria-label={label}><Link2 size={14}/><span>{linked.length>1?linked.length+' linked':linked.length?'Linked':'Link'}</span><ChevronDown size={12}/></summary>
    {rows.map(r=><label key={r.id}><input type="checkbox" checked={r.value!.evidenceIds.includes(id)}
      onChange={e=>{const next=e.target.checked;setStudy(s=>setClipLink(s,o.id,id,r.id,next))}}/>{r.label}</label>)}
  </details>
}

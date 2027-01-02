import {TextSourceReview,FileSourceReview} from './SourceReview';
import {allowsText} from './sourceEvidence';
import {canShareClip,codeLabel} from './codeGroups';
import Help from './Help';
import {useDraftWarning} from './libraryStorage';
import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Plus, X } from 'lucide-react';
import { Material, Study, clock, uid } from './model';
import { followsTaskClock, materialCues, patchMaterial, replaceMaterialCues, TextCue } from './materialContent';
import {confirmAction} from './dialogs';
import {useFiles} from './fileContext';
import ReferenceMaterial from './ReferenceMaterial';

type Props = { material: Material; study: Study; setStudy: React.Dispatch<React.SetStateAction<Study>>; sessionId: string; observationStart: number; observationEnd: number; time: number; seek: (time: number) => void; onPlay: () => void; onRelink: (file: File) => void; side: 'left' | 'right' };
export default function MaterialViewer(props: Props) {
  const { material, study, setStudy, side } = props;
  const [tab,setTab]=useState<'content'|'notes'>('content');
  const [draft,setDraft]=useState(''),[code,setCode]=useState('');
  const [sourceError,setSourceError]=useState('');
  const [selection,setSelection]=useState<{quote:string;from:number;to:number;cue?:TextCue}>();
  useDraftWarning(!!draft.trim()||!!(selection&&code));
  const codes=study.codes.filter(c=>!c.synthesizedFrom&&allowsText(c,material));
  const annotations=(material.annotations??[]).filter(a=>!a.codeId||codes.some(c=>c.id===a.codeId));
  const selectQuote=(el:HTMLTextAreaElement,cue?:TextCue)=>{
    const from=el.selectionStart,to=el.selectionEnd;
    const quote=el.value.slice(from,to);
    if(quote.trim())setSelection({quote,from,to,cue});
  };
  const sourceClock=material.context!=='independent'&&material.sessionId===props.sessionId;
  const patch=(change:(notes:typeof annotations)=>typeof annotations)=>setStudy(s=>{
    const current=s.materials?.find(m=>m.id===material.id)??material;
    return patchMaterial(s,current,{annotations:change(current.annotations??[])});
  });
  const save=()=>{
    const c=codes.find(c=>c.id===code&&!c.archived);
    const cue=sourceClock?selection?.cue:undefined;
    const note={id:uid('annotation'),text:draft.trim(),quote:selection?.quote,from:selection?.from,to:selection?.to,cueId:selection?.cue?.id,
      ...(c?{codeId:c.id,codeVersion:c.version}:{}),...(cue&&cue.end>0?{start:Math.max(0,cue.start),end:cue.end}:{})};
    patch(items=>[...items,note]);setDraft('');setCode('');setSelection(undefined);setTab('notes');
  };
  const fileManager=useFiles();
  function replace(file:File){
    props.onPlay();
    fileManager.open({m:material,action:'replace',file});
  }
  useEffect(()=>{setSelection(undefined);setDraft('');setCode('');setTab('content')},[material.fileKey]);
  const composer=<div className="ws-text-compose">
    {selection&&<div className="qv-quote-draft"><blockquote>{selection.quote}</blockquote><button className="qv-icon-button" aria-label="Clear quote" onClick={()=>{setSelection(undefined);setCode('')}}><X size={14}/></button></div>}
    {selection&&<select aria-label="Code selected text" value={code} onChange={e=>setCode(e.target.value)}><option value="">Choose code (optional)</option>{codes.filter(c=>!c.archived).map(c=><option key={c.id} value={c.id}>{codeLabel(c,codes)}</option>)}</select>}
    <div className="ws-compose"><textarea rows={1} aria-label={'New annotation for '+material.label+' in '+side+' area'} placeholder="Add a note…" value={draft} onChange={e=>setDraft(e.target.value)}/>
    <button className="qv-button" disabled={!draft.trim()&&!(code&&selection)} onClick={save}><Plus size={13}/>Save</button></div>
  </div>;
  return <div className={'qv-material-viewer '+(material.kind==='text'?'text':'')}>
    <FileSourceReview {...{study,setStudy,material}} notify={setSourceError}/>{sourceError&&<p role="alert">{sourceError}</p>}
    <div className="qv-viewer-tabs"><button aria-pressed={tab==='content'} onClick={()=>setTab('content')}>Content</button>
      <button aria-pressed={tab==='notes'} onClick={()=>setTab('notes')}><MessageSquare size={12}/>Codes & notes · {annotations.length}</button>
      {material.kind==='text'&&<label className="qv-file-link ws-replace">Re-upload file<input hidden type="file" aria-label={'Re-upload text '+material.label} accept=".txt,.srt,.vtt,.md,.json,.csv,.tsv,.py,.r,.js,.ts,.sql,.sh" onChange={e=>{const file=e.target.files?.[0];if(file)void replace(file);e.target.value=''}}/></label>}</div>
    {tab==='content'?<>
      {material.kind==='text'?<TextMaterial {...props} selectQuote={selectQuote}/>:<ReferenceMaterial material={material} onPlay={props.onPlay} onRelink={props.onRelink}/>}
      {selection?composer:<button className="qv-annotate-link" onClick={()=>setTab('notes')}><MessageSquare size={12}/>{material.kind==='text'?'Select text to code · Add note':'Add note'}</button>}
    </>:<div className="qv-material-notes">{composer}{annotations.map(note=>{
      const c=study.codes.find(c=>c.id===note.codeId);
      return <article key={note.id}>
        <div className="ws-subhead">{note.quote&&<select className="ws-recode" aria-label={'Replace code on quote '+note.id} value={c?.id??''} style={{color:c?.color}} onChange={event=>{
          const next=study.codes.find(x=>x.id===event.target.value);
          patch(items=>items.map(n=>n.id===note.id?{...n,assignmentIds:next?.id===n.codeId?n.assignmentIds:undefined,assignmentId:next?.id===n.codeId?n.assignmentId:undefined,codeId:next?.id,codeVersion:next?.version}:n));
        }}><option value="">No code</option>{codes.filter(x=>(!c||canShareClip(study,c,x))&&(!x.archived||x.id===c?.id)).map(x=><option key={x.id} value={x.id}>{codeLabel(x,codes)}</option>)}</select>}
          {note.start!==undefined&&sourceClock&&note.start>=props.observationStart&&note.start<props.observationEnd&&<button className="ws-clock" onClick={()=>props.seek(note.start!)}>{clock(note.start)}–{clock(note.end??note.start)}</button>}
          <button className="qv-icon-button" aria-label="Delete annotation" onClick={async()=>{if(await confirmAction('Remove this text annotation?'))patch(items=>items.filter(x=>x.id!==note.id))}}><X size={13}/></button></div>
        {note.quote&&<blockquote>{note.quote}</blockquote>}
        <textarea rows={1} aria-label={'Annotation '+note.id+' in '+side+' area'} value={note.text} onChange={e=>{const text=e.target.value;patch(items=>items.map(n=>n.id===note.id?{...n,text}:n))}}/>
      </article>})}</div>}
  </div>;
}
function TextMaterial({ material, study, setStudy, sessionId, observationStart, observationEnd, time, seek, side, selectQuote }: Props & { selectQuote: (element: HTMLTextAreaElement,cue?:TextCue) => void }) {
  const cues = materialCues(study, material), following = followsTaskClock(material, sessionId);
  const canFollow = material.context !== 'independent' && material.sessionId === sessionId;
  const [error, setError] = useState(''), [adding, setAdding] = useState(false), [from, setFrom] = useState(observationStart), [to, setTo] = useState(Math.min(observationStart + 5, observationEnd)), [newText, setNewText] = useState('');
  const [passageDraft,setPassageDraft]=useState<{id:string;text:string;revision?:string}>();
  const [plainDraft,setPlainDraft]=useState<{text:string;revision?:string}>();
  useDraftWarning(!!passageDraft||!!plainDraft);
  const list = useRef<HTMLDivElement>(null), activeElement = useRef<HTMLDivElement>(null);
  const active = cues.find(c => time >= c.start && time < c.end);
  useEffect(() => { if (following && list.current && activeElement.current) list.current.scrollTop = Math.max(0, activeElement.current.offsetTop - 16); }, [following, active?.id]);
  const saveCues = (next: TextCue[]) => {
    try { const updated = replaceMaterialCues(study, material, next); setStudy(updated); setError(''); return true; }
    catch (e) { setError(e instanceof Error ? e.message : 'Check the transcript times.'); return false; }
  };
  const mode = following ? 'timed' : 'static';
  const visibleCues = canFollow ? cues.filter(c => c.start < observationEnd && c.end > observationStart) : cues;
  return <div className="qv-text-material"><TextSourceReview study={study} material={material} setStudy={setStudy} notify={setError}/><div className="qv-text-behavior"><label>Playback<select aria-label={`Time behavior for ${material.label} in ${side} area`} value={mode} onChange={e => setStudy(s => patchMaterial(s, material, { textMode: e.target.value as 'timed' | 'static' }))}><option value="static">Static</option><option value="timed" disabled={!canFollow}>Follow video</option></select></label></div>
    {!material.transcriptSessionId && !material.recordingId && <details className="qv-clock-settings"><summary>Task clock link</summary><label><span>Link this text to<Help label="Recording link">The text moves under the selected recording. Plain text needs manual alignment.</Help></span><select aria-label={`Clock link for ${material.label} in ${side} area`} value="" onChange={e => { const recordingId = e.target.value; const sourceSession = study.sessions.find(s => s.participantId === material.participantId && s.recordings.some(r => r.id === recordingId)); const recording = sourceSession?.recordings.find(r => r.id === recordingId); const raw = materialCues(study, { ...material, recordingId: undefined }); if (recording && raw.some(c => c.start < 0 || c.end > (recording.duration ?? sourceSession!.duration + recording.offset))) { setError('These timestamps exceed the selected recording. Check the source or edit the file first.'); return; } setStudy(s => patchMaterial(s, material, { recordingId: recording?.id, sessionId: sourceSession?.id, context: recording ? 'task' : 'independent', textMode: recording && cues.length ? 'timed' : 'static' })); }}><option value="">Independent reference / choose a recording</option>{study.sessions.filter(s => s.participantId === material.participantId).flatMap(s => s.recordings.map(r => <option key={r.id} value={r.id}>{s.label} / {r.label}</option>))}</select></label></details>}
    {following || material.transcriptSessionId || cues.length>0 ? <div className="qv-cue-list" ref={list}>{visibleCues.map(cue => <div key={cue.id} ref={following && active?.id === cue.id ? activeElement : undefined} className={following && active?.id === cue.id ? 'active' : ''} data-cue-start={cue.start}><div className="qv-cue-time">{following ? <button aria-label={`Seek ${material.label} to ${clock(Math.max(0, cue.start))} in ${side} area`} onClick={() => seek(cue.start)}>{clock(Math.max(0, cue.start))}–{clock(Math.max(0, cue.end))}</button> : <span>{clock(Math.max(0, cue.start))}–{clock(Math.max(0, cue.end))}</span>}</div><textarea aria-label={`Edit segment ${cue.id} of ${material.label} in ${side} area`} value={passageDraft?.id===cue.id?passageDraft.text:cue.text} onSelect={e => selectQuote(e.currentTarget,cue)}
        onChange={e=>setPassageDraft({id:cue.id,text:e.target.value,revision:material.sourceRevision})}
        onBlur={()=>{if(passageDraft?.id!==cue.id)return;if(passageDraft.revision!==material.sourceRevision)setError('This source changed. Select the passage again.');
          else saveCues(cues.map(c=>c.id===cue.id?{...c,text:passageDraft.text}:c));setPassageDraft(undefined)}}/></div>)}{!visibleCues.length && <div className="qv-empty"><p>{cues.length ? 'No transcript segment in this observation.' : 'This text has no aligned timestamps yet.'}</p><Help label="Time alignment">Import SRT/VTT or align a text segment manually.</Help></div>}</div> : <textarea className="qv-plain-transcript" aria-label={`Edit ${material.label} in ${side} area`} value={plainDraft?.text??material.text??''} onSelect={e => selectQuote(e.currentTarget)}
      onChange={e=>setPlainDraft({text:e.target.value,revision:material.sourceRevision})} onBlur={()=>{
        if(!plainDraft)return;
        if(plainDraft.revision!==material.sourceRevision)setError('This source changed. Select it again.');
        else setStudy(s=>s===study?patchMaterial(s,material,{text:plainDraft.text}):s);
        setPlainDraft(undefined);
      }}/>}
    {following && <div className="qv-add-cue"><button className="qv-text-button" onClick={() => { setAdding(!adding); if (!cues.length) setNewText(material.text ?? ''); }}>+ Align a text segment</button>{adding && <div><label>Start (s)<input aria-label={`New segment start in ${side} area`} type="number" min="0" step="0.1" value={from} onChange={e => setFrom(Number(e.target.value))}/></label><label>End (s)<input aria-label={`New segment end in ${side} area`} type="number" min="0" step="0.1" value={to} onChange={e => setTo(Number(e.target.value))}/></label><textarea aria-label={`New segment text in ${side} area`} value={newText} onChange={e => setNewText(e.target.value)} placeholder="Text for this task-time segment…"/><button className="qv-button" disabled={!newText.trim()} onClick={() => { if (saveCues([...cues, { id: uid('segment'), start: from, end: to, text: newText }].sort((a, b) => a.start - b.start))) { setAdding(false); setNewText(''); } }}>Save segment</button><Help label="Save segment">The first segment converts this text to timestamped text. Check its alignment.</Help></div>}</div>}
    {error && <div role="alert" className="qv-error">{error}</div>}
  </div>;
}

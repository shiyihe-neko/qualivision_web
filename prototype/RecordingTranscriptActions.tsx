import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Loader2,Sparkles} from 'lucide-react';
import type {Decision} from './projectHistory';
import {Material,Recording,Session,Study} from './model';
import {formatTimedText} from './transcriptFormat';
import {adapterUrl,getAIKey,loadAIConfig,recordingFile,transcribeRecording} from './aiClient';
import {confirmAction} from './dialogs';
import {useResearch} from './Research';
import {effective,type Action} from './assistance';
import {useDraftWarning} from './libraryStorage';
import {captureTranscription,pendingTranscriptions,reviewTranscriptions,saveTranscriptionDrafts,transcriptionSourceCurrent,type TranscriptionDraft} from './transcriptionReview';

export default function RecordingTranscriptActions({children,hasTranscript,study,setStudy,recording,session,open,configureAI}:{
  children:React.ReactNode;hasTranscript:boolean;study:Study;setStudy:React.Dispatch<React.SetStateAction<Study>>;recording:Recording;
  session:Session;open:(m:Material)=>void;configureAI:()=>void;
}){
  const {plan,active,track,guardRequest}=useResearch();
  const mode=effective(plan,'preparation'),live=mode!=='off'&&!active?.examples,ready=live&&!!loadAIConfig().model.trim();
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[draft,edit]=useState<TranscriptionDraft>(),[dismissed,dismiss]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null),abort=useRef<AbortController>(),latest=useRef(study);latest.current=study;
  const log=useRef<(action:Action)=>void>(()=>{}),pending=pendingTranscriptions(study).filter(d=>d.request.recordingId===recording.id);
  const stored=draft&&pending.find(d=>d.request.interaction===draft.request.interaction);
  const changedSource=!!draft&&!transcriptionSourceCurrent(study,draft.request);
  useDraftWarning(busy||!!draft&&draft.text!==(stored?.text??draft.original));
  const suggest=live&&mode!=='demand'&&!dismissed&&!hasTranscript&&!pending.length,offered=useRef(false);
  useEffect(()=>{if(suggest&&!offered.current){offered.current=true;track('preparation','Offered suggestion',{source:'transcription'})}},[suggest,track]);
  useEffect(()=>()=>abort.current?.abort(),[live,recording.id]);
  useEffect(()=>{if(draft)dialog.current?.showModal()},[!!draft]);
  function audit(value:Decision){setStudy(s=>({...s,aiReviews:[...s.aiReviews??[],value]}))}
  async function generate(){
    if(!live||busy||pending.length)return;
    const config=loadAIConfig(),name=recording.path?.split('/').pop()||recording.label;
    if(!config.model.trim()){setError('Set up a transcription service first.');return}
    const controller=new AbortController(),started=Date.now(),interaction=crypto.randomUUID();abort.current=controller;
    log.current=action=>track('preparation',action,{source:'transcription',interaction,model:config.model,version:'transcribe-v1',duration_ms:Date.now()-started});
    log.current('Requested assistance');setError('');setBusy(true);
    try{
      guardRequest(config,'transcribe-v1');
      const endpoint=adapterUrl(config.endpoint),request=captureTranscription(study,recording.id,config,interaction);
      if(!await confirmAction('Send “'+name+'” to '+endpoint+' for transcription with '+config.model+'? The service receives the original file, file name, recording and session IDs, and language. Review the draft before adding it.')){log.current('Canceled');return}
      audit({...request,at:new Date().toISOString(),decision:'requested'});
      controller.signal.throwIfAborted();const timer=setTimeout(()=>controller.abort(),120000);
      try{
        const file=await recordingFile(recording,controller.signal);
        const cues=await transcribeRecording(plan,config,getAIKey(endpoint),file,name,session,recording,controller.signal,()=>log.current('Sent request'));
        controller.signal.throwIfAborted();const text=formatTimedText(cues);
        audit({...request,at:new Date().toISOString(),decision:'received',draftText:text});
        edit({request,original:text,text});log.current('Received transcript');
      }catch(e){audit({...request,at:new Date().toISOString(),decision:controller.signal.aborted?'canceled':'failed'});throw e}
      finally{clearTimeout(timer)}
    }catch(e){log.current(controller.signal.aborted?'Canceled':'Request failed');setError(controller.signal.aborted?'Transcription canceled or timed out.':e instanceof Error?e.message:'Transcription failed.')}
    finally{setBusy(false)}
  }
  function keep(){
    if(!draft)return;
    try{saveTranscriptionDrafts(latest.current,[draft]);setStudy(s=>saveTranscriptionDrafts(s,[draft]));dialog.current?.close();edit(undefined);setError('')}
    catch(e){setError((e as Error).message)}
  }
  function review(accept:boolean){
    if(!draft)return;
    try{
      const current=latest.current,result=reviewTranscriptions(current,[draft],accept);
      setStudy(s=>{if(s!==current)throw Error('Project changed. Review this draft again.');return result.study});
      if(result.materials[0])open(result.materials[0]);
      log.current(!accept?'Declined':draft.text===draft.original?'Accepted':'Edited and accepted');
      dialog.current?.close();edit(undefined);setError('');dismiss(true);
    }catch(e){setError((e as Error).message)}
  }
  return <div className="qv-transcript-actions">
    {ready&&!busy&&children}
    {pending.length?<button className="sp-transcribe" onClick={()=>{setError('');edit(pending[0])}}>Review saved draft{pending.length>1?' · '+pending.length:''}</button>:<button disabled={busy} className="sp-transcribe" title={ready?'Transcribe this recording':'Set up AI transcription'} onClick={ready?generate:configureAI}>
      {busy?<Loader2 size={14} className="qv-spin"/>:<Sparkles size={14}/>} {busy?'Transcribing…':ready?'AI transcribe':'Set up AI transcription'}</button>}
    {busy&&<button onClick={()=>abort.current?.abort()}>Cancel</button>}
    {suggest&&!busy&&!draft&&!error&&<small>No transcript yet. Create a draft with AI transcribe. <button onClick={()=>{dismiss(true);track('preparation','Dismissed',{source:'transcription'})}}>Dismiss</button></small>}
    {error&&!draft&&<div className="qv-transcript-action-error" role="alert">{error}{live&&<button onClick={configureAI}>AI settings</button>}</div>}
    {draft&&createPortal(<dialog className="ai-review" aria-label="Review transcript" ref={dialog} onCancel={e=>{e.preventDefault();keep()}}>
      <h2>Review transcript</h2><p>Check wording and timestamps. The original draft, service, source version and your decision stay in project history.</p>
      <small>{draft.request.model} · {draft.request.language} · {draft.request.provider}</small>
      <textarea aria-label="Transcript draft" value={draft.text} onChange={e=>edit({...draft,text:e.target.value})}/>
      {changedSource&&<p role="alert">The source recording changed. Keep this draft for reference or reject it and generate a new one.</p>}
      {error&&<p role="alert">{error}</p>}
      <div className="ai-actions"><button className="qv-button qv-primary" disabled={!draft.text.trim()||changedSource} onClick={()=>review(true)}>{draft.text===draft.original?'Accept transcript':'Accept edits'}</button>
        <button className="qv-button" onClick={keep}>Keep for later</button><button className="qv-text-button" onClick={()=>review(false)}>Reject draft</button></div>
    </dialog>,document.body)}
  </div>;
}

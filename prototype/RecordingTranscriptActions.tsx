import React, {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {Loader2, Sparkles} from 'lucide-react';
import type {Decision} from './projectHistory';
import {Material, Recording, Session, Study} from './model';
import {recordingTranscriptMaterial} from './recordingTranscripts';
import {formatTimedText,parseTimedText} from './materialContent';
import {adapterUrl, getAIKey, loadAIConfig, recordingFile, transcribeRecording} from './aiClient';
import {confirmAction} from './dialogs';
import {useResearch} from './Research';
import {effective, type Action} from './assistance';

export default function RecordingTranscriptActions({children,hasTranscript,study,setStudy,recording,session,open,configureAI}:{
  children:React.ReactNode;hasTranscript:boolean;study:Study;setStudy:React.Dispatch<React.SetStateAction<Study>>;recording:Recording;
  session:Session;open:(m:Material)=>void;configureAI:()=>void;
}){
  const {plan,active,track}=useResearch();
  const mode=effective(plan,'preparation'),live=mode!=='off'&&!active?.examples;
  const ready=live&&!!loadAIConfig().model.trim();
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const [original,draft]=useState(''),[text,edit]=useState(''),[dismissed,dismiss]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null),abort=useRef<AbortController>();
  const request=useRef<{interaction:string;model:string}>();
  const log=useRef<(action:Action)=>void>(()=>{});
  const suggest=live&&mode!=='demand'&&!dismissed&&!hasTranscript;
  const offered=useRef(false);
  useEffect(()=>{
    if(suggest&&!offered.current){
      offered.current=true;
      track('preparation','Offered suggestion',{source:'transcription'});
    }
  },[suggest,track]);
  useEffect(()=>()=>abort.current?.abort(),[live,recording.id]);
  useEffect(()=>{if(original)dialog.current?.showModal()},[original]);
  async function generate(){
    if(!live||busy)return;
    const config=loadAIConfig(),name=recording.path?.split('/').pop()||recording.label;
    if(!config.model.trim()){setError('Set up a transcription service first.');return}
    const controller=new AbortController(),started=Date.now(),interaction=crypto.randomUUID();
    abort.current=controller;
    log.current=action=>track('preparation',action,{source:'transcription',interaction,model:config.model,version:'transcribe-v1',duration_ms:Date.now()-started});
    log.current('Requested assistance');
    setError('');setBusy(true);
    try{
      const endpoint=adapterUrl(config.endpoint);
      if(!await confirmAction('Send “'+name+'” to '+endpoint+' for transcription with '+config.model+'? The service receives the original file, file name, recording and session IDs, and language. Review the draft before adding it.')){
        log.current('Canceled');return;
      }
      controller.signal.throwIfAborted();
      const timer=setTimeout(()=>controller.abort(),120000);
      try{
        const file=await recordingFile(recording,controller.signal);
        const cues=await transcribeRecording(plan,config,getAIKey(endpoint),file,name,session,recording,controller.signal,()=>log.current('Sent request'));
        controller.signal.throwIfAborted();
        log.current('Received transcript');
        const timed=formatTimedText(cues);
        request.current={interaction,model:config.model};
        edit(timed);draft(timed);
      }finally{clearTimeout(timer)}
    }catch(e){
      log.current(controller.signal.aborted?'Canceled':'Request failed');
      setError(controller.signal.aborted?'Transcription canceled or timed out.':e instanceof Error?e.message:'Transcription failed.');
    }finally{setBusy(false)}
  }
  function review(accept:boolean){
    if(!request.current)return;
    let material:Material|undefined;
    if(accept){
      try{
        const cues=parseTimedText(text);
        if(cues.length!==text.trim().split(/\n\s*\n/).length||cues.some(c=>!c.text.trim()))throw Error();
        material=recordingTranscriptMaterial(study,recording.id,recording.label+'.ai.srt',text,'ai');
      }
      catch{setError('Check that each segment has text and valid timestamps inside this recording.');return}
    }
    const config=loadAIConfig();
    const decision:Decision={...request.current,provider:adapterUrl(config.endpoint),language:config.language,operation:'transcribe-v1',at:new Date().toISOString(),
      recordingId:recording.id,materialId:material?.id,decision:!accept?'declined':text===original?'accepted':'edited'};
    request.current=undefined;
    setStudy(s=>({...s,aiReviews:[...s.aiReviews??[],decision],...(material?{materials:[...s.materials??[],material]}:{})}));
    if(material)open(material);
    log.current(!accept?'Declined':text===original?'Accepted':'Edited and accepted');
    dialog.current?.close();draft('');edit('');setError('');dismiss(true);
  }
  return <div className="qv-transcript-actions">
    {ready&&!busy&&children}
    <button disabled={busy} className="sp-transcribe" title={ready?'Transcribe this recording':'Set up AI transcription'}
      onClick={ready?generate:configureAI}>
      {busy?<Loader2 size={14} className="qv-spin"/>:<Sparkles size={14}/>}
      {busy?'Transcribing…':ready?'AI transcribe':'Set up AI transcription'}</button>
    {busy&&<button onClick={()=>abort.current?.abort()}>Cancel</button>}
    {suggest&&!busy&&!original&&!error&&<small>No transcript yet. Create a draft with AI transcribe. <button onClick={()=>{dismiss(true);track('preparation','Dismissed',{source:'transcription'})}}>Dismiss</button></small>}
    {error&&!original&&<div className="qv-transcript-action-error" role="alert">{error}{live&&<button onClick={configureAI}>AI settings</button>}</div>}
    {original&&createPortal(<dialog className="ai-review" aria-label="Review transcript" ref={dialog} onCancel={e=>{e.preventDefault();review(false)}}>
      <h2>Review transcript</h2><p>Edit the text as needed. Your decision and model are recorded in the project. Rejected text is discarded.</p>
      <textarea aria-label="Transcript draft" value={text} onChange={e=>edit(e.target.value)}/>
      {error&&<p role="alert">{error}</p>}
      <div className="ai-actions"><button className="qv-button qv-primary" disabled={!text.trim()} onClick={()=>review(true)}>{text===original?'Accept transcript':'Accept edits'}</button>
        <button className="qv-button" onClick={()=>review(false)}>Reject draft</button></div>
    </dialog>,document.body)}
  </div>;
}

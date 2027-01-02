import React,{useEffect,useRef,useState} from 'react';
import {Sparkles,X} from 'lucide-react';
import {participantLabel,type Material,type Study} from './model';
import type {Decision} from './projectHistory';
import {missingTranscripts,transcriptionEstimate,type TranscriptionQuote} from './transcriptionInventory';
import {recordingTranscriptMaterial} from './recordingTranscripts';
import {adapterUrl,getAIKey,loadAIConfig,recordingFile,transcribeRecording} from './aiClient';
import {formatTimedText} from './transcriptFormat';
import {captureTranscription,pendingTranscriptions,reviewTranscriptions,saveTranscriptionDrafts,transcriptionSourceCurrent,type TranscriptionDraft} from './transcriptionReview';
import {useDraftWarning} from './libraryStorage';
import {effective} from './assistance';
import {useResearch} from './Research';
import {confirmAction} from './dialogs';
import './transcriptPreparation.css';

const estimatedTime=(seconds:number)=>seconds<60?Math.ceil(seconds)+' seconds':(seconds/60).toFixed(1)+' minutes';
const estimatedCost=(cost:number)=>cost===0?'0.00':cost<0.01?cost.toPrecision(2):cost.toFixed(2);
export default function TranscriptPreparation({study,setStudy,configureAI}:{study:Study;setStudy:React.Dispatch<React.SetStateAction<Study>>;configureAI:()=>void}){
  const missing=missingTranscripts(study),signature=missing.map(x=>x.recording.id).join('|');
  const [hidden,hide]=useState(''),[open,show]=useState(false),[selected,select]=useState<string[]>([]),[uploadTarget,target]=useState('');
  const [quote,setQuote]=useState<TranscriptionQuote>(),[quoteStatus,quoteMessage]=useState(''),[error,warn]=useState(''),[busy,work]=useState(false),[progress,report]=useState('');
  const [drafts,setDrafts]=useState<TranscriptionDraft[]>([]);
  const dialog=useRef<HTMLDialogElement>(null),file=useRef<HTMLInputElement>(null),abort=useRef<AbortController>();
  const latest=useRef(study);latest.current=study;
  const pending=pendingTranscriptions(study);
  useDraftWarning(busy||drafts.some(d=>d.text!==(pending.find(p=>p.request.interaction===d.request.interaction)?.text??d.original)));
  const {plan,active,track,guardRequest}=useResearch(),config=loadAIConfig();
  const enabled=effective(plan,'preparation')!=='off'&&!active?.examples&&!!config.model.trim();
  const items=missing.filter(x=>selected.includes(x.recording.id)),seconds=items.reduce((n,x)=>n+x.seconds,0),estimate=transcriptionEstimate(quote,config.model,seconds);
  useEffect(()=>{if(open)dialog.current?.showModal()},[open]);
  useEffect(()=>{if(!missing.some(x=>x.recording.id===uploadTarget))target(missing[0]?.recording.id??'')},[signature,uploadTarget]);
  useEffect(()=>()=>abort.current?.abort(),[enabled,study.id]);
  function launch(upload=false){setDrafts(upload?[]:pending);select(missing.map(x=>x.recording.id));target(missing[0]?.recording.id??'');warn('');setQuote(undefined);quoteMessage('');show(true);if(upload)report('Choose a recording below, then upload its SRT or VTT file.');else report('')}
  async function checkQuote(){
    quoteMessage('Checking the configured service…');setQuote(undefined);
    try{
      guardRequest(config,'transcribe-v1');
      const endpoint=adapterUrl(config.endpoint),key=getAIKey(endpoint);
      const response=await fetch(endpoint+'/health',{headers:key?{Authorization:'Bearer '+key}:{},redirect:'error',signal:AbortSignal.timeout(12000)});
      if(!response.ok)throw Error();
      const value=(await response.json()).transcriptionEstimate;
      if(!transcriptionEstimate(value,config.model,seconds))throw Error();
      setQuote(value);quoteMessage('');
    }catch{quoteMessage('This service has not supplied a price and measured processing rate for this model. Check its billing before generating; no estimate is assumed.')}
  }
  function audit(decision:Decision){setStudy(s=>({...s,aiReviews:[...s.aiReviews??[],decision]}))}
  async function generate(){
    if(!enabled||busy||!items.length)return;
    try{guardRequest(config,'transcribe-v1')}catch(e){warn((e as Error).message);return}
    const endpoint=adapterUrl(config.endpoint);
    dialog.current?.close();
    const permitted=await confirmAction('Send '+items.length+' selected recordings ('+(seconds/60).toFixed(1)+' minutes) to '+endpoint+' using '+config.model+'? The service receives original media, file names, recording/session IDs and language. '+(estimate?'Estimated '+estimate.currency+' '+estimatedCost(estimate.cost)+'; actual charges may differ.':'Price and processing time are unconfirmed.')+' Drafts must be reviewed before use.');
    dialog.current?.showModal();if(!permitted)return;
    const controller=new AbortController();abort.current=controller;work(true);warn('');
    try{
      for(const [i,{session,recording,seconds:recordingSeconds}] of items.entries()){
        controller.signal.throwIfAborted();
        const interaction=crypto.randomUUID(),model=config.model,base=captureTranscription(study,recording.id,config,interaction);
        audit({...base,at:new Date().toISOString(),decision:'requested',...(estimate?{estimate:{currency:estimate.currency,cost:transcriptionEstimate(quote,model,recordingSeconds)!.cost,basis:estimate.basis}}:{})});
        report('Transcribing '+(i+1)+' of '+items.length+' · '+recording.label);

        const timer=setTimeout(()=>controller.abort(),120000);
        try{
          const original=await recordingFile(recording,controller.signal);
          const cues=await transcribeRecording(plan,config,getAIKey(endpoint),original,recording.path?.split('/').pop()||recording.label,session,recording,controller.signal,()=>track('preparation','Sent request',{source:'transcription',interaction,model,version:'transcribe-v1'}));
          controller.signal.throwIfAborted();const text=formatTimedText(cues);
          setDrafts(ds=>[...ds,{request:base,original:text,text}]);
          audit({...base,at:new Date().toISOString(),decision:'received',draftText:text});track('preparation','Received transcript',{source:'transcription',interaction,model,version:'transcribe-v1'});
        }catch(e){audit({...base,at:new Date().toISOString(),decision:controller.signal.aborted?'canceled':'failed'});throw e}
        finally{clearTimeout(timer)}
      }
      report('Review the timestamped drafts before adding them to your project.');
    }catch(e){warn(controller.signal.aborted?'Transcription canceled or timed out. Completed drafts remain available for review.':e instanceof Error?e.message:'Transcription failed. Your original files are unchanged.')}
    finally{work(false)}
  }
  function review(accept:boolean){
    try{
      const current=latest.current,result=reviewTranscriptions(current,drafts,accept);
      setStudy(s=>{if(s!==current)throw Error('Project changed. Review these drafts again.');return result.study});
      setDrafts([]);warn('');report(accept?'Transcripts added. Click a timestamp in Workspace to check it against the recording.':'Drafts rejected. Original files are unchanged.');
      dialog.current?.close();show(false);hide(signature);
    }catch(e){warn(e instanceof Error?e.message:'Check timestamps and text in each draft.')}
  }
  async function upload(f:File){
    try{
      const material=recordingTranscriptMaterial(study,uploadTarget,f.name,await f.text(),'uploaded');
      setStudy(s=>({...s,materials:[...s.materials??[],material]}));warn('');report('Transcript linked to its recording.');
      track('preparation','Imported transcript',{source:'manual'});
    }catch(e){warn(e instanceof Error?e.message:'Choose a timestamped SRT or VTT transcript.')}
  }
  const close=()=>{if(busy)return;try{saveTranscriptionDrafts(latest.current,drafts);setStudy(s=>saveTranscriptionDrafts(s,drafts));setDrafts([]);dialog.current?.close();show(false);hide(signature)}catch(e){warn((e as Error).message)}};
  return <>
    {!!pending.length&&!open&&<aside className="tp-prompt" aria-label="Saved transcript drafts"><strong>{pending.length} transcript {pending.length===1?'draft':'drafts'} to review</strong><button className="qv-button" onClick={()=>launch()}>Review saved drafts</button></aside>}
    {!!missing.length&&!pending.length&&hidden!==signature&&<aside className="tp-prompt" aria-label="Missing recording transcripts">
      <div><strong>{missing.length} recording{missing.length===1?'':'s'} without a transcript</strong><span>{Math.round(missing.reduce((n,x)=>n+x.seconds,0)/60)} minutes · optional, editable drafts with timestamps</span></div>
      <button className="qv-button" onClick={()=>launch()}><Sparkles size={14}/>Generate transcripts</button>
      <button className="qv-text-button" onClick={()=>launch(true)}>Upload existing transcripts</button>
      <button className="qv-text-button" onClick={()=>hide(signature)}>Later</button>
    </aside>}
    {open&&<dialog className="qv-modal tp-dialog" ref={dialog} aria-labelledby="tp-title" onCancel={e=>{e.preventDefault();close()}}>
      <button className="qv-modal-close" aria-label="Close transcript preparation" disabled={busy} onClick={close}><X size={18}/></button>
      <h2 id="tp-title">Prepare recording transcripts</h2>
      <p>Select recordings that need a transcript. You can continue coding without one.</p>
      {!drafts.length&&<>
        <div className="ai-actions"><button className="qv-text-button" disabled={busy} onClick={()=>select(missing.map(x=>x.recording.id))}>Select all</button><button className="qv-text-button" disabled={busy} onClick={()=>select([])}>Clear selection</button></div><div className="tp-recordings">{missing.map(({session,recording,seconds})=><label key={recording.id}><input type="checkbox" disabled={busy} checked={selected.includes(recording.id)} onChange={e=>select(e.target.checked?[...selected,recording.id]:selected.filter(id=>id!==recording.id))}/><span>{study.participants.find(p=>p.id===session.participantId)?.name} · {session.label} · {recording.label}<small>{recording.path} · {(seconds/60).toFixed(1)} min</small></span></label>)}</div>
        <div className="tp-estimate"><strong>{items.length} selected · {(seconds/60).toFixed(1)} minutes</strong>
          {estimate?<p>Estimated {estimate.currency} {estimatedCost(estimate.cost)} · {estimatedTime(estimate.range[0])}–{estimatedTime(estimate.range[1])} processing.<br/><small>{estimate.basis} Actual fees and queue time may differ.</small></p>:<p>Price and processing time depend on your configured service.</p>}
          <button className="qv-text-button" disabled={busy||!config.model||!items.length} onClick={()=>void checkQuote()}>Check estimate</button>{quoteStatus&&<p role="status">{quoteStatus}</p>}
        </div>
        {!enabled&&<p>Set up a transcription service and enable AI for Data preparation first. An Otter subscription does not automatically provide an API connection; you can upload an exported SRT/VTT transcript here.</p>}
        <div className="ai-actions">{enabled?<button className="qv-button qv-primary" disabled={busy||!items.length} onClick={()=>void generate()}>{busy?'Transcribing…':'Generate selected transcripts'}</button>:<button className="qv-button" onClick={()=>{dialog.current?.close();show(false);configureAI()}}>Set up transcription</button>}
          {busy&&<button className="qv-button" onClick={()=>abort.current?.abort()}>Cancel transcription</button>}</div>
        <details className="tp-upload"><summary>Upload an existing transcript</summary><label>Recording<select aria-label="Transcript source recording" value={uploadTarget} onChange={e=>target(e.target.value)}>{missing.map(({session,recording})=><option key={recording.id} value={recording.id}>{study.participants.find(p=>p.id===session.participantId)?.name} · {session.label} · {recording.label}</option>)}</select></label><button className="qv-button" disabled={busy||!missing.some(x=>x.recording.id===uploadTarget)} onClick={()=>file.current?.click()}>Choose SRT or VTT</button><input hidden type="file" accept=".srt,.vtt" ref={file} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void upload(f)}}/></details>
      </>}
      {!!drafts.length&&<><p>Check wording and timestamps. Drafts, source versions and review decisions stay in project history.</p>{drafts.map((d,i)=><label className="qv-field" key={d.request.interaction}>{(()=>{const session=study.sessions.find(s=>s.recordings.some(r=>r.id===d.request.recordingId));return session?[participantLabel(study,session.participantId),session.label,session.recordings.find(r=>r.id===d.request.recordingId)?.label].join(' · '):d.request.recordingId})()}<small>{d.request.model} · {d.request.language} · {d.request.provider}</small>{!transcriptionSourceCurrent(study,d.request)&&<small role="alert">The source recording changed. Keep this draft for reference or reject it and generate a new one.</small>}<textarea aria-label={'Transcript draft '+(i+1)} value={d.text} disabled={busy} onChange={e=>setDrafts(ds=>ds.map(x=>x===d?{...x,text:e.target.value}:x))}/></label>)}<div className="ai-actions"><button className="qv-button qv-primary" disabled={busy||drafts.some(d=>!transcriptionSourceCurrent(study,d.request))} onClick={()=>review(true)}>Accept reviewed transcripts</button><button className="qv-button" disabled={busy} onClick={close}>Keep for later</button><button className="qv-text-button" disabled={busy} onClick={()=>review(false)}>Reject drafts</button></div></>}
      {busy&&!!drafts.length&&<button className="qv-button" onClick={()=>abort.current?.abort()}>Cancel transcription</button>}{progress&&<p role="status">{progress}</p>}{error&&<p role="alert">{error}</p>}
    </dialog>}
  </>;
}

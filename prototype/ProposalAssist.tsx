import {comparePlans} from './planImpact';
import {useExperiment,withExperiment} from './experimentContext';
import {bookIdentity} from './identityRegistry';
import {StreamComparison} from './StreamComparison';
import {AnalysisContextProvider,useAnalysisState} from './analysisContext';
import {validateArtifact,proposalOutputsAvailable} from './aiProposals';
import React,{useEffect,useRef,useState} from 'react';
import {Sparkles,X} from 'lucide-react';
import {useResearch} from './Research';
import {levels,type Stage} from './assistance';
import {adapterUrl,getAIKey,loadAIConfig} from './aiClient';
import {proposalInput,proposalCurrent,requestProposal,proposalEvent,appendProposalEvent,decideProposal,type AIArtifact,type AIProposalEvent} from './aiProposals';
import {confirmAction} from './dialogs';
import {bookOf} from './codeGroups';
import {useDraftWarning} from './libraryStorage';
import {AIActivityRecord} from './AIActivity';
export function ProposalAssist({stage,task}:{stage:Stage;task?:string}){
 const {study,setStudy,plan,track,guardRequest}=useResearch(),mode=plan.levels[stage];
 const [open,show]=useState(false),[prompt,setPrompt]=useState(''),[includeText,text]=useState(false),[book,pickBook]=useState(''),[scopeTask,pickTask]=useState('');
 const contextTask=task||scopeTask||undefined;
 const [busy,work]=useState(false),[error,warn]=useState(''),[run,selectRun]=useState('');
 const controller=useRef<AbortController>(),latest=useRef(study);latest.current=study;
 const books=[...new Set(study.codes.filter(c=>!c.archived&&!c.deletedAt).map(bookOf))];
 const target=book||books[0]||'Main';
 useEffect(()=>()=>controller.current?.abort(),[]);useDraftWarning(busy||open&&!!prompt.trim());
 const draft=study.aiProposals?.findLast(e=>e.run===run&&e.event==='received');
 async function request(){
  warn('');const config=loadAIConfig();let input;
  try{guardRequest(config,'propose-v1');input=proposalInput(study,stage,prompt,target,contextTask,includeText);if(!config.model)throw Error('Configure an AI service and model in Settings → AI & research.')}catch(e){warn((e as Error).message);return}
  let endpoint:string;try{endpoint=adapterUrl(config.endpoint)}catch(e){warn((e as Error).message);return}
  if(!await confirmAction('Send this question, '+input.context.codes.length+' code definitions, '+input.context.clips.length+' coded clips and '+input.context.texts.length+' text sources to '+endpoint+' using '+config.model+'? No original video or audio is sent. Cost and timing depend on your configured service.'))return;
  const run=crypto.randomUUID(),abort=new AbortController();controller.current=abort;work(true);selectRun(run);
  const event=(state:AIProposalEvent['event'],extra:Partial<AIProposalEvent>={})=>setStudy(s=>appendProposalEvent(s,proposalEvent(run,state,config.model,endpoint,input!,extra)));
  event('requested');track(stage,'Sent request',{source:'proposal',interaction:run,model:config.model,version:'propose-v1'});
  const timer=setTimeout(()=>abort.abort(),120000);
  try{const artifact=await requestProposal(plan,config,getAIKey(config.endpoint),input,abort.signal);event('received',{artifact});setPrompt('');track(stage,'Showed draft',{source:'proposal',interaction:run})}
  catch(e){const canceled=abort.signal.aborted;event(canceled?'canceled':'failed',{message:canceled?'Request canceled or timed out.':(e as Error).message});warn(canceled?'Request canceled or timed out. Project content was kept.':(e as Error).message);track(stage,canceled?'Canceled':'Request failed',{source:'proposal',interaction:run})}
  finally{clearTimeout(timer);work(false)}
 }
 return <section className="ai-practice" aria-label="AI assistance panel"><div><Sparkles size={15}/><strong>AI assistance</strong><span>{levels[mode]}</span><button className="qv-text-button" onClick={()=>show(!open)}>{open?'Close':'Ask AI'}</button></div>
  {open&&<><small>{stage==='coding'?'Proposals create a separate coding version for comparison. Your current coding stays in place.':stage==='codebook'?'Review proposed codes before adding them. Existing codes are preserved.':'Reviews use the included definitions and evidence. Statistical calculations remain in QualiVision.'}</small>
    {!busy&&<><label className="qv-field">Question<textarea aria-label="Question for AI" maxLength={4000} value={prompt} onChange={e=>setPrompt(e.target.value)} placeholder="What would you like help with?"/></label>
    <label>Codebook<select aria-label="AI context codebook" value={target} onChange={e=>pickBook(e.target.value)}>{(books.length?books:['Main']).map(b=><option key={b}>{b}</option>)}</select></label>
    {!task&&!!study.observations.length&&<label>Evidence scope<select aria-label="AI evidence scope" value={scopeTask} onChange={e=>pickTask(e.target.value)}><option value="">{stage==='codebook'?'Code definitions only':'Project clips · maximum 50'}</option>{study.observations.map(o=><option key={o.id} value={o.id}>{o.participantId} · {o.task} · {o.trial}</option>)}</select></label>}
    <label><input type="checkbox" checked={includeText} onChange={e=>text(e.target.checked)}/> Include available text sources</label>
    <details><summary>Preview what will be sent</summary><pre style={{maxHeight:220,overflow:'auto'}}>{(()=>{try{return JSON.stringify(proposalInput(study,stage,prompt||'Preview',target,contextTask,includeText),null,2)}catch(e){return (e as Error).message}})()}</pre></details>
    <button className="qv-button" disabled={!prompt.trim()} onClick={()=>void request()}>Review &amp; send request</button></>}
    {busy&&<button className="qv-button" onClick={()=>controller.current?.abort()}>Cancel request</button>}
    {error&&<p role="alert">{error}</p>}{draft&&<ProposalReview draft={draft}/>}</>}
 </section>;
}
export function ProposalReview({draft}:{draft:AIProposalEvent}){
 const experiment=useExperiment();
 const {study,setStudy,openEvidence,track}=useResearch(),[edited,edit]=useAnalysisState<AIArtifact>('ai.review.edit:'+draft.run,()=>study.aiProposals?.findLast(e=>e.run===draft.run&&['accepted','edited','draft-saved'].includes(e.event))?.artifact??draft.artifact!),[error,warn]=useState(''),[impact,showImpact]=useState(false);
 useEffect(()=>{if(study.aiProposals?.some(e=>e.run===draft.run&&['accepted','edited','rejected'].includes(e.event)))return;track(draft.input.stage,'Opened proposal',{source:'proposal',interaction:draft.run,model:draft.model})},[draft.run,track]);
 const history=study.aiProposals?.filter(e=>e.run===draft.run)??[],decision=history.findLast(e=>['accepted','edited','rejected'].includes(e.event));
 const outputsAvailable=!decision||proposalOutputsAvailable(study,decision);
 const current=proposalCurrent(study,draft.input),changed=JSON.stringify(edited)!==JSON.stringify(draft.artifact);
 const savedDraft=history.findLast(e=>e.event==='draft-saved')?.artifact??draft.artifact,dirty=JSON.stringify(edited)!==JSON.stringify(savedDraft);
 useDraftWarning(!decision&&dirty);
 const decide=(accept:boolean)=>{try{setStudy(s=>decideProposal(s,draft.run,accept?'accept':'reject',accept&&changed?edited:undefined));track(draft.input.stage,accept?changed?'Edited and accepted':'Accepted':'Declined',{source:'proposal',interaction:draft.run,model:draft.model})}catch(e){warn((e as Error).message)}};
 return <article className="qv-panel" style={{padding:16,marginTop:12}}><strong>{draft.model} · {draft.artifact!.kind} proposal</strong><small style={{display:'block'}}>{new Date(draft.at).toLocaleString()} · {decision?decision.event:'Not applied'}</small>
   {!decision&&!current&&<p role="alert">Source data changed. Review the new source and request a fresh proposal before applying.</p>}
   {edited.kind==='codebook'&&edited.codes.map((c,i)=><fieldset key={i} disabled={!!decision}><input aria-label={'Proposed code '+(i+1)} value={c.label} onChange={e=>edit({...edited,codes:edited.codes.map((v,j)=>i===j?{...v,label:e.target.value}:v)})}/><textarea aria-label={'Proposed definition '+(i+1)} value={c.definition} onChange={e=>edit({...edited,codes:edited.codes.map((v,j)=>i===j?{...v,definition:e.target.value}:v)})}/><select aria-label={'Proposed type '+(i+1)} value={c.kind} onChange={e=>edit({...edited,codes:edited.codes.map((v,j)=>i===j?{...v,kind:e.target.value as 'interval'|'point'|'text'}:v)})}><option value="interval">Time range</option><option value="point">Point event</option><option value="text">Text code</option></select></fieldset>)}
   {edited.kind==='coding'&&edited.suggestions.map((p,i)=>{const a=study.assignments.find(a=>a.id===p.assignmentId),clip=study.evidence.find(e=>e.id===a?.evidenceId);return <div key={p.assignmentId}><p>{p.reason}</p><label>Suggested code<select disabled={!!decision} aria-label={'Suggested code '+(i+1)} value={p.codeId} onChange={e=>edit({...edited,suggestions:edited.suggestions.map((v,j)=>i===j?{...v,codeId:e.target.value}:v)})}>{study.codes.filter(c=>bookOf(c)===(bookIdentity(study,draft.input.book)?.label??draft.input.book)&&!c.archived&&!c.deletedAt&&!c.textOnly).map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label>{clip&&<button className="qv-text-button" onClick={()=>openEvidence(clip.observationId,clip.start)}>Check source clip · {clip.start}s</button>}</div>})}
   {edited.kind==='critique'&&<><textarea aria-label="Review AI note" disabled={!!decision} value={edited.text} onChange={e=>edit({...edited,text:e.target.value})}/><p>AI interpretation · Verify against the cited sources before treating it as a finding.</p>{edited.citations.map(id=>{const clip=study.evidence.find(e=>e.id===id);return clip?<button key={id} className="qv-text-button" onClick={()=>openEvidence(clip.observationId,clip.start)}>Source clip · {clip.start}s</button>:<small key={id}>Text source · {study.materials?.find(m=>m.id===id)?.label??'Unavailable'}</small>})}</>}
   {experiment.features.impactPreview&&edited.kind==='coding'&&current&&(!decision||decision.event!=='rejected'&&outputsAvailable)&&<button className="qv-button" onClick={()=>withExperiment(experiment,'impactPreview',()=>{experiment.event('comparison','Inspected difference',draft.run);showImpact(true)})}>Preview coding impact</button>}
   {experiment.features.impactPreview&&impact&&<ProposalImpact draft={draft} artifact={edited} close={()=>showImpact(false)}/>}
   {error&&<p role="alert">{error}</p>}{!decision&&<div className="ai-actions"><button className="qv-button qv-primary" disabled={!current} onClick={()=>decide(true)}>{edited.kind==='coding'?'Keep as comparison version':edited.kind==='codebook'?'Add reviewed codes':'Keep reviewed note'}</button><button className="qv-button" disabled={!dirty} onClick={()=>{try{const artifact=validateArtifact(draft.input,edited);setStudy(s=>appendProposalEvent(s,proposalEvent(draft.run,'draft-saved',draft.model,draft.endpoint,draft.input,{artifact})))}catch(e){warn((e as Error).message)}}}>Save draft</button><button className="qv-button" onClick={()=>decide(false)}>Reject</button></div>}
   {!!decision?.outputs?.length&&<p>{outputsAvailable?<>Created {decision.outputs.length} linked project {edited.kind==='coding'?'version':'items'}. Use project Undo to reverse the change; this decision remains in history.</>:<>The linked output was undone or removed. The original draft and decision remain in history.</>}</p>}
   <details className="ai-proposal-advanced"><summary>Advanced</summary><AIActivityRecord study={study} activity={{kind:'proposal',id:draft.run,events:history}} open={openEvidence}/></details>
 </article>;
}
export function ProposalHistory(){
 const {study}=useResearch(),[selected,select]=useAnalysisState('ai.review.selected','');
 const drafts=(study.aiProposals??[]).filter(e=>e.event==='received');
 if(!drafts.length)return null;
 const draft=drafts.find(e=>e.run===selected);
 return <section className="qv-panel" style={{padding:16}}><h2>AI drafts &amp; decisions</h2><select style={{display:'block',width:'100%',maxWidth:600}} aria-label="AI proposal history" value={selected} onChange={e=>select(e.target.value)}><option value="">Choose a draft</option>{drafts.map(d=><option key={d.id} value={d.run}>{d.input.stage} · {d.input.prompt.slice(0,48)} · {new Date(d.at).toLocaleString()}</option>)}</select>{draft&&<ProposalReview key={draft.run} draft={draft}/>}<small style={{display:'block',marginTop:12}}>Records stay in the project and its backups. Detailed activity is in Advanced. Reports omit it by default.</small></section>;
}

function ProposalImpact({draft,artifact,close}:{draft:AIProposalEvent;artifact:AIArtifact;close:()=>void}){
 const {study,openEvidence}=useResearch(),dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{dialog.current?.showModal();return ()=>dialog.current?.close()},[]);
 const result=React.useMemo(()=>{try{
   const decision=study.aiProposals?.findLast(e=>e.run===draft.run&&['accepted','edited'].includes(e.event));
   const scratch=decision?study:decideProposal(study,draft.run,'accept',artifact),id=decision?.outputs?.[0]??scratch.aiProposals!.at(-1)!.outputs![0],book=bookIdentity(scratch,draft.input.book);
   if(!id||!book)throw Error('This comparison version is unavailable.');
   return {study:scratch,data:comparePlans(scratch,{version:1,bookId:book.id,first:'',second:id},{preview:true,taskIds:draft.input.taskId?[draft.input.taskId]:undefined})};
 }catch(e){return {error:(e as Error).message}}},[study,draft,artifact]);
 return <dialog className="qv-modal" ref={dialog} onCancel={close} style={{width:'min(1100px,94vw)',maxWidth:'94vw',maxHeight:'85vh',overflow:'auto'}} aria-label="AI coding impact"><div className="qr-row"><h2>Coding impact · Original vs proposal</h2><button className="qv-icon-button" onClick={close} aria-label="Close coding impact"><X size={17}/></button></div><p>Read-only preview. Check the differences and source clips before keeping a separate comparison version.</p>
 {result.error?<p role="alert">{result.error}</p>:result.data&&<AnalysisContextProvider><StreamComparison study={result.study!} data={result.data} by="overall" order={[]} mode="Timeline" open={(id,time)=>{close();openEvidence(id,time)}}/></AnalysisContextProvider>}
 </dialog>;
}

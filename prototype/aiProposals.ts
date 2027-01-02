import {resolveBookLabel} from './identityRegistry';
import {sourceId} from './sourceVersions';
import {uid,type Study} from './model';
import {inputToken} from './analysisDependencies';
import {bookOf} from './codeGroups';
import {newPlan,changePlan} from './codingPlans';
import {effective,type Plan,type Stage} from './assistance';
import {adapterUrl,type AIConfig} from './aiClient';
export type AIArtifact={kind:'codebook';codes:{label:string;definition:string;kind:'interval'|'point'|'text'}[]}|{kind:'coding';suggestions:{assignmentId:string;codeId:string;reason:string}[]}|{kind:'critique';text:string;citations:string[]};
export type AIInput={version:1;project:string;stage:Stage;taskId?:string;book:string;includeText:boolean;prompt:string;context:{codes:unknown[];clips:unknown[];texts:unknown[]};fingerprint:string};
export type AIProposalEvent={id:string;run:string;at:string;event:'requested'|'received'|'draft-saved'|'accepted'|'edited'|'rejected'|'failed'|'canceled';model:string;endpoint:string;input:AIInput;artifact?:AIArtifact;message?:string;outputs?:string[]};
const text=(x:unknown,max:number)=>typeof x==='string'&&!!x.trim()&&x.length<=max;
export function proposalInput(study:Study,stage:Stage,prompt:string,book:string,taskId?:string,includeText=false):AIInput{
 book=resolveBookLabel(study,book);
 if(!text(prompt,4000)||!text(book,140))throw Error('Enter a question and choose a codebook.');
 if(taskId&&!study.observations.some(o=>o.id===taskId))throw Error('This task is no longer available.');
 if(stage==='coding'&&(!taskId||study.editingPlan))throw Error('Choose a task on the original timeline before requesting coding proposals.');
 const codes=study.codes.filter(c=>bookOf(c)===book&&!c.archived&&!c.deletedAt&&!c.variantOf).map(c=>({id:c.id,label:c.label,definition:c.definition,version:c.version,kind:c.textOnly?'text':c.kind}));
 const selected=stage==='codebook'&&!taskId?[]:study.evidence.filter(e=>!taskId||e.observationId===taskId);
 if(selected.length>50)throw Error('Select a single task with no more than 50 clips for this request.');
 const ids=new Set(selected.map(e=>e.id));
 const clips=study.assignments.filter(a=>ids.has(a.evidenceId)&&codes.some(c=>c.id===a.codeId)).map(a=>{const e=selected.find(e=>e.id===a.evidenceId)!;return {assignmentId:a.id,clipId:e.id,codeId:a.codeId,codeVersion:a.codeVersion,task:e.observationId,start:e.start,end:e.end,memo:e.memo,sourceAnchors:e.sourceAnchors,sources:study.sessions.find(s=>s.id===study.observations.find(o=>o.id===e.observationId)?.sessionId)?.recordings.map(r=>({id:r.id,revision:r.sourceRevision,offset:r.offset,duration:r.duration}))}});
 const revisions=new Map([...study.sessions.flatMap(s=>s.recordings),...study.materials??[]].map(m=>[sourceId(m),m.sourceRevision]));
 if(clips.some(c=>c.sourceAnchors?.some(a=>a.review||revisions.get(a.sourceId)!==a.revision)))throw Error('Review changed source references in Workspace before asking AI about these clips.');
 const task=study.observations.find(o=>o.id===taskId);
 const texts=includeText?(study.materials??[]).filter(m=>m.kind==='text'&&!!m.text&&(!task||m.participantId===task.participantId&&(!m.sessionId||m.sessionId===task.sessionId))).map(m=>({id:m.id,revision:m.sourceRevision,text:m.text})):[];
 const context={codes,clips,texts};if(JSON.stringify(context).length>60000)throw Error('Context exceeds 60,000 characters. Exclude text or narrow the task.');
 return {version:1,project:study.id,stage,taskId,book,includeText,prompt,context,fingerprint:inputToken(context)};
}
export function proposalCurrent(s:Study,input:AIInput){try{return input.project===s.id&&proposalInput(s,input.stage,input.prompt,input.book,input.taskId,input.includeText).fingerprint===input.fingerprint}catch{return false}}
export function validateArtifact(input:AIInput,raw:unknown):AIArtifact{
 const a=raw as AIArtifact;if(!a||typeof a!=='object')throw Error('The service returned no structured proposal.');
 if(input.stage==='codebook'&&a.kind==='codebook'&&Array.isArray(a.codes)&&a.codes.length>0&&a.codes.length<=20&&a.codes.every(c=>c&&text(c.label,100)&&text(c.definition,3000)&&['interval','point','text'].includes(c.kind))&&new Set(a.codes.map(c=>c.label.trim().toLowerCase())).size===a.codes.length)return a;
 const clips=input.context.clips as {assignmentId:string;clipId:string;end?:number}[],codes=input.context.codes as {id:string;kind:string}[];
 if(input.stage==='coding'&&a.kind==='coding'&&Array.isArray(a.suggestions)&&a.suggestions.length>0&&a.suggestions.length<=50&&a.suggestions.every(p=>{
   const clip=clips.find(c=>c.assignmentId===p.assignmentId),code=codes.find(c=>c.id===p.codeId);return clip&&code&&code.kind!=='text'&&(code.kind==='point')===(clip.end===undefined)&&text(p.reason,3000);
 })&&new Set(a.suggestions.map(p=>p.assignmentId)).size===a.suggestions.length)return a;
 if(!['codebook','coding'].includes(input.stage)&&a.kind==='critique'&&text(a.text,12000)&&Array.isArray(a.citations)&&a.citations.length<=50&&a.citations.every(id=>typeof id==='string'&&(clips.some(c=>c.clipId===id)||(input.context.texts as {id:string}[]).some(m=>m.id===id))))return a;
 throw Error('Unsupported proposal or unknown source references. No project changes were applied.');
}
export async function requestProposal(plan:Plan,config:AIConfig,key:string,input:AIInput,signal:AbortSignal,send:typeof fetch=fetch){
 if(effective(plan,input.stage)==='off'||!config.model.trim())throw Error('Enable assistance for this stage and configure a model.');
 const endpoint=adapterUrl(config.endpoint),url=new URL(endpoint);
 if(url.protocol!=='https:'&&!['localhost','127.0.0.1','[::1]'].includes(url.hostname))throw Error('Use HTTPS for a remote AI adapter.');
 const response=await send(endpoint+'/propose',{method:'POST',redirect:'error',signal,headers:{'Content-Type':'application/json',...key?{Authorization:'Bearer '+key}:{}},body:JSON.stringify({model:config.model,input})});
 if(!response.ok)throw Error('The AI service returned HTTP '+response.status+'. You can retry without changing your project.');
 const body=await response.text();if(body.length>150000)throw Error('The proposal response is too large.');return validateArtifact(input,JSON.parse(body).artifact);
}
export function proposalEvent(run:string,event:AIProposalEvent['event'],model:string,endpoint:string,input:AIInput,extra:Partial<Pick<AIProposalEvent,'artifact'|'outputs'|'message'>>={}):AIProposalEvent{return {id:uid('ai-event'),run,event,at:new Date().toISOString(),model,endpoint,input,...extra}}
export function appendProposalEvent(s:Study,event:AIProposalEvent):Study{return {...s,aiProposals:[...s.aiProposals??[],event]}}
export function proposalOutputsAvailable(study:Study,event:AIProposalEvent){
 if(!event.outputs?.length)return true;
 const ids=new Set(event.artifact?.kind==='coding'?study.codingPlans?.map(p=>p.id):study.codes.map(c=>c.id));
 return event.outputs.every(id=>ids.has(id));
}
export function decideProposal(study:Study,run:string,decision:'accept'|'reject',edited?:AIArtifact):Study{
 const events=study.aiProposals?.filter(e=>e.run===run)??[],draft=events.findLast(e=>e.event==='received');
 if(!draft?.artifact||events.some(e=>['accepted','edited','rejected'].includes(e.event)))throw Error('This proposal has already been reviewed or has no draft.');
 if(decision==='reject')return appendProposalEvent(study,proposalEvent(run,'rejected',draft.model,draft.endpoint,draft.input));
 if(!proposalCurrent(study,draft.input))throw Error('Source data changed. Request a new proposal before applying this one.');
 const targetBook=resolveBookLabel(study,draft.input.book);
 const artifact=validateArtifact(draft.input,edited??draft.artifact),outputs:string[]=[];let next=study;
 if(artifact.kind==='codebook'){
   if(artifact.codes.some(c=>study.codes.some(old=>bookOf(old)===targetBook&&old.label.toLowerCase()===c.label.trim().toLowerCase())))throw Error('A proposed label is already in this codebook. Edit the proposal or reject it.');
   const codes=artifact.codes.map((c,i)=>({id:uid('code'),label:c.label.trim(),definition:c.definition.trim(),kind:c.kind==='point'?'point' as const:'interval' as const,textOnly:c.kind==='text'||undefined,book:targetBook,color:['#1763ac','#087e70','#8651b0','#bd541d'][i%4],archived:false,version:1}));
   outputs.push(...codes.map(c=>c.id));next={...study,codes:[...study.codes,...codes]};
 }else if(artifact.kind==='coding'){
   let index=1;while(study.codingPlans?.some(p=>p.book===targetBook&&p.name==='AI reading '+index))index++;const name='AI reading '+index;next=newPlan({...study,editingPlan:undefined},targetBook,name);
   const plan=next.codingPlans!.at(-1)!;outputs.push(plan.id);
   for(const p of artifact.suggestions){const a=study.assignments.find(a=>a.id===p.assignmentId)!,clip=study.evidence.find(c=>c.id===a.evidenceId)!;next=changePlan(next,next.codingPlans!.find(p=>p.id===plan.id)!,clip.observationId,a.id,[{codeId:p.codeId,start:clip.start,end:clip.end,recordingIds:clip.recordingIds??[]}])}
   next={...next,editingPlan:study.editingPlan};
 }
 return appendProposalEvent(next,proposalEvent(run,edited?'edited':'accepted',draft.model,draft.endpoint,draft.input,{artifact,outputs}));
}
export function validAIProposals(events:AIProposalEvent[]|undefined){
 if(events===undefined)return true;if(!Array.isArray(events)||new Set(events.map(e=>e?.id)).size!==events.length)return false;
 return events.every(e=>e&&[e.id,e.run,e.at,e.model,e.endpoint].every(x=>typeof x==='string')&&['requested','received','draft-saved','accepted','edited','rejected','failed','canceled'].includes(e.event)&&e.input?.version===1&&typeof e.input.fingerprint==='string'&&typeof e.input.prompt==='string'&&typeof e.input.book==='string'&&typeof e.input.project==='string'&&['preparation','codebook','coding','comparison','analysis','reporting'].includes(e.input.stage)&&typeof e.input.includeText==='boolean'&&!!e.input.context&&e.input.fingerprint===inputToken(e.input.context)&&['codes','clips','texts'].every(k=>Array.isArray(e.input.context[k as keyof AIInput['context']]))&&(!e.outputs||Array.isArray(e.outputs)&&e.outputs.every(x=>typeof x==='string'))&&(!e.artifact||(()=>{try{validateArtifact(e.input,e.artifact);return true}catch{return false}})()));
}

import type {Material,Study} from './model';
import type {Decision} from './projectHistory';
import {upgradeSources} from './sourceVersions';
import {recordingTranscriptMaterial} from './recordingTranscripts';
import {parseTimedText} from './transcriptFormat';
import {adapterUrl,type AIConfig} from './aiClient';

export type TranscriptionSource={version:1;projectId:string;sessionId:string;recordingId:string;sourceId:string;revision:string;offset:number;duration:number};
export type TranscriptionRequest=Pick<Decision,'interaction'|'model'|'provider'|'language'|'recordingId'|'operation'> & {source:TranscriptionSource};
export type TranscriptionDraft={request:TranscriptionRequest;original:string;text:string};
export function captureTranscription(study:Study,recordingId:string,config:AIConfig,interaction:string):TranscriptionRequest{
  const known=study.sessions.flatMap(x=>x.recordings).find(r=>r.id===recordingId);
  const s=known?.sourceId&&known.sourceRevision?study:upgradeSources(study),session=s.sessions.find(x=>x.recordings.some(r=>r.id===recordingId)),recording=session?.recordings.find(r=>r.id===recordingId);
  if(!session||!recording)throw Error('The source recording no longer exists.');
  if(!Number.isFinite(recording.offset)||!Number.isFinite(recording.duration??session.duration+recording.offset)||(recording.duration??session.duration+recording.offset)<=0)throw Error('Check the recording duration before transcription.');
  return {interaction,model:config.model,provider:adapterUrl(config.endpoint),language:config.language,recordingId,operation:'transcribe-v1',
    source:{version:1,projectId:s.id,sessionId:session.id,recordingId,sourceId:recording.sourceId!,revision:recording.sourceRevision!,offset:recording.offset,duration:recording.duration??session.duration+recording.offset}};
}
export function transcriptionSourceCurrent(study:Study,request:TranscriptionRequest){
  try{
    const now=captureTranscription(study,request.recordingId,{endpoint:request.provider!,model:request.model,language:request.language!},request.interaction).source;
    return JSON.stringify(now)===JSON.stringify(request.source);
  }catch{return false}
}
export function pendingTranscriptions(study:Study):TranscriptionDraft[]{
  const closed=new Set(study.aiReviews?.filter(r=>['accepted','edited','declined'].includes(r.decision)).map(r=>r.interaction));
  const pending=new Map<string,TranscriptionDraft>();
  for(const r of study.aiReviews??[])if(['received','draft-saved'].includes(r.decision)&&r.source&&r.draftText&&!closed.has(r.interaction)){
    const {interaction,model,provider,language,recordingId,operation,source}=r;
    pending.set(interaction,{request:{interaction,model,provider,language,recordingId,operation,source},original:r.draftText,text:r.reviewedText??r.draftText});
  }
  return [...pending.values()];
}
export function saveTranscriptionDrafts(study:Study,drafts:TranscriptionDraft[]):Study{
  const pending=pendingTranscriptions(study),events:Decision[]=[];
  for(const d of drafts){
    const prior=pending.find(p=>p.request.interaction===d.request.interaction);
    if(!prior)throw Error('This draft is no longer pending.');
    if(prior.text!==d.text)events.push({...d.request,at:new Date().toISOString(),decision:'draft-saved',draftText:d.original,reviewedText:d.text});
  }
  return events.length?{...study,aiReviews:[...study.aiReviews??[],...events]}:study;
}
// All drafts are validated before any material or decision is applied. A changed
// source is never silently rebound, even when the recording keeps the same ID.
export function reviewTranscriptions(study:Study,drafts:TranscriptionDraft[],accept:boolean):{study:Study;materials:Material[]}{
  study=upgradeSources(study);
  const seen=new Set<string>();
  for(const d of drafts){
    if(seen.has(d.request.interaction)||study.aiReviews?.some(r=>r.interaction===d.request.interaction&&['accepted','edited','declined'].includes(r.decision)))throw Error('This draft has already been reviewed.');
    seen.add(d.request.interaction);
    if(accept&&!transcriptionSourceCurrent(study,d.request))throw Error('The source recording changed after this draft was generated. Keep the draft for reference or reject it and generate a new one.');
  }
  const materials=accept?drafts.map(d=>{
    const cues=parseTimedText(d.text);
    if(!cues.length||cues.length!==d.text.trim().split(/\n\s*\n/).length||cues.some(c=>!c.text.trim()))throw Error('Check that each segment has text and valid timestamps inside this recording.');
    const m=recordingTranscriptMaterial(study,d.request.recordingId,'AI transcript.srt',d.text,'ai');
    m.recordingAnchor={sourceId:d.request.source.sourceId,revision:d.request.source.revision,timeBasis:'source'};
    return m;
  }):[];
  const decisions:Decision[]=drafts.map((d,i)=>({...d.request,at:new Date().toISOString(),materialId:materials[i]?.id,
    decision:!accept?'declined':d.text===d.original?'accepted':'edited',...(d.text!==d.original?{reviewedText:d.text}:{})}));
  // Resume/import may supply a received draft without its original event. Keep
  // one original per interaction; final decisions refer back to that original.
  const originals=drafts.filter(d=>!study.aiReviews?.some(r=>r.interaction===d.request.interaction&&r.decision==='received'&&r.draftText)).map(d=>({...d.request,at:new Date().toISOString(),decision:'received' as const,draftText:d.original}));
  return {study:{...study,materials:[...study.materials??[],...materials],aiReviews:[...study.aiReviews??[],...originals,...decisions]},materials};
}

import type {Study} from './model';
import {isRecordingTranscript} from './recordingTranscripts';

export function missingTranscripts(study:Study){
  return study.sessions.flatMap(session=>session.recordings.filter(recording=>
    !(study.materials??[]).some(m=>isRecordingTranscript(m)&&!!m.text?.trim()&&
      (m.recordingId===recording.id||!m.recordingId&&m.transcriptSessionId===session.id)))
    .map(recording=>({session,recording,seconds:recording.duration??session.duration+recording.offset})));
}
export type TranscriptionQuote={model:string;currency:string;costPerMinute:number;secondsPerMinute:[number,number];basis:string};
export function transcriptionEstimate(raw:unknown,model:string,seconds:number){
  const q=raw as TranscriptionQuote;
  if(!q||q.model!==model||!Number.isFinite(seconds)||seconds<=0||!Number.isFinite(q.costPerMinute)||q.costPerMinute<0||
    !/^[A-Z]{3}$/.test(q.currency)||!Array.isArray(q.secondsPerMinute)||q.secondsPerMinute.length!==2||
    q.secondsPerMinute.some(x=>!Number.isFinite(x)||x<0)||q.secondsPerMinute[1]<q.secondsPerMinute[0]||typeof q.basis!=='string'||!q.basis.trim())return undefined;
  return {cost:seconds/60*q.costPerMinute,currency:q.currency,range:q.secondsPerMinute.map(s=>s*seconds/60),basis:q.basis};
}

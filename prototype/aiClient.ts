import {effective,type Plan} from './assistance';
import {storagePrefix} from './site';
import { Recording, Session } from './model';
import { readFile } from './fileStore';
import { validateRecordingCues } from './recordingTranscripts';
import { TextCue } from './materialContent';

export const CONFIG_KEY = storagePrefix+'qualivision_general_ai_adapter_v1';
export interface AIConfig {endpoint:string;model:string;language:string}
export const defaults:AIConfig={endpoint:'http://localhost:8787',model:'',language:'en'};
let credential={endpoint:'',key:''};
export const getAIKey=(endpoint:string)=>credential.endpoint===endpoint?credential.key:'';
export const setAIKey=(endpoint:string,key:string)=>{credential={endpoint,key}};
export function loadAIConfig():AIConfig{
  try{
    const stored=JSON.parse(localStorage.getItem(CONFIG_KEY)||'{}');
    return {endpoint:typeof stored.endpoint==='string'?stored.endpoint:defaults.endpoint,
      model:typeof stored.model==='string'?stored.model:'',language:['zh','en','auto'].includes(stored.language)?stored.language:'en'};
  }catch{return defaults}
}
export function adapterUrl(endpoint: string) {
  const url = new URL(endpoint);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('Use an HTTP(S) address without credentials, query parameters, or fragments.');
  return url.href.replace(/\/$/, '');
}
export async function recordingFile(recording: Recording, signal: AbortSignal): Promise<Blob> {
  const stored = recording.fileKey ? await readFile(recording.fileKey) : undefined;
  if (stored) return stored;
  if (!recording.src) throw new Error('Re-upload the original recording before transcription.');
  const result = await fetch(recording.src, { signal });
  if (!result.ok) throw new Error('Could not read the original recording.');
  return result.blob();
}
export async function transcribeRecording(plan:Plan,config: AIConfig, key: string, file: Blob, name: string, session: Session, recording: Recording, signal: AbortSignal, onSend?:()=>void): Promise<TextCue[]> {
  if (effective(plan,'preparation')==='off' || !config.model.trim()) throw new Error('Enable AI for Data preparation and configure transcription in Settings.');
  if (file.size > 20 * 1024 * 1024) throw new Error('The prototype accepts recordings up to 20 MB. Trim or compress the file first.');
  const base64 = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onerror = () => reject(new Error('Could not read the recording.')); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.readAsDataURL(file); });
  signal.throwIfAborted();
  const endpoint=adapterUrl(config.endpoint);
  onSend?.();
  const response = await fetch(`${endpoint}/transcribe`, { redirect:'error',method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) }, signal,
    body: JSON.stringify({ model: config.model, language: config.language, session_id: session.id, recording_id: recording.id, time_reference: 'recording', file: { name, mime_type: file.type, base64 } }) });
  if (!response.ok) throw new Error(`The service returned HTTP ${response.status}`);
  const result = await response.json();
  if (!Array.isArray(result.segments)) throw new Error('The adapter must return a segments array.');
  const cues = result.segments.map((c: { start: number; end: number; text: string }, i: number) => ({ ...c, id: `cue-${i}` }));
  validateRecordingCues(cues, recording.duration ?? session.duration + recording.offset);
  return cues;
}

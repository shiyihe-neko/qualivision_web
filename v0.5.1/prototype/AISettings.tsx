import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, FileAudio, FlaskConical, KeyRound, Loader2, PlugZap, Save, ShieldCheck, SlidersHorizontal, Sparkles } from 'lucide-react';
import { confirmAction } from './dialogs';
import { Study } from './model';
import { CONFIG_KEY, loadAIConfig, getAIKey, setAIKey, transcribeRecording } from './aiClient';
import { recordingTranscriptMaterial } from './recordingTranscripts';
import { formatTimedText } from './materialContent';

export default function AISettings({ study, setStudy, notify }: { study: Study; setStudy: React.Dispatch<React.SetStateAction<Study>>; notify: (s: string) => void }) {
  const [config, setConfig] = useState(loadAIConfig), [key, setKey] = useState(getAIKey), [testing, setTesting] = useState(false), [status, setStatus] = useState('');
  const [sessionId, setSessionId] = useState(study.sessions[0]?.id ?? ''), [recordingId, setRecordingId] = useState(study.sessions[0]?.recordings[0]?.id ?? ''), [file, setFile] = useState<File | null>(null), [running, setRunning] = useState(false);
  const abortRef = useRef<AbortController>();
  useEffect(() => () => abortRef.current?.abort(), []);
  const baseUrl = () => {
    const url = new URL(config.endpoint);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error("Use an HTTP(S) address without credentials, query parameters, or fragments.");
    return url.href.replace(/\/$/, '');
  };
  const headers = () => ({ ...(key ? { Authorization: `Bearer ${key}` } : {}) });
  const test = async () => {
    setTesting(true); setStatus('');
    try { const res = await fetch(`${baseUrl()}/health`, { headers: headers(), signal: AbortSignal.timeout(15000) }); if (!res.ok) throw new Error(`Connection failed: HTTP  ${res.status}`); const body = await res.json(); if (body.status !== 'ok') throw new Error("Invalid response: expected {\"status\":\"ok\"}"); setStatus("Connected. The adapter is ready."); }
    catch (e) { setStatus(e instanceof Error ? `Not connected: ${e.message}` : "Not connected"); }
    finally { setTesting(false); }
  };
  const transcribe = async () => {
    if (!file || !config.model.trim()) { notify("Select a recording and enter a model name."); return; }
    if (file.size > 20 * 1024 * 1024) { notify("The prototype accepts files up to 20 MB. Trim the recording first."); return; }
    const session = study.sessions.find(s => s.id === sessionId);
    const recording = session?.recordings.find(r => r.id === recordingId);
    if (!session || !recording) { notify('Select the source recording.'); return; }
    if (!await confirmAction(`Send "${file.name}" to ${config.endpoint} for a transcript of ${recording.label}? The adapter must return original recording time in seconds. Existing transcripts are kept.`)) return;
    setRunning(true); abortRef.current = new AbortController();
    const timer = setTimeout(() => abortRef.current?.abort(), 120000);
    try {
      const cues = await transcribeRecording(config, key, file, file.name, session, recording, abortRef.current.signal);
      const material = recordingTranscriptMaterial(study, recording.id, `${file.name}.ai.srt`, formatTimedText(cues), 'ai');
      setStudy(p => ({ ...p, materials: [...(p.materials ?? []), material] })); notify(`Added an AI transcript for ${recording.label}. Review it under that recording in the workspace.`);
    } catch (e) { notify(e instanceof Error ? `Transcription incomplete: ${e.message}` : 'Transcription failed.'); }
    finally { clearTimeout(timer); setRunning(false); }
  };
  return <>    <div className="qv-ai-grid"><section className="qv-panel qv-form-panel"><div className="qv-panel-heading"><div><PlugZap size={17}/><strong>Model connection</strong></div><span className="qv-badge">Custom HTTP adapter</span></div><div className="qv-form-body"><label className="qv-field">Service URL<input placeholder="http://localhost:8787" value={config.endpoint} onChange={e => setConfig({ ...config, endpoint: e.target.value })}/></label><label className="qv-field">API Key <span className="qv-subtle">Optional · Kept in memory in this tab only</span><input type="password" autoComplete="off" value={key} onChange={e => { setKey(e.target.value); setAIKey(e.target.value); }} placeholder="Required only if your adapter uses authentication"/></label><div className="qv-form-row"><label className="qv-field">Model name<input value={config.model} onChange={e => setConfig({ ...config, model: e.target.value })} placeholder="Enter a model supported by your adapter"/></label><label className="qv-field">Transcript language<select value={config.language} onChange={e => setConfig({ ...config, language: e.target.value })}><option value="zh">Chinese</option><option value="en">English</option><option value="auto">Auto-detect</option></select></label></div><div className="qv-actions"><button className="qv-button" disabled={testing} onClick={() => void test()}>{testing ? <Loader2 size={15} className="qv-spin"/> : <FlaskConical size={15}/>}Test connection</button><button className="qv-button qv-primary" onClick={() => { try { baseUrl(); localStorage.setItem(CONFIG_KEY, JSON.stringify(config)); notify("Configuration saved. The API key was not stored."); } catch (e) { notify(e instanceof Error ? e.message : "Could not save the configuration."); } }}><Save size={15}/>Save configuration</button></div>{status && <div className={status.startsWith("Connected") ? 'qv-success' : 'qv-error'} role="status">{status}</div>}<p className="qv-inline-note">Use a CORS-enabled transcription adapter.</p></div></section>
    <section className="qv-panel qv-form-panel"><div className="qv-panel-heading"><div><SlidersHorizontal size={17}/><strong>Preferences</strong></div></div><div className="qv-form-body"><label className="qv-toggle-row"><div><strong>Transcription</strong><small>Runs only after you select a file and confirm sending it</small></div><input type="checkbox" checked={config.transcription} onChange={e => setConfig({ ...config, transcription: e.target.checked })}/></label><label className="qv-toggle-row"><div><strong>Coding suggestions</strong><small>Preference only; suggestion generation is not connected</small></div><input type="checkbox" checked={config.suggestions} onChange={e => setConfig({ ...config, suggestions: e.target.checked })}/></label><label className="qv-field">When would you like suggestions?<select value={config.intervention} onChange={e => setConfig({ ...config, intervention: e.target.value })}><option value="manual">When I ask for them</option><option value="initial">During an initial analysis</option><option value="review">When reviewing existing coding</option></select></label><div className="qv-notice"><ShieldCheck size={18}/><span>Suggestion content and the accept/reject workflow still need design. These preferences do not change any coding.</span></div></div></section></div>
    <section className="qv-panel qv-form-panel"><div className="qv-panel-heading"><div><FileAudio size={17}/><strong>Transcribe a recording</strong></div><span className="qv-subtle">Live request · Requires a working adapter</span></div><div className="qv-form-body"><div className="qv-form-row"><label className="qv-field">Target session<select value={sessionId} onChange={e => { setSessionId(e.target.value); setRecordingId(study.sessions.find(s => s.id === e.target.value)?.recordings[0]?.id ?? ''); }}>{study.sessions.map(s => <option key={s.id} value={s.id}>{s.id} · {s.label}</option>)}</select></label><label className="qv-field">Source recording<select aria-label="AI source recording" value={recordingId} onChange={e => setRecordingId(e.target.value)}>{study.sessions.find(s => s.id === sessionId)?.recordings.map(r => <option key={r.id} value={r.id}>{r.label}</option>)}</select></label><label className="qv-field">Audio or video file (up to 20 MB)<input type="file" accept="audio/*,video/*" onChange={e => setFile(e.target.files?.[0] ?? null)}/></label></div><button className="qv-button qv-primary" disabled={!recordingId || !config.transcription || !file || !config.model.trim() || running} onClick={() => void transcribe()}>{running ? <Loader2 className="qv-spin" size={15}/> : <Sparkles size={15}/>}Send file and transcribe</button>{running && <button className="qv-button" onClick={() => abortRef.current?.abort()}>Cancel request</button>}</div></section>
    <details className="qv-panel qv-details"><summary>Adapter protocol and testing</summary><pre>{`GET /health
→ {"status":"ok"}

POST /transcribe
Authorization: Bearer <API Key> (if provided)
{ "model": "…", "language": "en", "session_id": "P01-S1",
  "recording_id": "screen-recording", "time_reference": "recording",
  "file": { "name": "…", "mime_type": "video/mp4", "base64": "…" } }

→ {"segments":[{"start":4,"end":10,"text":"Transcript text"}]}

Use original recording time in seconds. Results attach to that recording; existing transcripts are kept.
The workspace converts timestamps using the recording offset. You can transcribe stored recordings there without selecting the file again.
The development mock-adapter.mjs returns fixed test text, not actual AI output.`}</pre></details>
  </>;
}

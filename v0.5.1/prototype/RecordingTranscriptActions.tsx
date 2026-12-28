import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Sparkles, Upload } from 'lucide-react';
import { Material, Recording, Session, Study } from './model';
import { recordingTranscriptMaterial } from './recordingTranscripts';
import { formatTimedText } from './materialContent';
import { adapterUrl, getAIKey, loadAIConfig, recordingFile, transcribeRecording } from './aiClient';
import { confirmAction } from './dialogs';

export default function RecordingTranscriptActions({ study, setStudy, recording, session, open, configureAI }: { study: Study; setStudy: React.Dispatch<React.SetStateAction<Study>>; recording: Recording; session: Session; open: (m: Material) => void; configureAI: () => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null), abort = useRef<AbortController>();
  useEffect(() => () => abort.current?.abort(), []);
  const attach = (material: Material) => { setStudy(s => ({ ...s, materials: [...(s.materials ?? []), material] })); open(material); };
  const upload = async (file: File) => {
    try { setError(''); if (!/\.(srt|vtt)$/i.test(file.name) || file.size > 2 * 1024 * 1024) throw new Error('Choose a timestamped SRT or VTT file up to 2 MB.'); attach(recordingTranscriptMaterial(study, recording.id, file.name, await file.text(), 'uploaded')); }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not import the transcript.'); }
  };
  const generate = async () => {
    const config = loadAIConfig();
    try {
      adapterUrl(config.endpoint);
      if (!config.transcription || !config.model.trim()) { setError('Configure an AI adapter and enable transcription first.'); return; }
      if (!await confirmAction(`Send "${recording.label}" to ${config.endpoint} using model ${config.model}? This sends the original audio/video file to your configured service. A new AI transcript will be added; existing transcripts are kept.`)) return;
      setError(''); setBusy(true); abort.current = new AbortController();
      const timer = setTimeout(() => abort.current?.abort(), 120000);
      try {
        const file = await recordingFile(recording, abort.current.signal);
        const cues = await transcribeRecording(config, getAIKey(), file, recording.path?.split('/').pop() ?? recording.label, session, recording, abort.current.signal);
        if (!abort.current.signal.aborted) attach(recordingTranscriptMaterial(study, recording.id, `${recording.label}.ai.srt`, formatTimedText(cues), 'ai'));
      } finally { clearTimeout(timer); }
    } catch (e) { setError(e instanceof Error ? e.name === 'AbortError' ? 'Transcription canceled or timed out.' : e.message : 'Transcription failed.'); }
    finally { setBusy(false); }
  };
  return <div className="qv-transcript-actions"><input hidden type="file" accept=".srt,.vtt" ref={input} onChange={e => { const file = e.target.files?.[0]; if (file) void upload(file); e.target.value = ''; }}/><button disabled={busy} aria-label={`Upload transcript for ${recording.label} in ${session.label}`} onClick={() => input.current?.click()}><Upload size={11}/>Upload SRT/VTT</button><button disabled={busy} aria-label={`AI transcribe ${recording.label} in ${session.label}`} onClick={() => void generate()}>{busy ? <Loader2 size={11} className="qv-spin"/> : <Sparkles size={11}/>}AI transcribe</button>{busy && <button onClick={() => abort.current?.abort()}>Cancel</button>}{error && <div className="qv-transcript-action-error" role="alert">{error}<button onClick={configureAI}>AI & settings</button></div>}</div>;
}

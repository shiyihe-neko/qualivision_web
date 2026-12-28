import { Material, Recording, Study, uid } from './model';
import { parseTimedText, TextCue } from './materialContent';

export const isRecordingTranscript = (m: Material) => m.kind === 'text' && !!(m.recordingId || m.transcriptSessionId);
const stem = (path: string) => path.replaceAll('\\', '/').split('/').pop()!.replace(/\.[^.]+$/, '').toLowerCase();
export function matchedTranscriptRecording(path: string, recordings: { id: string; path?: string; label: string }[]) {
  if (!/\.(srt|vtt)$/i.test(path)) return undefined;
  const name = stem(path).replace(/\.transcript$/, '');
  const matches = recordings.filter(r => stem(r.path ?? r.label) === name);
  return matches.length === 1 ? matches[0].id : undefined;
}
export function validateRecordingCues(cues: TextCue[], duration: number) {
  if (!Number.isFinite(duration) || duration <= 0 || !cues.length || cues.some(c => !Number.isFinite(c.start) || !Number.isFinite(c.end) || c.start < 0 || c.end <= c.start || c.end > duration || typeof c.text !== 'string')) throw new Error('Use timestamped SRT/VTT segments inside the recording duration. Timestamps refer to the original recording.');
}
export function recordingTranscriptMaterial(study: Study, recordingId: string, name: string, text: string, origin: 'uploaded' | 'ai'): Material {
  const session = study.sessions.find(s => s.recordings.some(r => r.id === recordingId));
  const recording = session?.recordings.find(r => r.id === recordingId);
  if (!session || !recording) throw new Error('The source recording no longer exists.');
  validateRecordingCues(parseTimedText(text), recording.duration ?? session.duration + recording.offset);
  return { id: uid('transcript-material'), participantId: session.participantId, sessionId: session.id, recordingId, label: `${recording.label} · ${origin === 'ai' ? 'AI transcript' : 'transcript'}`, path: name, kind: 'text', role: 'transcript', src: '', text, context: 'task', textMode: 'timed', transcriptOrigin: origin };
}
export function sourceRecording(study: Study, material: Material): Recording | undefined {
  return study.sessions.find(s => s.id === material.sessionId)?.recordings.find(r => r.id === material.recordingId);
}

import { Material, Study, uid } from './model';

export interface TextCue { id: string; start: number; end: number; text: string }
function seconds(value: string) {
  const parts = value.replace(',', '.').split(':').map(Number);
  if (parts.length < 2 || parts.length > 3 || parts.some(n => !Number.isFinite(n) || n < 0) || parts.at(-1)! >= 60 || parts.length === 3 && parts[1] >= 60) return NaN;
  return parts.reduce((sum, n) => sum * 60 + n, 0);
}
export function parseTimedText(text: string): TextCue[] {
  const cues: TextCue[] = [];
  for (const block of text.replace(/^\uFEFF/, '').replaceAll('\r', '').split(/\n\s*\n/)) {
    const lines = block.split('\n'), index = lines.findIndex(line => line.includes('-->'));
    if (index < 0) continue;
    const match = lines[index].match(/^\s*((?:\d{1,3}:)?\d{2}:\d{2}[.,]\d{1,3})\s*-->\s*((?:\d{1,3}:)?\d{2}:\d{2}[.,]\d{1,3})(?:\s.*)?$/);
    if (!match) continue;
    const start = seconds(match[1]), end = seconds(match[2]);
    if (Number.isFinite(start) && Number.isFinite(end) && end > start) cues.push({ id: `cue-${cues.length}`, start, end, text: lines.slice(index + 1).join('\n') });
  }
  return cues.sort((a, b) => a.start - b.start);
}
function timestamp(value: number) {
  const ms = Math.round(value * 1000);
  return `${Math.floor(ms / 3600000).toString().padStart(2, '0')}:${(Math.floor(ms / 60000) % 60).toString().padStart(2, '0')}:${(Math.floor(ms / 1000) % 60).toString().padStart(2, '0')},${(ms % 1000).toString().padStart(3, '0')}`;
}
export const formatTimedText = (cues: TextCue[]) => cues.map((cue, i) => `${i + 1}\n${timestamp(cue.start)} --> ${timestamp(cue.end)}\n${cue.text}`).join('\n\n');
export function materialCues(study: Study, material: Material): TextCue[] {
  const raw = material.transcriptSessionId ? study.transcripts.filter(t => t.sessionId === material.transcriptSessionId && t.recordingId === material.recordingId).map(t => ({ ...t })) : parseTimedText(material.text ?? '');
  const offset = material.recordingId ? study.sessions.find(s => s.id === material.sessionId)?.recordings.find(r => r.id === material.recordingId)?.offset ?? 0 : 0;
  return raw.map(c => ({ ...c, start: c.start - offset, end: c.end - offset })).sort((a, b) => a.start - b.start);
}
export function taskTranscriptMaterials(study: Study, participantId: string): Material[] {
  return study.sessions.filter(s => s.participantId === participantId).flatMap(s => [...new Set(study.transcripts.filter(t => t.sessionId === s.id).map(t => t.recordingId))].map(recordingId => ({ id: `transcript-${s.id}${recordingId ? `-${recordingId}` : ''}`, participantId, sessionId: s.id, recordingId, transcriptSessionId: s.id, label: `${recordingId ? s.recordings.find(r => r.id === recordingId)?.label : s.label} · ${recordingId ? 'transcript' : 'unassigned session transcript'}`, path: `${s.label}/task-transcript.srt`, kind: 'text' as const, role: 'transcript' as const, src: '', context: 'task' as const, textMode: 'timed' as const })));
}
export function patchMaterial(study: Study, material: Material, patch: Partial<Material>): Study {
  const exists = study.materials?.some(m => m.id === material.id);
  return { ...study, materials: exists ? study.materials!.map(m => m.id === material.id ? { ...m, ...patch } : m) : [...(study.materials ?? []), { ...material, ...patch }] };
}
export function replaceMaterialCues(study: Study, material: Material, cues: TextCue[]): Study {
  const session = study.sessions.find(s => s.id === material.sessionId);
  const recording = session?.recordings.find(r => r.id === material.recordingId);
  const offset = recording?.offset ?? 0, duration = recording ? recording.duration ?? session!.duration + offset : session?.duration;
  const raw = cues.map(c => ({ ...c, start: c.start + offset, end: c.end + offset }));
  if (raw.some(c => !Number.isFinite(c.start) || !Number.isFinite(c.end) || c.start < 0 || c.end <= c.start || duration !== undefined && c.end > duration)) throw new Error('Use valid segment times inside the source recording.');
  if (material.transcriptSessionId) return { ...study, transcripts: [...study.transcripts.filter(t => t.sessionId !== material.transcriptSessionId || t.recordingId !== material.recordingId), ...raw.map(c => ({ ...c, id: c.id.startsWith('cue-') ? uid('transcript') : c.id, sessionId: material.transcriptSessionId!, ...(material.recordingId ? { recordingId: material.recordingId } : {}), source: study.transcripts.find(t => t.id === c.id)?.source ?? 'sample' as const }))] };
  return patchMaterial(study, material, { text: formatTimedText(raw) });
}

export const canPlaceRight = (material: Material) => material.kind !== 'video' && material.role !== 'primary';
export function followsTaskClock(material: Material, sessionId: string) {
  return material.kind === 'text' && material.context !== 'independent' && material.sessionId === sessionId && (material.textMode ?? (material.transcriptSessionId || parseTimedText(material.text ?? '').length ? 'timed' : 'static')) === 'timed';
}

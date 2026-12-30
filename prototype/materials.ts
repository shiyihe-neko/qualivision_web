import {codedIds,recordingLabel,originalFilename} from './recordingEvidence';
import {sampleRoot} from './site';
import {taskNumber} from './taskRepetitions';
import { Material, MaterialKind, MaterialRole, Recording, Study, uid } from './model';
import { parsePalette } from './outcomes';
import { taskTranscriptMaterials, parseTimedText } from './materialContent';
import { matchedTranscriptRecording, validateRecordingCues } from './recordingTranscripts';

export const parseTags = (value: string) => [...new Set(value.split(/[,;\n]+/).map(s => s.trim()).filter(Boolean))];
export const allTags = (study: Study) => [...new Set(study.participants.flatMap(p => p.tags ?? []))].sort();
export const matchesTags = (tags: string[] | undefined, required: string[]) => required.every(tag => tags?.includes(tag));
export function assignParticipantTags(study: Study, participantIds: string[], tags: string[], mode: 'add' | 'remove' | 'replace'): Study {
  if (!participantIds.length || participantIds.some(id => !study.participants.some(p => p.id === id))) throw new Error('Select existing participants before changing tags.');
  const values = [...new Set(tags.map(t => t.trim()).filter(Boolean))];
  return { ...study, participants: study.participants.map(p => !participantIds.includes(p.id) ? p : { ...p, tags: mode === 'replace' ? values : mode === 'add' ? [...new Set([...(p.tags ?? []), ...values])] : (p.tags ?? []).filter(t => !values.includes(t)) }) };
}
export function materialKind(name: string): MaterialKind {
  const extension = name.split('.').pop()?.toLowerCase();
  if (['mp4', 'webm', 'mov', 'm4v', 'ogv'].includes(extension ?? '')) return 'video';
  if (['mp3', 'wav', 'm4a', 'ogg', 'aac', 'flac'].includes(extension ?? '')) return 'audio';
  if (['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp'].includes(extension ?? '')) return 'image';
  if (['txt', 'md', 'srt', 'vtt'].includes(extension ?? '')) return 'text';
  return extension === 'pdf' ? 'pdf' : 'file';
}
// Only deliberate file selections include source scripts. Folder scans must not
// silently collect unrelated code or credentials from a study directory.
export const scriptFile=(name:string)=>/\.(py|r|js|ts|sql|sh)$/i.test(name);
export function selectedFileKind(name:string):MaterialKind{
  return scriptFile(name)||/\.(json|csv|tsv)$/i.test(name)?'text':materialKind(name);
}
export function suggestedRole(name: string, kind = materialKind(name)): MaterialRole {
  if (kind === 'text') return scriptFile(name)?'reference':'transcript';
  if (['video', 'audio'].includes(kind) && !/interview|debrief|post[-_ ]?task|follow[-_ ]?up/i.test(name)) return 'primary';
  return 'reference';
}
export interface FolderEntry { path: string; name: string }
export function participantFolders(entries: FolderEntry[], mode: 'batch' | 'single', overrideId = '') {
  const groups = new Map<string, FolderEntry[]>();
  entries.forEach(entry => {
    const parts = entry.path.split('/').filter(Boolean);
    if (parts.some(p => p === '..')) throw new Error('Invalid relative file path.');
    if (parts.some(p => p.startsWith('.') || p === '__MACOSX')) return;
    if (mode === 'batch' && parts.length <= 2) return;
    const id = overrideId.trim() || (mode === 'single' ? parts.length > 1 ? parts[0] : '' : parts.length > 2 ? parts[1] : '');
    if (!id) throw new Error(mode === 'batch' ? 'Choose a parent folder containing participant folders, or switch to Single participant.' : 'Enter a participant ID for loose files.');
    const group = groups.get(id) ?? [];
    if (group.some(item => item.path === entry.path)) throw new Error(`Duplicate file path: ${entry.path}`);
    groups.set(id, [...group, entry]);
  });
  if (entries.length && !groups.size) throw new Error('No participant subfolders found. Choose a parent folder, or switch to One participant.');
  return groups;
}
export function participantMaterials(study: Study, participantId: string): Material[] {
  const explicit = (study.materials ?? []).filter(m => m.participantId === participantId);
  const recordings: Material[] = study.sessions.filter(s => s.participantId === participantId).flatMap(s => s.recordings.filter(r => !explicit.some(m => m.id === r.id)).map(r => ({ id: r.id, participantId, sessionId: s.id, label: r.label, path: r.path || originalFilename(r), kind: r.kind ?? 'video', role: 'primary', src: r.src, fileKey: r.fileKey, duration: r.duration })));
  return [...recordings, ...explicit, ...taskTranscriptMaterials(study, participantId).filter(m => !explicit.some(x => x.id === m.id || x.transcriptSessionId === m.transcriptSessionId && x.recordingId === m.recordingId))];
}
export function demoReferences(study: Study): Material[] {
  return study.participants.flatMap(p => [
    { id: `${p.id}-design`, participantId: p.id, label: 'Final design', path: `${p.id}/final-design.svg`, kind: 'image' as const, role: 'reference' as const, src: sampleRoot+'final-design.svg' },
    { id: `${p.id}-interview-audio`, participantId: p.id, label: 'Post-task interview', path: `${p.id}/interview.wav`, kind: 'audio' as const, role: 'reference' as const, src: sampleRoot+'interview.wav', duration: 12 },
    { id: `${p.id}-interview-text`, participantId: p.id, label: 'Interview transcript', path: `${p.id}/interview.txt`, kind: 'text' as const, role: 'transcript' as const, src: '', text: 'Post-task interview · independent reference\n\nResearcher: What changed in your approach?\nParticipant: I started by comparing the options. Later I checked the constraints before making a choice.\n\nThis interview happened after the task and has its own timeline.' },
  ]);
}
export function upgradeMaterials(study: Study): Study {
  const builtin = ['sample-tasks', 'sample-sessions'].includes(study.id);
  return { ...study,
    participants: study.participants.map((p, i) => ({ ...p, tags: p.tags ?? (builtin ? i < 2 ? ['json', 'config'] : ['visual', 'config'] : []) })),
    materials: (study.materials ?? (builtin ? demoReferences(study) : [])).map(m => builtin && m.transcriptSessionId && !m.recordingId ? { ...m, recordingId: study.sessions.find(s => s.id === m.transcriptSessionId)?.recordings[0]?.id } : m),
    transcripts: study.transcripts.map(t => builtin && !t.recordingId ? { ...t, recordingId: study.sessions.find(s => s.id === t.sessionId)?.recordings[0]?.id } : t),
    evidence: study.evidence.map(e => {
      if(e.recordingIds?.length)return e;
      const rs=study.sessions.find(s=>s.id===study.observations.find(o=>o.id===e.observationId)?.sessionId)?.recordings??[];
      const ids=codedIds(rs,e);
      // Only the bundled examples have a known all-camera default.
      return ids.length?{...e,recordingIds:ids}:builtin&&rs.length?{...e,recordingIds:rs.map(r=>r.id)}:e;
    }),
  };
}
export function codingTargets(recordings: Recording[], ids: string[], start: number, end?: number) {
  if (!ids.length || new Set(ids).size !== ids.length) throw new Error('Select at least one recording to code.');
  return ids.map(id => {
    const recording = recordings.find(r => r.id === id);
    if (!recording) throw new Error('Coding targets must belong to the current task session.');
    const from = start + recording.offset, to = end === undefined ? undefined : end + recording.offset;
    if (from < 0 || (recording.duration !== undefined && (from >= recording.duration || (to !== undefined && to > recording.duration)))) throw new Error(`${recordingLabel(recordings,id)} does not cover this time range. Adjust the target selection or the offset.`);
    return { recordingId: id, start: from, ...(to === undefined ? {} : { end: to }) };
  });
}
export interface ImportItem { participantId: string; id: string; fileKey: string; path: string; label: string; kind: MaterialKind; role: MaterialRole; duration: number; text?: string; context: 'task' | 'independent'; recordingId?: string }
export function assembleImport(study: Study, items: ImportItem[], tags: string[], task: string, condition: string): Study {
  const next = structuredClone(study);
  next.materials ??= [];
  [...new Set(items.map(item => item.participantId))].forEach(participantId => {
    if (!participantId.trim()) throw new Error('Participant IDs cannot be empty.');
    const files = items.filter(item => item.participantId === participantId);
    let person = next.participants.find(p => p.id === participantId);
    if (!person) { person = { id: participantId, name: participantId, group: tags.join(' / ') || 'Ungrouped', tags: [] }; next.participants.push(person); }
    person.tags = [...new Set([...(person.tags ?? []), ...tags])];
    const primary = files.filter(f => f.role === 'primary');
    if (primary.some(f => !['audio', 'video'].includes(f.kind) || !Number.isFinite(f.duration) || f.duration <= 0)) throw new Error(`Enter a valid duration for each primary recording in ${participantId}.`);
    if (files.some(f => f.kind === 'text' && f.role !== 'transcript' || f.kind !== 'text' && f.role === 'transcript')) throw new Error('Text files must use the editable text role.');
    const sessionId = primary.length ? uid('session') : undefined;
    if (sessionId) {
      const duration = Math.max(...primary.map(f => f.duration));
      next.sessions.push({ id: sessionId, participantId, label: task.trim() || 'Task recording', duration, tags: [...tags], recordings: primary.map(f => ({ id: f.id, label: f.label, path: f.path, kind: f.kind as 'video' | 'audio', src: '', fileKey: f.fileKey, duration: f.duration, offset: 0 })) });
      const taskInfo={participantId,task:task.trim()||'Task activity',condition:condition.trim()||tags.join(' / ')||'Unspecified'};
      next.observations.push({ id: uid('observation'), sessionId,...taskInfo,trial:taskNumber(next.observations,taskInfo), start: 0, end: duration, reviewed: false });
    }
    const designs = files.filter(f => ['image', 'pdf'].includes(f.kind) && /^(final|submission|outcome)([_. -]|$)/i.test(f.label));
    const palettes = files.filter(f => f.kind === 'text' && /^((final[-_ ])?palette|colors)\.txt$/i.test(f.label));
    let colors: string[] = [];
    if (sessionId && palettes.length === 1) {
      try { colors = parsePalette(palettes[0].text ?? ''); }
      catch { throw new Error(participantId + ' · ' + palettes[0].label + ' needs six-digit HEX colors or a different filename.'); }
    }
    if (sessionId && (designs.length === 1 || colors.length)) {
      next.observations.find(o => o.sessionId === sessionId)!.outcome = {
        colors, materialId: designs.length === 1 ? designs[0].id : undefined, note: '', evidenceIds: [],
      };
    }
    files.forEach(f => {
      const recordingId = f.recordingId || (f.context !== 'independent' ? matchedTranscriptRecording(f.path, primary) : undefined);
      const sourceSession = recordingId ? next.sessions.find(s => s.participantId === participantId && s.recordings.some(r => r.id === recordingId)) : undefined;
      const source = sourceSession?.recordings.find(r => r.id === recordingId);
      if (recordingId && (!source || f.kind !== 'text')) throw new Error('A transcript must link to a recording from this participant.');
      if (source) validateRecordingCues(parseTimedText(f.text ?? ''), source.duration ?? sourceSession!.duration + source.offset);
      next.materials!.push({ id: f.id, participantId, sessionId: sourceSession?.id ?? sessionId, label: f.label, path: f.path, kind: f.kind, role: f.role, src: '', fileKey: f.fileKey, duration: f.duration || undefined, text: f.text, context: source ? 'task' : f.context, ...(source ? { recordingId, transcriptOrigin: 'uploaded', textMode: 'timed' } : {}) });
    });
  });
  return next;
}

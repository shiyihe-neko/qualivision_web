export type Page = 'compare' | 'workspace' | 'codes' | 'data' | 'analysis' | 'ai' | 'guide';
export type Row = Record<string, string | number | boolean | null>;
export interface Participant { sharedOutcome?: Outcome; id: string; name: string; group: string; tags?: string[] }
export interface Recording { id: string; label: string; src: string; offset: number; kind?: 'video' | 'audio'; fileKey?: string; path?: string; duration?: number }
export interface Session { id: string; participantId: string; label: string; duration: number; recordings: Recording[]; tags?: string[] }
export type MaterialKind = 'video' | 'audio' | 'image' | 'text' | 'pdf' | 'file';
export type MaterialRole = 'primary' | 'reference' | 'transcript';
export interface MaterialAnnotation { codeId?:string; codeVersion?:number; cueId?:string; from?:number; to?:number; id: string; text: string; quote?: string; start?: number; end?: number }
export interface Material { interviewOutcome?:boolean; interview?:boolean; id: string; participantId: string; sessionId?: string; label: string; path: string; kind: MaterialKind; role: MaterialRole; src: string; fileKey?: string; duration?: number; text?: string; context?: 'task' | 'independent'; textMode?: 'timed' | 'static'; transcriptSessionId?: string; recordingId?: string; transcriptOrigin?: 'uploaded' | 'ai'; annotations?: MaterialAnnotation[] }
export interface Outcome {
  colors: string[];
  materialId?: string;
  note: string;
  evidenceIds: string[];
}
export interface Observation { cameraOutcomes?: Record<string,Outcome>; order?: number; outcome?: Outcome; id: string; sessionId: string; participantId: string; task: string; condition: string; trial: number; start: number; end: number; reviewed: boolean }
export interface Code { stream?: string; id: string; label: string; definition: string; color: string; kind: 'point' | 'interval'; parentId?: string; archived: boolean; version: number }
export interface Evidence { id: string; observationId: string; start: number; end?: number; memo: string; recordingIds?: string[]; mediaTimes?: { recordingId: string; start: number; end?: number }[] }
export interface Assignment { id: string; evidenceId: string; codeId: string; codeVersion: number }
export interface Revision { id: string; codeId: string; at: string; reason: string; before: Code | null; after: Code }
export interface Dataset { id: string; name: string; grain: 'participant' | 'observation'; key: string; rows: Row[]; importedAt: string }
export interface Transcript { id: string; sessionId: string; start: number; end: number; text: string; source: 'sample' | 'ai'; recordingId?: string }
export interface SavedView { stream?: string; id: string; name: string; group: string; metric: string; participant: string; task: string; condition: string; weighting: string; codeId: string; datasetId: string; spec: string; query: string; tag?: string; tags?: string[] }
export interface WorkspaceNote {id:string;participantId:string;observationId?:string;recordingIds?:string[];start?:number;end?:number;text:string}
export interface Study {
  workspaceNotes?: WorkspaceNote[];
  assignmentDraft?: import('./assignment').Batch;
  assignmentTemplate?: {tasks:string[]; slots:Record<string,import('./assignment').Slot>};
  schemaVersion: 1; id: string; title: string; subtitle: string; template: 'sessions' | 'tasks';
  participants: Participant[]; sessions: Session[]; observations: Observation[]; codes: Code[];
  evidence: Evidence[]; assignments: Assignment[]; revisions: Revision[]; datasets: Dataset[];
  transcripts: Transcript[]; views: SavedView[]; materials?: Material[];
}
export const uid = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;
export const clock = (value: number) => `${Math.floor(value / 60).toString().padStart(2, '0')}:${Math.floor(value % 60).toString().padStart(2, '0')}`;
export const download = (name: string, content: string, type = 'text/plain') => {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
export function toCsv(rows: Row[]) {
  if (!rows.length) return '';
  const columns = [...new Set(rows.flatMap(Object.keys))];
  const escape = (v: unknown) => `"${String(v ?? '').replaceAll('"', '""')}"`;
  return '\uFEFF' + [columns.map(escape).join(','), ...rows.map(r => columns.map(k => escape(r[k])).join(','))].join('\r\n');
}
export function parseCsv(text: string): Row[] {
  const records: string[][] = []; let row: string[] = [], field = '', quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') { if (quoted && text[i + 1] === '"') { field += '"'; i++; } else if (quoted || !field.length) quoted = !quoted; else throw new Error("Invalid CSV quoting."); }
    else if (c === ',' && !quoted) { row.push(field); field = ''; }
    else if ((c === '\n' || c === '\r') && !quoted) { if (c === '\r' && text[i + 1] === '\n') i++; row.push(field); if (row.some(v => v.trim())) records.push(row); row = []; field = ''; }
    else field += c;
  }
  if (quoted) throw new Error("Unclosed quote in CSV.");
  row.push(field); if (row.some(v => v.trim())) records.push(row);
  if (records.length < 2) throw new Error("CSV needs a header and at least one data row.");
  const headers = records.shift()!.map(v => v.trim());
  if (headers.some(v => !v) || new Set(headers).size !== headers.length) throw new Error("Column names must be nonempty and unique.");
  if (headers.some(v => ['__proto__', 'prototype', 'constructor'].includes(v))) throw new Error("This column name is not supported.");
  return records.map((values, i) => {
    if (values.length !== headers.length) throw new Error(`Row  ${i + 2}  has a different number of columns than the header.`);
    return Object.fromEntries(headers.map((h, n) => {
      const s = values[n].trim();
      // Identifiers stay text, including 001. Only canonical numeric literals become numbers.
      return [h, !s ? null : /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(s) && !/(?:^id$|_id$)/i.test(h) ? Number(s) : s];
    }));
  });
}
export function validateDataset(study: Study, rows: Row[], grain: Dataset['grain'], key: string) {
  const valid = new Set(grain === 'participant' ? study.participants.map(p => p.id) : study.observations.map(o => o.id));
  const seen = new Set<string>(), duplicates: string[] = [], unmatched: string[] = [];
  rows.forEach(row => { const value = String(row[key] ?? ''); if (seen.has(value)) duplicates.push(value); seen.add(value); if (!valid.has(value)) unmatched.push(value || "(empty)"); });
  return { duplicates: [...new Set(duplicates)], unmatched: [...new Set(unmatched)], matched: rows.filter(row => valid.has(String(row[key] ?? ''))).length };
}
export function isStudy(value: unknown): value is Study {
  try {
  if (!value || typeof value !== 'object') return false;
  const s = value as Study;
  if (s.schemaVersion !== 1 || typeof s.id !== 'string' || typeof s.title !== 'string' || typeof s.subtitle !== 'string' || !['sessions', 'tasks'].includes(s.template)) return false;
  if (![s.participants, s.sessions, s.observations, s.codes, s.evidence, s.assignments, s.revisions, s.datasets, s.transcripts, s.views].every(Array.isArray)) return false;
  if (!s.codes.length) return false;
  if (s.assignmentDraft && (!Array.isArray(s.assignmentDraft.sources) || !Array.isArray(s.assignmentDraft.tasks)
    || !s.assignmentDraft.sequences || !s.assignmentDraft.sources.every(f=>typeof f.path==='string' && typeof f.participant==='string' && typeof f.target==='string' && typeof f.id==='string'))) return false;
  if (s.assignmentTemplate && (!Array.isArray(s.assignmentTemplate.tasks)||!s.assignmentTemplate.slots)) return false;
  const unique = (rows: { id: string }[]) => rows.every(r => typeof r?.id === 'string') && new Set(rows.map(r => r.id)).size === rows.length;
  if (![s.participants, s.sessions, s.observations, s.codes, s.evidence, s.assignments, s.datasets].every(unique)) return false;
  if (!s.participants.every(p => typeof p.name === 'string' && typeof p.group === 'string')) return false;
  if (!s.participants.every(p => p.tags === undefined || Array.isArray(p.tags) && p.tags.every(t => typeof t === 'string'))) return false;
  if (s.materials !== undefined && (!Array.isArray(s.materials) || !unique(s.materials) || !s.materials.every(m => m && s.participants.some(p => p.id === m.participantId) && (!m.sessionId || s.sessions.some(x => x.id === m.sessionId && x.participantId === m.participantId)) && ['video', 'audio', 'image', 'text', 'pdf', 'file'].includes(m.kind) && ['primary', 'reference', 'transcript'].includes(m.role) && typeof m.label === 'string' && typeof m.path === 'string' && typeof m.src === 'string' && !m.src.startsWith('blob:') && (m.text === undefined || typeof m.text === 'string')))) return false;
  if (s.materials?.some(m => (m.textMode !== undefined && !['timed', 'static'].includes(m.textMode)) || (m.transcriptSessionId !== undefined && !s.sessions.some(x => x.id === m.transcriptSessionId && x.id === m.sessionId && x.participantId === m.participantId)) || (m.annotations !== undefined && (!Array.isArray(m.annotations) || !unique(m.annotations) || !m.annotations.every(a => typeof a.text === 'string' && (a.quote === undefined || typeof a.quote === 'string') && (a.start === undefined || Number.isFinite(a.start) && a.start >= 0) && (a.end === undefined || a.start !== undefined && Number.isFinite(a.end) && a.end > a.start)))))) return false;
  if (s.materials?.some(m => m.recordingId !== undefined && (m.kind !== 'text' || !s.sessions.some(x => x.id === m.sessionId && x.participantId === m.participantId && x.recordings.some(r => r.id === m.recordingId))))) return false;
  if (s.materials?.some(m=>m.interviewOutcome!==undefined&&(typeof m.interviewOutcome!=='boolean'||(m.interviewOutcome&&(!m.interview||m.kind!=='text'||!!m.recordingId||!!m.transcriptSessionId)))))return false;
  const validShared=(v:Outcome,pid:string)=>Array.isArray(v.colors)&&v.colors.every(c=>/^#[a-f0-9]{6}$/i.test(c))&&typeof v.note==='string'&&Array.isArray(v.evidenceIds)&&!v.evidenceIds.length&&
    (v.materialId===undefined||s.materials?.some(m=>m.id===v.materialId&&m.participantId===pid&&['text','image','pdf'].includes(m.kind)&&!m.recordingId&&!m.transcriptSessionId));
  if (s.participants.some(p=>p.sharedOutcome&&!validShared(p.sharedOutcome,p.id)))return false;
  if (s.observations.some(o=>o.cameraOutcomes&&Object.entries(o.cameraOutcomes).some(([id,v])=>
    !validShared(v,o.participantId)||!s.sessions.some(x=>x.id===o.sessionId&&x.recordings.some(r=>r.id===id)))))return false;
  if (s.materials?.some(m=>m.annotations?.some(a=>a.codeId!==undefined&&!s.codes.some(c=>c.id===a.codeId&&a.codeVersion&&a.codeVersion<=c.version))))return false;
  if(s.workspaceNotes&&(!Array.isArray(s.workspaceNotes)||!unique(s.workspaceNotes)||!s.workspaceNotes.every(n=>{
    if(typeof n.text!=='string'||!s.participants.some(p=>p.id===n.participantId))return false;
    if(n.start===undefined)return !n.observationId&&!n.recordingIds&&n.end===undefined;
    const o=s.observations.find(x=>x.id===n.observationId&&x.participantId===n.participantId);
    const sess=s.sessions.find(x=>x.id===o?.sessionId);
    return !!o&&Number.isFinite(n.start)&&n.start>=o.start&&n.start<=o.end&&(n.end===undefined||Number.isFinite(n.end)&&n.end>n.start&&n.end<=o.end)&&
      !!n.recordingIds?.length&&n.recordingIds.every(id=>sess?.recordings.some(r=>r.id===id));
  })))return false;
  if (!s.observations.every(o => {
    const result = o.outcome;
    if (result === undefined) return true;
    return typeof result.note === 'string' && Array.isArray(result.colors)
      && result.colors.every(c => typeof c === 'string' && /^#[a-f0-9]{6}$/i.test(c))
      && (result.materialId === undefined || s.materials?.some(m => m.id === result.materialId
        && m.participantId === o.participantId && ['image','pdf','text'].includes(m.kind)))
      && Array.isArray(result.evidenceIds) && new Set(result.evidenceIds).size === result.evidenceIds.length
      && result.evidenceIds.every(id => s.evidence.some(e => e.id === id && e.observationId === o.id));
  })) return false;
  if (!s.codes.every(code => {
    if (code.stream !== undefined && (typeof code.stream !== 'string' || !code.stream.trim())) return false;
    if (code.parentId && (code.stream ?? 'General') !== (s.codes.find(c => c.id === code.parentId)?.stream ?? 'General')) return false;
    const seen = new Set<string>([code.id]); let parent = code.parentId;
    while (parent) { if (seen.has(parent)) return false; seen.add(parent); parent = s.codes.find(c => c.id === parent)?.parentId; }
    return true;
  })) return false;
  if (s.observations.some(a => s.observations.some(b => a.id !== b.id && a.sessionId === b.sessionId && a.start < b.end && a.end > b.start))) return false;
  if (!s.revisions.every(r => r && typeof r.id === 'string' && typeof r.reason === 'string' && typeof r.at === 'string' && r.after && typeof r.after.label === 'string' && typeof r.after.version === 'number' && (!r.before || typeof r.before.label === 'string'))) return false;
  if (!s.transcripts.every(t => t && typeof t.text === 'string' && s.sessions.some(x => x.id === t.sessionId && t.start >= 0 && t.end > t.start && (t.recordingId ? x.recordings.some(r => r.id === t.recordingId && t.end <= (r.duration ?? x.duration + r.offset)) : t.end <= x.duration)))) return false;
  if (!s.views.every(v => v && typeof v.name === 'string' && typeof v.spec === 'string' && typeof v.query === 'string' && (v.tags === undefined || Array.isArray(v.tags) && v.tags.every(t => typeof t === 'string')))) return false;
  return s.sessions.every(x => s.participants.some(p => p.id === x.participantId) && Number.isFinite(x.duration) && (x.duration > 0 || (x.duration===0 && x.recordings.length===0)) && Array.isArray(x.recordings) && x.recordings.every(r => Number.isFinite(r.offset) && typeof r.src === 'string' && !r.src.startsWith('blob:')))
    && s.observations.every(o => typeof o.reviewed === 'boolean' && (o.order===undefined || (Number.isInteger(o.order)&&o.order>0)) && typeof o.task === 'string' && typeof o.condition === 'string' && Number.isInteger(o.trial) && o.trial > 0 && s.sessions.some(x => x.id === o.sessionId && x.participantId === o.participantId && o.end <= x.duration) && Number.isFinite(o.start) && Number.isFinite(o.end) && o.start >= 0 && (o.end > o.start || (o.start===0 && o.end===0 && !o.reviewed && s.sessions.some(x=>x.id===o.sessionId && x.duration===0))))
    && s.codes.every(c => ['point', 'interval'].includes(c.kind) && typeof c.label === 'string' && Number.isInteger(c.version) && c.version > 0 && (!c.parentId || s.codes.some(p => p.id === c.parentId && p.id !== c.id)))
    && s.evidence.every(e => typeof e.memo === 'string' && s.observations.some(o => o.id === e.observationId && e.start >= o.start && e.start < o.end && (e.end === undefined || e.end <= o.end) && (e.recordingIds === undefined || Array.isArray(e.recordingIds) && e.recordingIds.length > 0 && new Set(e.recordingIds).size === e.recordingIds.length && e.recordingIds.every(id => s.sessions.find(x => x.id === o.sessionId)?.recordings.some(r => r.id === id)))) && Number.isFinite(e.start) && (e.end === undefined || Number.isFinite(e.end) && e.end > e.start))
    && s.assignments.every(a => s.evidence.some(e => e.id === a.evidenceId && s.codes.some(c => c.id === a.codeId && c.kind === (e.end === undefined ? 'point' : 'interval') && a.codeVersion > 0 && a.codeVersion <= c.version)))
    && s.datasets.every(d => typeof d.name === 'string' && typeof d.key === 'string' && ['participant', 'observation'].includes(d.grain) && Array.isArray(d.rows) && d.rows.every(row => row && Object.values(row).every(v => v === null || ['number', 'string', 'boolean'].includes(typeof v))) && validateDataset(s, d.rows, d.grain, d.key).duplicates.length === 0 && validateDataset(s, d.rows, d.grain, d.key).unmatched.length === 0);
  } catch { return false; }
}

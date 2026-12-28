import React, { useRef, useState } from 'react';
import { AlertCircle, Check, File, FileAudio, FileImage, FileText, FolderOpen, HardDrive, Loader2, Tag, Video, X } from 'lucide-react';
import { ImportItem, assembleImport, materialKind, parseTags, participantFolders, suggestedRole } from './materials';
import { MaterialRole, Study, uid } from './model';
import { mediaDuration, storeFiles } from './fileStore';
import { matchedTranscriptRecording } from './recordingTranscripts';

interface StagedFile extends Omit<ImportItem, 'participantId'> { file: File }
export default function ParticipantImport({ study, setStudy, close, notify, openParticipant }: { study: Study; setStudy: React.Dispatch<React.SetStateAction<Study>>; close: () => void; notify: (s: string) => void; openParticipant: (id: string, observationId?: string) => void }) {
  const folder = useRef<HTMLInputElement>(null), loose = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<'batch' | 'single'>('batch'), [files, setFiles] = useState<StagedFile[]>([]);
  const [id, setId] = useState(''), [tags, setTags] = useState(''), [task, setTask] = useState(''), [condition, setCondition] = useState('');
  const [busy, setBusy] = useState(false), [progress, setProgress] = useState(''), [error, setError] = useState('');
  let groupingError = '';
  let grouped = new Map<string, { path: string; name: string }[]>();
  try { grouped = participantFolders(files.map(f => ({ path: f.path, name: f.label })), mode, mode === 'single' ? id : ''); } catch (e) { groupingError = e instanceof Error ? e.message : 'Check the folder structure.'; }
  const items: ImportItem[] = [...grouped].flatMap(([participantId, entries]) => entries.map(entry => ({ ...files.find(f => f.path === entry.path)!, participantId })));
  const invalidMedia = items.some(f => f.role === 'primary' && (!Number.isFinite(f.duration) || f.duration <= 0));
  const read = async (list: FileList | null, isFolder: boolean) => {
    if (!list?.length) return;
    setBusy(true); setError('');
    const selected = Array.from(list).filter(f => !(f.webkitRelativePath || f.name).split('/').some(p => p.startsWith('.') || p === '__MACOSX'));
    if (!isFolder) setMode('single');
    try {
      const result: StagedFile[] = [];
      for (let i = 0; i < selected.length; i++) {
        const file = selected[i]; setProgress(`Reading ${i + 1} / ${selected.length}: ${file.name}`);
        const kind = materialKind(file.name), path = file.webkitRelativePath || file.name;
        if (kind === 'text' && file.size > 2 * 1024 * 1024) throw new Error(`${file.name}: text files must be smaller than 2 MB.`);
        result.push({ id: uid('material'), fileKey: uid('file'), path, label: file.name, kind, role: suggestedRole(file.name, kind), context: /interview|debrief|post[-_ ]?task/i.test(file.name) ? 'independent' : 'task', duration: ['audio', 'video'].includes(kind) ? await mediaDuration(file) : 0, text: kind === 'text' ? await file.text() : undefined, file });
      }
      // A single audio recording is a valid primary source, even if its name says interview.
      let groups = new Map<string, StagedFile[]>();
      for (const f of result) { const parts = f.path.split('/'); const person = mode === 'batch' && isFolder ? parts[1] ?? parts[0] : '__single'; groups.set(person, [...(groups.get(person) ?? []), f]); }
      for (const entries of groups.values()) { const media = entries.filter(f => ['audio', 'video'].includes(f.kind)); if (!entries.some(f => f.role === 'primary') && media.length === 1 && media[0].kind === 'audio') media[0].role = 'primary'; for (const f of entries.filter(f => f.kind === 'text' && f.context !== 'independent')) f.recordingId = matchedTranscriptRecording(f.path, entries.filter(r => r.role === 'primary')); }
      setFiles(result);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not read the selected files.'); }
    finally { setBusy(false); setProgress(''); }
  };
  const update = (fileId: string, changes: Partial<StagedFile>) => setFiles(previous => previous.map(f => f.id === fileId ? { ...f, ...changes } : f));
  const commit = async () => {
    setBusy(true); setError(''); setProgress('Saving files in this browser…');
    try {
      const next = assembleImport(study, items, parseTags(tags), task, condition);
      await storeFiles(files.filter(f => items.some(item => item.id === f.id)).map(f => ({ key: f.fileKey, file: f.file })));
      setStudy(next); close(); notify(`Imported ${grouped.size} participant folders. Files are stored locally, not uploaded to a server.`);
      const active = items.find(i => i.role === 'primary'); if (active) openParticipant(active.participantId, next.observations.filter(o => o.participantId === active.participantId).at(-1)?.id);
    } catch (e) { setError(e instanceof Error ? e.message : 'Import failed. No project records were changed.'); }
    finally { setBusy(false); setProgress(''); }
  };
  return <div className="qv-modal-backdrop"><section className="qv-modal qv-import-modal" role="dialog" aria-modal="true" aria-label="Import participant folders">
    <button className="qv-modal-close" aria-label="Close importer" disabled={busy} onClick={close}><X size={20}/></button>
    <h2>Import participants</h2>
    <div className="qv-import-mode"><label><input type="radio" checked={mode === 'batch'} disabled={busy} onChange={() => setMode('batch')}/>Batch folder <small>Batch / P01 / video1.mp4</small></label><label><input type="radio" checked={mode === 'single'} disabled={busy} onChange={() => setMode('single')}/>One participant <small>P01 / video1.mp4</small></label></div>
    <div className="qv-import-pick"><button className="qv-button qv-primary" disabled={busy} onClick={() => folder.current?.click()}><FolderOpen size={16}/>{files.length ? 'Choose another folder' : 'Choose folder'}</button><button className="qv-button" disabled={busy} onClick={() => loose.current?.click()}>Select individual files instead</button><span><HardDrive size={13}/>Local storage · no cloud upload</span></div>
    <input hidden multiple type="file" ref={folder} {...{ webkitdirectory: '', directory: '' }} onChange={e => { void read(e.target.files, true); e.target.value = ''; }}/>
    <input hidden multiple type="file" ref={loose} onChange={e => { void read(e.target.files, false); e.target.value = ''; }}/>
    {mode === 'single' && <label className="qv-field">Participant ID override <small>Optional for a folder; required for individual files.</small><input value={id} disabled={busy} onChange={e => setId(e.target.value)} placeholder="P01"/></label>}
    <div className="qv-form-row"><label className="qv-field">Batch participant tags<input aria-label="Batch participant tags" value={tags} disabled={busy} onChange={e => setTags(e.target.value)} placeholder="Group tags"/><small>Added to every participant in this import.</small></label><label className="qv-field">Task / session label <small>Optional</small><input value={task} disabled={busy} onChange={e => setTask(e.target.value)} placeholder="Design task"/></label><label className="qv-field">Condition <small>Optional</small><input value={condition} disabled={busy} onChange={e => setCondition(e.target.value)} placeholder="Tool or condition"/></label></div>
    {!!files.length && <div className="qv-import-review"><div className="qv-panel-heading"><strong>Review {grouped.size} participants · {files.length} files</strong><span className="qv-subtle">Existing participant IDs gain a new session; coding is kept.</span></div>{[...grouped].map(([participantId, entries]) => <article key={participantId}><h3><FolderOpen size={16}/>{participantId}<span>{study.participants.some(p => p.id === participantId) ? 'Existing participant' : 'New participant'}</span>{parseTags(tags).map(tag => <small className="qv-tag" key={tag}>{tag}</small>)}</h3>{entries.map(entry => { const f = files.find(x => x.path === entry.path)!; const Icon = f.kind === 'video' ? Video : f.kind === 'audio' ? FileAudio : f.kind === 'text' ? FileText : f.kind === 'image' ? FileImage : File; return <div className="qv-import-file" key={f.id}><Icon size={16}/><span title={f.path}>{f.label}<small>{f.kind} · {(f.file.size / 1024).toFixed(0)} KB</small></span><select aria-label={`Role for ${f.path}`} disabled={busy} value={f.role} onChange={e => update(f.id, { role: e.target.value as MaterialRole })}>{['video', 'audio'].includes(f.kind) ? <><option value="primary">Task recording · shared clock</option><option value="reference">Reference · independent clock</option></> : f.kind === 'text' ? <option value="transcript">Editable text</option> : <option value="reference">Reference material</option>}</select>{['video', 'audio'].includes(f.kind) && <label>seconds<input aria-label={`Duration for ${f.path}`} disabled={busy} type="number" min="0" step="0.1" value={Number(f.duration.toFixed(2))} onChange={e => update(f.id, { duration: Number(e.target.value) })}/></label>}{f.kind === 'text' && <select aria-label={`Transcript source for ${f.path}`} disabled={busy} value={f.recordingId ?? ''} onChange={e => update(f.id, { recordingId: e.target.value || undefined, context: e.target.value ? 'task' : 'independent' })}><option value="">Supplementary / unlinked text</option>{files.filter(r => entries.some(e => e.path === r.path) && r.role === 'primary').map(r => <option key={r.id} value={r.id}>Transcript of {r.label}</option>)}{study.sessions.filter(s => s.participantId === participantId).flatMap(s => s.recordings.map(r => <option key={r.id} value={r.id}>Existing: {s.label} / {r.label}</option>))}</select>}</div>; })}</article>)}</div>}
    {(error || groupingError || invalidMedia) && <div className="qv-error" role="alert"><AlertCircle size={15}/>{error || groupingError || 'A task recording has no readable duration. Enter its duration or change its role.'}</div>}
    <details className="qv-details"><summary>File naming</summary>
      <p>Use one folder per participant and one task per batch. Pair screen.mp4 with screen.srt or screen.vtt. Include final.png or final.pdf for a submission, and palette.txt for space- or comma-separated HEX colors.</p>
    </details>
    <div className="qv-import-footer"><span>{busy ? <><Loader2 size={15} className="qv-spin"/>{progress}</> : <><Tag size={14}/>{parseTags(tags).length} batch tags · {grouped.size} participants</>}</span><button className="qv-button qv-primary" disabled={busy || !items.length || !!groupingError || invalidMedia} onClick={() => void commit()}><Check size={15}/>{busy ? 'Working…' : 'Import participants'}</button></div>
  </section></div>;
}

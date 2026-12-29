import { Material, Study, uid } from './model';

export interface TextCue { id: string; start: number; end: number; text: string }
function seconds(value: string) {
  const parts = value.replace(',', '.').split(':').map(Number);
  if (parts.length < 2 || parts.length > 3 || parts.some(n => !Number.isFinite(n) || n < 0) || parts.at(-1)! >= 60 || parts.length === 3 && parts[1] >= 60) return NaN;
  return parts.reduce((sum, n) => sum * 60 + n, 0);
}
function subtitleBlocks(text:string){
  const cues:(TextCue&{from:number;to:number})[]=[];
  const pattern=/^\uFEFF?[ \t]*((?:\d{1,3}:)?\d{1,3}:\d{2}(?:[.,]\d{1,3})?)[ \t]*-->[ \t]*((?:\d{1,3}:)?\d{1,3}:\d{2}(?:[.,]\d{1,3})?)(?:[ \t].*)?\r?\n/gm;
  const boundary=/\r?\n[ \t]*\r?\n|\r?\n?$/g;
  let match:RegExpExecArray|null;
  while((match=pattern.exec(text))){
    const start=seconds(match[1]),end=seconds(match[2]);
    if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)continue;
    const from=pattern.lastIndex;
    boundary.lastIndex=from;
    const to=boundary.exec(text)?.index??text.length;
    pattern.lastIndex=to;
    cues.push({id:'cue-'+cues.length,start,end,from,to,text:text.slice(from,to).replaceAll('\r','')});
  }
  return cues;
}
export function parseTimedText(text: string): TextCue[] {
  return subtitleBlocks(text).map(({from,to,...cue})=>cue).sort((a,b)=>a.start-b.start);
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
// Plain transcripts keep document-relative character offsets even when they have time labels.
const stamp='((?:\\d{1,3}:)?\\d{1,3}:\\d{2}(?:[.,]\\d{1,3})?)';
const prefix=new RegExp('^\\s*(?:\\[\\s*|\\(\\s*)?'+stamp+'(?:\\s*(?:-->|[-–—])\\s*'+stamp+')?(?:\\s*[\\]\\)]\\s*|\\s*[:：]\\s*|\\s+|$)');
function lineTime(text:string){
  const match=prefix.exec(text);
  if(!match)return;
  const start=seconds(match[1]),end=match[2]?seconds(match[2]):undefined;
  if(!Number.isFinite(start)||end!==undefined&&!(end>start))return;
  return {start,end,length:match[0].length};
}
export function hasTranscriptTimes(text:string){
  return !!(text.includes('-->')&&parseTimedText(text).length)||text.split(/\r?\n/).some(line=>lineTime(line));
}
export function isTaskScript(m:Material){
  return m.kind==='text'&&(!!m.recordingId||!!m.transcriptSessionId||m.materialRole==='transcript'&&m.scope==='task');
}
export type Passage={id:string;text:string;offset:number;start?:number;end?:number;cueId?:string;manual?:boolean};
// Timestamps are already in task seconds, including the recording offset.
// Seeking backwards must also resolve gaps and overlapping passages.
export function passageAtTime(lines:Passage[],time:number){
  return lines.reduce<Passage|undefined>((active,line)=>
    line.start!==undefined&&line.end!==undefined&&line.start<=time&&time<line.end&&
    (!active||line.start>=active.start!)?line:active,undefined);
}
export function readerPassages(study:Study,m:Material):Passage[]{
  const cues=materialCues(study,m);
  if(cues.length)return cues.map(c=>({...c,cueId:c.id,offset:0}));
  const session=study.sessions.find(s=>s.id===m.sessionId);
  const recording=session?.recordings.find(r=>r.id===m.recordingId);
  const shift=recording?.offset??0;
  const limit=recording?.duration!==undefined?recording.duration-shift:session?.duration;
  const rows:Passage[]=[];
  const anchors=new Map(isTaskScript(m)?m.passageTimes?.map(t=>[t.offset,t.seconds]):[]);
  let pending:ReturnType<typeof lineTime>,last:Passage|undefined;
  for(const match of (m.text??'').matchAll(/[^\r\n]+/g)){
    const raw=match[0];
    if(!raw.trim())continue;
    const mark=isTaskScript(m)?lineTime(raw):undefined;
    const manual=anchors.get(match.index!);
    const next=mark??pending??(manual===undefined?undefined:{start:manual,end:undefined});
    const text=raw.slice(mark?.length??0);
    if(mark&&!text.trim()){pending=mark;continue}
    const stamped=manual!==undefined&&!mark&&!pending;
    pending=undefined;
    const offset=match.index!+(mark?.length??0);
    const row:Passage={id:'p-'+rows.length,text,offset};
    if(stamped)row.manual=true;
    if(next){
      const start=next.start-shift;
      if(last&&last.end===undefined&&start>last.start!)last.end=start;
      row.start=start;
      row.end=next.end===undefined?undefined:next.end-shift;
      last=row;
    }
    rows.push(row);
  }
  for(const row of rows)if(row.start!==undefined&&row.end===undefined)
    row.end=limit!==undefined&&limit>row.start?limit:row.start+1;
  return rows;
}
export function followsTaskClock(m:Material,sessionId:string){
  if(m.kind!=='text'||m.sessionId!==sessionId)return false;
  if(isTaskScript(m)&&m.passageTimes?.length)return true;
  // Earlier importers marked all task TXT files as independent, including timed scripts.
  if(isTaskScript(m)&&!m.transcriptSessionId&&hasTranscriptTimes(m.text??'')&&
    (m.scope==='task'||!/\.(srt|vtt)$/i.test(m.path)))return true;
  return m.context!=='independent'&&(m.textMode??(m.transcriptSessionId||parseTimedText(m.text??'').length?'timed':'static'))==='timed';
}

// Anchor a plain passage without inserting characters into the script or moving quotes.
export function setPassageTime(study:Study,m:Material,line:Passage,time?:number):Study{
  const session=study.sessions.find(s=>s.id===m.sessionId);
  if(!session||!isTaskScript(m)||line.cueId)throw Error('Choose a task transcript.');
  const rows=readerPassages(study,m);
  const index=rows.findIndex(r=>r.offset===line.offset&&r.text===line.text);
  if(index<0||rows[index].start!==undefined&&!rows[index].manual)throw Error('This passage has changed. Select it again.');
  const passageTimes=(m.passageTimes??[]).filter(t=>t.offset!==line.offset);
  if(time!==undefined){
    const recording=session.recordings.find(r=>r.id===m.recordingId);
    const seconds=time+(recording?.offset??0);
    if(!Number.isFinite(seconds)||seconds<0||seconds>=(recording?.duration??session.duration+(recording?.offset??0)))
      throw Error('Choose a time within the recording.');
    const previous=rows.slice(0,index).reverse().find(r=>r.start!==undefined);
    const next=rows.slice(index+1).find(r=>r.start!==undefined);
    if(previous&&time<=previous.start!||next&&time>=next.start!)
      throw Error('Choose a time between the surrounding timestamps.');
    passageTimes.push({offset:line.offset,seconds});
  }
  const timed=!!passageTimes.length||hasTranscriptTimes(m.text??'');
  const updated:Material={...m,passageTimes:passageTimes.length?passageTimes:undefined,
    textMode:timed?'timed':'static',context:timed||m.recordingId?'task':'independent'};
  // A new start also changes the end of the preceding passage. Keep independent
  // excerpt times and explicit clip links when updating the inherited bounds.
  const after=readerPassages(study,updated);
  const annotations=m.annotations?.map(a=>{
    if(a.customTime||a.cueId||a.from===undefined)return a;
    const i=rows.findIndex(r=>a.from!>=r.offset&&a.from!<r.offset+r.text.length);
    if(i<0||rows[i].start===after[i].start&&rows[i].end===after[i].end)return a;
    const {start,end}=after[i];
    return {...a,start:start===undefined?undefined:Math.max(0,start),end};
  });
  return patchMaterial(study,m,{...updated,annotations});
}

// Update exactly one passage. Keep subtitle headers, cue settings, original line endings
// and the file in the local file store intact.
export function editPassage(study:Study,material:Material,line:Passage,value:string):Study{
  const m=study.materials?.find(t=>t.id===material.id)??material;
  if(value===line.text)return study;
  if(line.start!==undefined&&!value.trim())throw Error('Keep text after each timestamp.');
  if(line.cueId&&/\n\s*\n/.test(value))throw Error('Keep text in each subtitle and use single line breaks.');
  let next=study;
  if(m.transcriptSessionId){
    const cue=study.transcripts.find(t=>t.id===line.cueId&&t.sessionId===m.transcriptSessionId&&t.recordingId===m.recordingId);
    if(!cue||cue.text!==line.text)throw Error('This segment has changed. Select it again.');
    next={...study,transcripts:study.transcripts.map(t=>t===cue?{...t,text:value}:t)};
  }else{
    const raw=m.text??'';
    let from=line.offset,old=line.text,insert=value;
    if(line.cueId){
      const block=subtitleBlocks(raw).find(c=>c.id===line.cueId);
      if(!block||block.text!==line.text)throw Error('This subtitle has changed. Select it again.');
      from=block.from;
      old=raw.slice(from,block.to);
      insert=raw.includes('\r\n')?value.replaceAll('\n','\r\n'):value;
    }
    if(from<0||raw.slice(from,from+old.length)!==old)throw Error('This passage has changed. Select it again.');
    const text=raw.slice(0,from)+insert+raw.slice(from+old.length);
    if(!text.trim())throw Error('Keep at least one passage in this source.');
    const passageTimes=m.passageTimes?.flatMap(t=>{
      if(t.offset===from&&lineTime(value))return [];
      return [t.offset>from?{...t,offset:t.offset+insert.length-old.length}:t];
    });
    const timed=isTaskScript(m)&&(passageTimes?.length||hasTranscriptTimes(text));
    next=patchMaterial(study,m,{text,passageTimes,...(timed?{context:'task',textMode:'timed'}:{})});
  }
  if(!m.annotations?.length)return next;
  // Locate the changed span, moving later anchors and keeping clip links on corrections.
  let left=0,right=0;
  while(left<line.text.length&&line.text[left]===value[left])left++;
  while(right<Math.min(line.text.length,value.length)-left&&line.text.at(-1-right)===value.at(-1-right))right++;
  const start=line.offset+left,end=line.offset+line.text.length-right,delta=value.length-line.text.length;
  const annotations=m.annotations.map(a=>{
    if(a.cueId!==line.cueId||a.from===undefined||a.to===undefined||a.to<=start)return a;
    if(a.from>=end)return {...a,from:a.from+delta,to:a.to+delta};
    // Separate corrections on both sides can span an unchanged coded phrase.
    if(a.quote&&start<a.from&&end>a.to){
      const at=value.indexOf(a.quote);
      if(at<0||at!==value.lastIndexOf(a.quote))throw Error('Edit one side of the coded phrase at a time to preserve its location.');
      const from=line.offset+at;
      return {...a,from,to:from+a.quote.length};
    }
    const from=Math.min(a.from,start),to=Math.max(end,a.to)+delta;
    const quote=value.slice(from-line.offset,to-line.offset);
    if(!quote.trim())throw Error('This passage is coded. Remove its annotation before deleting it.');
    return {...a,from,to,quote};
  });
  return patchMaterial(next,m,{annotations});
}

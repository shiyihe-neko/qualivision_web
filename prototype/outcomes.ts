import {measureValueKey} from './identityRegistry';
import { Code, Observation, Outcome, Study } from './model';

import {streamKey} from './codeGroups';
export const streamOf = streamKey;
export const streamsOf = (s: Study) => [...new Set(s.codes.filter(c=>!c.textOnly).map(streamOf))];
export const emptyOutcome = (): Outcome => ({ colors: [], evidenceIds: [], note: '' });
// Compatibility for an older importer-generated caption. Keep the stored
// provenance and all other (including user-authored) notes unchanged.
export function outcomeDisplayNote(value?:Outcome){
  const imported='Original submitted colors and PNG. Metrics are imported unchanged from Scientific_Result_all.csv.';
  return value?.materialId&&value.note===imported?'':value?.note??'';
}
export function parsePalette(input: string) {
  const colors = input.split(/[\s,;]+/).filter(Boolean);
  if (colors.some(c => !/^#?[\da-f]{6}$/i.test(c))) throw new Error('Use six-digit HEX values, e.g. #3468AB.');
  return colors.map(c => '#' + c.replace('#','').toUpperCase());
}
export function setOutcome(s: Study, id: string, change: (outcome: Outcome) => Outcome): Study {
  return { ...s, observations: s.observations.map(o => o.id === id ? { ...o, outcome: change(o.outcome ?? emptyOutcome()) } : o) };
}
export function toggleLink(s: Study, id: string, evidenceId: string) {
  if (!s.evidence.some(e => e.id === evidenceId && e.observationId === id)) throw new Error('Clip belongs to another observation.');
  return setOutcome(s, id, o => ({ ...o, evidenceIds: o.evidenceIds.includes(evidenceId)
    ? o.evidenceIds.filter(k => k !== evidenceId) : [...o.evidenceIds, evidenceId] }));
}
export function removeEvidence(s: Study, id: string): Study {
  const unlink=(value:Outcome)=>value.evidenceIds.includes(id)?{...value,evidenceIds:value.evidenceIds.filter(k=>k!==id)}:value;
  return { ...s, observations:s.observations.map(o=>{
    if(!Object.values(o.cameraOutcomes??{}).some(v=>v.evidenceIds.includes(id))&&!o.outcome?.evidenceIds.includes(id)&&!o.additionalSubmissions?.some(x=>x.value.evidenceIds.includes(id)))return o;
    return {...o,outcome:o.outcome&&unlink(o.outcome),
      cameraOutcomes:o.cameraOutcomes&&Object.fromEntries(Object.entries(o.cameraOutcomes).map(([k,v])=>[k,unlink(v)])),
      additionalSubmissions:o.additionalSubmissions?.map(x=>({...x,value:unlink(x.value)}))};
  }),
    evidence: s.evidence.filter(e => e.id !== id), assignments: s.assignments.filter(a => a.evidenceId !== id) };
}
const rgbChannels=(color:string)=>[1,3,5].map(i=>parseInt(color.slice(i,i+2),16));
export function relativeLuminance(color:string){
  return rgbChannels(color).map(v => v / 255)
    .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
    .reduce((sum,v,i) => sum + v * [.2126,.7152,.0722][i], 0);
}
export function paletteMetrics(colors: string[]) {
  if (!colors.length) return {};
  const rgb = colors.map(rgbChannels);
  const luminances = colors.map(relativeLuminance);
  const distances = rgb.flatMap((c,i) => rgb.slice(i+1).map(d => Math.hypot(...c.map((v,j) => v-d[j]))));
  return {
    'Min contrast': +(1.05 / (Math.max(...luminances) + .05)).toFixed(2),
    ...(distances.length ? { 'Min RGB gap': +Math.min(...distances).toFixed(1) } : {}),
  };
}
export function measures(s: Study, o: Observation,stable=false) {
  const values: Record<string, number> = {};
  for (const d of s.datasets) {
    const row = d.rows.find(r => String(r[d.key]) === (d.grain === 'participant' ? o.participantId : o.id));
    for (const [key,value] of Object.entries(row ?? {}))
      if (key !== d.key && typeof value === 'number') values[stable?measureValueKey(d,key):d.name + ' · ' + key] = value;
  }
  return values;
}

// Duration is task metadata, independent of selectable outcome measures.
export function compactDuration(seconds:number){
  if(!Number.isFinite(seconds)||seconds<=0)return '—';
  const rounded=Math.round(seconds);
  const parts=[Math.floor(rounded/3600),Math.floor(rounded/60)%60,rounded%60];
  return seconds<1?'<1s':parts.map((value,i)=>value?value+['h','m','s'][i]:'').filter(Boolean).join(' ');
}

export function taskDuration({start,end}: Pick<Observation,'start'|'end'>) {
  const seconds=end-start;
  if(!Number.isFinite(seconds)||seconds<=0)return;
  const label=compactDuration(seconds);
  return {label,description:'Task duration · '+(seconds<0.01?'<0.01':+seconds.toFixed(2))+' s'};
}

// Match the exact code on any clip in the task, even without an explicit outcome link.
export function taskIdsByClipCode(study:Study) {
  const tasks=new Set(study.observations.map(o=>o.id));
  const taskForClip=new Map(study.evidence.map(e=>[e.id,e.observationId]));
  const byCode=new Map<string,Set<string>>();
  for(const {evidenceId,codeId} of study.assignments){
    const id=taskForClip.get(evidenceId);
    if(!id||!tasks.has(id))continue;
    if(!byCode.has(codeId))byCode.set(codeId,new Set());
    byCode.get(codeId)!.add(id);
  }
  return byCode;
}

export type ClipMatchMode='any'|'all'|'same';
// Keep clip identities for playback. Repeated runs of the same task never share codes.
export function matchingOutcomeClips(study:Study,codeIds:string[],mode:ClipMatchMode){
  const selected=new Set(codeIds);
  if(!selected.size)return undefined;
  const codesByClip=new Map<string,Set<string>>();
  for(const {codeId,evidenceId} of study.assignments){
    if(!selected.has(codeId))continue;
    if(!codesByClip.has(evidenceId))codesByClip.set(evidenceId,new Set());
    codesByClip.get(evidenceId)!.add(codeId);
  }
  const clips=new Map<string,Set<string>>(),coverage=new Map<string,Set<string>>();
  for(const {id,observationId:run} of study.evidence){
    const codes=codesByClip.get(id);
    if(!codes||mode==='same'&&codes.size!==selected.size)continue;
    if(!clips.has(run))clips.set(run,new Set());
    clips.get(run)!.add(id);
    if(mode==='all'){
      if(!coverage.has(run))coverage.set(run,new Set());
      for(const code of codes)coverage.get(run)!.add(code);
    }
  }
  for(const [run,codes] of coverage)if(codes.size<selected.size)clips.delete(run);
  return clips;
}

// For an "all" filter, an additional code must occur within an already matching run or clip.
export function clipCodeRunCounts(study:Study,scope:Observation[],mode:ClipMatchMode,matches?:Map<string,Set<string>>){
  const eligible=new Set(scope.map(o=>o.id));
  const runsByClip=new Map<string,string>();
  for(const e of study.evidence){
    if(!eligible.has(e.observationId))continue;
    if(matches&&mode==='all'&&!matches.has(e.observationId))continue;
    if(matches&&mode==='same'&&!matches.get(e.observationId)?.has(e.id))continue;
    runsByClip.set(e.id,e.observationId);
  }
  const runs=new Map<string,Set<string>>();
  for(const a of study.assignments){
    const run=runsByClip.get(a.evidenceId);
    if(!run)continue;
    if(!runs.has(a.codeId))runs.set(a.codeId,new Set());
    runs.get(a.codeId)!.add(run);
  }
  return new Map(Array.from(runs,([id,values])=>[id,values.size]));
}

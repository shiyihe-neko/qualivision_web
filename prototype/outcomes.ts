import { Code, Observation, Outcome, Study } from './model';

import {streamKey} from './codeGroups';
export const streamOf = streamKey;
export const streamsOf = (s: Study) => [...new Set(s.codes.filter(c=>!c.textOnly).map(streamOf))];
export const emptyOutcome = (): Outcome => ({ colors: [], evidenceIds: [], note: '' });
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
export function paletteMetrics(colors: string[]) {
  if (!colors.length) return {};
  const rgb = colors.map(c => [1,3,5].map(i => parseInt(c.slice(i,i+2),16)));
  const luminances = rgb.map(values => values.map(v => v / 255)
    .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
    .reduce((sum,v,i) => sum + v * [.2126,.7152,.0722][i], 0));
  const distances = rgb.flatMap((c,i) => rgb.slice(i+1).map(d => Math.hypot(...c.map((v,j) => v-d[j]))));
  return {
    'Min contrast': +(1.05 / (Math.max(...luminances) + .05)).toFixed(2),
    ...(distances.length ? { 'Min RGB gap': +Math.min(...distances).toFixed(1) } : {}),
  };
}
export function measures(s: Study, o: Observation) {
  const values: Record<string, number> = { ...paletteMetrics(o.outcome?.colors ?? []), ...(o.end>o.start ? {'Time (s)': +(o.end-o.start).toFixed(2)}:{}) };
  for (const d of s.datasets) {
    const row = d.rows.find(r => String(r[d.key]) === (d.grain === 'participant' ? o.participantId : o.id));
    for (const [key,value] of Object.entries(row ?? {}))
      if (key !== d.key && typeof value === 'number') values[d.name + ' · ' + key] = value;
  }
  return values;
}

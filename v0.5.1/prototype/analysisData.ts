import { Study, Row, Dataset } from './model';
import {streamOf,paletteMetrics} from './outcomes';
import { matchesTags } from './materials';

export interface Filters { stream?:string; participant: string; task: string; condition: string; tag?: string; tags?: string[] }
export function descendantIds(study: Study, id: string): Set<string> {
  const result = new Set<string>([id]);
  const visit = (parent: string) => study.codes.filter(c => c.parentId === parent && !result.has(c.id)).forEach(c => { result.add(c.id); visit(c.id); });
  visit(id); return result;
}
export function unionDuration(intervals: [number, number][]) {
  let total = 0, until = -Infinity;
  for (const [start, end] of [...intervals].sort((a, b) => a[0] - b[0])) { total += Math.max(0, end - Math.max(start, until)); until = Math.max(until, end); }
  return total;
}
export function observationRows(study: Study, filters: Filters, codeId: string, datasetId: string): Row[] {
  const ids = codeId === 'all' ? new Set(study.codes.filter(c => !c.archived && (!filters.stream||streamOf(c)===filters.stream)).map(c => c.id)) : descendantIds(study, codeId);
  const dataset = study.datasets.find(d => d.id === datasetId);
  return study.observations.filter(o => (!filters.participant || o.participantId === filters.participant) && (!filters.task || o.task === filters.task) && (!filters.condition || o.condition === filters.condition) && matchesTags(study.participants.find(p => p.id === o.participantId)?.tags, filters.tags ?? (filters.tag ? [filters.tag] : []))).map(o => {
    const participant = study.participants.find(p => p.id === o.participantId)!;
    const assignmentIds = new Set(study.assignments.filter(a => ids.has(a.codeId)).map(a => a.evidenceId));
    const evidence = study.evidence.filter(e => e.observationId === o.id && assignmentIds.has(e.id));
    const pointCount = evidence.filter(e => e.end === undefined).length;
    const duration = unionDuration(evidence.filter(e => e.end !== undefined).map(e => [Math.max(e.start, o.start), Math.min(e.end!, o.end)]));
    const external = dataset?.rows.find(r => String(r[dataset.key]) === (dataset.grain === 'participant' ? o.participantId : o.id));
    const fields = Object.fromEntries(Object.entries(external ?? {}).filter(([key]) => key !== dataset?.key).map(([key, value]) => [`external_${key}`, value]));
    return { observation_id: o.id, participant: o.participantId, participant_name: participant.name, participant_tags: (participant.tags ?? []).join(', '), group: participant.group, session: o.sessionId,
      ...(o.outcome ? {palette:o.outcome.colors.join(' '), outcome_note:o.outcome.note, linked_clips:o.outcome.evidenceIds.join(', '), ...paletteMetrics(o.outcome.colors)} : {}),
      task: o.task, condition: o.condition, trial: o.trial, execution_order:o.order??null, coding_reviewed: o.reviewed, observed_seconds: o.end>o.start ? o.end - o.start : null,
      event_count: o.reviewed ? pointCount : null, events_per_minute: o.reviewed ? pointCount / (o.end - o.start) * 60 : null,
      duration_seconds: o.reviewed ? duration : null, duration_percent: o.reviewed ? duration / (o.end - o.start) * 100 : null, ...fields };
  });
}
export function summarize(rows: Row[], group: string, metric: string, weighting: string): Row[] {
  const groups = new Map<string, Row[]>();
  rows.forEach(row => { const keys = group === 'tag' ? String(row.participant_tags || 'Untagged').split(', ').filter(Boolean) : [group === 'overall' ? 'All observations' : String(row[group])]; keys.forEach(key => groups.set(key, [...(groups.get(key) ?? []), row])); });
  return [...groups.entries()].map(([label, records]) => {
    const valid = records.filter(r => typeof r[metric] === 'number' && Number.isFinite(r[metric]));
    let value: number | null = null;
    if (valid.length) {
      if (weighting === 'participant') {
        const people = new Set(valid.map(r => String(r.participant)));
        value = [...people].reduce((sum, id) => { const matches = valid.filter(r => r.participant === id); return sum + matches.reduce((s, r) => s + Number(r[metric]), 0) / matches.length; }, 0) / people.size;
      } else value = valid.reduce((sum, row) => sum + Number(row[metric]), 0) / valid.length;
    }
    return { label, value: value === null ? null : Math.round(value * 1000) / 1000, n: valid.length, participants: new Set(valid.map(r => r.participant)).size,
      missing: records.length - valid.length, observation_ids: records.map(r => r.observation_id).join(', ') };
  });
}
export function defaultSpec(metricLabel: string) {
  return JSON.stringify({ $schema: 'https://vega.github.io/schema/vega-lite/v5.json', data: { name: 'comparison' }, width: 'container', height: 280,
    mark: { type: 'bar', cornerRadiusTopLeft: 5, cornerRadiusTopRight: 5, color: '#11776a', cursor: 'pointer' },
    params: [{ name: 'picked', select: { type: 'point', fields: ['label'], toggle: false } }],
    encoding: { x: { field: 'label', type: 'nominal', title: null, axis: { labelAngle: 0 } }, y: { field: 'value', type: 'quantitative', title: metricLabel },
      opacity: { condition: { param: 'picked', value: 1 }, value: 0.55 }, tooltip: [{ field: 'label', title: "Group" }, { field: 'value', title: metricLabel }, { field: 'n', title: "Valid observations" }, { field: 'participants', title: "Participants" }, { field: 'missing', title: "Missing" }] },
    config: { font: 'system-ui', view: { stroke: null }, axis: { gridColor: '#efedf4', domainColor: '#ddd9e5', labelColor: '#777482', titleColor: '#777482' } },
  }, null, 2);
}
export function externalMetrics(dataset?: Dataset): string[] {
  return [...new Set(dataset?.rows.flatMap(r => Object.keys(r).filter(k => k !== dataset.key && typeof r[k] === 'number')) ?? [])].map(k => `external_${k}`);
}

import {selectedConditions} from './taskContext';
import {workspaceLength} from './workspaceCuts';
import {linkedClips} from './workspaceData';
import {bookOf,primaryCode,reviewKey} from './codeGroups';
import {progress,streamStatus} from './streamReviews';
import {groupName} from './projectTables';
import { Study, Row, Dataset } from './model';
import {streamOf,paletteMetrics} from './outcomes';
import { matchesTags } from './materials';

export interface Filters { preview?:boolean; book?:string; stream?:string; participant: string; task: string; condition: string; tag?: string; tags?: string[] }
export function descendantIds(study: Study, id: string): Set<string> {
  const result = new Set<string>([id]);
  const byId=new Map(study.codes.map(c=>[c.id,c]));
  const visit=(parent:string)=>{
    const included=new Set(byId.get(parent)?.synthesizedFrom);
    for(const c of study.codes){
      if(result.has(c.id)||c.parentId!==parent&&!included.has(c.id))continue;
      result.add(c.id);visit(c.id);
    }
  };
  visit(id); return result;
}
export function unionDuration(intervals: [number, number][]) {
  let total = 0, until = -Infinity;
  for (const [start, end] of [...intervals].sort((a, b) => a[0] - b[0])) { total += Math.max(0, end - Math.max(start, until)); until = Math.max(until, end); }
  return total;
}
// Keep static and uncoded tasks in scope. Chart eligibility is applied separately.
export function tasksInScope(study:Study,scope:{participantIds:string[];taskNames:string[];conditionNames?:string[];condition?:string},tags:string[]){
  const {participantIds,taskNames}=scope;
  const conditions=new Set(selectedConditions(scope));
  const people=new Set(study.participants.filter(p=>(!participantIds.length||participantIds.includes(p.id))&&matchesTags(p.tags,tags)).map(p=>p.id));
  const tasks=new Set(taskNames);
  return study.observations.filter(o=>people.has(o.participantId)&&(!conditions.size||conditions.has(o.condition))&&(!tasks.size||tasks.has(o.task)));
}
export function observationRows(study: Study, filters: Filters, codeId: string, datasetId: string): Row[] {
  const ids = codeId === 'all' ? new Set(study.codes.filter(c => !c.archived && !c.textOnly && (filters.stream?!c.variantOf&&streamOf(c)===filters.stream:filters.book?!c.variantOf&&bookOf(c)===filters.book:primaryCode(study,c))).map(c => c.id)) : descendantIds(study, codeId);
  const combined=study.codes.find(c=>c.id===codeId)?.synthesizedFrom;
  for(const c of study.codes)if(c.deletedAt||c.archived&&codeId!==c.id)ids.delete(c.id);
  const required=combined||filters.book&&codeId==='all'&&!filters.stream?[...new Set(study.codes.filter(c=>ids.has(c.id)&&!c.synthesizedFrom).map(reviewKey))]:null;
  const dataset = study.datasets.find(d => d.id === datasetId);
  const selectedStream=codeId==='all'?filters.stream:study.codes.filter(c=>c.id===codeId).map(reviewKey)[0];
  const assignmentIds = new Set(study.assignments.filter(a => ids.has(a.codeId)).map(a => a.evidenceId));
  const clips=new Map<string,Study['evidence']>();
  for(const item of study.evidence)if(assignmentIds.has(item.id)){
    if(!clips.has(item.observationId))clips.set(item.observationId,[]);
    clips.get(item.observationId)!.push(item);
  }
  return tasksInScope(study,{
    participantIds:filters.participant?[filters.participant]:[],
    taskNames:filters.task?[filters.task]:[],
    condition:filters.condition
  },filters.tags??(filters.tag?[filters.tag]:[])).map(o => {
    const status=progress(study,o);
    const kept=workspaceLength(o);
    const reviewed=o.end>o.start&&(required?required.length>0&&required.every(k=>streamStatus(study,o,k)==='complete'):selectedStream?streamStatus(study,o,selectedStream)==='complete':status.complete);
    const participant = study.participants.find(p => p.id === o.participantId)!;
    const evidence = clips.get(o.id)??[];
    const started=!!evidence.length||(selectedStream?reviewed:!!status.done.length);
    const included=reviewed||!!(filters.preview&&evidence.length&&o.end>o.start);
    const pointCount = evidence.filter(e => e.end === undefined).length;
    const duration = unionDuration(evidence.filter(e => e.end !== undefined).map(e => [Math.max(e.start, o.start), Math.min(e.end!, o.end)]));
    const external = dataset?.rows.find(r => String(r[dataset.key]) === (dataset.grain === 'participant' ? o.participantId : o.id));
    const fields = Object.fromEntries(Object.entries(external ?? {}).filter(([key]) => key !== dataset?.key).map(([key, value]) => [`external_${key}`, value]));
    const submissions=[...(o.outcome?[o.outcome]:[]),...(o.additionalSubmissions??[]).map(x=>x.value)]
      .filter(v=>v.materialId||v.note||v.colors.length);
    return { observation_id: o.id, participant: o.participantId, participant_name: participant.name, participant_tags: (participant.tags ?? []).join(', '), group: groupName(participant.group), session: o.sessionId,
      submission_count:submissions.length,submission_names:submissions.map(v=>v.name||study.materials?.find(m=>m.id===v.materialId)?.label||'Outcome').join(' / '),
      ...(o.outcome ? {palette:o.outcome.colors.join(' '), outcome_note:o.outcome.note, ...paletteMetrics(o.outcome.colors)} : {}),
      linked_clips:[...linkedClips(study,o)].join(', '),
      condition_label:o.conditionLabel||'Condition', condition: o.condition, task: o.task, trial: o.trial, execution_order:o.order??null, coding_reviewed: reviewed, started, coding_included:included, mark_count:included?evidence.length:null, completed_streams:status.done.join(', '), pending_streams:status.remaining.join(', '), observed_seconds: o.end>o.start ? o.end - o.start : null,
      workspace_seconds:o.end>o.start?kept:null,
      excluded_seconds:o.end>o.start?+(o.end-o.start-kept).toFixed(6):null,
      range_count: included ? evidence.length - pointCount : null, event_count: included ? pointCount : null, events_per_minute: included ? pointCount / (o.end - o.start) * 60 : null,
      duration_seconds: included ? duration : null, duration_percent: included ? duration / (o.end - o.start) * 100 : null, ...fields };
  });
}
export function metricIncludesClip(metrics:string[],point:boolean){
  return metrics.includes('mark_count')||metrics.some(k=>point?
    k==='event_count'||k==='events_per_minute':k==='range_count'||k==='duration_seconds'||k==='duration_percent');
}
export function summaryLabels(row:Row,group:string){
  return group==='tag'?String(row.participant_tags||'Untagged').split(', ').filter(Boolean):
    [group==='overall'?'All observations':group==='group'&&!row.group?'No group assigned':String(row[group])];
}
export function summarize(rows: Row[], group: string, metric: string, weighting: string): Row[] {
  const groups = new Map<string, Row[]>();
  rows.forEach(row=>summaryLabels(row,group).forEach(key=>groups.set(key,[...(groups.get(key)??[]),row])));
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
// A roster imported before recordings has real participant values, but no tasks.
export function participantMeasures(study:Study,dataset:Dataset,tags:string[]):Row[]{
  const lookup=new Map(dataset.rows.map(r=>[String(r[dataset.key]),r]));
  return study.participants.filter(p=>matchesTags(p.tags,tags)).map(p=>({
    participant:p.id,participant_name:p.name,participant_tags:(p.tags??[]).join(', '),group:groupName(p.group),
    ...Object.fromEntries(Object.entries(lookup.get(p.id)??{}).filter(([k])=>k!==dataset.key).map(([k,v])=>['external_'+k,v]))
  }));
}

export function externalMetrics(dataset?: Dataset): string[] {
  return [...new Set(dataset?.rows.flatMap(r => Object.keys(r).filter(k => k !== dataset.key && typeof r[k] === 'number')) ?? [])].map(k => `external_${k}`);
}

// Use exactly the same completed tasks on both sides, even when a choice
// removes the last use of the selected code from one of them.
export function compareClipTotals(primary:Row[],selected:Row[],affected:Set<string>){
  const baseline=new Map(primary.filter(r=>r.coding_reviewed&&affected.has(String(r.observation_id))).map(r=>[r.observation_id,r]));
  const right=selected.filter(r=>r.coding_reviewed&&baseline.has(r.observation_id));
  const sum=(rows:Row[])=>({
    seconds:rows.reduce((total,r)=>total+Number(r.duration_seconds),0),
    points:rows.reduce((total,r)=>total+Number(r.event_count),0)
  });
  return {runs:right,count:right.length,primary:sum(right.map(r=>baseline.get(r.observation_id)!)),selected:sum(right)};
}

// Find filters whose removal alone would restore a result, without changing the selection.
export type FilterAxis='participants'|'conditions'|'tasks'|'tags'|'codes';
export function filterFeedback(study:Study,scope:{participantIds:string[];taskNames:string[];conditionNames:string[]},tags:string[],clips?:ReadonlyMap<string,Set<string>>){
  const people=new Set(scope.participantIds),conditions=new Set(scope.conditionNames),tasks=new Set(scope.taskNames);
  const tagged=new Set(study.participants.filter(p=>matchesTags(p.tags,tags)).map(p=>p.id));
  const matched=new Set<string>(),recover=new Set<FilterAxis>();
  for(const o of study.observations){
    const misses:FilterAxis[]=[];
    if(people.size&&!people.has(o.participantId))misses.push('participants');
    if(conditions.size&&!conditions.has(o.condition))misses.push('conditions');
    if(tasks.size&&!tasks.has(o.task))misses.push('tasks');
    if(!tagged.has(o.participantId))misses.push('tags');
    if(clips&&!clips.has(o.id))misses.push('codes');
    if(!misses.length)matched.add(o.participantId);
    if(misses.length===1)recover.add(misses[0]);
  }
  return {empty:!matched.size,recover:matched.size?[]:[...recover],
    excluded:scope.participantIds.filter(id=>!matched.has(id))};
}

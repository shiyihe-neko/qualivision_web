import {useDraftWarning} from './libraryStorage';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowRight, BookmarkPlus, Braces, ChartColumn, Check, ChevronRight, Code2, Database, Filter, Play, RotateCcw, Save, Table2, X } from 'lucide-react';
import { descendantIds, defaultSpec, externalMetrics, observationRows, summarize } from './analysisData';
import { Result } from './Outcome';
import { streamOf, streamsOf } from './outcomes';
import { matchesTags } from './materials';
import ParticipantTagFilter from './ParticipantTagFilter';
import { clock, download, Row, SavedView, Study, toCsv, uid } from './model';
import { DataTable } from './Resources';
import type { View } from 'vega';

interface Props { inspect:(id:string)=>void; filterTags: string[]; setFilterTags: (tags: string[]) => void; study: Study; setStudy: React.Dispatch<React.SetStateAction<Study>>; openEvidence: (id: string, time?: number, recordingIds?: string[]) => void; notify: (s: string) => void }
const groups = { execution_order:"Execution order", tag: "Participant tag", participant: "Participant", task: "Task", condition: "Condition", session: "Session", observation_id: "Observation", overall: "Overall summary" };
const metrics: Record<string, string> = { event_count: "Point-event count", events_per_minute: "Point events per minute", duration_seconds: "Coded coverage (seconds)", duration_percent: "Coded coverage (%)" };
const initialQuery = 'SELECT [condition], AVG(event_count) AS mean_events, COUNT(*) AS n\nFROM observations\nGROUP BY [condition]';
export default function Analysis({ inspect,study, setStudy, openEvidence, notify, filterTags, setFilterTags }: Props) {
  const [stream,setStream]=useState('');
  const codes=study.codes.filter(c=>!stream||streamOf(c)===stream);
  const [participant, setParticipant] = useState(''), [task, setTask] = useState(''), [condition, setCondition] = useState('');
  const [group, setGroup] = useState('condition'), [metric, setMetric] = useState(study.id==='sample-color'?'Min contrast':'event_count'), [weighting, setWeighting] = useState('observation');
  const [codeId, setCodeId] = useState('all'), [datasetId, setDatasetId] = useState(study.datasets.find(d => d.grain === 'observation')?.id ?? '');
  const [spec, setSpec] = useState(defaultSpec(metric==='Min contrast'?'Min contrast on white':metrics.event_count)), [appliedSpec, setAppliedSpec] = useState(spec);
  const [query, setQuery] = useState(initialQuery), [queryResult, setQueryResult] = useState<Row[] | null>(null);
  const [queryError, setQueryError] = useState(''), [chartError, setChartError] = useState('');
  const [editorTab, setEditorTab] = useState('dsl'), [showEditor, setShowEditor] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState(''), [evidenceObservation, setEvidenceObservation] = useState('');
  const [sqlBusy, setSqlBusy] = useState(false);
  const [viewName, setViewName] = useState(''), [saving, setSaving] = useState(false);
  useDraftWarning(saving&&!!viewName.trim());
  const chart = useRef<HTMLDivElement>(null), view = useRef<View | null>(null);
  const external = study.datasets.find(d => d.id === datasetId);
  const allMetrics:Record<string,string> = { ...metrics,...(study.observations.some(o=>o.outcome?.colors.length)?{'Min contrast':'Min contrast on white','Min RGB gap':'Min RGB gap'}:{}), ...Object.fromEntries(externalMetrics(external).map(k => [k, `${external?.name} · ${k.replace('external_', '')}`])) };
  const rows = useMemo(() => observationRows(study, { stream,participant, task, condition, tags: filterTags }, codeId, datasetId), [study, stream,participant, task, condition, filterTags, codeId, datasetId]);
  useEffect(() => { if (participant && !study.participants.some(p => p.id === participant && matchesTags(p.tags, filterTags))) setParticipant(''); }, [filterTags, participant, study.participants]);
  const grouped = useMemo(() => summarize(rows, group, metric, weighting), [rows, group, metric, weighting]);
  const visibleRows = selectedGroup ? rows.filter(r => (group === 'tag' ? String(r.participant_tags || 'Untagged').split(', ').includes(selectedGroup) : (group === 'overall' ? 'All observations' : String(r[group])) === selectedGroup)) : rows;
  const scopeIds=codeId==='all'?new Set(codes.filter(c=>!c.archived).map(c=>c.id)):descendantIds(study,codeId);
  const scopedAssignments=study.assignments.filter(a=>scopeIds.has(a.codeId));
  const inScope=new Set(scopedAssignments.map(a=>a.evidenceId));
  const selectedObservation = study.observations.find(o => o.id === evidenceObservation);
  useEffect(() => { setSelectedGroup(''); setEvidenceObservation(''); setQueryResult(null); }, [stream,participant, task, condition, filterTags, group, metric, codeId, datasetId, weighting, study.evidence, study.assignments]);
  useEffect(() => {
    let disposed = false;
    async function render() {
      try {
        const parsed = JSON.parse(appliedSpec);
        const forbidUrl = (node: unknown): boolean => !!node && typeof node === 'object' && (Array.isArray(node) ? node.some(forbidUrl) : Object.entries(node).some(([k, v]) => k === 'url' || k === 'href' || forbidUrl(v)));
        if (forbidUrl(parsed)) throw new Error("Prototype charts use named project datasets only. External URLs and links are not loaded.");
        const embed = (await import('vega-embed')).default;
        if (disposed || !chart.current) return;
        view.current?.finalize();
        const result = await embed(chart.current, { ...parsed, datasets: { ...parsed.datasets, comparison: grouped, observations: rows, query_result: queryResult ?? [] } }, { actions: false, renderer: 'svg' });
        if (disposed) { result.view.finalize(); return; }
        view.current = result.view;
        result.view.addEventListener('click', (_event, item) => { const label = item?.datum?.label; if (typeof label === 'string') setSelectedGroup(label); });
        setChartError('');
      } catch (error) { if (!disposed) setChartError(error instanceof Error ? error.message : "Could not render the chart."); }
    }
    void render();
    return () => { disposed = true; view.current?.finalize(); view.current = null; };
  }, [appliedSpec, grouped, rows, queryResult]);
  const changeMetric = (value: string) => { setMetric(value); const next = defaultSpec(allMetrics[value] || value); setSpec(next); setAppliedSpec(next); };
  const runQuery = async () => {
    setSqlBusy(true); setQueryError('');
    try {
      const sql = query.trim().replace(/;$/, '');
      if (!/^SELECT\s/i.test(sql) || /;|`|\b(INTO|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|ATTACH|DETACH|REQUIRE|IMPORT|EXPORT|EXEC|CALL|FUNCTION|CSV|JSON|XLS|XLSX|TXT|FILE|HTML|LOCALSTORAGE)\b/i.test(sql)) throw new Error("Run a single read-only SELECT query using observations, coding, and external_data.");
      const alasql = (await import('alasql')).default;
      const db = new alasql.Database();
      const tables = db.tables as Record<string, { data: Row[] }>;
      db.exec('CREATE TABLE observations'); tables.observations.data = rows;
      db.exec('CREATE TABLE coding'); tables.coding.data = study.evidence.filter(e => inScope.has(e.id) && rows.some(r => r.observation_id === e.observationId)).map(e => ({ evidence_id:e.id, linked_to_submission:!!study.observations.find(o=>o.id===e.observationId)?.outcome?.evidenceIds.includes(e.id), streams:[...new Set(scopedAssignments.filter(a=>a.evidenceId===e.id).map(a=>streamOf(study.codes.find(c=>c.id===a.codeId)!)))].join(', '), observation_id: e.observationId, kind: e.end === undefined ? 'point' : 'interval', start_s: e.start, end_s: e.end ?? null, recording_ids: (e.recordingIds ?? []).join(', '), source_times: JSON.stringify(e.mediaTimes ?? []), memo: e.memo }));
      db.exec('CREATE TABLE external_data'); tables.external_data.data = external?.rows ?? [];
      const result = db.exec(sql) as Row[];
      if (!Array.isArray(result) || result.some(r => !r || typeof r !== 'object' || Array.isArray(r))) throw new Error("The query must return tabular records.");
      setQueryResult(result); setEditorTab('sql'); notify(`Query complete: ${result.length}  rows. Results are available to the DSL as query_result.`);
    } catch (error) { setQueryResult(null); setQueryError(error instanceof Error ? error.message : "Query failed."); }
    finally { setSqlBusy(false); }
  };
  const saveView = () => {
    const v: SavedView = { stream,id: uid('view'), name: viewName.trim(), group, metric, participant, task, condition, weighting, codeId, datasetId, tags: [...filterTags], spec: appliedSpec, query };
    setStudy(p => ({ ...p, views: [...p.views, v] })); setSaving(false); setViewName(''); notify("View saved. Results will be recalculated when the data changes.");
  };
  const loadView = (id: string) => {
    const v = study.views.find(x => x.id === id); if (!v) return;
    if (!allMetrics[v.metric] && !metrics[v.metric] && !study.datasets.some(d => d.id === v.datasetId)) { notify("The dataset used by this view was removed. Select another dataset."); return; }
    setStream(v.stream??'');setFilterTags(v.tags ?? (v.tag ? [v.tag] : [])); setParticipant(v.participant); setTask(v.task); setCondition(v.condition); setGroup(v.group); setMetric(v.metric); setWeighting(v.weighting); setCodeId(v.codeId); setDatasetId(v.datasetId); setSpec(v.spec); setAppliedSpec(v.spec); setQuery(v.query); notify("View restored. Run custom SQL again to refresh its results.");
  };
  return <>
    <ParticipantTagFilter study={study} selected={filterTags} onChange={setFilterTags}/>
    <div className="qv-contextbar qv-analysis-filters"><Filter size={15}/><label>Participant<select aria-label="Filter participants" value={participant} onChange={e => setParticipant(e.target.value)}><option value="">All participants</option>{study.participants.filter(p => matchesTags(p.tags, filterTags)).map(p => <option key={p.id} value={p.id}>{p.id}{p.name!==p.id?' · '+p.name:''}</option>)}</select></label><label>Task<select aria-label="Filter tasks" value={task} onChange={e => setTask(e.target.value)}><option value="">All tasks</option>{[...new Set(study.observations.map(o => o.task))].map(t => <option key={t}>{t}</option>)}</select></label><label>Condition<select aria-label="Filter conditions" value={condition} onChange={e => setCondition(e.target.value)}><option value="">All conditions</option>{[...new Set(study.observations.map(o => o.condition))].map(t => <option key={t}>{t}</option>)}</select></label><span className="qv-context-spacer"/><button className="qv-text-button" onClick={() => { setFilterTags([]); setParticipant(''); setTask(''); setCondition(''); }}>Clear filters</button></div>
    <div className="qv-stat-cards qv-analysis-stats"><div><span>Analysis scope</span><strong>{rows.length}<small> observations</small></strong></div><div><span>Participant</span><strong>{new Set(rows.map(r => r.participant)).size}<small> participants</small></strong></div><div><span>Recording time</span><strong>{(rows.reduce((sum, r) => sum + Number(r.observed_seconds), 0) / 60).toFixed(1)}<small> minutes</small></strong></div></div>
    <section className="qv-panel"><div className="qv-panel-heading"><div><ChartColumn size={17}/><strong>Comparison</strong></div><div className="qv-actions">{study.views.length > 0 && <select aria-label="Load a saved view" value="" onChange={e => loadView(e.target.value)}><option value="">Saved views ({study.views.length})</option>{study.views.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select>}<button className="qv-button" onClick={() => setSaving(true)}><BookmarkPlus size={14}/>Save view</button></div></div>
      <div className="qv-comparison-controls"><label className="qv-field">Compare by<select aria-label="Compare by" value={group} onChange={e => setGroup(e.target.value)}>{Object.entries(groups).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label><label className="qv-field">Stream<select aria-label="Analysis stream" value={stream} onChange={e=>{setStream(e.target.value);setCodeId('all')}}><option value="">All streams</option>{streamsOf(study).map(s=><option key={s}>{s}</option>)}</select></label><label className="qv-field">Code<select aria-label="Code scope" value={codeId} onChange={e => setCodeId(e.target.value)}><option value="all">All active codes</option>{codes.map(c => <option key={c.id} value={c.id}>{c.label}{c.archived ? "  · Archived" : ''}</option>)}</select></label><label className="qv-field">Measure<select aria-label="Comparison measure" value={metric} onChange={e => changeMetric(e.target.value)}>{Object.entries(allMetrics).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label><label className="qv-field">Aggregation unit<select aria-label="Aggregation unit" value={weighting} onChange={e => setWeighting(e.target.value)}><option value="observation">Equal observations</option><option value="participant">Equal participants</option></select></label></div>
      <div className="qv-chart-area"><div className="qv-chart-title"><div><h2>{allMetrics[metric] || metric}<span> by {groups[group as keyof typeof groups]}</span></h2><p>{weighting === 'participant' ? "Mean per participant, excluding missing values." : "Mean per observation, excluding missing values."}</p></div><div className="qv-actions"><button className="qv-button" onClick={() => { setShowEditor(!showEditor); setEditorTab('dsl'); }}><Braces size={14}/>DSL / SQL</button><button className="qv-icon-button" aria-label="Export chart as SVG" onClick={async () => { if (view.current) download('comparison.svg', await view.current.toSVG(), 'image/svg+xml'); }}><ArrowDownToLine size={16}/></button></div></div>{chartError && <div className="qv-error" role="alert">{chartError}</div>}<div ref={chart} className="qv-chart"/><div className="qv-chart-hint"><span className="qv-live-dot"/>Select a bar to inspect clips.</div></div>
      <div className="qv-chart-summary"><DataTable rows={grouped}/></div>{group === 'tag' && <p className="qv-inline-note">Tags can overlap: one participant may appear in multiple tag groups. Each observation is counted once within each tag group.</p>}
    </section>
    <section className="qv-panel qv-join-panel"><div><LinkIcon/><strong>Connect external data</strong><span></span></div><select aria-label="External dataset" value={datasetId} onChange={e => { setDatasetId(e.target.value); if (metric.startsWith('external_')) changeMetric('event_count'); }}><option value="">No external dataset</option>{study.datasets.map(d => <option key={d.id} value={d.id}>{d.name} · {d.grain === 'participant' ? "Participant-level" : "Observation-level"}</option>)}</select></section>
    {external?.grain === 'participant' && <div className="qv-notice"><Database size={16}/><span>Participant-level values repeat across linked observations. Use equal-participant weighting when comparing these attributes to avoid weighting people by their number of observations.</span></div>}
    {showEditor && <section className="qv-panel qv-programming"><div className="qv-tabs"><button className={editorTab === 'dsl' ? 'active' : ''} onClick={() => setEditorTab('dsl')}><Braces size={15}/>Vega-Lite DSL</button><button className={editorTab === 'sql' ? 'active' : ''} onClick={() => setEditorTab('sql')}><Code2 size={15}/>SQL workspace</button><button className="qv-editor-close" aria-label="Close editor" onClick={() => setShowEditor(false)}><X size={16}/></button></div>{editorTab === 'dsl' ? <><div className="qv-editor-toolbar"><span>Named data: comparison (summary), observations (one row per observation), query_result (SQL output)</span><div className="qv-actions"><button className="qv-text-button" onClick={() => { const s = defaultSpec(allMetrics[metric] || metric); setSpec(s); setAppliedSpec(s); }}>Restore defaults</button><button className="qv-button qv-primary" onClick={() => { try { JSON.parse(spec); setAppliedSpec(spec); } catch { notify("The DSL is not valid JSON. Check its syntax."); } }}><Play size={13}/>Apply DSL</button></div></div><textarea className="qv-code-editor" aria-label="Vega-Lite DSL" spellCheck={false} value={spec} onChange={e => setSpec(e.target.value)}/></> : <><div className="qv-editor-toolbar"><span>Tables: observations (filtered, observation-level), coding (evidence-level), external_data (original external table)</span><button className="qv-button qv-primary" disabled={sqlBusy} onClick={() => void runQuery()}><Play size={13}/>{sqlBusy ? "Running…" : "Run query"}</button></div><textarea className="qv-code-editor qv-sql-editor" aria-label="SQL query" value={query} spellCheck={false} onChange={e => { setQuery(e.target.value); setQueryResult(null); }}/>{queryError && <div className="qv-error" role="alert">{queryError}</div>}{queryResult && <><div className="qv-panel-heading"><strong>Query results ·  {queryResult.length}  rows</strong><button className="qv-button" onClick={() => download('query-result.csv', toCsv(queryResult), 'text/csv')}><ArrowDownToLine size={14}/>Export results</button></div><DataTable rows={queryResult}/></>}<p className="qv-inline-note">Local AlaSQL prototype, read-only SELECT. Queries do not change coding. To visualize query results, set data.name to query_result and use the result fields.</p></>}</section>}
    <section className="qv-panel"><div className="qv-panel-heading"><div><Table2 size={16}/><strong>Source observations &amp; evidence</strong><span className="qv-count">{visibleRows.length}</span></div>{selectedGroup && <button className="qv-text-button" onClick={() => setSelectedGroup('')}>Clear chart selection: {selectedGroup} ×</button>}</div><div className="qv-observation-links">{visibleRows.map(r => <button key={String(r.observation_id)} className={evidenceObservation === r.observation_id ? 'selected' : ''} onClick={() => setEvidenceObservation(String(r.observation_id))}><strong>{String(r.observation_id)}</strong><span>{String(r.participant)} · {String(r.task)}</span><small>{String(r.condition)}  · Events  {String(r.event_count ?? "Not reviewed")}  · Coverage  {String(r.duration_seconds ?? "Not reviewed")}s</small><ChevronRight size={15}/></button>)}</div>{selectedObservation && <div className="qv-observation-evidence"><div className="qv-panel-heading"><strong>{selectedObservation.id}  · Coding evidence</strong><button className="qv-button" onClick={() => openEvidence(selectedObservation.id)}><Play size={13}/>Open video</button></div>{selectedObservation.outcome&&<button className="analysis-result" onClick={()=>inspect(selectedObservation.id)}><Result study={study} o={selectedObservation}/><span>Inspect submission ↗</span></button>}{study.evidence.filter(e => inScope.has(e.id) && e.observationId === selectedObservation.id).map(e => <button key={e.id} onClick={() => openEvidence(e.observationId, e.start, e.recordingIds)}><span className="qv-mono">{clock(e.start)}{e.end !== undefined && `–${clock(e.end)}`}</span><span>{scopedAssignments.filter(a => a.evidenceId === e.id).map(a => study.codes.find(c => c.id === a.codeId)?.label).join(' / ')}</span><p>{e.memo}</p><ArrowRight size={14}/></button>)}</div>}<details className="qv-details"><summary>Inspect the observation-level analysis table</summary><DataTable rows={rows}/><button className="qv-button" onClick={() => download('analysis-observations.csv', toCsv(rows), 'text/csv')}><ArrowDownToLine size={14}/>Export analysis table</button></details></section>
    {saving && <div className="qv-modal-backdrop"><section className="qv-modal" role="dialog" aria-modal="true" aria-label="Save view"><button className="qv-modal-close" aria-label="Close" onClick={() => setSaving(false)}><X size={20}/></button><h2>Save this analysis view</h2><p>Save filters, measures, aggregation, dataset, DSL, and SQL. Results are recalculated from current coding.</p><label className="qv-field">View name<input value={viewName} onChange={e => setViewName(e.target.value)} placeholder="For example: A/B comparison for route planning"/></label><button className="qv-button qv-primary" disabled={!viewName.trim()} onClick={saveView}><Save size={15}/>Save</button></section></div>}
  </>;
}
function LinkIcon() { return <Database size={17}/>; }

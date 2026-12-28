import {participantLabel,taskLabel} from './model';
import {conditionTask,conditionName} from './taskContext';
import {FigureContext,AddFigure} from './AddFigure';
import {StageAssist} from './Research';
import {attach,draftFor,rowOrigins,measureOrigins,defaultReportOptions} from './reporting';
import {Reporting,ReportNav,FindingDialog,type ReportPage} from './FindingWorkspace';
import type {AnalysisResult} from './model';
import {ChartBuilderPanel,TemplateGallery} from './ChartBuilderPanel';
import {buildChart,byCode,chartKinds,codeRuns,isBuilder,preset,patchBuilder,dimensions,type Builder} from './chartBuilder';
import {PanelsTopLeft,LayoutGrid,SquareCode} from 'lucide-react';
import {Statistics} from './StatisticsPanel';
import type {AddResult} from './ResultTable';
import {chartRows,chartTemplate,queryFields,sqlTemplates} from './customTemplates';
import {FilePlus2,ChartNoAxesCombined} from 'lucide-react';
import {AnalysisSelection} from './AnalysisSelection';
import {Patterns} from './ComparisonCharts';
import {initialSettings,type Settings,sections,analysisOptions,comparisonOptions,selectedRuns,runContext} from './comparison';
import {coderSources} from './analysisPatterns';
import {ProgressGrid,Agreement} from './PatternViews';
import {AnalysisImport} from './AnalysisImport';
import {ChartPie,ArrowRightLeft,Users,ChartGantt,SlidersHorizontal} from 'lucide-react';
import './analysis.css';
import {ClipActions} from './ClipActions';
import {recordingDisplayNames,codedIds} from './recordingEvidence';
import SourceReport from './SourceReport';
import {collectEvidence} from './sourceEvidence';
import {linkedClips} from './workspaceData';
import {OverlapAnalysis} from './OverlapAnalysis';
import {ReadingFilter} from './RelationEditor';
import {expandLegacy,resolveReadings,relations} from './clipRelations';
import {clipRange} from './clipEditing';
import {AnalysisPlans} from './PlanPanel';
import {planStudy,planBooks} from './codingPlans';
import {versionOptions,versionStudy,versionKey} from './streamVersions';
import {bookOf,primaryCode} from './codeGroups';
import {repeatedTasks,repeatField,repeatLabel} from './taskRepetitions';
import Help from './Help';
import {useDraftWarning} from './libraryStorage';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpRight, BookmarkPlus, Braces, ChartColumn, Code2, Database, Filter, Play, Save, X } from 'lucide-react';
import { compareClipTotals, descendantIds, defaultSpec, externalMetrics, observationRows, summarize } from './analysisData';
import { Result } from './Outcome';
import { streamOf, streamsOf } from './outcomes';
import { matchesTags } from './materials';
import ParticipantTagFilter from './ParticipantTagFilter';
import { download, Row, SavedView, Study, toCsv, uid } from './model';
import { DataTable } from './Resources';
import type { View } from 'vega';

interface Props { inspect:(id:string)=>void; filterTags: string[]; setFilterTags: (tags: string[]) => void; study: Study; setStudy: React.Dispatch<React.SetStateAction<Study>>; openEvidence: (id: string, time?: number, recordingIds?: string[]) => void; notify: (s: string) => void }
const metrics: Record<string, string> = { mark_count:"Total marks (ranges & points)", range_count:"Time range count", event_count: "Single point count", events_per_minute: "Single points per minute", duration_seconds: "Coded coverage (seconds)", duration_percent: "Coded coverage (%)" };
const initialQuery=sqlTemplates['By participant'];
export default function Analysis({ inspect,study, setStudy, openEvidence, notify, filterTags, setFilterTags }: Props) {
  const [preview,setPreview]=useState(true);
  const [mode,setMode]=useState('Frequency');
  const custom=mode==='Compare',stats=mode==='Statistics',compare=custom||stats;
  const [report,setReport]=useState(false);
  const [reportSession,setReportSession]=useState('');
  const conditionLabel='Condition';
  const hasCondition=study.observations.some(o=>conditionName(o.condition));
  const agreementView=!report&&mode==='Agreement';
  const dataView=!report&&mode==='Data';
  const [exportOptions,setExportOptions]=useState(defaultReportOptions);
  const [page,go]=useState<ReportPage>('Findings');
  useEffect(()=>{
    if(!report||page!=='Report preview')setExportOptions(o=>o.identifiers?{...o,identifiers:false}:o);
  },[report,page]);
  const [active,select]=useState('');
  const [pending,pick]=useState<AnalysisResult|null|undefined>();
  const [added,setAdded]=useState('');
  const findings=draftFor(study).findings;
  const editFinding=()=>{setReport(true);go('Findings');setAdded('')};
  const saveFinding=(target:string,title:string)=>{
    const next=attach(study,target,title,pending??undefined);
    const id=target||next.report.findings.at(-1)!.id;
    setStudy(next);select(id);pick(undefined);
    if(report&&page==='Findings')setAdded('');
    else setAdded(id);
  };
  const [requestedStream,setStream]=useState('');
  const [plans,setPlans]=useState<[string,string][]>([]);
  const [readings,setReadings]=useState<[string,string][]>([]);
  const [requestedBook,setBookFilter]=useState('');
  const picked=useMemo(()=>planBooks(study).map((b):[string,string]=>[b,new Map(plans).get(b)??'']),[study,plans]);
  const projected=useMemo(()=>{
    const prior=planStudy(study,picked);
    const hidden=new Set(study.codingPlans?.filter(p=>picked.some(([,id])=>id===p.id)).flatMap(p=>p.edits.map(e=>e.source)));
    const groups=new Set(study.assignments.filter(a=>hidden.has(a.id)&&a.relation?.kind==='choice'&&!a.relation.rank).map(a=>a.relation!.id));
    return expandLegacy(groups.size?{...prior,assignments:prior.assignments.filter(a=>!a.relation||!groups.has(a.relation.id))}:prior);
  },[study,picked]);
  const choices=useMemo(()=>versionOptions(projected),[projected]);
  const [codeId, setCodeId] = useState('all'), [datasetId, setDatasetId] = useState(study.datasets.find(d => d.grain === 'observation')?.id ?? '');
  const choice=choices.find(v=>v.key===requestedStream);
  const options=useMemo(()=>{
    const key=choice?.pair.stream??requestedStream;
    const video=analysisOptions(projected,requestedBook,key,codeId);
    // Reports also offer text-only books, without changing the initial video selection.
    if(!report)return video;
    const keepVideo=!requestedBook||requestedBook===video.selected?.book;
    return analysisOptions(projected,requestedBook||video.selected?.book,key||(keepVideo?video.selected?.key:''),codeId,true);
  },[report,projected,requestedBook,requestedStream,choice,codeId]);
  const scope=options.selected;
  const bookFilter=scope?.book??requestedBook;
  const stream=choice?requestedStream:scope?.key??requestedStream;
  const baseStream=choice?.pair.stream??stream;
  const data=useMemo(()=>choice?versionStudy(study,choice.pair,choice.side):resolveReadings(projected,readings),[study,choice,projected,readings]);
  const versionLabel=picked.filter(([book,id])=>book===bookFilter&&id).map(([b,id])=>b+' · '+study.codingPlans?.find(p=>p.id===id)?.name).join(' / ');
  const codes=data.codes.filter(c=>!c.textOnly&&!c.deletedAt&&(!bookFilter||bookOf(c)===bookFilter)&&(!baseStream||streamOf(c)===baseStream));
  const [participantIds,setParticipants]=useState<string[]>([]);
  const [taskNames,setTasks]=useState<string[]>([]);
  const [condition,setCondition]=useState('');
  const [more,setMore]=useState(false);
  const resetSelection=()=>{setParticipants([]);setTasks([]);setCondition('');setFilterTags([])};
  const advanced=[...filterTags,...(agreementView||dataView?[]:[codeId!=='all'&&codes.find(c=>c.id===codeId)?.label,versionLabel])].filter(Boolean);
  const narrowed=!!(participantIds.length||taskNames.length||condition||filterTags.length);
  const [config,setConfig]=useState(initialSettings);
  const update=(v:Partial<Settings>)=>setConfig(prev=>({...prev,...v}));
  function selectScope(book:string,key:string){
    setBookFilter(book);setStream(key);setCodeId('all');update({branch:[],left:'',right:''});
  }
  const [requestedGroup, setGroup] = useState('overall'), [metric, setMetric] = useState(study.id==='sample-color'?'Min contrast':'mark_count'), [weighting, setWeighting] = useState('observation');
  const [spec, setSpec] = useState(chartTemplate('Task run dots',metric,metric==='Min contrast'?'Min contrast on white':metrics.mark_count)), [appliedSpec, setAppliedSpec] = useState(spec);
  const [query, setQuery] = useState(initialQuery), [queryResult, setQueryResult] = useState<Row[] | null>(null);
  const [queryError, setQueryError] = useState(''), [chartError, setChartError] = useState('');
  const [builder,setBuilder]=useState<Builder>(()=>study.id==='sample-color'?patchBuilder(preset('bar'),{x:'task',y:metric,aggregate:'mean'}):preset('bar'));
  const [editorTab,setEditorTab]=useState<'builder'|'templates'|'dsl'|'sql'>('builder');
  const building=custom&&!report&&editorTab==='builder';
  const activeMetric=custom&&!report&&(building||editorTab==='templates')?builder.y:metric;
  const [keepDraft,setKeepDraft]=useState(false);
  const [chartReady,setChartReady]=useState(false);
  const queryVersion=useRef(0);
  const [selectedGroup, setSelectedGroup] = useState(''), [evidenceObservation, setEvidenceObservation] = useState('');
  const [sqlBusy, setSqlBusy] = useState(false);
  const [viewName, setViewName] = useState(''), [saving, setSaving] = useState(false);
  useDraftWarning(saving&&!!viewName.trim());
  const chart = useRef<HTMLDivElement>(null), view = useRef<View | null>(null);
  const external = study.datasets.find(d => d.id === datasetId);
  const allMetrics:Record<string,string> = { ...metrics,...(study.observations.some(o=>o.outcome?.colors.length)?{'Min contrast':'Min contrast on white','Min RGB gap':'Min RGB gap'}:{}), ...Object.fromEntries(externalMetrics(external).map(k => [k, `${external?.name} · ${k.replace('external_', '')}`])) };

  const readingLabels=useMemo(()=>{
    const labels=new Map<string,string[]>();
    for(const list of relations(data,true).values()){
      if(list[0].tag.relation?.kind!=='choice'||scope&&streamOf(list[0].code)!==scope.key)continue;
      const m=list[0],key=m.clip.observationId;
      labels.set(key,[...labels.get(key)??[],m.code.label+' '+clipRange(m.clip)]);
    }
    return labels;
  },[data,scope]);
  // Combined codes can span codebooks. Restrict their review and task counts too.
  const rowStudy=useMemo(()=>scope&&codeId!=='all'?{...data,codes:data.codes.filter(c=>streamOf(c)===scope.key&&bookOf(c)===scope.book)}:data,[data,scope,codeId]);
  const allRows = useMemo(() => observationRows(rowStudy, { preview:preview&&!choice,book:bookFilter,stream:baseStream,participant:'',task:'',condition,tags: filterTags }, codeId, datasetId).map((row):Row=>choice?{
    ...row,stream_version:choice.label,coding_source:choice.pair.tasks.some(t=>t.observationId===row.observation_id)?choice.pair.kind==='clips'?'Clip choice':'Saved':choice.pair.kind==='coders'?'Not coded':'Original'
  }:{...row,...versionLabel?{coding_version:versionLabel}:{},...readingLabels.size?{clip_choices:readingLabels.get(String(row.observation_id))?.join(' / ')??''}:{}}), [preview,rowStudy,choice,versionLabel,readingLabels,bookFilter,baseStream,condition,filterTags,codeId,datasetId]);
  const rows=useMemo(()=>selectedRuns(allRows,participantIds,taskNames),[allRows,participantIds,taskNames]);
  // Preserve the SQL and saved chart schema while simplifying the visible table and CSV.
  const repeats=useMemo(()=>repeatedTasks(study.observations),[study.observations]);
  const tableRows=useMemo(()=>rows.map(({trial,completed_streams,pending_streams,stream_version,...row}):Row=>({
    ...row,codebook:bookFilter,completed_codebooks:completed_streams,pending_codebooks:pending_streams,
    ...(stream_version?{coding_version:stream_version}:{}),...repeatField(repeats,String(row.observation_id))
  })),[rows,repeats,scope,bookFilter,baseStream]);
  const comparisonRows=useMemo(()=>preview&&!choice?rows:rows.filter(r=>r.coding_reviewed),[preview,choice,rows]);
  const tasks=useMemo(()=>new Set(rows.map(r=>String(r.observation_id))),[rows]);
  const eligible=useMemo(()=>rows.filter(r=>r.coding_included),[rows]);
  const [pairId,setPair]=useState('');
  const pairs=study.streamPairs?.filter(p=>p.kind==='coders'&&p.stream===baseStream)??[];
  const pair=pairs.find(p=>p.id===pairId)??pairs[0];
  const allSources=useMemo(()=>agreementView&&pair?
    coderSources(study,pair,new Set(allRows.map(r=>String(r.observation_id)))):[],[agreementView,pair,study,allRows]);
  const sources=useMemo(()=>allSources.filter(s=>tasks.has(s.observationId)),[allSources,tasks]);
  const candidateRows=useMemo(()=>{
    if(agreementView){
      const paired=new Set(allSources.map(s=>s.observationId));
      return allRows.filter(r=>paired.has(String(r.observation_id)));
    }
    if(compare&&!report)return allRows.filter(r=>(preview&&!choice||r.coding_reviewed)&&Number.isFinite(r[activeMetric])&&(!building||builder.kind!=='scatter'||Number.isFinite(r[builder.x])));
    return allRows.filter(r=>r.coding_included&&(!report||!reportSession||r.session===reportSession));
  },[agreementView,allSources,allRows,compare,report,preview,choice,activeMetric,reportSession,building,builder]);
  const available=useMemo(()=>selectedRuns(candidateRows,participantIds,taskNames),[candidateRows,participantIds,taskNames]);
  const groups=comparisonOptions(available,conditionLabel,custom&&!report);
  const context=runContext(available);
  const inferred=[participantIds.length!==1&&context.people===1&&participantLabel(study,String(available[0]?.participant)),
    taskNames.length!==1&&context.tasks===1&&taskLabel(study,String(available[0]?.task))].filter(Boolean).join(' · ');
  const group=Object.hasOwn(groups,requestedGroup)?requestedGroup:'overall';
  const grouped=useMemo(()=>summarize(comparisonRows,group,metric,weighting),[comparisonRows,group,metric,weighting]);
  const visibleRows=selectedGroup&&group!=='overall'?comparisonRows.filter(r=>
    (group==='group'&&!r.group?'No group assigned':String(r[group]))===selectedGroup):comparisonRows;
  const scopeIds=codeId==='all'?new Set(codes.filter(c=>!c.archived&&!c.variantOf&&(stream||bookFilter||primaryCode(study,c))).map(c=>c.id)):descendantIds(data,codeId);
  if(scope)for(const c of data.codes)if(bookOf(c)!==scope.book||streamOf(c)!==scope.key)scopeIds.delete(c.id);
  const parentIds=new Set(data.codes.flatMap(c=>[...(c.parentId?[c.parentId]:[]),...(c.synthesizedFrom?[c.id]:[])]));
  const combined=parentIds.has(codeId)?data.codes.filter(c=>scopeIds.has(c.id)&&!c.archived&&!c.synthesizedFrom):null;
  const scopedAssignments=data.assignments.filter(a=>scopeIds.has(a.codeId)&&data.codes.some(c=>c.id===a.codeId&&!c.deletedAt&&(!c.archived||codeId===c.id)));
  const clipComparison=useMemo(()=>{
    if(choice||!readings.length)return null;
    const picks=new Map(readings),affected=new Set<string>();
    const visibleTasks=new Set(rows.map(row=>String(row.observation_id)));
    for(const [id,members] of relations(projected,true)){
      const first=members[0],alt=members.slice(1).find(m=>m.tag.id===picks.get(id));
      if(!alt||first.tag.relation?.kind!=='choice'||!visibleTasks.has(first.clip.observationId))continue;
      if(!scopeIds.has(first.code.id)&&!scopeIds.has(alt.code.id))continue;
      affected.add(first.clip.observationId);
    }
    if(!affected.size)return null;
    const before=observationRows(resolveReadings(projected),{book:bookFilter,stream:baseStream,participant:'',task:'',condition,tags:filterTags},codeId,datasetId);
    return compareClipTotals(before,rows,affected);
  },[projected,readings,rows,choice,bookFilter,baseStream,condition,filterTags,codeId,datasetId]);
  const inScope=new Set(scopedAssignments.map(a=>a.evidenceId));
  const selectedObservation = study.observations.find(o => o.id === evidenceObservation);
  const taskSources=useMemo(()=>evidenceObservation&&!report?collectEvidence(data,{observationId:evidenceObservation}):[],[data,evidenceObservation,report]);
  const activeClips=new Map(taskSources.filter(r=>r.clip&&r.code&&scopeIds.has(r.code.id)).map(r=>[r.id,r]));
  const taskRecordings=study.sessions.find(s=>s.id===selectedObservation?.sessionId)?.recordings??[];
  const supportingQuotes=taskSources.filter(r=>r.links?.some(id=>activeClips.has(id)));
  useEffect(() => { setSelectedGroup(''); setEvidenceObservation(''); queryVersion.current++;setQueryResult(null);setQueryError(''); }, [preview,plans,bookFilter,readings,stream,participantIds,taskNames,condition, filterTags, group, metric, codeId, datasetId, weighting, study.evidence, study.assignments]);
  const complete=new Set(rows.filter(r=>r.coding_reviewed).map(r=>String(r.observation_id)));
  const included=new Set(rows.filter(r=>r.coding_included).map(r=>String(r.observation_id)));
  const video=useMemo(()=>{
    const evidence=data.evidence.filter(e=>inScope.has(e.id)&&included.has(e.observationId));
    const ids=new Set(evidence.map(e=>e.id));
    return {...data,evidence,assignments:scopedAssignments.filter(a=>ids.has(a.evidenceId))};
  },[data,rows,codeId,baseStream,bookFilter]);
  const dimension=groups[group];
  const codeColors=useMemo(()=>{
    const used=new Set(video.assignments.map(a=>a.codeId));
    return Object.fromEntries(video.codes.filter(c=>used.has(c.id)).map(c=>[c.label,c.color]));
  },[video]);
  const built=buildChart(builder,allMetrics,conditionLabel,group,dimension,codeColors);
  const displaySpec=building?built.spec:appliedSpec;
  const codeData=useMemo(()=>custom&&!report&&displaySpec.includes('"code_runs"')?
    codeRuns(video,chartRows(comparisonRows,group)):[],[custom,report,displaySpec,video,comparisonRows,group]);
  const plotted=building?(byCode(builder)?codeData:available).filter(r=>built.needed.every(k=>r[k]!=null&&r[k]!=='')):[];
  const chartEmpty=building&&(!plotted.length||builder.kind==='donut'&&!plotted.some(r=>Number(r[builder.y])>0));
  const runCount=new Set(plotted.map(r=>r.observation_id)).size;
  const personCount=new Set(plotted.map(r=>r.participant)).size;
  const chartNote=[personCount+' '+(personCount===1?'participant':'participants'),runCount+' '+(runCount===1?'run':'runs'),
    builder.color&&'Color by '+dimensions(conditionLabel)[builder.color],built.split&&'Split by '+dimension,group!=='overall'&&!built.split&&dimension+' is already shown in this chart.',
    byCode(builder)&&(builder.y.startsWith('duration_')?'Coverage is merged within each code. Overlaps across codes count separately.':builder.y==='mark_count'?'Each direct code on a clip counts once, even across recordings.':builder.y==='range_count'?'Only time ranges are counted.':'Only single points are counted.'),
    !byCode(builder)&&['bar','line','heat','box'].includes(builder.kind)&&'Each valid task run contributes one value.',
    builder.kind==='line'&&new Set(plotted.map(r=>r[builder.x])).size===1&&'Only one position has data. A line needs at least two.',
    builder.kind==='box'&&runCount===1&&'One run cannot show a distribution. Try code frequency.'].filter(Boolean).join(' · ');
  const showDefault=!building&&appliedSpec===defaultSpec(allMetrics[metric]||metric);
  const noValues=building?chartEmpty:(showDefault||['Task run dots','Group distribution'].some(t=>appliedSpec===chartTemplate(t,metric,allMetrics[metric])))&&!available.length;
  const needsQuery=!building&&appliedSpec.includes('"query_result"')&&!queryResult;
  useEffect(() => {
    setChartReady(false);setChartError('');
    if(report||!custom||(!building&&editorTab!=='dsl')||!chart.current||noValues||needsQuery)return;
    chart.current.replaceChildren();
    let disposed = false;
    async function render() {
      try {
        const parsed = JSON.parse(displaySpec);
        const forbidUrl = (node: unknown): boolean => !!node && typeof node === 'object' && (Array.isArray(node) ? node.some(forbidUrl) : Object.entries(node).some(([k, v]) => k === 'url' || k === 'href' || forbidUrl(v)));
        if (forbidUrl(parsed)) throw new Error("Prototype charts use named project datasets only. External URLs and links are not loaded.");
        const embed = (await import('vega-embed')).default;
        if (disposed || !chart.current) return;
        view.current?.finalize();
        const result = await embed(chart.current, { ...parsed, datasets: { ...parsed.datasets, comparison: grouped, observations: chartRows(comparisonRows,group), code_runs:codeData, query_result: queryResult ?? [] } }, { actions: false, renderer: 'svg' });
        if (disposed) { result.view.finalize(); return; }
        view.current = result.view;setChartReady(true);
        result.view.addEventListener('click', (_event, item) => { const label = item?.datum?.label; if (showDefault&&typeof label === 'string') setSelectedGroup(label); });
        setChartError('');
      } catch (error) { if (!disposed) setChartError(error instanceof Error ? error.message : "Could not render the chart."); }
    }
    void render();
    return () => { disposed = true; view.current?.finalize(); view.current = null; };
  }, [custom,editorTab,report,displaySpec,grouped,comparisonRows,queryResult,noValues,needsQuery,showDefault,group,codeData,building]);
  const useTemplate=(key:string)=>{
    if(key==='Current builder chart')setMetric(builder.y);
    const next=key==='Current builder chart'?built.spec:chartTemplate(key,metric,allMetrics[metric],queryResult);
    setKeepDraft(key!=='Current builder chart');setSpec(next);setAppliedSpec(next);setSelectedGroup('');
  };
  const changeMetric=(value:string)=>{
    setMetric(value);
    const template=['Task run dots','Group distribution','Group means'].find(k=>spec===chartTemplate(k,metric,allMetrics[metric]));
    if(template){
      const next=chartTemplate(template,value,allMetrics[value]||value);
      setSpec(next);setAppliedSpec(next);
    }
  };
  const applyChart=()=>{
    try{JSON.parse(spec);setAppliedSpec(spec);setSelectedGroup('')}
    catch{notify('Check the JSON syntax before running the chart.')}
  };
  const runQuery = async () => {
    const version=++queryVersion.current;
    setSqlBusy(true); setQueryError('');
    try {
      const sql = query.trim().replace(/;$/, '');
      if (!/^SELECT\s/i.test(sql) || /;|`|\b(INTO|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|ATTACH|DETACH|REQUIRE|IMPORT|EXPORT|EXEC|CALL|FUNCTION|CSV|JSON|XLS|XLSX|TXT|FILE|HTML|LOCALSTORAGE)\b/i.test(sql)) throw new Error("Run a single read-only SELECT query using observations, coding, and external_data.");
      const alasql = (await import('alasql')).default;
      if(version!==queryVersion.current)return;
      const db = new alasql.Database();
      const tables = db.tables as Record<string, { data: Row[] }>;
      db.exec('CREATE TABLE observations'); tables.observations.data = comparisonRows;
      const linked=new Set(study.observations.flatMap(o=>[...linkedClips(study,o)]));
      db.exec('CREATE TABLE coding'); tables.coding.data = data.evidence.filter(e => inScope.has(e.id) && comparisonRows.some(r => r.observation_id === e.observationId && r.coding_included)).map(e => ({ evidence_id:e.id, linked_to_submission:linked.has(e.id), codebooks:[...new Set(scopedAssignments.filter(a=>a.evidenceId===e.id).map(a=>streamOf(study.codes.find(c=>c.id===a.codeId)!)))].join(', '), observation_id: e.observationId, kind: e.end === undefined ? 'point' : 'interval', start_s: e.start, end_s: e.end ?? null, recording_ids: (e.recordingIds ?? []).join(', '), source_times: JSON.stringify(e.mediaTimes ?? []), memo: e.memo }));
      // Older saved queries may explicitly select the previous column name.
      if(/\bstreams\b/i.test(sql))for(const row of tables.coding.data)row.streams=row.codebooks;
      db.exec('CREATE TABLE external_data'); tables.external_data.data = external?.rows ?? [];
      const result = db.exec(sql) as Row[];
      if (!Array.isArray(result) || result.some(r => !r || typeof r !== 'object' || Array.isArray(r))) throw new Error("The query must return tabular records.");
      const table=result.map(row=>Object.fromEntries(Object.entries(row).map(([key,value])=>[key,
        value==null?null:typeof value==='string'||typeof value==='boolean'||Number.isFinite(value)?value:String(value)])));
      setQueryResult(table);setEditorTab('sql');notify(`Query complete · ${table.length} rows`);
    } catch (error) { setQueryResult(null); setQueryError(error instanceof Error ? error.message : "Query failed."); }
    finally { setSqlBusy(false); }
  };
  const saveView = () => {
    const v: SavedView = { editor:editorTab==='templates'?'builder':editorTab,builder,preview:preview&&!choice,readings,bookFilter,plans:picked,stream,id: uid('view'), name: viewName.trim(), group, metric:activeMetric, participant:participantIds[0]??'', task:taskNames[0]??'', participantIds, taskNames, condition, weighting, codeId, datasetId, tags: [...filterTags], spec: displaySpec, query };
    setStudy(p => ({ ...p, views: [...p.views, v] })); setSaving(false); setViewName(''); notify("View saved. Results will be recalculated when the data changes.");
  };
  const loadView = (id: string) => {
    const source = study.views.find(x => x.id === id); if (!source) return;
    let v:SavedView=source;
    if (!allMetrics[v.metric] && !metrics[v.metric] && !study.datasets.some(d => d.id === v.datasetId)) { notify("The dataset used by this view was removed. Select another dataset."); return; }
    if(v.stream?.startsWith('clip-choices:')){
      const key=v.stream.slice('clip-choices:'.length,-2);
      const migrated=[...relations(study,true)].filter(([,ms])=>ms.length>1&&ms[0].tag.relation?.kind==='choice'&&streamOf(ms[0].code)===key);
      if(migrated.length){const side=v.stream.endsWith(':1')?1:0;v={...v,stream:key,readings:migrated.map(([id,ms])=>[id,ms[side].tag.id])}}
    }
    if(v.stream&&!versionOptions(planStudy(study,v.plans??[])).some(x=>x.key===v.stream)&&!streamsOf(study).includes(v.stream)){notify('This saved version is no longer available.');return}
    setPreview(v.preview===true);setReadings(v.readings??[]);setBookFilter(v.bookFilter??"");setPlans(v.plans??[]);setStream(v.stream??'');setFilterTags(v.tags ?? (v.tag ? [v.tag] : [])); setParticipants(v.participantIds??(v.participant?[v.participant]:[])); setTasks(v.taskNames??(v.task?[v.task]:[])); setCondition(v.condition); setGroup(v.group); setMetric(v.metric); setWeighting(v.weighting); setCodeId(v.codeId); setDatasetId(v.datasetId); setSpec(v.spec); setAppliedSpec(v.spec); setQuery(v.query);setQueryResult(null);const valid=isBuilder(v.builder);
    setBuilder(valid?v.builder!:preset('bar'));
    setKeepDraft(v.editor!=='builder');
    setEditorTab(v.editor==='builder'&&valid?'builder':v.editor==='sql'?'sql':'dsl');
    notify(v.editor==='sql'||v.spec.includes('"query_result"')?'View restored. Run SQL to refresh the results.':'View restored.');
  };

  const roles=new Map<string,string>();
  for(const a of video.assignments)if(a.relation?.kind==='choice')roles.set(a.id,a.relation.rank?'Alternative':'Primary');
  const reportStudy={...data,assignments:scopedAssignments,codes:study.codes.filter(c=>scopeIds.has(c.id)||codeId==='all'&&(baseStream?streamOf(c)===baseStream:!bookFilter?primaryCode(study,c):bookOf(c)===bookFilter))};
  const scopeLabel=[preview&&!choice?'Preview':'Completed tasks only',choice?.label||versionLabel,!choice&&!versionLabel&&(bookFilter||(!baseStream&&'Project codes')),study.codes.find(c=>c.id===codeId)?.label,roles.size?[...roles.values()].includes('Alternative')?'Selected alternatives':'Primary choices':''].filter(Boolean).join(' · ');
  const pages=[['Frequency',ChartColumn],['Timeline',ChartGantt],['Transitions',ArrowRightLeft],['Share',ChartPie],['Agreement',Users],['Statistics',ChartNoAxesCombined],['Compare',SlidersHorizontal],['Data',Database]] as const;
  const empty=!included.size&&(!preview||!!choice);
  const emptyScope=<div className="qa-empty"><strong>No completed tasks in this selection</strong><p>Mark codebooks complete in Workspace or include coding in progress.</p><button className="qv-button" onClick={()=>{setPreview(true);if(choice)selectScope(bookFilter,baseStream)}}>Show current preview</button></div>;

  const datasetControl=study.datasets.length>0&&<label>Dataset<select aria-label="External dataset" value={datasetId} onChange={e => { setDatasetId(e.target.value); if (metric.startsWith('external_')) changeMetric('mark_count'); if(builder.y.startsWith('external_')||builder.x.startsWith('external_'))setBuilder(preset('bar')); }}><option value="">No external dataset</option>{study.datasets.map(d => <option key={d.id} value={d.id}>{d.name} · {d.grain === 'participant' ? "Participant-level" : "Observation-level"}</option>)}</select></label>;
  const measureControls=<>{datasetControl}<label>Measure<select aria-label="Comparison measure" value={metric} onChange={e=>changeMetric(e.target.value)}>
    {Object.entries(allMetrics).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></>;
  const taskDetails=compare&&!report&&(!custom||editorTab!=='templates')&&<details className="qv-details"><summary>Inspect task data</summary><DataTable rows={comparisonRows.map(r=>({Participant:participantLabel(study,String(r.participant)),...(hasCondition?{Condition:r.condition}:{}),Task:taskLabel(study,String(r.task)),Complete:r.coding_reviewed?'Yes':'No',Value:r[activeMetric]??null}))}/><button className="qv-button" onClick={() => download(preview&&!choice?'analysis-preview.csv':'analysis-observations.csv',toCsv(tableRows.filter(r=>preview&&!choice||r.coding_reviewed)), 'text/csv')}><ArrowDownToLine size={14}/>Export analysis table</button></details>;
  const addResult:AddResult=result=>{
    const snapshotScope=[scopeLabel,participantIds.map(id=>participantLabel(study,id)).join(', ')||'All participants',taskNames.map(t=>taskLabel(study,t)).join(', ')||'All tasks',
      condition,...filterTags,dimension,(stats||custom&&(!building||builder.y.startsWith('external_')||builder.x.startsWith('external_')))&&external?.name,...new Set(comparisonRows.map(r=>r.clip_choices).filter(Boolean))].filter(Boolean).join(' · ');
    const scoped=rows.filter(r=>r.coding_included);
    const progress=result.title==='Coding progress';
    const bookComparison=result.title.startsWith('Codebook comparison · ');
    const coverage=bookComparison?'Paired reviewed tasks':agreementView?'Reviewed coder tracks':progress?rows.length+' selected runs':
      [bookFilter,dimension,'Coding coverage '+scoped.length+' of '+rows.length+' selected runs'].filter(Boolean).join(' · ');
    const definition=study.codes.filter(c=>scopeIds.has(c.id)&&!c.archived).map(c=>[c.label,c.definition].filter(Boolean).join(' — ')).join('\n');
    pick({restricted:true,...result,id:uid('analysis'),created:new Date().toISOString(),scope:agreementView?[bookFilter,dimension,'Reviewed coder tracks'].join(' · '):snapshotScope,
      coverage,definition,preliminary:!agreementView&&!bookComparison&&scoped.some(r=>!r.coding_reviewed)});

  };
  const addChart=async()=>{
    const active=view.current;
    if(!active)return;
    try{
      const image=await active.toImageURL('png',2);
      if(view.current!==active)return;
      if(building)addResult({origins:measureOrigins(plotted,video,[builder.y,...builder.kind==='scatter'?[builder.x]:[]]),title:built.label+' · '+chartKinds[builder.kind],note:chartNote,rows:[],image,method:displaySpec,
        restricted:group!=='overall'||[builder.x,builder.row&&builder.kind==='heat'?builder.row:'',builder.color].some(x=>['participant','group'].includes(x))||builder.y.startsWith('external_')||builder.x.startsWith('external_')});
      else if(appliedSpec===built.spec)addResult({title:built.label+' · '+chartKinds[builder.kind],note:'Generated with Chart Builder',rows:[],image,method:appliedSpec});
      else addResult({title:'Vega-Lite chart',method:appliedSpec+(appliedSpec.includes('"query_result"')?'\n'+query:''),note:needsQuery||appliedSpec.includes('"query_result"')?'SQL query result':showDefault?allMetrics[metric]+' · Mean per '+(weighting==='participant'?'participant':'task run'):appliedSpec.includes('"observations"')?'Task runs · '+dimension:'Custom visualization',rows:[],image});
    }catch{notify('Could not capture the chart. Try a smaller chart.')}
  };
  const splitControl=<label className="qx-compare">{building?'Split by':'Compare by'}
          <select aria-label={building?'Split by':'Compare by'} value={group} onChange={e=>{
            const next=e.target.value;
            setGroup(next);
            update({left:'',right:'',frequency:config.frequency==='Box plot'?'Box plot':next!=='overall'&&sections(available,[],next).length>=5?'Heatmap':'Bars'});
          }}>
            <option value="overall">Overall</option>
            <option value="participant" disabled={!groups.participant}>{groups.participant||(context.people?'Participant · only 1 with data':'Participant · no data')}</option>
            <option value="task" disabled={!groups.task}>{groups.task||(context.tasks?'Task · only 1 with data':'Task · no data')}</option>
            {Object.entries(groups).filter(([id])=>!['overall','participant','task'].includes(id)).map(([id,label])=><option key={id} value={id}>{label}</option>)}
          </select>
        </label>;
  const selectBuilder=(settings:Builder)=>{
    setBuilder(settings);setEditorTab('builder');setSelectedGroup('');
  };
  const advancedMode=editorTab==='sql'||editorTab==='dsl';
  return <FigureContext.Provider value={addResult}><div className="qa">
    <div className="se-tabs se-analysis"><button aria-pressed={!report} onClick={()=>setReport(false)}>Video analysis</button><button aria-pressed={report} onClick={editFinding}>Evidence &amp; reporting{findings.length?' · '+findings.length:''}</button></div>
    <StageAssist stage={report?'reporting':'analysis'} view={report?page:custom?'Custom':mode}/>
    {added&&<div className="qr-saved"  role="status">Added to {findings.find(f=>f.id===added)?.title||'finding'}
      <button className="qv-text-button" onClick={editFinding}>View finding →</button><button className="qv-icon-button" aria-label="Dismiss" onClick={()=>setAdded('')}><X size={15}/></button></div>}
    {pending!==undefined&&<FindingDialog study={study} active={active} result={pending} close={()=>pick(undefined)} save={saveFinding}/>}
    {!report&&!dataView&&!agreementView&&<ProgressGrid rows={tableRows} study={study} selected={evidenceObservation} select={setEvidenceObservation}/>}
    {!report&&!dataView&&!agreementView&&selectedObservation && <div className="qv-observation-evidence"><div className="qv-panel-heading"><strong>{participantLabel(study,selectedObservation.participantId)} · {conditionTask(selectedObservation,study)}</strong><button className="qv-button" onClick={() => openEvidence(selectedObservation.id)}>Open in Workspace <ArrowUpRight size={13}/></button><button className="qv-icon-button" aria-label="Close task details" onClick={()=>setEvidenceObservation('')}><X size={15}/></button></div>{selectedObservation.outcome&&<div className="qr-submission"><button className="analysis-result" onClick={()=>inspect(selectedObservation.id)}><Result study={study} o={selectedObservation}/><span data-html2canvas-ignore>Inspect outcome ↗</span></button><AddFigure target=".qr-submission" origins={()=>rowOrigins([{participant:selectedObservation.participantId,task:selectedObservation.task}])} title="Task outcome" note={[participantLabel(study,selectedObservation.participantId),conditionTask(selectedObservation,study)].join(" · ")}/></div>}{supportingQuotes.length>0&&<details className="se-analysis-quotes" open>
          <summary>Linked excerpts · {supportingQuotes.length}</summary>
          {supportingQuotes.map(row=><article key={row.id}>
            <small>{[row.source,row.recording,row.file,row.range,row.code?.label].filter(Boolean).join(' · ')}</small>
            <blockquote>{row.quote}</blockquote>
            <div>{row.links?.map(id=>{
              const mark=activeClips.get(id);
              return mark?.clip&&mark.task&&<ClipActions key={id} study={study} task={mark.task} clip={mark.clip} preferred={row.recordingIds[0]} open={openEvidence} label={[mark.source,mark.range,mark.recording].filter(Boolean).join(' · ')}/>;
            })}</div>
          </article>)}
        </details>}{data.evidence.filter(e => inScope.has(e.id) && e.observationId === selectedObservation.id).map(e => <div className="qa-evidence-row" key={e.id}><ClipActions study={study} task={selectedObservation} clip={e} open={openEvidence}/><span>{scopedAssignments.filter(a => a.evidenceId === e.id).map(a => study.codes.find(c => c.id === a.codeId)?.label).join(' / ')}</span><p><small>Coded on {recordingDisplayNames(taskRecordings,codedIds(taskRecordings,e))||'unspecified recording'}</small>{e.memo&&<><br/>{e.memo}</>}</p></div>)}</div>}
    <section className="qv-panel qa-main">
      {report&&<ReportNav page={page} go={p=>{go(p);setAdded('')}}/>}
      {report&&page!=='Evidence library'?<Reporting options={exportOptions} setOptions={setExportOptions} study={study} setStudy={setStudy} page={page} go={go} active={active} select={select} add={pick} analyze={()=>{setReport(false);if(mode==='Data')setMode('Frequency')}} open={openEvidence} notify={notify}/>:<>
      {!report&&<div className="se-tabs qa-tabs">{pages.map(([page,Icon])=><button key={page} aria-pressed={mode===page} onClick={()=>{setMode(page);setSelectedGroup('')}}><Icon size={15}/>{page==='Compare'?'Custom':page}</button>)}</div>}
      <AnalysisSelection study={study} candidateRows={dataView||report?undefined:candidateRows} participantIds={participantIds} taskNames={taskNames} setParticipants={setParticipants} setTasks={setTasks}
        conditionFilter={hasCondition&&
          <select className="qa-condition" aria-label="Filter conditions" value={condition} onChange={e=>setCondition(e.target.value)}>
            <option value="">All conditions</option>
            {[...new Set(study.observations.map(o=>o.condition))].map(t=><option key={t} value={t}>{conditionName(t)||'No condition'}</option>)}
          </select>}>
        {!dataView&&!building&&(!custom||report||editorTab!=='templates')&&splitControl}
        <button className="qv-text-button qa-more" aria-expanded={more} onClick={()=>setMore(!more)}>
          <Filter size={14}/>More filters{advanced.length?' · '+advanced.join(' · '):''}
        </button>
        {(narrowed||advanced.length>0)&&<button className="qv-text-button" onClick={()=>{
          resetSelection();
          if(!agreementView&&!dataView){setCodeId('all');setPlans([]);update({branch:[]})}
        }}>Clear filters</button>}
      </AnalysisSelection>
      {more&&<div className="qa-filters">
        <ParticipantTagFilter study={study} selected={filterTags} onChange={setFilterTags}/>
      {!agreementView&&!dataView&&<>
      <label className="qx-compare">Code<select aria-label="Code scope" value={codeId} onChange={e=>{setCodeId(e.target.value);update({branch:[]})}}><option value="all">All active codes</option>{codes.map(c => <option key={c.id} value={c.id}>{!stream&&study.codes.some(x=>x.book&&x.book!=="Main")?streamOf(c)+" · ":""}{c.label}{parentIds.has(c.id)?" · Parent":""}{c.archived ? "  · Archived" : ''}</option>)}</select></label>
    {!choice&&<AnalysisPlans study={study} book={bookFilter} value={plans} change={v=>{setPlans(v);setReadings([])}}/>}
      </>}
      </div>}
      {!dataView&&<div className="qa-scope">
        {scope&&<>
          {options.books.length>1&&<label className="qx-compare">Codebook
            <select aria-label="Analysis codebook" value={scope.book} onChange={e=>selectScope(e.target.value,'')}>
              {options.books.map(b=><option key={b}>{b}</option>)}
            </select>
          </label>}
          {!agreementView&&choices.some(v=>v.pair.stream===scope.key)&&<label className="qx-compare">Version<select aria-label="Analysis version" value={stream} onChange={e=>selectScope(scope.book,e.target.value)}>
            <option value={scope.key}>Current timeline</option>{choices.filter(v=>v.pair.stream===scope.key).map(v=><option key={v.key} value={v.key}>{v.label}</option>)}
          </select></label>}
        </>}
        {agreementView?<span>Reviewed coder tracks only{inferred?' · '+inferred:''}</span>:<>

        {!choice&&<select aria-label="Coding scope" value={preview?'preview':'complete'} onChange={e=>setPreview(e.target.value==='preview')}>
          <option value="preview">Include in progress</option><option value="complete">Complete only</option>
        </select>}
        {(!compare||report)&&<span className="qa-included" role="status">{inferred&&<b>{inferred} · </b>}{available.length} of {rows.length} task {rows.length===1?'run':'runs'} included</span>}
        {compare&&!report&&<span role="status">{inferred&&<b>{inferred} · </b>}{building?runCount+' task '+(runCount===1?'run':'runs')+' shown':available.length+' valid '+(available.length===1?'value':'values')}</span>}
        {choice&&<span>Reviewed tracks only</span>}
      {!choice&&<ReadingFilter study={projected} stream={scope?.key} book={bookFilter} tasks={preview?tasks:complete} picks={readings} setPicks={setReadings}/>}
      </>}
      </div>}
      {!rows.length&&narrowed&&!report&&!dataView?<div className="qa-empty"><strong>No task runs match these filters</strong>
        <button className="qv-text-button" onClick={resetSelection}>Show all participants and tasks</button></div>:
      report?<SourceReport pick={pick} onSessionChange={setReportSession} key={JSON.stringify([bookFilter,baseStream])} comparison={{by:group,dimension,rows:eligible}} roles={roles} complete={complete} preview={preview&&!choice} reading={scopeLabel} study={reportStudy} filter={{participantIds,taskNames,condition,tags:filterTags,taskIds:preview&&!choice?undefined:complete}} openEvidence={openEvidence}/>:agreementView?<Agreement key={baseStream} study={study} pairs={pairs} pair={pair} setPair={setPair} sources={sources} rows={rows} by={group} dimension={dimension}/>:dataView?<>
        <AnalysisImport study={study} templateTasks={tasks} templatePeople={taskNames.length||condition?new Set(rows.map(r=>String(r.participant))):
          new Set(study.participants.filter(p=>(!participantIds.length||participantIds.includes(p.id))&&matchesTags(p.tags,filterTags)).map(p=>p.id))} link={d=>{setStudy(s=>({...s,datasets:[...s.datasets,d]}));setDatasetId(d.id);const first=externalMetrics(d).find(k=>!['external_trial','external_execution_order'].includes(k));if(first){setMetric(first);const next=chartTemplate('Task run dots',first,d.name+' · '+first.slice(9));setSpec(next);setAppliedSpec(next)}setWeighting(d.grain==='participant'?'participant':'observation');setMode('Statistics');notify('Dataset linked. Choose a measure in Statistics.')}}/>
        <div className="qa-line qa-bottom"><span>Custom analysis</span><button className="qv-button" onClick={()=>{setMode('Compare');selectBuilder(builder)}}>Chart Builder</button></div>
      </>:stats?<><Statistics video={video} rows={comparisonRows} by={group} dimension={dimension} metric={metric} metrics={allMetrics}
        groups={groups} choose={setGroup} controls={measureControls} add={addResult}/>{taskDetails}</>:custom?<>
      {!preview&&clipComparison&&<div className="clip-totals" role="status">
        <AddFigure target=".clip-totals" origins={()=>rowOrigins(clipComparison.runs)} disabled={!clipComparison.count} title="Clip choices" note="Primary and selected readings across completed runs"/>
        <div><strong>{codeId==='all'?baseStream||bookFilter||'All active codes':codes.find(c=>c.id===codeId)?.label}</strong>
          <small>{clipComparison.count?clipComparison.count+' completed '+(clipComparison.count===1?'task':'tasks')+' with switched clips':'Complete the affected tasks to compare results.'}</small></div>
        {!!clipComparison.count&&(['primary','selected'] as const).map(side=>{
          const {seconds,points}=clipComparison[side];
          return <div key={side}><small>{side==='primary'?'Primary':'Your selection'}</small>
            <strong>{+seconds.toFixed(3)} s · {points} {points===1?'event':'events'}</strong></div>;
        })}
      </div>}
      {combined&&<div className="version-context"><strong>Parent coverage</strong><span>{combined.map(c=>c.label).join(' + ')} · Overlapping time counts once.</span></div>}
      {choice&&<div className="version-context"><strong>{choice.label}</strong>
        <span>{choice.pair.kind==='coders'?rows.filter(r=>r.coding_source==='Saved').length+' of '+rows.length+' tasks have coder tracks':rows.filter(r=>r.coding_source!=='Original').length+' compared · '+rows.filter(r=>r.coding_source==='Original').length+' unchanged'}</span>
        <Help label="Version coverage">{choice.pair.kind==='coders'?'Only reviewed tasks from these coders contribute. Missing tracks never inherit the working timeline.':'The selected reading applies where available. Other tasks keep their original coding. Only reviewed tasks contribute to coding statistics.'}</Help>
        <button className="qv-text-button" onClick={()=>setStream(versionKey(choice.pair,1-choice.side))}>Switch to {choice.pair.labels[1-choice.side]} →</button>
      </div>}
    <section className="qs-work">
      <div className="qs-line qb-toolbar">
        <div className="qa-options">
          <button aria-pressed={building} onClick={()=>selectBuilder(builder)}><PanelsTopLeft size={15}/>Chart Builder</button>
          <button aria-pressed={editorTab==='templates'} onClick={()=>{setEditorTab('templates');setSelectedGroup('')}}><LayoutGrid size={15}/>Templates</button>
          <button aria-pressed={advancedMode} onClick={()=>{if(!advancedMode){if(!keepDraft)useTemplate('Current builder chart');setEditorTab('dsl')}}}><SquareCode size={15}/>Advanced</button>
        </div>
        <div className="qs-actions">{study.views.length>0&&<select aria-label="Load a saved view" value="" onChange={e=>loadView(e.target.value)}><option value="">Saved views ({study.views.length})</option>{study.views.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select>}
          {editorTab!=='templates'&&<button className="qv-button" disabled={editorTab==='dsl'&&spec!==appliedSpec} onClick={()=>setSaving(true)}><BookmarkPlus size={14}/>Save view</button>}
        </div>
      </div>
      {editorTab==='templates'?<TemplateGallery pick={selectBuilder}/>:building?
        <ChartBuilderPanel b={builder} set={selectBuilder} reset={()=>{setGroup('overall');selectBuilder(preset('bar'))}} metrics={allMetrics} condition={conditionLabel} split={splitControl}
          dataset={datasetControl} title={built.label} caption={chartEmpty?'':chartNote} ready={chartReady&&!chartEmpty} add={addChart}
          exportSvg={async()=>{if(view.current)download('chart.svg',await view.current.toSVG(),'image/svg+xml')}}>
          {chartError&&<div className="qv-error" role="alert">{chartError}</div>}
          {chartEmpty?<div className="qa-empty"><strong>No values for this chart</strong><p>Choose a different measure or broaden the selection.</p>
            <button className="qv-text-button" onClick={()=>setEditorTab('templates')}>Browse templates</button></div>:<div className="qv-chart" ref={chart}/>}
        </ChartBuilderPanel>:<>
      <div className="qs-line">
        <div className="qa-options">
          <button aria-pressed={editorTab==='dsl'} onClick={()=>setEditorTab('dsl')}><Braces size={14}/> Vega-Lite</button>
          <button aria-pressed={editorTab==='sql'} onClick={()=>setEditorTab('sql')}><Code2 size={14}/> SQL</button>
        </div>
        {editorTab==='dsl'&&(spec.includes('"comparison"')||['Task run dots','Group distribution'].some(key=>spec===chartTemplate(key,metric,allMetrics[metric])))&&<>{measureControls}
          {spec.includes('"comparison"')&&<label>Average by<select aria-label="Aggregation unit" value={weighting} onChange={e=>setWeighting(e.target.value)}>
            <option value="observation">Task run</option><option value="participant">Participant</option>
          </select></label>}
        </>}
        {editorTab==='dsl'&&<span className="qs-caption">{keepDraft?'Custom draft · Load Current builder chart to replace it.':'Generated from Chart Builder. Edits stay in Advanced.'}</span>}
        {editorTab==='sql'&&datasetControl}
      </div>
      <div className="qs-editor">
        <div>
          <div className="qs-line">
            <select aria-label="Load template" value="" onChange={e=>{
              const key=e.target.value;
              if(!key)return;
              if(editorTab==='dsl')useTemplate(key);
              else {queryVersion.current++;setQuery(sqlTemplates[key as keyof typeof sqlTemplates]);setQueryResult(null);setQueryError('')}
            }}>
              <option value="">Load template…</option>
              {(editorTab==='dsl'?['Current builder chart','Task run dots','Group distribution','Group means',...queryFields(queryResult??[])?['SQL result']:[]]:Object.keys(sqlTemplates))
                .map(k=><option key={k}>{k}</option>)}
            </select>
            {editorTab==='dsl'?<button className="qv-button qv-primary" onClick={applyChart}><Play size={13}/>Run chart</button>:
              <button className="qv-button qv-primary" disabled={sqlBusy} onClick={()=>void runQuery()}><Play size={13}/>{sqlBusy?'Running…':'Run query'}</button>}
          </div>
          {editorTab==='dsl'?<textarea className="qv-code-editor" aria-label="Vega-Lite DSL" spellCheck={false} value={spec} onChange={e=>{setKeepDraft(true);setSpec(e.target.value)}}/>:
            <textarea className="qv-code-editor qv-sql-editor" aria-label="SQL query" value={query} spellCheck={false} onChange={e=>{queryVersion.current++;setQuery(e.target.value);setQueryResult(null);setQueryError('')}}/>}
          <details className="qs-fields"><summary>Data sources &amp; fields</summary>
            <p><b>observations</b> · One row per selected task run. Missing coding values stay blank.</p>
            <code>{[...new Set([...(editorTab==='dsl'?['analysis_group','run_index']:[]),...comparisonRows.flatMap(Object.keys)])].join(', ')}</code>
            {editorTab==='dsl'?<>
              <p><b>code_runs</b> · One row per code used in this selection and included run. Includes code, code_id and per-code measures.</p>
              <p><b>comparison</b> · Group means using Compare by and the selected measure.</p>
              <code>label, value, n, participants, missing, observation_ids</code>
              <p><b>query_result</b> · Run SQL first to use its columns.</p>
              <code>{Object.keys(queryResult?.[0]??{}).join(', ')}</code>
            </>:<>
              <p><b>coding</b> · One row per included clip or point. Join on observation_id.</p>
              <code>observation_id, evidence_id, kind, start_s, end_s, codebooks, recording_ids, source_times, linked_to_submission, memo</code>
              <p><b>external_data</b> · Original linked table, unfiltered.</p>
              <code>{Object.keys(external?.rows[0]??{}).join(', ')||'Link a dataset in Data.'}</code>
            </>}
          </details>
        </div>
        <div className="qs-preview">
          {editorTab==='dsl'?<>
            <div className="qs-line"><strong>Chart preview</strong>
              <div className="qs-actions">
                <button className="qv-button" disabled={!chartReady||spec!==appliedSpec||needsQuery} onClick={addChart}><FilePlus2 size={14}/>Add to report</button>
                <button className="qv-icon-button" disabled={!chartReady||spec!==appliedSpec||needsQuery} aria-label="Export chart as SVG" onClick={async()=>{if(view.current)download('comparison.svg',await view.current.toSVG(),'image/svg+xml')}}><ArrowDownToLine size={16}/></button>
              </div>
            </div>
            {spec!==appliedSpec&&<p role="status">Run chart to preview your edits.</p>}
            {chartError&&<div className="qv-error" role="alert">{chartError}</div>}
            {needsQuery?<p>Run your SQL query to refresh this chart.</p>:noValues?<p>No values for this measure. Change the selection or measure.</p>:<div ref={chart} className="qv-chart"/>}
            {showDefault&&!noValues&&<p>Mean per {weighting==='participant'?'participant':'task run'}. Select a bar to inspect the runs.</p>}
            {appliedSpec===chartTemplate('Task run dots',metric,allMetrics[metric])&&!noValues&&<p>Each dot represents one task run. Hover for the participant and task.</p>}
          </>:<>
            <div className="qs-line"><strong>Query results{queryResult?' · '+queryResult.length+' rows':''}</strong>
              {!!queryResult?.length&&<div className="qs-actions">
                {queryFields(queryResult)&&<button className="qv-text-button" onClick={()=>{useTemplate('SQL result');setEditorTab('dsl')}}>Visualize</button>}
                <button className="qv-button" onClick={()=>addResult({title:'SQL results',note:'Read-only query',method:query,rows:queryResult})}><FilePlus2 size={14}/>Add to report</button>
                <button className="qv-icon-button" aria-label="Export results" onClick={()=>download('query-result.csv',toCsv(queryResult),'text/csv')}><ArrowDownToLine size={15}/></button>
              </div>}
            </div>
            {queryError?<div className="qv-error" role="alert">{queryError}</div>:queryResult?<DataTable rows={queryResult}/>:<p>Run the query to preview rows here. Results with a label and a number can open in Vega-Lite.</p>}
          </>}
        </div>
      </div>
      </>}
    </section>
      {selectedGroup&&<div className="qa-panel"><div className="qa-line"><strong>{selectedGroup} · {visibleRows.length} {visibleRows.length===1?'task run':'task runs'}</strong><button className="qv-text-button" onClick={()=>setSelectedGroup('')}>Clear selection</button></div>
        <div className="qa-key">{visibleRows.map(r=><button className="qv-button" key={String(r.observation_id)} onClick={()=>openEvidence(String(r.observation_id))}>{participantLabel(study,String(r.participant))} · {conditionTask({condition:String(r.condition??''),task:String(r.task??'')},study)} {repeatLabel(repeats,String(r.observation_id))}</button>)}</div></div>}
      {taskDetails}
    {saving && <div className="qv-modal-backdrop"><section className="qv-modal" role="dialog" aria-modal="true" aria-label="Save view"><button className="qv-modal-close" aria-label="Close" onClick={() => setSaving(false)}><X size={20}/></button><h2>Save analysis view<Help label="Saved view">Saves the chart settings and filters. Reopen a view to use current data. Report snapshots keep the original results.</Help></h2><label className="qv-field">View name<input value={viewName} onChange={e => setViewName(e.target.value)} placeholder="For example: A/B comparison for route planning"/></label><button className="qv-button qv-primary" disabled={!viewName.trim()||editorTab==='dsl'&&spec!==appliedSpec} onClick={saveView}><Save size={15}/>Save</button></section></div>}
      </>:empty?emptyScope:!included.size&&narrowed?<div className="qa-empty">
        <strong>No coding in this selection</strong>
        <p>Check the selected participants, tasks and codebook. Unstarted runs are excluded from the chart.</p>
        <button className="qv-text-button" onClick={resetSelection}>Show all participants and tasks</button>
      </div>:mode==='Timeline'?<OverlapAnalysis by={group} eligible={eligible} open={openEvidence} study={video} tasks={included} book={bookFilter||(baseStream&&codes.length?bookOf(codes[0]):'')} stream={baseStream}/>:<Patterns scope={scope} by={group} dimension={dimension} config={config} update={update} rows={eligible} study={video} mode={mode} open={openEvidence} preview={preview&&!choice}/>}
    </>}
    </section>
  </div></FigureContext.Provider>;
}

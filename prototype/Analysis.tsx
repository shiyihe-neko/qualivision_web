import {reportDisplayStudy} from './reportAliases';
import {projectCodingPlans,readCodingProjection} from './analysisEngine';
import {analysisDependencies} from './analysisDependencies';
import {bookIdentity,measureLabel,resolveBookLabel,resolveStreamLabel} from './identityRegistry';
import {withTimeDefinition,taskTime,type TimeDefinition} from './measureDefinitions';
import {useSetting,LivePreview,LiveChart,ReportRuntime,useRefresh} from './LiveReport';
import {liveReference,type ReportRecipe} from './reportRecipe';
import {captureComparisonInputs} from './comparisonInputs';
import {clusterOptions,clusterRows,clusterSourceStatus,type ClusterSet,type GroupDestination} from './clusterGroups';
import {ChartComparisonPanel} from './ChartComparisonPanel';
import {builderSelection,measureSelection,type ChartSelection} from './chartSelection';
import {participantLabel,taskLabel} from './model';
import {conditionTask,selectedConditions} from './taskContext';
import {FigureContext,AddFigure} from './AddFigure';
import {StageAssist} from './Research';
import {attach,draftFor,rowOrigins,measureOrigins,defaultReportOptions} from './reporting';
import {Reporting,ReportNav,FindingDialog,type ReportPage} from './FindingWorkspace';
import type {AnalysisResult} from './model';
import {ChartBuilderPanel,TemplateGallery} from './ChartBuilderPanel';
import {buildChart,byCode,chartKinds,codeRuns,isBuilder,preset,patchBuilder,dimensions,type Builder} from './chartBuilder';
import {PanelsTopLeft,LayoutGrid,SquareCode} from 'lucide-react';
import {LinkedAnalysis} from './LinkedMeasuresPanel';
import {matchOutcome,type LinkCodes} from './linkedAnalysis';
import {Statistics} from './StatisticsPanel';
import type {AddResult} from './ResultTable';
import {chartRows,chartTemplate,queryFields,sqlTemplates} from './customTemplates';
import {FilePlus2,ChartNoAxesCombined} from 'lucide-react';
import {AnalysisSelection,type AnalysisFilters} from './AnalysisSelection';
import {Patterns} from './ComparisonCharts';
import {initialSettings,type Settings,frequencyLayout,sections,analysisOptions,comparisonOptions,selectedRuns,runContext} from './comparison';
import {coderSources} from './analysisPatterns';
import {ProgressGrid,Agreement} from './PatternViews';
import {AnalysisImport} from './AnalysisImport';
import {ArrowRightLeft,Users,ChartGantt,SlidersHorizontal} from 'lucide-react';
import './analysis.css';
import {ClipActions} from './ClipActions';
import {recordingDisplayNames,codedIds} from './recordingEvidence';
import SourceReport from './SourceReport';
import {EvidenceInspection} from './OmissionInspector';
import {collectEvidence} from './sourceEvidence';
import {linkedClips} from './workspaceData';
import {Cooccurrence,Temporal} from './ExploreViews';
import {ExploreStats,type ClusterSetup} from './ExploreStats';
import {StatisticsStart,type StatStart} from './StatisticsStart';
import {statisticsSources,availableStatMetrics,selectionRows,isCodingVariable,statisticsInputScope,type StatVariable} from './statisticsData';
import {useAnalysisState,useViewScroll} from './analysisContext';
import {OverlapAnalysis} from './OverlapAnalysis';
import {CodingStreams} from './CodingStreamPicker';
import {Rows2} from 'lucide-react';
import {codingRows} from './streamArrangement';
import {pairedStreams} from './pairedStreams';
import {StreamComparison} from './StreamComparison';
import {expandLegacy,resolveReadings,relations} from './clipRelations';
import {clipRange} from './clipEditing';
import {AnalysisPlans,PlanComparisonControls} from './PlanPanel';
import {comparePlans,comparisonBook,comparisonPlans,type PlanComparison} from './planImpact';
import {findingStatus} from './claimDependencies';
import {planStudy,planBooks,mainFor} from './codingPlans';
import {versionOptions,versionStudy,versionKey} from './streamVersions';
import {bookOf,chartCodes,primaryCode} from './codeGroups';
import {repeatedTasks,repeatField,repeatLabel,taskCount} from './taskRepetitions';
import Help from './Help';
import {useDraftWarning} from './libraryStorage';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpRight, BookmarkPlus, Braces, ChartColumn, Code2, Database, Play, Save, X } from 'lucide-react';
import { compareClipTotals, descendantIds, defaultSpec, externalMetrics, participantMeasures, observationRows, summarize, summaryLabels } from './analysisData';
import { Result } from './Outcome';
import { streamOf, streamsOf } from './outcomes';
import { matchesTags } from './materials';
import {AnalysisPicker} from './AnalysisPicker';
import { download, Row, SavedView, Study, toCsv, uid } from './model';
import { DataTable } from './Resources';
import type { View } from 'vega';

interface Props {
  publishProjection?:(source:Study,data:Study)=>void;
  analysisFilters:AnalysisFilters;
  outcomes:boolean;
  changeSection:(next:'compare'|'analysis',ids?:string[])=>Promise<boolean>;
  filterTags: string[]; setFilterTags: (tags: string[]) => void; study: Study; setStudy: React.Dispatch<React.SetStateAction<Study>>; openEvidence: (id: string, time?: number, recordingIds?: string[]) => void; notify: (s: string) => void }
const metrics: Record<string, string> = { observed_seconds:"Task time (seconds)", mark_count:"Marks (ranges & points)", range_count:"Time range count", event_count: "Single point count", events_per_minute: "Single points per minute", duration_seconds: "Coded coverage (seconds)", duration_percent: "Coded coverage (%)" };
const initialQuery=sqlTemplates['By participant'];
export default function Analysis(props:Props){
  const [runtime]=useState(()=>({settings:new Map<string,unknown>()}));
  return <ReportRuntime.Provider value={runtime}><AnalysisPanel {...props}/></ReportRuntime.Provider>;
}
function AnalysisPanel({ publishProjection,analysisFilters,outcomes,changeSection,study, setStudy, openEvidence, notify, filterTags, setFilterTags }: Props) {
  const runtime=React.useContext(ReportRuntime)!;
  const replay=runtime.replay;
  const [preview,setPreview]=useSetting('preview',true);
  const [timeDefinition,setTimeDefinition]=useSetting<TimeDefinition>('timeDefinition',taskTime);
  const initialData=study.datasets.find(d=>d.grain==='observation')??study.datasets[0];
  const [initialMeasure]=useState(()=>study.observations.every(o=>o.awaitingMaterials)
    ?externalMetrics(initialData).find(k=>!['external_trial','external_execution_order'].includes(k)):undefined);
  const [mode,setMode]=useSetting('mode',initialMeasure?'Statistics':'Frequency');
  const custom=mode==='Compare',stats=mode==='Statistics',compare=custom||stats;
  const [report,setReport]=useAnalysisState('analysis.report',false,!replay);
  const [reportSession,setReportSession]=useState('');
  const conditionLabel='Condition';
  const agreementView=!report&&mode==='Agreement';
  const dataView=!report&&mode==='Data';
  const [exportOptions,setExportOptions]=useState(defaultReportOptions);
  const [page,go]=useAnalysisState<ReportPage>('analysis.reportPage','Findings',!replay);
  useEffect(()=>{
    if(!report||page!=='Report preview')setExportOptions(o=>o.identifiers?{...o,identifiers:false}:o);
  },[report,page]);
  const [active,select]=useAnalysisState('analysis.finding','',!replay);
  const [pending,pick]=useState<AnalysisResult|null|undefined>();
  const [inputError,setInputError]=useState('');
  const [added,setAdded]=useState('');
  const findings=draftFor(study).findings;
  const findingsToReview=useMemo(()=>findings.filter(f=>!f.excluded&&(!!f.review||findingStatus(study,f).state==='missing')&&findingStatus(study,f).state!=='current').length,[study]);
  const editFinding=()=>{setReport(true);go('Findings');setAdded('')};
  const saveFinding=(target:string,title:string,inputs=false)=>{
    let result=pending??undefined;
    try{if(inputs&&result?.recipe)result={...result,comparisonInputs:captureComparisonInputs(study,result.recipe)}}catch(e){setInputError((e as Error).message);return}
    const next=attach(study,target,title,result);
    const id=target||next.report.findings.at(-1)!.id;
    setStudy(next);select(id);pick(undefined);setInputError('');
    if(report&&page==='Findings')setAdded('');
    else setAdded(id);
  };
  const [storedStream,setStream]=useSetting('requestedStream','');
  const requestedStream=resolveStreamLabel(study,storedStream);
  const [plans,setPlans]=useSetting<[string,string][]>('plans',[]);
  const [readings,setReadings]=useSetting<[string,string][]>('readings',[]);
  const [trackSelections,setTrackSelections]=useAnalysisState('analysis.tracks',()=>new Map<string,string[]>([[requestedStream,(replay?.settings.swappedTasks as string[]|undefined)??[]]]),!replay);
  const swappedTasks=useMemo(()=>trackSelections.get(requestedStream)??[],[trackSelections,requestedStream]);
  const [timelineOrder,setTimelineOrder]=useSetting<string[]>('timelineOrder',[]);
  const swapped=useMemo(()=>new Set(swappedTasks),[swappedTasks]);
  const [storedBook,setBookFilter]=useSetting('requestedBook','');
  const requestedBook=resolveBookLabel(study,storedBook);
  const picked=useMemo(()=>planBooks(study).map((b):[string,string]=>[b,new Map(plans.map(([key,value])=>[resolveBookLabel(study,key),value])).get(b)??mainFor(study,b)?.id??'']),[study,plans]);
  const projected=useMemo(()=>projectCodingPlans(study,picked),[study,picked]);
  const choices=useMemo(()=>versionOptions(projected),[projected]);
  const [statsTab,setStatsTab]=useSetting('statsTab','Start');
  useViewScroll(JSON.stringify([mode,report,page,statsTab]),!replay);
  const [statBindings,setStatBindings]=useSetting<StatVariable[]>('stats.bindings',[]);
  const [statsLaunch,setStatsLaunch]=useAnalysisState<(StatStart&{id:number;second:string})|undefined>('analysis.statsLaunch',undefined,!replay);
  const [showPair,setShowPair]=useSetting('showPair',false);
  const [quickPair,setQuickPair]=useSetting('quickPair','');
  const [planComparison,setPlanComparison]=useSetting<PlanComparison|undefined>('planComparison',undefined);
  const [reportEdition,setReportEdition]=useAnalysisState('report.edition','',!replay);
  const pairView=!report&&['Frequency','Share','Timeline','Transitions','Statistics'].includes(mode);
  const comparingPlans=pairView&&!!planComparison;
  const comparing=pairView&&(showPair||!!planComparison);
  const linked=stats&&!report&&!comparing&&statsTab==='Relationships';
  const exploring=stats&&!report&&!comparing&&['Matrix','Clustering'].includes(statsTab);
  const [linkCodes,setLinkCodes]=useSetting<Partial<LinkCodes>>('linkCodes',{});
  const [outcomeKey,setOutcomeKey]=useSetting<string|undefined>('outcomeKey',undefined);
  const [selectedCodeId, setCodeId] = useSetting('selectedCodeId','all'), [datasetId, setDatasetId] = useSetting('datasetId',initialData?.id??'');
  const codeId=linked||exploring&&statsTab==='Clustering'?'all':selectedCodeId;
  const choice=comparingPlans?undefined:choices.find(v=>v.key===(comparing&&quickPair||requestedStream));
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
  const stream=choice?.key??scope?.key??requestedStream;
  const baseStream=choice?.pair.stream??stream;
  const data=useMemo(()=>readCodingProjection(study,projected,readings,choice,swapped),[study,choice,projected,readings,swapped]);
  useEffect(()=>{if(!replay)publishProjection?.(study,data)},[study,data,publishProjection,replay]);
  const versionLabel=picked.filter(([book,id])=>book===bookFilter&&id).map(([b,id])=>b+' · '+study.codingPlans?.find(p=>p.id===id)?.name).join(' / ');
  const codes=data.codes.filter(c=>!c.textOnly&&!c.deletedAt&&(!bookFilter||bookOf(c)===bookFilter)&&(!baseStream||streamOf(c)===baseStream));
  const {participantIds,setParticipants,taskNames,setTasks,conditionNames,setConditions,requireAllTasks,setRequireAllTasks}=analysisFilters;
  const resetSelection=()=>{analysisFilters.reset();setFilterTags([])};
  const showScope=!agreementView&&!dataView&&study.observations.length>0;
  const advanced=agreementView||dataView?[]:[codeId!=='all'&&codes.find(c=>c.id===codeId)?.label,versionLabel].filter(Boolean);
  const narrowed=!!(participantIds.length||taskNames.length||conditionNames.length||filterTags.length);
  const [config,setConfig]=useSetting('config',initialSettings);
  const update=(v:Partial<Settings>)=>setConfig(prev=>({...prev,...v}));
  function selectScope(book:string,key:string){
    setQuickPair('');setPlanComparison(undefined);
    if(book!==bookFilter)setShowPair(false);
    setBookFilter(book);setStream(key);setCodeId('all');update({branch:[],left:'',right:''});
  }
  const clustering=exploring&&statsTab==='Clustering';
  const [lastClustering,rememberClustering]=useState<{key:string;setup:ClusterSetup}>();
  const clusteringKey=JSON.stringify([study.id,bookFilter,baseStream,datasetId]);
  const activeSet=study.clusterSets?.find(s=>s.id===analysisFilters.clusterId);
  const [manualGroup,setManualGroup]=useSetting('manualGroup','overall');
  const requestedGroup=clustering&&activeSet?'overall':activeSet?.id??manualGroup;
  function setGroup(next:string){
    const saved=study.clusterSets?.find(s=>s.id===next);
    analysisFilters.setClusterId(saved?.id??'');
    setManualGroup(saved?'overall':next);
  }
  function applyClusterGroups(snapshot:ClusterSet,destination:GroupDestination){
    const recipe:ReportRecipe={version:1,figure:'explore',participantIds,taskNames,conditionNames,requireAllTasks,tags:filterTags,clusterId:analysisFilters.clusterId,
      settings:{...Object.fromEntries(runtime.settings),mode:'Statistics',statsTab:'Clustering',requestedBook:bookFilter,requestedStream:stream,selectedCodeId:codeId,group}};
    const saved={...snapshot,analysis:{version:1 as const,algorithm:'average-euclidean-zscore-v1' as const,recipe,dependencies:analysisDependencies(study,recipe)}};
    setStudy(s=>({...s,clusterSets:[...(s.clusterSets??[]),saved]}));
    analysisFilters.setClusterId(snapshot.id);
    setManualGroup('overall');setShowPair(false);setChartPick(undefined);setCodeId('all');
    update({left:'',right:'',frequency:frequencyLayout(snapshot.groups.length,codes.length,config.frequency)});
    setStatsTab('Descriptive');
    setMode(destination==='Statistics'?'Statistics':destination==='Timeline'?'Timeline':'Frequency');
    if(destination==='Outcomes')void changeSection('compare');
    notify('Saved '+snapshot.name+' · '+snapshot.groups.length+' groups. Choose them in Compare by or Group by.');
  }
  const [metric, setMetric] = useSetting('metric',initialMeasure??'mark_count'), [weighting, setWeighting] = useSetting('weighting','observation');
  const [spec, setSpec] = useAnalysisState('analysis.spec',()=>chartTemplate('Task dots',metric,metrics[metric]??metric),!replay), [appliedSpec, setAppliedSpec] = useAnalysisState('analysis.appliedSpec',spec,!replay);
  const [query, setQuery] = useAnalysisState('analysis.query',initialQuery,!replay), [queryResult, setQueryResult] = useState<Row[] | null>(null);
  const [queryError, setQueryError] = useState(''), [chartError, setChartError] = useState('');
  const [builder,setBuilder]=useSetting<Builder>('builder',()=>initialMeasure?patchBuilder(preset('bar'),{x:'participant',y:metric,aggregate:'mean'}):study.id==='sample-color'?patchBuilder(preset('bar'),{x:'task',y:metric,aggregate:'mean'}):preset('bar'));
  const [editorTab,setEditorTab]=useAnalysisState<'builder'|'templates'|'dsl'|'sql'>('analysis.editor','builder',!replay);
  const building=custom&&!report&&editorTab==='builder';
  const activeMetric=custom&&!report&&(building||editorTab==='templates')?builder.y:metric;
  const [keepDraft,setKeepDraft]=useState(false);
  const [chartReady,setChartReady]=useState(false);
  const queryVersion=useRef(0);
  const [chartPick,setChartPick]=useAnalysisState<ChartSelection|undefined>('analysis.pick',undefined,!replay), [evidenceObservation, setEvidenceObservation] = useAnalysisState('analysis.evidence','',!replay);
  const [sqlBusy, setSqlBusy] = useState(false);
  const [viewName, setViewName] = useState(''), [saving, setSaving] = useState(false);
  useDraftWarning(saving&&!!viewName.trim());
  const chart = useRef<HTMLDivElement>(null), view = useRef<View | null>(null);
  const external = study.datasets.find(d => d.id === datasetId);
  const roster=compare&&!report&&!linked&&!study.observations.length&&external?.grain==='participant';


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
  const trackTasks=useMemo(()=>new Set(choice?.pair.tasks.map(t=>t.observationId)),[choice]);
  const sourceRows = useMemo(() => roster?participantMeasures(study,external,filterTags):observationRows(rowStudy, { preview:preview&&!choice,book:bookFilter,stream:baseStream,participant:'',task:'',condition:'',tags: filterTags }, codeId, datasetId).map((row):Row=>choice?{
    ...row,stream_version:trackTasks.has(String(row.observation_id))?choice.pair.labels[swapped.has(String(row.observation_id))?1-choice.side:choice.side]:null,
    coding_source:trackTasks.has(String(row.observation_id))?choice.pair.kind==='clips'?'Clip choice':'Saved':choice.pair.kind==='coders'?'Not coded':'Original'
  }:{...row,...versionLabel?{coding_version:versionLabel}:{},...readingLabels.size?{clip_choices:readingLabels.get(String(row.observation_id))?.join(' / ')??''}:{}}), [roster,study,external,preview,rowStudy,choice,trackTasks,swapped,versionLabel,readingLabels,bookFilter,baseStream,filterTags,codeId,datasetId]);
  const definedRows=useMemo(()=>timeDefinition.basis==='task'?sourceRows:withTimeDefinition(sourceRows,rowStudy,study,codeId,timeDefinition,preview&&!choice,new Set(codes.map(c=>c.id))),[sourceRows,rowStudy,study,codeId,timeDefinition,preview,choice,bookFilter,baseStream]);
  const allRows=useMemo(()=>clusterRows(definedRows,activeSet),[definedRows,activeSet]);
  const rows=useMemo(()=>selectedRuns(allRows,participantIds,taskNames,conditionNames,requireAllTasks),[allRows,participantIds,taskNames,conditionNames,requireAllTasks]);
  // Preserve the SQL and saved chart schema while simplifying the visible table and CSV.
  const repeats=useMemo(()=>repeatedTasks(study.observations),[study.observations]);
  const tableRows=useMemo(()=>rows.map(({trial,completed_streams,pending_streams,stream_version,...row}):Row=>({
    ...row,codebook:bookFilter,completed_codebooks:completed_streams,pending_codebooks:pending_streams,
    ...(stream_version?{coding_version:stream_version}:{}),...repeatField(repeats,String(row.observation_id))
  })),[rows,repeats,scope,bookFilter,baseStream]);
  const comparisonRows=useMemo(()=>roster||preview&&!choice?rows:rows.filter(r=>r.coding_reviewed),[roster,preview,choice,rows]);
  const legacyMetrics:Record<string,string> = { ...(!roster&&availableStatMetrics(comparisonRows,metrics)), ...Object.fromEntries(externalMetrics(external).map(k => [k, `${external?.name} · ${measureLabel(external,k.slice(9))}`])) };
  const catalogRows=useMemo(()=>{
    const present=new Set(rows.map(r=>r.participant));
    const extra=!taskNames.length&&!conditionNames.length&&!requireAllTasks?study.participants.filter(p=>!present.has(p.id)&&(!participantIds.length||participantIds.includes(p.id))&&matchesTags(p.tags,filterTags)).map(p=>({participant:p.id,participant_name:p.name,group:p.group,coding_included:false,coding_reviewed:false} as Row)):[];
    return (study.clusterSets??[]).reduce((rs,set)=>clusterRows(rs,set),[...rows,...extra]);
  },[rows,study.participants,study.clusterSets,taskNames,conditionNames,requireAllTasks,participantIds,filterTags]);
  const statSources=useMemo(()=>statisticsSources(rowStudy,catalogRows,codes.filter(c=>scopeIdsForStats(c.id)),bookFilter||'Coding'),[rowStudy,catalogRows,bookFilter,baseStream,codeId]);
  function scopeIdsForStats(id:string){return codeId==='all'||descendantIds(rowStudy,codeId).has(id)}
  const activeBindings=statBindings.flatMap(b=>statSources.flatMap(s=>s.variables).find(v=>(v.binding??v.id)===b.id)??[]);
  const typedStats=stats&&!linked&&statBindings.length>0;
  const statRows=useMemo(()=>typedStats?selectionRows(statSources,activeBindings,catalogRows):comparisonRows,[typedStats,statSources,catalogRows,statBindings,comparisonRows]);
  const statMetrics=Object.fromEntries(activeBindings.map(v=>[v.binding??v.id,(statSources.find(s=>s.id===v.source)?.label??'Coding')+' · '+v.label+(v.unit?' ('+v.unit+')':'')]));
  const allMetrics=typedStats?statMetrics:legacyMetrics;
  const tasks=useMemo(()=>new Set(rows.map(r=>String(r.observation_id))),[rows]);
  const eligible=useMemo(()=>rows.filter(r=>r.coding_included),[rows]);
  const [pairId,setPair]=useSetting('pairId','');
  const pairs=study.streamPairs?.filter(p=>p.kind==='coders'&&p.stream===baseStream)??[];
  const pair=pairs.find(p=>p.id===pairId)??pairs[0];
  const allSources=useMemo(()=>agreementView&&pair?
    coderSources(study,pair,new Set(allRows.map(r=>String(r.observation_id)))):[],[agreementView,pair,study,allRows]);
  const sources=useMemo(()=>allSources.filter(s=>tasks.has(s.observationId)),[allSources,tasks]);
  const outcomesList=useMemo(()=>study.datasets.flatMap(d=>externalMetrics(d).map(key=>({
    id:JSON.stringify([d.id,key]),label:d.name+' · '+measureLabel(d,key.slice(9)),key:key.slice(9),dataset:d
  }))),[study.datasets]);
  const result=outcomesList.find(o=>o.id===outcomeKey);
  const linkedRows=useMemo(()=>{
    if(!linked||!result)return eligible;
    return matchOutcome(eligible,result.dataset,result.key);
  },[eligible,linked,result?.id,result?.dataset]);
  function relate(selection:Partial<LinkCodes>,outcome?:string){
    setShowPair(false);setLinkCodes(selection);
    if(outcome!==undefined)setOutcomeKey(outcome);
    else if(outcomeKey===undefined){
      setOutcomeKey(outcomesList.length===1?outcomesList[0].id:'');
    }
    setStatsTab('Relationships');setMode('Statistics');
  }
  const scopeIds=codeId==='all'?new Set(codes.filter(c=>!c.archived&&!c.variantOf&&(stream||bookFilter||primaryCode(study,c))).map(c=>c.id)):descendantIds(data,codeId);
  if(scope)for(const c of data.codes)if(bookOf(c)!==scope.book||streamOf(c)!==scope.key)scopeIds.delete(c.id);
  const streamCandidates=useMemo(()=>{
    if(dataView||agreementView)return [];
    const ids=new Set(allRows.filter(r=>Number(r.observed_seconds)>0&&(r.coding_reviewed||!choice&&preview)).map(r=>String(r.observation_id)));
    return codingRows(projected,ids,bookFilter,scopeIds,choice);
  },[projected,allRows,preview,choice,bookFilter,baseStream,codeId,dataView,agreementView]);
  const candidateRows=useMemo(()=>{
    if(comparingPlans)return allRows;
    if(comparing){
      const ids=new Set(streamCandidates.flatMap(p=>p.items.map(item=>item.task.id)));
      return allRows.filter(r=>ids.has(String(r.observation_id)));
    }
    if(linked)return allRows.filter(r=>r.coding_included);
    if(exploring&&!roster)return allRows;
    if(agreementView){
      const paired=new Set(allSources.map(s=>s.observationId));
      return allRows.filter(r=>paired.has(String(r.observation_id)));
    }
    if(compare&&!report)return allRows.filter(r=>(preview&&!choice||r.coding_reviewed)&&Number.isFinite(r[activeMetric])&&(!building||builder.kind!=='scatter'||Number.isFinite(r[builder.x])));
    return allRows.filter(r=>r.coding_included&&(!report||!reportSession||r.session===reportSession));
  },[comparing,comparingPlans,streamCandidates,linked,exploring,roster,agreementView,allSources,allRows,compare,report,preview,choice,activeMetric,reportSession,building,builder]);
  const available=useMemo(()=>{
    const ids=new Set(rows.map(r=>r.observation_id));
    return candidateRows.filter(r=>ids.has(r.observation_id));
  },[candidateRows,rows]);
  const groups=comparisonOptions(stats&&!linked?statRows:available,conditionLabel,custom&&!report);
  const partitions=clustering?[]:clusterOptions(study);
  for(const item of partitions)groups[item.id]=item.label;
  if(linked||exploring){delete groups.participant;delete groups.observation_id}
  const context=runContext(available);
  const inferred=[participantIds.length!==1&&context.people===1&&participantLabel(study,String(available[0]?.participant)),
    taskNames.length!==1&&context.tasks===1&&taskLabel(study,String(available[0]?.task))].filter(Boolean).join(' · ');
  const group=Object.hasOwn(groups,requestedGroup)?requestedGroup:'overall';
  const grouped=useMemo(()=>summarize(comparisonRows,group,metric,weighting),[comparisonRows,group,metric,weighting]);
  const [lastEditor,rememberEditor]=useAnalysisState<{builder:Builder;tab:string}|undefined>('analysis.lastEditor',undefined,!replay);
  useEffect(()=>{if(lastEditor&&(lastEditor.builder!==builder||lastEditor.tab!==editorTab))setChartPick(undefined);rememberEditor({builder,tab:editorTab})},[builder,editorTab]);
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
    const before=observationRows(resolveReadings(projected),{book:bookFilter,stream:baseStream,participant:'',task:'',condition:'',tags:filterTags},codeId,datasetId);
    return compareClipTotals(before,rows,affected);
  },[projected,readings,rows,choice,bookFilter,baseStream,filterTags,codeId,datasetId]);
  const inScope=new Set(scopedAssignments.map(a=>a.evidenceId));
  const observation=replay?.settings.observation as string||evidenceObservation;
  const selectedObservation = tasks.has(observation)?study.observations.find(o => o.id === observation):undefined;
  const taskSources=useMemo(()=>evidenceObservation&&!report?collectEvidence(data,{observationId:evidenceObservation}):[],[data,evidenceObservation,report]);
  const activeClips=new Map(taskSources.filter(r=>r.clip&&r.code&&scopeIds.has(r.code.id)).map(r=>[r.id,r]));
  const taskRecordings=study.sessions.find(s=>s.id===selectedObservation?.sessionId)?.recordings??[];
  const supportingQuotes=taskSources.filter(r=>r.links?.some(id=>activeClips.has(id)));
  const focusInputs=[preview,plans,bookFilter,readings,JSON.stringify(swappedTasks),stream,participantIds,taskNames,conditionNames,requireAllTasks,filterTags,group,metric,codeId,datasetId,weighting,study.evidence,study.assignments];
  const [lastFocusInputs,rememberFocusInputs]=useAnalysisState<unknown[]>('analysis.focusInputs',[],!replay);
  useEffect(()=>{
    if(lastFocusInputs.length&&focusInputs.some((value,i)=>!Object.is(value,lastFocusInputs[i]))){setChartPick(undefined);setEvidenceObservation('')}
    rememberFocusInputs(focusInputs);queryVersion.current++;setQueryResult(null);setQueryError('');
  },focusInputs);
  const complete=new Set(rows.filter(r=>r.coding_reviewed).map(r=>String(r.observation_id)));
  const streamPeople=useMemo(()=>streamCandidates.map(p=>({...p,items:p.items.filter(r=>tasks.has(r.task.id))}))
    .filter(p=>p.items.length),[streamCandidates,tasks]);
  // Offer saved pairs directly when the current timeline has no clip alternatives.
  // The shortcut does not change the original single-stream source on exit.
  const shortcuts=pairView&&!choice&&!streamPeople.length?choices.filter(v=>v.side===0&&v.pair.stream===baseStream
    &&v.pair.tasks.some(t=>t.reviewed&&tasks.has(t.observationId))):[];
  function toggleStreams(key=''){
    setPlanComparison(undefined);
    setQuickPair(key);
    setShowPair(!comparing);
    setEvidenceObservation('');setChartPick(undefined);
  }
  const impact=useMemo(()=>{
    if(!comparingPlans||!planComparison)return {};
    try{return {data:comparePlans(study,planComparison,{book:bookFilter,codeId,preview,plans:picked,readings,participantIds,taskNames,conditionNames,
      tags:filterTags,requireAllTasks,datasetId,timeDefinition,clusterId:analysisFilters.clusterId})}}
    catch(e){return {error:(e as Error).message}}
  },[study,comparingPlans,planComparison,bookFilter,codeId,preview,picked,readings,participantIds,taskNames,conditionNames,filterTags,requireAllTasks,datasetId,timeDefinition,analysisFilters.clusterId]);
  const planOptions=comparisonPlans(study,bookFilter);
  function startPlanComparison(){
    const book=bookIdentity(study,bookFilter);if(!book||planOptions.length<2)return;
    const first=picked.find(([b])=>b===book.label)?.[1]??'';
    setPlanComparison({version:1,bookId:book.id,first,second:planOptions.find(p=>p.id!==first)!.id});
    setShowPair(false);setChartPick(undefined);setEvidenceObservation('');
  }
  const paired=useMemo(()=>comparingPlans?impact.data??null:comparing?pairedStreams(projected,streamPeople,rows,bookFilter,scopeIds,readings,choice):null,
    [comparingPlans,impact,comparing,streamPeople,projected,rows,bookFilter,readings,choice,codeId]);
  const included=new Set(rows.filter(r=>r.coding_included).map(r=>String(r.observation_id)));
  const video=useMemo(()=>{
    const evidence=data.evidence.filter(e=>inScope.has(e.id)&&included.has(e.observationId));
    const ids=new Set(evidence.map(e=>e.id));
    return {...data,codes:chartCodes(data.codes),evidence,assignments:scopedAssignments.filter(a=>ids.has(a.evidenceId))};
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
  const plotted=building?(byCode(builder)?codeData:chartRows(comparisonRows,group)).filter(r=>built.needed.every(k=>r[k]!=null&&r[k]!=='')):[];
  const chartEmpty=building&&(!plotted.length||builder.kind==='donut'&&!plotted.some(r=>Number(r[builder.y])>0));
  const runCount=new Set(plotted.map(r=>r.observation_id)).size;
  const personCount=new Set(plotted.map(r=>r.participant)).size;
  const chartNote=[personCount+' '+(personCount===1?'participant':'participants'),!roster&&taskCount(runCount),
    builder.color&&'Color by '+dimensions(conditionLabel)[builder.color],built.split&&'Split by '+dimension,group!=='overall'&&!built.split&&dimension+' is already shown in this chart.',
    byCode(builder)&&(builder.y.startsWith('duration_')?'Coverage is merged within each code. Overlaps across codes count separately.':builder.y==='mark_count'?'Each direct code on a clip counts once, even across recordings.':builder.y==='range_count'?'Only time ranges are counted.':'Only single points are counted.'),
    !byCode(builder)&&['bar','line','heat','box'].includes(builder.kind)&&(roster?'Each participant contributes one value.':'Each valid task contributes one value.'),
    builder.kind==='line'&&new Set(plotted.map(r=>r[builder.x])).size===1&&'Only one position has data. A line needs at least two.',
    builder.kind==='box'&&runCount===1&&'One task cannot show a distribution. Try code frequency.'].filter(Boolean).join(' · ');
  const showDefault=!building&&appliedSpec===defaultSpec(allMetrics[metric]||metric);
  const noValues=building?chartEmpty:(showDefault||['Task dots','Group distribution'].some(t=>appliedSpec===chartTemplate(t,metric,allMetrics[metric])))&&!available.length;
  const needsQuery=!building&&appliedSpec.includes('"query_result"')&&!queryResult;
  useEffect(() => {
    setChartReady(false);setChartError('');
    if(outcomes||report||!custom||(!building&&editorTab!=='dsl')||!chart.current||noValues||needsQuery)return;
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
        result.view.addEventListener('click', (_event,item)=>{
          const datum=item?.datum;
          if(!datum||item?.mark?.role!=='mark'||disposed||roster)return;
          if(building){
            const selected=builderSelection(builder,built.split,datum,plotted);
            if(!selected.length)return;
            const keys=builder.kind==='scatter'?[builder.x,builder.y]:[builder.y];
            const labels=[built.split&&datum.analysis_group,!['scatter','histogram'].includes(builder.kind)&&datum[builder.x],
              builder.kind==='heat'&&datum[builder.row],builder.color&&datum[builder.color]].filter(Boolean);
            setChartPick(measureSelection(video,selected,keys,labels.join(' · ')||built.label));
          }else if(showDefault&&typeof datum.label==='string'){
            const selected=comparisonRows.filter(r=>Number.isFinite(r[metric])&&summaryLabels(r,group).includes(datum.label));
            if(selected.length)setChartPick(measureSelection(video,selected,[metric],datum.label));
          }
        });
        setChartError('');
      } catch (error) { if (!disposed) setChartError(error instanceof Error ? error.message : "Could not render the chart."); }
    }
    void render();
    return () => { disposed = true; view.current?.finalize(); view.current = null; };
  }, [outcomes,custom,editorTab,report,displaySpec,grouped,comparisonRows,queryResult,noValues,needsQuery,showDefault,group,codeData,building]);
  const useTemplate=(key:string)=>{
    if(key==='Current builder chart')setMetric(builder.y);
    const next=key==='Current builder chart'?built.spec:chartTemplate(key,metric,allMetrics[metric],queryResult);
    setKeepDraft(key!=='Current builder chart');setSpec(next);setAppliedSpec(next);setChartPick(undefined);
  };
  const changeMetric=(value:string)=>{
    setMetric(value);
    const template=['Task dots','Group distribution','Group means'].find(k=>spec===chartTemplate(k,metric,allMetrics[metric]));
    if(template){
      const next=chartTemplate(template,value,allMetrics[value]||value);
      setSpec(next);setAppliedSpec(next);
    }
  };
  const applyChart=()=>{
    try{JSON.parse(spec);setAppliedSpec(spec);setChartPick(undefined)}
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
    const v: SavedView = { planComparison:comparingPlans?planComparison:undefined,timeDefinition,requireAllTasks,swappedTasks,timelineOrder,editor:editorTab==='templates'?'builder':editorTab,builder,preview:preview&&!choice,readings,bookFilter,plans:picked,stream,id: uid('view'), name: viewName.trim(), group, metric:activeMetric, participant:participantIds[0]??'', task:taskNames[0]??'', participantIds, taskNames, conditionNames, condition:conditionNames[0]??'', weighting, codeId, datasetId, tags: [...filterTags], spec: displaySpec, query };
    setStudy(p => ({ ...p, views: [...p.views, v] })); setSaving(false); setViewName(''); notify("View saved. Results will be recalculated when the data changes.");
  };
  const loadView = (id: string) => {
    const source = study.views.find(x => x.id === id); if (!source) return;
    let v:SavedView=source;
    if(v.group?.startsWith('cluster_')&&!study.clusterSets?.some(s=>s.id===v.group)){notify('This cluster grouping is no longer available.');return}
    if (!allMetrics[v.metric] && !metrics[v.metric] && !study.datasets.some(d => d.id === v.datasetId)) { notify("The dataset used by this view was removed. Select another dataset."); return; }
    if(v.stream?.startsWith('clip-choices:')){
      const key=v.stream.slice('clip-choices:'.length,-2);
      const migrated=[...relations(study,true)].filter(([,ms])=>ms.length>1&&ms[0].tag.relation?.kind==='choice'&&streamOf(ms[0].code)===key);
      if(migrated.length){const side=v.stream.endsWith(':1')?1:0;v={...v,stream:key,readings:migrated.map(([id,ms])=>[id,ms[side].tag.id])}}
    }
    if(v.stream&&!versionOptions(planStudy(study,v.plans??[])).some(x=>x.key===v.stream)&&!streamsOf(study).includes(v.stream)){notify('This saved version is no longer available.');return}
    if(v.planComparison){try{comparisonBook(study,v.planComparison)}catch(e){notify((e as Error).message);return}}
    setPlanComparison(v.planComparison);setTimeDefinition(v.timeDefinition??taskTime);setShowPair(false);setTrackSelections(new Map([[v.stream??'',v.swappedTasks??[]]]));setTimelineOrder(v.timelineOrder??[]);setPreview(v.preview===true);setReadings(v.readings??[]);setBookFilter(v.bookFilter??"");setPlans(v.plans??[]);setStream(v.stream??'');setFilterTags(v.tags ?? (v.tag ? [v.tag] : [])); setParticipants(v.participantIds??(v.participant?[v.participant]:[])); setTasks(v.taskNames??(v.task?[v.task]:[])); setRequireAllTasks(v.requireAllTasks===true); setConditions(selectedConditions(v)); setGroup(v.group); setMetric(v.metric); setWeighting(v.weighting); setCodeId(v.codeId); setDatasetId(v.datasetId); setSpec(v.spec); setAppliedSpec(v.spec); setQuery(v.query);setQueryResult(null);const valid=isBuilder(v.builder);
    setBuilder(valid?v.builder!:preset('bar'));
    setKeepDraft(v.editor!=='builder');
    setEditorTab(v.editor==='builder'&&valid?'builder':v.editor==='sql'?'sql':'dsl');
    notify(v.editor==='sql'||v.spec.includes('"query_result"')?'View restored. Run SQL to refresh the results.':'View restored.');
  };

  const roles=new Map<string,string>();
  for(const a of video.assignments)if(a.relation?.kind==='choice')roles.set(a.id,a.relation.rank?'Alternative':'Primary');
  const reportStudy={...data,assignments:scopedAssignments,codes:study.codes.filter(c=>scopeIds.has(c.id)||codeId==='all'&&(baseStream?streamOf(c)===baseStream:!bookFilter?primaryCode(study,c):bookOf(c)===bookFilter))};
  const trackSummary=choice&&[...new Set(rows.filter(r=>r.stream_version&&r.coding_reviewed).map(r=>r.stream_version))].join(' + ');
  const scopeLabel=[preview&&!choice?'Preview':'Completed tasks only',trackSummary||choice?.label||versionLabel,!choice&&!versionLabel&&(bookFilter||(!baseStream&&'Project codes')),study.codes.find(c=>c.id===codeId)?.label,roles.size?[...roles.values()].includes('Alternative')?'Selected alternatives':'Default coding':''].filter(Boolean).join(' · ');
  const pages=[
    ['Frequency','Code summary',ChartColumn],['Timeline','Code timeline',ChartGantt],
    ['Transitions','Transitions',ArrowRightLeft],['Agreement','Agreement',Users],
    ['Statistics','Statistics',ChartNoAxesCombined],['Compare','Custom charts',SlidersHorizontal],['Data','Data',Database]
  ] as const;
  const summary=mode==='Frequency'||mode==='Share'||mode==='Co-occurrence';
  const exploreProps={study:video,sequence:data,rows:typedStats?statRows:roster?rows:comparisonRows,by:group,order:timelineOrder,open:openEvidence};

  const empty=!included.size&&(!preview||!!choice);
  const emptyScope=<div className="qa-empty"><strong>No completed tasks in this selection</strong><p>Mark codebooks complete in Workspace or include coding in progress.</p><button className="qv-button" onClick={()=>{setPreview(true);if(choice)selectScope(bookFilter,baseStream)}}>Include in progress</button></div>;

  function useMeasureTable(table:Study['datasets'][number]|undefined,key=externalMetrics(table)[0]){
    setStatsLaunch(undefined);setStatBindings([]);
    setDatasetId(table?.id??'');
    if(key&&(!study.observations.length||!codes.length)){
      setMetric(key);
      setBuilder(patchBuilder(preset('bar'),{x:'participant',y:key,aggregate:'mean'}));
    }else{
      if(metric.startsWith('external_'))changeMetric('mark_count');
      if(builder.y.startsWith('external_')||builder.x.startsWith('external_'))setBuilder(preset('bar'));
    }
  }
  const datasetControl=study.datasets.length>0&&!(roster&&study.datasets.length===1)&&<label>Dataset<select aria-label="External dataset" value={datasetId} onChange={e=>useMeasureTable(study.datasets.find(d=>d.id===e.target.value))}><option value="">No external dataset</option>{study.datasets.map(d => <option key={d.id} value={d.id}>{d.name} · {d.grain === 'participant' ? "Participant-level" : "Task-level"}</option>)}</select></label>;
  const measureControls=<>{datasetControl}<label>Measure<select aria-label="Comparison measure" value={metric} onChange={e=>changeMetric(e.target.value)}>
    {Object.entries(allMetrics).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label></>;
  const addResult:AddResult=(result,figure,overrides)=>{
    if(figure&&!replay){
      const settings:Record<string,unknown>={...Object.fromEntries(runtime.settings),requestedBook:bookFilter,
        requestedStream:stream,swappedTasks,showPair:comparing,pairId:agreementView?pair?.id:undefined,
        datasetId:((stats&&!linked||custom)&&external)?datasetId:'',outcomeKey:linked?outcomeKey:undefined,
        selectedCodeId:codeId,group,...overrides};
      if(!custom)delete settings.builder;
      if(!linked)delete settings.linkCodes;
      if(figure==='outcome')settings.observation=evidenceObservation;
      const recipe:ReportRecipe={version:1,figure,settings,participantIds,taskNames,conditionNames,requireAllTasks,tags:filterTags,clusterId:analysisFilters.clusterId};
      pick(liveReference({...result,dependencies:analysisDependencies(study,recipe),scope:'',id:uid('analysis'),created:new Date().toISOString()},recipe));
      return;
    }
    const snapshotScope=[paired?[bookFilter,paired.labels.join(' vs '),codeId!=='all'&&codes.find(c=>c.id===codeId)?.label].filter(Boolean).join(' · '):scopeLabel,participantIds.map(id=>participantLabel(study,id)).join(', ')||'All participants',taskNames.map(t=>taskLabel(study,t)).join(', ')||'All tasks',
      conditionNames.join(', '),...filterTags,dimension,!paired&&(stats&&!linked||custom&&(!building||builder.y.startsWith('external_')||builder.x.startsWith('external_')))&&external?.name,...new Set(paired?[]:comparisonRows.map(r=>r.clip_choices).filter(Boolean))].filter(Boolean).join(' · ');
    const scoped=rows.filter(r=>r.coding_included);
    const progress=result.title==='Coding progress';
    const bookComparison=result.title.startsWith('Codebook comparison · ');
    const numericSettings:Record<string,unknown>={...Object.fromEntries(runtime.settings),...replay?.settings,metric,statsTab,datasetId,'stats.bindings':typedStats?statBindings:undefined};
    const numericResult=typedStats?!activeBindings.some(isCodingVariable):statisticsInputScope(study,stats&&!linked?'statistics':'',numericSettings).numeric;
    const numericScope=typedStats?Object.values(statMetrics).join(' · '):[allMetrics[metric],...statsTab==='Correlation'?[allMetrics[String(numericSettings['stats.second']??'duration_seconds')]]:[]].filter(Boolean).join(' · ');
    const coverage=numericResult?new Set(statRows.filter(r=>Number.isFinite(r[metric])).map(r=>r.participant)).size+' participants · Numeric measures':paired&&!progress?taskCount(paired.rows.length)+' with both streams':roster?rows.length+(rows.length===1?' participant selected':' participants selected'):bookComparison?'Paired reviewed tasks':agreementView?'Reviewed coder tracks':progress?taskCount(rows.length)+' selected':
      [bookFilter,dimension,'Coding coverage '+scoped.length+' of '+taskCount(rows.length)+' selected'].filter(Boolean).join(' · ');
    const definition=numericResult?'':study.codes.filter(c=>scopeIds.has(c.id)&&!c.archived).map(c=>[c.label,c.definition].filter(Boolean).join(' — ')).join('\n');
    const refreshed={restricted:true,...result,id:uid('analysis'),created:new Date().toISOString(),scope:numericResult?numericScope:agreementView?[bookFilter,dimension,'Reviewed coder tracks'].join(' · '):snapshotScope,
      coverage,definition,preliminary:!numericResult&&!agreementView&&!bookComparison&&(paired?.rows??scoped).some(r=>!r.coding_reviewed)};
    if(replay)runtime.finish?.(refreshed);
    else pick(refreshed);

  };
  const addChart=async()=>{
    const active=view.current;
    if(!active)return;
    try{
      const image=building&&!replay?undefined:await active.toImageURL('png',2);
      if(view.current!==active)return;
      if(building)addResult({origins:measureOrigins(plotted,video,[builder.y,...builder.kind==='scatter'?[builder.x]:[]]),title:built.label+' · '+chartKinds[builder.kind],note:chartNote,rows:[],image,method:displaySpec,
        restricted:group!=='overall'||[builder.x,builder.row&&builder.kind==='heat'?builder.row:'',builder.color].some(x=>['participant','group'].includes(x))||builder.y.startsWith('external_')||builder.x.startsWith('external_')},'builder');
      else if(appliedSpec===built.spec)addResult({title:built.label+' · '+chartKinds[builder.kind],note:'Generated with Chart Builder',rows:[],image,method:appliedSpec});
      else addResult({title:'Vega-Lite chart',method:appliedSpec+(appliedSpec.includes('"query_result"')?'\n'+query:''),note:needsQuery||appliedSpec.includes('"query_result"')?'SQL query result':showDefault?allMetrics[metric]+' · Mean per '+(weighting==='participant'?'participant':'task'):appliedSpec.includes('"observations"')?'Tasks · '+dimension:'Custom visualization',rows:[],image});
    }catch{if(replay)runtime.finish?.();else notify('Could not capture the chart. Try a smaller chart.')}
  };
  useRefresh('builder',()=>void addChart(),chartReady&&building&&!chartEmpty);
  const splitLabel=building?'Split by':'Compare by';
  const splitControl=<AnalysisPicker label={splitLabel} prefix={splitLabel} value={group}
    options={[
      {id:'overall',label:'Overall'},
      {id:'participant',disabled:!groups.participant,label:groups.participant||(context.people?'Participant · only 1 with data':'Participant · no data')},
      {id:'task',disabled:!groups.task,label:groups.task||(context.tasks?'Task · only 1 with data':'Task · no data')},
      ...partitions,...Object.entries(groups).filter(([id])=>!id.startsWith('cluster_')&&!['overall','participant','task'].includes(id)).map(([id,label])=>({id,label}))
    ]}
    change={next=>{
      setGroup(next);
      const groupCount=next==='overall'?1:sections(clusterRows(available,study.clusterSets?.find(s=>s.id===next)),[],next).length;
      const codeCount=new Set(video.assignments.map(a=>a.codeId)).size;
      update({left:'',right:'',frequency:frequencyLayout(groupCount,codeCount,config.frequency)});
    }}/>;
  const selectBuilder=(settings:Builder)=>{
    setBuilder(settings);setEditorTab('builder');setChartPick(undefined);
  };
  const advancedMode=editorTab==='sql'||editorTab==='dsl';
  const sectionsNav=<div className="se-tabs se-analysis" role="group" aria-label="Analysis views">
    <button aria-pressed={!outcomes&&!report} onClick={async()=>{if(await changeSection('analysis'))setReport(false)}}>Explore data</button>
    <button aria-pressed={outcomes} onClick={()=>changeSection('compare')}>Compare outcomes</button>
    <button aria-pressed={!outcomes&&report} onClick={async()=>{if(await changeSection('analysis'))setReport(true)}}>Evidence &amp; reporting{findings.length?' · '+findings.length:''}{findingsToReview>0&&<small className="qr-review-count">{findingsToReview} to review</small>}</button>
  </div>;
  const reporting=(value:Study)=><Reporting renderFigure={renderFigure} reportEdition={reportEdition} setReportEdition={setReportEdition} options={exportOptions} setOptions={setExportOptions} sourceStudy={study} study={value} setStudy={setStudy} page={page} go={go} active={active} select={select} add={pick} analyze={()=>{setReport(false);if(mode==='Data')setMode('Frequency')}} open={openEvidence} notify={notify}/>;
  function renderFigure(r:ReportRecipe,aliases=false){
    const projection=aliases?reportDisplayStudy(study):undefined;
    if(projection&&r.settings['explore.names'])r={...r,settings:{...r.settings,'explore.names':Object.fromEntries(Object.entries(r.settings['explore.names'] as Record<string,string>).map(([key,value])=>[key,projection.label(value)]))}};
    const noop=()=>{};
    return <AnalysisPanel study={projection?.study??study} analysisFilters={{
      participantIds:r.participantIds,taskNames:r.taskNames,conditionNames:r.conditionNames,clusterId:r.clusterId,
      requireAllTasks:r.requireAllTasks===true,setRequireAllTasks:noop,
      setParticipants:noop,setTasks:noop,setConditions:noop,setClusterId:noop,reset:noop}}
      outcomes={false} filterTags={r.tags} setFilterTags={noop} setStudy={noop} notify={noop} openEvidence={noop} changeSection={async()=>false}/>;
  }
  const unavailable=replay&&(
    replay.settings.requestedBook!==bookFilter||replay.settings.requestedStream!==stream||replay.settings.group!==group||
    linked&&!!outcomeKey&&!result||replay.figure==='builder'&&!isBuilder(builder)||
    replay.figure==='statistics'&&!Object.hasOwn(allMetrics,metric)||
    replay.figure==='relationships'&&Object.values(linkCodes).some(id=>!codes.some(c=>c.id===id&&!c.archived))||
    replay.figure==='timeline'&&!!replay.settings['timeline.task']&&!included.has(String(replay.settings['timeline.task'])));
  useEffect(()=>{if(unavailable)runtime.finish?.()},[unavailable,runtime]);
  if(unavailable)return null;
  if(outcomes)return <div className="qa qa-outcome-nav">{sectionsNav}<StageAssist stage="comparison"/></div>;
  return <FigureContext.Provider value={addResult}><div className="qa">
    {sectionsNav}
    {!replay&&<StageAssist stage={report?'reporting':'analysis'} view={report?page:custom?'Custom':mode}/>}
    {added&&<div className="qr-saved"  role="status">Added to {findings.find(f=>f.id===added)?.title||'finding'}
      <button className="qv-text-button" onClick={editFinding}>View finding →</button><button className="qv-icon-button" aria-label="Dismiss" onClick={()=>setAdded('')}><X size={15}/></button></div>}
    {pending!==undefined&&<FindingDialog study={study} active={active} result={pending} error={inputError} close={()=>{pick(undefined);setInputError('')}} save={saveFinding}/>}
    <section className="qv-panel qa-main">
      {report&&<ReportNav page={page} go={p=>{go(p);setAdded('')}}/>}
      {report&&page!=='Evidence library'?(page==='Report preview'&&!study.reportVersions?.some(v=>v.id===reportEdition)?<LivePreview aliases={!exportOptions.identifiers} study={study} render={renderFigure}>{reporting}</LivePreview>:reporting(study)):<>
      {!report&&<div className="se-tabs qa-tabs" role="group" aria-label="Analysis views">
        {pages.map(([page,label,Icon])=><button key={page} data-view={page} aria-pressed={page==='Frequency'?summary:mode===page}
          onClick={()=>{if(page!=='Frequency'||!summary)setMode(page);setChartPick(undefined)}}><Icon size={15}/>{label}</button>)}
      </div>}
      {!replay&&!dataView&&activeSet&&<details className="qx-method" style={{padding:'10px 20px'}}><summary>{activeSet.name} · {clusterSourceStatus(study,activeSet)}</summary>
        <p>{activeSet.variables.join(' · ')}. Saved membership does not change when data changes. Clusters describe similarity, not experimental conditions.</p>
        {activeSet.analysis&&<><p>Average linkage · Euclidean distance · Variables standardized. The recipe retains filters, coding choices and feature settings.</p>
          <button className="qv-text-button" onClick={()=>download(activeSet.id+'-recipe.json',JSON.stringify(activeSet.analysis,null,2),'application/json')}>Download grouping recipe</button>
          <LiveChart study={study} item={{id:activeSet.id,created:activeSet.created,title:'Current replay · '+activeSet.name,scope:'',note:'',rows:[],recipe:activeSet.analysis.recipe}} render={renderFigure}/></>}
        {!activeSet.analysis&&<p>This older group set has no full recipe. Membership is preserved; create a new set to record the method.</p>}
      </details>}
      {!dataView&&<AnalysisSelection study={study} hasSharedResults={roster&&rows.length>0} {...{filterTags,setFilterTags}} filters={analysisFilters} candidateRows={dataView||report||stats?undefined:candidateRows}>
        {!dataView&&scope&&options.books.length>1&&<AnalysisPicker label="Analysis codebook" prefix="Codebook" value={scope.book}
          options={options.books.map(id=>({id,label:id}))} change={book=>selectScope(book,'')}/>}
        {!dataView&&!agreementView&&scope&&choices.some(v=>v.pair.stream===scope.key)&&<AnalysisPicker label="Analysis version" prefix="Source" value={choice?versionKey(choice.pair,0):stream}
          options={[{id:scope.key,label:'Current timeline'},...choices.filter(v=>v.pair.stream===scope.key&&v.side===0).map(v=>({id:v.key,label:v.pair.labels.join(' / ')}))]}
          change={id=>selectScope(scope.book,id)}/>}
        {!dataView&&!building&&(!custom||report||editorTab!=='templates')&&splitControl}
        {showScope&&!stats&&!linked&&!clustering&&codes.length>0&&<AnalysisPicker label="Code scope" all="All active codes" value={codeId==='all'?'':codeId}
          options={codes.map(c=>({id:c.id,label:(!stream&&study.codes.some(x=>x.book&&x.book!=='Main')?streamOf(c)+' · ':'')+c.label+(parentIds.has(c.id)?' · Parent':'')+(c.archived?' · Archived':'')}))}
          change={id=>{setCodeId(id||'all');update({branch:[]})}}/>}
        {showScope&&!stats&&!choice&&!comparingPlans&&<AnalysisPlans study={study} book={bookFilter} value={plans} change={v=>{setPlans(v);setReadings([])}}/>}
        {(narrowed||advanced.length>0)&&<button className="qv-text-button" onClick={()=>{
          resetSelection();
          if(!agreementView&&!dataView){setCodeId('all');setPlans([]);update({branch:[]})}
        }}>Clear filters</button>}
      </AnalysisSelection>}
      {!dataView&&!roster&&!(stats&&!linked&&!comparing)&&(!agreementView||sources.length>0)&&(rows.length>0||!narrowed||report||comparing)&&<div className="qa-scope">
        {agreementView?<span>Reviewed coder tracks only{inferred?' · '+inferred:''}</span>:<>

        {!comparing&&!report&&rows.length>0&&<ProgressGrid rows={tableRows} study={study} selected={evidenceObservation} select={setEvidenceObservation}/>}
        {!choice&&<AnalysisPicker label="Coding scope" value={preview?'preview':'complete'}
          options={[{id:'preview',label:'Include in progress'},{id:'complete',label:'Complete only'}]} change={v=>setPreview(v==='preview')}/>}
        {!comparing&&(!compare||report)&&rows.length>0&&(available.length!==rows.length||report)&&<span className="qa-included" role="status" title={inferred||undefined}>{available.length} of {taskCount(rows.length)} included</span>}
        {(linked||exploring&&!roster)&&<span>{taskCount(eligible.length)} included</span>}
        {!comparing&&compare&&!report&&!linked&&!exploring&&<span role="status">{inferred&&<b>{inferred} · </b>}{building?taskCount(runCount)+' shown':available.length+' valid '+(available.length===1?'value':'values')}</span>}
        {choice&&<span>Reviewed tracks only</span>}
        {paired&&!comparingPlans&&<span className="sp-count">{paired.rows.length} of {taskCount(rows.length)} with both streams</span>}
        {pairView&&!comparing&&planOptions.length>1&&<button className="qv-button sp-toggle" onClick={startPlanComparison}><Rows2 size={15}/>Compare versions</button>}
        {comparingPlans&&planComparison&&<PlanComparisonControls study={study} value={planComparison} change={setPlanComparison} exit={()=>setPlanComparison(undefined)} useSecond={()=>{
          try{const book=comparisonBook(study,planComparison);setPlans(v=>[...v.filter(([b])=>resolveBookLabel(study,b)!==book.label),[book.label,planComparison.second]]);
            if(mode==='Statistics'){setStatsLaunch(undefined);setMetric('duration_percent');setStatsTab('Descriptive')}
            setReadings([]);setPlanComparison(undefined);notify('Version B selected for analysis. Stored coding is unchanged.')}catch(e){notify((e as Error).message)}
        }}/>}
        {!comparing&&<CodingStreams study={projected} people={streamPeople} book={bookFilter}
          track={choice} value={{readings,swappedTasks,order:timelineOrder}} apply={v=>{
            setReadings(v.readings);
            if(choice)setTrackSelections(prev=>new Map(prev).set(choice.key,v.swappedTasks));
            setTimelineOrder(v.order);
          }}/>}
        {!comparing&&shortcuts.length>1&&<AnalysisPicker label="Compare streams" icon={Rows2} value="" change={toggleStreams}
          options={shortcuts.map(v=>({id:v.key,label:v.pair.labels.join(' / ')}))}/>}
        {pairView&&!comparingPlans&&(streamPeople.length>0||comparing||shortcuts.length===1)&&<button type="button" className="qv-button sp-toggle" aria-pressed={comparing}
          onClick={()=>toggleStreams(comparing?'':shortcuts[0]?.key)}>
          <Rows2 size={15}/>{comparing?'Exit comparison':'Compare streams'}</button>}
      </>}
      </div>}
    {!report&&!dataView&&!agreementView&&selectedObservation && <div className="qv-observation-evidence"><div className="qv-panel-heading"><strong>{participantLabel(study,selectedObservation.participantId)} · {conditionTask(selectedObservation,study)}</strong>{!selectedObservation.outcome&&<button className="qv-button" onClick={()=>changeSection('compare',[selectedObservation.id])}>Inspect task</button>}<button className="qv-button" onClick={() => openEvidence(selectedObservation.id)}>Open in Workspace <ArrowUpRight size={13}/></button><button className="qv-icon-button" aria-label="Close task details" onClick={()=>setEvidenceObservation('')}><X size={15}/></button></div>{selectedObservation.outcome&&<div className="qr-submission"><button className="analysis-result" onClick={()=>changeSection('compare',[selectedObservation.id])}><Result study={study} o={selectedObservation}/><span data-html2canvas-ignore>Inspect outcome ↗</span></button><AddFigure figure="outcome" target=".qr-submission" origins={()=>rowOrigins([{participant:selectedObservation.participantId,task:selectedObservation.task}])} title="Task outcome" note={[participantLabel(study,selectedObservation.participantId),conditionTask(selectedObservation,study)].join(" · ")}/></div>}{supportingQuotes.length>0&&<details className="se-analysis-quotes" open>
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
      {!rows.length&&narrowed&&!report&&!dataView?null:
      report?<SourceReport inspection={<EvidenceInspection study={study} coding={reportStudy} setStudy={setStudy} filter={{participantIds,taskNames,conditionNames,tags:filterTags,taskIds:preview&&!choice?undefined:complete}} reading={scopeLabel} open={openEvidence} notify={notify}/>} pick={pick} onSessionChange={setReportSession} key={JSON.stringify([bookFilter,baseStream])} comparison={{by:group,dimension,rows:eligible}} roles={roles} complete={complete} preview={preview&&!choice} reading={scopeLabel} study={reportStudy} filter={{participantIds,taskNames,conditionNames,tags:filterTags,taskIds:preview&&!choice?undefined:complete}} openEvidence={openEvidence}/>:agreementView?<Agreement key={baseStream} study={study} pairs={pairs} pair={pair} setPair={setPair} sources={sources} open={openEvidence} rows={rows} by={group} dimension={dimension}/>:dataView?<>
        <AnalysisImport analyze={(d,k)=>{
          if(codes.length&&study.observations.length)relate(linkCodes,JSON.stringify([d.id,k]));
          else{useMeasureTable(d,k);setStatsTab('Descriptive');setMode('Statistics')}
        }} study={study} setStudy={setStudy} notify={notify} templateTasks={tasks} templatePeople={taskNames.length||conditionNames.length?new Set(rows.map(r=>String(r.participant))):
          new Set(study.participants.filter(p=>(!participantIds.length||participantIds.includes(p.id))&&matchesTags(p.tags,filterTags)).map(p=>p.id))} linked={linked=>{
            useMeasureTable(linked);
            const first=externalMetrics(linked).find(k=>!['external_trial','external_execution_order'].includes(k));
            if(first&&codes.length&&study.observations.length)relate(linkCodes,JSON.stringify([linked.id,first]));
            }}/>
      </>:comparingPlans&&impact.error?<div className="qa-empty" role="alert">{impact.error}</div>:paired?paired.rows.length?<StreamComparison study={comparingPlans?study:projected} data={paired} timeDefinition={timeDefinition} setTimeDefinition={setTimeDefinition} mode={mode} order={timelineOrder} by={group} open={openEvidence}/>:
        <div className="qa-empty"><strong>No paired tasks in this selection</strong>
          <p>{comparingPlans?'Select tasks with timed coding, or include coding in progress.':choice?'Select tasks reviewed for both tracks.':'Select tasks with alternative marks in this codebook.'}</p></div>
      :stats?<><Statistics open={openEvidence} participantOnly={typedStats&&activeBindings.every(v=>v.grain==='participant')} video={video} rows={typedStats?statRows:comparisonRows} by={group} dimension={dimension} metric={metric} metrics={allMetrics}
        timeDefinition={timeDefinition} setTimeDefinition={setTimeDefinition} baseline={study} request={statsLaunch} start={<StatisticsStart rows={catalogRows} groups={{...comparisonOptions(catalogRows,conditionLabel,false),...Object.fromEntries(clusterOptions(study).map(s=>[s.id,s.label]))}} initialGrouping={group} upload={()=>setMode('Data')}
          sources={statSources} start={request=>{
            const selected=request.variables,first=selected[0];setStatBindings(selected);
            const source=study.datasets.find(d=>d.id===request.source);
            setDatasetId(source?.id??'');setCodeId('all');setMetric(first.id);
            const view=request.view==='Matrix'&&selected.every(v=>v.kind==='measure')&&selected.length===2?'Correlation':request.view;
            setStatsLaunch({...request,id:Date.now(),second:selected[1]?.id??''});
            setGroup(view==='Group comparison'?request.by:'overall');
            setStatsTab(view);
          }}/>}
        groups={groups} choose={setGroup} tab={statsTab} setTab={tab=>{
          if(tab==='Relationships')relate(selectedCodeId==='all'?linkCodes:{code:selectedCodeId});
          else setStatsTab(tab);
        }} controls={typedStats?exploring?null:<label>Measure<select aria-label="Comparison measure" value={metric} onChange={e=>setMetric(e.target.value)}>{Object.entries(statMetrics).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>:linked?<label>Compare with<select aria-label="Numeric outcome" value={result?.id??''} onChange={e=>setOutcomeKey(e.target.value)}>
          <option value="">Task time (seconds)</option>{outcomesList.map(o=><option key={o.id} value={o.id}>{o.label}</option>)}
        </select></label>:exploring?datasetControl:measureControls} add={addResult}>
        {exploring&&<ExploreStats {...exploreProps}
          setup={statsLaunch&&['Clustering','Matrix'].includes(statsLaunch.view)?{metric:'Count',count:2,codes:statsLaunch.variables.filter(v=>v.kind==='code').map(v=>v.key),measures:statsLaunch.variables.filter(v=>v.kind==='measure').map(v=>v.id)}:clustering&&lastClustering?.key===clusteringKey?lastClustering.setup:undefined}
          remember={setup=>rememberClustering({key:clusteringKey,setup})}
          initialCodes={clustering&&selectedCodeId!=='all'?[...descendantIds(data,selectedCodeId)]:undefined} onApply={applyClusterGroups} source={[bookFilter,versionLabel||choice?.pair.labels[choice.side],external?.name].filter(Boolean).join(' · ')||'Project data'} matrix={statsTab==='Matrix'} extras={typedStats?activeBindings.filter(v=>v.kind==='measure').map(v=>v.binding??v.id):externalMetrics(external)} extraLabels={allMetrics} key={clusteringKey+statsTab+(statsLaunch?.id??'')}/>}
        {linked&&<LinkedAnalysis add={addResult} key={baseStream} study={video} rows={linkedRows} codes={codes} by={group} metric={result?'linked_value':'observed_seconds'}
          label={result?.label??'Task time (seconds)'} initial={linkCodes} changeCodes={setLinkCodes} open={openEvidence} data={()=>setMode('Data')}/>}
        </Statistics></>:custom?<>
      {!preview&&clipComparison&&<div className="clip-totals" role="status">
        <AddFigure figure="alternatives" target=".clip-totals" origins={()=>rowOrigins(clipComparison.runs)} disabled={!clipComparison.count} title="Coding alternatives" note="Default and selected coding across completed tasks"/>
        <div><strong>{codeId==='all'?baseStream||bookFilter||'All active codes':codes.find(c=>c.id===codeId)?.label}</strong>
          <small>{clipComparison.count?clipComparison.count+' completed '+(clipComparison.count===1?'task':'tasks')+' with switched clips':'Complete the affected tasks to compare results.'}</small></div>
        {!!clipComparison.count&&(['primary','selected'] as const).map(side=>{
          const {seconds,points}=clipComparison[side];
          return <div key={side}><small>{side==='primary'?'Default':'Your selection'}</small>
            <strong>{+seconds.toFixed(3)} s · {points} {points===1?'event':'events'}</strong></div>;
        })}
      </div>}
      {combined&&<div className="version-context"><strong>Parent coverage</strong><span>{combined.map(c=>c.label).join(' + ')} · Overlapping time counts once.</span></div>}
      {choice&&<div className="version-context"><strong>{trackSummary||choice.pair.labels.join(' / ')}</strong>
        <span>{choice.pair.kind==='coders'?rows.filter(r=>r.coding_source==='Saved').length+' of '+rows.length+' tasks have coder tracks':rows.filter(r=>r.coding_source!=='Original').length+' compared · '+rows.filter(r=>r.coding_source==='Original').length+' unchanged'}</span>
        <Help label="Version coverage">{choice.pair.kind==='coders'?'Only reviewed tasks from these coders contribute. Missing tracks never inherit the working timeline.':'The selected reading applies where available. Other tasks keep their original coding. Only reviewed tasks contribute to coding statistics.'}</Help>
      </div>}
    <section className="qs-work">
      <div className="qs-line qb-toolbar">
        <div className="qa-options">
          <button aria-pressed={building} onClick={()=>selectBuilder(builder)}><PanelsTopLeft size={15}/>Chart Builder</button>
          <button aria-pressed={editorTab==='templates'} onClick={()=>{setEditorTab('templates');setChartPick(undefined)}}><LayoutGrid size={15}/>Templates</button>
          <button aria-pressed={advancedMode} onClick={()=>{if(!advancedMode){if(!keepDraft)useTemplate('Current builder chart');setEditorTab('dsl')}}}><SquareCode size={15}/>Advanced</button>
        </div>
        <div className="qs-actions">{study.views.length>0&&<select aria-label="Load a saved view" value="" onChange={e=>loadView(e.target.value)}><option value="">Saved views ({study.views.length})</option>{study.views.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</select>}
          {building&&<button className="qv-button" disabled={chartEmpty} onClick={()=>download('chart-data.csv',toCsv(plotted),'text/csv')}><ArrowDownToLine size={14}/>Chart data</button>}
          {editorTab!=='templates'&&<button className="qv-button" disabled={editorTab==='dsl'&&spec!==appliedSpec} onClick={()=>setSaving(true)}><BookmarkPlus size={14}/>Save view</button>}
        </div>
      </div>
      {editorTab==='templates'?<TemplateGallery pick={selectBuilder}/>:building?
        <ChartBuilderPanel b={builder} set={selectBuilder} reset={()=>{setGroup('overall');selectBuilder(preset('bar'))}} metrics={allMetrics} condition={conditionLabel} split={splitControl}
          dataset={datasetControl} relate={()=>relate(codeId==='all'?linkCodes:{code:codeId},
            builder.y.startsWith('external_')?JSON.stringify([datasetId,builder.y]):builder.x.startsWith('external_')?JSON.stringify([datasetId,builder.x]):builder.y==='observed_seconds'||builder.x==='observed_seconds'?'':undefined)} title={built.label} caption={chartEmpty?'':chartNote} ready={chartReady&&!chartEmpty} add={addChart}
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
        {editorTab==='dsl'&&(spec.includes('"comparison"')||['Task dots','Group distribution'].some(key=>spec===chartTemplate(key,metric,allMetrics[metric])))&&<>{measureControls}
          {spec.includes('"comparison"')&&<label>Average by<select aria-label="Aggregation unit" value={weighting} onChange={e=>setWeighting(e.target.value)}>
            <option value="observation">Task</option><option value="participant">Participant</option>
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
              {(editorTab==='dsl'?['Current builder chart','Task dots','Group distribution','Group means',...queryFields(queryResult??[])?['SQL result']:[]]:Object.keys(sqlTemplates))
                .map(k=><option key={k}>{k}</option>)}
            </select>
            {editorTab==='dsl'?<button className="qv-button qv-primary" onClick={applyChart}><Play size={13}/>Run chart</button>:
              <button className="qv-button qv-primary" disabled={sqlBusy} onClick={()=>void runQuery()}><Play size={13}/>{sqlBusy?'Running…':'Run query'}</button>}
          </div>
          {editorTab==='dsl'?<textarea className="qv-code-editor" aria-label="Vega-Lite DSL" spellCheck={false} value={spec} onChange={e=>{setKeepDraft(true);setSpec(e.target.value)}}/>:
            <textarea className="qv-code-editor qv-sql-editor" aria-label="SQL query" value={query} spellCheck={false} onChange={e=>{queryVersion.current++;setQuery(e.target.value);setQueryResult(null);setQueryError('')}}/>}
          <details className="qs-fields"><summary>Data sources &amp; fields</summary>
            <p><b>observations</b> · One row per selected task. Missing coding values stay blank.</p>
            <code>{[...new Set([...(editorTab==='dsl'?['analysis_group','run_index']:[]),...comparisonRows.flatMap(Object.keys)])].join(', ')}</code>
            {editorTab==='dsl'?<>
              <p><b>code_runs</b> · One row for each combination of an included task and a code used in this selection. Includes code, code_id and per-code measures.</p>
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
            <div className="qs-line"><strong>Chart preview{showDefault&&!noValues&&<Help label="Mean">Mean per {weighting==='participant'?'participant':'task'}. Select a bar to compare outcomes and clips.</Help>}{appliedSpec===chartTemplate('Task dots',metric,allMetrics[metric])&&!noValues&&<Help label="Task dots">Each dot represents one task. Hover for the participant and task.</Help>}</strong>
              <div className="qs-actions">
                <button className="qv-button" disabled={!chartReady||spec!==appliedSpec||needsQuery} onClick={addChart}><FilePlus2 size={14}/>Add snapshot</button>
                <button className="qv-icon-button" disabled={!chartReady||spec!==appliedSpec||needsQuery} aria-label="Export chart as SVG" onClick={async()=>{if(view.current)download('comparison.svg',await view.current.toSVG(),'image/svg+xml')}}><ArrowDownToLine size={16}/></button>
              </div>
            </div>
            {spec!==appliedSpec&&<p role="status">Run chart to preview your edits.</p>}
            {chartError&&<div className="qv-error" role="alert">{chartError}</div>}
            {needsQuery?<p>Run your SQL query to refresh this chart.</p>:noValues?<p>No values for this measure. Change the selection or measure.</p>:<div ref={chart} className="qv-chart"/>}
          </>:<>
            <div className="qs-line"><strong>Query results{queryResult?' · '+queryResult.length+' rows':''}</strong>
              {!!queryResult?.length&&<div className="qs-actions">
                {queryFields(queryResult)&&<button className="qv-text-button" onClick={()=>{useTemplate('SQL result');setEditorTab('dsl')}}>Visualize</button>}
                <button className="qv-button" onClick={()=>addResult({title:'SQL results',note:'Read-only query',method:query,rows:queryResult})}><FilePlus2 size={14}/>Add snapshot</button>
                <button className="qv-icon-button" aria-label="Export results" onClick={()=>download('query-result.csv',toCsv(queryResult),'text/csv')}><ArrowDownToLine size={15}/></button>
              </div>}
            </div>
            {queryError?<div className="qv-error" role="alert">{queryError}</div>:queryResult?<DataTable rows={queryResult}/>:<p>Run the query to preview rows here. Results with a label and a number can open in Vega-Lite.</p>}
          </>}
        </div>
      </div>
      </>}
    </section>
      {chartPick&&<ChartComparisonPanel study={video} selection={chartPick} open={openEvidence} dismiss={()=>setChartPick(undefined)}/>}
    {saving && <div className="qv-modal-backdrop"><section className="qv-modal" role="dialog" aria-modal="true" aria-label="Save view"><button className="qv-modal-close" aria-label="Close" onClick={() => setSaving(false)}><X size={20}/></button><h2>Save analysis view<Help label="Saved view">Saves the chart settings and filters. Reopen a view to use current data. Report snapshots keep the original results.</Help></h2><label className="qv-field">View name<input value={viewName} onChange={e => setViewName(e.target.value)} placeholder="For example: A/B comparison for route planning"/></label><button className="qv-button qv-primary" disabled={!viewName.trim()||editorTab==='dsl'&&spec!==appliedSpec} onClick={saveView}><Save size={15}/>Save</button></section></div>}
      </>:empty?emptyScope:!included.size&&rows.length>0&&codeId!=='all'?<div className="qa-empty">
        <strong>No matches for this code</strong>
        <button className="qv-button" onClick={()=>{setCodeId('all');update({branch:[]})}}>Show all codes</button>
      </div>:!included.size&&rows.length>0?<div className="qa-empty">
        <strong>{rows.some(r=>r.observed_seconds)?'No coding yet'+(bookFilter?' in '+bookFilter:''):'No recordings for these tasks'}</strong>
        <p>{rows.some(r=>r.observed_seconds)?'Add a code in Workspace to see it here.':'Add a recording in Workspace to start coding.'}</p>
        <button className="qv-button" onClick={()=>openEvidence(String((rows.find(r=>r.observed_seconds)??rows[0]).observation_id))}>Open in Workspace <ArrowUpRight size={14}/></button>
      </div>:mode==='Co-occurrence'?<Cooccurrence {...exploreProps} book={bookFilter} preview={preview&&!choice} change={setMode}/>:mode==='Timeline'?<OverlapAnalysis temporal={(controls,codes)=><Temporal {...exploreProps} controls={controls} codes={codes}/>} order={timelineOrder} by={group} eligible={eligible} open={openEvidence} study={video} tasks={included} book={bookFilter||(baseStream&&codes.length?bookOf(codes[0]):'')} stream={baseStream}/>:<Patterns onSummaryChange={v=>{setMode(v);setChartPick(undefined)}} sequence={mode==='Transitions'&&codeId!=='all'?data:undefined} relate={relate} scope={scope} by={group} dimension={dimension} config={config} update={update} rows={eligible} study={video} mode={mode} open={openEvidence} preview={preview&&!choice}/>}
    </>}
    </section>
  </div></FigureContext.Provider>;
}

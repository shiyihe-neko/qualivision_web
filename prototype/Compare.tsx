import {compareClusterNames,clusterOptions,clusterMembers,outsideCluster} from './clusterGroups';
import {participantLabel} from './model';
import {conditionTask,conditionName} from './taskContext';
import {taskLabel} from './model';
import {clipRange} from './clipEditing';
import {codedIds,preferredSources} from './recordingEvidence';
import {EvidencePlayer} from './EvidencePlayer';
import {initialPlayback} from './playback';
import {saveExcerpt} from './evidencePlayback';
import {bookOf,codeLabel} from './codeGroups';
import {repeatedTasks,repeatLabel,taskCount} from './taskRepetitions';
import {groupName} from './projectTables';
import {AnalysisPicker} from './AnalysisPicker';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {ArrowLeft, ArrowUpRight, Columns2, X, Pencil, Play, Clock, Tag, SlidersHorizontal, ChartColumn, GalleryHorizontal} from 'lucide-react';
import {matchesCondition} from './scopes';
import {linkedClips,sharedOutcomes} from './workspaceData';
import {clock, Study} from './model';
import {participantMaterials, matchesTags} from './materials';
import {materialCues} from './materialContent';
import {useFileSource} from './fileStore';
import {measures, streamOf, taskDuration, taskIdsByClipCode, clipCodeRunCounts, matchingOutcomeClips, type ClipMatchMode} from './outcomes';
import {completeOutcomeRows,metricScales} from './outcomeLayout';
import {OutcomeDetail,OutcomeMatrix,usePreviews} from './OutcomeMatrix';
import {CaseProps, SingleResult, EditOutcome, LinkClip} from './Outcome';
import {AnalysisSelection,type AnalysisFilters} from './AnalysisSelection';
import {tasksInScope} from './analysisData';

type OpenClip = (id:string,time?:number,recordings?:string[])=>void;
interface Props extends Omit<CaseProps,'o'> {
  analysisFilters:AnalysisFilters;
  openEvidence: OpenClip;
  filterTags:string[];
  setFilterTags:(tags:string[])=>void;
  focusIds:string[];
  clearFocus:()=>void;
  onImport:()=>void;
}
const hints:Record<string,string> = {
  'Min contrast':'Lowest contrast ratio against white, using sRGB relative luminance',
  'Min RGB gap':'Smallest Euclidean distance between sRGB triples (0–255 per channel), not perceptual ΔE',
};
const unique=(items:string[])=>[...new Set(items)];
function TaskDuration({o}:Pick<CaseProps,'o'>) {
  const duration=taskDuration(o);
  return duration?<span className="outcome-duration" role="img" aria-label={duration.description} title={duration.description}>
    <Clock size={13} aria-hidden="true"/>{duration.label}
  </span>:null;
}

type TaskMetrics={values:Map<string,Record<string,number>>;ranges:ReturnType<typeof metricScales>};
function Metrics({metrics,o,fields}:{metrics:TaskMetrics;o:Study['observations'][number];fields:string[]}) {
  if(!fields.length)return null;
  const values=metrics.values.get(o.id)!;
  return <dl className="metrics">{fields.map(field=>{
    const value=values[field],range=metrics.ranges.get(field);
    const unit=field==='Min contrast'?':1':'';
    const scale=range&&(range.max-range.min);
    const baseline=scale&&range?-range.min/scale*100:0;
    const width=scale?Math.abs(value)/scale*100:0;
    const hint=(hints[field]??field)+(range?' · Scale '+range.min+unit+' to '+range.max+unit:'');
    return <div key={field} title={hint}>
      <dt>{field.split(' · ').pop()}</dt><dd>{value==null?'—':value+unit}</dd>
      {value!=null&&range&&<div className="om-measure" aria-hidden="true">
        <i style={{left:(value<0?baseline-width:baseline)+'%',width:width+'%'}}/>
        {range.min<0&&<b style={{left:baseline+'%'}}/>}
      </div>}
    </div>;
  })}</dl>
}

const matchLabels:Record<ClipMatchMode,string>={any:'Any code',all:'All in one task',same:'All on one clip'};

function CaseColumn({study,setStudy,o,openEvidence,edit,fields,repeats,matched,previews,metrics}:CaseProps & {metrics:TaskMetrics;previews:ReturnType<typeof usePreviews>;matched?:Set<string>;repeats:Map<string,number>; openEvidence:OpenClip; edit:()=>void; fields:string[]}) {
  const session=study.sessions.find(s=>s.id===o.sessionId)!;
  const [source,setSource]=useState(session.recordings[0]?.id);
  const r=session.recordings.find(x=>x.id===source)??session.recordings[0];
  const src=useFileSource(r?.fileKey,r?.src);
  const player=useRef<HTMLVideoElement>(null);
  const [time,setTime]=useState(o.start), [follow,setFollow]=useState(true);
  const [version,setVersion]=useState('');
  const transcripts=participantMaterials(study,o.participantId).filter(m=>!!r && m.sessionId===session.id && m.recordingId===r.id && !m.asOutcome && m.kind==='text');
  const transcript=transcripts.find(m=>m.id===version)??transcripts[0];
  const cues=transcript?materialCues(study,transcript).filter(c=>c.end>o.start&&c.start<o.end):[];
  const active=cues.find(c=>c.start<=time&&time<c.end);
  const list=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    const el=list.current?.querySelector<HTMLElement>('.current');
    if(follow && el && list.current) list.current.scrollTop=el.offsetTop-18;
  },[active?.id,follow,source]);
  function seek(t:number){
    const next=Math.max(o.start,Math.min(o.end,t));
    setTime(next);
    if(player.current && r) player.current.currentTime=Math.max(0,next+r.offset);
  }
  const [preview,setPreview]=useState<Study['evidence'][number]>();
  function inspectClip(e:Study['evidence'][number]){
    player.current?.pause();
    setPreview(e);
  }
  function showInPlayer(e:Study['evidence'][number]) {
    setPreview(undefined);
    if(r && e.recordingIds?.length && !e.recordingIds.includes(r.id)){
      setSource(e.recordingIds[0]);setTime(e.start);
    } else seek(e.start);
  }
  const [showAll,setShowAll]=useState(false);
  const [expanded,setExpanded]=useState(false);
  const allClips=study.evidence.filter(e=>e.observationId===o.id).sort((a,b)=>a.start-b.start);
  const clips=matched&&!showAll?allClips.filter(e=>matched.has(e.id)):allClips;
  const linked=linkedClips(study,o);
  return <article className="case-column qv-panel" data-media={!!r}>
    <header><div><b>{participantLabel(study,o.participantId)}{conditionName(o.condition)&&' · '+o.condition}</b><small>{taskLabel(study,o.task)}{repeats.has(o.id)?' · '+repeatLabel(repeats,o.id):''}{o.order?' · Order '+o.order:''}<TaskDuration o={o}/></small></div>
      <button className="qv-icon-button" aria-label={'Edit outcome '+participantLabel(study,o.participantId)} title="Edit outcome" onClick={edit}><Pencil size={15}/></button>
      <button className="qv-button" onClick={()=>openEvidence(o.id,time,r?[r.id]:undefined)}>Workspace <ArrowUpRight size={14}/></button>
    </header>
    <div className="om-case-result">
      <OutcomeDetail study={study} task={o} previews={previews}/>
      <Metrics metrics={metrics} o={o} fields={fields}/>
    </div>
    <div className="om-case-clips">
    {!!r&&<><div className="case-label"><b>Coding evidence</b>
      {matched?<><small>{matched.size} of {allClips.length} match</small>
        {matched.size<allClips.length&&<button onClick={()=>setShowAll(!showAll)}>{showAll?'Matching only':'Show all clips'}</button>}</>:<small>{allClips.length} {allClips.length===1?'clip':'clips'} · {linked.size} linked</small>}
    </div>
    {(expanded?clips:clips.slice(0,5)).map(e=><div key={e.id} className="clip-row">
      <button title="Play clip" onClick={()=>inspectClip(e)}>
        <time><Play size={11}/>{clock(e.start)}</time><span>{study.assignments.filter(a=>a.evidenceId===e.id).map(a=>{
          const c=study.codes.find(c=>c.id===a.codeId)!;
          return <span key={a.id} title={streamOf(c)} style={{borderColor:c.color}}>{study.alternativeBooks?.length&&bookOf(c)+" / "}{c.label}</span>
        })}<small>{e.memo}</small></span>
      </button>
      <button className="qv-icon-button" title="Open in Workspace" aria-label={'Open in Workspace · '+participantLabel(study,o.participantId)+' · '+clipRange(e)}
        onClick={()=>openEvidence(o.id,e.start,preferredSources(codedIds(session.recordings,e),r.id))}><ArrowUpRight size={15}/></button>
      <LinkClip study={study} o={o} id={e.id} setStudy={setStudy}/>
    </div>)}
    {clips.length>5&&<button className="qv-text-button" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
      {expanded?'Show fewer clips':'Show '+(clips.length-5)+' more clips'}
    </button>}
    {!clips.length&&<small>No coded clips</small>}</>}
    </div>
    <div className="om-case-media">
    <div className="clip-list quick-clips">{clips.filter(e=>linked.has(e.id)&&e.excerpt).map(e=><button key={e.id} title={e.memo} onClick={()=>inspectClip(e)}><Play size={12}/>{e.excerpt?.title||clock(e.excerpt?.start??e.start)}</button>)}</div>
    {!!r&&<div className="case-media">
      {session.recordings.length>1&&<select aria-label="Recording" value={r?.id} onChange={e=>{setSource(e.target.value);setVersion('')}}>{session.recordings.map(x=><option key={x.id} value={x.id}>{x.label}</option>)}</select>}
      {r && src ? <video key={r.id} ref={player} controls playsInline src={src} preload="metadata"
        className={r.kind==='audio'?'audio':''} onLoadedMetadata={()=>seek(time)}
        onTimeUpdate={({currentTarget:v})=>{
          const t=v.currentTime-r.offset;
          if(t>=o.end) { v.pause(); if (t>o.end+.05) seek(o.end); }
          if(t<o.start-.05 && o.start+r.offset>0) seek(o.start);
          else setTime(Math.max(o.start,Math.min(o.end,t)));
        }} onPlay={()=>{if(time>=o.end-.05)seek(o.start)}}/>:<p>No recording available</p>}
    </div>}
    {transcript && <><div className="case-label"><b>Transcript</b>
      {transcripts.length>1&&<select aria-label="Transcript version" value={transcript.id} onChange={e=>setVersion(e.target.value)}>{transcripts.map(m=><option key={m.id} value={m.id}>{m.label}</option>)}</select>}
      {!!cues.length&&<button aria-pressed={follow} onClick={()=>setFollow(!follow)}>{follow?'Following':'Static'}</button>}</div>
      <div className="case-cues" ref={list}>{cues.length?cues.map(c=><button key={c.id} className={follow&&c.id===active?.id?'current':''} onClick={()=>seek(c.start)}>
        <time>{clock(Math.max(o.start,c.start))}</time>{c.text}</button>):transcript.text}</div></>}
    </div>
    {preview&&<EvidencePlayer key={preview.id} project={study.id} clip={preview} observation={o} recordings={session.recordings} playback={initialPlayback}
      close={()=>setPreview(undefined)} jump={()=>showInPlayer(preview)}
      save={range=>{setStudy(s=>saveExcerpt(s,preview.id,range));setPreview(undefined)}}/>}
  </article>
}

export default function Compare({analysisFilters,study,setStudy,openEvidence,filterTags,setFilterTags,focusIds,clearFocus,onImport}:Props) {
  const observations=study.observations;
  const repeats=repeatedTasks(observations);
  const factor='Condition';
  const hasCondition=observations.some(o=>conditionName(o.condition));
  const byPerson=new Map(study.participants.map(p=>[p.id,p]));
  const hasGroup=study.participants.some(p=>p.group&&p.group!=='Ungrouped');
  const {participantIds,taskNames,conditionNames}=analysisFilters;
  const [selectedCodes,setCodes]=useState<string[]>([]);
  const [matchMode,setMatchMode]=useState<ClipMatchMode>('any');
  const clipCounts=useMemo(()=>{
    const counts=new Map<string,number>();
    for(const e of study.evidence)counts.set(e.observationId,(counts.get(e.observationId)??0)+1);
    return counts;
  },[study.evidence]);
  const byCode=useMemo(()=>taskIdsByClipCode(study),[study]);
  const codes=study.codes.filter(c=>!c.deletedAt&&!c.textOnly&&byCode.has(c.id));
  const selectedLabels=selectedCodes.map(id=>{
    const c=study.codes.find(c=>c.id===id);
    return c?codeLabel(c,study.codes):'Unavailable code';
  });
  const changeCodes=(ids:string[])=>{setCodes(ids);if(ids.length<2)setMatchMode('any')};
  const clearCodes=()=>changeCodes([]);
  const clipMatches=useMemo(()=>matchingOutcomeClips(study,selectedCodes,matchMode),[study,selectedCodes,matchMode]);
  const [allTasks,setAllTasks]=useState(false);
  const requireAll=taskNames.length>1&&allTasks;
  useEffect(()=>{if(taskNames.length<2)setAllTasks(false)},[taskNames.length]);
  const narrowed=!!(participantIds.length||taskNames.length||conditionNames.length||filterTags.length||clipMatches);
  const resetFilters=()=>{analysisFilters.reset();setFilterTags([]);clearCodes();setAllTasks(false)};
  const partition=study.clusterSets?.find(s=>s.id===analysisFilters.clusterId);
  const members=partition&&clusterMembers(partition);
  const [group,setGroup]=useState<'task'|'condition'|'participantId'|'order'|'group'>(hasCondition?'condition':hasGroup?'group':'participantId');
  const [selection,setSelection]=useState<string[]>([]),[detail,setDetail]=useState<string[]>([]);
  const [editing,setEditing]=useState(''), [chart,setChart]=useState(false);
  const measurements=useMemo(()=>new Map(observations.map(o=>[o.id,measures(study,o)])),[study,observations]);
  const allFields=useMemo(()=>unique([...measurements.values()].flatMap(v=>Object.keys(v))),[measurements]);
  const [hidden,setHidden]=useState<string[]>(()=>allFields.filter(k=>k.includes(' · ')));
  const fields=allFields.filter(k=>!hidden.includes(k));
  const byId=new Map(observations.map(o=>[o.id,o]));
  const selected=selection.filter(id=>byId.has(id));
  const cases=(focusIds.length?focusIds:detail).flatMap(id=>byId.get(id)??[]);
  const scoped=tasksInScope(study,analysisFilters,filterTags);
  const groupOf=(o:Study['observations'][number])=>members?members.get(o.participantId)??outsideCluster:group==='group'?(groupName(byPerson.get(o.participantId)?.group)||'No group assigned'):group==='order'?(o.order?'Order '+o.order:'Order unrecorded'):o[group];
  const matrixGroup=members?groupOf:group==='condition'?undefined:group==='participantId'||group==='task'?()=>'' :groupOf;
  const base=clipMatches?scoped.filter(o=>clipMatches.has(o.id)):scoped;
  // Check for task records within each participant and condition, independent of outcome files.
  const qualified=useMemo(()=>requireAll?completeOutcomeRows(observations.filter(o=>
    !clipMatches||clipMatches.has(o.id)),taskNames):undefined,[requireAll,observations,taskNames,clipMatches]);
  const qualifiedIds=qualified&&new Set(qualified.map(o=>o.id));
  const visible=qualifiedIds?base.filter(o=>qualifiedIds.has(o.id)):base;
  const eligibleRows=qualified?.filter(o=>matchesTags(byPerson.get(o.participantId)?.tags,filterTags))
    .map(o=>({participant:o.participantId,condition:o.condition,task:o.task}));
  const codeCounts=()=>clipCodeRunCounts(study,scoped,matchMode,clipMatches);
  const matchCount=clipMatches?visible.reduce((n,o)=>n+(clipMatches.get(o.id)?.size??0),0):0;
  const canRelax=!!clipMatches&&!base.length&&matchMode!=='any'&&scoped.some(o=>selectedCodes.some(id=>byCode.get(id)?.has(o.id)));
  const visibleIds=new Set(visible.map(o=>o.id));
  const selectedVisible=selected.filter(id=>visibleIds.has(id));
  const outside=selected.length-selectedVisible.length;
  const previews=usePreviews(study,cases.length?cases:visible,true);
  const matrixTasks=members?[...visible].sort((a,b)=>compareClusterNames(groupOf(a),groupOf(b))):group==='order'?[...visible].sort((a,b)=>groupOf(a).localeCompare(groupOf(b),'en',{numeric:true})):visible;
  const edit=observations.find(o=>o.id===editing);
  useEffect(()=>{setDetail([])},[participantIds,taskNames,conditionNames,filterTags,partition]);
  const [scroll,setScroll]=useState(0);
  function focus(ids:string[]){setScroll(window.scrollY);setDetail(ids);window.scrollTo(0,0)}
  function back(){clearFocus();setDetail([]);requestAnimationFrame(()=>window.scrollTo(0,scroll))}
  const comparing=cases.length>0;
  const shown=comparing?cases:visible;
  const metrics={values:measurements,ranges:metricScales((shown.length>1?shown:observations).map(o=>measurements.get(o.id)!))};
  const restrictToTasks=comparing||!!taskNames.length||!!clipMatches;
  const people=restrictToTasks?shown.map(o=>o.participantId):study.participants.filter(p=>
    (!participantIds.length||participantIds.includes(p.id))&&matchesTags(p.tags,filterTags)&&(!conditionNames.length||visible.some(o=>o.participantId===p.id)||
      study.materials?.some(m=>m.participantId===p.id&&m.scopeCondition&&conditionNames.includes(m.scopeCondition)))).map(p=>p.id);
  const contexts=new Map<string,Set<string>>();
  for(const o of shown){
    if(!contexts.has(o.participantId))contexts.set(o.participantId,new Set());
    contexts.get(o.participantId)!.add(o.condition);
  }
  const shared=sharedOutcomes(study,people,restrictToTasks?contexts:undefined)
    .filter(x=>comparing||!conditionNames.length||!x.condition||conditionNames.includes(x.condition))
    .filter(x=>!restrictToTasks||!x.conditionLabel||shown.some(o=>
      o.participantId===x.participantId&&matchesCondition(o,x.condition,x.conditionLabel)));
  const sharedPanel=(['participant','condition'] as const).map(scope=>{
    const items=shared.filter(x=>x.row.scope===scope);
    if(members)items.sort((a,b)=>compareClusterNames(members.get(a.participantId)??outsideCluster,members.get(b.participantId)??outsideCluster));
    if(!items.length)return null;
    return <section key={scope} className="compare-shared" data-scope={scope}>
      <h2>{scope==='participant'?'Participant':factor} outcomes <small>{items.length}</small></h2>
      <div className={'shared-grid'+(comparing?' inspecting':'')}>{items.map(({participantId,condition,conditionLabel,row})=>
        <article className="qv-panel" key={JSON.stringify([participantId,conditionLabel,condition,row.id])}>
          <header><strong>{members&&(members.get(participantId)??outsideCluster)+' · '}{participantLabel(study,participantId)}{condition?' · '+condition:''}</strong><small>{row.label}</small></header>
          <SingleResult study={study} value={row.value} large={comparing}/>
          {row.value?.note&&<p>{row.value.note}</p>}
        </article>)}</div>
    </section>;
  });
  if(!observations.length&&!sharedOutcomes(study,study.participants.map(p=>p.id)).length) return <div className="qv-empty-study qv-panel"><h2>No tasks yet</h2><button className="qv-button qv-primary" onClick={onImport}>Import participant folders</button></div>
  return <>
    {edit&&<EditOutcome study={study} setStudy={setStudy} o={edit} close={()=>setEditing('')}/>}
    {cases.length ? <>
      <div className="compare-head"><button className="qv-button" onClick={back}><ArrowLeft size={15}/>All outcomes</button>
        <h1>{cases.length===1?'Task outcomes':'Compare '+taskCount(cases.length)}</h1>
      </div>
      {sharedPanel}
      <div className="case-grid" style={{'--cols':Math.min(3,cases.length)} as React.CSSProperties}>{cases.map(o=><CaseColumn key={o.id} matched={focusIds.length?undefined:clipMatches?.get(o.id)} {...{o,study,setStudy,openEvidence,fields,repeats,previews,metrics}} edit={()=>setEditing(o.id)}/>)}</div>
    </> : <>
      <div className="qa qv-panel qa-outcomes">
        <AnalysisSelection taskMatch={{requireAll,change:setAllTasks,eligibleRows}}
          filters={analysisFilters} study={study} {...{filterTags,setFilterTags,clipMatches,clearCodes}} hasSharedResults={!!shared.length}
          conflictMessage={canRelax?(matchMode==='same'?'No single clip has all selected codes.':'No task contains all selected codes.'):undefined}>
          {(!!codes.length||!!clipMatches)&&<AnalysisPicker label="Clip codes" icon={Tag} all="All clip codes" multiple
            summary={selectedCodes.length>1?selectedCodes.length+' clip codes':undefined}
            note={selectedCodes.length>1?<div className="qa-match-mode" role="group" aria-label="Match clip codes">
              {(Object.keys(matchLabels) as ClipMatchMode[]).map(mode=><label key={mode}>
                <input type="radio" name="clip-match" checked={matchMode===mode} onChange={()=>setMatchMode(mode)}/>
                {matchLabels[mode]}
              </label>)}
            </div>:undefined}
            counts={codeCounts} value={selectedCodes} change={changeCodes}
            options={codes.map(c=>({id:c.id,label:codeLabel(c,codes)+(c.archived?' · Archived':'')}))}/>}
          {narrowed&&<button className="qv-text-button" onClick={resetFilters}>Clear filters</button>}
          <div className="qa-matrix-tools">
            <AnalysisPicker label="Group by" prefix="Group by" value={partition?.id??group} change={id=>{
              const saved=study.clusterSets?.find(x=>x.id===id);
              analysisFilters.setClusterId(saved?.id??'');
              if(!saved)setGroup(id as typeof group);
            }}
              options={[
                ...clusterOptions(study),...(hasCondition?[{id:'condition',label:factor}]:[]),
                ...(hasGroup?[{id:'group',label:'Participant group'}]:[]),
                {id:'participantId',label:'Participant'},{id:'task',label:'Task'},
                ...(observations.some(o=>o.order)?[{id:'order',label:'Execution order'}]:[])
              ]}/>
            {!!allFields.length&&<AnalysisPicker label="Task metrics" icon={SlidersHorizontal} multiple
              note="Show in the matrix" summary="Task metrics" options={allFields.map(id=>({id,label:id,hint:hints[id]}))}
              value={fields} change={next=>setHidden(allFields.filter(k=>!next.includes(k)))}/>}
            {observations.some(o=>o.outcome?.colors.length)&&<div className="switcher">{[false,true].map(b=><button key={String(b)} title={b?'Relative luminance':'Swatches'} aria-label={b?'Relative luminance':'Swatches'} aria-pressed={chart===b} onClick={()=>setChart(b)}>{b?<ChartColumn size={16}/>:<GalleryHorizontal size={16}/>}</button>)}</div>}
            <div className="qa-compare-actions">
              {!!outside&&<small>{outside} hidden selection{outside===1?'':'s'} excluded</small>}
              <button className="qv-icon-button" title="Clear selection" aria-label="Clear selection" disabled={!selected.length} onClick={()=>setSelection([])}><X size={16}/></button>
              <button title={selectedVisible.length?"Review selected outcomes":"Select outcomes using the checkboxes"} className="qv-button qv-primary" disabled={!selectedVisible.length} onClick={()=>focus(selectedVisible)}><Columns2 size={16}/>Compare{selectedVisible.length?' ('+selectedVisible.length+')':''}</button>
            </div>
          </div>
        </AnalysisSelection>
        {requireAll&&!visible.length&&!!base.length&&<div className="qa-code-match" role="status">
          No matches for all {taskNames.length} tasks in the same condition.
          <button className="qv-text-button" onClick={()=>setAllTasks(false)}>Switch to OR</button>
        </div>}
        {clipMatches&&<div className="qa-code-match" role="status">
          <b>{selectedLabels.join(matchMode==='any'?' or ':' and ')}</b>
          {matchMode!=='any'&&' · '+matchLabels[matchMode]} · {taskCount(visible.length)} · {matchCount} matching {matchCount===1?'clip':'clips'}
          {canRelax&&
            <button className="qv-text-button" onClick={()=>setMatchMode('any')}>Match any code</button>}
        </div>}
      </div>
      {sharedPanel}
      {!!shared.length&&!!visible.length&&<h2 className="local-heading">Task &amp; recording outcomes</h2>}
      {!visible.length&&!shared.length&&!narrowed&&<div className="qv-empty">No matching outcomes.</div>}
      {!!visible.length&&<OutcomeMatrix study={study} tasks={matrixTasks} previews={previews} chart={chart}
        groupBy={matrixGroup} transpose={!partition&&group==='task'}
        selected={selected} toggle={id=>setSelection(selected.includes(id)?selected.filter(x=>x!==id):[...selected,id])}
        inspect={id=>focus([id])} edit={setEditing} footer={o=>{
          const count=clipMatches?.get(o.id)?.size??clipCounts.get(o.id)??0;
          const label=[participantLabel(study,o.participantId),conditionTask(o,study),repeatLabel(repeats,o.id)].filter(Boolean).join(' · ');
          return <>
            <TaskDuration o={o}/>
            <button className="om-clips" onClick={()=>focus([o.id])}>{!!count&&<Play size={11}/>}{count?count+(clipMatches?' matching':'')+' clip'+(count===1?'':'s'):'Review'}</button>
            <button className="qv-icon-button" title="Edit outcome" aria-label={'Edit '+label} onClick={()=>setEditing(o.id)}><Pencil size={14}/></button>
            <button className="qv-icon-button" title="Open in Workspace" aria-label={'Open workspace for '+label} onClick={()=>openEvidence(o.id)}><ArrowUpRight size={14}/></button>
            <Metrics metrics={metrics} o={o} fields={fields}/>
          </>;
        }}/>}
    </>}
  </>
}

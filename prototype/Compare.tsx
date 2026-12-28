import {participantLabel} from './model';
import {conditionTask,conditionName} from './taskContext';
import {taskLabel} from './model';
import {clipRange} from './clipEditing';
import {codedIds,preferredSources} from './recordingEvidence';
import {EvidencePlayer} from './EvidencePlayer';
import {initialPlayback} from './playback';
import {saveExcerpt} from './evidencePlayback';
import {bookOf} from './codeGroups';
import {repeatedTasks,repeatLabel,taskCount} from './taskRepetitions';
import {groupName} from './projectTables';
import Help from './Help';
import React, {useEffect, useRef, useState} from 'react';
import {ArrowLeft, ArrowUpRight, Columns2, Pencil, Play, SlidersHorizontal, ChartColumn, GalleryHorizontal} from 'lucide-react';
import {isShared,matchesCondition} from './scopes';
import {linkedClips,sharedOutcomes,outcomesFor,hasOutcome} from './workspaceData';
import {clock, Study} from './model';
import {participantMaterials, matchesTags} from './materials';
import {materialCues} from './materialContent';
import {useFileSource} from './fileStore';
import {measures, streamOf} from './outcomes';
import {CaseProps, Result, SingleResult, EditOutcome, LinkClip} from './Outcome';
import ParticipantTagFilter from './ParticipantTagFilter';

type OpenClip = (id:string,time?:number,recordings?:string[])=>void;
interface Props extends Omit<CaseProps,'o'> {
  openEvidence: OpenClip;
  filterTags:string[];
  setFilterTags:(tags:string[])=>void;
  focusId:string;
  clearFocus:()=>void;
  onImport:()=>void;
}
const hints:Record<string,string> = {
  'Min contrast':'Lowest contrast ratio against white, using sRGB relative luminance',
  'Min RGB gap':'Smallest Euclidean distance between sRGB triples (0–255 per channel), not perceptual ΔE',
  'Time (s)':'Observation duration in seconds',
};
const unique=(items:string[])=>[...new Set(items)];
function Metrics({study,o,fields}:Pick<CaseProps,'study'|'o'> & {fields:string[]}) {
  const values=measures(study,o);
  return <dl className="metrics">{fields.map(field=><div key={field} title={hints[field]??field}>
    <dt>{field.split(' · ').pop()}</dt><dd>{values[field]??'—'}{field==='Min contrast' && values[field]!=null?':1':''}</dd>
  </div>)}</dl>
}

function CaseColumn({study,setStudy,o,openEvidence,edit,fields,repeats}:CaseProps & {repeats:Map<string,number>; openEvidence:OpenClip; edit:()=>void; fields:string[]}) {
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
  const clips=study.evidence.filter(e=>e.observationId===o.id).sort((a,b)=>a.start-b.start);
  const linked=linkedClips(study,o);
  return <article className="case-column qv-panel">
    <header><div><b>{participantLabel(study,o.participantId)}{conditionName(o.condition)&&' · '+o.condition}</b><small>{taskLabel(study,o.task)}{repeats.has(o.id)?' · '+repeatLabel(repeats,o.id):''}{o.order?' · Order '+o.order:''}</small></div>
      <button className="qv-icon-button" aria-label={'Edit outcome '+participantLabel(study,o.participantId)} title="Edit outcome" onClick={edit}><Pencil size={15}/></button>
      <button className="qv-button" onClick={()=>openEvidence(o.id,time,r?[r.id]:undefined)}>Workspace <ArrowUpRight size={14}/></button>
    </header>
    <Result localOnly study={study} o={o} large/>
    <Metrics study={study} o={o} fields={fields}/>
    {o.outcome?.note&&<p>{o.outcome.note}</p>}
    <div className="clip-list quick-clips">{clips.filter(e=>linked.has(e.id)).map(e=><button key={e.id} title={e.memo} onClick={()=>inspectClip(e)}><Play size={12}/>{e.excerpt?.title||clock(e.excerpt?.start??e.start)}</button>)}</div>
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
    {!!r&&<><div className="case-label"><b>Evidence</b><small>{linked.size} linked</small></div>
    {clips.map(e=><div key={e.id} className="clip-row">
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
    {!clips.length&&<small>No coded clips</small>}</>}
    {preview&&<EvidencePlayer key={preview.id} project={study.id} clip={preview} observation={o} recordings={session.recordings} playback={initialPlayback}
      close={()=>setPreview(undefined)} jump={()=>showInPlayer(preview)}
      save={range=>{setStudy(s=>saveExcerpt(s,preview.id,range));setPreview(undefined)}}/>}
  </article>
}

export default function Compare({study,setStudy,openEvidence,filterTags,setFilterTags,focusId,clearFocus,onImport}:Props) {
  const observations=study.observations;
  const repeats=repeatedTasks(observations);
  const factor='Condition';
  const hasCondition=observations.some(o=>conditionName(o.condition));
  const byPerson=new Map(study.participants.map(p=>[p.id,p.group]));
  const hasGroup=study.participants.some(p=>p.group&&p.group!=='Ungrouped');
  const [task,setTask]=useState(study.id==='sample-color'?'Freestyle':''),[condition,setCondition]=useState(''),[person,setPerson]=useState(''),[code,setCode]=useState('');
  const personRows=person?observations.filter(o=>o.participantId===person):observations;
  const allConditions=unique([...personRows.map(o=>o.condition),...(study.materials??[]).flatMap(m=>
    (!person||m.participantId===person)&&m.scopeCondition?[m.scopeCondition]:[])]);
  const tasks=unique(personRows.filter(o=>!condition||o.condition===condition).map(o=>o.task));
  const [group,setGroup]=useState<'task'|'condition'|'participantId'|'order'|'group'>(hasCondition?'condition':hasGroup?'group':'participantId');
  const [selection,setSelection]=useState<string[]>([]),[detail,setDetail]=useState<string[]>([]);
  const [editing,setEditing]=useState(''), [chart,setChart]=useState(false), [filters,setFilters]=useState(false);
  const [hidden,setHidden]=useState<string[]>(()=>unique(observations.flatMap(o=>Object.keys(measures(study,o)))).filter(k=>k.includes(' · ')));
  const allFields=unique(observations.flatMap(o=>Object.keys(measures(study,o))));
  const fields=allFields.filter(k=>!hidden.includes(k));
  const selected=selection.filter(id=>observations.some(o=>o.id===id));
  const cases=(focusId?[focusId]:detail).flatMap(id=>observations.find(o=>o.id===id)??[]);
  const visible=observations.filter(o=>(!task||task===o.task)&&(!condition||condition===o.condition)&&(!person||person===o.participantId)
    && matchesTags(study.participants.find(p=>p.id===o.participantId)?.tags,filterTags)
    && (!code||study.evidence.some(e=>e.observationId===o.id&&study.assignments.some(a=>a.evidenceId===e.id&&a.codeId===code))));
  const groupOf=(o:Study['observations'][number])=>group==='group'?(groupName(byPerson.get(o.participantId))||'No group assigned'):group==='order'?(o.order?'Order '+o.order:'Order unrecorded'):o[group];
  const groups=unique(visible.map(groupOf));
  if(group==='order')groups.sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
  const edit=observations.find(o=>o.id===editing);
  useEffect(()=>{
    if(condition&&!allConditions.includes(condition))setCondition('');
    else if(task&&!tasks.includes(task))setTask('');
  },[study.observations,study.materials,person,condition,task]);
  const [scroll,setScroll]=useState(0);
  function focus(ids:string[]){setScroll(window.scrollY);setDetail(ids);window.scrollTo(0,0)}
  function back(){clearFocus();setDetail([]);requestAnimationFrame(()=>window.scrollTo(0,scroll))}
  const comparing=cases.length>0;
  const shown=comparing?cases:visible;
  const restrictToTasks=comparing||!!task||!!code;
  const people=restrictToTasks?shown.map(o=>o.participantId):study.participants.filter(p=>
    (!person||p.id===person)&&matchesTags(p.tags,filterTags)&&(!condition||visible.some(o=>o.participantId===p.id)||
      study.materials?.some(m=>m.participantId===p.id&&m.scopeCondition===condition))).map(p=>p.id);
  const contexts=new Map<string,Set<string>>();
  for(const o of shown){
    if(!contexts.has(o.participantId))contexts.set(o.participantId,new Set());
    contexts.get(o.participantId)!.add(o.condition);
  }
  const shared=sharedOutcomes(study,people,restrictToTasks?contexts:undefined)
    .filter(x=>comparing||!condition||!x.condition||x.condition===condition)
    .filter(x=>!restrictToTasks||!x.conditionLabel||shown.some(o=>
      o.participantId===x.participantId&&matchesCondition(o,x.condition,x.conditionLabel)));
  const sharedPanel=(['participant','condition'] as const).map(scope=>{
    const items=shared.filter(x=>x.row.scope===scope);
    if(!items.length)return null;
    return <section key={scope} className="compare-shared" data-scope={scope}>
      <h2>{scope==='participant'?'Participant':factor} outcomes <small>{items.length}</small></h2>
      <div className={'shared-grid'+(comparing?' inspecting':'')}>{items.map(({participantId,condition,conditionLabel,row})=>
        <article className="qv-panel" key={JSON.stringify([participantId,conditionLabel,condition,row.id])}>
          <header><strong>{participantLabel(study,participantId)}{condition?' · '+condition:''}</strong><small>{row.label}</small></header>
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
        <h1>{cases.length===1?'Task outcomes':'Compare '+taskCount(cases.length)}</h1></div>
      {sharedPanel}
      <div className="case-grid" style={{'--cols':Math.min(3,cases.length)} as React.CSSProperties}>{cases.map(o=><CaseColumn key={o.id} {...{o,study,setStudy,openEvidence,fields,repeats}} edit={()=>setEditing(o.id)}/>)}</div>
    </> : <>
      <div className="compare-head"><h1>Outcomes</h1>
        <div className="spacer"/>
        {!!selected.length&&<button className="qv-text-button" onClick={()=>setSelection([])}>Clear</button>}
        <button title={selected.length?"Review selected outcomes":"Select outcomes using the checkboxes"} className="qv-button qv-primary" disabled={!selected.length} onClick={()=>focus(selected)}><Columns2 size={16}/>Compare{selected.length?' ('+selected.length+')':''}</button>
      </div>
      <div className="compare-tools">
        <select aria-label="Filter by participant" value={person} onChange={e=>setPerson(e.target.value)}><option value="">All participants</option>{study.participants.map(p=><option key={p.id} value={p.id}>{participantLabel(study,p.id)}</option>)}</select>
        {allConditions.some(conditionName)&&<select aria-label="Filter by condition" value={condition} onChange={e=>setCondition(e.target.value)}><option value="">All conditions</option>{allConditions.map(c=><option key={c} value={c}>{conditionName(c)||"No condition"}</option>)}</select>}
        {(tasks.length>1||!!task)&&(tasks.length>5?<select aria-label="Filter by task" value={task} onChange={e=>setTask(e.target.value)}><option value="">All tasks</option>{tasks.map(t=><option key={t} value={t}>{taskLabel(study,t)}</option>)}</select>:<div className="switcher">{[...tasks,''].map(t=><button key={t} aria-pressed={task===t} onClick={()=>setTask(t)}>{t?taskLabel(study,t):'All tasks'}</button>)}</div>)}
        <label>Group by<select value={group} onChange={e=>setGroup(e.target.value as typeof group)}>
          {hasCondition&&<option value="condition">{factor}</option>}{hasGroup&&<option value="group">Participant group</option>}<option value="participantId">Participant</option><option value="task">Task</option>{observations.some(o=>o.order)&&<option value="order">Execution order</option>}
        </select></label>
        <select aria-label="Filter by code" value={code} onChange={e=>setCode(e.target.value)}><option value="">All codes</option>{study.codes.map(c=><option key={c.id} value={c.id}>{streamOf(c)} · {c.label}</option>)}</select>
        <div className="spacer"/>
        <button className="qv-button" aria-expanded={filters} onClick={()=>setFilters(!filters)}><SlidersHorizontal size={15}/>Fields & tags{filterTags.length?' ('+filterTags.length+')':''}</button>
        {observations.some(o=>o.outcome?.colors.length)&&<div className="switcher">{[false,true].map(b=><button key={String(b)} title={b?'Chart preview':'Swatches'} aria-label={b?'Chart preview':'Swatches'} aria-pressed={chart===b} onClick={()=>setChart(b)}>{b?<ChartColumn size={16}/>:<GalleryHorizontal size={16}/>}</button>)}</div>}
      </div>
      {filters&&<section className="field-panel qv-panel"><ParticipantTagFilter study={study} selected={filterTags} onChange={setFilterTags}/>
        <div>{allFields.map(k=><label key={k} title={hints[k]}><input type="checkbox" checked={!hidden.includes(k)} onChange={()=>setHidden(h=>h.includes(k)?h.filter(x=>x!==k):[...h,k])}/>{k}</label>)}</div>
        {allFields.includes('Min contrast')&&<Help label="Color metrics">Contrast uses white as the background. RGB gap is the minimum pairwise sRGB distance (0–255 per channel).</Help>}</section>}
      {sharedPanel}
      {!!shared.length&&!!visible.length&&<h2 className="local-heading">Task &amp; recording outcomes</h2>}
      {!visible.length&&!shared.length&&<div className="qv-empty">No matches <button className="qv-text-button" onClick={()=>{setTask('');setPerson('');setCondition('');setCode('');setFilterTags([])}}>Clear filters</button></div>}
      <div className="submission-grid" style={{'--cols':Math.min(4,groups.length)} as React.CSSProperties}>{groups.map(name=><section key={name}>
        <h2>{group==='participantId'?participantLabel(study,name):group==='task'?taskLabel(study,name):name}<small>{visible.filter(o=>groupOf(o)===name).length}</small></h2>
        {visible.filter(o=>groupOf(o)===name).map(o=>{
          const count=linkedClips(study,o).size;
          const checked=selected.includes(o.id);
          const has=outcomesFor(study,o).some(r=>!isShared(r.scope)&&hasOutcome(r.value));
          const label=[participantLabel(study,o.participantId),conditionTask(o,study),repeatLabel(repeats,o.id),o.order?'Order '+o.order:''].filter(Boolean).join(' · ');
          return <article key={o.id} className={'submission'+(checked?' selected':'')}>
            <header><label><input type="checkbox" aria-label={'Select '+label} checked={checked} onChange={()=>setSelection(checked?selected.filter(x=>x!==o.id):[...selected,o.id])}/>{participantLabel(study,o.participantId)}</label>
              <small title={label}>{group!=='condition'?conditionTask(o,study):taskLabel(study,o.task)}{repeats.has(o.id)?' · '+repeatLabel(repeats,o.id):''}{o.order?' · Order '+o.order:''}</small>
              <button className="qv-icon-button" aria-label={'Edit '+label} title="Edit outcome" onClick={()=>setEditing(o.id)}><Pencil size={14}/></button></header>
            <button className="result-button" aria-label={'Inspect '+label} onClick={()=>has?focus([o.id]):setEditing(o.id)}><Result localOnly study={study} o={o} chart={chart}/></button>
            <Metrics study={study} o={o} fields={fields}/>
            <footer><button onClick={()=>focus([o.id])}><Play size={13}/>{count ? count+' linked clip'+(count===1?'':'s') : 'Review'}</button><button aria-label={'Open workspace for '+label} onClick={()=>openEvidence(o.id)}>Workspace <ArrowUpRight size={14}/></button></footer>
          </article>
        })}
      </section>)}</div>
    </>}
  </>
}

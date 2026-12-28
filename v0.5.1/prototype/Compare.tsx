import React, {useEffect, useRef, useState} from 'react';
import {ArrowLeft, ArrowUpRight, Columns2, Pencil, Play, SlidersHorizontal, ChartColumn, GalleryHorizontal} from 'lucide-react';
import {outcomesFor,hasOutcome} from './workspaceData';
import {clock, Study} from './model';
import {participantMaterials, matchesTags} from './materials';
import {materialCues} from './materialContent';
import {useFileSource} from './fileStore';
import {measures, streamOf} from './outcomes';
import {CaseProps, Result, EditOutcome, LinkClip} from './Outcome';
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

function CaseColumn({study,setStudy,o,openEvidence,edit,fields}:CaseProps & {openEvidence:OpenClip; edit:()=>void; fields:string[]}) {
  const session=study.sessions.find(s=>s.id===o.sessionId)!;
  const [source,setSource]=useState(session.recordings[0]?.id);
  const r=session.recordings.find(x=>x.id===source)??session.recordings[0];
  const src=useFileSource(r?.fileKey,r?.src);
  const player=useRef<HTMLVideoElement>(null);
  const [time,setTime]=useState(o.start), [follow,setFollow]=useState(true);
  const [version,setVersion]=useState('');
  const transcripts=participantMaterials(study,o.participantId).filter(m=>m.sessionId===session.id && m.recordingId===r?.id && m.kind==='text');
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
  function inspectClip(e:Study['evidence'][number]) {
    if(r && e.recordingIds?.length && !e.recordingIds.includes(r.id)){
      setSource(e.recordingIds[0]);setTime(e.start);
    } else seek(e.start);
  }
  const clips=study.evidence.filter(e=>e.observationId===o.id).sort((a,b)=>a.start-b.start);
  const [onlyLinked,setOnlyLinked]=useState(false);
  return <article className="case-column qv-panel">
    <header><div><b>{o.participantId} · {o.condition}</b><small>{o.task} · Trial {o.trial}{o.order?' · Order '+o.order:''}</small></div>
      <button className="qv-icon-button" aria-label={'Edit submission '+o.participantId} title="Edit submission" onClick={edit}><Pencil size={15}/></button>
      <button className="qv-button" onClick={()=>openEvidence(o.id,time,r?[r.id]:undefined)}>Workspace <ArrowUpRight size={14}/></button>
    </header>
    <Result study={study} o={o} large/>
    <Metrics study={study} o={o} fields={fields}/>
    {o.outcome?.note&&<p>{o.outcome.note}</p>}
    <div className="clip-list quick-clips">{clips.filter(e=>o.outcome?.evidenceIds.includes(e.id)).map(e=><button key={e.id} title={e.memo} onClick={()=>inspectClip(e)}><Play size={12}/>{clock(e.start)}</button>)}</div>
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
    {!!r&&<><div className="case-label"><b>Evidence</b><button aria-pressed={onlyLinked} onClick={()=>setOnlyLinked(!onlyLinked)}>Linked only · {o.outcome?.evidenceIds.length??0}</button></div>
    {clips.filter(e=>!onlyLinked||o.outcome?.evidenceIds.includes(e.id)).map(e=><div key={e.id} className="clip-row">
      <button onClick={()=>inspectClip(e)}>
        <time><Play size={11}/>{clock(e.start)}</time><span>{study.assignments.filter(a=>a.evidenceId===e.id).map(a=>{
          const c=study.codes.find(c=>c.id===a.codeId)!;
          return <span key={a.id} title={streamOf(c)} style={{borderColor:c.color}}>{c.label}</span>
        })}<small>{e.memo}</small></span>
      </button><LinkClip o={o} id={e.id} setStudy={setStudy}/>
    </div>)}
    {!clips.length&&<small>No coded clips</small>}</>}
  </article>
}

export default function Compare({study,setStudy,openEvidence,filterTags,setFilterTags,focusId,clearFocus,onImport}:Props) {
  const observations=study.observations;
  const tasks=unique(observations.map(o=>o.task));
  const [task,setTask]=useState(study.id==='sample-color'?'Freestyle':''),[condition,setCondition]=useState(''),[person,setPerson]=useState(''),[code,setCode]=useState('');
  const [group,setGroup]=useState<'task'|'condition'|'participantId'|'order'>('condition');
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
  const groupOf=(o:Study['observations'][number])=>group==='order'?(o.order?'Order '+o.order:'Order unrecorded'):o[group];
  const groups=unique(visible.map(groupOf));
  if(group==='order')groups.sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
  const edit=observations.find(o=>o.id===editing);
  useEffect(()=>{ if(task&&!tasks.includes(task))setTask('');if(condition&&!observations.some(o=>o.condition===condition))setCondition('') },[study.observations]);
  const [scroll,setScroll]=useState(0);
  function focus(ids:string[]){setScroll(window.scrollY);setDetail(ids);window.scrollTo(0,0)}
  function back(){clearFocus();setDetail([]);requestAnimationFrame(()=>window.scrollTo(0,scroll))}
  if(!observations.length) return <div className="qv-empty-study qv-panel"><h2>No tasks yet</h2><button className="qv-button qv-primary" onClick={onImport}>Import participant folders</button></div>
  return <>
    {edit&&<EditOutcome study={study} setStudy={setStudy} o={edit} close={()=>setEditing('')}/>}
    {cases.length ? <>
      <div className="compare-head"><button className="qv-button" onClick={back}><ArrowLeft size={15}/>All submissions</button>
        <h1>{cases.length===1?'Submission':'Compare '+cases.length+' submissions'}</h1></div>
      <div className="case-grid" style={{'--cols':Math.min(3,cases.length)} as React.CSSProperties}>{cases.map(o=><CaseColumn key={o.id} {...{o,study,setStudy,openEvidence,fields}} edit={()=>setEditing(o.id)}/>)}</div>
    </> : <>
      <div className="compare-head"><h1>Submissions <small>{visible.length}</small></h1>
        {tasks.length>5?<select aria-label="Task" value={task} onChange={e=>setTask(e.target.value)}><option value="">All tasks</option>{tasks.map(t=><option key={t}>{t}</option>)}</select>:<div className="switcher">{[...tasks,''].map(t=><button key={t} aria-pressed={task===t} onClick={()=>setTask(t)}>{t||'All tasks'}</button>)}</div>}
        <div className="spacer"/>
        {!!selected.length&&<button className="qv-text-button" onClick={()=>setSelection([])}>Clear</button>}
        <button title={selected.length?"Review selected submissions":"Select submissions using the checkboxes"} className="qv-button qv-primary" disabled={!selected.length} onClick={()=>focus(selected)}><Columns2 size={16}/>Compare{selected.length?' ('+selected.length+')':''}</button>
      </div>
      <div className="compare-tools">
        <label>Group by<select value={group} onChange={e=>setGroup(e.target.value as typeof group)}>
          <option value="condition">{study.id==='sample-color'?'Tool':'Condition'}</option><option value="participantId">Participant</option><option value="task">Task</option>{observations.some(o=>o.order)&&<option value="order">Execution order</option>}
        </select></label>
        <select aria-label="Filter by condition" value={condition} onChange={e=>setCondition(e.target.value)}><option value="">{study.id==='sample-color'?'All tools':'All conditions'}</option>{unique(observations.map(o=>o.condition)).map(c=><option key={c}>{c}</option>)}</select>
        <select aria-label="Filter by participant" value={person} onChange={e=>setPerson(e.target.value)}><option value="">All participants</option>{study.participants.map(p=><option key={p.id}>{p.id}</option>)}</select>
        <select aria-label="Filter by code" value={code} onChange={e=>setCode(e.target.value)}><option value="">All codes</option>{study.codes.map(c=><option key={c.id} value={c.id}>{streamOf(c)} · {c.label}</option>)}</select>
        <div className="spacer"/>
        <button className="qv-button" aria-expanded={filters} onClick={()=>setFilters(!filters)}><SlidersHorizontal size={15}/>Fields & tags{filterTags.length?' ('+filterTags.length+')':''}</button>
        {observations.some(o=>o.outcome?.colors.length)&&<div className="switcher">{[false,true].map(b=><button key={String(b)} title={b?'Chart preview':'Swatches'} aria-label={b?'Chart preview':'Swatches'} aria-pressed={chart===b} onClick={()=>setChart(b)}>{b?<ChartColumn size={16}/>:<GalleryHorizontal size={16}/>}</button>)}</div>}
      </div>
      {filters&&<section className="field-panel qv-panel"><ParticipantTagFilter study={study} selected={filterTags} onChange={setFilterTags}/>
        <div>{allFields.map(k=><label key={k} title={hints[k]}><input type="checkbox" checked={!hidden.includes(k)} onChange={()=>setHidden(h=>h.includes(k)?h.filter(x=>x!==k):[...h,k])}/>{k}</label>)}</div>
        {allFields.includes('Min contrast')&&<small>Contrast uses white as the background. RGB gap is the minimum pairwise sRGB distance (0–255 per channel).</small>}</section>}
      {!visible.length&&<div className="qv-empty">No matches <button className="qv-text-button" onClick={()=>{setTask('');setPerson('');setCondition('');setCode('');setFilterTags([])}}>Clear filters</button></div>}
      <div className="submission-grid" style={{'--cols':Math.min(4,groups.length)} as React.CSSProperties}>{groups.map(name=><section key={name}>
        <h2>{name}<small>{visible.filter(o=>groupOf(o)===name).length}</small></h2>
        {visible.filter(o=>groupOf(o)===name).map(o=>{
          const checked=selected.includes(o.id);
          const has=outcomesFor(study,o).some(r=>hasOutcome(r.value));
          const label=[o.participantId,o.task,o.condition,'Trial '+o.trial].join(' · ');
          return <article key={o.id} className={'submission'+(checked?' selected':'')}>
            <header><label><input type="checkbox" aria-label={'Select '+label} checked={checked} onChange={()=>setSelection(checked?selected.filter(x=>x!==o.id):[...selected,o.id])}/>{o.participantId}</label>
              <small title={label}>{group!=='condition'?o.condition+' · ':''}{o.task}{o.trial>1?' #'+o.trial:''}{o.order?' · Order '+o.order:''}</small>
              <button className="qv-icon-button" aria-label={'Edit '+label} title="Edit submission" onClick={()=>setEditing(o.id)}><Pencil size={14}/></button></header>
            <button className="result-button" aria-label={'Inspect '+label} onClick={()=>has?focus([o.id]):setEditing(o.id)}><Result study={study} o={o} chart={chart}/></button>
            <Metrics study={study} o={o} fields={fields}/>
            <footer><button onClick={()=>focus([o.id])}><Play size={13}/>{o.outcome?.evidenceIds.length ? o.outcome.evidenceIds.length+' linked clip'+(o.outcome.evidenceIds.length===1?'':'s') : 'Review'}</button><button aria-label={'Open workspace for '+label} onClick={()=>openEvidence(o.id)}>Workspace <ArrowUpRight size={14}/></button></footer>
          </article>
        })}
      </section>)}</div>
    </>}
  </>
}

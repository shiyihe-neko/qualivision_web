import {participantLabel} from './model';
import {rowOrigins} from './reporting';
import {AddFigure} from './AddFigure';
import React,{useState} from 'react';
import {ChevronDown,ChevronRight,Download} from 'lucide-react';
import {taskLabel,type Code,type Row,type StreamPair,type Study,download,toCsv} from './model';
import {streamKey,bookOf} from './codeGroups';
import {sections} from './comparison';
import {agreement,coderSources,pooledAgreement} from './analysisPatterns';

export function ProgressGrid({study,rows,select,selected}:{study:Study;rows:Row[];select:(id:string)=>void;selected:string}){
  const [expanded,toggle]=useState(false);
  const tasks=new Set<string>(),people=new Map<string,Map<string,Row[]>>();
  const statuses=['Not started','In progress','Complete','No recording'];
  const state=(r:Row)=>!r.observed_seconds?3:r.coding_reviewed?2:r.started?1:0;
  const counts=[0,0,0,0];
  rows.forEach(r=>{
    counts[state(r)]++;
    const p=String(r.participant),t=String(r.task);
    tasks.add(t);
    if(!people.has(p))people.set(p,new Map());
    const per=people.get(p)!;
    if(!per.has(t))per.set(t,[]);
    per.get(t)!.push(r);
  });
  return <section className="qv-panel qa-progress">
    <div className="qa-line"><strong>Coding progress</strong><span>{people.size} {people.size===1?'participant':'participants'} · {tasks.size} {tasks.size===1?'task':'tasks'} · {rows.length} {rows.length===1?'run':'runs'} · {(rows.reduce((n,r)=>n+Number(r.observed_seconds),0)/60).toFixed(1)} min</span>
      <AddFigure origins={()=>rowOrigins(rows)} title="Coding progress" disabled={!rows.length} restricted={expanded} note={expanded?'Status by participant and task':'Status across selected task runs'}/>
      <button className="qv-text-button" aria-expanded={expanded} onClick={()=>toggle(!expanded)}>{expanded?'Hide':'View'} tasks {expanded?<ChevronDown size={14}/>:<ChevronRight size={14}/>}</button></div>
    <div className="qa-track">{[2,1,0,3].map(i=>counts[i]>0&&<i key={i} data-state={i} style={{flex:counts[i]}}/>)}</div>
    <div className="qa-key">{[2,1,0,3].map(i=>(i!==3||!!counts[i])&&<span key={i}><i data-state={i}/>{counts[i]} {statuses[i].toLowerCase()}</span>)}</div>
    {expanded&&<div className="qa-scroll"><table><thead><tr><th>Participant</th>{[...tasks].map(t=><th key={t}>{taskLabel(study,t)}</th>)}</tr></thead>
      <tbody>{[...people].sort(([a],[b])=>a.localeCompare(b,'en',{numeric:true})).map(([p,per])=><tr key={p}><th title={p}>{participantLabel(study,p)}</th>{[...tasks].map(t=><td key={t}>{per.get(t)?.map(r=>{
        const id=String(r.observation_id),label=[participantLabel(study,p),r.condition==='Unspecified'?'':r.condition,taskLabel(study,t),r.attempt?'Attempt '+r.attempt:'',statuses[state(r)]].filter(Boolean).join(' · ');
        return <button key={id} aria-label={label} title={label} aria-pressed={selected===id} onClick={()=>select(selected===id?'':id)}><i data-state={state(r)}/>{r.condition==='Unspecified'?statuses[state(r)]:r.condition}{r.attempt?' · Attempt '+r.attempt:''}</button>;
      })??'–'}</td>)}</tr>)}</tbody></table></div>}
  </section>
}

function name(c:Code,full:boolean){return <span className="qa-name"><i style={{background:c.color}}/>{full&&streamKey(c)+' / '}{c.label}</span>}
export function Agreement({study,pairs,pair,setPair,sources,rows,by,dimension}:{
  study:Study;pairs:StreamPair[];pair:StreamPair;setPair:(id:string)=>void;
  sources:ReturnType<typeof coderSources>;rows:Row[];by:string;dimension:string;
}){
  const [sourceId,setSource]=useState(''),[unit,setUnit]=useState(1);
  const source=sources.find(x=>x.key===sourceId);
  const grouped=by!=='overall';
  const batches=grouped?sections(rows,[],by,study).map(g=>{
    const ids=new Set(g.rows.map(r=>r.observation_id));
    return {label:g.label,tracks:sources.filter(s=>ids.has(s.observationId))};
  }).filter(g=>g.tracks.length):source?[{label:source.name,tracks:[source]}]:[{label:'All paired recordings',tracks:sources}];
  const used=new Set(batches.flatMap(g=>g.tracks.flatMap(s=>s.tracks.flatMap(track=>track.map(m=>m.tag.codeId)))));
  const results=batches.flatMap(g=>study.codes.filter(c=>used.has(c.id)&&streamKey(c)===pair.stream).map(code=>{
    const parts=g.tracks.flatMap(s=>agreement(s,code.id,unit)??[]);
    return {code,group:g.label,n:parts.length,result:pooledAgreement(parts)};
  }));
  const exported=results.flatMap(({code,result:r,group,n})=>r?[{codebook:bookOf(code),compare_by:dimension,group,recordings:n,coder_a:pair.labels[0],coder_b:pair.labels[1],code:code.label,unit_seconds:unit,units:r.n,both:r.both,a_only:r.onlyA,b_only:r.onlyB,neither:r.neither,agreement:r.observed,kappa:r.kappa}]:[]);
  return <section className="qa-panel"><div className="qa-line"><strong>Inter-rater reliability</strong>
    {!!exported.length&&<AddFigure origins={()=>{
      const runs=new Set(batches.flatMap(g=>g.tracks.filter(t=>t.end-t.start+1e-9>=unit).map(t=>t.observationId)));
      return rowOrigins(rows.filter(r=>runs.has(String(r.observation_id))));
    }} title="Inter-rater reliability" rows={exported} note={[pair.labels.join(' / '),unit+' s intervals',!grouped&&source?.name].filter(Boolean).join(' · ')}/>}
    {!!exported.length&&<button className="qv-icon-button" aria-label="Download agreement results" onClick={()=>download('agreement.csv',toCsv(exported),'text/csv')}><Download size={15}/></button>}
    {pairs.length>1&&<select aria-label="Independent coders" value={pair.id} onChange={e=>setPair(e.target.value)}>{pairs.map(p=><option key={p.id} value={p.id}>{p.stream} · {p.labels.join(' / ')}</option>)}</select>}
    {!!sources.length&&<>{!grouped&&<select aria-label="Shared recording" value={source?.key??''} onChange={e=>setSource(e.target.value)}><option value="">All paired recordings</option>{sources.map(x=><option key={x.key} value={x.key}>{x.name}</option>)}</select>}
      <select aria-label="Interval size" value={unit} onChange={e=>setUnit(+e.target.value)}>{[.25,.5,1,2,5,10].map(n=><option key={n} value={n}>{n} s intervals</option>)}</select></>}
    </div>
    {!sources.length?<div className="qa-empty"><strong>No paired recordings in this codebook</strong><p>In Workspace, open Two coders. Save both independent tracks for the same recording with “Include this task in Analysis” checked. Clip alternatives are excluded.</p></div>:
    !exported.length?<div className="qa-empty">Choose a shorter interval to fit this recording.</div>:<>
    <p>{grouped?'Full intervals pooled by '+dimension:exported[0].units+' full intervals across '+exported[0].recordings+' paired recordings'} · A = {pair.labels[0]} · B = {pair.labels[1]}. Each code is present if it occurs anywhere in the interval. The trailing partial interval is excluded.</p>
    <div className="qa-scroll"><table><thead><tr>{[...(grouped?[dimension]:[]),'Code','Both','A only','B only','Neither','Agreement','Cohen’s κ'].map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>
      {results.map(({group,code,result:r,n},i)=>r&&<tr key={i}>{grouped&&<th>{group}<small> · {n} recordings</small></th>}<th>{name(code,false)}</th><td>{r.both}</td><td>{r.onlyA}</td><td>{r.onlyB}</td><td>{r.neither}</td><td>{(100*r.observed).toFixed(1)}%</td><td>{r.kappa?.toFixed(3)??'Undefined'}</td></tr>)}
    </tbody></table></div><p>Agreement includes shared absences. κ adjusts for chance agreement and is undefined when expected agreement is 100%. Only reviewed coder tracks with marks from both coders on this recording are eligible.</p></>}
  </section>;
}

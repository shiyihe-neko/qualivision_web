import {useSetting,ReportRuntime} from './LiveReport';
import Help from './Help';
import {compactDuration} from './outcomes';
import {taskCount} from './taskRepetitions';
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
  const [expanded,toggle]=useSetting('pattern.expanded',!!selected);
  const [includeTable,setIncludeTable]=useSetting('pattern.includeTable',false);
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
  const track=<span className="qa-track" aria-hidden="true">{[2,1,0,3].map(i=>counts[i]>0&&<i key={i} data-state={i} style={{flex:counts[i]}}/>)}</span>;
  return <>
    <button className="qa-progress-toggle" aria-expanded={expanded} onClick={()=>{if(expanded)select('');toggle(!expanded)}}>
      {expanded?<ChevronDown size={14}/>:<ChevronRight size={14}/>}Coding progress
      {track}<span>{counts[2]} of {rows.length} complete{counts[1]>0?' · '+counts[1]+' in progress':''}</span>
    </button>
    {expanded&&<section className="qa-progress">
    <div className="qa-line"><strong>Coding progress</strong><span>{people.size} {people.size===1?'participant':'participants'} · {taskCount(rows.length)} · {tasks.size} {tasks.size===1?'task type':'task types'} · {compactDuration(rows.reduce((n,r)=>n+Number(r.observed_seconds),0))}</span>
      <label data-html2canvas-ignore><input type="checkbox" checked={includeTable} onChange={e=>setIncludeTable(e.target.checked)}/>Include task table in report</label>
      <AddFigure figure="progress" origins={()=>rowOrigins(rows)} title="Coding progress" restricted={includeTable} note={includeTable?'Status by participant and task':'Status across selected tasks'}/>
    </div>
    {track}
    <div className="qa-key">{[2,1,0,3].map(i=>(i!==3||!!counts[i])&&<span key={i}><i data-state={i}/>{counts[i]} {statuses[i].toLowerCase()}</span>)}</div>
    <div className="qa-scroll" data-html2canvas-ignore={includeTable?undefined:true}><table><thead><tr><th>Participant</th>{[...tasks].map(t=><th key={t}>{taskLabel(study,t)}</th>)}</tr></thead>
      <tbody>{[...people].sort(([a],[b])=>a.localeCompare(b,'en',{numeric:true})).map(([p,per])=><tr key={p}><th title={p}>{participantLabel(study,p)}</th>{[...tasks].map(t=><td key={t}>{per.get(t)?.map(r=>{
        const id=String(r.observation_id),label=[participantLabel(study,p),r.condition==='Unspecified'?'':r.condition,taskLabel(study,t),r.attempt?'Attempt '+r.attempt:'',statuses[state(r)]].filter(Boolean).join(' · ');
        return <button key={id} aria-label={label} title={label} aria-pressed={selected===id} onClick={()=>select(selected===id?'':id)}><i data-state={state(r)}/>{r.condition==='Unspecified'?statuses[state(r)]:r.condition}{r.attempt?' · Attempt '+r.attempt:''}</button>;
      })??'–'}</td>)}</tr>)}</tbody></table></div>
    </section>}
  </>
}

function name(c:Code,full:boolean){return <span className="qa-name"><i style={{background:c.color}}/>{full&&streamKey(c)+' / '}{c.label}</span>}
export function Agreement({study,pairs,pair,setPair,sources,rows,by,dimension,open}:{
  study:Study;pairs:StreamPair[];pair:StreamPair;setPair:(id:string)=>void;
  open:(id:string)=>void;sources:ReturnType<typeof coderSources>;rows:Row[];by:string;dimension:string;
}){
  const [sourceId,setSource]=useSetting('pattern.sourceId',''),[unit,setUnit]=useSetting('pattern.unit',1);
  const source=sources.find(x=>x.key===sourceId);
  const grouped=by!=='overall';
  const [disputes,filterDisputes]=useSetting('pattern.disputes',false);
  const replay=React.useContext(ReportRuntime)?.replay;
  if(replay&&!grouped&&sourceId&&!source)return null;
  const batches=grouped?sections(rows,[],by,study).map(g=>{
    const ids=new Set(g.rows.map(r=>r.observation_id));
    return {label:g.label,tracks:sources.filter(s=>ids.has(s.observationId))};
  }).filter(g=>g.tracks.length):source?[{label:source.name,tracks:[source]}]:[{label:'All paired recordings',tracks:sources}];
  const used=new Set(batches.flatMap(g=>g.tracks.flatMap(s=>s.tracks.flatMap(track=>track.map(m=>m.tag.codeId)))));
  const results=batches.flatMap(g=>study.codes.filter(c=>used.has(c.id)&&streamKey(c)===pair.stream).map(code=>{
    const parts=g.tracks.flatMap(s=>agreement(s,code.id,unit)??[]);
    return {code,group:g.label,n:parts.length,result:pooledAgreement(parts)};
  }));
  const shown=results.filter(({result:r})=>r&&(!disputes||r.onlyA||r.onlyB));
  const exported=shown.flatMap(({code,result:r,group,n})=>r?[{codebook:bookOf(code),compare_by:dimension,group,recordings:n,coder_a:pair.labels[0],coder_b:pair.labels[1],code:code.label,unit_seconds:unit,units:r.n,both:r.both,a_only:r.onlyA,b_only:r.onlyB,neither:r.neither,agreement:r.observed,kappa:r.kappa}]:[]);
  if(!sources.length&&pairs.length<=1)return <div className="qa-empty">
    <strong>No paired recordings in this selection</strong>
    <p>Workspace → Two coders → Save both tracks → Include this task in Analysis</p>
    {!!rows.length&&<button className="qv-button" onClick={()=>open(String((rows.find(r=>r.observed_seconds)??rows[0]).observation_id))}>Open in Workspace</button>}
  </div>;
  return <section className="qa-panel"><div className="qa-line"><strong>Coder agreement<Help label="Coder agreement">Each full interval counts a code as present if it occurs at least once. Agreement includes shared absences. Cohen’s κ adjusts for chance and is undefined at 100% expected agreement. Only reviewed tracks with marks from both coders count.</Help></strong>
    {!!exported.length&&<AddFigure figure="agreement" origins={()=>{
      const runs=new Set(batches.flatMap(g=>g.tracks.filter(t=>t.end-t.start+1e-9>=unit).map(t=>t.observationId)));
      return rowOrigins(rows.filter(r=>runs.has(String(r.observation_id))));
    }} title={disputes?'Inter-rater reliability · Codes with disagreements':'Inter-rater reliability'} rows={exported} note={[pair.labels.join(' / '),unit+' s intervals',!grouped&&source?.name].filter(Boolean).join(' · ')}/>}
    {!!exported.length&&<button className="qv-icon-button" aria-label="Download agreement results" onClick={()=>download('agreement.csv',toCsv(exported),'text/csv')}><Download size={15}/></button>}
    {pairs.length>1&&<select aria-label="Independent coders" value={pair.id} onChange={e=>setPair(e.target.value)}>{pairs.map(p=><option key={p.id} value={p.id}>{p.stream} · {p.labels.join(' / ')}</option>)}</select>}
    {!!sources.length&&<>{!grouped&&<select aria-label="Shared recording" value={source?.key??''} onChange={e=>setSource(e.target.value)}><option value="">All paired recordings</option>{sources.map(x=><option key={x.key} value={x.key}>{x.name}</option>)}</select>}
      <select aria-label="Interval size" value={unit} onChange={e=>setUnit(+e.target.value)}>{[.25,.5,1,2,5,10].map(n=><option key={n} value={n}>{n} s intervals</option>)}</select></>}
    </div>
    {!sources.length?<div className="qa-empty"><strong>No paired recordings in this codebook</strong><p>Choose another coder pair or save both tracks in Workspace under Two coders.</p></div>:
    !results.some(r=>r.result)?<div className="qa-empty">Choose a shorter interval to fit this recording.</div>:<>
    <div className="ql-meta"><strong>{grouped?'Full intervals pooled by '+dimension:results.find(r=>r.result)!.result!.n+' full intervals · '+batches[0].tracks.length+' paired recordings'}</strong><span>A · {pair.labels[0]}</span><span>B · {pair.labels[1]}</span>
      <div className="qa-options">{['All codes','Disagreements'].map((v,i)=><button key={v} aria-pressed={disputes===!!i} onClick={()=>filterDisputes(!!i)}>{v}</button>)}</div>
      {disputes&&!shown.length&&<span>No disagreements at this interval size.</span>}
    </div>
    {!!shown.length&&<div className="qa-scroll ql-agreement"><table><thead><tr>{[...(grouped?[dimension]:[]),'Code','Agreement','Cohen’s κ','A only','B only','Both','Neither'].map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>
      {shown.map(({group,code,result:r,n},i)=>r&&<tr key={i}>{grouped&&<th>{group}<small> · {n} recordings</small></th>}<th>{name(code,false)}</th><td><span className="qa-agreement"><span className="qa-track" aria-hidden="true"><i data-state="2" style={{width:100*r.observed+'%'}}/></span>{(100*r.observed).toFixed(1)}%</span></td><td><div className="ql-kappa"><i>{r.kappa!=null&&<i style={{left:50+Math.min(0,r.kappa)*50+'%',width:Math.abs(r.kappa)*50+'%',background:r.kappa<0?'#c87021':'#117d70'}}/>}</i><b>{r.kappa?.toFixed(3)??'—'}</b></div></td><td>{r.onlyA}</td><td>{r.onlyB}</td><td>{r.both}</td><td>{r.neither}</td></tr>)}
    </tbody></table></div>}</>}
  </section>;
}

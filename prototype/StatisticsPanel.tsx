import {measureOrigins} from './reporting';
import React,{useState} from 'react';
import {FilePlus2,Download} from 'lucide-react';
import {download,toCsv,type Row,type Study} from './model';
import {compareGroups,correlation,describeGroup,strata} from './statistics';
import {ResultTable,type AddResult} from './ResultTable';

const fmt=(v?:number|null)=>v==null?'—':Number(v.toPrecision(5));
const prob=(p:number)=>p<.001?'< 0.001':p.toFixed(3);
type Props={video:Study;rows:Row[];by:string;dimension:string;metric:string;metrics:Record<string,string>;
  add:AddResult;groups:Record<string,string>;choose:(value:string)=>void;controls:React.ReactNode};
export function Statistics({video,rows,by,dimension,metric,metrics,add,groups,choose,controls}:Props){
  const [tab,setTab]=useState('Descriptive');
  const [unit,setUnit]=useState('participant');
  const [second,setSecond]=useState('duration_seconds');
  const [left,setLeft]=useState(''),[right,setRight]=useState('');
  const split=strata(rows,by),name=metrics[metric]||metric;
  const levels=[...split.keys()].filter(k=>!['Unspecified','No group assigned',''].includes(k)&&split.get(k)!.some(r=>Number.isFinite(r[metric])));
  const a=levels.includes(left)?left:levels[0],b=levels.includes(right)&&right!==a?right:levels.find(k=>k!==a);
  const y=second!==metric&&metrics[second]?second:Object.keys(metrics).find(k=>k!==metric)!;
  const participant=unit==='participant';
  function actions(title:string,rows:Row[],note:string,sample:Row[],keys=[metric]){
    return <div className="qs-actions">
      <button className="qv-button" onClick={()=>add({title,rows,note,origins:measureOrigins(sample,video,keys),restricted:rows.some(r=>'Participant' in r)||!title.startsWith('Descriptive')})}><FilePlus2 size={14}/>Add to report</button>
      <button className="qv-icon-button" aria-label="Export statistics" onClick={()=>download('statistics.csv',toCsv(rows),'text/csv')}><Download size={15}/></button>
    </div>;
  }
  function descriptive(){
    const record=[...split].map(([label,rs])=>{
      const d=describeGroup(rs,metric,participant);
      return {[dimension==='Overall'?'Scope':dimension]:label,N:d.n,Mean:fmt(d.mean),Median:fmt(d.median),'Sample SD':fmt(d.sd),
        Min:fmt(d.min),Q1:fmt(d.q1),Q3:fmt(d.q3),Max:fmt(d.max),'Valid runs':d.runs,'Missing runs':d.missing};
    });
    const note=(participant?'Each participant contributes one mean across their valid runs in each group.':'Each valid task run contributes one value.')+' Missing values are excluded. Sample SD needs at least two values.';
    const single=record.length===1?record[0]:undefined;
    return <>
      <div className="qs-line"><strong>{name}</strong><label>Summarize by<select value={unit} onChange={e=>setUnit(e.target.value)}>
        <option value="participant">Participant</option><option value="run">Task run</option></select></label>
        {actions('Descriptive statistics · '+name,record,note,rows.filter(r=>Number.isFinite(r[metric])))}</div>
      {single?<><div className="qs-numbers">{(['N','Mean','Median','Sample SD','Min','Max'] as const).map(k=><div key={k}>{k}<b>{single[k]}</b></div>)}</div>
        <div className="qs-line"><span>{single['Valid runs']} valid runs · {single['Missing runs']} missing · Q1 {single.Q1} · Q3 {single.Q3}</span></div></>:<ResultTable rows={record}/>}
      <p>{note}</p>
      {single?.N===1&&<p className="qs-hint">Only one {participant?'participant':'run'} has a value. More participants are needed to test differences between groups.</p>}
    </>;
  }
  function contrast(){
    const choices=Object.entries(groups).filter(([k])=>['condition','task','group'].includes(k));
    if(!b||!choices.some(([k])=>by===k))return <div className="qs-hint">
      <strong>Compare two groups of participants or two tasks</strong>
      <p>{choices.length?'Choose a grouping. Repeated runs are averaged for each participant in each group.':'Select at least two tasks or groups with data. A single participant cannot support a group test.'}</p>
      <div className="qs-line">{choices.map(([k,v])=><button key={k} className="qv-button" onClick={()=>choose(k)}>Compare by {v}</button>)}</div>
    </div>;
    const test=compareGroups(split.get(a)!,split.get(b)!,metric);
    const valid=(key:string)=>split.get(key)!.filter(r=>Number.isFinite(r[metric]));
    const ids=(key:string)=>new Set(valid(key).map(r=>r.participant));
    const leftIds=ids(a),rightIds=ids(b);
    const sample=[...valid(a),...valid(b)].filter(r=>!test.paired||leftIds.has(r.participant)&&rightIds.has(r.participant));
    const e=test.estimate,method=test.paired?'Paired t-test':'Welch’s t-test';
    const note=(test.paired?'Some or all participants appear in both groups. Only complete pairs are included. Check that paired differences are approximately normal.':
      'The groups have different participants. Check that participants are independent and each group is approximately normal.')+
      ' Repeated runs are averaged per person in each group. '+test.excluded+' participants excluded from this pair. Two-sided test, no correction for multiple comparisons.';
    const result:Row[]=e?[{Group:a,N:test.nA,Mean:fmt(e.meanA)},{Group:b,N:test.nB,Mean:fmt(e.meanB)}]:[];
    const detail=e?'Mean difference ('+a+' − '+b+') = '+fmt(e.difference)+', 95% CI ['+fmt(e.low)+', '+fmt(e.high)+'], t('+fmt(e.df)+') = '+fmt(e.t)+', p '+(e.p<.001?'':'= ')+prob(e.p)+'.':'';
    return <>
      <div className="qs-line"><strong>{method}</strong>
        <select aria-label="First group" value={a} onChange={v=>{if(v.target.value===b)setRight(a);setLeft(v.target.value)}}>{levels.map(k=><option key={k}>{k}</option>)}</select>
        <span>vs</span><select aria-label="Second group" value={b} onChange={v=>setRight(v.target.value)}>{levels.filter(k=>k!==a).map(k=><option key={k}>{k}</option>)}</select>
        {e&&actions(method+' · '+name,result.map(r=>({...r,'Difference (A − B)':fmt(e.difference),'CI low':fmt(e.low),'CI high':fmt(e.high),t:fmt(e.t),df:fmt(e.df),p:prob(e.p)})),note,sample)}</div>
      <p>{note}</p>
      {e?<><ResultTable rows={result}/><div className="qs-hint">{detail}</div></>:<div className="qs-hint">{test.reason} {a} · {test.nA} &nbsp; {b} · {test.nB}</div>}
    </>;
  }
  function correlations(){
    const table=[...split].map(([label,rs])=>{
      const c=correlation(rs,metric,y);
      return {[dimension==='Overall'?'Scope':dimension]:label,Participants:c.n,'Missing runs':c.missing,'Pearson r':fmt(c.estimate?.r),
        'p (two-sided)':c.estimate?prob(c.estimate.p):'—',...c.reason?{Note:c.reason}:{}};
    });
    const note='One value pair per participant, averaging runs that contain both measures within each group. Pearson r measures linear association. Check for outliers, independent participants and approximate bivariate normality before interpreting p. Small samples can give unstable results.';
    return <>
      <div className="qs-line"><label>Second measure<select value={y} onChange={e=>setSecond(e.target.value)}>
        {Object.entries(metrics).filter(([k])=>k!==metric).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        {table.some(r=>r['Pearson r']!=='—')&&actions('Correlation · '+name+' × '+metrics[y],table,note,rows.filter(r=>Number.isFinite(r[metric])&&Number.isFinite(r[y])),[metric,y])}
      </div>
      <p>{note}</p>
      {by==='participant'?<div className="qs-hint">Correlation needs several participants in each group. <button className="qv-text-button" onClick={()=>choose('overall')}>Use Overall</button></div>:<ResultTable rows={table}/>}
    </>;
  }
  return <section className="qs-work">
    <div className="qs-line"><div className="qa-options">{['Descriptive','Group comparison','Correlation'].map(t=>
      <button key={t} aria-pressed={tab===t} onClick={()=>setTab(t)}>{t}</button>)}</div>{controls}</div>
    {!rows.some(r=>Number.isFinite(r[metric]))?<div className="qa-empty">No valid values. Try another measure or broaden the selection.</div>:
      tab==='Descriptive'?descriptive():tab==='Group comparison'?contrast():correlations()}
  </section>;
}

import {useSetting,RefreshAction,ReportRuntime} from './LiveReport';
import {outsideCluster} from './clusterGroups';
import Help from './Help';
import {measureOrigins} from './reporting';
import React,{useState,useEffect} from 'react';
import {FilePlus2,Download} from 'lucide-react';
import {download,toCsv,type Row,type Study} from './model';
import {compareGroups,correlation,describeGroup,strata} from './statistics';
import {ResultTable,type AddResult} from './ResultTable';

const fmt=(v?:number|null)=>v==null?'—':Number(v.toPrecision(5));
const prob=(p:number)=>p<.001?'< 0.001':p.toFixed(3);
type Props={tab:string;setTab:(t:string)=>void;children:React.ReactNode;video:Study;rows:Row[];by:string;dimension:string;metric:string;metrics:Record<string,string>;
  add:AddResult;groups:Record<string,string>;choose:(value:string)=>void;controls:React.ReactNode;start:React.ReactNode;request?:{id:number;left:string;right:string;second:string}};
export function Statistics({tab,setTab,children,video,rows,by,dimension,metric,metrics,add,groups,choose,controls,start,request}:Props){

  const [unit,setUnit]=useSetting('stats.unit','participant');
  const [second,setSecond]=useSetting('stats.second','duration_seconds');
  const [left,setLeft]=useSetting('stats.left',''),[right,setRight]=useSetting('stats.right','');
  useEffect(()=>{if(request){setLeft(request.left);setRight(request.right);if(request.second)setSecond(request.second)}},[request?.id]);
  const split=strata(rows,by),name=metrics[metric]||metric;
  const clustered=by.startsWith('cluster_');
  const levels=[...split.keys()].filter(k=>(!clustered||k!==outsideCluster)&&!['Unspecified','No group assigned',''].includes(k)&&split.get(k)!.some(r=>Number.isFinite(r[metric])));
  const a=levels.includes(left)?left:levels[0],b=levels.includes(right)&&right!==a?right:levels.find(k=>k!==a);
  const y=second!==metric&&metrics[second]?second:Object.keys(metrics).find(k=>k!==metric);
  const roster=!video.observations.length;
  const participant=roster||unit==='participant';
  const saved=React.useContext(ReportRuntime)?.replay?.settings;
  function actions(title:string,rows:Row[],note:string,sample:Row[],keys=[metric]){
    if(saved&&(tab==='Group comparison'&&(saved['stats.left']!==a||saved['stats.right']!==b)||
        tab==='Correlation'&&saved['stats.second']!==y))return null;
    return <div className="qs-actions">
      <RefreshAction figure="statistics" run={()=>add({title,rows,note,origins:measureOrigins(sample,video,keys),restricted:rows.some(r=>'Participant' in r)||!title.startsWith('Descriptive')},'statistics',{'stats.left':a,'stats.right':b,'stats.second':y})}><FilePlus2 size={14}/>Add to report</RefreshAction>
      <button className="qv-icon-button" aria-label="Export statistics" onClick={()=>download('statistics.csv',toCsv(rows),'text/csv')}><Download size={15}/></button>
    </div>;
  }
  function descriptive(){
    const validKey=roster?'Valid participants':'Valid tasks',missingKey=roster?'Missing participants':'Missing tasks';
    const record=[...split].map(([label,rs])=>{
      const d=describeGroup(rs,metric,participant);
      return {[dimension==='Overall'?'Scope':dimension]:label,N:d.n,Mean:fmt(d.mean),Median:fmt(d.median),'Sample SD':fmt(d.sd),
        Min:fmt(d.min),Q1:fmt(d.q1),Q3:fmt(d.q3),Max:fmt(d.max),[validKey]:d.runs,[missingKey]:d.missing};
    });
    const note=(roster?'Each participant contributes one value.':participant?'Each participant contributes one mean across their valid tasks in each group.':'Each valid task contributes one value.')+' Missing values are excluded. Sample SD needs at least two values.';
    const single=record.length===1?record[0]:undefined;
    return <>
      <div className="qs-line">{!roster&&<label>Summarize by<select value={unit} onChange={e=>setUnit(e.target.value)}>
        <option value="participant">Participant</option><option value="run">Task</option></select></label>}<Help label="Descriptive statistics">{note}</Help>
        {actions('Descriptive statistics · '+name,record,note,rows.filter(r=>Number.isFinite(r[metric])))}</div>
      {single?<><div className="qs-numbers">{(['N','Mean','Median','Sample SD','Min','Max'] as const).map(k=><div key={k}>{k==='N'?(participant?'Participants':'Tasks'):k}<b>{single[k]}</b></div>)}</div>
        {!!single[missingKey]&&<p>{single[missingKey]} {roster?'participant':'task'}{single[missingKey]===1?' has':'s have'} no value.</p>}</>:<ResultTable rows={record}/>}
      {single&&single.N>0&&<div className="ql-spread">
        <strong>Middle 50% <Help label="Distribution">The band spans Q1 to Q3. The line marks the median. The dot shows the mean.</Help></strong>
        {record.map(r=>{
          const pos=(v:string|number)=>r.Max===r.Min?50:(Number(v)-Number(r.Min))*100/(Number(r.Max)-Number(r.Min));
          return <div className="ql-range" key="distribution"><span>{r.Min}</span><div><i style={{left:pos(r.Q1)+'%',width:pos(r.Q3)-pos(r.Q1)+'%'}}/><b style={{left:pos(r.Median)+'%'}}/><em style={{left:pos(r.Mean)+'%'}}/></div><span>{r.Max}</span></div>
        })}
      </div>}
      {single&&<details className="qx-method"><summary>Quartiles &amp; sample size</summary>
        <p>{single[validKey]} valid {roster?'participant':'task'}{single[validKey]===1?'':'s'} · Q1 {single.Q1} · Q3 {single.Q3}</p>
      </details>}
      {single?.N===1&&<p className="qs-hint">Only one {participant?'participant':'task'} has a value. More participants are needed to test differences between groups.</p>}
    </>;
  }
  function contrast(){
    const choices=Object.entries(groups).filter(([k])=>['condition','task','group'].includes(k)||k.startsWith('cluster_'));
    if(!b||!choices.some(([k])=>by===k))return <div className="qs-hint">
      <strong>Compare two groups of participants or two tasks</strong>
      <p>{choices.length?'Choose a grouping. Repeated attempts are averaged for each participant in each group.':'Select at least two tasks or groups with data. A single participant cannot support a group test.'}</p>
      <div className="qs-line">{choices.map(([k,v])=><button key={k} className="qv-button" onClick={()=>choose(k)}>Compare by {v}</button>)}</div>
    </div>;
    const test=compareGroups(split.get(a)!,split.get(b)!,metric);
    const valid=(key:string)=>split.get(key)!.filter(r=>Number.isFinite(r[metric]));
    const ids=(key:string)=>new Set(valid(key).map(r=>r.participant));
    const leftIds=ids(a),rightIds=ids(b);
    const sample=[...valid(a),...valid(b)].filter(r=>!test.paired||leftIds.has(r.participant)&&rightIds.has(r.participant));
    const e=test.estimate,method=test.paired?'Paired t-test':'Welch’s t-test';
    const caution='Exploratory comparison. Differences in variables used to form these groups are expected.';
    const note=(clustered?caution+' ':'')+(test.paired?'Some or all participants appear in both groups. Only complete pairs are included. Check that paired differences are approximately normal.':
      'The groups have different participants. Check that participants are independent and each group is approximately normal.')+
      ' Repeated attempts are averaged per person in each group. '+test.excluded+' participants excluded from this pair. Two-sided test, no correction for multiple comparisons.';
    const result:Row[]=e?[{Group:a,N:test.nA,Mean:fmt(e.meanA)},{Group:b,N:test.nB,Mean:fmt(e.meanB)}]:[];
    const detail=e?'Mean difference ('+a+' − '+b+') = '+fmt(e.difference)+', 95% CI ['+fmt(e.low)+', '+fmt(e.high)+'], t('+fmt(e.df)+') = '+fmt(e.t)+', p '+(e.p<.001?'':'= ')+prob(e.p)+'.':'';
    return <>
      <div className="qs-line"><strong>{method}<Help label={method}>{note}</Help></strong>
        <select aria-label="First group" value={a} onChange={v=>{if(v.target.value===b)setRight(a);setLeft(v.target.value)}}>{levels.map(k=><option key={k}>{k}</option>)}</select>
        <span>vs</span><select aria-label="Second group" value={b} onChange={v=>setRight(v.target.value)}>{levels.filter(k=>k!==a).map(k=><option key={k}>{k}</option>)}</select>
        {e&&actions(method+' · '+name,result.map(r=>({...r,'Difference (A − B)':fmt(e.difference),'CI low':fmt(e.low),'CI high':fmt(e.high),t:fmt(e.t),df:fmt(e.df),p:prob(e.p)})),note,sample)}</div>
      {clustered&&<p className="qs-hint">{caution}</p>}
      {test.excluded>0&&<p>{test.excluded} excluded</p>}
      {e?<><ResultTable rows={result}/><div className="qs-hint">{detail}</div></>:<div className="qs-hint">{test.reason} {a} · {test.nA} &nbsp; {b} · {test.nB}</div>}
    </>;
  }
  function correlations(){
    if(!y)return <div className="qa-empty">Include two numeric measures in the same CSV to see their correlation.</div>;
    const table=[...split].map(([label,rs])=>{
      const c=correlation(rs,metric,y);
      return {[dimension==='Overall'?'Scope':dimension]:label,Participants:c.n,[roster?'Missing participants':'Missing tasks']:c.missing,'Pearson r':fmt(c.estimate?.r),
        'p (two-sided)':c.estimate?prob(c.estimate.p):'—',...c.reason?{Note:c.reason}:{}};
    });
    const note=(roster?'Each participant needs both values. ':'One value pair per participant, averaging tasks that contain both measures within each group. ')+'Pearson r measures linear association. Check for outliers, independent participants and approximate bivariate normality before interpreting p. Small samples can give unstable results.';
    return <>
      <div className="qs-line"><label>Second measure<select value={y} onChange={e=>setSecond(e.target.value)}>
        {Object.entries(metrics).filter(([k])=>k!==metric).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <Help label="Correlation">{note}</Help>
        {table.some(r=>r['Pearson r']!=='—')&&actions('Correlation · '+name+' × '+metrics[y],table,note,rows.filter(r=>Number.isFinite(r[metric])&&Number.isFinite(r[y])),[metric,y])}
      </div>
      {by==='participant'?<div className="qs-hint">Correlation needs several participants in each group. <button className="qv-text-button" onClick={()=>choose('overall')}>Use Overall</button></div>:<ResultTable rows={table}/>}
    </>;
  }
  return <><div hidden={tab!=='Start'}>{start}</div>{tab!=='Start'&&<section className="qs-work">
    <div className="st-result-title"><button className="qv-text-button" onClick={()=>setTab('Start')}>← Data &amp; comparisons</button>
      <select aria-label="Analysis view" value={tab} onChange={e=>setTab(e.target.value)}>{[['Descriptive','Summary'],['Relationships','Codes vs. scores & time'],['Group comparison','Compare groups'],['Matrix','Correlation matrix'],['Correlation','Two measures'],['Clustering','Similar patterns']].filter(([t])=>t===tab||t!=='Relationships'&&t!=='Group comparison'&&t!=='Matrix'&&t!=='Correlation'||t==='Relationships'&&video.assignments.length>0&&Object.keys(metrics).length>0||t==='Group comparison'&&Object.keys(groups).some(k=>['condition','task','group'].includes(k)||k.startsWith('cluster_'))||['Matrix','Correlation'].includes(t)&&Object.keys(metrics).length>1).map(([t,label])=><option key={t} value={t}>{label}</option>)}</select></div>
    <div className="qs-line">{controls}</div>
    {(tab==='Matrix'||tab==='Correlation')&&<div className="qa-options ex-correlation" role="group" aria-label="Correlation view">
      <button aria-pressed={tab==='Matrix'} onClick={()=>setTab('Matrix')}>Matrix</button>
      <button aria-pressed={tab==='Correlation'} onClick={()=>setTab('Correlation')}>Two measures</button>
    </div>}
    {['Relationships','Matrix','Clustering'].includes(tab)?children:!rows.some(r=>Number.isFinite(r[metric]))?<div className="qa-empty">No valid values. Try another measure or broaden the selection.</div>:
      tab==='Descriptive'?descriptive():tab==='Group comparison'?contrast():correlations()}
  </section>}</>;
}

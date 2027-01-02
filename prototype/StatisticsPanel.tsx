import {groupComparison,confirmGroupDesign,type GroupDesign} from './groupDesign';
import {useExperiment} from './experimentContext';
import {ChartComparisonPanel} from './ChartComparisonPanel';
import {measureSelection,type ChartSelection} from './chartSelection';
import {AddFigure} from './AddFigure';
import {StatGraphic} from './StatGraphic';
import type {TimeDefinition} from './measureDefinitions';
import {useSetting,ReportRuntime} from './LiveReport';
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
type Props={open:(id:string,time?:number)=>void;participantOnly?:boolean;timeDefinition:TimeDefinition;setTimeDefinition:(value:TimeDefinition)=>void;baseline:Study;tab:string;setTab:(t:string)=>void;children:React.ReactNode;video:Study;rows:Row[];by:string;dimension:string;metric:string;metrics:Record<string,string>;
  add:AddResult;groups:Record<string,string>;choose:(value:string)=>void;controls:React.ReactNode;start:React.ReactNode;request?:{id:number;left:string;right:string;second:string}};
export function Statistics({open,participantOnly,timeDefinition,setTimeDefinition,baseline,tab,setTab,children,video,rows,by,dimension,metric,metrics,add,groups,choose,controls,start,request}:Props){

  const experiment=useExperiment();
  const [design,setDesign]=useSetting<GroupDesign|undefined>('stats.design',undefined);
  const [designError,warnDesign]=useState('');
  const [inspected,inspect]=useState<ChartSelection>();
  function inspectRows(rs:Row[],keys:string[]){inspect({...measureSelection(video,rs,keys,keys.map(k=>metrics[k]??k).join(' × ')),fields:Object.fromEntries(keys.map(k=>[k,metrics[k]??k]))})}
  const [unit,setUnit]=useSetting('stats.unit','participant');
  const [second,setSecond]=useSetting('stats.second','duration_seconds');
  const [left,setLeft]=useSetting('stats.left',''),[right,setRight]=useSetting('stats.right','');
  useEffect(()=>{if(request){setLeft(request.left);setRight(request.right);if(request.second)setSecond(request.second)}},[request?.id]);
  useEffect(()=>inspect(undefined),[rows,metric,by,tab]);
  const split=strata(rows,by),name=metrics[metric]||metric;
  const clustered=by.startsWith('cluster_');
  const levels=[...split.keys()].filter(k=>(!clustered||k!==outsideCluster)&&!['Unspecified','No group assigned',''].includes(k)&&split.get(k)!.some(r=>Number.isFinite(r[metric])));
  const a=levels.includes(left)?left:levels[0],b=levels.includes(right)&&right!==a?right:levels.find(k=>k!==a);
  const y=second!==metric&&metrics[second]?second:Object.keys(metrics).find(k=>k!==metric);
  const roster=participantOnly||!video.observations.length;
  const participant=roster||unit==='participant';
  const saved=React.useContext(ReportRuntime)?.replay?.settings;
  function actions(title:string,rows:Row[],note:string,sample:Row[],keys=[metric]){
    if(saved&&(tab==='Group comparison'&&(saved['stats.left']!==a||saved['stats.right']!==b)||
        tab==='Correlation'&&saved['stats.second']!==y))return null;
    return <div className="qs-actions">
      <AddFigure target=".qs-work" figure="statistics" title={title} rows={rows} note={note} origins={()=>measureOrigins(sample,video,keys)} restricted={by!=='overall'} settings={{'stats.left':a,'stats.right':b,'stats.second':y}}/>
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
      <StatGraphic inspect={inspectRows} participantOnly={roster} rows={rows} x={metric} label={name} by={by} participant={participant}/>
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
    const leftRows=split.get(a)!,rightRows=split.get(b)!;
    const legacy=!!saved&&!Object.hasOwn(saved,'stats.design');
    let result:ReturnType<typeof groupComparison>;
    try{result=groupComparison(leftRows,rightRows,metric,[by,a,b],design,legacy,clustered&&!design?.exploratory)}
    catch(e){return <div role="alert">{(e as Error).message}<button className="qv-text-button" onClick={()=>setDesign(undefined)}>Choose design again</button></div>}
    const {sample}=result,approved=result.state==='confirmed'?design:undefined;
    const descriptiveOnly=clustered&&!legacy&&!approved?.exploratory;
    const test=descriptiveOnly?undefined:result.test,e=test?.estimate;
    const method=test?(clustered?'Exploratory · ':'')+(test.paired?'Paired t-test':'Welch’s t-test'):'Descriptive comparison';
    const valid=(rs:Row[])=>rs.filter(r=>Number.isFinite(r[metric]));
    const matched=[...result.includedLeft,...result.includedRight];
    const records=result.summary.map((d,i)=>({Group:i?b:a,N:d.n,Mean:fmt(d.mean)}));
    const record=e?[{Group:a,N:test!.nA,Mean:fmt(e.meanA)},{Group:b,N:test!.nB,Mean:fmt(e.meanB)}]:records;
    const note=(clustered?'Exploratory groups. Variables used to form these clusters cannot independently validate their separation. ':'')+
      (result.paired?'Complete participant pairs only; repeated tasks averaged within each group. ':'One mean per participant in each group. ')+
      (legacy?'Legacy recipe: design inferred from participant overlap. ':approved?'Design confirmed for this selection. ':'Design not yet confirmed. ')+
      (e?'Two-sided t-test; 95% CI; no correction for multiple comparisons. Check the design and distribution assumptions.':'Descriptive values only; no inferential claim.');
    const groupControls=<><select aria-label="First group" value={a} onChange={v=>{if(v.target.value===b)setRight(a);setLeft(v.target.value)}}>{levels.map(k=><option key={k}>{k}</option>)}</select><span>vs</span><select aria-label="Second group" value={b} onChange={v=>setRight(v.target.value)}>{levels.filter(k=>k!==a).map(k=><option key={k}>{k}</option>)}</select></>;
    function confirm(method:GroupDesign['method'],exploratory=false){try{const next=confirmGroupDesign(leftRows,rightRows,metric,[by,a,b],method,exploratory);setDesign(next);warnDesign('');experiment.event('analysis','Confirmed design')}catch(e){warnDesign((e as Error).message)}}
    const reportRows=e?record.map(r=>({...r,'Difference (A − B)':fmt(e.difference),'CI low':fmt(e.low),'CI high':fmt(e.high),t:fmt(e.t),df:fmt(e.df),p:prob(e.p)})):record;
    return <>
      <div className="qs-line"><strong>{method}</strong>{groupControls}</div>
      {!legacy&&<div className="qs-line"><label>Study design <select aria-label="Study design" value={approved?.method??''} onChange={v=>confirm(v.target.value as GroupDesign['method'])}>
        <option value="" disabled>Confirm design</option><option value="paired" disabled={!sample.shared}>Same participants · complete pairs</option><option value="independent" disabled={sample.shared>0}>Different participants · independent groups</option></select></label>
        <span>{sample.shared?sample.shared+' shared · '+sample.pairs+' complete '+(sample.pairs===1?'pair':'pairs'):sample.validLeft+' in A · '+sample.validRight+' in B'}{approved?' · '+(approved.method==='paired'?sample.pairedExcluded:sample.independentExcluded)+' participants excluded':''}</span></div>}
      {result.state==='changed'&&<p role="status">Selection or missingness changed. Confirm the current design again.</p>}
      {!legacy&&!approved&&sample.shared>0&&sample.shared<Math.max(sample.left,sample.right)&&<p role="status">Partial participant overlap. Complete-pair analysis excludes unpaired participants; no partly paired model is assumed.</p>}
      {designError&&<p role="alert">{designError}</p>}
      {clustered&&<details className="qx-method"><summary>Exploratory groups</summary><p>These groups were discovered from data. Differences in grouping variables are expected, and are not independent validation. Check the grouping recipe before interpreting any test.</p>
        {!legacy&&<label><input type="checkbox" aria-label="Show exploratory t-test" disabled={!approved} checked={!!approved?.exploratory} onChange={v=>{if(approved)confirm(approved.method,v.target.checked)}}/>Show exploratory t-test for this selection</label>}
      </details>}
      <StatGraphic inspect={inspectRows} participantOnly={roster} rows={matched} x={metric} label={name} by={by} participant/>
      <ResultTable rows={record}/>
      {e?<p className="qs-hint">Mean difference ({a} − {b}) = {fmt(e.difference)}, 95% CI [{fmt(e.low)}, {fmt(e.high)}], t({fmt(e.df)}) = {fmt(e.t)}, p {e.p<.001?'':'= '}{prob(e.p)}.</p>:<p className="qs-hint">{test?.reason??(descriptiveOnly?'Descriptive comparison. No test is shown by default for discovered groups.':'Confirm the study design to calculate a group test.')}</p>}
      <details className="qx-method"><summary>Design &amp; included participants</summary><p>{note}</p><p>{sample.left} participants in A; {sample.right} in B; {sample.validLeft} / {sample.validRight} have values. Valid zero values are included; missing values are excluded.</p><ResultTable rows={[...new Set([...leftRows,...rightRows].map(r=>String(r.participant)))].map(id=>({Participant:video.participants.find(p=>p.id===id)?.name??id,'A has value':leftRows.some(r=>String(r.participant)===id&&Number.isFinite(r[metric]))?'Yes':'—','B has value':rightRows.some(r=>String(r.participant)===id&&Number.isFinite(r[metric]))?'Yes':'—',Included:approved||legacy?(matched.some(r=>String(r.participant)===id)?'Yes':'No'):'Not confirmed'}))}/></details>
      {(approved||legacy)&&<div className="qs-actions"><AddFigure target=".qs-work" figure="statistics" title={method+' · '+name} rows={reportRows} note={note} origins={()=>measureOrigins(matched,video,[metric])} restricted={by!=='overall'} settings={{'stats.left':a,'stats.right':b,'stats.design':approved,'stats.descriptiveOnly':descriptiveOnly}}/>
        <button className="qv-icon-button" aria-label="Export statistics" onClick={()=>download('statistics.csv',toCsv(reportRows),'text/csv')}><Download size={15}/></button></div>}
    </>;
  }

  function correlations(){
    if(!y)return <div className="qa-empty">Select two numeric measures in Data & comparisons to see their correlation.</div>;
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
      {by!=='participant'&&<StatGraphic inspect={inspectRows} participantOnly={roster} rows={rows} x={metric} y={y} label={name} secondLabel={metrics[y]} by={by} participant/>}
      {by==='participant'?<div className="qs-hint">Correlation needs several participants in each group. <button className="qv-text-button" onClick={()=>choose('overall')}>Use Overall</button></div>:<ResultTable rows={table}/>}
    </>;
  }
  return <><div hidden={tab!=='Start'}>{start}</div>{tab!=='Start'&&<section className="qs-work">
    <div className="st-result-title"><button className="qv-text-button" onClick={()=>setTab('Start')}>← Data &amp; comparisons</button>
      <select aria-label="Analysis view" value={tab} onChange={e=>setTab(e.target.value)}>{[['Descriptive','Summary'],['Relationships','Codes vs. scores & time'],['Group comparison','Compare groups'],['Matrix','Correlation matrix'],['Correlation','Two measures'],['Clustering','Similar patterns']].filter(([t])=>t===tab||t!=='Relationships'&&t!=='Group comparison'&&t!=='Matrix'&&t!=='Correlation'||t==='Relationships'&&video.assignments.length>0&&Object.keys(metrics).length>0||t==='Group comparison'&&Object.keys(groups).some(k=>['condition','task','group'].includes(k)||k.startsWith('cluster_'))||['Matrix','Correlation'].includes(t)&&Object.keys(metrics).length>1).map(([t,label])=><option key={t} value={t}>{label}</option>)}</select></div>
    <div className="qs-line">{controls}</div>
    {!['Matrix','Clustering','Relationships'].includes(tab)&&<details className="qx-method"><summary>Calculation &amp; included data</summary>
      <p>{name} · {new Set(rows.filter(r=>Number.isFinite(r[metric])).map(r=>r.participant)).size} participants · {rows.filter(r=>Number.isFinite(r[metric])).length} valid {roster?'participants':'tasks'} · {rows.filter(r=>!Number.isFinite(r[metric])).length} missing. Missing values are excluded, not replaced by zero.</p>
      {['duration_seconds','duration_percent'].includes(metric)?<>
        <label className="qv-field">Time denominator<select aria-label="Time denominator" value={timeDefinition.basis==='task'?'task':timeDefinition.eligibleCodeId} onChange={e=>setTimeDefinition(e.target.value==='task'?{version:1,basis:'task'}:{version:1,basis:'code',eligibleCodeId:e.target.value})}>
          <option value="task">Whole task duration</option>{baseline.codes.filter(c=>c.kind==='interval'&&!c.archived&&!c.deletedAt&&!c.textOnly).map(c=><option key={c.id} value={c.id}>Eligible intervals · {c.book||'Main'} / {c.label}</option>)}
          {timeDefinition.basis==='code'&&!baseline.codes.some(c=>c.id===timeDefinition.eligibleCodeId)&&<option value={timeDefinition.eligibleCodeId}>Eligibility code unavailable</option>}
        </select></label>
        <p>Time is the union of coded intervals, intersected with eligibility. Points add no time. Eligibility uses baseline coding independently of the chosen reading. Use a separate eligibility code for speech or other inclusion rules; no eligible time is missing, not 0%.</p>
        <p>Each task’s percentage is calculated first; participant summaries average valid task percentages. This is not a pooled-time percentage. Task duration includes any playback exclusions.</p>
        {timeDefinition.basis==='code'&&<ResultTable rows={rows.map(r=>({Participant:r.participant,Task:r.observation_id,'Eligible seconds':r.time_denominator_seconds??null,'Included seconds':r.duration_seconds??null,'Share (%)':r.duration_percent??null,'Eligibility reviewed':r.time_denominator_reviewed??false}))}/>}
      </>:<p>{metric==='events_per_minute'?'Rate = single-point events / whole task seconds × 60.':metric.startsWith('code:')||metric==='mark_count'||metric==='event_count'||metric==='range_count'?'Each matching clip is counted once, including clips with multiple labels.':metric==='observed_seconds'?'Task time follows the selected task range and excludes playback cuts. Coding completion is not required.':'Imported measures retain their original values; their units and collection method come from the source table.'} Tests and correlations use one mean per participant; repeated tasks do not increase the independent participant count.</p>}
    </details>}
    {(tab==='Matrix'||tab==='Correlation')&&<div className="qa-options ex-correlation" role="group" aria-label="Correlation view">
      <button aria-pressed={tab==='Matrix'} onClick={()=>setTab('Matrix')}>Matrix</button>
      <button aria-pressed={tab==='Correlation'} onClick={()=>setTab('Correlation')}>Two measures</button>
    </div>}
    {['Relationships','Matrix','Clustering'].includes(tab)?children:!rows.some(r=>Number.isFinite(r[metric]))?<div className="qa-empty">No valid values. Try another measure or broaden the selection.</div>:
      tab==='Descriptive'?descriptive():tab==='Group comparison'?contrast():correlations()}
    {inspected&&<ChartComparisonPanel study={video} selection={inspected} open={open} dismiss={()=>inspect(undefined)}/>}
  </section>}</>;
}

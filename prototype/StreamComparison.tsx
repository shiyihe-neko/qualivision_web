import {useSetting,ReportRuntime} from './LiveReport';
import {useAnalysisState} from './analysisContext';
import {ImpactEvidence} from './ImpactEvidence';
import type {TimeDefinition} from './measureDefinitions';
import React,{useState} from 'react';
import {ChevronRight,ArrowDownToLine} from 'lucide-react';
import {AddFigure} from './AddFigure';
import {markOrigins,rowOrigins} from './reporting';
import {download,toCsv,participantLabel,type Study} from './model';
import {conditionTask} from './taskContext';
import {repeatedTasks,repeatLabel,taskCount} from './taskRepetitions';
import {timeLabel} from './clipEditing';
import {relativeLuminance} from './outcomes';
import {timelineScale,timelineStack} from './compareTimes';
import {timelineSections} from './streamArrangement';
import {both,comparisonRecords,pairedMetrics,type PairMetric,type PairedData,type TaskPair} from './pairedStreams';
import Help from './Help';
import {useExperiment,withExperiment} from './experimentContext';
import './streamComparison.css';

type Props={metricOverride?:PairMetric;inputVersion?:'saved'|'current';study:Study;data:PairedData;by:string;order:string[];mode:string;timeDefinition?:TimeDefinition;setTimeDefinition?:(v:TimeDefinition)=>void;open:(id:string,time?:number,recordings?:string[])=>void};
const fmt=(n:number)=>String(+n.toFixed(3));
const seconds=(n:number)=>fmt(n)+' s';
const options:PairMetric[]=['Count','Duration','Share'];
function Switch<T extends string>({value,items,change,label}:{value:T;items:T[];change:(v:T)=>void;label:string}){
  return <div className="qa-options" role="group" aria-label={label}>
    {items.map(item=><button key={item} aria-pressed={item===value} onClick={()=>change(item)}>{item}</button>)}
  </div>;
}
function Differences({data,tasks,metric,inspect}:{data:PairedData;tasks:TaskPair[];metric:PairMetric;inspect?:(key:string,tasks:TaskPair[],metric:PairMetric)=>void}){
  const rows=pairedMetrics(tasks,data.codes,metric);
  const peak=rows.reduce((p,r)=>Math.max(p,r.values[0]??0,r.values[1]??0),0);
  return rows.length?<div className="sp-metrics">
    <div className="sp-metric sp-head">
      <strong>{metric==='Overview'?'Measure':metric==='Transitions'||metric==='Probability'?'Transition':'Code'}</strong>
      {data.labels.map((l,i)=><strong key={i}>{l}</strong>)}
      <strong title={data.labels[1]+' − '+data.labels[0]}>Difference</strong>
    </div>
    {rows.map(({key,name,values,unit,color,codeIds},j)=>{
      const [a,b]=values,delta=a===null||b===null?null:+(b-a).toFixed(3);
      const max=unit==='%'?100:metric==='Overview'?Math.max(a??0,b??0):peak;
      return <div className="sp-metric" key={j}>
        <span>{color&&<i style={{background:color}}/>}{name}</span>
        {values.map((value,i)=><span key={i}>
          <span className="sp-track"><i style={{background:color,width:(max?100*(value??0)/max:0)+'%'}}/></span>
          <b>{value===null?'—':fmt(value)+unit}</b></span>)}
        <div>{inspect&&key?<button className={'sp-difference'+(delta?' sp-change':'')} title="See the evidence behind this difference" aria-label={'Inspect difference for '+name} data-review-code={codeIds?.length===1?codeIds[0]:undefined} onClick={()=>inspect(key,tasks,metric)}>{delta===null?'—':(delta>0?'+':'')+fmt(delta)+(unit==='%'?' pp':unit)} ↗</button>:<b className={delta?'sp-change':''}>{delta===null?'—':(delta>0?'+':'')+fmt(delta)+(unit==='%'?' pp':unit)}</b>}</div>
      </div>;
    })}
  </div>:<p>No {metric==='Transitions'||metric==='Probability'?'transitions':'marks'} in these tasks.</p>;
}

export function StreamComparison({study,data,by,order,mode,open,timeDefinition,setTimeDefinition,inputVersion,metricOverride}:Props){
  const experiment=useExperiment();
  const [sort,setSort]=useSetting('tracks.sort','Time order'),[scale,setScale]=useSetting('tracks.scale','Seconds');
  const [gaps,setGaps]=useSetting('tracks.gaps',true),[detail,expand]=useAnalysisState('tracks.detail','',!React.useContext(ReportRuntime)?.replay);
  const [taskMetric,setTaskMetric]=useSetting<PairMetric>('tracks.taskMetric','Count');
  const [metric,setMetric]=useSetting<PairMetric>('tracks.metric','Count'),[edge,setEdge]=useSetting<PairMetric>('tracks.edge','Transitions');
  const timeline=mode==='Timeline',stats=mode==='Statistics',edges=mode==='Transitions';
  const measure=metricOverride??(edges?edge:stats?'Overview':metric);
  const groups=timelineSections(data.rows,by,study,order);
  const tasks=[...data.pairs.values()];
  const signature=JSON.stringify([data.planComparison,by,data.denominatorLabel,tasks.map(t=>t.task.id),data.codes.map(c=>c.id)]);
  const [evidence,setEvidence]=useAnalysisState<{signature:string;key:string;tasks:string[];metric:PairMetric}|undefined>('impact.evidence',undefined,!React.useContext(ReportRuntime)?.replay);
  const inspect=data.planComparison&&experiment.features.impactPreview?(key:string,chosen:TaskPair[],metric:PairMetric)=>withExperiment(experiment,'impactPreview',()=>{experiment.event('comparison','Inspected difference',key);setEvidence({signature,key,tasks:chosen.map(t=>t.task.id),metric})}):undefined;
  const evidenceTasks=evidence?.signature===signature?tasks.filter(t=>evidence.tasks.includes(t.task.id)):[];
  const repeats=repeatedTasks(study.observations);
  const noRanges=!tasks.some(t=>t.lanes.some(l=>l.seconds));
  const byCode=!noRanges&&sort==='By code',normalized=scale!=='Seconds',full=noRanges||gaps;
  const bars=new Map((timeline?tasks:[]).map(({task,lanes})=>[task.id,both(i=>timelineStack(lanes[i].marks,task,data.codes,byCode,full))]));
  const axis=timelineScale([...bars.values()].flat(),normalized);
  const labels=data.labels;
  const subtitle=labels.join(' vs '),count=taskCount(tasks.length);
  const details=timeline?[byCode?'By code':'Time order',scale,full?'Full task':'Coded only'].join(' · '):measure;
  const title=timeline?'Paired timelines':stats?'Paired statistics':edges?'Transitions by stream':'Codes by stream';
  const hasPoints=tasks.some(t=>t.lanes.some(l=>l.marks.some(m=>m.clip.end===undefined)));
  const method=data.planComparison?'Preview only. Both versions use the same original task sample and time denominator. Shared marks are inherited. Code counts count each code–clip assignment once; overlapping time is counted once. Coverage pools valid eligible seconds, rather than averaging participant percentages. Difference is B minus A.':data.saved?'Only reviewed tasks in this pair are included.':'Shared marks appear in both streams. Primary uses the default marks. Alternative uses the selected alternatives, or the first alternative for each remaining choice.';
  function exportComparison(){
    const rows=comparisonRecords(study,data,timeline?['Overview',...options,'Transitions']:[measure]);
    if(rows.length)download(data.planComparison?'coding-comparison-'+study.id+'.csv':'stream-comparison.csv',toCsv(rows),'text/csv');
  }
  return <section className="qa-panel qx sp-panel">
    <div className="qa-line">
      <strong>{subtitle}</strong>
      <Help label="Compare streams">{method} {timeline?
        'Each task has two rows. Include uncoded keeps the original time positions in Time order. Seconds uses one scale for all rows. Proportion normalizes each bar to 1. Coded time counts overlapping intervals once. Expand a task for changes by code. Difference is the second stream minus the first.':
        'Difference is the second stream minus the first. Percentages differ in percentage points (pp). A dash means there is no denominator.'}
        {edges?' Transitions follow adjacent onsets within a task. Tied codes are skipped. Probability uses all outgoing transitions from the first code.':''}
        {!timeline&&!edges&&!stats?' Share uses the number of marks. Duration counts overlapping intervals once per code.':''}
      </Help>
      {!metricOverride&&(timeline?<>{!noRanges&&<Switch value={sort} items={['Time order','By code']} change={setSort} label="Stack order"/>}
        <Switch value={scale} items={['Seconds','Proportion (0–1)']} change={setScale} label="Time scale"/>
        {!noRanges&&<label className="qx-control"><input type="checkbox" checked={gaps} onChange={e=>setGaps(e.target.checked)}/>Include uncoded</label>}
      </>:edges?<Switch value={edge} items={['Transitions','Probability']} change={setEdge} label="Transition measure"/>:
        !stats&&<Switch value={metric} items={options} change={setMetric} label="Code measure"/>)}
      <AddFigure figure="streams" title={title} note={[subtitle,count,details,method,data.denominatorLabel].filter(Boolean).join(' · ')} rows={comparisonRecords(study,data,timeline?['Overview',...options,'Transitions']:[measure])} origins={()=>{
        const source=markOrigins(study,tasks.flatMap(t=>t.lanes.flatMap((l,i)=>l.marks.map(m=>({...m,pair:labels[i]})))));
        return {...source,...rowOrigins(data.rows,source.clips)};
      }}/>
      <button className="qv-icon-button" disabled={edges&&!tasks.some(t=>t.lanes.some(l=>l.edges.total))||!timeline&&!stats&&!data.codes.length} aria-label="Export comparison by task" title="Export comparison by task" onClick={exportComparison}><ArrowDownToLine size={15}/></button>
    </div>
    {data.planComparison&&<>
      <p className="sp-preview" role="status">{inputVersion==='saved'?'Saved inputs':inputVersion==='current'?'Current inputs':'Preview only'} · B − A · {tasks.length} {tasks.length===1?'task':'tasks'} · {new Set(tasks.map(t=>t.task.participantId)).size} {new Set(tasks.map(t=>t.task.participantId)).size===1?'participant':'participants'} · same task sample</p>
      <details className="qx-method"><summary>Calculation &amp; included data</summary><p>{method}</p>
        <p>Time denominator: {data.denominatorLabel}. Coverage uses {tasks.filter(t=>t.coverage?.denominator!=null).length} of {tasks.length} tasks; unavailable eligibility stays missing. Removing the last mark from a version keeps a valid zero.</p>
        {timeDefinition&&setTimeDefinition&&<label>Time denominator <select aria-label="Comparison time denominator" value={timeDefinition.basis==='task'?'task':timeDefinition.eligibleCodeId} onChange={e=>setTimeDefinition(e.target.value==='task'?{version:1,basis:'task'}:{version:1,basis:'code',eligibleCodeId:e.target.value})}>
          <option value="task">Whole task duration</option>{study.codes.filter(c=>c.kind==='interval'&&!c.archived&&!c.deletedAt&&!c.textOnly).map(c=><option key={c.id} value={c.id}>Eligible intervals · {c.book||'Main'} / {c.label}</option>)}
          {timeDefinition.basis==='code'&&!study.codes.some(c=>c.id===timeDefinition.eligibleCodeId&&c.kind==='interval'&&!c.archived&&!c.deletedAt&&!c.textOnly)&&<option value={timeDefinition.eligibleCodeId}>Eligibility code unavailable</option>}
        </select></label>}
      </details>
    </>}
    {timeline&&<div className="qa-key qx-legend">
      {data.codes.map(c=><span key={c.id}><i style={{background:c.color}}/>{c.label}</span>)}
      {full&&<span><i className="qc-uncoded"/>Uncoded</span>}
      {hasPoints&&full&&!byCode&&<span>◆ Point event</span>}
    </div>}
    <div className="qx-aligned sp-body">
      {timeline&&<div className="sp-grid sp-head"><strong>Participant · Task</strong><span>Stream</span>
        <div className="sp-ticks">{axis.ticks.map(t=><span key={t.position} style={{left:t.position+'%'}}>{normalized?t.value:seconds(t.value)}</span>)}</div>
        <span>Marks</span><span>Coded time</span><span>Transitions</span></div>}
      {groups.map(group=>{
        const paired=group.rows.map(r=>data.pairs.get(String(r.observation_id))!);
        return <React.Fragment key={group.key}>
          {by!=='overall'&&<div className="qc-group">{group.label} · {taskCount(paired.length)}</div>}
          {!timeline?<Differences data={data} tasks={paired} metric={measure} inspect={inspect}/>:paired.map(pair=>{
            const {task,lanes}=pair;
            const person=participantLabel(study,task.participantId);
            const taskName=[conditionTask(task,study),repeatLabel(repeats,task.id)].filter(Boolean).join(' · ');
            const expanded=detail===task.id;
            return <div className="sp-pair" key={task.id}>
              <div className="sp-grid">
                <button className="sp-name" aria-expanded={expanded} onClick={()=>expand(expanded?'':task.id)}>
                  <ChevronRight size={15}/><span><b>{person}</b><small>{taskName}</small></span>
                </button>
                {lanes.map((lane,i)=>{
                  const bar=bars.get(task.id)![i];
                  const name=[person,taskName,labels[i]].join(' · ');
                  const points=lane.marks.filter(m=>m.clip.end===undefined);
                  return <React.Fragment key={i}>
                    <span className="sp-label">{labels[i]}</span>
                    <div className="sp-timeline">
                      <div className="qc-bar">{bar.segments.map((s,j)=>{
                        const striped=s.codes.length>1,color=s.codes[0]?.color;
                        const value=normalized?fmt(s.fraction):seconds(s.duration);
                        const hint=[s.codes.map(c=>c.label).join(' + ')||'Uncoded',!byCode&&timeLabel(s.start)+'–'+timeLabel(s.start+s.duration),seconds(s.duration),fmt(s.fraction)+' of row'].filter(Boolean).join(' · ');
                        return <button key={j} className={striped?'':color?'qc-segment':'qc-segment qc-uncoded'}
                          title={hint} aria-label={name+' · '+hint} onClick={()=>open(task.id,s.start,s.marks[0]?.clip.recordingIds)}
                          style={{width:axis.width(s.duration,bar.total)+'%',backgroundColor:striped?undefined:color,color:color&&relativeLuminance(color)<=.179?'white':'black'}}>
                          {striped?s.codes.map(c=><i key={c.id} style={{background:c.color}}/>):
                            !!color&&<span className={value.length<=5?'qc-short':undefined}>{value}</span>}
                        </button>;
                      })}</div>
                      {!bar.total&&<small>{points.length?'Points only':'No intervals'}</small>}
                      {full&&!byCode&&points.map(({clip,code,tag})=><button key={tag.id} className="sp-point"
                        aria-label={name+' · '+code.label+' · '+timeLabel(clip.start)} title={code.label+' · '+timeLabel(clip.start)}
                        style={{left:axis.width(clip.start-task.start,bar.total)+'%',background:code.color}}
                        onClick={()=>open(task.id,clip.start,clip.recordingIds)}/>)}
                    </div>
                    <span>{lane.marks.length}</span><span>{seconds(lane.seconds)}</span><span>{lane.edges.total}</span>
                  </React.Fragment>;
                })}
              </div>
              {expanded&&<div className="sp-detail">
                <Switch label="Task measure" value={taskMetric} items={[...options,'Transitions','Overview']} change={setTaskMetric}/>
                <Differences data={data} tasks={[pair]} metric={taskMetric} inspect={inspect}/>
              </div>}
            </div>;
          })}
        </React.Fragment>;
      })}
    </div>
    {experiment.features.impactPreview&&evidence&&evidenceTasks.length>0&&data.planComparison&&<ImpactEvidence study={study} data={data} tasks={evidenceTasks} metric={evidence.metric} item={evidence.key} close={()=>setEvidence(undefined)} open={open}/>}
  </section>;
}

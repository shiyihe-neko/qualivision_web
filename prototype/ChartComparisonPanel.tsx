import {ResultTable} from './ResultTable';
import {useAnalysisState} from './analysisContext';
import {ReportRuntime} from './LiveReport';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ArrowLeft,Columns2,Play,X} from 'lucide-react';
import {participantLabel,type Study} from './model';
import {conditionTask} from './taskContext';
import {repeatedTasks,repeatLabel,taskCount} from './taskRepetitions';
import {codedIds,recordingDisplayNames} from './recordingEvidence';
import {clipRange} from './clipEditing';
import {ClipActions,type OpenClip} from './ClipActions';
import {OutcomeDetail,OutcomeMatrix,usePreviews} from './OutcomeMatrix';
import {DurationSummary} from './DurationSummary';
import {comparisonCases,type ChartSelection} from './chartSelection';

type Props={action?:React.ReactNode;study:Study;selection:ChartSelection;open:OpenClip;dismiss:()=>void};

export function ChartComparisonPanel({action,study,selection,open,dismiss}:Props){
  const root=useRef<HTMLElement>(null);
  const signature=JSON.stringify([selection.title,selection.taskIds,selection.items.map(ms=>ms.map(m=>[m.clip.id,m.code.id]))]);
  const [view,setView]=useAnalysisState<{signature:string;checked:string[];focus:string[]}|undefined>('evidence.panel',undefined,!React.useContext(ReportRuntime)?.replay);
  const {checked,focus}=view?.signature===signature?view:{checked:[] as string[],focus:[] as string[]};
  const cases=useMemo(()=>comparisonCases(study,selection),[study,selection]);
  const tasks=useMemo(()=>cases.map(c=>c.task),[cases]);
  const previews=usePreviews(study,tasks);
  const byTask=new Map(cases.map(c=>[c.task.id,c]));
  const matrix=cases.length>1&&!focus.length;
  const detail=focus.length?focus.flatMap(id=>byTask.get(id)??[]):cases;
  const inspect=(ids:string[])=>setView({signature,checked,focus:ids});
  const toggle=(id:string)=>setView({signature,focus,checked:checked.includes(id)?checked.filter(i=>i!==id):[...checked,id]});
  const repeats=repeatedTasks(study.observations);
  const names=detail.map(({task:t})=>[participantLabel(study,t.participantId),conditionTask(t,study),repeatLabel(repeats,t.id)].filter(Boolean).join(' · '));
  const matches=detail.flatMap(c=>c.items);
  const marks=matches.flat();
  const clips=[...new Map(marks.map(({clip})=>[clip.id,clip])).values()];
  const unique=clips.length;
  const intervals=clips.filter(clip=>clip.end!==undefined);
  const durations=intervals.map(clip=>clip.end!-clip.start);
  const clipLabels=intervals.length<=4?intervals.map(clip=>{
    const index=detail.findIndex(c=>c.task.id===clip.observationId);
    const repeated=intervals.some(other=>other.id!==clip.id&&other.observationId===clip.observationId);
    return repeated?clipRange(clip)+' · '+names[index]:names[index];
  }):undefined;
  useEffect(()=>{
    const el=root.current;
    if(el&&(el.getBoundingClientRect().top>window.innerHeight-285||el.getBoundingClientRect().top<0))el.scrollIntoView({block:el.offsetHeight>window.innerHeight?'start':'center'});
  },[selection,focus.length]);
  const values=selection.rows?.map(r=>({Participant:participantLabel(study,String(r.participant)),...Object.fromEntries(Object.entries(selection.fields??{}).map(([key,label])=>[label,r[key]??null]))}));
  const people=new Set(selection.rows?.map(r=>r.participant)).size;
  if(!cases.length)return values?.length?<aside className="qx-detail chart-comparison" aria-label="Contributing records" ref={root}><div className="qr-row"><strong>{selection.title}</strong><button className="qv-icon-button" aria-label="Close comparison" onClick={dismiss}><X size={16}/></button></div><p>{people} {people===1?'participant':'participants'} · Values from the selected records</p><ResultTable rows={values}/></aside>:null;
  return <aside className="qx-detail chart-comparison" aria-label="Outcomes and clips" ref={root}>
    <div className="qa-line">
      {!!focus.length&&<button className="qv-text-button" onClick={()=>inspect([])}><ArrowLeft size={14}/>All tasks</button>}
      <strong>{selection.title.replace(/^Overall · /,'')}</strong>
      <span>{taskCount(detail.length)} · {unique} {unique===1?'clip':'clips'}{selection.contextOnly&&' for context'}
        {unique===1&&durations.length===1&&<b className="om-duration">{+durations[0].toFixed(3)} s</b>}
        {matches.some(m=>m.length>1)&&' · '+matches.length+' matches'}</span>
      {action}
      {matrix&&checked.length>0&&<>
        <button className="qv-text-button" onClick={()=>setView({signature,checked:[] as string[],focus:[] as string[]})}>Clear</button>
        <button className="qv-button qv-primary" onClick={()=>inspect(checked)}><Columns2 size={14}/>Compare ({checked.length})</button>
      </>}
      <button className="qv-icon-button" onClick={dismiss} aria-label="Close comparison"><X size={16}/></button>
    </div>
    {!!values?.length&&<details><summary>Contributing values</summary><ResultTable rows={values}/></details>}
    {!selection.contextOnly&&unique>1&&<DurationSummary values={durations} labels={clipLabels} scope="clips"/>}
    {matrix?<OutcomeMatrix {...{study,tasks,previews,toggle}} selected={checked} inspect={id=>inspect([id])} footer={task=>{
      const n=new Set(byTask.get(task.id)!.items.flat().map(m=>m.clip.id)).size;
      return <button className="om-clips" onClick={()=>inspect([task.id])}>{n>0&&<Play size={11}/>} {n?n+(n===1?' clip':' clips'):'View task'}</button>;
    }}/>:<div className="chart-cases" data-single={detail.length===1}>{detail.map(({task,items},index)=>{
      const recordings=study.sessions.find(s=>s.id===task.sessionId)?.recordings??[];
      return <article key={task.id}>
        <strong>{names[index]}</strong>
        <OutcomeDetail study={study} task={task} previews={previews}/>
        <div className="chart-matches">
          <div className="om-evidence-title">Coding evidence</div>
          {!items.length&&<small>No matching clips</small>}
          {items.map((match,k)=><div key={k}>{match.map(({code,clip},j)=>{
            const source=recordingDisplayNames(recordings,codedIds(recordings,clip));
            return <React.Fragment key={j}>
              <ClipActions study={study} task={task} clip={clip} open={open}
                description={[names[index],code.label,clipRange(clip),source].filter(Boolean).join(' · ')}
                label={<span>{match.length>1&&<small>{j+1}. </small>}<b style={{borderColor:code.color}}>{code.label}</b> · {clipRange(clip)}{recordings.length>1&&<small> · {source||'Recording unspecified'}</small>}</span>}/>
            </React.Fragment>;
          })}</div>)}
        </div>
      </article>;
    })}</div>}
  </aside>;
}

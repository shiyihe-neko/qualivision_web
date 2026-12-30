import React,{useMemo} from 'react';
import {useView} from './useView';
import type {Study,Row,Code} from './model';
import {participantLabel} from './model';
import {conditionTask} from './taskContext';
import {timeLabel} from './clipEditing';
import {entries,type Entry} from './clipRelations';
import {distinctMarks} from './comparison';
import {timelineSections} from './streamArrangement';
import {relativeLuminance} from './outcomes';
import {timelineStack,timelineScale} from './compareTimes';
import {repeatLabel,repeatedTasks,taskCount} from './taskRepetitions';
import {markOrigins,rowOrigins} from './reporting';
import {AddFigure} from './AddFigure';
import Help from './Help';
import type {ChartSelection} from './chartSelection';

const seconds=(v:number)=>+v.toFixed(3)+' s';
const ratio=(v:number)=>String(+v.toFixed(3));
const orders=['Time order','By code'] as const;
const scales=['Seconds','Proportion (0–1)'] as const;
type Props={participantOrder:string[];study:Study;open:(id:string,time?:number)=>void;dismiss:()=>void;rows:Row[];codes:Code[];by:string;controls:React.ReactNode;show:(s:ChartSelection)=>void};
export function CodedTimeline({participantOrder,study,rows,codes,by,controls,show,open,dismiss}:Props){
  const [range,setRange]=useView(study.id,'stacked-bar-range',['Coded only','Full task'] as const);
  const [order,setOrder]=useView(study.id,'stacked-order',orders);
  const [scale,setScale]=useView(study.id,'stacked-timeline-scale',scales);
  const full=range==='Full task',normalized=scale!=='Seconds';
  const byCode=order==='By code';
  const title=byCode?'Time by code':full?'Task time':'Coded time';
  const bars=useMemo(()=>{
    const ids=new Set(codes.map(c=>c.id)),byTask=new Map<string,Entry[]>();
    for(const mark of distinctMarks(entries(study))){
      if(!ids.has(mark.code.id)||mark.clip.end===undefined)continue;
      const id=mark.clip.observationId;
      if(!byTask.has(id))byTask.set(id,[]);
      byTask.get(id)!.push(mark);
    }
    const repeats=repeatedTasks(study.observations);
    const tasks=new Set(rows.map(r=>String(r.observation_id)));
    const result=new Map<string,ReturnType<typeof timelineStack<Entry>>&{name:string;marks:Entry[]}>();
    for(const task of study.observations){
      if(!tasks.has(task.id))continue;
      const stack=timelineStack(byTask.get(task.id)??[],task,codes,byCode,full);
      if(!stack.total)continue;
      const name=[participantLabel(study,task.participantId),conditionTask(task,study),repeatLabel(repeats,task.id)].filter(Boolean).join(' · ');
      result.set(task.id,{...stack,name,marks:[...new Set(stack.segments.flatMap(s=>s.marks))]});
    }
    return result;
  },[study,rows,codes,byCode,full]);
  const displayed=rows.filter(r=>bars.has(String(r.observation_id)));
  const groups=timelineSections(displayed,by,study,participantOrder);
  const axis=timelineScale(bars.values(),normalized);
  const included=[...bars.values()].flatMap(b=>b.marks);
  const used=new Set(included.map(m=>m.code.id));
  const hasGaps=full&&[...bars.values()].some(b=>b.segments.some(s=>!s.marks.length));
  return <section className="qa-panel qx">
    <div className="qa-line">{controls}
      <div className="qa-options" role="group" aria-label="Stack order">
        {orders.map(v=><button key={v} aria-pressed={order===v} onClick={()=>{setOrder(v);dismiss()}}>{v}</button>)}
      </div>
      <div className="qa-options" role="group" aria-label="Time scale">
        {scales.map(v=><button key={v} aria-pressed={scale===v} onClick={()=>setScale(v)}>{v}</button>)}
      </div>
      <label className="qx-control qc-gaps"><input type="checkbox" checked={full}
        onChange={e=>{setRange(e.target.checked?'Full task':'Coded only');dismiss()}}/>Include uncoded</label>
      <span>{taskCount(bars.size)} <Help label="Stacked timeline">Time order keeps clips in sequence. Stripes show simultaneous codes. By code adds up the time for each code, counting overlaps once per code. Include uncoded shows gaps in gray. Seconds uses one scale across all groups. Proportion makes each row total 1.</Help></span>
      <AddFigure figure="stacked" title={title} note={order+' · '+range+' · '+scale+(byCode?' · Overlaps counted once per code':' · Overlaps counted once')} disabled={!bars.size} origins={()=>{
        const source=markOrigins(study,included);
        return {...source,...rowOrigins(displayed,source.clips)};
      }}/>
    </div>
    {!bars.size?<p>{full?'No tasks with a duration.':'No coded intervals. Point marks have no duration.'}</p>:<>
      <div className="qa-key qx-legend">{codes.filter(c=>used.has(c.id)).map(c=><span key={c.id}><i style={{background:c.color}}/>{c.label}</span>)}
        {hasGaps&&<span><i className="qc-uncoded"/>Uncoded</span>}
      </div>
      <div className="qx-aligned qc-bars">
        <div className="qc-row qc-scale"><b>{title}</b><div>{axis.ticks.map(({position,value})=><span key={position} style={{left:position+'%'}}>{normalized?value:seconds(value)}</span>)}</div><b>Total</b></div>
        {groups.map(g=><React.Fragment key={g.key}>
          {by!=='overall'&&<div className="qc-group">{g.label} · {taskCount(g.rows.length)}</div>}
          {g.rows.map(r=>{
            const id=String(r.observation_id);
            const {name,segments,total,marks}=bars.get(id)!;
            return <div className="qc-row" key={id}>
              <button title={'View outcomes & clips · '+name} onClick={()=>show({title:name,items:marks.map(m=>[m]),taskIds:[id]})}>{name}{!!r.stream_version&&<small className="cs-track-name">{String(r.stream_version)}</small>}</button>
              <div className="qc-bar">{segments.map(({start,codes:active,duration,fraction,marks})=>{
                const value=normalized?ratio(fraction):seconds(duration);
                const gap=!active.length,striped=active.length>1;
                const codeName=active.map(c=>c.label).join(' + ')||'Uncoded';
                const time=byCode?'':' · '+timeLabel(start)+'–'+timeLabel(start+duration);
                const label=codeName+time+' · '+seconds(duration)+' · '+ratio(fraction)+' of row';
                const hint=gap?label+(byCode?' · Open first gap in Workspace':' · Open in Workspace'):label;
                const color=active[0]?.color;
                return <button key={byCode?active[0]?.id??'gap':start}
                  className={striped?undefined:gap?'qc-segment qc-uncoded':'qc-segment'}
                  title={hint} aria-label={name+' · '+hint}
                  style={{width:axis.width(duration,total)+'%',backgroundColor:striped?undefined:color,
                    color:color&&relativeLuminance(color)<=.179?'#fff':'#000'}}
                  onClick={()=>gap?open(id,start):show({title:name+' · '+codeName+time,items:marks.map(m=>[m])})}>
                  {striped?active.map(c=><i key={c.id} style={{background:c.color}}/>):
                    <span className={value.length<=5?'qc-short':undefined}>{value}</span>}
                </button>;
              })}</div>
              <strong title={seconds(total)}>{normalized?'1':seconds(total)}</strong>
            </div>;
          })}
        </React.Fragment>)}
      </div>
    </>}
  </section>;
}

import {ClipActions,ClipPreview} from './ClipActions';
import {participantLabel} from './model';
import {conditionTask} from './taskContext';
import {markOrigins} from './reporting';
import {AddFigure} from './AddFigure';
import React,{useState} from 'react';
import {useTimelineLayout} from './useView';
import {bookOf,booksOf,timelineRows,streamKey,layoutKeys,timelineLayouts} from './codeGroups';
import {timeLabel} from './clipEditing';
import {visibleTimes,type TimeFilter} from './compareTimes';
import {sections} from './comparison';
import type {Row,Study} from './model';
import {repeatedTasks,repeatLabel} from './taskRepetitions';
import Help from './Help';
import {recordingDisplayNames,codedIds} from './recordingEvidence';
import {clipRange} from './clipEditing';

type Props={by:string;eligible:Row[];open:(id:string,time?:number,recordings?:string[])=>void;study:Study;tasks:Set<string>;book:string;stream:string};
export function OverlapAnalysis({by,eligible,study,tasks,book,stream,open}:Props){
  const [preview,play]=useState<Study['evidence'][number]>();
  const [mode,setMode]=useTimelineLayout(study.id);
  const [choice,choose]=useState(''),[task,setTask]=useState('');
  const [focused,setFocused]=useState('');
  const [filter,setFilter]=useState<TimeFilter>('all');
  const [hidden,hide]=useState<string[]>([]);
  const [relative,setRelative]=useState(true);
  const layoutOptions=layoutKeys.map(k=><button key={k} aria-pressed={mode===k}
    onClick={()=>{setMode(k);hide([]);setFocused('')}}>{timelineLayouts[k]}</button>);
  const marked=new Set(study.assignments.map(a=>a.codeId));
  const books=booksOf(study.codes.filter(c=>marked.has(c.id)));
  const name=book|| (books.includes(choice)?choice:books[0]);
  const codes=study.codes.filter(c=>bookOf(c)===name&&marked.has(c.id)&&(!stream||streamKey(c)===stream));
  const ids=new Set(codes.map(c=>c.id));
  const used=new Set(study.assignments.filter(a=>ids.has(a.codeId)).map(a=>a.evidenceId));
  const available=new Set(study.evidence.filter(e=>used.has(e.id)).map(e=>e.observationId));
  const cases=study.observations.filter(o=>tasks.has(o.id)&&available.has(o.id));
  const o=cases.find(x=>x.id===task)??cases[0];
  if(!o||!name)return <div className="time-compare">No tasks or active codes in this selection.</div>;
  const repeats=repeatedTasks(study.observations);
  if(by!=='overall'){
    const groups=sections(eligible,[],by,study);
    const taskMap=new Map(study.observations.map(t=>[t.id,t]));
    const longest=Math.max(...eligible.map(r=>Number(r.observed_seconds)));
    const lanesByRun=new Map(eligible.map(r=>{
      const t=taskMap.get(String(r.observation_id))!;
      const lanes=timelineRows(study,codes,study.evidence.filter(e=>e.observationId===t.id),mode,(relative?t.end-t.start:longest)*.005).filter(l=>l.marks.length);
      return [t.id,{lanes,spans:visibleTimes(lanes.flatMap(l=>l.marks),filter)}] as const;
    }));
    const previewTask=preview&&taskMap.get(preview.observationId);
    return <section className="qa-panel qx">
      {preview&&previewTask&&<ClipPreview study={study} task={previewTask} clip={preview} open={open} close={()=>play(undefined)}/>}
      <div className="qa-line"><strong>Aligned timelines</strong><span>{cases.length} runs with marks · {name}</span>
        {!book&&books.length>1&&<select aria-label="Timeline codebook" value={name} onChange={e=>choose(e.target.value)}>{books.map(b=><option key={b}>{b}</option>)}</select>}
        <div className="qa-options" role="group" aria-label="Timeline layout">{layoutOptions}</div>
        <select aria-label="Align timelines by" value={relative?'relative':'seconds'} onChange={e=>setRelative(e.target.value==='relative')}><option value="relative">Task progress</option><option value="seconds">Elapsed seconds</option></select>
        <select aria-label="Time ranges" value={filter} onChange={e=>setFilter(e.target.value as TimeFilter)}><option value="all">All times</option><option value="overlap">Overlap only</option><option value="separate">Non-overlap only</option></select>
        <AddFigure title="Aligned timelines" origins={()=>markOrigins(study,[...lanesByRun.values()].flatMap(r=>r.spans))} note={timelineLayouts[mode]+' · '+(relative?'Task progress':'Elapsed seconds')+' · '+filter+' ranges'}/>
      </div>
      <div className="qa-key qx-legend">{codes.map(c=><span key={c.id}><i style={{background:c.color}}/>{c.label}</span>)}</div>
      <div className="qx-aligned">{groups.map((g,i)=><div key={i}>
        <div className="qx-axis"><strong>{g.label}</strong><span>{[0,.25,.5,.75,1].map(f=><small key={f}>{relative?f*100+'%':+(longest*f).toFixed(2)+'s'}</small>)}</span></div>
        {g.rows.map(r=>{
          const t=taskMap.get(String(r.observation_id))!;
          const rs=study.sessions.find(s=>s.id===t.sessionId)?.recordings??[];
          const len=relative?t.end-t.start:longest;
          const {lanes,spans}=lanesByRun.get(t.id)!;
          return <div key={t.id} className="qx-case"><div>{participantLabel(study,t.participantId)} · {[conditionTask(t,study),repeatLabel(repeats,t.id)].filter(Boolean).join(' · ')} · {+(t.end-t.start).toFixed(2)} s</div>
            {!spans.length?'No matching marks':lanes.map(l=>{
              const ids=new Set(l.marks.map(m=>m.assignmentId));
              return <div className="qx-lane" key={l.key}><span>{l.label}</span><div style={{height:16*l.height+4,width:(t.end-t.start)/len*100+'%'}}>
              {spans.filter(m=>ids.has(m.assignmentId)).map((m,j)=>{
                const sources=codedIds(rs,m.clip);
                const label=m.code.label+' · '+clipRange(m.clip)+' · '+recordingDisplayNames(rs,sources);
                return <button key={j} title={'Play clip · '+label} aria-label={'Play clip · '+label} style={{background:m.code.color,top:m.lane*16+3,left:100*(m.part.start-t.start)/(t.end-t.start)+'%',width:m.part.end===undefined?5:100*(m.part.end-m.part.start)/(t.end-t.start)+'%'}} onClick={()=>play(m.clip)}/>;
              })}</div></div>;
            })}</div>;
        })}</div>)}</div>
    </section>;
  }
  const clips=study.evidence.filter(e=>e.observationId===o.id);
  const length=Math.max(.001,o.end-o.start,...clips.map(e=>(e.end??e.start)-o.start));
  const rows=timelineRows(study,codes,clips,mode,length*.01).filter(r=>r.marks.length);
  const included=rows.filter(r=>!hidden.includes(r.key));
  const parts=visibleTimes(included.flatMap(r=>r.marks),filter);
  const focus=parts.find(m=>m.assignmentId===focused);
  const recordings=study.sessions.find(s=>s.id===o.sessionId)?.recordings??[];
  const sources=focus?codedIds(recordings,focus.clip):[];
  const pct=(t:number)=>100*(t-o.start)/length+'%';
  return <section className="qr-timeline">
    <div className="time-compare"><div className="time-compare-tools">
      {!book&&books.length>1?<select aria-label="Overlap codebook" value={name} onChange={e=>{choose(e.target.value);hide([])}}>
        {books.map(b=><option key={b}>{b}</option>)}</select>:<b>{name}</b>}
      <select aria-label="Overlap task" value={o.id} onChange={e=>{setTask(e.target.value);hide([])}}>
        {cases.map(x=><option key={x.id} value={x.id}>{[participantLabel(study,x.participantId),conditionTask(x,study),repeatLabel(repeats,x.id)].filter(Boolean).join(' · ')}</option>)}
      </select>
      <div role="group" aria-label="Timeline layout">{layoutOptions}</div>
      <div role="group" aria-label="Compare time ranges">
        {([['all','All times'],['overlap','Overlap only'],['separate','Non-overlap only']] as const).map(([id,label])=>
          <button key={id} aria-pressed={filter===id} onClick={()=>setFilter(id)}>{label}</button>)}
      </div>
      <Help label="Code overlap">By type separates time ranges and single points. Overlap shows when at least two different codes occur at the same task time across recordings. Use Clip choices to select the primary mark or an alternative. Time filters only change this chart.</Help>
      <AddFigure origins={()=>markOrigins(study,parts)} title="Timeline" disabled={!parts.length} note={[participantLabel(study,o.participantId),conditionTask(o,study),repeatLabel(repeats,o.id),timelineLayouts[mode],filter+' ranges'].join(' · ')}/>
    </div></div>
    <div className="track-body overlap-chart">
      <div className="track-line">{rows.length?<label><input type="checkbox" checked={included.length===rows.length} ref={el=>{if(el)el.indeterminate=!!included.length&&included.length<rows.length}} onChange={e=>hide(e.target.checked?[]:rows.map(r=>r.key))}/><span data-html2canvas-ignore>Select all</span></label>:<span/>}
        <div className="track-ruler">{[0,.25,.5,.75,1].map(f=><span key={f}>{timeLabel(o.start+length*f)}</span>)}</div></div>
      {rows.map(r=>{
        const code=r.codes[0],members=new Set(r.marks.map(m=>m.assignmentId));
        return <div key={r.key} data-html2canvas-ignore={hidden.includes(r.key)?true:undefined} className="track-line">
          <label className="track-name"><input type="checkbox" checked={!hidden.includes(r.key)} onChange={e=>hide(e.target.checked?hidden.filter(k=>k!==r.key):[...hidden,r.key])}/>
            <span>{r.label}</span></label>
          <div className="track-strip" style={{height:r.height*18+8}}>
            {parts.filter(m=>members.has(m.assignmentId)).map(({assignmentId,lane,part,code})=>{
              const title=code.label+' · '+timeLabel(part.start)+(part.end===undefined?'':'–'+timeLabel(part.end));
              return <button key={assignmentId+'-'+part.start+'-'+part.end} aria-pressed={focused===assignmentId} onClick={()=>setFocused(focused===assignmentId?'':assignmentId)} aria-label={title} title={title} style={{background:code.color,left:pct(part.start),top:lane*18+6,width:part.end===undefined?5:100*(part.end-part.start)/length+'%'}}/>;
            })}
          </div>
        </div>
      })}
      {!rows.length?'No coding for this task and codebook.':!included.length?'Select a row to compare.':!parts.length?(filter==='overlap'?'No overlap between these codes.':'No separate ranges for these codes.'):null}
      {mode!=='code'&&<div className="qa-key">{codes.filter(c=>rows.some(r=>r.marks.some(m=>m.code.id===c.id))).map(c=><span key={c.id}><i style={{background:c.color}}/>{c.label}</span>)}</div>}
      {focus&&<div className="qa-stats"><strong>{focus.code.label}</strong>
        <span>{recordingDisplayNames(recordings,sources)||'Recording unspecified'}</span>
        <ClipActions study={study} task={o} clip={focus.clip} open={open}/>
      </div>}
    </div>
  </section>
}

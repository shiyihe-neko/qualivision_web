import {shortRecording,originalFilename} from './recordingEvidence';
import {progress} from './streamReviews';
import {repeatedTasks} from './taskRepetitions';
import React,{useState} from 'react';
import {ArrowUpRight,ChevronDown,ChevronRight,Pencil,Search} from 'lucide-react';
import {taskLabel,Study,Observation,Session,Participant,Recording} from './model';
import {isShared,isInterview,materialScope} from './scopes';
import {outcomesFor,hasOutcome} from './workspaceData';
import {groupName,conditionName,FileCheck,orderedAttempts,recordingStatus} from './projectTables';
import Help from './Help';
import './projectTables.css';

type Props={
  study:Study; view:string; keys:FileCheck;
  openTrial:(id:string)=>void; editTrial:(o:Observation)=>void;
  editPerson:(p:Participant)=>void; editSession:(s:Session)=>void;
  restore:(r:Recording,file:File)=>void;
};
const seconds=(v:number)=>Number(v.toFixed(2))+' s';
const unique=(values:string[])=>[...new Set(values.filter(Boolean))];
const compare=(a:string,b:string)=>a.localeCompare(b,'en',{numeric:true});
const options=(values:string[])=>unique(values).sort(compare).map(v=><option key={v}>{v}</option>);
const dash=<span className="pt-empty">—</span>;
const info=(label:string,description:string)=><>{label}<Help label={label}>{description}</Help></>;
const cell=(label:string,value:React.ReactNode)=><div><dt>{label}</dt><dd>{value||dash}</dd></div>;

export default function ProjectTable({study,view,keys,openTrial,editTrial,editPerson,editSession,restore}:Props){
  const [query,setQuery]=useState(''),[task,setTask]=useState(''),[condition,setCondition]=useState('');
  const [expanded,expand]=useState('');
  const people=view==='participants',media=view==='media';
  const factor='Condition';
  const byId=new Map(study.participants.map(p=>[p.id,p]));
  const sessions=new Map(study.sessions.map(s=>[s.id,s]));
  const attempts=orderedAttempts(study);
  const taskName=(o:Observation)=>taskLabel(study,o.task);
  const hasTasks=attempts.some(o=>taskName(o)&&taskName(o)!=='Task activity'&&taskName(o)!==conditionName(o.condition));
  const hasOrder=attempts.some(o=>o.order!=null);
  const hasGroups=study.participants.some(p=>groupName(p.group));
  const hasCondition=attempts.some(o=>conditionName(o.condition));
  const byPerson=new Map<string,Observation[]>(),bySession=new Map<string,Observation[]>();
  for(const o of attempts){
    if(!byPerson.has(o.participantId))byPerson.set(o.participantId,[]);
    if(!bySession.has(o.sessionId))bySession.set(o.sessionId,[]);
    byPerson.get(o.participantId)!.push(o);
    bySession.get(o.sessionId)!.push(o);
  }
  const match=(id:string,...extra:string[])=>{
    const p=byId.get(id);
    return [id,p?.name,groupName(p?.group),...(p?.tags??[]),...extra].join(' ').toLowerCase().includes(query.trim().toLowerCase());
  };
  const filter=(o:Observation)=>(!condition||o.condition===condition)&&(!task||o.task===task);
  function row(id:string,person:string,values:React.ReactNode[],more:()=>React.ReactNode,edit:()=>void,open?:()=>void){
    const shown=id===expanded;
    return <React.Fragment key={id}><tr className={shown?'pt-current':''}>
      <td><button className="pt-expand" aria-expanded={shown} onClick={()=>expand(shown?'':id)}>
        {shown?<ChevronDown size={15}/>:<ChevronRight size={15}/>}{people?person:byId.get(person)?.name||person}</button></td>
      {values.map((v,i)=><td key={i}>{v}</td>)}
      <td><div className="pt-actions">
        {open&&<button className="qv-text-button" title="Open in Workspace" onClick={open}>Open <ArrowUpRight size={14}/></button>}
        <button className="qv-icon-button" title="Edit" aria-label={'Edit '+person} onClick={edit}><Pencil size={14}/></button>
      </div></td>
    </tr>{shown&&<tr className="pt-detail"><td colSpan={values.length+2}>{more()}</td></tr>}</React.Fragment>;
  }
  function fileStatus(r:Recording){
    const status=recordingStatus(r,keys),missing=status==='Missing in this browser';
    return <span key={r.id} className={'pt-file'+(missing?' pt-missing':'')}>
      {status}{missing&&<label className="qv-file-link">Restore original<input hidden type="file" accept="audio/*,video/*"
        aria-label={'Restore '+r.label} onChange={e=>{const file=e.target.files?.[0];if(file)restore(r,file);e.target.value=''}}/></label>}
    </span>;
  }
  const headers:React.ReactNode[]=['Participant'];
  const rows:React.ReactNode[]=[];
  if(people){
    const names=study.participants.some(p=>p.name&&p.name!==p.id);
    const sharedInterviews=study.materials?.filter(m=>isInterview(m)&&materialScope(m)==='participant')??[];
    const tags=study.participants.some(p=>p.tags?.length);
    headers.push(...(names?['Display name']:[]),...(hasGroups?[info('Group','A fixed group assigned to the person. Conditions can vary by task.')]:[]),
      ...(hasCondition?[factor]:[]),...(hasTasks?['Tasks']:[]),...(sharedInterviews.length?[info('Interviews','Participant interviews shared across tasks. Each file is counted once.')]:[]),...(tags?['Tags']:[]));
    for(const p of [...study.participants].sort((a,b)=>compare(a.id,b.id))){
      const list=byPerson.get(p.id)??[];
      const conditions=unique(list.map(o=>conditionName(o.condition)));
      if(!match(p.id,...conditions))continue;
      const interviews=sharedInterviews.filter(m=>m.participantId===p.id);
      rows.push(row(p.id,p.id,[...(names?[p.name&&p.name!==p.id?p.name:dash]:[]),...(hasGroups?[groupName(p.group)||dash]:[]),
        ...(hasCondition?[conditions.join(', ')||dash]:[]),...(hasTasks?[unique(list.map(taskName)).join(', ')||dash]:[]),...(sharedInterviews.length?[interviews.length]:[]),...(tags?[p.tags?.join(', ')||dash]:[])],
        ()=><dl>{cell('Participant ID',p.id)}{cell('Sessions',study.sessions.filter(s=>s.participantId===p.id).length.toString())}
          {!!interviews.length&&cell('Interview files',interviews.map(m=>m.label).join(', '))}{cell('Group',groupName(p.group)||'No group assigned')}</dl>,
        ()=>editPerson(p),list.length?()=>openTrial(list[0].id):undefined));
    }
  }else if(media){
    headers.push('Session',info('Length','Total session length. A session can cover several tasks or camera views.'),'Recording',
      info('File status','Saved in this browser means a local copy is present. Missing in this browser means you can reconnect the original file. Linked sources are listed without testing playback.'));
    for(const s of [...study.sessions].sort((a,b)=>compare(a.participantId,b.participantId)||compare(a.label,b.label))){
      const list=bySession.get(s.id)??[];
      if(!match(s.participantId,s.label,...s.recordings.map(r=>r.label))||((task||condition)&&!list.some(filter)))continue;
      rows.push(row(s.id,s.participantId,[s.label,s.duration?seconds(s.duration):dash,
        s.recordings.length?s.recordings.map(r=><div key={r.id} title={originalFilename(r)}>{shortRecording(s.recordings,r.id)}</div>):dash,
        s.recordings.length?s.recordings.map(fileStatus):'No recording'],
        ()=><><dl>{cell('Session ID',s.id)}{cell('Tasks',list.map(taskName).join(', '))}</dl>
          {s.recordings.map(r=><dl key={r.id}>{cell('Recording ID',r.id)}{cell('Original file',originalFilename(r))}
            {s.recordings.length>1&&cell('Time offset (s)',String(r.offset))}{cell('Source length',r.duration?seconds(r.duration):dash)}</dl>)}</>,
        ()=>editSession(s),list.length?()=>openTrial((list.find(filter)??list[0]).id):undefined));
    }
  }else{
    const repeats=repeatedTasks(study.observations);
    const visible=attempts.filter(o=>filter(o)&&match(o.participantId,taskName(o),o.task,o.condition,o.id,o.sessionId));
    const showRepeat=visible.some(o=>repeats.has(o.id));
    headers.push(...(hasCondition?[factor]:[]),...(hasTasks?['Task']:[]),...(hasOrder?[info('Order','When this task took place in the participant’s sequence. A dash means the order was not recorded.')]:[]),
      ...(showRepeat?[info('Attempt','Counts repeats of the same task for the same participant and condition. Order shows where the task fell in the full sequence.')]:[]),
      'Duration',info('Outcomes','Task and recording outcomes only. Shared interviews are listed under Participants.'),
      info('Coding','Progress covers primary codebooks. Compare alternative reviews in Analysis.'));
    for(const o of visible){
      const s=sessions.get(o.sessionId);
      const status=progress(study,o);
      const results=outcomesFor(study,o).filter(r=>!isShared(r.scope)&&hasOutcome(r.value));
      rows.push(row(o.id,o.participantId,[...(hasCondition?[conditionName(o.condition)||dash]:[]),...(hasTasks?[taskName(o)]:[]),...(hasOrder?[o.order??dash]:[]),...(showRepeat?[repeats.get(o.id)??dash]:[]),
        o.end>o.start?seconds(o.end-o.start):dash,results.length,
        o.end>o.start&&status.streams.length?<span className={status.complete?'pt-done':'pt-pending'}>{status.done.length} / {status.streams.length} complete</span>:dash],
        ()=><dl>{cell('Session',s?.label)}{cell('Time in session',o.end>o.start?seconds(o.start)+' – '+seconds(o.end):dash)}
          {cell('Recordings',s?.recordings.map(r=>r.label).join(', '))}{cell('Transcripts',study.materials?.filter(m=>m.sessionId===o.sessionId&&(!m.scopeObservationId||m.scopeObservationId===o.id)&&(m.materialRole==='transcript'||m.recordingId||m.transcriptSessionId)).map(m=>m.label).join(', '))}
          {o.end>o.start&&<>{cell('Complete',status.done.join(', '))}{cell('Pending',status.remaining.join(', '))}</>}
          {cell('Outcomes',results.map(r=>r.label).join(', '))}
          {cell('Observation ID',o.id)}{cell('Session ID',o.sessionId)}</dl>,()=>editTrial(o),()=>openTrial(o.id)));
    }
  }
  const total=people?study.participants.length:media?study.sessions.length:attempts.length;
  return <>
    <div className="pt-tools">
      <label><Search size={15}/><input type="search" aria-label="Search table" placeholder={people?'Find a participant…':media?'Find a participant or file…':'Find a participant or task…'} value={query} onChange={e=>setQuery(e.target.value)}/></label>
      {!people&&hasCondition&&<select aria-label={'Filter by '+factor} value={condition} onChange={e=>setCondition(e.target.value)}><option value="">All conditions</option>{options(attempts.map(o=>conditionName(o.condition)))}</select>}
      {!people&&hasTasks&&<select aria-label="Filter by task" value={task} onChange={e=>setTask(e.target.value)}><option value="">All tasks</option>{unique(attempts.map(o=>o.task)).sort(compare).map(t=><option value={t} key={t}>{taskLabel(study,t)}</option>)}</select>}
      {(query||task||condition)&&<button className="qv-text-button" onClick={()=>{setQuery('');setTask('');setCondition('')}}>Clear</button>}
      <span>{rows.length===total?total:rows.length+' of '+total} {total===1?'row':'rows'}</span>
    </div>
    <div className="pt-scroll"><table>
      <thead><tr>{headers.map((h,i)=><th key={i}>{h}</th>)}<th aria-label="Actions"/></tr></thead>
      <tbody>{rows}</tbody>
    </table>{!rows.length&&<div className="qv-empty">{total?'No matching rows.':'No records yet.'}</div>}</div>
  </>;
}

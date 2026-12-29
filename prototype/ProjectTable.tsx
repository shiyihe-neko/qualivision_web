import {conditionGroups,peopleByCondition,natural} from './conditionGroups';
import {useConditionSections} from './ConditionHeader';
import {conditionTask} from './taskContext';
import {useTaskFiles} from './TaskFiles';
import {matchesTags,participantMaterials} from './materials';
import ParticipantTagFilter from './ParticipantTagFilter';
import {dockSources} from './sourceEvidence';
import {shortRecording,originalFilename,textFileLabel} from './recordingEvidence';
import {repeatedTasks} from './taskRepetitions';
import React,{useState} from 'react';
import {Download,ArrowUpRight,ChevronDown,ChevronRight,Pencil,Search} from 'lucide-react';
import {participantLabels,clock,download,toCsv,taskLabel,Study,Observation,Session,Participant,Recording} from './model';
import {isShared,isInterview,materialScope} from './scopes';
import {outcomesFor,hasOutcome} from './workspaceData';
import {filteredProjectRows,groupName,conditionName,FileCheck,orderedAttempts,recordingStatus} from './projectTables';
import Help from './Help';
import './projectTables.css';

type Props={
  setStudy:React.Dispatch<React.SetStateAction<Study>>;notify:(s:string)=>void;
  filterTags?:string[];setFilterTags?:(tags:string[])=>void;
  condition:string;setCondition:(value:string)=>void;
  actions:React.ReactNode;study:Study; view:string; keys:FileCheck;
  openTrial:(id:string)=>void; editTrial:(o:Observation)=>void;
  editPerson:(p:Participant)=>void; editSession:(s:Session)=>void;
  reupload:(r:Recording,file:File)=>void;
};
const seconds=(v:number)=>Number(v.toFixed(2))+' s';
const unique=(values:string[])=>[...new Set(values.filter(Boolean))];
const dash=<span className="pt-empty">—</span>;
const info=(label:string,description:string)=><>{label}<Help label={label}>{description}</Help></>;
const cell=(label:string,value:React.ReactNode)=>value?<div><dt>{label}</dt><dd>{value}</dd></div>:null;

export default function ProjectTable({condition,setCondition,actions,study,setStudy,notify,filterTags=[],setFilterTags,view,keys,openTrial,editTrial,editPerson,editSession,reupload}:Props){
  const taskFiles=useTaskFiles({study,setStudy,notify});
  const [byOrder,setByOrder]=useState(true);
  const [query,setQuery]=useState(''),[task,setTask]=useState('');
  const [expanded,expand]=useState('');
  const people=view==='participants',media=view==='media';
  const section=useConditionSections(JSON.stringify([condition,task,query,filterTags]));
  const names=participantLabels(study.participants);
  const name=(id:string)=>names.get(id)??id;
  const byId=new Map(study.participants.map(p=>[p.id,p]));
  const sessions=new Map(study.sessions.map(s=>[s.id,s]));
  const taskName=(o:Observation)=>taskLabel(study,o.task);
  const attempts=orderedAttempts(study).sort((a,b)=>natural(name(a.participantId),name(b.participantId))||
    (byOrder?0:natural(taskName(a),taskName(b))||a.trial-b.trial));
  const hasTasks=attempts.some(o=>taskName(o)&&taskName(o)!=='Task activity'&&taskName(o)!==conditionName(o.condition));
  const hasOrder=attempts.some(o=>o.order!=null);
  const hasGroups=study.participants.some(p=>groupName(p.group));
  const bySession=new Map<string,Observation[]>();
  for(const o of attempts){
    if(!bySession.has(o.sessionId))bySession.set(o.sessionId,[]);
    bySession.get(o.sessionId)!.push(o);
  }
  function match(id:string,...extra:string[]){
    const p=byId.get(id);
    return [id,p?.name,groupName(p?.group),...(p?.tags??[]),...extra].join(' ').toLowerCase().includes(query.trim().toLowerCase());
  };
  const taskView=!people&&!media;
  const headers:React.ReactNode[]=['Participant'];
  const groups:{key:string;label:string;rows:React.ReactNode[]}[]=[];
  const matched=new Set<string>();
  const choices=new Map<string,string>();
  function groupRows<T extends {id:string}>(groupsForView:ReturnType<typeof conditionGroups<T>>,
      participantId:(item:T)=>string,render:(item:T,list:Observation[],key:string)=>React.ReactNode){
    const selected=groupsForView.some(g=>(g.key||'none')===condition)?condition:'';
    for(const g of groupsForView){
      const key=g.key||'none';
      choices.set(key,g.label);
      if(selected&&key!==selected)continue;
      const rows:React.ReactNode[]=[];
      for(const {item,tasks} of g.items){
        const id=participantId(item);
        if(!matchesTags(byId.get(id)?.tags,filterTags))continue;
        const list=task?tasks.filter(o=>o.task===task):tasks;
        if(task&&!list.length)continue;
        const session=media?sessions.get(item.id):undefined;
        if(!match(id,g.label,item.id,...list.flatMap(o=>[taskName(o),o.task,o.sessionId]),
          session?.label??'',...session?.recordings.flatMap(r=>[r.label,originalFilename(r),shortRecording(session.recordings,r.id)])??[]))continue;
        matched.add(item.id);
        rows.push(render(item,list,JSON.stringify([key,item.id])));
      }
      if(rows.length)groups.push({key,label:g.label,rows});
    }
  }
  function row(id:string,person:string,values:React.ReactNode[],more:()=>React.ReactNode,edit:()=>void,open?:()=>void){
    const shown=id===expanded;
    return <React.Fragment key={id}><tr className={shown?'pt-current':''}>
      <td><button className="pt-expand" aria-expanded={shown} onClick={()=>expand(shown?'':id)}>
        {shown?<ChevronDown size={15}/>:<ChevronRight size={15}/>}<span title={person}>{name(person)}</span></button></td>
      {values.map((v,i)=><td key={i}>{v}</td>)}
      <td><div className="pt-actions">
        {open&&<button className="qv-text-button" title="Open in Workspace" onClick={open}>Open <ArrowUpRight size={14}/></button>}
        <button className="qv-icon-button" title="Edit" aria-label={'Edit '+name(person)} onClick={edit}><Pencil size={14}/></button>
      </div></td>
    </tr>{shown&&<tr className="pt-detail"><td colSpan={values.length+2}>{more()}</td></tr>}</React.Fragment>;
  }
  function fileStatus(r:Recording){
    const status=recordingStatus(r,keys),missing=status==='Missing in this browser';
    return <span key={r.id} className={'pt-file'+(missing?' pt-missing':'')}>
      <span title={status}>{status==='Saved in this browser'?'Local':missing?'Missing':status==='Sample recording'?'Sample':status}</span>{missing&&<label className="qv-file-link">Re-upload file<input hidden type="file" accept="audio/*,video/*"
        aria-label={'Re-upload '+r.label} onChange={e=>{const file=e.target.files?.[0];if(file)reupload(r,file);e.target.value=''}}/></label>}
    </span>;
  }
  if(people){
    const interviews=study.materials?.filter(m=>isInterview(m)&&materialScope(m)==='participant')??[];
    const tags=study.participants.some(p=>p.tags?.length);
    headers.push(...(hasGroups?['Group']:[]),...(hasTasks?['Tasks']:[]),...(tags?['Tags']:[]));
    groupRows(peopleByCondition(study),p=>p.id,(p,list,key)=>{
      const files=interviews.filter(m=>m.participantId===p.id);
      const count=new Set(list.map(o=>o.sessionId)).size;
      return row(key,p.id,[...(hasGroups?[groupName(p.group)||dash]:[]),
        ...(hasTasks?[unique(list.map(taskName)).join(', ')||dash]:[]),...(tags?[p.tags?.join(', ')||dash]:[])],
        ()=><dl>{cell('Participant ID',p.id)}{count>0&&cell('Sessions',count)}
          {cell('Interviews',files.map(textFileLabel).join(', '))}</dl>,
        ()=>editPerson(p),list.length?()=>openTrial(list[0].id):undefined);
    });
  }else if(media){
    headers.push('Session','Length','Recording',info('File status','Local files are saved in this browser. Re-upload missing files to reconnect them.'));
    const ordered=[...study.sessions].sort((a,b)=>natural(name(a.participantId),name(b.participantId))||natural(a.label,b.label));
    groupRows(conditionGroups(ordered,s=>bySession.get(s.id)??[],attempts),s=>s.participantId,(s,list,key)=>{
      const generated=list.length===1&&s.label===conditionTask(list[0]);
      const title=generated?taskName(list[0]):s.label;
      const statuses=new Set(s.recordings.map(r=>recordingStatus(r,keys)));
      const uniform=statuses.size===1&&!statuses.has('Missing in this browser');
      return row(key,s.participantId,[title,s.duration?<span title={seconds(s.duration)}>{clock(s.duration)}</span>:dash,
        s.recordings.length?s.recordings.map(r=><div key={r.id} title={originalFilename(r)}>{shortRecording(s.recordings,r.id)}</div>):dash,
        uniform?fileStatus(s.recordings[0]):s.recordings.length?s.recordings.map(fileStatus):'No recording'],
        ()=><>{!generated&&!!list.length&&<dl>{cell('Tasks',unique(list.map(taskName)).join(', '))}</dl>}
          {s.recordings.map(r=><dl key={r.id}>{cell('Original file',originalFilename(r))}
            {!!r.offset&&cell('Offset',seconds(r.offset))}{!!r.duration&&r.duration!==s.duration&&cell('Source length',seconds(r.duration))}</dl>)}
          <details><summary>Source IDs</summary><dl>{cell('Session ID',s.id)}{cell('Recording IDs',s.recordings.map(r=>r.id).join(', '))}</dl></details></>,
        ()=>editSession(s),list.length?()=>openTrial(list[0].id):undefined);
    });
  }else{
    const repeats=repeatedTasks(study.observations);
    const files=new Map<string,ReturnType<typeof participantMaterials>>();
    const showRepeat=repeats.size>0;
    headers.push(...(hasTasks?['Task']:[]),...(hasOrder?[info('Order','Position in the participant’s sequence.')]:[]),
      ...(showRepeat?[info('Attempt','Repeats of the same task under the same condition.')]:[]),
      'Recordings','Transcripts',info('Outcomes','Task and recording outcomes only. Shared interviews are listed under Participants.'));
    groupRows(conditionGroups(attempts,o=>[o],attempts),o=>o.participantId,(o,_,key)=>{
      const s=sessions.get(o.sessionId);
      const results=outcomesFor(study,o).filter(r=>!isShared(r.scope)&&hasOutcome(r.value));
      if(!files.has(o.participantId))files.set(o.participantId,participantMaterials(study,o.participantId));
      const scripts=dockSources(files.get(o.participantId)!,o).scripts;
      const recording=s?.recordings.length?<span title={s.recordings.map(r=>shortRecording(s.recordings,r.id)).join(', ')}>{s.recordings.length}</span>:
        s?.duration===0?taskFiles.add(o,true):dash;
      const transcript=scripts.length?<span title={scripts.map(textFileLabel).join(', ')}>{scripts.length}</span>:
        s?.recordings.length===1?taskFiles.add(o,false):dash;
      return row(key,o.participantId,[...(hasTasks?[taskName(o)]:[]),...(hasOrder?[o.order??dash]:[]),...(showRepeat?[repeats.get(o.id)??dash]:[]),
        recording,transcript,taskFiles.outcome(o,results.length)],
        ()=><><dl>
          {o.end>o.start&&cell('Duration',<span title={seconds(o.end-o.start)}>{clock(o.end-o.start)}</span>)}
          {s&&s.label!==conditionTask(o)&&cell('Session',s.label)}
          {o.end>o.start&&(!!o.start||o.end!==s?.duration)&&cell('Time in session',seconds(o.start)+' – '+seconds(o.end))}
          {cell('Outcomes',results.map(r=>r.label).join(', '))}
        </dl><details><summary>Source details</summary><dl>
          {cell('Recordings',s?.recordings.map(originalFilename).join(', '))}{cell('Transcripts',scripts.map(textFileLabel).join(', '))}
          {cell('Participant ID',o.participantId)}{cell('Observation ID',o.id)}{cell('Session ID',o.sessionId)}
        </dl></details></>,()=>editTrial(o),()=>openTrial(o.id));
    });
  }
  const total=people?study.participants.length:media?study.sessions.length:attempts.length;
  const stale=!!condition&&!choices.has(condition);
  React.useEffect(()=>{if(stale)setCondition('')},[stale,setCondition]);
  function exportRows(){
    download(view+'.csv',toCsv(filteredProjectRows(study,view,keys,matched)),'text/csv');
  }
  return <>
    <div className="pt-tools">
      <label><Search size={15}/><input type="search" aria-label="Search table" placeholder={people?'Find a participant…':media?'Find a participant or file…':'Find a participant or task…'} value={query} onChange={e=>setQuery(e.target.value)}/></label>
      {(choices.size>1||condition)&&<select aria-label="Filter by Condition" value={condition} onChange={e=>setCondition(e.target.value)}>
        <option value="">All conditions</option>{[...choices].map(([key,label])=><option key={key} value={key}>{label}</option>)}</select>}
      {!people&&hasTasks&&<select aria-label="Filter by task" value={task} onChange={e=>setTask(e.target.value)}><option value="">All tasks</option>{unique(attempts.map(o=>o.task)).sort(natural).map(t=><option value={t} key={t}>{taskLabel(study,t)}</option>)}</select>}
      {setFilterTags&&<ParticipantTagFilter study={study} selected={filterTags} onChange={setFilterTags}/>}
      {taskView&&hasOrder&&<select aria-label="Sort tasks" value={byOrder?'order':'task'} onChange={e=>setByOrder(e.target.value==='order')}><option value="order">By order</option><option value="task">By task</option></select>}
      {(query||task||condition)&&<button className="qv-text-button" onClick={()=>{setQuery('');setTask('');setCondition('')}}>Clear</button>}
      {matched.size!==total&&<span>{matched.size} of {total}</span>}
      <div className="pt-controls">{actions}
        <button className="qv-button" disabled={!matched.size||(media&&!keys)} onClick={exportRows}><Download size={15}/>Export CSV</button>
      </div>
    </div>
    {taskFiles.dialog}
    <div className="pt-scroll"><table>
      <thead><tr>{headers.map((h,i)=><th key={i}>{h}</th>)}<th aria-label="Actions"/></tr></thead>
      {groups.map(g=>{
        const {header,expanded}=section(g.key,g.label,g.rows.length);
        const titled=choices.size>1||g.key!=='none';
        return <tbody key={g.key}>
          {titled&&<tr><th scope="rowgroup" colSpan={headers.length+1}>{header}</th></tr>}
          {(!titled||expanded)&&g.rows}
        </tbody>;
      })}
    </table>{!groups.length&&<div className="qv-empty">{total?'No matching rows.':'No records yet.'}</div>}</div>
  </>;
}

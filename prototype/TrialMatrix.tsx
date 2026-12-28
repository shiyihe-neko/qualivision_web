import {dockSources} from './sourceEvidence';
import {shortRecording,textFileLabel} from './recordingEvidence';
import {addRecording} from './fileChanges';
import {repeatedTasks,repeatField,taskCount} from './taskRepetitions';
import {groupName} from './projectTables';
import {isShared} from './scopes';
import React,{useState} from 'react';
import { ArrowUpRight, Download } from 'lucide-react';
import { Study, Observation, download, toCsv, uid,participantLabels,taskLabel } from './model';
import {outcomesFor,hasOutcome} from './workspaceData';
import { EditOutcome } from './Outcome';
import { mediaDuration, storeFiles } from './fileStore';
import { recordingTranscriptMaterial } from './recordingTranscripts';
import { participantMaterials } from './materials';

type Props={study:Study;setStudy:React.Dispatch<React.SetStateAction<Study>>;open:(id:string)=>void;ids:string[];notify:(s:string)=>void};
export default function TrialMatrix({study,setStudy,open,ids,notify}:Props){
  const [byOrder,sort]=useState(false),[edit,setEdit]=useState(''),[busy,setBusy]=useState(false);
  const observations=study.observations.filter(o=>ids.includes(o.participantId)).sort((a,b)=>
    a.participantId.localeCompare(b.participantId,'en',{numeric:true})||a.condition.localeCompare(b.condition)||
    (byOrder?(a.order??Infinity)-(b.order??Infinity):0)||a.task.localeCompare(b.task)||a.trial-b.trial);
  const repeats=repeatedTasks(study.observations);
  const showRepeat=observations.some(o=>repeats.has(o.id));
  const groups=new Map(study.participants.map(p=>[p.id,p.group]));
  const showCondition=observations.some(o=>o.condition&&o.condition!=='Unspecified');
  const showOrder=observations.some(o=>o.order!=null);
  const showTask=observations.some(o=>o.task&&o.task!=='Task activity'&&o.task!==o.condition);
  const names=participantLabels(study.participants);
  const showGroup=study.participants.some(p=>p.group&&p.group!=='Ungrouped');
  const all=new Map(ids.map(id=>[id,participantMaterials(study,id)]));
  const rows=observations.map(o=>{
    const session=study.sessions.find(s=>s.id===o.sessionId)!;
    const sources=all.get(o.participantId)!;
    const scripts=dockSources(sources,o).scripts;
    const outcome=outcomesFor(study,o).filter(r=>!isShared(r.scope)&&hasOutcome(r.value)).map(r=>{
      const file=sources.find(s=>s.id===r.value?.materialId)?.label;
      return file&&r.label.endsWith(file)?r.label:[r.label,file||r.value?.colors.join(' ')||r.value?.note].filter(Boolean).join(' · ');
    }).join(' / ');
    const row={participant_id:o.participantId,group:groupName(groups.get(o.participantId)),condition_label:o.conditionLabel||'Condition',condition:o.condition,task:o.task,...repeatField(repeats,o.id),execution_order:o.order??null,observation_id:o.id,
      recording:session.recordings.map(r=>r.label).join(', '),transcript:scripts.map(s=>s.label).join(', '),outcome};
    return {o,row,session,scripts};
  });
  async function attach(o:Observation,file:File,recording:boolean){
    setBusy(true);
    try{
      let copy=structuredClone(study);
      const session=copy.sessions.find(s=>s.id===o.sessionId)!;
      copy.materials??=[];
      if(recording){
        if(session.recordings.length||session.duration!==0)throw Error('Open the workspace to change an existing recording.');
        const duration=await mediaDuration(file),kind=file.type.startsWith('audio/')?'audio':'video';
        if(!duration)throw Error('Unsupported recording or duration.');
        const id=uid('material'),fileKey=uid('file');
        await storeFiles([{key:fileKey,file}]);
        const source={id,label:file.name,path:file.name,src:'',duration,fileKey};
        copy=addRecording(study,o.participantId,o.id,{...source,kind,offset:0});
      }else{
        if(file.size>2*1024*1024)throw Error('Choose a transcript below 2 MB.');
        copy.materials.push({...recordingTranscriptMaterial(copy,session.recordings[0].id,file.name,await file.text(),'uploaded'),label:file.name});
      }
      setStudy(s=>s===study?copy:s);notify('Added '+file.name);
    }catch(e){notify(e instanceof Error?e.message:'Could not add material.')}finally{setBusy(false)}
  }
  const editing=observations.find(o=>o.id===edit);
  return <section className="ba trial-matrix">
    <div className="ba-bar">{showOrder&&<div className="switcher"><button aria-pressed={!byOrder} onClick={()=>sort(false)}>By task</button><button aria-pressed={byOrder} onClick={()=>sort(true)}>By order</button></div>}
    <button className="qv-button" disabled={!rows.length} onClick={()=>download('tasks.csv',toCsv(rows.map(r=>r.row)),'text/csv')}><Download size={14}/>Export {taskCount(rows.length)}</button></div>
    <div className="ba-scroll"><table><thead><tr>{['Participant',...(showGroup?['Group']:[]),...(showCondition?['Condition']:[]),...(showTask?['Task']:[]),...(showOrder?['Order']:[]),...(showRepeat?['Attempt']:[]),'Recording','Transcript','Outcome'].map(t=><th key={t}>{t}</th>)}</tr></thead>
    <tbody>{rows.map(({o,row,session,scripts})=><tr key={o.id}>
      <td><button className="qv-text-button" onClick={()=>open(o.id)}>{names.get(o.participantId)} <ArrowUpRight size={13}/></button></td>
      {showGroup&&<td>{row.group||'—'}</td>}{showCondition&&<td>{o.condition==='Unspecified'?'—':o.condition}</td>}{showTask&&<td>{taskLabel(study,o.task)}</td>}{showOrder&&<td>{o.order??'—'}</td>}{showRepeat&&<td>{repeats.get(o.id)??'—'}</td>}
      <td>{row.recording?<button className="qv-text-button" onClick={()=>open(o.id)}>{session.recordings.map(r=>shortRecording(session.recordings,r.id)).join(', ')}</button>:<label className="qv-file-link">+ Video<input disabled={busy} type="file" accept="audio/*,video/*" hidden onChange={e=>{if(e.target.files?.[0])void attach(o,e.target.files[0],true)}}/></label>}</td>
      <td>{scripts.map(textFileLabel).join(', ')||(session.recordings.length===1?<label className="qv-file-link">+ SRT / VTT<input disabled={busy} type="file" accept=".srt,.vtt" hidden onChange={e=>{if(e.target.files?.[0])void attach(o,e.target.files[0],false)}}/></label>:'—')}</td>
      <td><button className="qv-text-button" onClick={()=>setEdit(o.id)}>{row.outcome||'+ Outcome'}</button></td>
    </tr>)}</tbody></table></div>
    {editing&&<EditOutcome study={study} setStudy={setStudy} o={editing} close={()=>setEdit('')}/>}
  </section>
}

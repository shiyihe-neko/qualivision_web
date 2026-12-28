import React,{useState} from 'react';
import { ArrowUpRight, Download } from 'lucide-react';
import { Study, Observation, download, toCsv, uid } from './model';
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
  const all=new Map(ids.map(id=>[id,participantMaterials(study,id)]));
  const rows=observations.map(o=>{
    const session=study.sessions.find(s=>s.id===o.sessionId)!;
    const sources=all.get(o.participantId)!;
    const scripts=sources.filter(m=>m.sessionId===o.sessionId&&(m.recordingId||m.transcriptSessionId));
    const outcome=outcomesFor(study,o).filter(r=>hasOutcome(r.value)).map(r=>r.label+' · '+(sources.find(s=>s.id===r.value?.materialId)?.label||r.value?.colors.join(' ')||r.value?.note)).join(' / ');
    const row={participant_id:o.participantId,condition:o.condition,task:o.task,attempt:o.trial,execution_order:o.order??null,trial_id:o.id,
      recording:session.recordings.map(r=>r.label).join(', '),transcript:scripts.map(s=>s.label).join(', '),outcome};
    return {o,row,session};
  });
  async function attach(o:Observation,file:File,recording:boolean){
    setBusy(true);
    try{
      const copy=structuredClone(study),session=copy.sessions.find(s=>s.id===o.sessionId)!;
      copy.materials??=[];
      if(recording){
        if(session.recordings.length||session.duration!==0)throw Error('Open the workspace to change an existing recording.');
        const duration=await mediaDuration(file),kind=file.type.startsWith('audio/')?'audio':'video';
        if(!duration)throw Error('Unsupported recording or duration.');
        const id=uid('material'),fileKey=uid('file');
        await storeFiles([{key:fileKey,file}]);
        const source={id,label:file.name,path:file.name,src:'',duration,fileKey};
        session.duration=duration;session.recordings.push({...source,kind,offset:0});
        copy.observations.find(a=>a.id===o.id)!.end=duration;
        copy.materials.push({...source,kind,participantId:o.participantId,sessionId:session.id,role:'primary'});
      }else{
        if(file.size>2*1024*1024)throw Error('Choose a transcript below 2 MB.');
        copy.materials.push({...recordingTranscriptMaterial(copy,session.recordings[0].id,file.name,await file.text(),'uploaded'),label:file.name});
      }
      setStudy(copy);notify('Added '+file.name);
    }catch(e){notify(e instanceof Error?e.message:'Could not add material.')}finally{setBusy(false)}
  }
  const editing=observations.find(o=>o.id===edit);
  return <section className="ba trial-matrix">
    <div className="ba-bar"><div className="switcher"><button aria-pressed={!byOrder} onClick={()=>sort(false)}>By task</button><button aria-pressed={byOrder} onClick={()=>sort(true)}>By order</button></div>
    <button className="qv-button" disabled={!rows.length} onClick={()=>download('trials.csv',toCsv(rows.map(r=>r.row)),'text/csv')}><Download size={14}/>Export {rows.length} {rows.length===1?"trial":"trials"}</button></div>
    <div className="ba-scroll"><table><thead><tr>{['Participant','Condition','Task','Order','Recording','Transcript','Outcome'].map(t=><th key={t}>{t}</th>)}</tr></thead>
    <tbody>{rows.map(({o,row,session})=><tr key={o.id}>
      <td><button className="qv-text-button" onClick={()=>open(o.id)}>{o.participantId} <ArrowUpRight size={13}/></button></td>
      <td>{o.condition}</td><td>{o.task}{o.trial>1?' #'+o.trial:''}</td><td>{o.order??'—'}</td>
      <td>{row.recording?<button className="qv-text-button" onClick={()=>open(o.id)}>{row.recording}</button>:<label className="qv-file-link">+ Recording<input disabled={busy} type="file" accept="audio/*,video/*" hidden onChange={e=>{if(e.target.files?.[0])void attach(o,e.target.files[0],true)}}/></label>}</td>
      <td>{row.transcript||(session.recordings.length===1?<label className="qv-file-link">+ SRT / VTT<input disabled={busy} type="file" accept=".srt,.vtt" hidden onChange={e=>{if(e.target.files?.[0])void attach(o,e.target.files[0],false)}}/></label>:'—')}</td>
      <td><button className="qv-text-button" onClick={()=>setEdit(o.id)}>{row.outcome||'+ Outcome'}</button></td>
    </tr>)}</tbody></table></div>
    {editing&&<EditOutcome study={study} setStudy={setStudy} o={editing} close={()=>setEdit('')}/>}
  </section>
}

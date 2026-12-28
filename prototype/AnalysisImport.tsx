import React,{useState} from 'react';
import {Download,Upload} from 'lucide-react';
import {conditionTitle,download,parseCsv,toCsv,uid,validateDataset,type Study,type Dataset,type Row} from './model';
import {DataTable} from './Resources';
import {orderedAttempts} from './projectTables';
import {repeatedTasks} from './taskRepetitions';

export function AnalysisImport({study,link,templateTasks,templatePeople}:{study:Study;templateTasks:Set<string>;templatePeople:Set<string>;link:(d:Dataset)=>void}){
  const [grain,setGrain]=useState<Dataset['grain']>('observation');
  const [pending,setPending]=useState<Dataset>();
  const [error,setError]=useState('');
  const key=grain==='participant'?'participant_id':'observation_id';
  const repeats=repeatedTasks(study.observations);
  const condition=conditionTitle(study);
  const header=['__proto__','constructor','prototype','participant_id','observation_id','task','trial','score','session'].includes(condition)?'Condition':condition;
  const hasCondition=study.observations.some(t=>t.condition!=='Unspecified');
  const sessions=new Map(study.sessions.map(s=>[s.id,s.label]));
  const rows:Row[]=grain==='participant'?study.participants.filter(p=>templatePeople.has(p.id)).map(p=>({participant_id:p.id,score:null})):orderedAttempts(study).filter(o=>templateTasks.has(o.id)).map(o=>({
    observation_id:o.id,participant_id:o.participantId,...(study.template==='sessions'?{session:sessions.get(o.sessionId)??o.sessionId}:{}),
    ...(hasCondition?{[header]:o.condition}:{}),task:o.task,
    ...(repeats.size?{trial:o.trial}:{}),score:null
  }));
  const check=pending&&validateDataset(study,pending.rows,grain,pending.key);
  async function read(file:File){
    setPending(undefined);setError('');
    try{
      if(file.size>5*1024*1024)throw Error('Choose a CSV smaller than 5 MB.');
      const values=parseCsv(await file.text());
      if(values.length>10000)throw Error('Split the file into tables of up to 10,000 rows.');
      const kind='observation_id' in values[0]?'observation':'participant_id' in values[0]?'participant':grain;
      const id=kind==='observation'?'observation_id':'participant_id';
      setGrain(kind);setPending({name:file.name.replace(/\.csv$/i,''),grain:kind,id:uid('dataset'),rows:values,key:id in values[0]?id:'',importedAt:new Date().toISOString()});
    }catch(e){setError(e instanceof Error?e.message:'Could not read CSV.')}
  }
  return <div className="qa-panel">
    <div className="qa-line"><strong>Connect a spreadsheet</strong>
      <select aria-label="Template rows" value={grain} onChange={e=>{const g=e.target.value as Dataset['grain'];setGrain(g);if(pending)setPending({...pending,grain:g,key:''})}}>
        <option value="observation">One row per task attempt</option><option value="participant">One row per participant</option>
      </select>
      <button className="qv-button" disabled={!rows.length} onClick={()=>download('qualivision-'+grain+'-template.csv',toCsv(rows),'text/csv')}><Download size={14}/>Template · {rows.length} rows</button>
      <label className="qv-button qa-upload"><Upload size={14}/>Import CSV<input type="file" accept=".csv,text/csv" onChange={e=>{const f=e.target.files?.[0];if(f)void read(f);e.target.value=''}}/></label>
    </div>
    <p>Keep {key} to match each row. Fill in score or add your own numeric columns. The template follows your filters. Imported IDs are checked against the whole project.</p>
    {!pending?<DataTable rows={rows.slice(0,3).map(({observation_id,...rest})=>({...rest,score:"Add a value"}))}/>:<>
      <div className="qa-line"><b>{pending.name}</b><label>Match {key} with <select value={pending.key} onChange={e=>setPending({...pending,key:e.target.value})}>
        <option value="">Select ID column</option>{Object.keys(pending.rows[0]).map(k=><option key={k}>{k}</option>)}</select></label>
        <button className="qv-text-button" onClick={()=>setPending(undefined)}>Cancel</button>
        <button className="qv-button qv-primary" disabled={!pending.key||!!check?.duplicates.length||!!check?.unmatched.length} onClick={()=>{link(pending);setPending(undefined)}}>Link data</button></div>
      {pending.key&&check&&<p role="status">{check.matched} / {pending.rows.length} rows matched · {check.duplicates.length} duplicate IDs {check.duplicates.slice(0,3).join(', ')} · {check.unmatched.length} unknown IDs {check.unmatched.slice(0,3).join(', ')}</p>}
      <DataTable rows={pending.rows.slice(0,4)}/>
    </>}
    {error&&<p role="alert">{error}</p>}
  </div>;
}

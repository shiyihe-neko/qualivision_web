import {MeasureColumns} from './MeasureColumns';
import {measureLabel} from './identityRegistry';
import {importMeasureColumns,measureImportPlan,prepareMeasureImport,measureImportTargets,suggestedMeasureTarget} from './measureImport';
import {useMeasureImport} from './useMeasureImport';
import {MeasureUpdatePreview} from './MeasureUpdatePreview';
import Help from './Help';
import {readMeasures} from './projectMeasures';
import {externalMetrics} from './analysisData';
import React,{useState} from 'react';
import {Download,Upload} from 'lucide-react';
import {conditionTitle,download,toCsv,type Study,type Dataset,type Row} from './model';
import {DataTable} from './Resources';
import {orderedAttempts} from './projectTables';
import {repeatedTasks} from './taskRepetitions';

export function AnalysisImport({study,setStudy,notify,linked,analyze,templateTasks,templatePeople}:{analyze:(d:Dataset,key:string)=>void;study:Study;setStudy:React.Dispatch<React.SetStateAction<Study>>;notify:(message:string)=>void;templateTasks:Set<string>;templatePeople:Set<string>;linked:(d:Dataset)=>void}){
  const [grain,setGrain]=useState<Dataset['grain']>(study.observations.length?'observation':'participant');
  const [pending,setPending]=useState<Dataset>();
  const [target,setTarget]=useState('new');
  const [error,setError]=useState('');
  const [filtered,setFiltered]=useState(false);
  const [dragging,setDragging]=useState(false);
  const applyImport=useMeasureImport(study,setStudy,setError);
  const narrowed=grain==='participant'?templatePeople.size<study.participants.length:templateTasks.size<study.observations.length;
  const repeats=repeatedTasks(study.observations);
  const condition=conditionTitle(study);
  const header=['__proto__','constructor','prototype','participant_id','observation_id','task','trial','score','session'].includes(condition)?'Condition':condition;
  const hasCondition=study.observations.some(t=>t.condition!=='Unspecified');
  const sessions=new Map(study.sessions.map(s=>[s.id,s.label]));
  const rows:Row[]=grain==='participant'?study.participants.filter(p=>!filtered||templatePeople.has(p.id)).map(p=>({participant_id:p.id,measure_1:null})):orderedAttempts(study).filter(o=>!filtered||templateTasks.has(o.id)).map(o=>({
    observation_id:o.id,participant_id:o.participantId,...(study.template==='sessions'?{session:sessions.get(o.sessionId)??o.sessionId}:{}),
    ...(hasCondition?{[header]:o.condition}:{}),task:o.task,
    ...(repeats.size?{trial:o.trial}:{}),measure_1:null
  }));
  const preview=pending&&prepareMeasureImport(study,pending,{grain});
  const columns=preview&&importMeasureColumns(study,preview.dataset,target);
  const check=preview?.validation;
  async function read(file:File){
    setPending(undefined);setError('');
    try{
      const table=await readMeasures(file,grain);
      setGrain(table.grain);setPending(table);setTarget(suggestedMeasureTarget(study,table));
    }catch(e){setError(e instanceof Error?e.message:'Could not read CSV.')}
  }
  const grainPicker=<select aria-label="One row per" value={grain} onChange={e=>{
    const g=e.target.value as Dataset['grain'];setTarget('new');
    setGrain(g);
    const col=g==='observation'?'observation_id':'participant_id';
    if(pending)setPending({...pending,grain:g,key:col in pending.rows[0]?col:''});
  }}>
    <option value="observation">One row per task</option><option value="participant">One row per participant</option>
  </select>;
  return <div className="qa-panel qa-import">
    {!pending?<>
      <div className="qa-drop" data-active={dragging} onDragOver={e=>{e.preventDefault();setDragging(true)}}
        onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node|null))setDragging(false)}}
        onDrop={e=>{
          e.preventDefault();setDragging(false);
          if(e.dataTransfer.files.length!==1){setError('Drop one CSV at a time.');return}
          void read(e.dataTransfer.files[0]);
        }}>
        <strong>Upload quantitative data <Help label="CSV format">Include participant_id or observation_id and numeric columns such as score or time. You can also choose the ID column after upload. IDs are matched across the project. Up to 10,000 rows.</Help></strong>
        <span>Add scores, times or other measures for each participant or task.</span>
        <label className="qv-button qv-primary qa-upload"><Upload size={15}/>Choose CSV<input type="file" accept=".csv,text/csv" onChange={e=>{const f=e.target.files?.[0];if(f)void read(f);e.target.value=''}}/></label>
        <small>or drop a CSV here · up to 5 MB</small>
      </div>
      {error&&<p role="alert" className="qv-error">{error}</p>}
      <div className="qa-line qa-template">{grainPicker}
        <button className="qv-text-button" disabled={!rows.length} onClick={()=>download('qualivision-'+grain+'-template.csv',toCsv(rows),'text/csv')}><Download size={14}/>Download template ({rows.length} rows)</button>
        {narrowed&&<label><input type="checkbox" checked={filtered} onChange={e=>setFiltered(e.target.checked)}/> Use current filters</label>}
      </div>
    </>:<>
      <div className="qa-line"><strong>{pending.name}.csv</strong>{grainPicker}<label>{grain==='participant'?'Participant':'Task'} ID <select value={pending.key} onChange={e=>{setPending({...pending,key:e.target.value});setTarget('new')}}>
        <option value="">Select ID column</option>{Object.keys(pending.rows[0]).map(k=><option key={k}>{k}</option>)}</select></label>
        <button className="qv-text-button" onClick={()=>setPending(undefined)}>Cancel</button>
        <button className="qv-button qv-primary" disabled={!preview?.canImport} onClick={async()=>{setError('');try{const plan=measureImportPlan(study,pending,target,{grain});const saved=await applyImport(plan);if(saved){setPending(undefined);linked(saved);notify(target==='new'?'Dataset linked.':'Dataset updated.')}}catch(e){setError((e as Error).message)}}}>{target==='new'?'Link data':'Update dataset'}</button></div>
      <label className="qv-field">Import as<select value={target} onChange={e=>setTarget(e.target.value)}><option value="new">A separate dataset</option>{measureImportTargets(study,preview!.dataset).map(d=><option key={d.id} value={d.id}>Update {d.name}</option>)}</select></label>
      <MeasureUpdatePreview study={study} dataset={preview!.dataset} target={target}/>
      {pending.key&&check&&<div className="ql-meta" role="status">
        <strong>{check.matched} / {pending.rows.length} rows matched</strong>
        {!!check.duplicates.length&&<span>{check.duplicates.length} duplicate IDs · {check.duplicates.slice(0,3).join(', ')}</span>}
        {!!check.unmatched.length&&<span>{check.unmatched.length} unknown IDs · {check.unmatched.slice(0,3).join(', ')}</span>}
        <span>{externalMetrics(columns!).length?externalMetrics(columns!).map(k=>k.slice(9)).join(' · '):'No numeric measures found. Review column roles or add numeric values.'}</span>
      </div>}
      <MeasureColumns study={study} dataset={columns!} save={next=>setPending({...pending,measures:next.measures})} notify={setError}/>
      {error&&<p role="alert" className="qv-error">{error}</p>}
      <DataTable rows={pending.rows.slice(0,4)}/>
    </>}
    {!pending&&study.datasets.length>0&&<div className="ql-meta"><strong>Linked measures</strong><Help label="Linked measures">Select a numeric column to view its summary or compare it with code frequency and transitions. Counts show numeric values across the full CSV.</Help></div>}
    {!pending&&study.datasets.map(d=>{
      const keys=externalMetrics(d);
      return <div key={d.id} className="ql-source"><strong>{d.name} · {d.rows.length} {d.grain==='participant'?'participants':'tasks'}</strong>
        {!keys.length?'No numeric columns':keys.map(k=><button className="qv-button" key={k} onClick={()=>analyze(d,k)}>{measureLabel(d,k.slice(9))} · {d.rows.filter(r=>Number.isFinite(r[k.slice(9)])).length}/{d.rows.length} ↗</button>)}
      </div>;
    })}
  </div>;
}

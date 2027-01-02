import {measureLabel,renameMeasure} from './identityRegistry';
import {requestText} from './dialogs';
import React,{useState} from 'react';
import {useDraftWarning} from './libraryStorage';
import {editDatasetCell} from './datasetEditing';
import type {Dataset,Row,Study} from './model';
import {X} from 'lucide-react';
import {MeasureColumns} from './MeasureColumns';

export default function MeasureTable({study,dataset,setStudy,notify}:{study:Study;dataset:Dataset;setStudy:React.Dispatch<React.SetStateAction<Study>>;notify:(s:string)=>void}){
  const [editing,enable]=useState(false),[page,setPage]=useState(0);
  const [cell,setCell]=useState<{rowKey:string;column:string;before:Row[string]}>();
  const [value,setValue]=useState(''),[kind,setKind]=useState('text'),[reason,setReason]=useState(''),[error,warn]=useState('');
  useDraftWarning(!!cell);
  const columns=[...new Set(dataset.rows.flatMap(Object.keys))],pages=Math.ceil(dataset.rows.length/100);
  const current=Math.min(page,Math.max(0,pages-1));
  function open(row:Row,column:string){
    const before=row[column]??null;
    setCell({rowKey:String(row[dataset.key]),column,before});setValue(before==null?'':String(before));
    setKind(before==null?'missing':typeof before==='string'?'text':typeof before);setReason('');warn('');
  }
  function save(){
    if(!cell)return;
    try{
      const parsed=kind==='missing'?null:kind==='number'?value.trim()?Number(value):null:kind==='boolean'?value==='true':value;
      const next=editDatasetCell(study,dataset.id,cell.rowKey,cell.column,parsed,reason,cell.before);
      setStudy(s=>{if(s!==study){notify('Project changed. Reopen the cell before applying.');return s}return next});
      setCell(undefined);notify('Measure corrected. Linked analyses use the updated value.');
    }catch(e){warn(e instanceof Error?e.message:'Could not update this cell.')}
  }
  return <>
    <div className="pt-toolbar"><span className="pt-note">{editing?'Select a value to correct it or a column name to rename it.':'Values are read-only until you choose Edit table.'}</span>
      <button className="qv-text-button" onClick={()=>enable(!editing)}>{editing?'Done':'Edit table'}</button></div>
    <MeasureColumns study={study} dataset={dataset} notify={notify} save={next=>setStudy(s=>{if(s!==study){notify('The table changed. Review the latest columns before saving.');return s}return {...s,datasets:s.datasets.map(d=>d.id===next.id?next:d)}})}/>
    <div className="qv-table-scroll"><table className="qv-table"><thead><tr>{columns.map(c=><th key={c}>{editing&&c!==dataset.key?<button className="qv-text-button" title="Rename measure" aria-label={'Rename measure '+measureLabel(dataset,c)} onClick={async()=>{
        const name=await requestText('Change the display name. Existing values and analysis links stay connected.',{title:'Rename measure',field:'Name',initial:measureLabel(dataset,c),submit:'Rename'});if(name===null)return;
        try{const next=renameMeasure(study,dataset.id,c,name);setStudy(s=>s===study?next:s);notify('Measure renamed. Analysis references kept.')}catch(e){notify((e as Error).message)}
      }}>{measureLabel(dataset,c)} ✎</button>:measureLabel(dataset,c)}</th>)}</tr></thead><tbody>
      {dataset.rows.slice(current*100,(current+1)*100).map(row=><tr key={String(row[dataset.key])}>{columns.map(column=><td key={column}>{editing&&column!==dataset.key&&Object.hasOwn(row,column)?
        <button className="qv-text-button" aria-label={'Correct '+measureLabel(dataset,column)+' for '+row[dataset.key]} onClick={()=>open(row,column)}>{row[column]==null?'Missing':String(row[column])}</button>:
        row[column]==null?<span className="qv-missing">Missing</span>:String(row[column])}</td>)}</tr>)}
    </tbody></table></div>
    {pages>1&&<div className="pt-toolbar"><button className="qv-text-button" disabled={!current} onClick={()=>setPage(current-1)}>Previous</button><span>{current+1} / {pages} · exports include all rows</span><button className="qv-text-button" disabled={current+1>=pages} onClick={()=>setPage(current+1)}>Next</button></div>}
    {!!dataset.edits?.length&&<details className="qx-method"><summary>Corrections · {dataset.edits.length}</summary>{dataset.edits.slice(-10).reverse().map(edit=><p key={edit.id}>{edit.rowKey} · {edit.column}: {String(edit.before??'Missing')} → {String(edit.after??'Missing')} · {edit.reason}
      <button className="qv-text-button" disabled={!Object.is(dataset.rows.find(r=>String(r[dataset.key])===edit.rowKey)?.[edit.column],edit.after)} onClick={()=>{
        try{setStudy(editDatasetCell(study,dataset.id,edit.rowKey,edit.column,edit.before,'Undo correction: '+edit.reason,edit.after));notify('Correction undone; history retained.')}catch(e){notify((e as Error).message)}
      }}>Undo</button></p>)}</details>}
    {cell&&<div className="qv-modal-backdrop"><section className="qv-modal" role="dialog" aria-modal="true" aria-label="Correct measure">
      <button className="qv-modal-close" aria-label="Cancel correction" onClick={()=>setCell(undefined)}><X size={18}/></button>
      <h2>Correct {measureLabel(dataset,cell.column)}</h2><p>{cell.rowKey} · Previous: {String(cell.before??'Missing')}</p>
      <label className="qv-field">Value type<select value={kind} onChange={e=>{setKind(e.target.value);if(e.target.value==='boolean')setValue('true')}}><option value="text">Text</option><option value="number">Number</option><option value="boolean">True / false</option><option value="missing">Missing</option></select></label>
      {kind!=='missing'&&<label className="qv-field">Corrected value{kind==='boolean'?<select value={value} onChange={e=>setValue(e.target.value)}><option value="true">True</option><option value="false">False</option></select>:<input value={value} onChange={e=>setValue(e.target.value)}/>}</label>}
      <label className="qv-field">Reason<input value={reason} placeholder="Source or reason for the correction" onChange={e=>setReason(e.target.value)}/></label>
      {error&&<p role="alert">{error}</p>}<button className="qv-button qv-primary" disabled={!reason.trim()} onClick={save}>Apply correction</button>
    </section></div>}
  </>;
}

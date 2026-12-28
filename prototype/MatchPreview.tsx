import Help from './Help';
import {placement,roleNames,scopeNames,isShared} from './scopes';
import React,{useState} from 'react';
import {Batch,Source,Slot,axisTitle,checks,unique} from './assignment';
import {applyProposals,propose} from './matching';
import {titles} from './batchSources';
import {Study} from './model';

type Props={study:Study;batch:Batch;model:Source;local:boolean;task:string;
  stored?:Record<string,Slot>;cancel:()=>void;apply:(next:Batch,count:number)=>void};
function describe(s:Slot){
  if(s.purpose==='pending')return titles.pending;
  const a=placement(s);
  const target=isShared(a.scope)?'':s.target.replace(/^task:/,'').replace(/^order:/,'Order ');
  return [scopeNames[a.scope],target,a.recordingTarget,roleNames[a.materialRole],a.submissionName,a.asOutcome&&a.materialRole!=='submission'?'In Outcomes':''].filter(Boolean).join(' · ');
}
export default function MatchPreview({study,batch,model,local,task,stored,cancel,apply}:Props){
  const [byExtension,setByExtension]=useState(false);
  return <div className="ba-preview">
    <div className="ba-bar"><strong>Match files<Help label="Matching method">Matches use the file path and allow participant IDs to vary. With All tasks, unassigned files can also use the same filename in other tasks when the roles agree. Each file keeps its own task. Unique extensions only match within the same task folder.</Help></strong>
      <select aria-label="Match files by" value={byExtension?'extension':'path'} onChange={e=>setByExtension(e.target.value==='extension')}>
        <option value="path">Path &amp; participant ID</option>
        <option value="extension">Also match unique extensions</option>
      </select>
    </div>
    <PreviewList key={String(byExtension)} {...{study,batch,model,local,task,stored,cancel,apply,byExtension}}/>
  </div>;
}
function PreviewList({study,batch,model,local,task,stored,cancel,apply,byExtension}:Props&{byExtension:boolean}){
  const [{changes,skipped}]=useState(()=>propose(batch,model,local,task,stored,byExtension));
  const [selected,setSelected]=useState(()=>new Set(changes.filter(c=>!c.protected).map(c=>c.file.id)));
  const next=applyProposals(batch,changes,selected);
  const before=checks(batch,study),after=checks(next,study);
  const people=unique(changes.filter(c=>selected.has(c.file.id)).map(c=>c.file.participant));
  const affected=changes.filter(c=>selected.has(c.file.id)&&after.errors.has(c.file.id));
  const unassigned=changes.filter(c=>!c.protected&&before.pending.has(c.file.id));
  const across=changes.filter(c=>c.reason==='Same file across tasks');
  const ready=(result:ReturnType<typeof checks>)=>batch.sources.length-new Set([...result.errors.keys(),...result.pending]).size;
  const protectedFiles=changes.filter(c=>c.protected);
  const bulk=changes.length>0&&selected.size===changes.length;
  const who=(s:Source)=>[s.condition,s.participant].filter(Boolean).join(' / ');
  return <>
    <div className="ba-bar"><span>From {stored?'saved assignments':who(model)} → {local?(model.condition||'Unspecified'):'All participants'}{task?' · '+task:''}</span>
    <span>{selected.size} of {changes.length} changes · {people.length} {people.length===1?'participant':'participants'}</span></div>
    <div className="ba-bar ba-path" role="status">
      <strong>{ready(before)} → {ready(after)} of {batch.sources.length} files ready</strong>
      {across.length>0&&<span>Same filenames across tasks · Each file keeps its own task.</span>}
      {unassigned.length>0&&unassigned.length<changes.length&&<button className="qv-text-button" onClick={()=>setSelected(new Set(unassigned.map(c=>c.file.id)))}>Select unassigned only ({unassigned.length})</button>}
    </div>
    {(before.errors.size>0||after.errors.size>0)&&<small>Conflicts in batch · {before.errors.size} → {after.errors.size} files</small>}
    {!!protectedFiles.length&&<label className="ba-confirm">
      <input type="checkbox" checked={protectedFiles.every(c=>selected.has(c.file.id))} onChange={event=>{
        const ids=new Set(selected);
        for(const c of protectedFiles)event.target.checked?ids.add(c.file.id):ids.delete(c.file.id);
        setSelected(ids);
      }}/>Replace existing assignments for {protectedFiles.length} {protectedFiles.length===1?'file':'files'}
    </label>}
    {changes.length>0?<div className="ba-scroll"><table>
      <thead><tr><th><input aria-label="Select all changes" type="checkbox" checked={bulk} ref={node=>{if(node)node.indeterminate=selected.size>0&&!bulk}} onChange={()=>{
        setSelected(bulk?new Set():new Set(changes.map(c=>c.file.id)));
      }}/></th><th>{axisTitle(batch)} / Participant</th><th>File</th><th>Current</th><th>Proposed</th></tr></thead>
      <tbody>{changes.map(({file:f,slot,protected:manual,reason})=><tr key={f.id}>
        <td><input aria-label={'Apply to '+f.path} type="checkbox" checked={selected.has(f.id)} onChange={()=>{
          const ids=new Set(selected);if(ids.has(f.id))ids.delete(f.id);else ids.add(f.id);setSelected(ids);
        }}/></td><td>{who(f)}</td>
        <td>{[f.taskFolder,f.relative].filter(Boolean).join('/')}<Help label={f.path}>{reason}</Help></td>
        <td>{describe(f)}{manual&&<small className="ba-warn">{selected.has(f.id)?'Will replace assignment':'Previously assigned'}</small>}</td>
        <td>{describe(slot)}{selected.has(f.id)&&after.errors.has(f.id)&&<small className="ba-warn">{after.errors.get(f.id)}</small>}</td>
      </tr>)}</tbody></table></div>:<div className="ba-path">{skipped.length?'No changes to apply.':'No other files in this selection.'}</div>}
    {!!skipped.length&&<details><summary>{skipped.length} unchanged {skipped.length===1?'file':'files'}</summary><div className="ba-scroll"><table><tbody>{skipped.map(({file,reason})=><tr key={file.id}><td>{file.path}</td><td>{reason}</td></tr>)}</tbody></table></div></details>}
    {affected.length>0&&<small className="ba-warn">Resolve flagged files before importing.</small>}
    <div className="ba-foot"><button className="qv-button" onClick={cancel}>Cancel</button>
      {protectedFiles.some(c=>selected.has(c.file.id))&&<span className="ba-warn">Includes {protectedFiles.filter(c=>selected.has(c.file.id)).length} previously assigned</span>}
      <button className="qv-button qv-primary" disabled={!selected.size} onClick={()=>apply(next,selected.size)}>Apply to {people.length} {people.length===1?'participant':'participants'}</button></div>
  </>
}

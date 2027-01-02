import React,{useState} from 'react';
import {clock,type Study,type Row} from './model';
import {changedAreas} from './projectHistory';

const value=(v:Row[string]|undefined)=>v===undefined?'Not present':v===null?'Missing':v===''?'Empty text':String(v);
export function VersionContents({selected,current}:{selected:Study;current?:Study}){
  const changed=current?changedAreas(current,selected):[];
  const [table,choose]=useState(()=>selected.datasets.find(d=>JSON.stringify(d.rows)!==JSON.stringify(current?.datasets.find(p=>p.id===d.id)?.rows))?.id??selected.datasets[0]?.id);
  const shown=selected.datasets.find(d=>d.id===table)??selected.datasets[0];
  return <div className="vh-contents">
    <p>{!current?'Selected version contents.':changed.length?'Different from this project: '+changed.join(', '):'The project contents match your current local project.'}</p>
    {!!selected.datasets.length&&<details open={!current||changed.includes('Measures')}><summary>Preview measures · {selected.datasets.length} tables</summary>
      {selected.datasets.length>1&&<label className="vh-table-choice">Table <select aria-label="Version measures table" value={shown?.id} onChange={e=>choose(e.target.value)}>{selected.datasets.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select></label>}
      {(shown?[shown]:[]).map(data=>{
        const prior=current?.datasets.find(d=>d.id===data.id);
        const byKey=new Map(prior?.key===data.key?prior.rows.map(r=>[String(r[prior.key]),r]):[]);
        const columns=[data.key,...new Set(data.rows.flatMap(r=>Object.keys(r)).filter(k=>k!==data.key))].slice(0,8);
        return <section key={data.id}><h4>{data.name} · {data.rows.length} rows</h4><div className="vh-preview-table"><table aria-label={'Version measures · '+data.name}>
          <thead><tr>{columns.map(key=><th key={key} scope="col">{key}</th>)}</tr></thead>
          <tbody>{data.rows.slice(0,12).map((row,i)=><tr key={i}>{columns.map(key=>{
            const before=byKey.get(String(row[data.key]))?.[key],diff=!!current&&before!==row[key];
            return <td key={key}>{value(row[key])}{diff&&key!==data.key&&<small>Current: {value(before)}</small>}</td>;
          })}</tr>)}</tbody>
        </table></div>{(data.rows.length>12||new Set(data.rows.flatMap(r=>Object.keys(r))).size>8)&&<p>Showing the first 12 rows and 8 columns. Restore or download the project to inspect all values.</p>}</section>;
      })}
    </details>}
    <details><summary>Preview coding · {selected.assignments.length} marks</summary>
      <ol>{selected.assignments.slice(0,12).map(a=>{
        const clip=selected.evidence.find(e=>e.id===a.evidenceId)!,code=selected.codes.find(c=>c.id===a.codeId)!;
        return <li key={a.id}>{code.label} · {clip.observationId} · {clock(clip.start)}{clip.end!==undefined?'–'+clock(clip.end):''}
          {a.relation?.kind==='choice'?' · '+(a.relation.rank===0?'Primary':'Alternative'):''}</li>;
      })}</ol>{selected.assignments.length>12&&<p>Showing the first 12 marks. All marks are included when restoring.</p>}
    </details>
    <details><summary>Preview codebook and text</summary>
      <p>{selected.codes.map(c=>c.label+' (v'+c.version+')').join(' · ')}<br/>{selected.revisions.length} codebook revisions · {selected.transcripts.length} transcript passages · {selected.workspaceNotes?.length??0} notes</p>
      {selected.transcripts.slice(0,3).map(t=><blockquote key={t.id}>{clock(t.start)} · {t.text.slice(0,500)}{t.text.length>500?'…':''}</blockquote>)}
      {selected.workspaceNotes?.slice(0,3).map(n=><p key={n.id}>{n.text.slice(0,500)}{n.text.length>500?'…':''}</p>)}
    </details>
  </div>;
}

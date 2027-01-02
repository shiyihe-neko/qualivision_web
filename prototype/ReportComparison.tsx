import React,{useState} from 'react';
import type {Study} from './model';
import type {FrozenReport} from './reportVersions';
import {compareReportVersions} from './reportDiff';
import {showValue,checkReportedValue} from './reportChecks';

export function ReportComparison({study,current,open}:{study:Study;current?:FrozenReport;open:(id:string)=>void}){
  const choices=(study.reportVersions??[]).filter(v=>v.id!==current?.id),[selected,select]=useState('');
  if(!choices.length)return null;
  const baseline=choices.find(v=>v.id===selected)??choices.at(-1)!;
  const rows=compareReportVersions(study,baseline,current);
  return <details className="qr-version-compare"><summary>Compare report versions</summary>
    <div className="qr-row"><label>From<select aria-label="Compare report from" value={baseline.id} onChange={e=>select(e.target.value)}>{choices.map(v=><option key={v.id} value={v.id}>Frozen v{v.number}</option>)}</select></label><span>to {current?'Frozen v'+current.number:'Current draft'} · {rows.filter(r=>r.changes.length).length} changed findings</span></div>
    <small>Read-only comparison. Changes do not rewrite either version or verify an interpretation.</small>
    {rows.map(r=><article className="qr-value-check" key={r.id}><div className="qr-row"><strong>{r.title}</strong><span>{r.changes.join(' · ')||'No recorded change'}</span></div>
      {!!r.changes.length&&<details><summary>Inspect changes</summary><div className="qr-check-pair"><div><small>Before</small><p>{r.before?.interpretation??'No saved text'}</p>{r.before?.values.map(v=><p key={v.id}>{v.label} · {showValue(v.value,v.precision)} {v.unit}<small>{v.basis}</small></p>)}</div><div><small>After</small><p>{r.after?.interpretation??'Not included'}</p>{r.after?.values.map(v=>{const fact=!current?checkReportedValue(study,v).fact:undefined;return <p key={v.id}>{v.label} · Reported {showValue(v.value,v.precision)} {v.unit}<small>{v.basis}</small>{!current&&<small>Current calculation: {showValue(fact?.value??null,v.precision)} {fact?.unit}<br/>{fact?.basis}</small>}</p>})}</div></div>
        {!current&&study.report?.findings.some(f=>f.id===r.id)&&<button className="qv-text-button" onClick={()=>open(r.id)}>Review finding &amp; sources ↗</button>}
      </details>}
    </article>)}
  </details>;
}

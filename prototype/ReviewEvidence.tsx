import React from 'react';
import type {Trace} from './reviewer';
import './reviewRuntime.js';

const fields=[['person','participants'],['task','tasks'],['code','codes'],['pair','transitions']] as const;
export const values=(t:Trace,k:typeof fields[number][0])=>[...new Set(t.rows.map(r=>r[k]).filter(Boolean))].sort();
export function EvidenceList({data,media,finding=false}:{data:Trace;media:Set<number>;finding?:boolean}){
  if(!data.rows.length)return null;
  const filters=fields.map(([field,label])=>({field,label,list:values(data,field)})).filter(f=>f.list.length>1);
  const n=data.rows.length;
  return <details className="qr-trace">
    <summary>{finding?'View evidence':'View chart evidence'} <span>{n}</span></summary>
    <div className="qr-filters">
      {filters.map(({field,label,list})=><select aria-label={'Filter '+label} data-field={field} key={field}>
        <option value="">All {label}</option>{list.map(v=><option key={v} value={v}>{v}</option>)}</select>)}
      <span className="qr-total" aria-live="polite">{n} {n===1?'record':'records'}</span>
      {!!filters.length&&<button type="button" hidden data-clear="">Clear filters</button>}
    </div>
    {data.legacy&&<div className="qr-meta">Older snapshot · Linked clip times come from the current project.</div>}
    {!!data.missing&&<div className="qr-meta">Unavailable links · {data.missing}</div>}
    <div className="qr-results">{data.rows.map((r,i)=><div key={i} className="qr-proof" data-person={r.person} data-task={r.task} data-code={r.code} data-pair={r.pair}>
      <div><b>{[r.person,r.task,r.trial&&'Attempt '+r.trial].filter(Boolean).join(' · ')||r.source}</b>
        <time>{r.range}</time></div>
      <div className="qr-meta">{r.counter&&<em>Counterexample · </em>}{[r.source,r.stream,r.code,r.pair].filter(Boolean).join(' · ')}</div>
      {r.quote&&<blockquote>{r.quote}</blockquote>}
      {r.files.filter(id=>media.has(id)).map(id=><span className="qr-file" data-media={id} key={id}>Media included in download</span>)}
    </div>)}</div>
  </details>;
}

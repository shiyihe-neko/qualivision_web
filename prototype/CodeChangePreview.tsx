import React from 'react';
import {useExperiment} from './experimentContext';
import type {Study,Code} from './model';
import {participantLabel} from './model';
import {WorkspaceJump} from './ClipActions';
import type {codeChangeImpact} from './codeChangeImpact';

export function CodeChangePreview({study,code,impact}:{study:Study;code:Code;impact:ReturnType<typeof codeChangeImpact>}){
  const experiment=useExperiment();
  const jump=React.useContext(WorkspaceJump),{records,analyses,findings}=impact;
  const definition=impact.fields.some(f=>f.field==='Definition');
  const [limit,showMore]=React.useState(8);
  return <details className="ce-impact-preview" onToggle={e=>{if(e.target===e.currentTarget&&e.currentTarget.open)experiment.event('codebook','Inspected difference',code.id)}}><summary>Impact before saving · {findings.length} findings · {analyses.length} items</summary>
    {definition&&<div className="ce-definition-pair"><div><small>Current definition · v{code.version}</small><p>{code.definition||'No definition'}</p></div><div><small>Proposed definition · v{code.version+1}</small><p>{impact.fields.find(f=>f.field==='Definition')!.after||'No definition'}</p></div></div>}
    <p>{definition?'Check the proposed meaning against existing coding. Coding keeps its recorded version.':'References keep the same code identity.'}</p>
    <details><summary>Coded evidence · {records.length} records · {impact.tasks} {impact.tasks===1?'task':'tasks'}</summary>
      {!records.length&&<small>No coded records use this code.</small>}
      {records.slice(0,limit).map(({key,reading,record:r})=><div className="ce-impact-row" key={key}>
        <strong>{participantLabel(study,r.participant)} · {r.task?.task??r.scope}</strong><small>{reading} · {r.source} · {r.range}{r.version!==undefined?' · used v'+r.version:''}</small>
        {(r.quote||r.memo)&&<p>{r.quote||r.memo}</p>}
        {jump&&r.task&&<button type="button" className="qv-text-button" onClick={()=>jump(r.task!.id,r.clip?.start??r.timing?.start??r.task!.start,r.recordingIds)}>Open source ↗</button>}
      </div>)}
      {records.length>limit&&<button type="button" className="qv-text-button" onClick={()=>showMore(n=>n+8)}>Show more evidence</button>}
    </details>
    <details open={!!analyses.length}><summary>Linked analysis &amp; excerpts · {analyses.length}</summary>
      {!analyses.length&&<small>No saved linked analysis or excerpts are affected.</small>}
      {analyses.map(a=><div className="ce-impact-row" key={a.id}><strong>{a.title}</strong><small>{a.snapshot?'Fixed chart · check manually':a.source?'Citation context needs review':a.numeric===false?'Available numeric results unchanged · review coding meaning':a.numeric===true?'Numeric results or included sample change':'Check the saved analysis and coding context'}</small>
        {!!a.changes.length&&<details><summary>Changed values · {a.changes.length}</summary>{a.changes.slice(0,10).map((c,i)=><small key={i}>{c.label}: {c.before??'Missing'} → {c.after??'Missing'} {c.unit}</small>)}</details>}
      </div>)}
    </details>
    <details open={!!findings.length}><summary>Findings to review · {findings.length}</summary>
      {!findings.length&&<small>No linked findings are affected.</small>}
      {findings.map(f=><div className="ce-impact-row" key={f.id}><strong>{f.title||'Untitled finding'}{f.excluded?' · Excluded from report':''}</strong><p>{f.interpretation}</p><small>{f.items.filter(i=>analyses.some(a=>a.id===i.id)).map(i=>analyses.find(a=>a.id===i.id)!.title).join(' · ')}</small></div>)}
    </details>
    {!!impact.frozen&&<small>{impact.frozen} frozen {impact.frozen===1?'report version stays':'report versions stay'} unchanged.</small>}
  </details>;
}

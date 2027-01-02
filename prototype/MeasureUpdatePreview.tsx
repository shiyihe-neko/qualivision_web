import React from 'react';
import {measureUpdateSummary} from './measureImport';
import type {Dataset,Study} from './model';
export function MeasureUpdatePreview({study,dataset,target}:{study:Study;dataset:Dataset;target:string}){
  try{
    const change=measureUpdateSummary(study,dataset,target);
    return change?<div className="ql-meta" role={change.missing.length?'alert':'status'}><span>Update rows · {change.retained} retained · {change.added} added · {change.removed} removed</span>
      {!!change.missing.length&&<span className="qv-error">Keep referenced columns: {change.missing.map(m=>m.label).join(', ')}. Import as a separate table to keep both datasets.</span>}
      {!!change.renamed.length&&<span>Existing column links kept: {change.renamed.map(([from,to])=>from+' → '+to).join(' · ')}</span>}</div>:null;
  }catch(e){return <p role="alert" className="qv-error">{e instanceof Error?e.message:'Choose an import target again.'}</p>}
}

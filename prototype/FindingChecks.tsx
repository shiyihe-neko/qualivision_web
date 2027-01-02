import React,{useState} from 'react';
import type {Finding,Study} from './model';
import {checkReportedValue,factToken,roundedValue,showValue,type ReportedValue} from './reportChecks';
import {linkedItemState} from './claimDependencies';
import {canonicalInput} from './analysisDependencies';
import {ResultTable} from './ResultTable';
import {ReportedNumberForm} from './ReportedNumberForm';

export function FindingChecks({study,finding,setStudy,open,notify}:{study:Study;finding:Finding;setStudy:React.Dispatch<React.SetStateAction<Study>>;open:(id:string,time?:number,ids?:string[])=>void;notify:(s:string)=>void}){
  const [adding,add]=useState(false);
  const items=finding.items.flatMap(r=>study.analysisResults?.find(a=>a.id===r.id)??[]);
  const hasAnalysis=items.some(a=>a.recipe);
  const links=(finding.values??[]).map(v=>({v,...checkReportedValue(study,v)}));
  const sources=items.filter(i=>i.evidence).map(i=>({item:i,...linkedItemState(study,i)}));
  const problems=links.filter(l=>l.state!=='match'||!finding.items.some(r=>r.id===l.v.itemId)).length+sources.filter(s=>s.missing||s.blocked||s.outdated).length;
  function update(v:ReportedValue,remove=false){
    const expected=checkReportedValue(study,v).fact;
    try{setStudy(s=>{
      const f=s.report?.findings.find(f=>f.id===finding.id),old=f?.values?.find(x=>x.id===v.id);
      if(!f||canonicalInput(old)!==canonicalInput(v))throw Error('This linked value changed. Review it again.');
      const current=checkReportedValue(s,v).fact;
      if(!remove&&(!current||current.value===null))throw Error('This value is unavailable.');
      if(!remove&&(!expected||factToken(current!)!==factToken(expected)))throw Error('The analysis changed again. Check its current value.');
      const values=remove?f.values!.filter(x=>x.id!==v.id):f.values!.map(x=>x.id===v.id?{...x,label:current!.label,value:roundedValue(current!.value!,x.precision),unit:current!.unit,basis:current!.basis,context:current!.context}:x);
      return {...s,report:{...s.report!,findings:s.report!.findings.map(x=>x.id===f.id?{...x,values}:x)}};
    })}catch(e){notify((e as Error).message)}
  }
  return <details className="qr-checks"><summary>{hasAnalysis||links.length?'Check numbers & sources':'Check sources'}{problems?` · ${problems} need attention`:links.length?` · ${links.length} linked values`:''}</summary>
    <p>{hasAnalysis||links.length?'Linked numbers are checked against their saved analysis settings. Review the interpretation and what the evidence supports yourself.':'Check the excerpt, source range and coding definition. Review what the evidence supports yourself.'}</p>
    {links.map(({v,state,label,fact})=><article className="qr-value-check" key={v.id}>
      <div className="qr-row"><strong>{v.label}</strong><span>{finding.items.some(r=>r.id===v.itemId)?label:'Source detached'}</span></div>
      <div className="qr-check-pair"><span>Reported <b>{showValue(v.value,v.precision)} {v.unit}</b></span><span>Current <b>{showValue(fact?.value??null,v.precision)} {fact?.unit}</b></span></div>
      <details><summary>Calculation &amp; included data</summary><p>Saved: {v.basis}</p>{fact&&<><p>Current: {fact.basis}</p><ResultTable rows={fact.rows}/></>}<small>Equality uses {v.precision} significant digits. Free text is not parsed or rewritten.</small></details>
      <div className="qr-actions">{state!=='match'&&fact?.value!==null&&fact&&<button className="qv-button" onClick={()=>update(v)}>Update linked value</button>}<button className="qv-text-button" onClick={()=>update(v,true)}>Remove link</button></div>
      {state!=='match'&&<small>Check the number in your interpretation before marking this finding reviewed.</small>}
    </article>)}
    {hasAnalysis&&!links.length&&<small>No numbers linked. Numeric statements in free text need manual checking.</small>}
    {hasAnalysis&&(!adding?<button className="qv-text-button" onClick={()=>add(true)}>＋ Link a reported number</button>:<ReportedNumberForm {...{study,finding,setStudy,notify}} close={()=>add(false)}/>)}
    {!!sources.length&&<details><summary>Evidence references · {sources.length}</summary>{sources.map(s=><div className="qr-value-check" key={s.item.id}>
      <strong>{s.item.title}</strong><small>{s.missing??s.blocked??(s.outdated?'Saved excerpt differs from its source':'Source text and range match')}</small>
      <small>{s.item.evidence?.sourceAnchors?.length?'Saved source version recorded':'Source version not recorded for this older reference'}</small>
      {!!s.item.evidence?.sourceAnchors?.length&&<details><summary>Advanced · source versions</summary>{s.item.evidence.sourceAnchors.map((a,i)=><small key={i}>{a.sourceId} · {a.revision}</small>)}</details>}
      <p>{s.record?.range??s.item.evidence?.range}{s.record?.code&&` · Coding used v${s.record.version}; current definition v${s.record.code.version}`}</p>
      {s.item.evidence?.quote&&<blockquote>Saved: {s.item.evidence.quote}</blockquote>}
      {s.outdated&&s.record?.quote&&<blockquote>Current: {s.record.quote}</blockquote>}
      {s.record?.task&&<button className="qv-text-button" onClick={()=>open(s.record!.task!.id,s.record!.clip?.start??s.record!.timing?.start,s.record!.recordingIds)}>Open source evidence ↗</button>}
    </div>)}</details>}
  </details>;
}

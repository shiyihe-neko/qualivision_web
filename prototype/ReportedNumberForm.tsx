import React,{useState} from 'react';
import type {Finding,Study} from './model';
import {reportFacts,linkReportedValue,factToken,roundedValue,showValue,type ReportedValue} from './reportChecks';
import {useDraftWarning} from './libraryStorage';

export function ReportedNumberForm({study,finding,setStudy,notify,close,sentenceValue,afterLink}:{study:Study;finding:Finding;setStudy:React.Dispatch<React.SetStateAction<Study>>;notify:(s:string)=>void;close:()=>void;sentenceValue?:number;afterLink?:(study:Study,value:ReportedValue)=>Study}){
  const [itemId,pickItem]=useState(''),[key,pickKey]=useState(''),[value,setValue]=useState(sentenceValue===undefined?'':String(sentenceValue)),[precision,setPrecision]=useState(5);
  useDraftWarning(!!key||!!value.trim());
  const items=finding.items.flatMap(r=>study.analysisResults?.find(a=>a.id===r.id)??[]),item=items.find(a=>a.id===itemId)??items.find(a=>a.recipe);
  const result=item&&reportFacts(study,item),fact=result?.facts.find(f=>f.key===key);
  return <form className="qr-link-value" onSubmit={e=>{
    e.preventDefault();if(!item||!fact||value.trim()==='')return;
    try{setStudy(s=>{
      const next=linkReportedValue(s,finding.id,item.id,fact.key,Number(value),precision,factToken(fact));
      return afterLink?afterLink(next,next.report!.findings.find(f=>f.id===finding.id)!.values!.at(-1)!):next;
    });close()}catch(e){notify((e as Error).message)}
  }}>
    <label>Analysis<select aria-label="Number source analysis" value={item?.id??''} onChange={e=>{pickItem(e.target.value);pickKey('')}}><option value="" disabled>Choose an attached analysis</option>{items.filter(a=>a.recipe).map(a=><option key={a.id} value={a.id}>{a.title}</option>)}</select></label>
    <label>Number<select aria-label="Analysis number" value={key} onChange={e=>{pickKey(e.target.value);const f=result?.facts.find(f=>f.key===e.target.value);setValue(sentenceValue!==undefined?String(sentenceValue):f?.value===null||!f?'':String(roundedValue(f.value,precision)))}}><option value="">Choose a value</option>{result?.facts.map(f=><option key={f.key} value={f.key} disabled={f.value===null}>{f.label} · {showValue(f.value,precision)} {f.unit}</option>)}</select></label>
    {!result?.facts.length&&<p>{result?.reason??'Attach a supported analysis first.'}</p>}
    <label>Reported value<input aria-label="Reported value" required type="number" step="any" value={value} onChange={e=>setValue(e.target.value)}/></label>
    <details><summary>Advanced</summary><label>Significant digits<select aria-label="Number precision" value={precision} onChange={e=>setPrecision(Number(e.target.value))}>{[2,3,4,5,6,7,8,9,10].map(n=><option key={n}>{n}</option>)}</select></label></details>
    {fact&&<small>{fact.basis}</small>}
    <div className="qr-actions"><button type="button" className="qv-button" onClick={close}>Cancel</button><button className="qv-button qv-primary" disabled={!fact||fact.value===null||value.trim()===''||!Number.isFinite(Number(value))}>Link value</button></div>
  </form>;
}

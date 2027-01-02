import React,{useState} from 'react';
import type {Material,MaterialAnnotation,Recording,Study} from './model';
import {anchorIsCurrent,sourceReviewCount,confirmRecordingSource,confirmMaterialReference} from './sourceVersions';
import {readerPassages,reanchorExcerpt} from './materialContent';
import './sourceReview.css';

type Props={study:Study;setStudy:React.Dispatch<React.SetStateAction<Study>>;notify:(s:string)=>void};
export function TextSourceReview({study,material,setStudy,notify}:Props&{material:Material}){
  const pending=material.annotations?.filter(a=>!anchorIsCurrent(study,material,a))??[];
  if(!pending.length)return null;
  return <details className="qv-source-review"><summary>{pending.length} source {pending.length===1?'reference needs':'references need'} review</summary>
    <p>Original excerpts and clip links are kept. Choose a passage to relink a reference.</p>
    {pending.map(a=><ReviewExcerpt key={a.id+material.sourceRevision} {...{study,material,setStudy,notify}} annotation={a}/>)}</details>;
}
function ReviewExcerpt({study,material,annotation:a,setStudy,notify}:Props&{material:Material;annotation:MaterialAnnotation}){
  const lines=readerPassages(study,material),matches=a.quote?lines.filter(l=>l.text.includes(a.quote!)):[];
  const [pick,setPick]=useState(matches.length===1?matches[0].id:'');
  const line=lines.find(l=>l.id===pick),old=study.sourceVersions?.find(v=>v.id===a.anchor?.revision);
  const quote=line&&(a.quote&&line.text.includes(a.quote)?a.quote:line.text);
  return <div className="qv-source-reference"><small>Original · {old?.path||material.path}</small><blockquote>{a.anchor?.quote||a.quote||a.text||'File note'}</blockquote>
    <label>Current passage<select aria-label={'Relink reference '+a.id} value={pick} onChange={e=>setPick(e.target.value)}>
      <option value="">Choose a passage…</option>{lines.map((l,i)=><option key={l.id} value={l.id}>{i+1}. {l.text.slice(0,100)}</option>)}</select></label>
    {line&&<blockquote>{quote}</blockquote>}
    <button className="qv-text-button" disabled={!line} onClick={()=>{
      try{const next=reanchorExcerpt(study,material.id,a.id,pick,material.sourceRevision!);
        setStudy(s=>{if(s!==study){notify('Project changed. Review this reference again.');return s}return next});
      }catch(e){notify((e as Error).message)}
    }}>Use this passage</button></div>;
}
export function RecordingSourceReview({study,recording,setStudy,notify}:Props&{recording:Recording}){
  const count=sourceReviewCount(study,recording);
  if(!count)return null;
  return <details className="qv-source-review"><summary>{count} source {count===1?'reference needs':'references need'} review</summary>
    <p>The recording was replaced. Check that the existing clip and transcript timestamps still match.</p>
    <button className="qv-text-button" onClick={()=>{
      try{const next=confirmRecordingSource(study,recording.id,recording.sourceRevision!);
        setStudy(s=>{if(s!==study){notify('Project changed. Review this recording again.');return s}return next});
      }catch(e){notify((e as Error).message)}
    }}>Confirm timestamps match</button></details>;
}
export function FileSourceReview({study,material,setStudy,notify}:Props&{material:Material}){
  const pending=material.annotations?.filter(a=>a.anchor?.review)??[];
  if(material.kind==='text'||!pending.length)return null;
  return <details className="qv-source-review"><summary>{pending.length} source {pending.length===1?'reference needs':'references need'} review</summary>
    {pending.map(a=><div className="qv-source-reference" key={a.id}><blockquote>{a.quote||a.text}</blockquote>
      <button className="qv-text-button" onClick={()=>{
        try{const next=confirmMaterialReference(study,material.id,a.id,material.sourceRevision!);setStudy(s=>s===study?next:s)}catch(e){notify((e as Error).message)}
      }}>Confirm reference applies</button></div>)}</details>;
}

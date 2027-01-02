import React,{useState} from 'react';
import type {Finding,Study} from './model';
import {sentenceSummary,editSentenceCheck,checkSentenceNumber,reviewSentence,type ReportSentence} from './sentenceReview';
import {ReportedNumberForm} from './ReportedNumberForm';
import {showValue} from './reportChecks';
import {useDraftWarning} from './libraryStorage';
import {useAnalysisState} from './analysisContext';

type Props={study:Study;finding:Finding;setStudy:React.Dispatch<React.SetStateAction<Study>>;open:(id:string,time?:number,ids?:string[])=>void;notify:(s:string)=>void};
const numberLabels:Record<string,string>={match:'Matches linked value',manual:'Manually checked',unlinked:'Choose a check',missing:'Linked result unavailable',threshold:'Check this threshold manually',text:'Sentence number or unit differs',value:'Analysis value changed',scope:'Calculation basis changed'};
function SentenceRow({study,finding,setStudy,open,notify,sentence,index}:{sentence:ReturnType<typeof sentenceSummary>['sentences'][number];index:number}&Props){
  const [expanded,expand]=useAnalysisState('report.sentence:'+finding.id+':'+sentence.key,false);
  const [sourcesExpanded,expandSources]=useAnalysisState('report.sentenceSources:'+finding.id+':'+sentence.key,false);
  const [linking,setLinking]=useState<number>(),[manual,setManual]=useState<number>(),[note,setNote]=useState(''),[quoteEditing,editQuote]=useState(false),[quoteNote,setQuoteNote]=useState('');
  useDraftWarning(manual!==undefined&&!!note.trim()||quoteEditing&&quoteNote!==(sentence.check?.quoteNote??''));
  const {check}=sentence,items=finding.items.flatMap(ref=>{const item=study.analysisResults?.find(a=>a.id===ref.id);return item?[{ref,item}]:[]});
  function change(edit:Parameters<typeof editSentenceCheck>[3]){try{setStudy(s=>editSentenceCheck(s,finding.id,sentence.anchor,edit))}catch(e){notify((e as Error).message)}}
  function chooseValue(number:ReportSentence['numbers'][number],valueId:string){
    try{setStudy(s=>{
      const next=checkSentenceNumber(s,finding.id,sentence,number,{valueId});
      const value=next.report!.findings.find(f=>f.id===finding.id)!.values?.find(v=>v.id===valueId);
      return value?editSentenceCheck(next,finding.id,sentence.anchor,c=>({...c,contextOnly:false,sourceIds:[...new Set([...c.sourceIds,value.itemId])]})):next;
    })}catch(e){notify((e as Error).message)}
  }
  return <details className="qr-sentence" open={expanded} onToggle={e=>expand(e.currentTarget.open)}><summary><span>Sentence {index+1}</span><strong>{sentence.label}</strong></summary>
    <p className="qr-sentence-text">{sentence.anchor.text}</p>
    {!!sentence.numbers.length&&<div className="qr-sentence-numbers"><strong>Numbers</strong>{sentence.numbers.map(({number:n,decision,value,linked,state})=><div className="qr-sentence-number" key={n.start}>
      <div className="qr-row"><b>{n.text}{n.unit}</b><small>{numberLabels[state]??'Check required'}</small></div>
      {value&&<small>Linked: {showValue(value.value,value.precision)} {value.unit} · Current: {showValue(linked?.fact?.value??null,value.precision)} {linked?.fact?.unit}</small>}
      {decision?.manual&&<small>{decision.manual}</small>}
      {n.threshold&&<small>This compares a threshold, rather than an exact value.</small>}
      <select aria-label={'Check number '+n.text+' in sentence '+(index+1)} value={manual===n.start?'manual':linking===n.start?'new':decision?.manual?'manual':decision?.valueId??''} onChange={e=>{
        const choice=e.target.value;setLinking(undefined);setManual(undefined);setNote('');
        if(choice==='new'){setLinking(n.start);return}
        if(choice==='manual'){setManual(n.start);setNote(decision?.manual??'');return}
        if(choice)chooseValue(n,choice);else change(c=>({...c,numbers:c.numbers.filter(d=>d.start!==n.start)}));
      }}><option value="">Choose a check</option>{!n.threshold&&(finding.values??[]).map(v=><option key={v.id} value={v.id}>{v.value} {v.unit} · {v.label}</option>)}{decision?.valueId&&!finding.values?.some(v=>v.id===decision.valueId)&&<option value={decision.valueId}>Unavailable linked value</option>}
        {!n.threshold&&items.some(i=>i.item.recipe)&&<option value="new">Link to analysis…</option>}<option value="manual">Check manually / contextual number…</option>
      </select>
      {linking===n.start&&<ReportedNumberForm {...{study,finding,setStudy,notify}} sentenceValue={n.value} close={()=>setLinking(undefined)} afterLink={(s,v)=>{
        const next=checkSentenceNumber(s,finding.id,sentence,n,{valueId:v.id});return editSentenceCheck(next,finding.id,sentence.anchor,c=>({...c,contextOnly:false,sourceIds:[...new Set([...c.sourceIds,v.itemId])]}));
      }}/>}
      {manual===n.start&&<div className="qr-manual-note"><label>Check note<input aria-label={'Manual check note for '+n.text} placeholder="What did you check, or why is this contextual?" value={note} onChange={e=>setNote(e.target.value)}/></label><div className="qr-actions"><button className="qv-button" onClick={()=>{setManual(undefined);setNote('')}}>Cancel</button><button className="qv-button" disabled={!note.trim()} onClick={()=>{try{setStudy(s=>checkSentenceNumber(s,finding.id,sentence,n,{manual:note.trim()}));setManual(undefined);setNote('')}catch(e){notify((e as Error).message)}}}>Save check note</button></div></div>}
    </div>)}</div>}
    <details className="qr-sentence-sources" open={sourcesExpanded} onToggle={e=>expandSources(e.currentTarget.open)}><summary>Sources · {check?.sourceIds.length??0} linked{!sentence.sourceReady?' · Check required':''}</summary>
      <small>Choose what supports or challenges this sentence. Source validity does not establish that the interpretation is correct.</small>
      {items.map(({ref,item})=>{
        const selected=check?.sourceIds.includes(item.id),source=sentence.sources.find(s=>s.id===item.id),record=source?.state?.record;
        return <div className="qr-sentence-source" key={item.id}><label><input type="checkbox" checked={!!selected} onChange={e=>change(c=>({...c,contextOnly:false,sourceIds:e.target.checked?[...new Set([...c.sourceIds,item.id])]:c.sourceIds.filter(id=>id!==item.id)}))}/>{item.title}{ref.counter?' · Counterexample':''}</label>
          {selected&&<><small>{source?.state?.missing??source?.state?.blocked??(source?.state?.outdated?'Saved excerpt changed; update linked evidence below':item.evidence?'Source range/version available':item.recipe?'Linked analysis; inspect its calculation basis':'Fixed snapshot · manual inspection')}{record?.code?` · coding used v${record.version}; current definition v${record.code.version}`:''}</small>
            {item.evidence?.quote&&<blockquote>{item.evidence.quote}</blockquote>}
            {record?.task&&<button className="qv-text-button" onClick={()=>open(record.task!.id,record.clip?.start??record.timing?.start,record.recordingIds)}>Open source evidence ↗</button>}
          </>}
        </div>;
      })}
      {sentence.sources.filter(s=>!s.item).map(s=><div key={s.id}><small>Linked source unavailable</small><button className="qv-text-button" onClick={()=>change(c=>({...c,sourceIds:c.sourceIds.filter(id=>id!==s.id)}))}>Remove unavailable link</button></div>)}
      <label><input type="checkbox" checked={check?.contextOnly===true} onChange={e=>change(c=>({...c,contextOnly:e.target.checked,sourceIds:e.target.checked?[]:c.sourceIds}))}/> Context only · no evidence claim in this sentence</label>
    </details>
    {!!sentence.quotes.length&&<div className="qr-sentence-quotes"><strong>Direct quotes</strong>{sentence.quotes.map((q,i)=><blockquote key={i}>{q}</blockquote>)}<small>{sentence.quoteMatches?'Quoted wording found in the selected saved excerpts.':'Quoted wording not found in the selected excerpts. Inspect the source or record a manual check.'}</small>
      {check?.quoteNote&&<small>Manual quote check: {check.quoteNote}</small>}
      {!quoteEditing?<button className="qv-text-button" onClick={()=>{editQuote(true);setQuoteNote(check?.quoteNote??'')}}>Record manual quote check</button>:<div className="qr-manual-note"><label>Quote check note<input aria-label="Manual quote check note" value={quoteNote} onChange={e=>setQuoteNote(e.target.value)}/></label><div className="qr-actions"><button className="qv-button" onClick={()=>editQuote(false)}>Cancel</button><button className="qv-button" disabled={!quoteNote.trim()} onClick={()=>{change(c=>({...c,quoteNote:quoteNote.trim()}));editQuote(false)}}>Save quote check</button></div></div>}
    </div>}
    <button className="qv-button" disabled={!sentence.ready||sentence.reviewed||linking!==undefined||manual!==undefined||quoteEditing} onClick={()=>{try{setStudy(s=>reviewSentence(s,finding.id,sentence,sentence.inputs))}catch(e){notify((e as Error).message)}}}>Mark sentence reviewed</button>
    {!sentence.ready&&<small>Check each number and choose sources, or explicitly identify contextual text.</small>}
  </details>;
}
export function SentenceChecks(props:Props){
  const {study,finding,setStudy}=props,summary=sentenceSummary(study,finding),[limit,showMore]=useState(12);
  const [expanded,expand]=useAnalysisState('report.sentences:'+finding.id,false);
  return <details className="qr-checks qr-sentences" open={expanded} onToggle={e=>expand(e.currentTarget.open)}><summary>Check sentence by sentence{summary.enabled?` · ${summary.pending} to review`:''}</summary>
    <p>Check numbers and source links, then decide whether each sentence is supported. Interpretations are reviewed by you.</p>
    {!summary.enabled?<><small>Earlier findings keep their existing review. Starting sentence checks requires reviewing the current sentences before a new finding review or freeze.</small><button className="qv-button" onClick={()=>setStudy(s=>({...s,report:{...s.report!,findings:s.report!.findings.map(f=>f.id===finding.id?{...f,sentenceChecks:f.sentenceChecks??[]}:f)}}))}>Start sentence checks</button></>:<>
      {!summary.sentences.length&&<small>Write an interpretation to check.</small>}
      {summary.sentences.slice(0,limit).map((sentence,index)=><SentenceRow key={sentence.key} {...props} {...{sentence,index}}/>)}
      {summary.sentences.length>limit&&<button className="qv-text-button" onClick={()=>showMore(n=>n+12)}>Show more sentences</button>}
      {!!summary.earlier.length&&<details><summary>Advanced · {summary.earlier.length} checks from earlier wording</summary><small>Kept for project history. They do not approve the current wording.</small>{summary.earlier.map(c=><blockquote key={c.id}>{c.anchor.text}</blockquote>)}</details>}
    </>}
  </details>;
}

import type {Finding,Study} from './model';
import {canonicalInput,inputToken} from './analysisDependencies';
import {linkedItemState} from './claimDependencies';
import {checkReportedValue,roundedValue} from './reportChecks';

export type SentenceAnchor={text:string;occurrence:number;context?:string};
export type SentenceNumber={start:number;end:number;text:string;value:number;unit:string;threshold:boolean};
export type NumberCheck={start:number;end:number;text:string;valueId?:string;manual?:string};
export type SentenceCheck={id:string;anchor:SentenceAnchor;numbers:NumberCheck[];sourceIds:string[];contextOnly?:boolean;quoteNote?:string;review?:{at:string;actor:'local';inputs:string}};
export type ReportSentence={anchor:SentenceAnchor;key:string;numbers:SentenceNumber[];quotes:string[]};
export const sentenceKey=(a:SentenceAnchor)=>canonicalInput(a);

// Punctuation-based navigation, not an NLP assertion or evidence verifier.
// Decimal points, scientific notation, initials and common abbreviations stay
// inside the sentence. Repeated wording has a conservative document anchor.
export function reportSentences(text:string):ReportSentence[]{
  const parts:string[]=[];let start=0;
  const emit=(end:number)=>{const part=text.slice(start,end).trim();if(part)parts.push(part);start=end};
  for(let i=0;i<text.length;i++){
    const c=text[i];if(c==='\n'){emit(i+1);continue}
    if(!'.!?。！？'.includes(c))continue;
    if(c==='.'&&(/\d/.test(text[i-1]??'')&&/\d/.test(text[i+1]??'')||/(?:\b(?:e\.g|i\.e|Dr|Mr|Ms|Mrs|Prof|vs|Fig|No)|et al|\b[A-Z])\.$/.test(text.slice(start,i+1))))continue;
    let end=i+1;while(/[.!?。！？”’"」』)\]]/.test(text[end]??'')&&end<text.length)end++;
    if(!'。！？'.includes(c)&&end<text.length&&!/\s/.test(text[end]))continue;
    emit(end);i=end-1;
  }
  emit(text.length);
  const totals=new Map<string,number>(),seen=new Map<string,number>();for(const p of parts)totals.set(p,(totals.get(p)??0)+1);
  return parts.map(text=>{
    const occurrence=seen.get(text)??0;seen.set(text,occurrence+1);
    const anchor={text,occurrence,...(totals.get(text)!>1?{context:inputToken(parts)}:{})};
    const numbers:SentenceNumber[]=[];
    for(const match of text.matchAll(/[+−-]?(?:(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|\.\d+)(?:[eE][+−-]?\d+)?/g)){
      const token=match[0],index=match.index!;if(!token||/[A-Za-z0-9_#]/.test(text[index-1]??'')||/[A-Za-z0-9_]/.test(text[index+token.length]??''))continue;
      const value=Number(token.replaceAll(',','').replaceAll('−','-'));if(!Number.isFinite(value))continue;
      numbers.push({start:index,end:index+token.length,text:token,value,unit:/^\s*[%％]/.test(text.slice(index+token.length))?'%':'',threshold:/[<>≤≥]\s*$/.test(text.slice(0,index))});
    }
    const quotes=[...text.matchAll(/“([^”]+)”|"([^"\n]+)"|「([^」]+)」/g)].map(m=>m[1]??m[2]??m[3]);
    return {anchor,key:sentenceKey(anchor),numbers,quotes};
  });
}
export function sentenceStatus(study:Study,finding:Finding,sentence:ReportSentence){
  const check=finding.sentenceChecks?.find(c=>sentenceKey(c.anchor)===sentence.key);
  const numbers=sentence.numbers.map(n=>{
    const decision=check?.numbers.find(d=>d.start===n.start&&d.end===n.end&&d.text===n.text);
    const value=decision?.valueId?finding.values?.find(v=>v.id===decision.valueId):undefined;
    const linked=value&&checkReportedValue(study,value),attached=!!value&&finding.items.some(i=>i.id===value.itemId);
    const equal=!!value&&roundedValue(n.value,value.precision)===roundedValue(value.value,value.precision)&&(!n.unit||n.unit===value.unit);
    const state=decision?.manual?.trim()?'manual':!decision?'unlinked':!value||!attached?'missing':n.threshold?'threshold':!equal?'text':linked?.state!=='match'?linked?.state??'missing':'match';
    return {number:n,decision,value,linked,state};
  });
  const sources=(check?.sourceIds??[]).map(id=>{
    const ref=finding.items.find(r=>r.id===id),item=ref&&study.analysisResults?.find(a=>a.id===id),state=item&&linkedItemState(study,item);
    return {id,item,state,ref,ready:!!item&&!!state&&!state.missing&&!state.blocked&&!state.outdated};
  });
  const clean=(s:string)=>s.replace(/\s+/g,' ').trim();
  const quoteMatches=sentence.quotes.every(q=>sources.some(s=>s.item?.evidence?.quote&&clean(s.item.evidence.quote).includes(clean(q))));
  const sourceReady=!!check&&(sources.length>0?sources.every(s=>s.ready):check.contextOnly===true);
  const quotesReady=quoteMatches||!!check?.quoteNote?.trim();
  const ready=!!check&&numbers.every(n=>n.state==='match'||n.state==='manual')&&sourceReady&&quotesReady;
  const inputs=inputToken([sentence.anchor,check&&{numbers:check.numbers,sourceIds:check.sourceIds,contextOnly:check.contextOnly,quoteNote:check.quoteNote},
    numbers.map(n=>[n.state,n.value,n.linked?.fact&&[n.linked.fact.value,n.linked.fact.unit,n.linked.fact.basis,n.linked.fact.context]]),sources.map(s=>[s.id,s.ref,s.state?.input,s.ready,s.item?.evidence])]);
  const reviewed=ready&&check?.review?.inputs===inputs;
  return {check,numbers,sources,quoteMatches,quotesReady,sourceReady,ready,reviewed,inputs,label:reviewed?'Reviewed':check?.review?'Needs review':'Not reviewed'};
}
export function sentenceSummary(study:Study,finding:Finding){
  const sentences=reportSentences(finding.interpretation).map(s=>({...s,...sentenceStatus(study,finding,s)}));
  const keys=new Set(sentences.map(s=>s.key)),earlier=(finding.sentenceChecks??[]).filter(c=>!keys.has(sentenceKey(c.anchor)));
  return {enabled:finding.sentenceChecks!==undefined,sentences,earlier,pending:sentences.filter(s=>!s.reviewed).length};
}
export function editSentenceCheck(study:Study,findingId:string,anchor:SentenceAnchor,edit:(c:SentenceCheck)=>SentenceCheck):Study{
  const f=study.report?.findings.find(f=>f.id===findingId);
  if(!f||!reportSentences(f.interpretation).some(s=>s.key===sentenceKey(anchor)))throw Error('This sentence changed. Check its current wording.');
  const existing=f.sentenceChecks?.find(c=>sentenceKey(c.anchor)===sentenceKey(anchor));
  // Independent clients checking the same wording create the same record ID.
  // A divergent first edit is then a conflict, not two competing approvals.
  const value=edit(existing??{id:'sentence:'+inputToken([findingId,anchor]),anchor,numbers:[],sourceIds:[]});
  if(sentenceKey(value.anchor)!==sentenceKey(anchor)||existing&&value.id!==existing.id)throw Error('Keep the sentence identity.');
  const checks=existing?f.sentenceChecks!.map(c=>c.id===existing.id?value:c):[...f.sentenceChecks??[],value];
  if(!validSentenceChecks(checks))throw Error('Check the sentence links.');
  return {...study,report:{...study.report!,findings:study.report!.findings.map(x=>x.id===f.id?{...f,sentenceChecks:checks}:x)}};
}
export function checkSentenceNumber(study:Study,findingId:string,sentence:Pick<ReportSentence,'key'|'anchor'>,number:SentenceNumber,decision:{valueId:string}|{manual:string}):Study{
  const actual=reportSentences(study.report?.findings.find(f=>f.id===findingId)?.interpretation??'').find(s=>s.key===sentence.key)?.numbers.find(n=>n.start===number.start&&n.end===number.end&&n.text===number.text);
  if(!actual)throw Error('This number changed. Check the current sentence.');
  if('manual'in decision&&!decision.manual.trim())throw Error('Add a short note for the manual number check.');
  return editSentenceCheck(study,findingId,sentence.anchor,c=>({...c,numbers:[...c.numbers.filter(n=>n.start!==number.start),{start:number.start,end:number.end,text:number.text,...decision}]}));
}
export function reviewSentence(study:Study,findingId:string,sentence:Pick<ReportSentence,'key'|'anchor'>,expected:string):Study{
  const f=study.report?.findings.find(f=>f.id===findingId);if(!f)throw Error('This finding is unavailable.');
  const current=reportSentences(f.interpretation).find(s=>s.key===sentence.key);if(!current)throw Error('This sentence changed. Check its current wording.');
  const state=sentenceStatus(study,f,current);
  if(state.inputs!==expected)throw Error('The sentence or its sources changed. Check again.');
  if(!state.ready)throw Error('Check each number, source and direct quote before reviewing this sentence.');
  return editSentenceCheck(study,findingId,sentence.anchor,c=>({...c,review:{at:new Date().toISOString(),actor:'local',inputs:state.inputs}}));
}
export function validSentenceChecks(value:SentenceCheck[]|undefined):boolean{
  if(value===undefined)return true;
  const strings=(v:unknown):v is string=>typeof v==='string';
  return Array.isArray(value)&&new Set(value.map(c=>c?.id)).size===value.length&&new Set(value.map(c=>c?.anchor&&sentenceKey(c.anchor))).size===value.length&&value.every(c=>c&&strings(c.id)&&!!c.id&&c.anchor&&strings(c.anchor.text)&&!!c.anchor.text.trim()&&Number.isInteger(c.anchor.occurrence)&&c.anchor.occurrence>=0&&(c.anchor.context===undefined||strings(c.anchor.context))&&
    Array.isArray(c.numbers)&&new Set(c.numbers.map(n=>n?.start)).size===c.numbers.length&&c.numbers.every(n=>n&&Number.isInteger(n.start)&&Number.isInteger(n.end)&&n.start>=0&&n.end>n.start&&strings(n.text)&&c.anchor.text.slice(n.start,n.end)===n.text&&(n.valueId!==undefined?strings(n.valueId)&&!!n.valueId&&n.manual===undefined:strings(n.manual)&&!!n.manual.trim()))&&
    Array.isArray(c.sourceIds)&&c.sourceIds.every(strings)&&new Set(c.sourceIds).size===c.sourceIds.length&&(c.contextOnly===undefined||typeof c.contextOnly==='boolean')&&!(c.contextOnly&&c.sourceIds.length)&&(c.quoteNote===undefined||strings(c.quoteNote))&&
    (c.review===undefined||c.review&&c.review.actor==='local'&&strings(c.review.inputs)&&strings(c.review.at)&&Number.isFinite(Date.parse(c.review.at))));
}

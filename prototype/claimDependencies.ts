import type {AnalysisResult,Finding,Study} from './model';
import {analysisDependencies,canonicalInput,inputToken} from './analysisDependencies';
import {sourcesAvailable} from './reportRecipe';
import {collectEvidence,type RecordItem} from './sourceEvidence';
import {evidenceResult} from './reporting';
import {sourceCues} from './sourceVersions';
import {checkReportedValue} from './reportChecks';
import {sentenceSummary} from './sentenceReview';
import {inspectionStatus,inspectionRecordItem} from './evidenceInspection';

export type ItemDependency={id:string;values:string;meaning:string};
export type FindingReview={version:1;at:string;actor:'local';text:string;items:ItemDependency[]};
export type FindingInputs={text:string;items:ItemDependency[]};
type ItemState={input:ItemDependency;missing?:string;blocked?:string;outdated?:boolean;record?:RecordItem};
// Explicit links, not automatic truth assessment or language-model claim parsing.
// Human prose is never rewritten when its inputs change.
export function linkedItemState(study:Study,item:AnalysisResult):ItemState{
  const input={id:item.id,values:'',meaning:''};
  if(item.inspectionId){
    const check=study.evidenceInspections?.find(r=>r.id===item.inspectionId);
    if(!check)return {input,missing:'Inspection record unavailable'};
    const state=inspectionStatus(study,check);
    return {input:{id:item.id,values:inputToken(check.target),meaning:inputToken([check.note,check.rule])},record:inspectionRecordItem(study,check),
      outdated:item.note!==check.note,
      blocked:state==='review'?'Inspection source or range changed; recheck the current source':state==='missing'?'Inspection source unavailable':undefined};
  }
  if(item.recipe){
    try{
      if(!sourcesAvailable(study,item.recipe))return {input,missing:'Analysis input unavailable'};
      const d=analysisDependencies(study,item.recipe);
      const ids=new Set(d.refs.filter(r=>r.kind==='clip').map(r=>r.id));
      const clips=[...study.evidence,...study.codingPlans?.flatMap(p=>p.edits.flatMap(e=>e.marks.map(m=>m.clip)))??[]];
      const changed=clips.some(c=>ids.has(c.id)&&c.sourceAnchors?.some(a=>a.review));
      return {input:{id:item.id,values:inputToken([d.engine,d.values]),meaning:d.meaning},blocked:changed?'Verify changed source timestamps':undefined};
    }catch{return {input,missing:'Analysis input unavailable'}}
  }
  if(item.evidence){
    const r=collectEvidence(study).find(r=>r.id===item.evidence!.recordId);
    if(!r)return {input,missing:'Linked evidence unavailable'};
    const m=r.material,a=r.annotation,cue=m&&a?.cueId?sourceCues(study,m).find(c=>c.id===a.cueId):undefined;
    const recordings=study.sessions.find(s=>s.id===r.sessionId)?.recordings.filter(v=>r.recordingIds.includes(v.id));
    return {input:{id:item.id,values:inputToken([r.quote,r.version,r.clip&&[r.clip.id,r.clip.start,r.clip.end,r.clip.recordingIds,r.clip.mediaTimes],
      r.timing,r.links,r.linkedTasks?.map(t=>t.id),a&&[a.cueId,a.from,a.to,a.start,a.end],cue&&[cue.text,cue.start,cue.end],
      m&&!cue&&m.text]),meaning:inputToken([r.memo,r.code&&[r.code.id,r.code.version,r.code.definition],r.clip?.sourceAnchors,a?.anchor,
        m&&[m.sourceId,m.sourceRevision,m.recordingAnchor],recordings?.map(v=>[v.id,v.sourceId,v.sourceRevision,v.offset])])},
      record:r,outdated:item.evidence.quote!==r.quote||item.evidence.range!==r.range||item.evidence.start!==(r.clip?.start??r.timing?.start)||
        item.definition!==evidenceResult(r,undefined,study).definition||canonicalInput(item.evidence.sourceAnchors)!==canonicalInput(evidenceResult(r,undefined,study).evidence?.sourceAnchors)||canonicalInput(item.origins?.marks?.map(m=>[m.clipId,m.start,m.end]))!==canonicalInput(evidenceResult(r,undefined,study).origins?.marks?.map(m=>[m.clipId,m.start,m.end])),
      blocked:r.stale?'Verify the changed source or evidence link':undefined};
  }
  // Old fixed figures remain usable, but cannot claim live source verification.
  return {input:{id:item.id,values:inputToken([item.rows,item.image,item.origins]),meaning:inputToken([item.note,item.definition,item.method])}};
}
export function findingInputs(study:Study,finding:Finding):FindingInputs{
  const pool=new Map(study.analysisResults?.map(a=>[a.id,a]));
  return {text:findingTextToken(finding),items:finding.items.map(ref=>{
    const item=pool.get(ref.id);return item?linkedItemState(study,item).input:{id:ref.id,values:'missing',meaning:'missing'};
  })};
}
// Preserve old review tokens when no explicit numeric bindings have been added.
const findingTextToken=(f:Finding)=>{
  const base:unknown[]=f.values?.length?[f.title,f.interpretation,f.items,f.values]:[f.title,f.interpretation,f.items];
  return inputToken(f.sentenceChecks===undefined?base:[...base,{sentenceChecks:f.sentenceChecks}]);
};
export function findingStatus(study:Study,finding:Finding){
  const pool=new Map(study.analysisResults?.map(a=>[a.id,a]));
  const items=finding.items.map(ref=>{
    const item=pool.get(ref.id),state=item?linkedItemState(study,item):{input:{id:ref.id,values:'missing',meaning:'missing'},missing:'Linked item unavailable'};
    const prior=finding.review?.items.find(i=>i.id===ref.id);
    const changes=prior?[prior.values!==state.input.values?'Values, sample or evidence changed':'',prior.meaning!==state.input.meaning?'Coding or source meaning changed':''].filter(Boolean).join(' · '):'Not reviewed';
    const reason=state.missing??state.blocked??(state.outdated?'Update the saved evidence from its source':changes);
    return {id:ref.id,title:item?.title??'Unavailable item',reason,...state};
  });
  const inputs={text:findingTextToken(finding),items:items.map(i=>i.input)};
  const values=(finding.values??[]).map(v=>({value:v,...checkReportedValue(study,v),attached:finding.items.some(i=>i.id===v.itemId)}));
  const sentences=sentenceSummary(study,finding),sentencesReady=!sentences.enabled||sentences.sentences.length>0&&!sentences.pending;
  const blocked=items.some(i=>i.missing||i.blocked),textChanged=!!finding.review&&finding.review.text!==inputs.text;
  const changed=items.some(i=>!!i.reason)||textChanged||values.some(v=>v.state!=='match'||!v.attached)||!sentencesReady;
  const state=blocked?'missing':!finding.review?'unreviewed':changed?'review':'current';
  return {state,items,inputs,textChanged,values,sentences,canReview:!blocked&&!items.some(i=>i.outdated)&&values.every(v=>v.state==='match'&&v.attached)&&sentencesReady&&!!finding.title.trim()&&!!finding.items.length,
    label:state==='missing'?'Check sources':state==='unreviewed'?'Not reviewed':state==='review'?'Needs review':'Reviewed'} as const;
}
export function reviewFinding(study:Study,id:string,expected:FindingInputs):Study{
  const finding=study.report?.findings.find(f=>f.id===id);
  if(!finding)throw Error('This finding is no longer available.');
  const state=findingStatus(study,finding);
  if(canonicalInput(state.inputs)!==canonicalInput(expected))throw Error('The finding or evidence changed again. Check the current version.');
  if(state.values.some(v=>v.state!=='match'||!v.attached))throw Error('Check the linked numbers and calculation basis before marking this finding reviewed.');
  if(state.sentences.enabled&&(state.sentences.pending||!state.sentences.sentences.length))throw Error('Review the current sentences before marking this finding reviewed.');
  if(!state.canReview)throw Error('Add evidence and verify unavailable sources before marking this finding reviewed.');
  const review:FindingReview={version:1,at:new Date().toISOString(),actor:'local',...state.inputs};
  const linked=new Set(finding.items.map(i=>i.id));
  return {...study,report:{...study.report!,findings:study.report!.findings.map(f=>f.id===id?{...f,review}:f)},
    analysisResults:study.analysisResults?.map(a=>linked.has(a.id)&&a.recipe?{...a,dependencies:analysisDependencies(study,a.recipe),reviewedAt:review.at}:a)};
}
export function refreshLinkedEvidence(study:Study,id:string,expected:ItemDependency):Study{
  const item=study.analysisResults?.find(a=>a.id===id);
  if(!item?.evidence)throw Error('Choose linked source evidence.');
  const state=linkedItemState(study,item);
  if(canonicalInput(state.input)!==canonicalInput(expected))throw Error('The source changed again. Check it before updating this evidence.');
  if(!state.record||state.missing||state.blocked)throw Error('Verify the original source before updating this evidence.');
  const current=evidenceResult(state.record,undefined,study);
  return {...study,analysisResults:study.analysisResults!.map(a=>a.id===id?{...current,id:a.id,created:a.created,...(a.inspectionId?{inspectionId:a.inspectionId,title:a.title,method:a.method,note:state.record!.memo}:{})}:a)};
}
export function validFindingReview(value:FindingReview){
  return !!value&&value.version===1&&value.actor==='local'&&typeof value.at==='string'&&Number.isFinite(Date.parse(value.at))&&typeof value.text==='string'&&
    Array.isArray(value.items)&&new Set(value.items.map(i=>i?.id)).size===value.items.length&&value.items.every(i=>i&&[i.id,i.values,i.meaning].every(v=>typeof v==='string'));
}

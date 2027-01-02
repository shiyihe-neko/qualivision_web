import type {Study} from './model';
import {uid} from './model';
import {findingStatus,validFindingReview,type FindingInputs} from './claimDependencies';
import {canonicalInput,inputToken,analysisDependencies} from './analysisDependencies';
import {analysisEngineVersion} from './analysisEngine';
import {prepareReview,type Review} from './reviewer';
import type {ReportOptions} from './reporting';
import type {ReportRecipe} from './reportRecipe';
import {validRecipe} from './reportRecipe';
import {aiUsageSummary,validAIUsageSummary,type AIUsageSummary} from './aiProvenance';
import {reportContent} from './reporting';
import {validReportedValues,type ReportedValue} from './reportChecks';
import {validSentenceChecks,type SentenceCheck} from './sentenceReview';

export type FrozenReport={version:1;id:string;number:number;created:string;projectId:string;sourceRevision:string;engine:string;
  options:ReportOptions;snapshot:Omit<Review,'files'>;aiUsage?:AIUsageSummary;
  manifest:{findings:{id:string;reviewedAt:string;inputs:FindingInputs;prose?:string;snapshotIndex?:number;values?:ReportedValue[];sentenceChecks?:SentenceCheck[]}[];items:{id:string;recipe?:ReportRecipe;input:string}[]}};
export function reportInputToken(study:Study){
  const findings=study.report?.findings.filter(f=>!f.excluded)??[],ids=new Set(findings.flatMap(f=>f.items.map(i=>i.id)));
  return inputToken([study.report?.title,study.report?.question,study.operations?.at(-1)?.id,study.taskAliases,study.aiProposals,study.aiReviews,
    study.participants.map(p=>[p.id,p.name]),study.codes.map(c=>[c.id,c.label,c.color]),findings.map(f=>[f.id,f.review,findingStatus(study,f).inputs]),
    study.analysisResults?.filter(a=>ids.has(a.id)).map(a=>[a.id,a.recipe,a.origins,a.evidence,a.rows,a.image,a.note,a.scope,a.title,a.restricted])]);
}
export function reportReadiness(study:Study){
  const findings=study.report?.findings.filter(f=>!f.excluded)??[];
  const pending=findings.map(f=>({id:f.id,title:f.title,...findingStatus(study,f)})).filter(s=>s.state!=='current');
  return {pending,ready:!!findings.length&&!pending.length};
}
// Keep rendered report content and evidence, never live project/file locators.
// The only way to create another edition is an explicit new freeze operation.
export function freezeReport(source:Study,resolved:Study,options:ReportOptions,expected:string):Study{
  if(reportInputToken(source)!==expected)throw Error('The draft changed. Preview it again before saving a version.');
  if(source.id!==resolved.id||!reportReadiness(source).ready)throw Error('Review each included finding before saving a frozen version.');
  if(canonicalInput(source.report)!==canonicalInput(resolved.report))throw Error('The rendered draft is out of date. Preview it again.');
  const included=source.report!.findings.filter(f=>!f.excluded),ids=new Set(included.flatMap(f=>f.items.map(i=>i.id)));
  if(source.analysisResults?.some(a=>ids.has(a.id)&&a.recipe&&!resolved.analysisResults?.some(r=>r.id===a.id&&!r.recipe)))
    throw Error('An analysis could not refresh. Check its inputs before freezing.');
  const review=prepareReview(resolved,options,source);
  if(!review.doc.findings.length)throw Error('No report content matches these export options.');
  const {files,...snapshot}=structuredClone(review);
  const positions:string[]=[];reportContent(resolved,options,undefined,f=>positions.push(f.id));
  for(const trace of snapshot.traces){for(const row of trace.all.rows)row.files=[];for(const part of trace.items){for(const row of part.rows)row.files=[];for(const side of part.comparison?.sides??[])for(const row of side.rows)row.files=[]}}
  const previous=source.reportVersions??[];
  const value:FrozenReport={version:1,id:uid('report-version'),number:Math.max(0,...previous.map(v=>v.number))+1,created:new Date().toISOString(),
    projectId:source.id,sourceRevision:source.operations?.at(-1)?.id??'local-baseline',engine:analysisEngineVersion,options:{...options},snapshot,aiUsage:aiUsageSummary(source),
    manifest:{findings:included.map(f=>({id:f.id,reviewedAt:f.review!.at,inputs:findingStatus(source,f).inputs,prose:inputToken([f.title,f.interpretation]),snapshotIndex:positions.indexOf(f.id)>=0?positions.indexOf(f.id):undefined,values:f.values,sentenceChecks:f.sentenceChecks})),
      items:(source.analysisResults??[]).filter(a=>ids.has(a.id)).map(a=>({id:a.id,recipe:a.recipe,input:inputToken(a.recipe?analysisDependencies(source,a.recipe):[a.evidence,a.rows,a.image,a.origins])}))}};
  // Normalize optional fields exactly as JSON/Sheets storage will encode them.
  const stored=JSON.parse(JSON.stringify(value)) as FrozenReport;
  return {...source,reportVersions:[...previous,stored]};
}
export const frozenReview=(version:FrozenReport):Review=>({...structuredClone(version.snapshot),files:[]});
const strings=(v:unknown,names:string[])=>!!v&&typeof v==='object'&&names.every(k=>typeof (v as Record<string,unknown>)[k]==='string');
const array=(v:unknown)=>Array.isArray(v);
export function validFrozenReports(study:Study){
  const versions=study.reportVersions;if(versions===undefined)return true;
  if(!array(versions)||new Set(versions.map(v=>v?.id)).size!==versions.length||new Set(versions.map(v=>v?.number)).size!==versions.length)return false;
  return versions.every(v=>{
    if(!v||v.version!==1||!strings(v,['id','created','projectId','sourceRevision','engine'])||v.projectId!==study.id||!Number.isInteger(v.number)||v.number<1||!Number.isFinite(Date.parse(v.created)))return false;
    if(!v.options||!['findings','charts','evidence','counterexamples','methods','identifiers'].every(k=>typeof v.options[k as keyof ReportOptions]==='boolean'))return false;
    if(v.aiUsage!==undefined&&!validAIUsageSummary(v.aiUsage))return false;
    const s=v.snapshot,d=s?.doc;
    if(!s||Object.hasOwn(s,'files')||!d||d.aiStatement!==undefined||!strings(d,['title','question','date'])||typeof d.withheld!=='number'||typeof d.preliminary!=='boolean'||!array(d.findings)||!array(s.traces)||s.traces.length!==d.findings.length||!array(s.definitions))return false;
    if(!s.definitions.every(c=>strings(c,['code','stream','definition'])))return false;
    const trace=(t:Review['traces'][number]['all'])=>!!t&&typeof t.legacy==='boolean'&&Number.isFinite(t.missing)&&array(t.rows)&&t.rows.every(r=>strings(r,['person','task','code','stream','range','quote','source','pair'])&&
      (r.trial===undefined||Number.isFinite(r.trial))&&typeof r.counter==='boolean'&&array(r.files)&&!r.files.length);
    if(!d.findings.every((f,i)=>strings(f,['title','interpretation','coverage'])&&array(f.items)&&f.items.every(a=>strings(a,['title','caption','source','quote','note','details','definition','method'])&&typeof a.counter==='boolean'&&
      (a.image===undefined||typeof a.image==='string'&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(a.image))&&array(a.rows)&&a.rows.every(r=>r&&typeof r==='object'&&!array(r)&&Object.values(r).every(v=>v===null||typeof v==='number'&&Number.isFinite(v)||['string','boolean'].includes(typeof v))))&&
      !!s.traces[i]&&trace(s.traces[i].all)&&array(s.traces[i].items)&&s.traces[i].items.length===f.items.length&&s.traces[i].items.every(t=>trace(t)&&
        (!t.unavailable||typeof t.unavailable==='string')&&(t.comparison===undefined||t.comparison&&array(t.comparison.labels)&&t.comparison.labels.length===2&&t.comparison.labels.every(l=>typeof l==='string')&&typeof t.comparison.basis==='string'&&array(t.comparison.sides)&&t.comparison.sides.length===2&&t.comparison.sides.every(trace)&&array(t.comparison.values)&&t.comparison.values.every(r=>r&&typeof r==='object'&&!array(r)&&Object.values(r).every(v=>v===null||typeof v==='number'&&Number.isFinite(v)||typeof v==='string')))&&(t.zones===undefined||array(t.zones)&&t.zones.every(z=>z&&['code','pair'].includes(z.field)&&typeof z.value==='string'&&[z.x,z.y,z.w,z.h].every(n=>Number.isFinite(n)&&n>=0&&n<=1))))))return false;
    return !!v.manifest&&array(v.manifest.findings)&&new Set(v.manifest.findings.map(f=>f?.id)).size===v.manifest.findings.length&&new Set(v.manifest.findings.flatMap(f=>f?.snapshotIndex===undefined?[]:[f.snapshotIndex])).size===v.manifest.findings.filter(f=>f?.snapshotIndex!==undefined).length&&v.manifest.findings.every(f=>strings(f,['id','reviewedAt'])&&(f.prose===undefined||typeof f.prose==='string')&&validReportedValues(f.values)&&validSentenceChecks(f.sentenceChecks)&&(f.snapshotIndex===undefined||Number.isInteger(f.snapshotIndex)&&f.snapshotIndex>=0&&f.snapshotIndex<d.findings.length)&&!!f.inputs&&validFindingReview({version:1,actor:'local',at:f.reviewedAt,...f.inputs}))&&
      array(v.manifest.items)&&v.manifest.items.every(i=>strings(i,['id','input'])&&(i.recipe===undefined||validRecipe(i.recipe)));
  });
}
export function preserveFrozenReports(before:Study,after:Study){
  for(const v of before.reportVersions??[]){
    const next=after.reportVersions?.find(n=>n.id===v.id);
    if(!next||canonicalInput(next)!==canonicalInput(v))throw Error('Frozen report versions cannot be edited or removed. Save a new version instead.');
  }
}
// Restoring an earlier draft must not erase editions already saved in this project.
export function retainFrozenReports(current:Study,restored:Study):Study{
  if(current.id!==restored.id)throw Error('These versions belong to different projects.');
  if(!current.reportVersions?.length)return restored;
  for(const v of restored.reportVersions??[]){
    const old=current.reportVersions.find(r=>r.id===v.id);
    if(old&&canonicalInput(old)!==canonicalInput(v))throw Error('A frozen report differs from the saved edition. Keep the existing project and inspect the backup.');
  }
  const versions=[...current.reportVersions,...restored.reportVersions?.filter(v=>!current.reportVersions!.some(r=>r.id===v.id))??[]];
  const next={...restored,reportVersions:versions};
  if(!validFrozenReports(next))throw Error('These backups contain conflicting report editions. The current project was kept; inspect the other backup separately.');
  return next;
}

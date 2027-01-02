import type {Code,Study} from './model';
import {uid} from './model';
import {canonicalInput,inputToken} from './analysisDependencies';
import {linkedItemState} from './claimDependencies';
import {collectEvidence,type RecordItem} from './sourceEvidence';
import {reportFacts} from './reportChecks';
import {versionDiff} from './revisionData';
import {bookOf} from './codeGroups';
import {descendantIds} from './analysisData';
import {reviseStreams} from './streamReviews';

// The same prospective change is used for the preview and the actual command.
// No original, assignment, approved reading or frozen report is rewritten.
export function stageCodeChange(study:Study,before:Code,edited:Code):Study{
  if(before.id!==edited.id)throw Error('Choose the same code.');
  const after={...edited,label:edited.label.trim(),book:bookOf(edited),version:before.version+1};
  if(!after.label)throw Error('Enter a code name.');
  if(after.parentId&&(!study.codes.some(c=>c.id===after.parentId&&bookOf(c)===bookOf(after)&&(!c.textOnly||after.textOnly))||descendantIds(study,after.id).has(after.parentId)))throw Error('Choose a compatible parent without a cycle.');
  return reviseStreams(study,{...study,codes:study.codes.map(c=>c.id===before.id?after:c)});
}
export function codeChangeImpact(study:Study,before:Code,edited:Code){
  const next=stageCodeChange(study,before,edited),after=next.codes.find(c=>c.id===before.id)!;
  const fields=versionDiff(before,after),ids=before.synthesizedFrom?descendantIds(study,before.id):new Set([before.id]);
  const records:{key:string;reading:string;record:RecordItem}[]=collectEvidence(study).filter(r=>r.code&&ids.has(r.code.id)).map(r=>({key:'original:'+r.id,reading:'Original',record:r}));
  // Saved edits are inspected directly, so inherited Original records are not
  // counted again for every plan. Both legacy coder lanes remain inspectable.
  const append=(key:string,reading:string,marks:import('./model').VersionMark[])=>{
    const matches=marks.filter(m=>ids.has(m.tag.codeId));
    if(!matches.length)return;
    const data={...study,assignments:matches.map(m=>m.tag),evidence:matches.map(m=>m.clip),materials:[]};
    for(const record of collectEvidence(data))records.push({key:key+':'+record.id,reading,record});
  };
  for(const p of study.codingPlans??[])for(const edit of p.edits)append(p.id+':'+edit.id,p.name,edit.marks);
  for(const p of study.streamPairs??[])for(const task of p.tasks)task.marks.forEach((marks,i)=>append(p.id+':'+task.observationId+':'+i,p.labels[i],marks));
  const analyses=(study.analysisResults??[]).flatMap(item=>{
    const a=linkedItemState(study,item),b=linkedItemState(next,item);
    const inputs=canonicalInput(a.input)!==canonicalInput(b.input)||a.missing!==b.missing||a.blocked!==b.blocked||a.outdated!==b.outdated;
    const oldSnapshot=!item.recipe&&!item.evidence&&(item.origins?.marks?.some(m=>ids.has(m.codeId??''))??false);
    if(!inputs&&!oldSnapshot)return [];
    const first=reportFacts(study,item),second=reportFacts(next,item),facts=new Map(second.facts.map(f=>[f.key,f]));
    const numeric=first.facts.length||second.facts.length?canonicalInput(first.facts.map(f=>[f.key,f.value,f.unit,f.basis]))!==canonicalInput(second.facts.map(f=>[f.key,f.value,f.unit,f.basis])):undefined;
    return [{id:item.id,title:item.title,meaning:a.input.meaning!==b.input.meaning,numeric,source:!!item.evidence,snapshot:oldSnapshot,
      changes:first.facts.flatMap(f=>{const current=facts.get(f.key);return current&&(f.value!==current.value||f.unit!==current.unit)?[{label:f.label,before:f.value,after:current.value,unit:current.unit}]:[]}),
      before:a.input,after:b.input}];
  });
  const affected=new Set(analyses.map(a=>a.id));
  const findings=(study.report?.findings??[]).filter(f=>f.items.some(i=>affected.has(i.id)));
  const tasks=new Set(records.flatMap(r=>r.record.task?[r.record.task.id]:[]));
  const token=inputToken([before,after,records.map(r=>[r.key,r.reading,r.record]),analyses,findings,study.reportVersions?.map(v=>v.id)]);
  return {fields,records,analyses,findings,tasks:tasks.size,frozen:study.reportVersions?.length??0,token,next};
}
export function commitCodeChange(study:Study,before:Code,edited:Code,reason:string,expected:string):Study{
  const current=study.codes.find(c=>c.id===before.id);
  if(!current||canonicalInput(current)!==canonicalInput(before))throw Error('This code changed elsewhere. Reopen it before saving.');
  const impact=codeChangeImpact(study,current,edited);
  if(impact.token!==expected)throw Error('The affected data changed. Check the updated impact preview before saving.');
  const after=impact.next.codes.find(c=>c.id===before.id)!;
  return {...impact.next,revisions:[...study.revisions,{id:uid('revision'),codeId:before.id,at:new Date().toISOString(),reason:reason.trim(),before:current,after}]};
}

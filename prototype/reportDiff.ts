import type {Study} from './model';
import type {FrozenReport} from './reportVersions';
import {findingInputs} from './claimDependencies';
import {canonicalInput,inputToken} from './analysisDependencies';

function editionFindings(edition:FrozenReport){
  return edition.manifest.findings.map((f,i)=>{
    const index=f.snapshotIndex??(edition.manifest.findings.length===edition.snapshot.doc.findings.length?i:undefined);
    const content=index===undefined?undefined:edition.snapshot.doc.findings[index];
    return {id:f.id,title:content?.title??'Finding',interpretation:content?.interpretation,prose:f.prose,inputs:f.inputs,values:f.values??[]};
  });
}
export function compareReportVersions(study:Study,first:FrozenReport,second?:FrozenReport){
  const a=editionFindings(first),b=second?editionFindings(second):(study.report?.findings.filter(f=>!f.excluded).map(f=>({id:f.id,title:f.title,interpretation:f.interpretation,prose:inputToken([f.title,f.interpretation]),inputs:findingInputs(study,f),values:f.values??[]}))??[]);
  return [...new Set([...a,...b].map(f=>f.id))].map(id=>{
    const old=a.find(f=>f.id===id),next=b.find(f=>f.id===id),changes:string[]=[];
    if(!old)changes.push('Added');else if(!next)changes.push('Removed or excluded');else{
      if(old.prose&&next.prose&&old.prose!==next.prose)changes.push('Interpretation changed');
      if(canonicalInput(old.inputs.items.map(i=>i.id))!==canonicalInput(next.inputs.items.map(i=>i.id)))changes.push('Evidence selection changed');
      if(old.inputs.items.some(i=>{const n=next.inputs.items.find(n=>n.id===i.id);return n&&i.values!==n.values}))changes.push('Values, sample or evidence changed');
      if(old.inputs.items.some(i=>{const n=next.inputs.items.find(n=>n.id===i.id);return n&&i.meaning!==n.meaning}))changes.push('Coding definition or source version changed');
      if(canonicalInput(old.values)!==canonicalInput(next.values))changes.push('Linked numbers changed');
      if(old.inputs.text!==next.inputs.text&&!changes.length)changes.push('Caption or review inputs changed');
    }
    return {id,title:next?.title??old!.title,changes,before:old,after:next};
  });
}

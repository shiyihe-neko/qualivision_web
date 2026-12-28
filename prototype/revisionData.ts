import type {Code,Revision,Study} from './model';
import {bookOf,codeSourceLabel} from './codeGroups';

export type Version={code:Code;revision?:Revision};
export function versionsOf(study:Study,code:Code){
  const points=new Map<number,Version>();
  for(const r of study.revisions){
    if(r.codeId!==code.id)continue;
    if(r.before&&!points.has(r.before.version))points.set(r.before.version,{code:r.before});
    points.set(r.after.version,{code:r.after,revision:r});
  }
  if(!points.has(code.version))points.set(code.version,{code});
  return [...points.values()].sort((a,b)=>a.code.version-b.code.version);
}
export function fieldsOf(code:Code){
  return {
    Name:code.label,Definition:code.definition||'',Color:code.color?.toUpperCase()||'',
    Codebook:bookOf(code),Parent:code.parentId||'',
    Sources:codeSourceLabel(code),
    Type:code.kind==='point'?'Point event':'Duration',Status:code.deletedAt?'Deleted':code.archived?'Archived':'Active'
  };
}
export type Field=keyof ReturnType<typeof fieldsOf>;
export function versionDiff(before:Code|undefined,after:Code){
  const values=fieldsOf(after),previous=before&&fieldsOf(before);
  return (Object.keys(values) as Field[]).filter(k=>previous?previous[k]!==values[k]:!!values[k])
    .map(field=>({field,before:previous?.[field]??'',after:values[field]}));
}
export function changeTitle(v:Version){
  if(!v.revision)return v.code.version===1?'Initial settings':'Saved settings';
  const {before,after}=v.revision;
  if(!before)return after.alternativeOf?'Copied from codebook':'Created';
  if(before.deletedAt!==after.deletedAt)return after.deletedAt?'Deleted':'Restored to archive';
  if(before.archived!==after.archived)return after.archived?'Archived':'Restored';
  const fields=versionDiff(before,after).map(c=>c.field);
  if(fields.length===1)return ({Name:'Renamed',Definition:'Redefined',Color:'Recolored',Parent:'Parent changed',
    Codebook:'Book changed',Sources:'Sources changed',Type:'Type changed',Status:'Status changed'})[fields[0]];
  return fields.length===2?fields.join(' + '):fields.length?fields.length+' fields changed':'Decision recorded';
}

export function versionUsage(study:Study,code:Code){
  const matches=(a:{codeId?:string;codeVersion?:number})=>a.codeId===code.id&&a.codeVersion===code.version;
  return {clips:new Set(study.assignments.filter(matches).map(a=>a.evidenceId)).size,
    quotes:(study.materials??[]).reduce((n,m)=>n+(m.annotations??[]).filter(matches).length,0)};
}

export function parentName(study:Study,id:string,at?:string){
  if(!id)return 'None';
  const history=study.revisions.filter(r=>r.codeId===id);
  const prior=at&&history.filter(r=>r.at<=at).at(-1);
  return (prior?prior.after.label:at?history[0]?.before?.label:undefined)??study.codes.find(c=>c.id===id)?.label??'Unknown parent';
}

// Keep the endpoints visible even when the latest edit only changed a color.
export function isKeyRevision(v:Version,current:number){
  const before=v.revision?.before;
  return !before||v.code.version===current||JSON.stringify(before.synthesizedFrom)!==JSON.stringify(v.code.synthesizedFrom)||versionDiff(before,v.code).some(d=>d.field!=='Color');
}

export function revisionSummary(study:Study,v:Version){
  if(v.revision?.merge)return 'Merged '+v.code.label+' → '+v.revision.merge.targetLabel;
  const before=v.revision?.before;
  if(v.code.synthesizedFrom&&!v.code.alternativeOf&&(!before||JSON.stringify(before.synthesizedFrom)!==JSON.stringify(v.code.synthesizedFrom))){
    const names=v.code.synthesizedFrom.map(id=>parentName(study,id,v.revision?.at));
    return (before?'Updated parent':'Combined')+' · '+names.join(' + ')+' → '+v.code.label;
  }
  if(!before)return changeTitle(v)+' · '+v.code.label;
  const changes=versionDiff(before,v.code);
  const main=changes.filter(d=>d.field!=='Color');
  if(!main.length)return changeTitle(v);
  const {field,before:old,after:next}=main[0];
  const name=(id:string)=>parentName(study,id,v.revision?.at);
  const summary=field==='Parent'?'Parent · '+name(old)+' → '+name(next)
    :field==='Definition'?'Definition '+(!old?'added':!next?'removed':'updated')
    :field==='Status'?changeTitle(v)
    :field==='Sources'?'Evidence sources changed'
    :field+' · '+(old||'None')+' → '+(next||'None');
  return summary+(main.length>1?' + '+(main.length-1)+' more':'');
}

// A merge into this code or its inclusion in a summary belongs on the same
// timeline, but neither action creates a new version of the selected code.
export function codeTimeline(study:Study,code:Code,versions:Version[],showAll:boolean){
  const entries=versions.flatMap((v,index)=>showAll||isKeyRevision(v,code.version)
    ?[{v,index,related:false}]:[]);
  for(const revision of study.revisions){
    if(revision.merge?.targetId===code.id||
      (revision.after.synthesizedFrom?.includes(code.id)&&!revision.before?.synthesizedFrom?.includes(code.id))){
      entries.push({v:{code:revision.after,revision},index:-1,related:true});
    }
  }
  return entries.reverse().sort((a,b)=>(b.v.revision?.at??'').localeCompare(a.v.revision?.at??''));
}

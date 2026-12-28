import {type Code,type Study,uid} from './model';
import {bookOf,localStream} from './codeGroups';
import {descendantIds} from './analysisData';
import {reviseStreams} from './streamReviews';
import {type Entry} from './clipRelations';

export const distinctCodes=(members:Entry[])=>[...new Map(members.map(m=>[m.code.id,m.code])).values()];

export function parentsFor(study:Study,codes:Code[]){
  if(codes.length<2)return [];
  return study.codes.filter(p=>!p.archived&&bookOf(p)===bookOf(codes[0])&&
    codes.every(c=>c.id===p.id||c.parentId===p.id||p.synthesizedFrom?.includes(c.id)));
}

// Preview the same hierarchy edits that will be committed, including any displaced parents.
export function parentPlan(study:Study,codes:Code[],parent:Code){
  const sameBook=codes.length>=2&&codes.every(c=>bookOf(c)===bookOf(parent)&&!c.archived);
  if(!sameBook||parent.archived||parent.textOnly)return null;
  const changes=new Map<string,Code>();
  const byId=new Map(study.codes.map(c=>[c.id,c]));
  const descendants=(id:string)=>descendantIds(study,id);
  if(parent.synthesizedFrom){
    const more=codes.filter(c=>!parent.synthesizedFrom!.includes(c.id));
    if(more.some(c=>descendants(c.id).has(parent.id)))return null;
    if(more.length)changes.set(parent.id,{...parent,synthesizedFrom:[...parent.synthesizedFrom,...more.map(c=>c.id)]});
  }else{
    if(codes.some(c=>localStream(c)!==localStream(parent)))return null;
    const children=codes.filter(c=>c.id!==parent.id);
    // Promoting one of the selected codes can reverse a previous hierarchy.
    // Lift it above the highest selected ancestor first. Never move an unrelated parent.
    let ancestor=parent.parentId;
    while(ancestor){
      const c=byId.get(ancestor);
      if(!c)return null;
      if(children.some(x=>x.id===ancestor)){
        if(!codes.some(x=>x.id===parent.id))return null;
        changes.set(parent.id,{...parent,parentId:c.parentId});
      }
      ancestor=c.parentId;
    }
    for(const c of children)if(c.parentId!==parent.id)changes.set(c.id,{...c,parentId:parent.id});
    const draft={...study,codes:study.codes.map(c=>changes.get(c.id)??c)};
    for(const c of changes.values())if(c.parentId&&descendantIds(draft,c.id).has(c.parentId))return null;
  }
  return [...changes.values()].map(after=>({before:byId.get(after.id)!,after:{...after,version:after.version+1}}));
}

export function applyParent(study:Study,codes:Code[],parent:Code){
  const plan=parentPlan(study,codes,parent);
  if(!plan?.length)throw Error('Choose a different parent in this codebook.');
  const at=new Date().toISOString();
  const revisions=plan.map(({before,after})=>({before,after,at,codeId:after.id,id:uid('revision'),
    reason:after.synthesizedFrom?'Included '+codes.map(c=>c.label).join(' + '):
      after.parentId?'Moved under '+study.codes.find(c=>c.id===after.parentId)?.label:'Promoted to the top level'}));
  return reviseStreams(study,{...study,codes:study.codes.map(c=>plan.find(p=>p.after.id===c.id)?.after??c),
    revisions:[...study.revisions,...revisions]});
}

// Keep the code and its own children, including any clip-specific interpretations.
export function detachParent(study:Study,id:string){
  const before=study.codes.find(c=>c.id===id);
  if(!before?.parentId)return study;
  const after={...before,parentId:undefined,version:before.version+1};
  const revision={id:uid('revision'),at:new Date().toISOString(),codeId:id,before,after,reason:'Moved to the top level'};
  return reviseStreams(study,{...study,codes:study.codes.map(c=>c.id===id?after:c),revisions:[...study.revisions,revision]});
}

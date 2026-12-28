import {descendantIds} from './analysisData';
import {bookOf} from './codeGroups';
import {uid,type Code,type Study} from './model';
import {reviseStreams} from './streamReviews';

export function parentOptions(study:Study,code:Code){
  const excluded=descendantIds(study,code.id);
  return study.codes.filter(p=>bookOf(p)===bookOf(code)&&!excluded.has(p.id)&&
    !p.archived&&!p.deletedAt&&!p.synthesizedFrom&&(!p.textOnly||code.textOnly));
}

// Validate the final tree, so the manager can move a parent and a child together.
// Only a node whose own parent changes receives a new revision.
export function moveCodes(study:Study,moves:ReadonlyMap<string,string|undefined>,undo=false):Study{
  const codes=study.codes.map(c=>{
    const parentId=moves.get(c.id);
    return moves.has(c.id)&&parentId!==c.parentId?{...c,parentId,version:c.version+1}:c;
  });
  const draft={...study,codes};
  const byId=new Map(codes.map(c=>[c.id,c]));
  for(const [id,parentId] of moves){
    const code=byId.get(id);
    if(!code||code.archived||code.deletedAt)return study;
    if(parentId!==undefined&&!parentOptions(draft,code).some(p=>p.id===parentId))return study;
  }
  const at=new Date().toISOString();
  const revisions=codes.flatMap((after,i)=>{
    const before=study.codes[i];
    if(after===before)return [];
    const reason=after.parentId?'Moved under '+byId.get(after.parentId)!.label:'Moved to the top level';
    return [{id:uid('revision'),codeId:after.id,at,before,after,reason:undo?'Undo move · '+reason:reason}];
  });
  return revisions.length?reviseStreams(study,{...draft,revisions:[...study.revisions,...revisions]}):study;
}

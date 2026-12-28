import {primaryCode,reviewKey as streamOf} from './codeGroups';
import type {Code,Observation,StreamReview,Study} from './model';


export const activeStreams=(study:Study)=>[...new Set(study.codes.filter(c=>!c.archived&&!c.textOnly&&!c.synthesizedFrom).map(streamOf))];

function versions(codes:Code[],stream:string){
  return codes.filter(c=>!c.archived&&!c.textOnly&&!c.synthesizedFrom&&streamOf(c)===stream).map(c=>({id:c.id,version:c.version})).sort((a,b)=>a.id.localeCompare(b.id));
}
function reviews(o:Observation,codes:Code[]):StreamReview[]{
  // A legacy task check covered precisely the streams present before the first edit.
  if(o.streamReviews)return o.streamReviews;
  if(!o.reviewed)return [];
  return [...new Set(codes.filter(c=>!c.archived&&!c.textOnly&&!c.synthesizedFrom).map(streamOf))].map(stream=>({
    stream,complete:true,versions:versions(codes,stream)
  }));
}
export function streamStatus(study:Study,o:Observation,stream:string){
  if(o.end<=o.start)return 'open';
  if(!o.streamReviews)return o.reviewed?'complete':'open';
  const record=o.streamReviews.findLast(r=>r.stream===stream);
  if(!record?.complete)return 'open';
  if(record.recheck)return 'stale';
  const current=versions(study.codes,stream);
  return current.length===record.versions.length&&current.every((c,i)=>c.id===record.versions[i].id&&c.version===record.versions[i].version)?'complete':'stale';
}
export function progress(study:Study,o:Observation){
  const streams=o.end>o.start?activeStreams({...study,codes:study.codes.filter(c=>primaryCode(study,c))}):[];
  const done=streams.filter(name=>streamStatus(study,o,name)==='complete');
  const remaining=streams.filter(name=>!done.includes(name));
  return {streams,done,remaining,complete:streams.length>0&&!remaining.length};
}
export function markStream(study:Study,id:string,stream:string,complete:boolean):Study{
  if(!activeStreams(study).includes(stream))throw Error('Choose an active codebook.');
  return {...study,observations:study.observations.map(o=>{
    if(o.id!==id||o.end<=o.start)return o;
    const updated={...o,streamReviews:[...reviews(o,study.codes),{
      stream,complete,at:new Date().toISOString(),versions:versions(study.codes,stream)
    }]};
    return {...updated,reviewed:progress(study,updated).complete};
  })};
}
// Only carry forward an existing check when the book has the same members
// and none of the edits touch this task. Adding/removing codes still changes
// what counts as a reviewed zero, even when there are no matching clips.
export function affectedTasks(study:Study,ids:Set<string>){
  const evidence=new Set(study.assignments.filter(a=>ids.has(a.codeId)).map(a=>a.evidenceId));
  return new Set(study.evidence.filter(e=>evidence.has(e.id)).map(e=>e.observationId));
}
export function reviseStreams(previous:Study,next:Study):Study{
  const changes=activeStreams(next).flatMap(stream=>{
    const before=versions(previous.codes,stream),after=versions(next.codes,stream);
    if(before.length!==after.length||before.some((v,i)=>v.id!==after[i].id))return [];
    const changed=new Set(after.filter((v,i)=>v.version!==before[i].version).map(v=>v.id));
    return changed.size?[{stream,after,affected:affectedTasks(next,changed)}]:[];
  });
  return {...next,observations:next.observations.map(o=>{
    if(!o.reviewed&&!o.streamReviews)return o;
    const history=reviews(o,previous.codes);
    const carried=changes.flatMap(({stream,after,affected})=>{
      const prior=history.findLast(r=>r.stream===stream);
      if(affected.has(o.id)||!prior||streamStatus(previous,o,stream)!=='complete')return [];
      return [{...prior,versions:after,carried:true}];
    });
    const updated={...o,streamReviews:carried.length?[...history,...carried]:history};
    return {...updated,reviewed:progress(next,updated).complete};
  })};
}
// A replacement changes the coding without changing a codebook version.
export function reopenStream(study:Study,id:string,stream:string):Study{
  const task=study.observations.find(o=>o.id===id);
  if(!task||streamStatus(study,task,stream)!=='complete')return study;
  return markStream(study,id,stream,false);
}
export function resetReviews(o:Observation){
  o.reviewed=false;
  delete o.streamReviews;
}

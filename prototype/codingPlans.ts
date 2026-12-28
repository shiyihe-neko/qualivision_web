import {uid,type Study,type Assignment,type CodingPlan,type VersionMark,type PlanEdit} from './model';
import {bookOf,streamKey} from './codeGroups';
import {writeVersionMark,markSignature} from './streamVersions';
import {streamStatus,markStream} from './streamReviews';

export const plansFor=(s:Study,book:string)=>(s.codingPlans??[]).filter(p=>p.book===book);
export const mainFor=(s:Study,book:string)=>plansFor(s,book).find(p=>p.primary);
export const editing=(s:Study)=>s.codingPlans?.find(p=>p.id===s.editingPlan);
export const planBooks=(s:Study)=>[...new Set(s.codingPlans?.map(p=>p.book))];
export function setMain(s:Study,book:string,id:string):Study{
  if(id&&!plansFor(s,book).some(p=>p.id===id))throw Error('Select a version of this codebook.');
  return {...s,codingPlans:s.codingPlans?.map(p=>p.book===book?{...p,primary:p.id===id}:p)};
}
function validateName(s:Study,book:string,name:string,id=''){
  if(!name.trim()||name.trim().toLowerCase()==='original'||plansFor(s,book).some(p=>p.id!==id&&p.name.toLowerCase()===name.trim().toLowerCase()))
    throw Error('Use a unique name in this codebook.');
}
export function renamePlan(s:Study,p:CodingPlan,name:string):Study{
  validateName(s,p.book,name,p.id);
  return {...s,codingPlans:s.codingPlans?.map(v=>v.id===p.id?{...v,name:name.trim()}:v)};
}
export function newPlan(s:Study,book:string,name:string,seed=false):Study{
  validateName(s,book,name);
  if(!s.codes.some(c=>bookOf(c)===book&&!c.archived))throw Error('Choose a codebook with active codes.');
  const current=editing(s);
  const edits:PlanEdit[]=[];
  if(current?.book===book){
    for(const edit of current.edits)edits.push({...edit,id:uid('edit'),marks:edit.marks.map(({clip,tag})=>{
      const id=uid('clip');
      return {clip:{...clip,id},tag:{...tag,id:uid('assignment'),evidenceId:id}};
    })});
  }else if(seed){
    for(const a of s.assignments){
      const code=s.codes.find(c=>c.id===a.codeId);
      if(!a.alternative||!code||code.variantOf&&!a.primaryForClip||bookOf(code)!==book)continue;
      const clip=s.evidence.find(e=>e.id===a.evidenceId)!;
      const id=uid('clip');
      edits.push({id:uid('edit'),observationId:clip.observationId,source:a.id,marks:[
        {clip:{...clip,id},tag:{id:uid('assignment'),evidenceId:id,...a.alternative}}
      ]});
    }
  }
  const plan={id:uid('plan'),book,name:name.trim(),edits};
  return {...s,codingPlans:[...s.codingPlans??[],plan],editingPlan:plan.id};
}

// A plan inherits primary assignments by reference. Definition experiments
// remain separate until a researcher explicitly applies one to a mark.
export function bookMarks(s:Study,book:string,task:string,p?:CodingPlan):VersionMark[]{
  const hidden=new Set(p?.edits.flatMap(e=>e.source?[e.source]:[]));
  const active=new Map(s.codes.filter(c=>bookOf(c)===book&&!c.archived).map(c=>[c.id,c]));
  const clips=new Map(s.evidence.filter(e=>e.observationId===task).map(e=>[e.id,e]));
  const original=s.assignments.flatMap(tag=>{
    const clip=clips.get(tag.evidenceId);
    const code=active.get(tag.codeId);
    return clip&&code&&!hidden.has(tag.id)&&(tag.primaryForClip||!code.variantOf)?[{clip,tag}]:[];
  });
  return [...original,...p?.edits.filter(e=>e.observationId===task).flatMap(e=>e.marks)??[]].sort((a,b)=>a.clip.start-b.clip.start);
}

type Input={codeId:string;start:number;end?:number;recordingIds:string[]};
function replaceEdits(s:Study,p:CodingPlan,edits:PlanEdit[]):Study{
  return {...s,codingPlans:s.codingPlans?.map(v=>v.id===p.id?{...p,edits}:v)};
}
export function restoreEdit(s:Study,p:CodingPlan,id:string){
  return replaceEdits(s,p,p.edits.filter(e=>e.id!==id));
}
// Zero replacement marks excludes the original. Two marks split the interval.
export function changePlan(s:Study,p:CodingPlan,task:string,id:string|undefined,inputs:Input[]):Study{
  const marks=bookMarks(s,p.book,task,p);
  const target=id?marks.find(m=>m.tag.id===id):undefined;
  if(id&&!target)throw Error('This mark has changed. Select it again.');
  const edit=p.edits.find(e=>e.marks.some(m=>m.tag.id===id));
  const source=edit?edit.source:id;
  const others=marks.filter(m=>m!==target);
  const replacements:VersionMark[]=[];
  for(const input of inputs){
    const code=s.codes.find(c=>c.id===input.codeId&&bookOf(c)===p.book&&!c.archived);
    if(!code)throw Error('Select an active code from '+p.book+'.');
    const [fresh]=writeVersionMark(s,task,streamKey(code),[],input);
    if(target){
      fresh.clip.memo=target.clip.memo;
      if(target.tag.codeId===input.codeId){
        fresh.tag.codeVersion=target.tag.codeVersion;
        fresh.tag.alternative=target.tag.alternative;
      }
    }
    if(!input.recordingIds.length)delete fresh.clip.recordingIds;
    if([...others,...replacements].some(m=>markSignature(m)===markSignature(fresh)))throw Error('This exact mark is already on this version.');
    replacements.push(fresh);
  }
  const updated=[...edit?.marks.filter(m=>m.tag.id!==id)??[],...replacements];
  const edits=p.edits.filter(e=>e!==edit);
  if(source||updated.length)edits.push({id:edit?.id??uid('edit'),observationId:task,source,marks:updated});
  return replaceEdits(s,p,edits);
}

// Keep inherited marks untouched until the first local decision in this plan.
export function savePlanChoice(s:Study,p:CodingPlan,m:VersionMark,tag:Assignment){
  const edit=p.edits.find(e=>e.marks.some(x=>x.tag.id===m.tag.id));
  if(edit){
    const edits=p.edits.map(e=>e!==edit?e:{...e,marks:e.marks.map(x=>x.tag.id===m.tag.id?{...x,tag}:x)});
    return {study:replaceEdits(s,p,edits),id:tag.id};
  }
  const id=uid('assignment'),clip={...m.clip,id:uid('clip')};
  const replacement={clip,tag:{...tag,id,evidenceId:clip.id}};
  const next={id:uid('edit'),source:m.tag.id,observationId:clip.observationId,marks:[replacement]};
  return {study:replaceEdits(s,p,[...p.edits,next]),id};
}

// Analysis projects the chosen plan for each book without writing back to the project.
export function planStudy(s:Study,overrides:[string,string][]=[]):Study{
  const selected=new Map(overrides);
  const plans=(s.codingPlans??[]).filter(p=>selected.has(p.book)?selected.get(p.book)===p.id:p.primary);
  const legacy=new Set(s.codes.filter(c=>c.variantOf).map(c=>c.id));
  const promoted=new Set(s.assignments.filter(a=>a.primaryForClip&&legacy.has(a.codeId)).map(a=>a.codeId));
  if(!plans.length&&!promoted.size)return s;
  const books=new Set(plans.map(p=>p.book));
  const hidden=new Set(plans.flatMap(p=>p.edits.flatMap(e=>e.source?[e.source]:[])));
  const additions=plans.flatMap(p=>p.edits.flatMap(e=>e.marks));
  const variants=new Set(s.codes.filter(c=>c.variantOf&&(books.has(bookOf(c))||promoted.has(c.id))).map(c=>c.id));
  const used=new Set([...promoted,...additions.map(m=>m.tag.codeId)]);
  const assignments=s.assignments.filter(a=>!hidden.has(a.id)&&(!variants.has(a.codeId)||a.primaryForClip)).concat(additions.map(m=>m.tag));
  const ids=new Set(assignments.map(a=>a.evidenceId));
  const linked=new Set(s.assignments.map(a=>a.evidenceId));
  const evidence=s.evidence.filter(e=>ids.has(e.id)||!linked.has(e.id)).concat(additions.map(m=>m.clip));
  const codes=s.codes.map(c=>variants.has(c.id)&&used.has(c.id)?{...c,variantOf:undefined}:c);
  let result={...s,assignments,evidence,codes};
  const streams=new Set(codes.filter(c=>variants.has(c.id)&&used.has(c.id)).map(streamKey));
  for(const key of streams)for(const o of s.observations){
    if(streamStatus(s,o,key)==='complete')result=markStream(result,o.id,key,true);
  }
  return result;
}

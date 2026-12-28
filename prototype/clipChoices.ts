import type {Study,Assignment,VersionMark,StreamPair,Code} from './model';
import {colorChoices,streamKey,bookOf,localStream} from './codeGroups';
import {uid} from './model';
import {reviseStreams,streamStatus} from './streamReviews';

export function candidates(s:Study,a:Assignment){
  const c=s.codes.find(x=>x.id===a.codeId);
  if(!c)return [];
  const other=new Set(s.assignments.filter(t=>t.evidenceId===a.evidenceId&&t.id!==a.id).flatMap(t=>[t.codeId,t.alternative?.codeId]));
  return s.codes.filter(x=>!x.textOnly&&!x.archived&&x.kind===c.kind&&x.id!==c.id&&streamKey(x)===streamKey(c)&&!other.has(x.id));
}

export function withChoice(s:Study,a:Assignment,codeId?:string):Assignment{
  const code=codeId&&candidates(s,a).find(x=>x.id===codeId);
  if(codeId&&!code)throw Error('Choose a different code of the same type in this group.');
  const alternative=code?{codeId:code.id,codeVersion:code.version}:undefined;
  return {...a,alternative};
}
export function swapChoice(s:Study,a:Assignment):Assignment{
  const alt=a.alternative;
  if(!alt||!candidates(s,a).some(c=>c.id===alt.codeId))throw Error('Choose an active alternative first.');
  const {primaryForClip,...base}=a;
  const legacy=s.codes.some(c=>c.id===alt.codeId&&c.variantOf);
  return {...base,...alt,...legacy?{primaryForClip:true}:{},alternative:{codeId:a.codeId,codeVersion:a.codeVersion}};
}
export function chooseForClip(s:Study,id:string,codeId?:string):Study{
  const a=s.assignments.find(x=>x.id===id);
  if(!a)throw Error('Choose a mark on the timeline.');
  const updated=withChoice(s,a,codeId);
  return {...s,assignments:s.assignments.map(t=>t.id===id?updated:t)};
}
export function addClipCode(s:Study,source:Code,name:string){
  const label=name.trim();
  if(!label||s.codes.some(c=>streamKey(c)===streamKey(source)&&c.label.toLowerCase()===label.toLowerCase()))
    throw Error('Enter a unique name for this stream.');
  const code:Code={id:uid('code'),book:bookOf(source),stream:localStream(source),label,definition:'',color:'#7659cd',kind:source.kind,version:1,archived:false};
  code.color=colorChoices(s.codes,code)[0]??code.color;
  const study=reviseStreams(s,{...s,codes:[...s.codes,code],revisions:[...s.revisions,{id:uid('revision'),codeId:code.id,at:new Date().toISOString(),reason:'Added while reviewing a clip',before:null,after:code}]});
  return {study,code};
}

// An earlier definition trial may already have copied a tag to a separate
// evidence record. The comparison projects one choice per exact source span.
// No evidence, memos or independently edited timings are removed from the study.
function atSource({clip}:VersionMark,codeId:string){
  return JSON.stringify([clip.observationId,clip.start,clip.end,[...clip.recordingIds??[]].sort(),codeId]);
}
export function comparisonMarks(s:Study,marks:VersionMark[]){
  const variants=new Map(s.codes.filter(c=>c.variantOf).map(c=>[c.id,c.variantOf!.id]));
  const paired=new Set<string>();
  for(const m of marks){
    const alt=m.tag.alternative;
    if(alt&&variants.get(alt.codeId)===m.tag.codeId)paired.add(atSource(m,alt.codeId));
    if(m.tag.primaryForClip&&variants.has(m.tag.codeId))paired.add(atSource(m,m.tag.codeId));
  }
  return marks.filter(m=>m.tag.primaryForClip||m.tag.alternative||!paired.has(atSource(m,m.tag.codeId)));
}
export function reading(marks:VersionMark[],alternate:boolean):VersionMark[]{
  const chosen=new Set<string>();
  // Prefer the explicitly selected tag when an independent mark already
  // uses its proposed code at exactly the same time on the same recordings.
  if(alternate)for(const m of marks)if(m.tag.alternative)chosen.add(atSource(m,m.tag.alternative.codeId));
  const projected=new Set<string>();
  return marks.flatMap(m=>{
    const {clip,tag}=m;
    const {alternative,...base}=tag;
    if(!alternate)return [{clip,tag:base}];
    if(!alternative)return chosen.has(atSource(m,base.codeId))?[]:[{clip,tag:base}];
    const key=atSource(m,alternative.codeId);
    if(projected.has(key))return [];
    projected.add(key);
    return [{clip,tag:{...base,...alternative}}];
  });
}

// A clip choice follows its source. Later edits elsewhere are common to both readings.
export function clipPairs(s:Study):StreamPair[]{
  const result:StreamPair[]=[];
  const codes=new Map(s.codes.map(c=>[c.id,c]));
  const evidence=new Map(s.evidence.map(e=>[e.id,e]));
  const byStream=new Map<string,Map<string,VersionMark[]>>();
  for(const tag of s.assignments){
    const clip=evidence.get(tag.evidenceId),code=codes.get(tag.codeId);
    if(!clip||!code||code.archived)continue;
    const stream=streamKey(code);
    if(!byStream.has(stream))byStream.set(stream,new Map());
    const byTask=byStream.get(stream)!;
    if(!byTask.has(clip.observationId))byTask.set(clip.observationId,[]);
    byTask.get(clip.observationId)!.push({clip,tag});
  }
  for(const [stream,byTask] of byStream){
    const tasks=s.observations.flatMap(o=>{
      const list=byTask.get(o.id);
      if(!list?.some(m=>m.tag.alternative))return [];
      const marks=comparisonMarks(s,list);
      return [{observationId:o.id,fill:false,at:'',reviewed:streamStatus(s,o,stream)==='complete',
        marks:[reading(marks,false),reading(marks,true)] as [VersionMark[],VersionMark[]]}];
    });
    if(tasks.length)result.push({id:'clip-choices:'+stream,stream,kind:'clips',labels:['Primary codes','Clip alternatives'],tasks});
  }
  return result;
}

export function codeFamilies(s:Study,codes:Code[]){
  const root=(c:Code)=>{
    const seen=new Set<string>();
    while(!seen.has(c.id)){
      seen.add(c.id);
      const parent=s.codes.find(x=>x.id===(c.variantOf?.id??c.parentId)&&streamKey(x)===streamKey(c));
      if(!parent)break;
      c=parent;
    }
    return c;
  };
  const groups=new Map<string,{root:Code;codes:Code[]}>();
  for(const code of codes){
    const r=root(code);
    if(!groups.has(r.id))groups.set(r.id,{root:r,codes:[]});
    groups.get(r.id)!.codes.push(code);
  }
  return [...groups.values()];
}

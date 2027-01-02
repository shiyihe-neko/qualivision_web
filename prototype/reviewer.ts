import {inspectionStatus,inspectionRecordItem} from './evidenceInspection';
import {reportAliasMap} from './reportAliases';
import type {AnalysisResult,Recording,ReviewMark,Study} from './model';
import {reportContent,type ReportContent,type ReportOptions} from './reporting';
import {timeLabel} from './clipEditing';
import {codedIds} from './recordingEvidence';
import {comparePlans,type PlanComparison} from './planImpact';
import {pairedMetrics,type PairMetric} from './pairedStreams';
import {queryFromRecipe} from './analysisEngine';
import {markOrigins} from './reporting';

// Local file references never enter the rendered report.
export type SourceFile={recording:Recording;start:number;end?:number;label:string;fullLabel:string;key:string;file:string};
export type ReviewRow={person:string;task:string;trial?:number;code:string;stream:string;range:string;quote:string;source:string;pair:string;counter:boolean;files:number[]};
export type MediaMode='none'|'clips'|'full';
export type MediaLink={url:string;audio:boolean;start?:number;end?:number};
export type Trace={rows:ReviewRow[];legacy:boolean;missing:number};
export type SavedReadings={labels:[string,string];values:import('./model').Row[];sides:[Trace,Trace];basis:string};
function merge(parts:Trace[],keys:WeakMap<ReviewRow,string>):Trace{
  const rows=new Map<string,ReviewRow>(),named=new Set<string>();
  for(const p of parts)for(const r of p.rows){
    const id=keys.get(r);
    // Keep different codes and exceptions on a shared clip. Prefer a named source to a legacy reference.
    const k=JSON.stringify([id,r.range,r.counter,r.pair]);
    if(!r.code&&named.has(k))continue;
    if(r.code){rows.delete(k);named.add(k)}
    rows.set(r.code?JSON.stringify([k,r.code,r.stream,r.quote]):k,r);
  }
  return {rows:[...rows.values()],legacy:parts.some(p=>p.legacy),missing:parts.reduce((n,p)=>n+p.missing,0)};
}
const range=(m:{start:number;end?:number})=>timeLabel(m.start)+(m.end===undefined?'':'–'+timeLabel(m.end));
export function prepareReview(study:Study,options:ReportOptions,sourceStudy:Study=study){
  const selected:AnalysisResult[]=[];
  const doc:ReportContent=reportContent(study,options,a=>selected.push(a));
  const aliases=reportAliasMap(study,selected.flatMap(a=>[...a.origins?.participants??[],a.evidence?.participant??'']).filter(Boolean));
  let nextAlias=1;
  function person(id:string){
    if(!id||options.identifiers)return id;
    if(!aliases.has(id)){
      let candidate:string;
      do{candidate='R'+String(nextAlias++).padStart(2,'0')}while(identities.has(candidate.toLowerCase())||[...aliases.values()].includes(candidate));
      aliases.set(id,candidate);
    }
    return aliases.get(id)!;
  }
  const identities=new Map<string,string>();
  for(const p of study.participants)for(const v of [p.name,p.id])if(v.trim())identities.set(v.trim().toLowerCase(),p.id);
  for(const a of selected)for(const id of [...a.origins?.participants??[],a.evidence?.participant??''])if(id)identities.set(id.toLowerCase(),id);
  // Avoid changing measurements when a participant has a numeric ID.
  const names=[...identities.keys()].filter(s=>!/^(\d+|[a-z])$/i.test(s)).sort((a,b)=>b.length-a.length);
  const pattern=names.length?new RegExp('(?<![\\p{L}\\p{N}])(?:'+names.map(n=>n.replace(/[.*+?^{}$()|[\]\\]/g,'\\$&')).join('|')+')(?![\\p{L}\\p{N}])','giu'):null;
  const clean=(s:string)=>options.identifiers||!pattern?s:s.replace(pattern,t=>person(identities.get(t.toLowerCase())??t));
  const clips=new Map(study.evidence.map(e=>[e.id,e])),runs=new Map(study.observations.map(o=>[o.id,o]));
  const sessions=new Map(study.sessions.map(s=>[s.id,s]));
  for(const check of study.evidenceInspections??[])if(inspectionStatus(study,check)==='current'){const clip=inspectionRecordItem(study,check).clip;if(clip)clips.set(clip.id,clip)}
  const keys=new WeakMap<ReviewRow,string>();
  const files:SourceFile[]=[],indices=new Map<string,number>();
  const definitions=new Map<string,{code:string;stream:string;definition:string}>();
  function trace(a:AnalysisResult,counter:boolean):Trace{
    const e=a.evidence,o=a.origins;
    const part:Trace={rows:[],legacy:false,missing:0};
    if(!options.evidence&&!counter)return part;
    const marks:ReviewMark[]=[...o?.marks??[]];
    const seen=new Set(marks.map(m=>m.clipId));
    const linked=o?.clips??(e?.observationId?[study.assignments.find(x=>x.id===e.recordId)?.evidenceId??'']:[]);
    for(const id of linked){
      if(seen.has(id))continue;
      const c=clips.get(id),r=c&&runs.get(c.observationId);
      if(!c||!r||e&&(e.observationId!==r.id||e.start!==c.start||e.range!==range(c))){
        if(!e)part.missing++;continue;
      }
      // Older figures stored clip IDs only. Never infer their original codes.
      part.legacy=true;
      marks.push({clipId:id,trial:r.trial,run:r.id,start:c.start,end:c.end,recordings:e?.recordingIds??codedIds(sessions.get(r.sessionId)?.recordings??[],c),
        participant:r.participantId,task:r.task,code:e?a.title:'',stream:'',definition:e?a.definition??'':''});
    }
    if(e&&!marks.length){
      if(a.definition)definitions.set(JSON.stringify([a.title,a.definition]),{code:clean(a.title),stream:'',definition:clean(a.definition)});
      part.rows.push({person:person(e.participant),task:clean(o?.tasks[0]??''),code:clean(a.title),stream:'',range:clean(e.range),
        quote:clean(e.quote),source:clean(e.source),counter,pair:'',files:[]});
      keys.set(part.rows[0],e.recordId);
    }
    for(const m of marks){
      const row:ReviewRow={person:person(m.participant),task:clean(m.task),trial:m.trial,code:clean(m.code),stream:clean(m.stream),
        range:range(m),quote:clean(e?.quote??''),source:clean(e?.source??'Recording'),counter,pair:clean(m.pair??''),files:[]};
      if(m.definition&&m.code)definitions.set(JSON.stringify([row.stream,row.code,m.definition]),{stream:row.stream,code:row.code,definition:clean(m.definition)});
      const run=runs.get(m.run),clip=clips.get(m.clipId);
      // A moved or reassigned clip must not silently point at another range.
      if(run&&sessions.get(run.sessionId)?.participantId===m.participant&&run.participantId===m.participant&&run.task===m.task&&clip?.observationId===m.run&&clip.start===m.start&&clip.end===m.end){
        const rs=sessions.get(run.sessionId)?.recordings??[];
        const current=codedIds(rs,clip);
        for(const [i,r] of rs.entries()){
          if(!current.includes(r.id)||!(m.recordings.includes(r.id)||!m.recordings.length&&rs.length===1))continue;
          const start=m.start+r.offset,end=m.end===undefined?undefined:m.end+r.offset;
          if(!Number.isFinite(start)||start<0||end!==undefined&&(!Number.isFinite(end)||end<=start))continue;
          const file=JSON.stringify([run.sessionId,r.id,r.fileKey??r.src]);
          const key=JSON.stringify([file,start,end]);
          if(!indices.has(key)){
            indices.set(key,files.length);
            const session=sessions.get(run.sessionId)!;
            const fullLabel=[row.person,session.label,'Track '+(i+1),r.label,'Entire file'].filter(Boolean).join(' · ');
            files.push({key,file,recording:r,start,end,fullLabel,label:[row.person,row.task,row.trial?'Attempt '+row.trial:'',row.code,row.range,'Track '+(i+1)+' · '+r.label].filter(Boolean).join(' · ')});
          }
          row.files.push(indices.get(key)!);
        }
      }
      keys.set(row,m.clipId);part.rows.push(row);
    }
    return merge([part],keys);
  }
  doc.title=clean(doc.title);doc.question=clean(doc.question);
  let n=0;
  const traces=doc.findings.map(f=>{
    f.title=clean(f.title);f.interpretation=clean(f.interpretation);
    const items=f.items.map(item=>{
      const a=selected[n++];
      for(const k of ['title','caption','source','quote','note','details','definition','method'] as const)item[k]=clean(item[k]);
      item.rows=item.rows.map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[clean(k),typeof v==='string'?clean(v):v])));
      if(!options.identifiers&&a.evidence)item.source=[person(a.evidence.participant),item.source].filter(Boolean).join(' · ');
      const data=trace(a,item.counter);
      if(options.methods&&a.origins?.marks?.length){
        item.definition=[...new Set(a.origins.marks.filter(m=>m.code&&m.definition).map(m=>clean(m.code+' — '+m.definition)))].join('\n');
      }
      const zones=data.rows.length?a.origins?.zones?.map(z=>({...z,value:clean(z.value)})).filter(z=>data.rows.some(r=>r[z.field]===z.value)):[];
      const recipe=sourceStudy.analysisResults?.find(r=>r.id===a.id)?.recipe;
      let comparison:SavedReadings|undefined;
      if(recipe?.figure==='streams'&&recipe.settings.planComparison){
        const paired=comparePlans(sourceStudy,recipe.settings.planComparison as PlanComparison,queryFromRecipe(recipe)),tasks=[...paired.pairs.values()];
        const p=recipe.settings,metric=(p.mode==='Statistics'||p.mode==='Timeline'?'Overview':p.mode==='Transitions'?p['tracks.edge']??'Transitions':p['tracks.metric']??'Count') as PairMetric;
        const metrics=pairedMetrics(tasks,paired.codes,metric);
        const sides=([0,1] as const).map(side=>trace({...a,evidence:undefined,origins:markOrigins(sourceStudy,tasks.flatMap(t=>t.lanes[side].marks.map(m=>({...m,pair:paired.labels[side]}))))},item.counter)) as [Trace,Trace];
        comparison={labels:paired.labels.map(clean) as [string,string],sides,values:metrics.map(r=>({Measure:clean(r.name),Unit:r.unit.trim(),A:r.values[0],B:r.values[1],
          'B − A':r.values[0]===null||r.values[1]===null?null:r.values[1]!-r.values[0]!,'Difference unit':r.unit==='%'?'pp':r.unit.trim()})),
          basis:clean(`${tasks.length} matched tasks · ${new Set(tasks.map(t=>t.task.participantId)).size} participants · ${paired.denominatorLabel}. Both readings use the same original sample and eligible time. Coverage pools valid eligible seconds; code share uses code assignments. Missing denominators remain missing. Only saved readings can be inspected here.`)};
      }
      return {...data,zones,comparison,unavailable:options.evidence&&!a.evidence&&!data.rows.length
        ?(!a.origins?'This older figure has no saved evidence links.':a.origins.clips.length?'The linked clips are unavailable.':'This result has no clip-level links.') :''};
    });
    return {items,all:merge(items,keys)};
  });
  return {doc,traces,files,definitions:[...definitions.values()]};
}
export type Review=ReturnType<typeof prepareReview>;

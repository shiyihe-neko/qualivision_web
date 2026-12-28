import React from 'react';
import {type MaterialAnnotation as Annotation,type Code} from './model';
import {clipOptions,linkIds,type NewClip} from './sourceEvidence';
import {recordingDisplayNames,recordingLabel} from './recordingEvidence';
import type {Recording} from './model';

export function Seconds({title,start,end,update}:{title:string;start:number;end?:number;update:(start:number,end?:number)=>void}){
  return <div className="se-seconds">
    <label>Start (s)<input type="number" aria-label={title+' start'} min="0" step="any" value={Number.isFinite(start)?start:''} onChange={e=>update(e.target.valueAsNumber,end)}/></label>
    {end!==undefined&&<label>End (s)<input type="number" aria-label={title+' end'} min="0" step="any" value={Number.isFinite(end)?end:''} onChange={e=>update(start,e.target.valueAsNumber)}/></label>}
  </div>
}

type Match=ReturnType<typeof clipOptions>[number];
type Props={preview?:(clip:Match['clip'])=>void;draft:Annotation;options:Match[];recordings:Recording[];target?:string;
  timed:boolean;code:Code;patch:(fields:Partial<Annotation>)=>void;create?:NewClip;propose?:NewClip;
  setCreate:(value?:NewClip)=>void;seek:(t:number)=>void};
export function ExcerptClips({preview,draft,options,recordings,target,timed,code,patch,create,propose,setCreate,seek}:Props){
  const ids=linkIds(draft);
  const targets=propose?.recordingIds??(propose?[propose.recordingId]:[]);
  const mismatch=propose&&!targets.includes(propose.recordingId);
  const existing=options.filter(x=>ids.includes(x.tag.id));
  const otherLinks=ids.filter(id=>!options.some(x=>x.tag.id===id));
  const toggle=(id:string)=>patch({assignmentIds:ids.includes(id)?ids.filter(x=>x!==id):[...ids,id]});
  const suggested=options.filter(x=>!ids.includes(x.tag.id)&&(x.overlap||x.tag.id===target));
  const rest=options.filter(x=>!ids.includes(x.tag.id)&&!suggested.includes(x));
  const choice=(x:Match)=><div className="se-option" key={x.tag.id}>
    <label><input type="checkbox" checked={ids.includes(x.tag.id)} onChange={()=>toggle(x.tag.id)}/>
      <span>{x.range}</span>
      <small className="em-origin">Coded on {x.recording}</small>
      {x.tag.relation?.kind==='choice'&&<small>{x.tag.relation.rank?'Alternative':'Primary'}</small>}
    </label>
    <button type="button" className="qv-text-button" onClick={()=>preview?preview(x.clip):seek(x.clip.start)}>{preview?'Preview':'View'}</button>
  </div>;
  if(!options.length&&!propose&&!ids.length)return null;
  return <div className="se-links">
    <div className="se-link-title"><strong>Link clips</strong><small>{ids.length?ids.length+' selected':'Optional'}</small>
      {propose&&!create&&<button className="qv-text-button" disabled={mismatch} onClick={()=>setCreate(propose)}>+ Create clip</button>}
    </div>
    {mismatch&&<small className="em-mismatch">To create a clip, select {recordingLabel(recordings,propose.recordingId)} under Code on.</small>}
    <div className="se-link-scroll">
      {existing.map(choice)}
      {suggested.length>0&&<><small>{suggested.some(x=>!x.overlap)?'Selected on timeline':'Overlapping this excerpt'}</small>{suggested.map(choice)}</>}
      {rest.length>0&&<details><summary>{timed?'Other times':'Choose clips'} · {rest.length}</summary>{rest.map(choice)}</details>}
      {otherLinks.length>0&&<details><summary>Outside this view · {otherLinks.length}</summary>
        <small>Links to other tasks or unavailable clips are preserved.</small>

      </details>}
    </div>
    {create&&<div className="se-new-clip"><div className="se-link-title"><strong>New {code.kind==='point'?'event':'clip'}</strong>

      <button className="qv-text-button" onClick={()=>setCreate(undefined)}>Cancel clip</button></div>
      <small>Code on · {recordingDisplayNames(recordings,targets)||'No recording selected'}</small>
      <Seconds title="Video"  start={create.start} end={create.end} update={(start,end)=>setCreate({...create,start,end})}/>
      <small>Only the new video mark uses these times.</small>
    </div>}
  </div>
}

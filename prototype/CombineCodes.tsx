import {repeatedTasks,repeatLabel} from './taskRepetitions';
import {conditionTask} from './taskContext';
import React,{useMemo,useState} from 'react';
import {ArrowRight,ArrowRightLeft,Check,X} from 'lucide-react';
import {mergeCodes,mergePreview,selectMatchingClips} from './mergeCodes';
import {bookOf,localStream} from './codeGroups';
import {combineCodes,entries,relations} from './clipRelations';
import {clipRange} from './clipEditing';
import {codedIds,recordingNames} from './recordingEvidence';
import type {Study,Code} from './model';
import {useDraftWarning} from './libraryStorage';
import {Pager,count} from './CodeUsagePanel';

export const combinable=(study:Study,code:Code)=>study.codes.filter(c=>!c.archived&&!c.deletedAt&&!c.synthesizedFrom&&c.id!==code.id&&bookOf(c)===bookOf(code));

export function CombineCodes({study,code,close,save}:{study:Study;code:Code;close:()=>void;save:(s:Study,merge?:{from:Code;to:Code})=>void}){
  const repeats=repeatedTasks(study.observations);
  const [name,rename]=useState(''),[other,choose]=useState(''),[error,warn]=useState('');
  const [apply,mark]=useState(false),[targets,pick]=useState<string[]>([]);
  const [query,search]=useState(''),[page,go]=useState(0);
  const [merge,mode]=useState(false),[reverse,swap]=useState(false);
  const [kind,setKind]=useState<Code['kind']>('interval');
  const second=study.codes.find(c=>c.id===other);
  const from=reverse?second:code,to=reverse?code:second;
  const plan=useMemo(()=>merge&&from&&to?mergePreview(study,from,to):undefined,[study,merge,from,to]);
  useDraftWarning(!!name.trim()||!!other);
  const options=combinable(study,code);
  const {clips,kept}=useMemo(()=>{
    const groups=relations(study,true);
    const tasks=new Map(study.observations.map(o=>[o.id,o]));
    const sessions=new Map(study.sessions.map(s=>[s.id,s.recordings]));
    const skipped=new Set<string>();
    const clips=entries(study).flatMap(({tag,clip,code:c})=>{
      if(!other||![code.id,other].includes(c.id)||tag.alternative)return [];
      const task=tasks.get(clip.observationId);
      if(!task)return [];
      const rel=tag.relation;
      if(rel?.kind==='keep'){skipped.add(rel.id);return []}
      const group=rel&&groups.get(rel.id);
      const rs=sessions.get(task.sessionId)??[];
      const source=recordingNames(rs,codedIds(rs,clip))||'Recording unspecified';
      const context=[task.participantId,conditionTask(task,study),repeatLabel(repeats,task.id)].filter(Boolean).join(' · ');
      return [{id:tag.id,clipId:clip.id,group:rel?.id,rank:rel?.rank,kind:c.kind,context,caption:c.label+' · '+clipRange(clip)+' · '+source,
        primary:group?.[0].code.label??c.label}];
    });
    return {clips,kept:skipped.size};
  },[study,code,other]);
  const chosen=new Set(targets);
  const selected=clips.filter(c=>chosen.has(c.id));
  const locked=new Set(selected.map(c=>c.group).filter(Boolean));
  const selectedClips=new Set(selected.map(c=>c.clipId));
  const mixed=new Set(clips.map(c=>c.kind)).size>1;
  const rows=clips.filter(c=>(!mixed||c.kind===kind)&&(c.context+' '+c.caption).toLowerCase().includes(query.trim().toLowerCase()));
  const all=apply&&!merge?selectMatchingClips(clips,rows,targets,mixed?kind:undefined):targets;
  const matches=rows.filter(c=>chosen.has(c.id)).length;
  const full=all.length===targets.length&&matches>0;
  const lookup=(id?:string)=>study.codes.find(c=>c.id===id)?.label??'Top level';
  function submit(e:React.FormEvent){
    e.preventDefault();
    try{
      if(merge){
        if(from&&to&&plan&&!plan.issues.length)save(mergeCodes(study,from.id,to.id),{from,to});
      }else save(combineCodes(study,[code.id,other],name,apply?targets:[]));
    }
    catch(err){warn((err as Error).message)}
  }
  return <div className="qv-modal-backdrop"><form className="qv-modal combine-body" role="dialog" aria-modal="true" aria-label="Combine codes" onSubmit={submit}>
    <button type="button" className="qv-modal-close" aria-label="Close" onClick={close}><X size={18}/></button>
    <h2>Combine codes</h2>
    <div className="combine-modes" role="group" aria-label="Combine method">
      <button type="button" aria-pressed={!merge} onClick={()=>{mode(false);warn('')}}>New parent</button>
      <button type="button" aria-pressed={merge} onClick={()=>{mode(true);warn('')}}>Merge into existing</button>
    </div>
    {(!apply||merge)&&<p>{merge?'Move all uses to one code and archive the other.':'Keep both codes and their evidence. A new parent summarizes their combined coverage.'}</p>}
    <label className="qv-field">{merge?'Merge “'+code.label+'” with':'Combine “'+code.label+'” with'}
      <select required value={other} onChange={e=>{choose(e.target.value);pick([]);mark(false);swap(false);warn('');search('');go(0);setKind('interval')}}>
        <option value="">Choose a code</option>
        {options.map(c=><option key={c.id} value={c.id}>{localStream(c)} · {c.label}</option>)}
      </select>
    </label>
    {merge?plan&&from&&to&&<>
      <div className="merge-direction">
        <div><small>Archive</small><strong><i style={{background:from.color}}/>{from.label}</strong></div>
        <ArrowRight size={17}/>
        <div><small>Keep</small><strong><i style={{background:to.color}}/>{to.label}</strong></div>
        <button type="button" className="qv-text-button" onClick={()=>{swap(!reverse);warn('')}}><ArrowRightLeft size={14}/>Swap</button>
      </div>
      <div className="merge-impact" aria-live="polite">
        <strong>{count(plan.participants,'participant')} · {count(plan.source.length,'clip mark')} · {count(plan.excerpts,'text excerpt')}</strong>
        <p>All uses of “{from.label}” move to “{to.label}” across this codebook. Timing, recordings, notes and evidence links stay in place.</p>
        {!!plan.duplicates.size&&<p>{count(plan.duplicates.size,'duplicate mark')} will be combined. If either mark is primary, the combined mark stays primary.</p>}
        {!!plan.saved&&<p>{count(plan.saved,'saved mark')} will also be updated.</p>}
        {(!!plan.parents.size||!!plan.summaries.size)&&<details><summary>Hierarchy changes · {plan.parents.size+plan.summaries.size}</summary>
          {[...plan.parents].map(([id,parent])=><div key={id}>{lookup(id)} · {from.label} → {lookup(parent)}</div>)}
          {[...plan.summaries.keys()].map(id=><div key={id}>{lookup(id)} will include {to.label} in place of {from.label}.</div>)}
        </details>}
        {!!plan.reviews&&<p className="merge-warning">{count(plan.reviews,'completed task')} will need review before analysis.</p>}
        {plan.issues.map(issue=><small key={issue} role="alert">{issue}</small>)}
      </div>
    </>:<>
    <label className="qv-field">Parent name<input required value={name} placeholder="Name the new parent" onChange={e=>{rename(e.target.value);warn('')}}/></label>
    {other&&<div className="parent-apply">
      {!!clips.length&&<label><input type="checkbox" checked={apply} onChange={e=>{mark(e.target.checked);pick([]);go(0);search('')}}/>Add the parent as an alternative on selected clips</label>}
      {!apply&&<small>Summary only. No clips will change.</small>}
      {apply&&<>
        <small>One per group, primary first. Manual choices and original timing stay intact.</small>
        {mixed&&<label>Clip type<select value={kind} onChange={e=>{setKind(e.target.value as Code['kind']);pick([]);go(0)}}>
          <option value="interval">Durations</option><option value="point">Points</option></select></label>}
        <input className="cu-logsearch" type="search" aria-label="Find clips" placeholder="Participant, task, code or recording" value={query} onChange={e=>{search(e.target.value);go(0)}}/>
        <div className="combine-select">
          <label><input type="checkbox" ref={el=>{if(el)el.indeterminate=matches>0&&!full}} checked={full}
            disabled={!matches&&all.length===targets.length} onChange={e=>{
              const filtered=new Set(rows.map(c=>c.id));
              pick(e.target.checked?all:targets.filter(id=>!filtered.has(id)));
            }}/>{query.trim()?'Select all matches':'Select all'} ({matches+all.length-targets.length})</label>
          <small aria-live="polite">{targets.length} selected</small>
          {!!targets.length&&<button type="button" className="qv-text-button" onClick={()=>pick([])}>Clear all</button>}
        </div>
        <div className="combine-clips" key={page+query}>
          {rows.slice(page*6,page*6+6).map(c=><label key={c.id}>
            <input type="checkbox" checked={chosen.has(c.id)} disabled={!chosen.has(c.id)&&(selectedClips.has(c.clipId)||!!c.group&&locked.has(c.group)||!!selected.length&&c.kind!==selected[0].kind)}
              onChange={e=>pick(e.target.checked?[...targets,c.id]:targets.filter(id=>id!==c.id))}/>
            <span>{c.context}<small>{c.caption}</small>{c.group&&<small>Primary · {c.primary}</small>}</span>
          </label>)}
          {!rows.length&&<small>No matching clips.</small>}
        </div>
        <Pager page={page} total={rows.length} change={go} size={6}/>

      </>}
      {kept>0&&<small>{count(kept,'group')} marked Keep all will stay unchanged. To switch one, open it in Workspace.</small>}
    </div>}
    </>}
    {error&&<small role="alert">{error}</small>}
    <div className="parent-save"><button type="button" className="qv-text-button" onClick={close}>Cancel</button>
      <button type="submit" className="qv-button qv-primary" disabled={merge?!plan||!!plan.issues.length:!name.trim()||!other||apply&&!targets.length}><Check size={14}/>{merge?from&&to?'Merge '+from.label+' into '+to.label:'Merge codes':apply?'Create parent & add '+count(targets.length,'alternative'):'Create parent'}</button></div>
  </form></div>;
}

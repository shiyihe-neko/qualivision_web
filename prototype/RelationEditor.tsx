import {repeatedTasks,repeatLabel} from './taskRepetitions';
import {conditionTask} from './taskContext';
import React,{useState} from 'react';
import type {Study,Assignment,Recording,Code} from './model';
import {relations,matchingOverlap,groupClips,addReading,unlink,synthesize,setClipParent,type Entry} from './clipRelations';
import {bookOf,localStream,streamKey} from './codeGroups';
import {addClipCode} from './clipChoices';
import {displayClipRange,sourceKey} from './clipEditing';
import Help from './Help';
import {useDraftWarning} from './libraryStorage';
import ParentPicker from './ParentPicker';
import {distinctCodes,parentsFor} from './clipParents';
import {Check,Star,GitBranch,Layers,Split} from 'lucide-react';
import './relations.css';

export function Chip({code}:{code:Code}){
  return <span className="rel-chip"><i style={{background:code.color}}/>{code.label}</span>
}
type Props={study:Study;tag:Assignment;limit:number;commit:(s:Study)=>void;recordings:Recording[];select:(id:string)=>void;
  visible:Set<string>;list:Entry[];adding:boolean;close:()=>void};
export function ClipRelations({study,tag,limit,commit,recordings,select,visible,list,adding,close}:Props){
  const current=list.find(x=>x.tag.id===tag.id)!;
  const grouped=!!tag.relation,kept=tag.relation?.kind==='keep';
  const members=grouped?list.filter(x=>x.tag.relation?.id===tag.relation!.id):[current];
  const others=members.filter(x=>x.tag.id!==tag.id);
  const overlaps=list.filter(x=>!members.includes(x));
  const [mode,open]=useState<'parent'|'pick'|''>('');
  const [ids,pick]=useState<string[]>([]);
  const [name,setName]=useState(''),[codeId,setCode]=useState('');
  const [error,setError]=useState('');
  const [start,from]=useState(String(+current.clip.start.toFixed(3)));
  const [end,to]=useState(String(+Math.min(limit,current.clip.end??current.clip.start+1).toFixed(3)));
  const options=study.codes.filter(c=>!c.textOnly&&!c.archived&&!c.synthesizedFrom&&bookOf(c)===bookOf(current.code)&&!c.variantOf);
  const target=options.find(c=>c.id===codeId);
  const point=(target??current.code).kind==='point';
  const read=(v:string,n?:number)=>n!==undefined&&v===String(+n.toFixed(3))?n:Number(v);
  const begin=read(start,current.clip.start),finish=point?undefined:read(end,current.clip.end);
  const existing=target&&matchingOverlap(list,current,target,begin,finish);
  useDraftWarning(!!name||!!codeId||!!ids.length);
  const codes=distinctCodes(members);
  const parents=parentsFor(study,codes);
  const reset=()=>{open('');close();setError('');setName('');setCode('');pick([])};
  function save(fn:()=>Study){
    try{commit(fn());reset()}catch(e){setError((e as Error).message)}
  }
  function add(){
    const fresh=codeId==='new'?addClipCode(study,current.code,name):undefined;
    const c=fresh?.code??target;
    if(!c||!start||!point&&!end)throw Error('Choose a code and enter its time.');
    if(existing)return groupClips(study,[...memberIds,existing.tag.id],'choice',members[0].tag.id);
    return addReading(fresh?.study??study,tag,c,begin,finish,limit);
  }
  const memberIds=members.map(x=>x.tag.id);
  const together=(kind:'choice'|'keep',selection=memberIds,primary=members[0].tag.id)=>
    save(()=>groupClips(study,selection,kind,primary));
  const timing=(m:Entry)=>{
    const range=displayClipRange(m.clip),source=sourceKey(recordings,m.clip);
    const extra=[localStream(m.code)!==localStream(current.code)&&localStream(m.code),range!==displayClipRange(current.clip)&&range,source!==sourceKey(recordings,current.clip)&&source].filter(Boolean);
    return extra.length?<small>{extra.join(' · ')}</small>:null;
  };
  const chip=(m:Entry)=><button key={m.tag.id} disabled={!visible.has(m.tag.id)} className="rel-peer" onClick={()=>select(m.tag.id)}
    title={(visible.has(m.tag.id)?'Select ':'Outside the current filter · ')+m.code.label+' · '+displayClipRange(m.clip)+' · '+sourceKey(recordings,m.clip)}>
      <Chip code={m.code}/>{timing(m)}</button>;
  const detach=<button className="qv-text-button" onClick={()=>save(()=>unlink(study,tag))} title="Keep each mark as an independent code">Ungroup</button>;
  function decisions(selection:string[],kind?:'keep'|'choice'){
    const many=selection.length>2;
    const lead=kind==='choice'?members[0]:current;
    return <div className="rel-decisions" role="group" aria-label="How to use these marks in Analysis">
      <button type="button" aria-pressed={kind==='keep'} disabled={selection.length<2}
        onClick={()=>{if(kind!=='keep')together('keep',selection,lead.tag.id)}}>
        <Layers size={18}/><span><strong>{many?'Keep all':'Keep both'}</strong><small>Include {many?'every mark':'both marks'} in Analysis</small></span>{kind==='keep'&&<Check size={17}/>}
      </button>
      <button type="button" aria-pressed={kind==='choice'} disabled={selection.length<2}
        onClick={()=>{if(kind!=='choice')together('choice',selection,lead.tag.id)}}>
        <Split size={18}/><span><strong>Group as alternatives</strong><small>Use only {lead.code.label} by default</small></span>{kind==='choice'&&<Check size={17}/>}
      </button>
    </div>
  }
  const primary=(m:Entry)=><button className="qv-text-button" onClick={()=>together('choice',memberIds,m.tag.id)}
    aria-label={'Make '+m.code.label+' primary'} title={'Use '+m.code.label+' in Analysis by default'}><Star size={13}/>Make primary</button>;
  const multi=mode==='pick'&&!adding;
  return <div className="clip-relations" onKeyDown={e=>{if(e.key==='Escape'&&(mode||adding)){e.stopPropagation();reset()}}}>
    {mode==='parent'&&!adding?<ParentPicker study={study} codes={codes} members={members} recordings={recordings} cancel={reset}
      save={(id,label,anchor,convert)=>save(()=>id==='new'?synthesize(study,tag,label,anchor,convert):setClipParent(study,tag,id))}/>:adding?<>
      {!!overlaps.length&&<div className="peer-line">
        <span>Use an existing mark</span>
        {overlaps.map(m=><button key={m.tag.id} className="rel-peer" onClick={()=>together('choice',[...memberIds,m.tag.id])}>
          <Chip code={m.code}/>{timing(m)}</button>)}
      </div>}
      <form className="rel-form" onSubmit={e=>{e.preventDefault();save(add)}}>
        <label>Alternative for this clip<select autoFocus value={codeId} onChange={e=>setCode(e.target.value)} required>
          <option value="">Choose a code</option>{options.map(c=><option key={c.id} value={c.id}>{localStream(c)} · {c.label}</option>)}<option value="new">+ New code</option>
        </select></label>
        <label>{point?'Time (s)':'Start (s)'}<input type="number" step="any" required value={start} onChange={e=>from(e.target.value)}/></label>
        {!point&&<label>End (s)<input type="number" step="any" required value={end} onChange={e=>to(e.target.value)}/></label>}
        {codeId==='new'&&<label>Code name<input required value={name} onChange={e=>setName(e.target.value)}/></label>}
        <button className="qv-button qv-primary" disabled={!codeId}><Check size={14}/>{existing?'Use existing mark':'Add alternative'}</button>
        <button type="button" className="qv-text-button" onClick={reset}>Cancel</button>
      </form>
    </>:multi?<div className="peer-picker">
      <div className="peer-line"><strong>Choose marks to include</strong><Help label="Choose marks">The current mark stays in the group. Keep all counts every member. For alternatives, Analysis uses the primary by default. You can change it afterwards.</Help></div>
      {overlaps.map(m=><label className="rel-row" key={m.tag.id}>
        <input type="checkbox" checked={ids.includes(m.tag.id)} onChange={e=>pick(e.target.checked?[...ids,m.tag.id]:ids.filter(id=>id!==m.tag.id))}/>
        <Chip code={m.code}/><small>{displayClipRange(m.clip)} · {sourceKey(recordings,m.clip)}</small>
      </label>)}
      {!grouped&&decisions([tag.id,...ids])}
      <div className="peer-line peer-tail">
        {grouped&&<button className="qv-button" disabled={!ids.length} onClick={()=>together(tag.relation!.kind,[...memberIds,...ids])}>Add to group</button>}
        <button className="qv-text-button" onClick={reset}>Cancel</button>
      </div>
    </div>:<>
      {grouped&&<>
        {kept?<div className="peer-line"><span>Kept with</span>{others.map(chip)}</div>:
          others.map(m=><div key={m.tag.id} className="peer-line">
            <span>{m===members[0]?'Primary':'Alternative for this clip'}</span>{chip(m)}
            <span className="peer-actions">{m!==members[0]&&primary(m)}
              {m!==members[0]&&members.length>2&&<button className="qv-text-button" title="Keep this mark independently" onClick={()=>save(()=>unlink(study,m.tag,true))}>Separate</button>}
            </span>
          </div>)}
        {!!others.length&&decisions(memberIds,tag.relation!.kind)}
        <div className="peer-line peer-tail">
          {codes.length>1&&<>
            {parents.map(p=><span key={p.id} className="rel-chip parent-badge" title={p.synthesizedFrom?'Combines coverage without moving codes':'Parent in the codebook hierarchy'}>{p.synthesizedFrom?'Summary':'Parent'} <Chip code={p}/></span>)}
            {!codes.some(c=>c.synthesizedFrom)&&<button className="qv-button parent-open" onClick={()=>{setError('');open('parent')}}><GitBranch size={14}/>{parents.length?'Codebook parent options':'Set codebook parent'}</button>}
          </>}
          <span className="peer-actions">
            {members.length>2&&(kept||members[0]!==current)&&<button className="qv-text-button" onClick={()=>save(()=>unlink(study,current.tag,true))}>Separate selected</button>}
            {detach}
          </span>
        </div>
        {!others.length&&<small>Other marks are archived or deleted. Review them in Codebook.</small>}
      </>}
      {!!overlaps.length&&<>
        <div className="peer-line">
          <span>{grouped?'Also overlaps with':'Overlaps with'}</span>{overlaps.map(chip)}
          {(grouped||overlaps.length>1)&&<span className="peer-actions">
            {grouped&&overlaps.length===1?<button className="qv-button" onClick={()=>together(tag.relation!.kind,[...memberIds,overlaps[0].tag.id])}>Add to group</button>:
              <button className="qv-button" onClick={()=>{pick([]);open('pick')}}>{grouped?'Add to group…':'Group marks…'}</button>}
          </span>}
        </div>
        {!grouped&&overlaps.length===1&&decisions([tag.id,overlaps[0].tag.id])}
      </>}
    </>}
    {error&&<div role="alert">{error}</div>}
  </div>
}

export function ReadingFilter({study,picks,setPicks,book,tasks,stream}:{study:Study;stream?:string;book:string;tasks:Set<string>;picks:[string,string][];setPicks:(v:[string,string][])=>void}){
  const repeats=repeatedTasks(study.observations);
  const groups=[...relations(study,true)].filter(([,ms])=>ms.length>1&&ms[0].tag.relation?.kind==='choice'&&tasks.has(ms[0].clip.observationId)&&(!book||bookOf(ms[0].code)===book)&&(!stream||ms.some(m=>streamKey(m.code)===stream)));
  if(!groups.length)return null;
  const selected=new Map(picks);
  const changed=groups.filter(([id,ms])=>ms.slice(1).some(m=>m.tag.id===selected.get(id))).length;
  if(groups.length===1){
    const [id,ms]=groups[0];
    const o=study.observations.find(x=>x.id===ms[0].clip.observationId)!;
    const rs=study.sessions.find(s=>s.id===o.sessionId)?.recordings??[];
    return <label className="qa-choice">Clip choice · {o.participantId} · {o.task}
      <select aria-label="Clip choice" value={ms.find(m=>m.tag.id===selected.get(id))?.tag.id??ms[0].tag.id} onChange={e=>{
        if(e.target.value===ms[0].tag.id)selected.delete(id);else selected.set(id,e.target.value);
        setPicks([...selected]);
      }}>{ms.map((m,i)=><option key={m.tag.id} value={m.tag.id}>{i?'Alternative '+i:'Primary'} · {m.code.label} · {displayClipRange(m.clip)}{rs.length>1?' · '+sourceKey(rs,m.clip):''}</option>)}</select>
    </label>;
  }
  return <details className="rel-analysis"><summary>Clip choices · {changed?changed+' switched':'Primary only'} <span>{groups.length} {groups.length===1?'group':'groups'}</span></summary>
    <div className="rel-line"><small>Try one reading per group here. Workspace stays unchanged.</small>
      <button className="qv-text-button" onClick={()=>{for(const [id] of groups)selected.delete(id);setPicks([...selected])}}>Reset to primary</button>
      <button className="qv-text-button" onClick={()=>{for(const [id,ms] of groups)selected.set(id,ms[1].tag.id);setPicks([...selected])}}>Use first alternatives</button></div>
    {groups.map(([id,ms])=>{
      const o=study.observations.find(x=>x.id===ms[0].clip.observationId)!;
      const rs=study.sessions.find(s=>s.id===o.sessionId)?.recordings??[];
      return <label className="rel-row" key={id}>{[o.participantId,conditionTask(o,study),repeatLabel(repeats,o.id),bookOf(ms[0].code)].filter(Boolean).join(' · ')}
        <select value={ms.some(m=>m.tag.id===selected.get(id))?selected.get(id):ms[0].tag.id} onChange={e=>{if(e.target.value===ms[0].tag.id)selected.delete(id);else selected.set(id,e.target.value);setPicks([...selected])}}>
          {ms.map((m,i)=><option key={m.tag.id} value={m.tag.id}>{i?'Alternative '+i:'Primary'} · {m.code.label} · {displayClipRange(m.clip)}{rs.length>1?' · '+sourceKey(rs,m.clip):''}</option>)}
        </select>
      </label>
    })}
  </details>
}

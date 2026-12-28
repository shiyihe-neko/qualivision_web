import {participantLabel} from './model';
import {repeatedTasks,repeatLabel} from './taskRepetitions';
import {conditionTask} from './taskContext';
import React,{useState} from 'react';
import type {Study,Assignment,Recording,Code} from './model';
import {relations,nearby,matchingOverlap,groupClips,unlink,setAlternatives,type AlternativeScope,addReading,synthesize,setClipParent,type Entry} from './clipRelations';
import {bookOf,streamKey} from './codeGroups';
import {addClipCode} from './clipChoices';
import {clipRange,compactClipRange,timeLabel,overlapLabel,sourceKey} from './clipEditing';
import {sharedInterval} from './clipSegments';
import {useDraftWarning} from './libraryStorage';
import ParentPicker from './ParentPicker';
import {distinctCodes} from './clipParents';
import {Check,Star,Scissors,GitBranch,Ungroup} from 'lucide-react';
import './relations.css';

export function Chip({code}:{code:Code}){
  return <span className="rel-chip"><i style={{background:code.color}}/>{code.label}</span>
}
export type RelationPanel=''|'parent'|'pick';
type AlternativeProps={study:Study;tag:Assignment;limit:number;commit:(s:Study)=>void;close:()=>void};
type Props=Omit<AlternativeProps,'limit'> & {recordings:Recording[];select:(id:string)=>void;
  visible:Set<string>;list:Entry[];panel:RelationPanel;open:(panel:RelationPanel)=>void};
const rangeText=(r:{start:number;end:number})=>timeLabel(r.start)+'–'+timeLabel(r.end);

export function AlternativeForm({study,tag,limit,commit,close}:AlternativeProps){
  const list=React.useMemo(()=>nearby(study,tag).filter(m=>!m.code.archived),[study,tag]);
  const current=list.find(x=>x.tag.id===tag.id)!;
  const members=tag.relation?list.filter(x=>x.tag.relation?.id===tag.relation!.id):[current];
  const lead=members[0];
  const memberIds=members.map(x=>x.tag.id);
  const [name,setName]=useState(''),[codeId,setCode]=useState('');
  const [scope,setScope]=useState<AlternativeScope>('entire');
  const [error,setError]=useState('');
  const [start,from]=useState(String(+current.clip.start.toFixed(3)));
  const [end,to]=useState(String(+Math.min(limit,current.clip.end??current.clip.start+1).toFixed(3)));
  const options=study.codes.filter(c=>!c.textOnly&&!c.archived&&!c.deletedAt&&!c.synthesizedFrom&&bookOf(c)===bookOf(current.code)&&!c.variantOf);
  const target=options.find(c=>c.id===codeId);
  const point=(target??current.code).kind==='point';
  const read=(v:string,n?:number)=>n!==undefined&&v===String(+n.toFixed(3))?n:Number(v);
  const begin=read(start,current.clip.start),finish=point?undefined:read(end,current.clip.end);
  const existing=target&&matchingOverlap(list,current,target,begin,finish);
  const proposed=codeId&&start&&end?sharedInterval([...members.map(m=>m.clip),{start:begin,end:finish}]):undefined;
  useDraftWarning(!!name||!!codeId);
  function add(){
    const fresh=codeId==='new'?addClipCode(study,current.code,name):undefined;
    const c=fresh?.code??target;
    if(!c||!start||!point&&!end)throw Error('Choose a code and enter its time.');
    const apply=proposed?scope:'entire';
    if(existing)return setAlternatives(study,[...memberIds,existing.tag.id],lead.tag.id,apply);
    return addReading(fresh?.study??study,tag,c,begin,finish,limit,apply);
  }
  return <div className="clip-relations">
      <form className="rel-form" onSubmit={e=>{e.preventDefault();try{commit(add());close()}catch(e){setError((e as Error).message)}}}>
        <label>Alternative for {current.code.label}<select autoFocus value={codeId} onChange={e=>{setCode(e.target.value);setScope('entire')}} required>
          <option value="">Choose a code</option>{options.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}<option value="new">+ New code</option>
        </select></label>
        <label>{point?'Time (s)':'Start (s)'}<input type="number" step="any" required value={start} onChange={e=>from(e.target.value)}/></label>
        {!point&&<label>End (s)<input type="number" step="any" required value={end} onChange={e=>to(e.target.value)}/></label>}
        {codeId==='new'&&<label>Code name<input required value={name} onChange={e=>setName(e.target.value)}/></label>}
        {proposed&&<label>Apply to<select value={scope} onChange={e=>setScope(e.target.value as AlternativeScope)}>
          <option value="entire">Entire clips</option><option value="overlap">Overlap only · {rangeText(proposed)}</option>
        </select></label>}
        <button className="qv-button qv-primary" disabled={!codeId}><Check size={14}/>{existing?'Use existing mark':'Add alternative'}</button>
        <button type="button" className="qv-text-button" onClick={close}>Cancel</button>
      </form>
      {error&&<div role="alert">{error}</div>}
  </div>;
}

export function ClipRelations({study,tag,commit,recordings,select,visible,list,panel,open,close}:Props){
  const current=list.find(x=>x.tag.id===tag.id)!;
  const grouped=tag.relation?.kind==='choice';
  const members=grouped?list.filter(x=>x.tag.relation?.id===tag.relation!.id):[current];
  const memberIds=members.map(x=>x.tag.id);
  const canParent=distinctCodes(members).length>1&&!members.some(m=>m.code.synthesizedFrom);
  const others=members.filter(x=>x.tag.id!==tag.id);
  const overlaps=list.filter(x=>!members.includes(x));
  const [ids,pick]=useState<string[]>([]);
  const lead=members[0];
  const [error,setError]=useState('');
  const multi=overlaps.length>1;
  const chosen=[...members,...overlaps.filter(m=>!multi||ids.includes(m.tag.id))];
  const needsSelection=multi&&chosen.length===members.length;
  const common=needsSelection?undefined:sharedInterval(chosen.map(m=>m.clip));
  const differentBounds=chosen.some(m=>m.clip.start!==lead.clip.start||m.clip.end!==lead.clip.end);
  useDraftWarning(!!ids.length);
  function save(fn:()=>Study){
    try{commit(fn());close()}catch(e){setError((e as Error).message)}
  }
  const apply=(marks:Entry[],scope:AlternativeScope)=>save(()=>setAlternatives(study,marks.map(m=>m.tag.id),lead.tag.id,scope));
  function choose(){
    if(!multi&&!common)return apply(chosen,'entire');
    open('pick');
  }
  const chip=(m:Entry)=>{
    const range=clipRange(m.clip),source=sourceKey(recordings,m.clip);
    const extra=[range!==clipRange(current.clip)&&compactClipRange(m.clip,[current.clip,m.clip]),overlapLabel(current.clip,m.clip),
      source!==sourceKey(recordings,current.clip)&&source].filter(Boolean);
    return <button key={m.tag.id} disabled={!visible.has(m.tag.id)} className="rel-peer" onClick={()=>select(m.tag.id)}
      title={(visible.has(m.tag.id)?'Select ':'Outside the current filter · ')+m.code.label+' · '+range+' · '+source}>
      <Chip code={m.code}/>{!!extra.length&&<small>{extra.join(' · ')}</small>}</button>;
  };
  const action=grouped?'Add to alternatives':'Set as alternatives';
  return <div className="clip-relations">
    {panel==='parent'?<ParentPicker study={study} codes={distinctCodes(members)} members={members} recordings={recordings} cancel={close}
      save={(id,label,anchor)=>save(()=>id==='new'?synthesize(study,tag,label,anchor):setClipParent(study,tag,id))}/>:panel==='pick'?<div className="peer-picker">
      <div className="peer-line"><span>Primary</span><Chip code={lead.code}/><small>{clipRange(lead.clip)}</small>
        {(multi?members:chosen).filter(m=>m!==lead).map(m=><React.Fragment key={m.tag.id}><span>Alternative</span><Chip code={m.code}/><small>{clipRange(m.clip)}</small></React.Fragment>)}
      </div>
      {multi&&<div className="peer-options">{overlaps.map(m=><label className="rel-row" key={m.tag.id}>
        <input type="checkbox" checked={ids.includes(m.tag.id)} onChange={e=>pick(e.target.checked?[...ids,m.tag.id]:ids.filter(id=>id!==m.tag.id))}/>
        <Chip code={m.code}/><small>{clipRange(m.clip)} · {sourceKey(recordings,m.clip)}</small>
      </label>)}</div>}
      <div className="rel-scope">
        <button type="button" className="qv-button qv-primary" disabled={needsSelection} onClick={()=>apply(chosen,'entire')}>
          {!needsSelection&&differentBounds?'Entire clips':action}
        </button>
        {common&&<button type="button" className="qv-button" onClick={()=>apply(chosen,'overlap')}>
          <Scissors size={14}/>Overlap only <span>{rangeText(common)}</span>
        </button>}
        <button className="qv-text-button" onClick={close}>Cancel</button>
      </div>
      {common&&<small>Overlap only keeps the remaining portions independent.</small>}
    </div>:<>
      {grouped&&<div className="clip-group-actions">
        <div className="clip-peers">
          {others.map(m=><div key={m.tag.id} className="peer-line">
            <span>{m===members[0]?'Primary':'Alternative'}</span>{chip(m)}
            {m!==members[0]&&<button className="qv-text-button peer-actions" onClick={()=>save(()=>groupClips(study,memberIds,'choice',m.tag.id))}
              title={'Use '+m.code.label+' by default in Analysis.'} aria-label={'Make '+m.code.label+' primary'}><Star size={13}/>Make primary</button>}
          </div>)}
        {!others.length&&<small>Other marks are archived or deleted. Review them in Codebook.</small>}
        </div>
        {!!others.length&&<div className="peer-actions" role="group" aria-label="Alternative actions">
          {canParent&&<button className="qv-text-button" title="Choose a parent code for these codes across the project." aria-label="Set codebook parent" onClick={()=>open('parent')}><GitBranch size={14}/>Set parent</button>}
          {members.length>2&&<button className="qv-text-button" data-hint="Count this mark independently. The others stay grouped as alternatives." onClick={()=>save(()=>unlink(study,tag,true))}>Separate this mark</button>}
          <button className="qv-text-button" data-hint={members.length>2?'Count all marks separately in Analysis. Their timing stays the same.':'Count both marks separately in Analysis. Their timing stays the same.'} onClick={()=>save(()=>unlink(study,tag))}>
            <Ungroup size={14}/>{members.length>2?'Make all independent':'Make both independent'}
          </button>
        </div>}
      </div>}
      {!!overlaps.length&&<div className="peer-line">
        <span>{grouped?'Also overlaps with':'Overlaps with'}</span>
        {multi?<span>{overlaps.length} marks</span>:chip(overlaps[0])}
        <button className="qv-text-button peer-actions" onClick={choose}>{action}</button>
      </div>}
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
    return <label className="qa-choice">Clip choice · {participantLabel(study,o.participantId)} · {conditionTask(o,study)}
      <select aria-label="Clip choice" value={ms.find(m=>m.tag.id===selected.get(id))?.tag.id??ms[0].tag.id} onChange={e=>{
        if(e.target.value===ms[0].tag.id)selected.delete(id);else selected.set(id,e.target.value);
        setPicks([...selected]);
      }}>{ms.map((m,i)=><option key={m.tag.id} value={m.tag.id}>{i?'Alternative '+i:'Primary'} · {m.code.label} · {clipRange(m.clip)}{rs.length>1?' · '+sourceKey(rs,m.clip):''}</option>)}</select>
    </label>;
  }
  return <details className="rel-analysis"><summary>Clip choices · {changed?changed+' switched':'Primary only'} <span>{groups.length} {groups.length===1?'group':'groups'}</span></summary>
    <div className="rel-line"><small>Try one reading per group here. Workspace stays unchanged.</small>
      <button className="qv-text-button" onClick={()=>{for(const [id] of groups)selected.delete(id);setPicks([...selected])}}>Reset to primary</button>
      <button className="qv-text-button" onClick={()=>{for(const [id,ms] of groups)selected.set(id,ms[1].tag.id);setPicks([...selected])}}>Use first alternatives</button></div>
    {groups.map(([id,ms])=>{
      const o=study.observations.find(x=>x.id===ms[0].clip.observationId)!;
      const rs=study.sessions.find(s=>s.id===o.sessionId)?.recordings??[];
      return <label className="rel-row" key={id}>{[participantLabel(study,o.participantId),conditionTask(o,study),repeatLabel(repeats,o.id),bookOf(ms[0].code)].filter(Boolean).join(' · ')}
        <select value={ms.some(m=>m.tag.id===selected.get(id))?selected.get(id):ms[0].tag.id} onChange={e=>{if(e.target.value===ms[0].tag.id)selected.delete(id);else selected.set(id,e.target.value);setPicks([...selected])}}>
          {ms.map((m,i)=><option key={m.tag.id} value={m.tag.id}>{i?'Alternative '+i:'Primary'} · {m.code.label} · {clipRange(m.clip)}{rs.length>1?' · '+sourceKey(rs,m.clip):''}</option>)}
        </select>
      </label>
    })}
  </details>
}

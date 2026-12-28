import React,{useMemo,useState} from 'react';
import {Check,GitBranch,Plus} from 'lucide-react';
import type {Code,Study,Recording} from './model';
import {localStream} from './codeGroups';
import {clipRange} from './clipEditing';
import {recordingNames,codedIds} from './recordingEvidence';
import type {Entry} from './clipRelations';
import {parentPlan} from './clipParents';
import {useDraftWarning} from './libraryStorage';

export default function ParentPicker({study,codes,members,recordings,save,cancel}:{study:Study;codes:Code[];members:Entry[];recordings:Recording[];save:(id:string,name:string,anchor?:string,convert?:boolean)=>void;cancel:()=>void}){
  const [id,choose]=useState(''),[name,setName]=useState('');
  const [annotate,mark]=useState(false),[anchor,setAnchor]=useState(members[0].tag.id),[convert,confirm]=useState(false);
  const kept=members[0].tag.relation?.kind==='keep';
  const adding=id==='new'&&annotate;
  const plans=useMemo(()=>new Map(study.codes.map(p=>[p.id,parentPlan(study,codes,p)])),[study,codes]);
  const other=study.codes.filter(p=>!codes.some(c=>c.id===p.id)&&plans.get(p.id)?.length);
  const changes=plans.get(id);
  const label=(key?:string)=>study.codes.find(c=>c.id===key)?.label??'Top level';
  const summary=study.codes.find(c=>c.id===id)?.synthesizedFrom;
  const mixed=codes.some(c=>localStream(c)!==localStream(codes[0]));
  useDraftWarning(!!id);
  return <form className="parent-picker" onSubmit={e=>{e.preventDefault();save(id,name,adding?anchor:undefined,adding&&kept&&convert)}}>
    <div className="parent-title"><GitBranch size={15}/><strong>Choose a parent</strong><span>Applies to the entire project</span></div>
    <div className="parent-options">
      {codes.filter(c=>plans.get(c.id)!==null).map(c=><button key={c.id} type="button" className="qv-button" aria-pressed={id===c.id}
        disabled={!plans.get(c.id)?.length} onClick={()=>choose(c.id)}><i style={{background:c.color}}/>{c.label}{!plans.get(c.id)?.length?' (current)':''}</button>)}
      {!!other.length&&<select aria-label="Other existing parent" value={other.some(c=>c.id===id)?id:''} onChange={e=>choose(e.target.value)}>
        <option value="">Other existing code…</option>{other.map(c=><option key={c.id} value={c.id}>{c.label}{c.synthesizedFrom?' · Summary':''}</option>)}
      </select>}
      <button type="button" className="qv-button" aria-pressed={id==='new'} onClick={()=>choose('new')}><Plus size={14}/>New parent</button>
    </div>
    {mixed&&<small>These codes belong to different streams. A summary parent can include both without moving them.</small>}
    {id==='new'&&<label>Parent name <input autoFocus required placeholder="Name the new parent" value={name} onChange={e=>setName(e.target.value)}/></label>}
    {id&&(id==='new'||summary?<div className="parent-preview">
      <div><strong>{id==='new'?name.trim()||'New parent':label(id)}</strong> includes {codes.map(c=>c.label).join(' + ')}.</div><small>Existing parents stay in place. Overlapping time counts once.</small>
    </div>:<div className="parent-preview">{changes?.map(({before,after})=><div key={before.id}>
      <strong>{before.label}</strong> · {before.parentId?'Under '+label(before.parentId):'Top level'} → <strong>{after.parentId?'Under '+label(after.parentId):'Top level'}</strong>
    </div>)}<small>Moves these codes in the codebook. Completed streams may need review.</small></div>)}
    {id==='new'&&<div className="parent-apply">
      <label><input type="checkbox" checked={annotate} onChange={e=>{mark(e.target.checked);confirm(false)}}/>Add this parent as an alternative on this clip</label>
      {annotate?<div>
        <label>{kept?'Primary clip and timing':'Copy timing and recording from'}
          <select value={anchor} onChange={e=>{setAnchor(e.target.value);confirm(false)}}>
            {members.map(m=><option key={m.tag.id} value={m.tag.id}>{m.code.label} · {clipRange(m.clip)} · {recordingNames(recordings,codedIds(recordings,m.clip))||'Recording unspecified'}</option>)}
          </select>
        </label>
        {kept?<label className="parent-switch"><input type="checkbox" checked={convert} onChange={e=>confirm(e.target.checked)}/>
          Switch this group from Keep all to alternatives. Analysis will use only {members.find(m=>m.tag.id===anchor)?.code.label} by default.</label>:
          <small>{members[0].code.label} stays primary. Other clips and participants stay unchanged.</small>}
      </div>:<small>Summary only. Existing clips stay unchanged.</small>}
    </div>}
    <div className="parent-save"><button type="button" className="qv-text-button" onClick={cancel}>Cancel</button>
      <button className="qv-button qv-primary" disabled={id==='new'?!name.trim()||annotate&&kept&&!convert:!changes?.length}><Check size={14}/>{adding?'Create parent & add alternative':id==='new'?'Create parent':'Set parent'}</button></div>
  </form>
}

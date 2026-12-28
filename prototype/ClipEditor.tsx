import {ClipCodeActions,ClipCodeForm,type CodePanel} from './ClipCodeActions';
import {ClipLink} from './ClipLink';
import {codedIds,recordingNames} from './recordingEvidence';
import {ClipRelations,type RelationPanel} from './RelationEditor';
import {retime,nearby,groupClips} from './clipRelations';
import {bookOf,groupLabel,canRecode} from './codeGroups';
import React,{useState} from 'react';
import {Check,Trash2,X,Pencil,Star} from 'lucide-react';
import type {Study,Recording} from './model';
import {clipRange,compactClipRange,displayClipRange,codePath,removeMark,sourceKey} from './clipEditing';
import {useDraftWarning} from './libraryStorage';
import {confirmAction} from './dialogs';

type Props={onEditing:(value:boolean)=>void;visible:Set<string>;select:(id:string)=>void;study:Study;assignmentId:string;time:number;limit:number;recordings:Recording[];
  commit:(next:Study)=>void;close:()=>void};

export function ClipEditor({onEditing,visible,select,study,assignmentId,time,limit,recordings,commit,close}:Props){
  const tag=study.assignments.find(a=>a.id===assignmentId)!;
  const clip=study.evidence.find(e=>e.id===tag.evidenceId)!;
  const code=study.codes.find(c=>c.id===tag.codeId)!;
  const [panel,setPanel]=useState<RelationPanel|CodePanel|'edit'>('');
  React.useLayoutEffect(()=>{onEditing(!!panel);return ()=>onEditing(false)},[panel,onEditing]);
  const list=React.useMemo(()=>nearby(study,tag).filter(m=>!m.code.archived&&(m.tag.relation||visible.has(m.tag.id))),[study,tag,visible]);
  const members=tag.relation?list.filter(m=>m.tag.relation?.id===tag.relation!.id):[];
  const main=tag.relation?.kind==='choice'&&list[0].tag.id===tag.id;
  const canPromote=!panel&&tag.relation?.kind==='choice'&&!main;
  const makePrimary=()=>commit(groupClips(study,members.map(m=>m.tag.id),'choice',tag.id));
  const point=clip.end===undefined;
  const coding={study,tag,code,limit,commit};
  const display=(n:number)=>String(+n.toFixed(3));
  const [start,setStart]=useState(display(clip.start)),[end,setEnd]=useState(clip.end===undefined?'':display(clip.end));
  const [choice,setChoice]=useState(code.id);
  const [error,setError]=useState('');
  const from=start===display(clip.start)?clip.start:Number(start);
  const until=clip.end===undefined?undefined:end===display(clip.end)?clip.end:Number(end);
  const changed=choice!==code.id||from!==clip.start||!start||(!point&&until!==clip.end);
  useDraftWarning(!!changed);
  const tags=study.assignments.filter(a=>a.evidenceId===clip.id);
  const others=tags.filter(a=>a.id!==assignmentId);
  const path=(id:string)=>{const c=study.codes.find(c=>c.id===id)!;return codePath(study,c)};
  const sourceIds=codedIds(recordings,clip);
  const sources=recordingNames(recordings,sourceIds);
  const timeHint=[clipRange(clip),sources||sourceKey(recordings,clip)].join(' · ');
  const save=()=>{
    try{
      if(!start||(!point&&!end))throw Error('Enter the time in seconds.');
      const next=retime(study,tag,choice,from,until,limit);
      commit(next);close();
    }catch(e){setError(e instanceof Error?e.message:'Check the clip times.')}
  };
  const remove=async()=>{
    const message=others.length?'Remove “'+code.label+'” from this clip? The other codes, memo and outcome link will stay.':
      'Delete “'+code.label+'” at '+displayClipRange(clip)+'? This also removes the clip’s memo and outcome links. Time notes and recordings stay.';
    if(await confirmAction(message)){commit(removeMark(study,tag));close()}
  };
  const cancel=()=>{
    setPanel('');setStart(display(clip.start));setEnd(clip.end===undefined?'':display(clip.end));setChoice(code.id);setError('');
  };
  const removeTitle=others.length?'Remove this code':'Delete clip';
  return <section className="mark-editor" aria-label="Edit timeline mark" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();if(panel)cancel();else close()}}}>
    <div className="mark-caption">
      <div className="mark-details">
        <i style={{background:code.color}}/><strong title={codePath(study,code)}>{code.label}</strong>
        {tag.relation?.kind==='choice'&&<b className="clip-role">{main&&<Star size={11} fill="currentColor"/>}{main?'Primary':'Alternative'}</b>}
        {groupLabel(code)&&<span className="clip-group-label">{groupLabel(code)}</span>}
        <span title={timeHint} aria-label={timeHint}>{compactClipRange(clip,list.map(m=>m.clip))}</span>
        {recordings.length>1&&sourceIds.length>0&&<span className="clip-sources" title={sources}>{sourceKey(recordings,clip)}</span>}
      </div>
      <div className={canPromote?'clip-tools has-promotion':'clip-tools'} role="group" aria-label="Clip actions">
        {!panel&&<>
          {canPromote&&<button className="qv-text-button" title={'Use '+code.label+' by default in Analysis.'} aria-label={'Make '+code.label+' primary'} onClick={makePrimary}><Star size={14}/>Make primary</button>}
          <button className="qv-icon-button" aria-label="Edit code or timing" title="Edit code or timing" onClick={()=>setPanel('edit')}><Pencil size={15}/></button>
          <ClipLink key={clip.id} project={study.id} id={clip.id} compact/>
          <button className="qv-icon-button remove-mark" title={removeTitle} aria-label={removeTitle} onClick={remove}><Trash2 size={15}/></button>
        </>}
        <button className="qv-icon-button clip-close" aria-label="Close clip editor" title="Close clip editor" onClick={close}><X size={16}/></button>
      </div>
    </div>
    {!panel&&<ClipCodeActions {...coding} clip={clip} open={setPanel}/>}
    {panel==='alternative'||panel==='replace'||panel==='additional'?<ClipCodeForm {...coding} panel={panel} close={cancel}/>:panel!=='edit'?(!!tag.relation||list.length>1||!!panel)&&<ClipRelations key={panel} {...{study,tag,commit,recordings,select,list,visible,panel}} open={setPanel} close={cancel}/> :<form className="clip-edit-form" onSubmit={e=>{e.preventDefault();save()}}>
    <div className="mark-fields">
      <label>Replace code<select aria-label="Replace code" value={choice} onChange={e=>{setChoice(e.target.value);setError('')}}>
        {study.codes.filter(c=>!c.deletedAt&&!c.textOnly&&(!c.synthesizedFrom||c.id===code.id)&&!c.archived&&bookOf(code)===bookOf(c)&&canRecode(study,assignmentId,code,c)&&c.kind===code.kind&&!others.some(a=>a.codeId===c.id)).map(c=><option key={c.id} value={c.id}>{codePath(study,c)}</option>)}
      </select></label>
      <label>{point?'Time (s)':'Start (s)'}<input aria-label={point?'Point time':'Clip start'} type="number" step="0.001" value={start} onChange={e=>{setStart(e.target.value);setError('')}}/></label>
      {!point&&<label>End (s)<input aria-label="Clip end" type="number" step="0.001" value={end} onChange={e=>{setEnd(e.target.value);setError('')}}/></label>}
      {!point&&Number(end)>Number(start)&&<span className="mark-length">{+(Number(end)-Number(start)).toFixed(3)} s</span>}
    </div>
    <div className="mark-playhead">
      <button type="button" className="qv-text-button" onClick={()=>{setStart(display(time));setError('')}}>{point?'Set time here':'Start here'}</button>
      {!point&&<button type="button" className="qv-text-button" onClick={()=>{setEnd(display(time));setError('')}}>End here</button>}
    </div>
    {!!others.length&&!tag.relation&&<p className="shared-timing">This clip also has {others.map(a=>path(a.codeId)).join(', ')}. Changing the time moves all codes{others.some(a=>bookOf(study.codes.find(c=>c.id===a.codeId)!)!==bookOf(code))?' in this group':' on this clip'}.</p>}
    {error&&<div role="alert">{error}</div>}
    <div className="mark-actions">
      <button type="button" className="qv-text-button" onClick={cancel}>Cancel</button>
      <button className="qv-button qv-primary" disabled={!changed}><Check size={14}/>Save changes</button>
    </div>
    </form>}
  </section>
}

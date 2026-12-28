import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {BookOpen,X} from 'lucide-react';
import {ClipButtons,type OpenClip} from './ClipActions';
import {codedIds,preferredSources} from './recordingEvidence';
import {participantLabel,type Study,type Observation,type Evidence} from './model';
import {conditionTask} from './taskContext';
import {repeatedTasks,repeatLabel} from './taskRepetitions';
import {restoreCoding} from './clipRelations';
import {displayClipRange} from './clipEditing';
import {versionsOf,versionDiff,parentName} from './revisionData';
import {streamStatus} from './streamReviews';
import {booksOf,reviewKey} from './codeGroups';
import {confirmBook,decideReview,replacements,reviewQueue,type Decision,type ReviewAdvisor,type ReviewItem,type ReviewTask} from './reviewQueue';
import {EvidencePlayer} from './EvidencePlayer';
import {initialPlayback} from './playback';
import './clipReview.css';

// A provider can be mounted by a future opt-in integration. Without one,
// there is no AI control, request or automatic decision.
export const ReviewAdvisorContext=React.createContext<ReviewAdvisor|null>(null);
type Props={openClip?:OpenClip;study:Study;book:string;task?:Observation;commit:(s:Study)=>void;pause?:()=>void};
const plural=(n:number,word:string)=>n+' '+word+(n===1?'':'s');

export function CompletionControl({study,book,task,commit}:Pick<Props,'study'|'book'|'commit'>&{task:Observation}){
  const done=streamStatus(study,task,book)==='complete';
  return <label className={'stream-complete'+(done?' complete':'')} title={'Mark coding complete for '+book+' in this task'}>
    <input type="checkbox" aria-label={'Mark '+book+' complete'} checked={done}
      onChange={e=>commit(confirmBook(study,task.id,book,e.target.checked))}/>Complete
  </label>;
}

// Keep the task queue independent of the current Evidence search, source and
// sort order. Books with no outstanding changes take up no space.
export function EvidenceReviews(props:Omit<Props,'book'|'task'>&{task:Observation}){
  return <div className="rc-evidence">
    {booksOf(props.study.codes).map(book=><ReviewControl key={book} {...props} book={book}/>)}
  </div>;
}

export function ReviewControl({study,book,task,commit,pause,openClip}:Props){
  const [open,show]=useState(false);
  const groups=useMemo(()=>reviewQueue(study,book,task?.id),[study,book,task?.id]);
  if(!groups.length&&!open)return null;
  const count=new Set(groups.flatMap(g=>g.items.map(i=>i.clip.id))).size;
  const label=count?plural(count,'clip'):plural(groups.length,'task');
  return <div className={'review-control'+(task?'':' rc-library')}>
    {!!groups.length&&<button className="qv-text-button rc-review" type="button"
      title={'Review changes in '+book+' · '+label} onClick={()=>{pause?.();show(true)}}>
      {task&&<><BookOpen size={14}/><strong>{book}</strong> · </>}Review {label}
    </button>}
    {open&&<ReviewDialog {...{study,book,groups,commit,openClip}} close={()=>show(false)}/>}
  </div>;
}

function Advice({study,item}:{study:Study;item:ReviewItem}){
  const advisor=React.useContext(ReviewAdvisorContext);
  const [message,show]=useState('');
  const request=useRef<AbortController>();
  React.useEffect(()=>()=>request.current?.abort(),[]);
  if(!advisor)return null;
  const ask=async()=>{
    request.current?.abort();
    const controller=new AbortController();
    request.current=controller;
    const old=study.codes.find(c=>c.id===item.previousId);
    const before=old&&versionsOf(study,old).find(v=>v.code.version===item.previousVersion)?.code;
    const options=replacements(study,item);
    show('Checking…');
    try{
      const result=await advisor({previous:before?[before.label,before.definition].join(' · '):'',
        current:[item.code.label,item.code.definition].join(' · '),note:item.clip.memo,
        options:options.map(c=>({id:c.id,label:c.label}))},controller.signal);
      if(controller.signal.aborted)return;
      const replacement=options.find(c=>c.id===result.codeId);
      const label=result.action==='apply'?'Apply change':result.action==='keep'?'Keep previous':replacement&&'Replace with '+replacement.label;
      show(label?[label,result.reason].filter(Boolean).join(' · '):'No suggestion');
    }catch{if(!controller.signal.aborted)show('Suggestion unavailable')}
  };
  return <div><button className="qv-text-button" onClick={ask}>Suggest</button> <span role="status">{message}</span></div>;
}

function Change({study,item}:{study:Study;item:ReviewItem}){
  const {code,previousId,previousVersion}=item;
  const old=study.codes.find(c=>c.id===previousId);
  const before=old&&versionsOf(study,old).find(v=>v.code.version===previousVersion)?.code;
  const changes=before?versionDiff(before,code).filter(d=>d.field!=='Name'):[];
  const label=before?.label??old?.label??'Previous code';
  const name=previousId!==code.id||label!==code.label?label+' → '+code.label:code.label;
  return <div className="rc-change">
    <strong><i style={{background:code.color}}/>{name}</strong>
    {previousId===code.id&&<small>v{previousVersion} → v{code.version}</small>}
    {changes.map(d=>{
      const show=(v:string)=>d.field==='Parent'?parentName(study,v):v||'None';
      return <div key={d.field}><span>{d.field}</span> {show(d.before)} → {show(d.after)}</div>;
    })}
  </div>;
}

function changeSummary(study:Study,book:string,task:Observation){
  const prior=task.streamReviews?.findLast(r=>r.stream===book&&r.complete);
  if(!prior)return 'Codebook changed';
  const previous=new Map(prior.versions.map(v=>[v.id,v.version]));
  const current=study.codes.filter(c=>!c.archived&&!c.textOnly&&!c.synthesizedFrom&&reviewKey(c)===book);
  const added=current.filter(c=>!previous.has(c.id)).map(c=>c.label);
  const updated=current.filter(c=>previous.has(c.id)&&previous.get(c.id)!==c.version).map(c=>c.label);
  const removed=prior.versions.filter(v=>!current.some(c=>c.id===v.id)).map(v=>study.codes.find(c=>c.id===v.id)?.label??'Code');
  return [added.length&&'Added '+added.join(', '),removed.length&&'Removed '+removed.join(', '),
    updated.length&&'Updated '+updated.join(', ')].filter(Boolean).join(' · ')||'Coding changed';
}

function ReviewDialog({study,book,groups,commit,close,openClip}:Props&{groups:ReviewTask[];close:()=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [selected,select]=useState<string[]>([]);
  const [preview,play]=useState<{clip:Evidence;task:Observation;item?:ReviewItem}>();
  const [error,setError]=useState('');
  const [undo,remember]=useState<{before:Study;after:Study}>();
  const repeats=useMemo(()=>repeatedTasks(study.observations),[study.observations]);
  useLayoutEffect(()=>{
    const node=dialog.current!;
    node.showModal();
    return ()=>node.close();
  },[]);
  const context=(o:Observation)=>[participantLabel(study,o.participantId),conditionTask(o,study),repeatLabel(repeats,o.id)].filter(Boolean).join(' · ');
  const items=groups.flatMap(g=>g.items);
  const byChange=new Map<string,ReviewItem[]>();
  for(const item of items){
    const key=JSON.stringify([item.previousId,item.previousVersion,item.code.id]);
    if(!byChange.has(key))byChange.set(key,[]);
    byChange.get(key)!.push(item);
  }
  const checked=items.filter(i=>selected.includes(i.tag.id));
  const chosen=checked.length?checked:items;
  const options=useMemo(()=>{
    if(!checked.length)return [];
    let shared=replacements(study,checked[0]);
    for(const item of checked.slice(1)){
      if(!shared.length)break;
      const ids=new Set(replacements(study,item).map(c=>c.id));
      shared=shared.filter(c=>ids.has(c.id));
    }
    return shared;
  },[study,groups,selected]);
  const save=(next:Study)=>{
    remember({before:study,after:next});commit(next);select([]);play(undefined);setError('');
  };
  const apply=(selection:ReviewItem[],action:Decision,target?:string)=>{
    try{save(decideReview(study,book,selection.map(i=>i.tag.id),action,target))}
    catch(e){setError((e as Error).message);play(undefined)}
  };
  const jump=(task:Observation,clip:Evidence,id?:string)=>{
    const recordings=study.sessions.find(s=>s.id===task.sessionId)?.recordings??[];
    close();
    openClip?.(task.id,clip.start,preferredSources(codedIds(recordings,clip),id));
  };
  const player=(task:Observation,clip:Evidence,item?:ReviewItem)=><ClipButtons label={displayClipRange(clip)}
    description={context(task)+' · '+displayClipRange(clip)} play={()=>play({task,clip,item})}
    jump={openClip&&(()=>jump(task,clip))}/>;
  const tasks=groups.filter(g=>g.stale&&!g.items.length);
  return <dialog className="rc-dialog" aria-label={'Review · '+book} ref={dialog}
    onCancel={e=>{e.preventDefault();close()}} onKeyDown={e=>e.stopPropagation()}>
    <header><h2>Review · {book}</h2>
      {undo?.after===study&&<button className="qv-text-button" onClick={()=>{commit(restoreCoding(study,undo.before));remember(undefined);select([]);setError('')}}>Undo</button>}
      <button type="button" className="qv-icon-button" aria-label="Close review" title="Close review" onClick={close}><X size={18}/></button>
    </header>
    <div className="rc-list">
      {[...byChange].map(([key,list])=><section key={key}>
        <Change study={study} item={list[0]}/>
        {list.map(item=><div className="rc-row" key={item.tag.id}>
          <label><input type="checkbox" checked={selected.includes(item.tag.id)} onChange={e=>select(e.target.checked?
            [...selected,item.tag.id]:selected.filter(id=>id!==item.tag.id))}/>
            <span>{context(item.task)}{item.clip.memo&&<small title={item.clip.memo}>{item.clip.memo}</small>}</span>
          </label>
          {player(item.task,item.clip,item)}
        </div>)}
      </section>)}
      {!!tasks.length&&<section><div className="rc-change"><strong>Confirm coding</strong></div>
        {tasks.map(({task,clips})=><div className="rc-task" key={task.id}>
          <div className="rc-row"><div className="rc-context"><strong>{context(task)}</strong>
            <small>{changeSummary(study,book,task)}</small></div>
            <label><input type="checkbox" aria-label={'Mark '+context(task)+' complete'} checked={false}
              onChange={()=>save(confirmBook(study,task.id,book,true))}/>Complete</label>
          </div>
          {!!clips.length&&<div className="rc-times">{clips.map(c=><React.Fragment key={c.id}>{player(task,c)}</React.Fragment>)}</div>}
        </div>)}
      </section>}
      {!groups.length&&<p role="status">No pending reviews.</p>}
    </div>
    {error&&<p role="alert">{error}</p>}
    {!!items.length&&<footer>
      <label><input type="checkbox" checked={checked.length===items.length} onChange={e=>select(e.target.checked?items.map(i=>i.tag.id):[])}/>
        {checked.length?checked.length+' selected':'Select all'}</label>
      {!!options.length&&<select value="" aria-label="Replace code" onChange={e=>apply(checked,'replace',e.target.value)}>
        <option disabled value="">Replace code</option>{options.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}
      </select>}
      <button className="qv-button" disabled={!checked.length&&items.length>1} title="Keep the earlier coding on the selected clips" onClick={()=>apply(chosen,'keep')}>Keep previous</button>
      <button className="qv-button qv-primary" onClick={()=>apply(chosen,'apply')}>{items.length===1?'Apply change':checked.length?'Apply selected':'Apply all'}</button>
    </footer>}
    {preview&&<EvidencePlayer key={preview.clip.id} project={study.id} clip={preview.clip} observation={preview.task}
      recordings={study.sessions.find(s=>s.id===preview.task.sessionId)?.recordings??[]} playback={initialPlayback}
      context={context(preview.task)} jump={openClip&&(id=>jump(preview.task,preview.clip,id))} close={()=>play(undefined)}
      actions={preview.item&&<><Advice study={study} item={preview.item}/>
        {!!replacements(study,preview.item).length&&<select aria-label="Replace code" value="" onChange={e=>apply([preview.item!],'replace',e.target.value)}>
          <option disabled value="">Replace code</option>
          {replacements(study,preview.item).map(c=><option key={c.id} value={c.id}>{c.label}</option>)}
        </select>}
        <button className="qv-button" onClick={()=>apply([preview.item!],'keep')}>Keep previous</button>
        <button className="qv-button qv-primary" onClick={()=>apply([preview.item!],'apply')}>Apply change</button></>}/>}
  </dialog>;
}

import {sameCommandState} from './projectCommands';
import {CommandContext} from './commandContext';
import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {ArrowRight,CheckCircle2,ListChecks,Search,Undo2,X} from 'lucide-react';
import {participantLabel,type Code,type Evidence,type Study} from './model';
import {conditionTask} from './taskContext';
import {repeatLabel,repeatedTasks} from './taskRepetitions';
import {ClipActions,type OpenClip} from './ClipActions';
import {RecodeContext,type RecodeOrigin} from './RecodePicker';
import {matchingClips,matchInput,rankedMatches,recodeClips,type Match,type MatchAdvisor} from './clipRecoding';
import {restoreCoding} from './clipRelations';
import './clipRecode.css';

type Change={area:RecodeOrigin;before:Study;after:Study;from:Code;to:Code;example:Evidence;count:number};
type Props={study:Study;page:string;setStudy:(s:Study)=>void;open:OpenClip;children:React.ReactNode;advisor?:MatchAdvisor};

export function RecodeProvider({study,page,setStudy,open,children,advisor}:Props){
  const [change,show]=useState<Change>(),[review,inspect]=useState(false);
  const commands=React.useContext(CommandContext);
  const current=change&&sameCommandState(change.after,study)?change:undefined;
  const matches=useMemo(()=>current?matchingClips(study,current.from.id,current.to.id):[],[current,study]);
  const dismiss=()=>{show(undefined);inspect(false)};
  useEffect(dismiss,[page,study.id]);
  useEffect(()=>{if(!current&&change)dismiss()},[current,change]);
  function offer(before:Study,after:Study,area:RecodeOrigin){
    if(before.assignments===after.assignments)return;
    const prior=new Map(before.assignments.map(a=>[a.id,a]));
    const changed=after.assignments.filter(a=>{
      const old=prior.get(a.id);
      return old&&old.evidenceId===a.evidenceId&&old.codeId!==a.codeId;
    });
    if(changed.length!==1)return;
    const tag=changed[0];
    const from=before.codes.find(c=>c.id===prior.get(tag.id)?.codeId);
    const to=after.codes.find(c=>c.id===tag.codeId);
    const example=after.evidence.find(e=>e.id===tag.evidenceId);
    if(from&&to&&example)show({before,after,from,to,example,area,count:1});
  }
  function undo(){
    if(!current)return;
    if(commands){if(commands.canUndoCoding)commands.undo();dismiss();return}
    // Undo the data edit while retaining both directions of the audit trail.
    setStudy(restoreCoding(study,current.before));
    dismiss();
  }
  // A timeline edit can be followed up in Evidence without moving the coder
  // away from the playhead or mounting batch controls in Annotations.
  const notice=current&&(current.area!=='annotations'||matches.length>0)?{
    area:current.area==='annotations'?'evidence' as const:current.area,
    taskId:current.area==='annotations'?current.example.observationId:undefined,
    content:<ReplacementNotice change={current} count={matches.length}
    find={()=>inspect(true)} undo={undo} dismiss={dismiss}/>}:undefined;
  return <RecodeContext.Provider value={{notice,offer,save:next=>{
    offer(study,next,page==='codes'?'codebook':'evidence');
    setStudy(next);
  }}}>
    {children}
    {current&&review&&<MatchDialog change={current} rows={matches} advisor={advisor} close={()=>inspect(false)}
      open={(...args)=>{dismiss();open(...args)}} apply={ids=>{
        const after=recodeClips(study,current.from.id,current.to.id,ids);
        setStudy(after);
        show({...current,area:current.area==='annotations'?'evidence':current.area,before:study,after,count:ids.length});
        inspect(false);
      }}/>}
  </RecodeContext.Provider>;
}

function ReplacementNotice({change,count,find,undo,dismiss}:{
  change:Change;count:number;find:()=>void;undo:()=>void;dismiss:()=>void;
}){
  const {from,to}=change;
  const bar=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    if(change.area==='annotations')return;
    // Let the player close and return focus before checking a long, scrolled list.
    const frame=requestAnimationFrame(()=>bar.current?.scrollIntoView({block:'nearest',inline:'nearest'}));
    return ()=>cancelAnimationFrame(frame);
  },[change]);
  return <div ref={bar} className="rc-feedback">
    <div className="rc-result" role="status">
      <CheckCircle2 size={17} aria-hidden/>
      <span>{change.count} {change.count===1?'clip':'clips'} updated</span>
      <strong title={from.label}>{from.label}</strong><ArrowRight size={14} aria-label="to"/><strong title={to.label}>{to.label}</strong>
    </div>
    <div className="rc-next">
      {count>0&&<button type="button" className="qv-button qv-primary" onClick={find}
        title={'Review other clips coded “'+from.label+'” before replacing any of them'}>
        <ListChecks size={16}/>Review similar clips ({count})
      </button>}
      <button type="button" className="qv-text-button" title="Undo the last replacement" onClick={undo}><Undo2 size={15}/>Undo</button>
      <button type="button" className="qv-icon-button" title="Dismiss" aria-label="Dismiss" onClick={dismiss}><X size={16}/></button>
    </div>
  </div>;
}

function MatchDialog({change,rows,open,close,apply,advisor}:{
  change:Change;rows:Match[];open:OpenClip;close:()=>void;apply:(ids:string[])=>void;advisor?:MatchAdvisor;
}){
  const {after:study,from,to,example}=change;
  const dialog=useRef<HTMLDialogElement>(null);
  const [query,search]=useState('');
  const [selected,select]=useState<string[]>([]),[error,fail]=useState('');
  const [order,rank]=useState<readonly string[]>([]);
  useLayoutEffect(()=>{const el=dialog.current!;el.showModal();return ()=>el.close()},[]);
  useEffect(()=>{
    if(!advisor)return;
    const abort=new AbortController();
    advisor(matchInput(from.label,to.label,example,rows),abort.signal)
      .then(ids=>{if(!abort.signal.aborted)rank(ids)}).catch(()=>{ /* Keep the original ordering. */ });
    return ()=>abort.abort();
  },[advisor,from,to,example,rows]);
  const repeats=useMemo(()=>repeatedTasks(study.observations),[study]);
  const ordered=useMemo(()=>rankedMatches(rows,order).map(({tag,clip,task})=>{
    const context=[participantLabel(study,task.participantId),conditionTask(task,study),repeatLabel(repeats,task.id)].filter(Boolean).join(' · ');
    return {tag,clip,task,context};
  }),[rows,order,study,repeats]);
  const term=query.trim().toLowerCase();
  const visible=ordered.filter(r=>!term||[r.context,r.clip.memo].some(v=>v.toLowerCase().includes(term)));
  const checked=new Set(selected);
  const visibleIds=new Set(visible.map(r=>r.tag.id));
  const count=selected.filter(id=>visibleIds.has(id)).length;
  const hidden=selected.length-count;
  return <dialog ref={dialog} className="rc-dialog" aria-label="Review similar clips" onKeyDown={e=>e.stopPropagation()}
    onCancel={e=>{e.preventDefault();close()}}>
    <header><h2>{from.label} → {to.label}</h2>
      <button className="qv-icon-button" aria-label="Close" title="Close" onClick={close}><X size={16}/></button>
    </header>
    <div className="rc-change rc-match-tools">
      <span>Other clips coded “{from.label}” · {visible.length}</span>
      {rows.length>8&&<label><Search size={15}/><input type="search" aria-label="Find clips" placeholder="Participant, task or note" value={query} onChange={e=>search(e.target.value)}/></label>}
    </div>
    <div className="rc-list" key={term}>
      {!visible.length&&<p>No matching clips.</p>}
      {visible.map(({tag,clip,task,context})=>{
        return <div key={tag.id} className="rc-row">
          <label><input type="checkbox" checked={checked.has(tag.id)} onChange={e=>select(e.target.checked?[...selected,tag.id]:selected.filter(id=>id!==tag.id))}/>
            <span>{context}{clip.memo&&<small>{clip.memo}</small>}</span>
          </label>
          <ClipActions {...{study,task,clip,open}}/>
        </div>;
      })}
    </div>
    {error&&<p role="alert">{error}</p>}
    <footer>
      <label><input type="checkbox" disabled={!visible.length} checked={count>0&&count===visible.length}
        ref={el=>{if(el)el.indeterminate=count>0&&count<visible.length}}
        onChange={e=>select(e.target.checked?[...new Set([...selected,...visibleIds])]:selected.filter(id=>!visibleIds.has(id)))}/>
        {term?'Select visible':'Select all'}</label>
      {hidden>0&&<button className="qv-text-button" onClick={()=>search('')}>Show {hidden} hidden {hidden===1?'selection':'selections'}</button>}
      <button className="qv-button" onClick={close}>Cancel</button>
      <button className="qv-button qv-primary" disabled={!selected.length} onClick={()=>{try{apply(selected)}catch(e){fail((e as Error).message)}}}>
        Replace selected{selected.length?' ('+selected.length+')':''}
      </button>
    </footer>
  </dialog>;
}

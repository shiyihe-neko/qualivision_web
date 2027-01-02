import {TextSourceReview} from './SourceReview';
import {anchorIsCurrent} from './sourceVersions';
import {conditionTask} from './taskContext';
import {codedIds,recordingNames,shortRecording,compactFileName,textFileLabel} from './recordingEvidence';
import React,{useState,useRef,useEffect,useMemo} from 'react';
import {createPortal} from 'react-dom';
import {ClockPlus,Tag,PinOff,Trash2,X,Check,Link2} from 'lucide-react';
import {type Evidence,type Material,type MaterialAnnotation as Annotation,type Study,type Observation,clock,uid} from './model';
import {isTaskScript,setPassageTime,readerPassages,passageAtTime,editPassage,patchMaterial,followsTaskClock,type Passage as Line} from './materialContent';
import {Seconds,ExcerptClips} from './ExcerptClips';
import {clipRange} from './clipEditing';
import {materialScope,scopeCaption} from './scopes';
import {repeatedTasks,repeatLabel} from './taskRepetitions';
import {allowsText,interviewTasks,clipOptions,linkIds,excerptTime,overlaps,saveExcerptLinks,type NewClip,textSource} from './sourceEvidence';
import {codeLabel,booksOf,bookOf} from './codeGroups';
import {WorkspaceCodes} from './Codebook';
import {useDraftWarning} from './libraryStorage';
import {confirmAction} from './dialogs';


export type ReadingPosition={top:number;follow:boolean;current?:string};
export type ExcerptDraft={annotation:Annotation;create?:NewClip};
type Props={positions?:Map<string,ReadingPosition>;hideFileName?:boolean;followHost?:HTMLDivElement|null;readTime?:()=>number;outcomeName?:string;pinned?:{unpin:()=>void;height?:number;handle:React.ReactNode};targets?:string[];playClip?:(clip:Evidence,preferred?:string)=>void;target?:{id:string};dismiss?:()=>void;commit?:(s:Study)=>void;drafts?:Map<string,ExcerptDraft>;study:Study;setStudy:React.Dispatch<React.SetStateAction<Study>>;material:Material;observation?:Observation;time:number;seek:(t:number,recordingIds?:string[])=>void;stop:()=>void;notify:(msg:string)=>void;focus?:{id:string}};
export default function TextReader({positions,hideFileName,followHost,readTime,outcomeName,pinned,targets,playClip,target,dismiss,commit,drafts,study,setStudy,material:m,observation:o,time,seek,stop,notify,focus}:Props){
  const [follow,setFollow]=useState(()=>positions?.get(m.id)?.follow??true),[draft,setDraft]=useState<Annotation|undefined>(()=>drafts?.get(m.id)?.annotation),[dirty,mark]=useState(!!drafts?.has(m.id));
  const [create,setNew]=useState<NewClip|undefined>(()=>drafts?.get(m.id)?.create);
  const setCreate=(v?:NewClip)=>{setNew(v);mark(true)};
  const list=useRef<HTMLDivElement>(null);
  const composer=useRef<HTMLDivElement>(null);
  const selectionField=useRef<HTMLTextAreaElement>();
  useEffect(()=>{
    if(!draft)return;
    const host=list.current, row=selectionField.current?.closest('article');
    if(host&&row&&host.contains(row)){
      const bounds=host.getBoundingClientRect(),box=row.getBoundingClientRect();
      if(box.bottom>bounds.bottom||box.top<bounds.top)host.scrollTop+=box.top-bounds.top;
    }
    composer.current?.scrollIntoView({block:'nearest'});
  },[draft?.id,draft?.from,draft?.cueId]);
  const structured=/\.(json|csv|tsv)$/i.test(m.path||m.label);
  const [change,setChange]=useState<{id:string;text:string}>();
  useDraftWarning(!!change);
  const all=useMemo(()=>readerPassages(study,m),[study,m]);
  const aligned=useMemo(()=>textSource(m)==='Transcript'&&!!o&&o.end>o.start&&followsTaskClock(m,o.sessionId)&&all.some(l=>l.start!==undefined),[m,o,all]);
  const canStamp=!!o&&m.sessionId===o.sessionId&&isTaskScript(m)&&o.end>o.start&&
    textSource(m)==='Transcript'&&!m.transcriptSessionId&&!structured&&
    !!study.sessions.find(s=>s.id===m.sessionId)?.recordings.length;
  function stamp(line:Line){
    if(draft||change)return;
    try{
      setStudy(setPassageTime(study,m,line,line.manual?undefined:(readTime?.()??time)));
      if(!line.manual)setFollow(true);
    }catch(error){notify(error instanceof Error?error.message:'Unable to set timestamp.')}
  }
  const hasManual=!!m.passageTimes?.length;
  const inTask=(l:Line)=>!!o&&l.end!>o.start&&l.start!<o.end;
  const lines=aligned?all.filter(l=>l.start===undefined||inTask(l)):all;
  const current=aligned?passageAtTime(lines,time):undefined;
  const lastFollow=useRef(positions?.get(m.id));
  React.useLayoutEffect(()=>{
    const host=list.current;
    if(!positions||!host)return;
    const saved=positions.get(m.id);
    if(saved)host.scrollTop=saved.top;
    const remember=()=>{
      if(host.clientHeight)positions.set(m.id,{top:host.scrollTop,follow,current:current?.id});
    };
    host.addEventListener('scroll',remember);
    return ()=>{remember();host.removeEventListener('scroll',remember)};
  },[m.id,positions,follow,current?.id]);
  const notes=m.annotations??[];
  const codes=study.codes.filter(c=>!c.archived&&!c.deletedAt&&!c.synthesizedFrom);
  const selectedTag=target&&study.assignments.find(a=>a.id===target.id);
  const clip=selectedTag&&study.evidence.find(e=>e.id===selectedTag.evidenceId);
  const chosen=selectedTag&&codes.find(c=>c.id===selectedTag.codeId);
  const canLink=!!(chosen&&o&&clip&&allowsText(chosen,m)&&clipOptions(study,m,{id:'',quote:'selection',codeId:chosen.id,text:''},o).some(x=>x.tag.id===selectedTag?.id));
  const related=(l:Line)=>!!(canLink&&aligned&&clip&&l.start!==undefined&&overlaps(clip.start,clip.end,l.start,l.end!));
  const [preferredBook,setBook]=useState('');
  const available=codes.filter(c=>allowsText(c,m));
  const books=booksOf(available);
  const book=books.includes(preferredBook)?preferredBook:'';
  const choices=available.filter(c=>!book||bookOf(c)===book);
  const code=available.find(c=>c.id===draft?.codeId);
  const matches=useMemo(()=>draft&&code&&o?clipOptions(study,m,draft,o):[],[study,m,draft,code,o]);
  const recordings=study.sessions.find(session=>session.id===o?.sessionId)?.recordings??[];
  const propose=aligned&&m.recordingId&&o&&draft?.start!==undefined&&draft.end!==undefined&&code&&!code.textOnly
    ?{recordingId:m.recordingId,recordingIds:targets,start:Math.max(draft.start,o.start),end:code.kind==='point'?undefined:Math.min(draft.end,o.end)}:undefined;
  useEffect(()=>{
    if(!target||!canLink||dirty)return;
    setDraft(undefined);setNew(undefined);
    const host=list.current,el=host?.querySelector<HTMLElement>('[data-related="true"]');
    if(host&&el)host.scrollTop=el.offsetTop;
  },[target]);
  // Keep a clean editor in sync with an immediate link / unlink from the clip list.
  useEffect(()=>{
    const saved=notes.find(n=>n.id===draft?.id);
    if(!dirty&&saved&&draft&&JSON.stringify(linkIds(saved))!==JSON.stringify(linkIds(draft)))
      setDraft({...draft,assignmentIds:linkIds(saved),assignmentId:undefined});
  },[m.annotations,dirty,draft]);
  useDraftWarning(dirty);
  useEffect(()=>{if(dirty&&draft)drafts?.set(m.id,{annotation:draft,create})},[dirty,draft,drafts,m.id,create]);
  useEffect(()=>{
    // Coming back to a paused recording should not override a manual scroll.
    const previous=lastFollow.current;
    lastFollow.current={top:0,follow,current:current?.id};
    if(previous?.follow&&follow&&previous.current===current?.id)return;
    const host=list.current,el=host?.querySelector<HTMLElement>('[aria-current="true"]');
    if(!follow||draft||change||!host||!el)return;
    if(el.offsetTop<host.scrollTop||el.offsetTop+el.offsetHeight>host.scrollTop+host.clientHeight)host.scrollTop=el.offsetTop-24;
  },[current?.id,follow,!!draft]);
  const begin=(a:Annotation,changed=false)=>{
    if(dirty&&draft){notify('Save or cancel your current excerpt first.');return}
    const cue=anchorIsCurrent(study,m,a)?lines.find(l=>l.id===a.cueId):undefined;
    const timing=cue&&cue.end!>0?excerptTime(a,{start:cue.start!,end:cue.end!}):{};
    const savedCode=available.find(c=>c.id===a.codeId);
    if(savedCode&&book&&bookOf(savedCode)!==book)setBook(bookOf(savedCode));
    stop();setNew(undefined);setDraft({...a,...timing,...(aligned&&cue&&!a.taskId?{taskId:o!.id}:{}),assignmentId:undefined,assignmentIds:linkIds(a)});mark(changed);
  };
  useEffect(()=>{
    const a=notes.find(n=>n.id===focus?.id);
    if(a){begin(a);const host=list.current,el=host?.querySelector<HTMLElement>('[data-focus="true"]');if(el&&host)host.scrollTop=el.offsetTop}
  },[focus]);
  function select(l:Line,from=0,to=l.text.length,link=false){
    const quote=l.text.slice(from,to);
    if(!quote.trim()||dirty)return;
    const already=canLink&&notes.find(a=>a.codeId===chosen?.id&&a.from===l.offset+from&&a.to===l.offset+to&&a.cueId===l.cueId&&a.quote===quote);
    const pending=link&&canLink&&selectedTag?[selectedTag.id]:[];
    if(already){begin({...already,assignmentIds:[...new Set([...linkIds(already),...pending])]},pending.some(id=>!linkIds(already).includes(id)));return}
    begin({...(canLink?{codeId:chosen?.id,assignmentIds:pending}:{}),id:'',text:'',quote,from:l.offset+from,to:l.offset+to,cueId:l.cueId,
      ...(l.start!==undefined&&l.end!>0?{start:Math.max(0,l.start),end:l.end,taskId:aligned?o!.id:undefined}:{})},pending.length>0);
  }
  function patch(a:Partial<Annotation>){
    if(!draft)return;
    const recode="codeId" in a&&draft.codeId!==a.codeId;
    if(recode)setNew(undefined);
    setDraft({...draft,...a,...(recode?{codeVersion:undefined,assignmentIds:[],assignmentId:undefined}:{})});mark(true);
  }
  function finish(){
    // A blurred textarea retains its selection. Clear it so the next drag selects
    // new words instead of dragging the previous excerpt.
    const field=selectionField.current;
    if(field?.isConnected&&field!==document.activeElement){
      field.focus({preventScroll:true});
      field.setSelectionRange(field.selectionEnd,field.selectionEnd);
    }
    selectionField.current=undefined;
    drafts?.delete(m.id);setNew(undefined);setDraft(undefined);mark(false);
  }
  function update(change:(items:Annotation[])=>Annotation[]){
    setStudy(s=>{const target=s.materials?.find(t=>t.id===m.id)??m;return patchMaterial(s,target,{annotations:change(target.annotations??[])})});
    finish();
  }
  function save(){
    if(!draft||(!code&&!draft.text.trim()))return;
    if(draft.codeId&&!code){notify('This code is no longer available. Choose a different code first.');return}
    const a={...draft,text:draft.text.trim(),id:draft.id||uid('annotation'),codeId:code?.id,codeVersion:code?.id===draft.codeId&&draft.codeVersion?draft.codeVersion:code?.version};
    try{
      const next=saveExcerptLinks(study,m,a,o,create?{...create,recordingIds:targets}:undefined);
      if(commit&&create)commit(next);else setStudy(next);
      const timed=aligned&&textSource(m)==='Transcript'&&a.start!==undefined&&a.end!==undefined&&a.end>a.start;
      finish();notify(create?'Clip and excerpt saved':!code?'Note saved':timed?'Transcript coded · '+clock(a.start!)+'–'+clock(a.end!):'Saved to Evidence');
    }catch(e){notify(e instanceof Error?e.message:'Check the selected clips.')}
  }
  const duplicate=draft&&code&&notes.find(n=>n.id!==draft.id&&n.codeId===code.id&&n.cueId===draft.cueId&&n.from===draft.from&&n.to===draft.to&&n.quote===draft.quote);
  function commitLine(l:Line){
    if(change?.id!==l.id)return true;
    try{
      setStudy(editPassage(study,m,l,change.text));
      setChange(undefined);
      return true;
    }catch(error){
      notify(error instanceof Error?error.message:'Unable to edit the passage.');
      setChange(undefined);
      return false;
    }
  }
  function selectWords(field:HTMLTextAreaElement,line:Line){
    const {selectionStart:from,selectionEnd:to,value}=field;
    if(from===to||dirty||!commitLine(line))return;
    selectionField.current=field;
    select({...line,text:value},from,to);
  }
  const followControl=aligned&&<label className="sp-follow" title="Scroll to the current passage during playback">
    <input type="checkbox" aria-label="Follow video" checked={follow} onChange={e=>setFollow(e.target.checked)}/>
    <span>Follow<span> video</span></span>
  </label>;
  const documentBody=<>
    <TextSourceReview {...{study,setStudy,notify}} material={m}/>
    {followHost&&followControl&&createPortal(followControl,followHost)}
    {(!hideFileName||(aligned&&!followHost)||textSource(m)==='Interview'||pinned)&&<div className="se-caption">
      {(!hideFileName||pinned)&&<span title={m.path||m.label}>{hideFileName?'Transcript':compactFileName(outcomeName||textFileLabel(m))}</span>}
      {textSource(m)==='Interview'&&<small>{materialScope(m)==='participant'?'All tasks':scopeCaption(m)}</small>}
      {!followHost&&followControl}
      {pinned&&<button className="qv-icon-button" title="Return to the source panel" aria-label={'Unpin '+m.label} onClick={pinned.unpin}><PinOff size={15}/></button>}
    </div>}
    {chosen&&clip&&<div className="se-target">
      <span><i style={{background:chosen.color}}/>{chosen.label} · {clipRange(clip)}</span>
      <button className="qv-icon-button" aria-label="Clear selected clip" onClick={dismiss}><X size={14}/></button>
      <small title={recordingNames(recordings,codedIds(recordings,clip))}>Coded on {codedIds(recordings,clip).map(id=>shortRecording(recordings,id)).join(' + ')||'unspecified recording'}</small>
      {!draft&&<small>{canLink?'Choose Link excerpt, review the selected clips and save.':'This source is unavailable for the selected clip.'}</small>}
    </div>}
    <div data-structured={structured} data-manual={hasManual} className={'se-lines'+(draft&&!pinned?' composing':'')} ref={list}>
      {!lines.length&&<p className="se-hint">No text in this section.</p>}
      {lines.map(l=>{
        const saved=notes.filter(a=>anchorIsCurrent(study,m,a)&&(l.cueId?a.cueId===l.cueId:!a.cueId&&a.from!==undefined&&a.from>=l.offset&&a.from<l.offset+l.text.length));
        const value=change?.id===l.id?change.text:l.text;
        return <article key={l.id} data-timed={l.start!==undefined||canStamp} aria-current={l.id===current?.id} data-related={related(l)} data-focus={saved.some(a=>a.id===focus?.id)}>
          <div className="se-passage-tools">
            {l.start===undefined&&canStamp&&<button type="button" className="se-add-time" disabled={!!draft}
              aria-label={'Add timestamp to '+l.text.slice(0,36)} title={'Set start to current playback time · '+clock(time)}
              onClick={()=>stamp(l)}><ClockPlus size={14}/></button>}
            {l.start!==undefined&&<div className="se-time"><button className="se-clock" disabled={!aligned} title={aligned?"Go to this passage":"No linked recording"} onClick={()=>seek(Math.max(o!.start,l.start!),m.recordingId?[m.recordingId]:undefined)}>{clock(Math.max(0,l.start))}</button>
              {l.manual&&canStamp&&<button type="button" className="se-clear-time" title="Remove timestamp"
                aria-label={'Remove timestamp '+clock(Math.max(0,l.start))} disabled={!!draft} onClick={()=>stamp(l)}><X size={12}/></button>}
            </div>}
            <button className="se-mark" title={canLink?'Link excerpt':'Code or annotate the whole passage'} aria-label={canLink?'Link excerpt':'Code / note'} disabled={dirty} onClick={()=>select(l,0,l.text.length,canLink)}>{canLink?<><Link2 size={13}/> Link excerpt</>:<Tag size={14}/>}</button></div>
          <p className="se-copy" data-copy={value}>
            <textarea rows={1} aria-label={'Edit passage '+(l.start===undefined?l.text.slice(0,36):clock(Math.max(0,l.start)))}
              value={value} readOnly={dirty} spellCheck={false}
              onChange={e=>{
                if(!change)stop();
                if(draft)finish();
                setChange(e.target.value===l.text?undefined:{id:l.id,text:e.target.value});
              }}
              onKeyDown={e=>{
                if(e.nativeEvent.isComposing)return;
                if(e.key==='Escape'){e.preventDefault();setChange(undefined)}
                if((e.metaKey||e.ctrlKey)&&['s','Enter'].includes(e.key)){e.preventDefault();e.currentTarget.blur()}
              }}
              onBlur={()=>commitLine(l)}
              onMouseUp={e=>selectWords(e.currentTarget,l)}
              onSelect={e=>{
                // React also emits select for mouseup. Handle it once, including
                // repeated drags over the same words after cancelling.
                if(e.nativeEvent.type!=='mouseup')selectWords(e.currentTarget,l);
              }}/>
          </p>
          {saved.map(a=>{const c=study.codes.find(c=>c.id===a.codeId);
            return <button key={a.id} title={a.quote} disabled={dirty} className="se-chip" onClick={()=>begin(a)}>
              {c&&<i style={{background:c.color}}/>}{c?.label||'Note'}{linkCount(a)>0&&<><Link2 size={12}/>{linkCount(a)}</>}{a.text&&' · '+a.text}</button>})}
        </article>
      })}
    </div>
  </>;
  return <>
    {pinned?<><div className="wp-reader" style={{height:pinned.height}}>{documentBody}</div>{pinned.handle}</>:documentBody}
    {draft&&
      <div className="se-composer" ref={composer}>
        <div className="se-bar"><strong>{draft.id?'Edit excerpt':'Code selection'}</strong><button aria-label="Cancel excerpt" className="qv-icon-button" onClick={finish}><X size={16}/></button></div>
        {draft.quote&&<blockquote data-structured={structured}>{draft.quote}</blockquote>}
        {draft.start!==undefined&&draft.end!==undefined&&<details className="se-timing">
          <summary>Excerpt · {Number.isFinite(draft.start)&&Number.isFinite(draft.end)?clock(draft.start)+'–'+clock(draft.end):'Edit times'}</summary>
          <Seconds title="Excerpt" start={draft.start} end={draft.end} update={(start,end)=>patch({start,end,customTime:true})}/>
          {draft.customTime&&draft.cueId&&<button className="qv-text-button" onClick={()=>{
            const cue=lines.find(l=>l.id===draft.cueId);
            if(cue)patch({customTime:false,start:Math.max(0,cue.start!),end:cue.end});
          }}>Use original times</button>}
        </details>}
        <div className="se-bar">
          {books.length>1&&<select aria-label="Codebook for excerpt" value={book} onChange={e=>setBook(e.target.value)}>
            <option value="">All codebooks</option>{books.map(b=><option key={b}>{b}</option>)}
          </select>}
          <WorkspaceCodes {...{study,setStudy,notify,book}} fromText onSaved={c=>{if(allowsText(c,m)){setBook(bookOf(c));patch({codeId:c.id})}}}/>

        </div>
        <div className="se-palette">{code&&!choices.includes(code)&&<button className="se-chip" aria-pressed="true" onClick={()=>patch({codeId:undefined})}><i style={{background:code.color}}/>{code.label} · {bookOf(code)}<Check size={12}/></button>}{choices.map(c=><button key={c.id} className="se-chip" title={c.definition||codeLabel(c,choices)} aria-pressed={code?.id===c.id} onClick={()=>patch({codeId:code?.id===c.id?undefined:c.id})}>
          <i style={{background:c.color}}/>{codeLabel(c,choices)}{code?.id===c.id&&<Check size={12}/>}</button>)}
          {!choices.length&&<small>Create a code or save a note.</small>}</div>
        {o&&textSource(m)==='Interview'?<InterviewLinks key={draft.id} {...{study,m,draft,patch}} current={o} preview={playClip}/>:code&&o&&<ExcerptClips {...{draft,code,patch,create,setCreate,propose,seek}} options={matches} target={target?.id} timed={aligned}
          recordings={recordings} preview={playClip?e=>playClip(e,m.recordingId??m.scopeRecordingId):undefined}/>}
        {draft.id&&linkIds(notes.find(a=>a.id===draft.id)??draft).length>0&&notes.find(a=>a.id===draft.id)?.codeId!==draft.codeId&&<small>Changing this code will remove its previous clip links.</small>}
        <textarea aria-label="Excerpt note" rows={2} placeholder="Write a note (optional with a code)…" value={draft.text} onChange={e=>patch({text:e.target.value})}/>
        <div className="se-bar">
          {draft.id&&<button className="qv-icon-button" aria-label="Delete excerpt" onClick={async()=>{if(await confirmAction('Remove this annotation? The source and video will stay intact.'))update(items=>items.filter(n=>n.id!==draft.id))}}><Trash2 size={15}/></button>}
          {duplicate&&<button className="qv-text-button" onClick={()=>{finish();const saved=duplicate;setDraft({...saved,text:[saved.text,draft.text].filter(Boolean).join('\n')});mark(true)}}>Edit existing excerpt</button>}
          <button className="qv-button primary" disabled={!!duplicate||!code&&!draft.text.trim()||!!create&&!!targets&&!targets.includes(create.recordingId)} onClick={save}>{create?'Create & link':draft.id?'Save changes':code?'Save excerpt':'Save note'}</button>
        </div>
      </div>}
  </>
}

function linkCount(a:Annotation){return linkIds(a).length+(a.observationIds?.length??0)}
function InterviewLinks({study,m,draft,current,patch,preview}:{
  study:Study;m:Material;draft:Annotation;current:Observation;
  patch:(a:Partial<Annotation>)=>void;preview?:(clip:Evidence)=>void;
}){
  const [id,setId]=useState(current.id);
  const tasks=interviewTasks(study,m,draft);
  const task=tasks.find(t=>t.id===id)??tasks[0];
  if(!task)return null;
  const repeats=repeatedTasks(tasks);
  const whole=new Set(draft.observationIds),marks=new Set(linkIds(draft));
  const related=new Set(study.assignments.filter(a=>marks.has(a.id)).map(a=>a.evidenceId));
  const linked=new Set(study.evidence.filter(e=>related.has(e.id)).map(e=>e.observationId));
  const options=draft.codeId?clipOptions(study,m,draft,task):[];
  function toggle(items:Set<string>,value:string){
    if(items.has(value))items.delete(value);else items.add(value);
    return [...items];
  }
  return <details className="wp-interview">
    <summary>Link tasks or clips{linkCount(draft)>0?' · '+linkCount(draft):''}</summary>
    <select aria-label="Interview task" value={task.id} onChange={e=>setId(e.target.value)}>
      {tasks.map(t=><option key={t.id} value={t.id}>
        {whole.has(t.id)||linked.has(t.id)?'✓ ':''}{[conditionTask(t,study),repeatLabel(repeats,t.id),t.id===current.id?'Current':''].filter(Boolean).join(' · ')}
      </option>)}
    </select>
    <label><input type="checkbox" checked={whole.has(task.id)} onChange={()=>patch({observationIds:toggle(whole,task.id)})}/>Link whole task</label>
    {!options.length&&<small>{draft.codeId?'No clips with this code in this task.':'Select a code to see matching clips.'}</small>}
    {options.map(({clip,tag,range,recording})=><div key={tag.id}>
      <label><input type="checkbox" checked={marks.has(tag.id)} onChange={()=>patch({assignmentIds:toggle(marks,tag.id)})}/>{range} · {recording}</label>
      {task.id===current.id&&preview&&<button className="qv-text-button" onClick={()=>preview(clip)}>Play</button>}
    </div>)}
  </details>
}

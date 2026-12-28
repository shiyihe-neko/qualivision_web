import './codeEditor.css';
import {CombineCodes,combinable} from './CombineCodes';
import {RelationshipHistory} from './RelationshipHistory';
import {UsagePanel,ChangeImpact,count} from './CodeUsagePanel';
import {codeUsage,usageCounts,reviewTasks,restoreDraft} from './codeUsage';
import {versionDiff} from './revisionData';
import RevisionHistory from './RevisionHistory';
import {AlternativeDialog} from './BookComparison';
import {booksOf,defaultBook,streamCollision,bookOf,localStream,colorChoices,similarColors,codeLabel,codeSourceLabel,newCodeScope,codeHierarchy} from './codeGroups';
import Help from './Help';
import {reviseStreams} from './streamReviews';
import {useDraftWarning} from './libraryStorage';
import React, { useState } from 'react';
import { Copy, Archive, ArrowRight, Bookmark, Check, Circle, GitBranch, History, Pencil, Plus, Radio, RotateCcw, X } from 'lucide-react';
import { Code, Study, uid } from './model';
import { requestText, confirmAction } from './dialogs';
import {streamOf} from './outcomes';
import { descendantIds } from './analysisData';

interface Props { study: Study; setStudy: React.Dispatch<React.SetStateAction<Study>>; openEvidence: (id: string, time?: number, recordingIds?: string[]) => void; notify: (s: string) => void }
export default function Codebook({ study, setStudy, openEvidence, notify }: Props) {
  const [historyTarget,setHistoryTarget]=useState<Code>();
  const [selected, setSelected] = useState(study.codes.find(c=>!c.archived)?.id??study.codes[0]?.id??'');
  const [duplicating,duplicate]=useState(false);
  const [combining,combine]=useState(false);
  const [undoMerge,remember]=useState<{before:Study;after:Study;source:string;target:string}>();
  const [hierarchy,manage]=useState(false);
  const [editId,setEditId]=useState<string>();
  const beginEdit=(c?:Code)=>setEditId(c?.id??'');
  const [showArchived, setShowArchived] = useState(false);
  const code = study.codes.find(c => c.id === selected) ?? study.codes[0];
  const [tab, setTab] = useState('usage');
  const [query,search]=useState('');
  const [restore,setRestore]=useState<Code>();
  const [usageVersion,showVersion]=useState<number>();
  const uses=React.useMemo(()=>code?codeUsage(study,code):[],[study,code]);
  const totals=usageCounts(uses);
  const pick=(id:string)=>{setSelected(id);setHistoryTarget(undefined);showVersion(undefined)};
  const openUses=(n?:number)=>{showVersion(n);setTab('usage')};
  if(!code)return <section className="qv-panel start-coding">
    <GitBranch size={28}/><h2>Codebook</h2>
    <button className="qv-button qv-primary" onClick={()=>beginEdit()}><Plus size={15}/>New code</button>
    {editId!==undefined&&<CodeEditor {...{study,setStudy,notify}} close={c=>{if(c)setSelected(c.id);setEditId(undefined)}}/>}
  </section>;
  const parent=study.codes.find(c=>c.id===code.parentId);
  const children=study.codes.filter(c=>c.parentId===code.id);
  const mergedInto=code.archived&&study.revisions.findLast(r=>r.codeId===code.id&&r.merge)?.merge;
  const summaries=study.codes.filter(c=>c.synthesizedFrom?.includes(code.id));
  const conflicts=similarColors(study.codes,code);
  const impact=[count(totals.participants,'participant'),count(totals.clips,'clip'),count(totals.quotes,'excerpt')].join(' · ');
  const completed=reviewTasks(study,code,'complete').length;

  const archive = async () => {
    const reason = await requestText((code.archived?'Restore ':'Archive ')+code.label+' across the project? '+impact+'. '+(code.archived?'The code becomes available again.':'Evidence stays. Analysis skips this code and uses the next active reading where available.')+(completed?' '+count(completed,'completed task')+' in this stream will need review.':'')+' Enter a reason.');
    if (!reason?.trim()) return;
    setHistoryTarget(undefined);setShowArchived(true);setTab('history');
    const after = { ...code, archived: !code.archived, version: code.version + 1 };
    setStudy(p => reviseStreams(p,{ ...p, codes: p.codes.map(c => c.id === code.id ? after : c), revisions: [...p.revisions, { id: uid('revision'), codeId: code.id, at: new Date().toISOString(), reason, before: code, after }] }));
    notify(after.archived ? "Archived. Evidence is kept; default statistics exclude assignments to this code." : "Code restored.");
  };
  const toggleTrash=async()=>{
    if(!code.archived)return;
    if(!code.deletedAt&&!await confirmAction('Move “'+code.label+'” to Deleted? Its history and evidence will stay available for recovery.'))return;
    const at=new Date().toISOString();
    const after={...code,deletedAt:code.deletedAt?undefined:at,version:code.version+1};
    const reason=code.deletedAt?'Restored to archive':'Moved to Deleted';
    setStudy(p=>({...p,codes:p.codes.map(c=>c.id===code.id?after:c),revisions:[...p.revisions,{id:uid('revision'),at,codeId:code.id,before:code,after,reason}]}));
    setShowArchived(true);setHistoryTarget(undefined);setTab('history');notify(reason);
  };
  const book=bookOf(code);
  const books=booksOf(study.codes);
  const inBook=study.codes.filter(c=>bookOf(c)===book);
  const listed=inBook.filter(c=>(showArchived||!c.archived)&&[c.label,bookOf(c),localStream(c)].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const navigate=(c:Code)=>{pick(c.id);search('');if(c.archived)setShowArchived(true)};
  return <>
    <div className="qv-codebook-grid"><section className="qv-panel cu-nav"><div className="qv-panel-heading"><div><GitBranch size={17}/><strong>Codebook</strong></div><button className="qv-icon-button" aria-label="New code" onClick={() => beginEdit()}><Plus size={17}/></button></div>
    <div className="ce-library">
      {books.length>1?<select aria-label="Codebook" value={book} onChange={e=>{
        const next=study.codes.filter(c=>bookOf(c)===e.target.value);
        navigate(next.find(c=>!c.archived)??next[0]);
      }}>{books.map(name=><option key={name}>{name}</option>)}</select>:<strong>{book}</strong>}
      {inBook.some(c=>!c.archived)&&<button className="qv-icon-button" aria-label="Duplicate codebook" title="Duplicate codebook" onClick={()=>duplicate(true)}><Copy size={15}/></button>}
    </div>
    <input type="search" aria-label="Find code" placeholder="Find code" value={query} onChange={e=>search(e.target.value)}/>
    <div className="qv-code-tree">
      {codeHierarchy(listed).ordered.map(c=>
        <button key={c.id} className={'qv-code-tree-item '+(code.id===c.id?'active':'')} aria-pressed={code.id===c.id}
          title={c.definition||c.label} onClick={()=>pick(c.id)}>
          <span style={{background:c.color}}/><strong>{codeLabel(c,listed)}</strong>
          {c.archived&&<small>{c.deletedAt?'Deleted':'Archived'}</small>}
        </button>)}
      {!listed.length&&<p className="cu-empty">No matching codes</p>}
    </div>
    <label className="qv-checkbox"><input type="checkbox" checked={showArchived} onChange={e=>{setShowArchived(e.target.checked);if(!e.target.checked&&code.archived)pick(inBook.find(c=>!c.archived)?.id??code.id)}}/>Show archived &amp; deleted</label></section>
    <section className="qv-panel qv-code-detail"><div className="qv-code-detail-header"><div><h2><i style={{ background: code.color }}/>{codeLabel(code,inBook)}</h2><p>{code.definition || ""}</p>{code.synthesizedFrom?<span className="qv-tag">Summary parent</span>:<>
        {!code.textOnly&&study.sessions.some(s=>s.recordings.length>0)&&<span className="qv-tag">{code.kind==='point'?'Single point':'Time range'}</span>}
        {codeSourceLabel(code)!=='All sources'&&<span className="qv-tag">{codeSourceLabel(code)}</span>}
      </>}{code.archived && <span className={code.deletedAt?"rel-state deleted":"rel-state archived"}>{code.deletedAt?"Deleted":"Archived"}</span>}</div><div className="qv-actions">{code.archived&&<button className="qv-text-button" onClick={toggleTrash}>{code.deletedAt?'Restore to archive':'Move to deleted'}</button>}{!code.deletedAt&&<><button className="qv-button" onClick={() => beginEdit(code)}><Pencil size={14}/>Edit</button><button className="qv-button" onClick={archive}>{code.archived ? <RotateCcw size={14}/> : <Archive size={14}/>}{code.archived ? "Restore" : "Archive"}</button></>}</div></div>
      {mergedInto&&<div className="merge-undo"><span>Previously merged into “{mergedInto.targetLabel}”. Restoring this code only reopens its definition.</span></div>}
      {undoMerge?.after===study&&<div className="merge-undo" role="status">
        <span>Merged {undoMerge.source} into {undoMerge.target}. You can undo this before the next edit or leaving Codebook.</span>
        <button className="qv-text-button" onClick={()=>{setStudy(undoMerge.before);remember(undefined);setTab('usage');notify('Merge undone')}}><RotateCcw size={14}/>Undo merge</button>
      </div>}
      <div className="cu-meta">
        {code.synthesizedFrom?<><span>Includes</span>{study.codes.filter(c=>code.synthesizedFrom?.includes(c.id)).map(c=><button key={c.id} className="qv-text-button" onClick={()=>navigate(c)}>{c.label}</button>)}</>:<span>Parent</span>}
        {!code.synthesizedFrom&&(parent?<button className="qv-text-button" onClick={()=>navigate(parent)}>{parent.label}{parent.archived?' (archived)':''}</button>:<strong>None</strong>)}
        {!!children.length&&<><span>Children</span>{children.map(c=><button key={c.id} className="qv-text-button" onClick={()=>navigate(c)}>{c.label}</button>)}</>}
        {!!summaries.length&&<><span>Included in</span>{summaries.map(c=><button key={c.id} className="qv-text-button" onClick={()=>navigate(c)}>{c.label}{c.archived?' (archived)':''}</button>)}</>}
        {!code.archived&&!code.synthesizedFrom&&<div className="cu-end">
          {combinable(study,code).length>0&&<button className="qv-text-button" onClick={()=>combine(true)}><GitBranch size={14}/>Combine codes</button>}
          <button className="qv-text-button" onClick={()=>manage(true)}>Edit hierarchy</button></div>}
      </div>
      {!code.archived&&!!conflicts.length&&<div className="color-warning">Similar color to {conflicts.map(c=>c.label).join(', ')}<button className="qv-text-button" onClick={()=>beginEdit(code)}>See colors</button></div>}
      <div className="qv-tabs">
        <button className={tab==='usage'?'active':''} onClick={()=>openUses()}><Bookmark size={15}/>Usage <span>{uses.length}</span></button>
        <button className={tab==='history'?'active':''} onClick={()=>{setHistoryTarget(undefined);setTab('history')}}><History size={15}/>Code changes</button>
        <button className={tab==='relations'?'active':''} onClick={()=>setTab('relations')}><GitBranch size={15}/>Clip groups <span>{new Set(uses.flatMap(r=>r.group?[r.group]:[])).size}</span></button>
      </div>
      {tab==='relations'?<div className="rel-section"><RelationshipHistory key={code.id} study={study} code={code} open={openEvidence}/></div>
      :tab==='history'?<RevisionHistory key={JSON.stringify([code.id,code.version,historyTarget?.version])} study={study} code={code}
        usage={uses} inspect={openUses} restore={snapshot=>{setRestore(snapshot);beginEdit(code)}}
        initialVersion={historyTarget?.id===code.id?historyTarget.version:undefined}
        select={snapshot=>{pick(snapshot.id);setHistoryTarget(snapshot);if(study.codes.find(c=>c.id===snapshot.id)?.archived)setShowArchived(true)}}/>
      :<>
        <div className="cu-intro">{code.synthesizedFrom?'Includes the codes in this summary.':'Direct uses of “'+code.label+'” across participants.'}
          {!!totals.choices&&<button className="qv-text-button" onClick={()=>setTab('relations')}>View {count(totals.choices,'group')} with alternatives <ArrowRight size={13}/></button>}
        </div>
        <UsagePanel key={JSON.stringify([code.id,code.version,usageVersion])} {...{study,code,uses}} open={openEvidence} initialVersion={usageVersion}/>
      </>}
    </section></div>
    {duplicating&&<AlternativeDialog study={study} initial={code.archived?inBook.find(c=>!c.archived)!:code} setStudy={setStudy} close={copy=>{duplicate(false);if(copy)navigate(copy)}}/>}
    {combining&&<CombineCodes study={study} code={code} close={()=>combine(false)} save={(next,merge)=>{
      if(merge)remember({before:study,after:next,source:merge.from.label,target:merge.to.label});
      setStudy(next);combine(false);navigate(merge?.to??next.codes.at(-1)!);setTab('history');notify(merge?'Codes merged · Source archived':'Parent created · Original codes kept');
    }}/>}
    {hierarchy&&<CodeManager {...{study,setStudy,notify,book}} close={()=>manage(false)} edit={id=>{manage(false);pick(id);setEditId(id)}}/>}
    {editId!==undefined&&<CodeEditor book={book} restore={restore} study={study} setStudy={setStudy} notify={notify} current={study.codes.find(c=>c.id===editId)} close={c=>{if(c){navigate(c);setTab("history");notify("Code saved. Existing evidence stays linked.")}setRestore(undefined);setEditId(undefined)}}/>}
  </>;
}

type EditorProps=Pick<Props,'study'|'setStudy'|'notify'>&{book?:string};
function CodeEditor({book,restore,study,setStudy,notify,current,close,choose,fromText}:EditorProps & {restore?:Code;fromText?:boolean;current?:Code;close:(saved?:Code)=>void;choose?:(id:string)=>void}){
  const [draft,setDraft]=useState<Code>(()=>{
    if(current&&restore)return restoreDraft(study,current,restore);
    if(current)return {...current};
    const fresh:Code={id:uid('code'),label:'',definition:'',...newCodeScope(study,book),
      color:'#7659cd',archived:false,version:1,kind:'interval'};
    return {...fresh,color:colorChoices(study.codes,fresh)[0]??fresh.color};
  });
  const [creatingBook,setCreatingBook]=useState(false);
  const books=booksOf(study.codes);
  if(!books.length)books.push(defaultBook);
  const bookName=draft.book?.trim()??defaultBook;
  const duplicateBook=creatingBook&&books.some(b=>b.toLowerCase()===bookName.toLowerCase());
  const bookError=duplicateBook?'This codebook already exists. Select it from the list.':
    streamCollision(study.codes,draft)?'Choose a different codebook name.':'';
  const changeBook=(name:string)=>{
    const scope=name?newCodeScope(study,name):{book:'',stream:'General'};
    setDraft({...draft,...scope,parentId:undefined});
    setError('');
  };
  const conflicts=similarColors(study.codes,draft);
  const choices=conflicts.length?colorChoices(study.codes,draft):[];
  const linked=!!draft.synthesizedFrom||study.codes.some(c=>c.synthesizedFrom?.includes(draft.id))||study.assignments.some(a=>a.relation&&a.codeId===draft.id)||study.assignments.some(a=>a.alternative&&(a.codeId===draft.id||a.alternative.codeId===draft.id))||!!current?.variantOf||study.codes.some(c=>c.variantOf?.id===draft.id);
  const inVersion=study.codingPlans?.some(p=>p.edits.some(e=>e.marks.some(m=>(m.tag.codeId===draft.id||m.tag.alternative?.codeId===draft.id))||study.assignments.some(a=>a.id===e.source&&a.codeId===draft.id)))||study.streamPairs?.some(p=>p.tasks.some(t=>t.marks.some(side=>side.some(m=>(m.tag.codeId===draft.id||m.tag.alternative?.codeId===draft.id)))));
  const [reason,setReason]=useState(restore?'Restored earlier settings for '+restore.label:'');
  const currentUses=React.useMemo(()=>current?codeUsage(study,current):[],[study,current]);
  const unchanged=current&&!versionDiff(current,{...draft,label:draft.label.trim()}).length;
  useDraftWarning((!!reason.trim())||(current?JSON.stringify(current)!==JSON.stringify(draft):!!(draft.label.trim()||draft.definition.trim()||creatingBook&&bookName)));
  const [error,setError]=useState('');
  const reasonNeeded=!!current&&!reason.trim();
  const save = () => {
    if (unchanged||!bookName||bookError||!draft?.label.trim()||reasonNeeded) return;
    const before = study.codes.find(c => c.id === draft.id) ?? null;
    const after = { ...draft, book:bookOf(draft), stream:draft.stream?.trim()||'General', label: draft.label.trim(), version: before ? before.version + 1 : 1 };
    if(after.parentId&&!study.codes.some(c=>c.id===after.parentId&&streamOf(c)===streamOf(after)&&(!c.textOnly||after.textOnly))){setError('Choose a compatible parent code.');return}
    if (after.parentId && descendantIds(study, after.id).has(after.parentId)) { setError("Parent-child relationships cannot form a cycle."); return; }
    setStudy(p => reviseStreams(p,{ ...p, codes: before ? p.codes.map(c => c.id === after.id ? after : c) : [...p.codes, after], revisions: [...p.revisions, { id: uid('revision'), codeId: after.id, at: new Date().toISOString(), reason: reason.trim()||(fromText?'Created while coding text':'Code created'), before, after }] }));
    close(after);
  };
  const [swatches]=useState(()=>[...new Set([draft.color,...colorChoices(study.codes,draft),'#7659cd','#0070c9','#128478','#d87816','#c74277','#51597e'])].slice(0,7));
  const lockedType=inVersion||linked||study.assignments.some(a=>a.codeId===draft.id);
  const lockedBook=!!current&&(linked||inVersion||!!current.alternativeOf||study.codes.some(c=>c.parentId===current.id||c.alternativeOf?.id===current.id));
  const hasRecordings=study.sessions.some(s=>s.recordings.length>0);
  const limited=codeSourceLabel(draft)!=='All sources';
  const descendants=descendantIds(study,draft.id);
  const parents=study.codes.filter(c=>!creatingBook&&bookOf(c)===bookName&&(!current||streamOf(c)===streamOf(draft))&&(!c.archived||c.id===current?.parentId)
    &&(!c.textOnly||draft.textOnly)&&!c.synthesizedFrom&&!descendants.has(c.id));
  const reasonField=<label className="qv-field">{current?'Reason for change':<span>Creation note <span className="ce-optional">Optional</span></span>}
    <textarea rows={2} placeholder={current?'Why are you making this change?':'Why did you add this code?'} value={reason} onChange={e=>setReason(e.target.value)}/>
  </label>;
  return <div className="qv-modal-backdrop"><section className="qv-modal ce-dialog" role="dialog" aria-modal="true" aria-label={current?'Edit code':'New code'}>
    <div className="ce-title"><h2>{restore?'Restore earlier settings':current?'Edit code':'New code'}</h2>
      <button className="qv-modal-close" aria-label="Close" onClick={()=>close()}><X size={18}/></button>
    </div>
    <div className="ce-body">
      {restore&&<p>Review the name, definition, color and parent. Saving adds an entry to Code changes. {restore.parentId!==restoreDraft(study,current!,restore).parentId?'The old parent is unavailable. The current parent is retained.':''}</p>}{choose&&current&&<label className="qv-field">Code<select aria-label="Code to edit" value={current.id} onChange={e=>choose(e.target.value)}>{study.codes.filter(c=>!c.archived).map(c=><option key={c.id} value={c.id}>{streamOf(c)} · {c.label}</option>)}</select></label>}
      <div className="ce-name">
        <label className="qv-field">Code name<input autoFocus placeholder="e.g. Compare options" value={draft.label} onChange={e=>setDraft({...draft,label:e.target.value})}/></label>

      </div>
      <div className="ce-colors" role="group" aria-label="Color">
        <span>Color</span>
        {swatches.map(color=><button key={color} aria-label={'Select '+color} aria-pressed={draft.color===color}
          style={{backgroundColor:color}} onClick={()=>setDraft({...draft,color})}>{draft.color===color&&<Check size={13}/>}</button>)}
        <label title="Custom color" style={{background:swatches.includes(draft.color)?undefined:draft.color}}>
          <Plus size={14}/><input type="color" aria-label="Custom color" value={draft.color} onChange={e=>setDraft({...draft,color:e.target.value})}/>
        </label>
      </div>
      {!!conflicts.length&&<div className="color-warning" role="status">
      <span>Similar to {conflicts.map(c=>c.label).join(', ')}</span>
      {choices.map(color=><button type="button" key={color} aria-label={'Use color '+color} onClick={()=>setDraft({...draft,color})}><i style={{background:color}}/>{color}</button>)}
    </div>}
      {hasRecordings&&!draft.textOnly&&<div className="ce-type" role="group" aria-label="Recording type" style={{'--swatch':draft.color} as React.CSSProperties}>
        <button disabled={lockedType} aria-pressed={draft.kind==='interval'} onClick={()=>setDraft({...draft,kind:'interval'})}><i/>Time range</button>
        <button disabled={lockedType} aria-pressed={draft.kind==='point'} onClick={()=>setDraft({...draft,kind:'point'})}><i/>Single point</button>
      </div>}
      <label className="qv-field"><span>Definition <span className="ce-optional">Optional</span></span><textarea rows={2} placeholder="When should this code be used?" value={draft.definition} onChange={e=>setDraft({...draft,definition:e.target.value})}/></label>
      {limited&&<div className="ce-legacy-sources">
        <span>Limited to {codeSourceLabel(draft)}</span>
        {study.codes.some(c=>c.id===draft.parentId&&c.textOnly)
          ?<small>Remove the text-only parent to allow all sources.</small>
          :<button type="button" className="qv-text-button" onClick={()=>setDraft({...draft,textOnly:undefined,textSources:undefined})}>Allow all sources</button>}
      </div>}
      <div className="ce-scope">
        <div className="qv-field">
          <span>Codebook</span>
          {creatingBook?<div className="ce-new-book">
            <input aria-label="New codebook name" placeholder="New codebook name" autoFocus value={draft.book??''}
              onChange={e=>setDraft({...draft,book:e.target.value})}/>
            <button type="button" className="qv-icon-button" aria-label="Choose existing codebook" title="Choose existing codebook"
              onClick={()=>{setCreatingBook(false);setDraft({...draft,...(current?{book:bookOf(current),stream:localStream(current),parentId:current.parentId}:newCodeScope(study,book))})}}><X size={14}/></button>
          </div>:<select aria-label="Codebook" value={bookName} disabled={lockedBook}
            title={lockedBook?'This codebook is fixed to preserve linked codes and saved versions.':undefined}
            onChange={e=>{setCreatingBook(!e.target.value);changeBook(e.target.value)}}>
            {books.map(name=><option key={name}>{name}</option>)}
            <option value="">+ New codebook…</option>
          </select>}
        </div>
        <label className="qv-field">Parent code<select disabled={!parents.length} value={draft.parentId??''} onChange={e=>{
          const parent=parents.find(c=>c.id===e.target.value);
          const scope=current?{}:parent?{stream:localStream(parent)}:newCodeScope(study,bookName);
          setDraft({...draft,...scope,parentId:parent?.id});
        }}>
          <option value="">No parent</option>
          {parents.map(c=><option key={c.id} value={c.id}>{codeLabel(c,parents)}</option>)}
        </select></label>
      </div>
      {bookError&&<div role="alert">{bookError}</div>}
      {!current&&reasonField}
      {current&&<><ChangeImpact study={study} code={current} uses={currentUses} draft={draft}/>{reasonField}</>}
      {error&&<div role="alert">{error}</div>}
    </div>
    <div className="ce-actions">
      <button className="qv-button" onClick={()=>close()}>Cancel</button>
      <button className="qv-button qv-primary" disabled={!!(unchanged||!bookName||bookError||!draft.label.trim()||reasonNeeded)} onClick={save}>{current?'Save changes':'Create code'}</button>
    </div>
  </section></div>;
}
export function WorkspaceCodes({book,study,setStudy,notify,onOpen,onSaved,fromText,addOnly}:EditorProps & {addOnly?:boolean;fromText?:boolean;onOpen?:()=>void;onSaved?:(c:Code)=>void}){
  const [manage,setManage]=useState(false);
  const [editId,setEditId]=useState<string>();
  return <div className="qv-actions ws-code-actions">
    <button className="qv-text-button" onClick={()=>{onOpen?.();setEditId('')}}><Plus size={14}/>Add code</button>
    {!addOnly&&study.codes.length>0&&<button className="qv-text-button" onClick={()=>{onOpen?.();setManage(true)}}><GitBranch size={14}/>Manage codes</button>}
    {manage&&editId===undefined&&<CodeManager {...{study,setStudy,notify,book}} edit={setEditId} close={()=>setManage(false)}/>}
    {editId!==undefined&&<CodeEditor book={book} fromText={fromText&&!editId} key={editId} study={study} setStudy={setStudy} notify={notify} current={study.codes.find(c=>c.id===editId)} close={c=>{if(c){onSaved?.(c);notify('Code saved')}setEditId(undefined)}}/>}
  </div>
}

function CodeManager({book,study,setStudy,notify,edit,close}:EditorProps&{edit:(id:string)=>void;close:()=>void}){
  const [changes,change]=useState<Record<string,string>>({});
  const codes=study.codes.map(c=>Object.hasOwn(changes,c.id)?{...c,parentId:changes[c.id]||undefined}:c);
  const books=booksOf(codes);
  const [activeBook,setActiveBook]=useState(book||books[0]);
  const visible=codes.filter(c=>bookOf(c)===activeBook&&!c.archived);
  const draft={...study,codes};
  const pending=codes.filter((c,i)=>c.parentId!==study.codes[i].parentId);
  useDraftWarning(!!pending.length);
  const affected=new Set(pending.flatMap(c=>reviewTasks(study,c,'complete').map(t=>t.id)));

  function save(){
    const revisions=pending.map(c=>{
      const before=study.codes.find(x=>x.id===c.id)!;
      const after={...c,version:before.version+1};
      return {id:uid('revision'),codeId:c.id,at:new Date().toISOString(),before,after,
        reason:c.parentId?'Moved under '+codes.find(x=>x.id===c.parentId)?.label:'Moved to the top level'};
    });
    setStudy(reviseStreams(study,{...study,codes:codes.map(c=>revisions.find(r=>r.codeId===c.id)?.after??c),revisions:[...study.revisions,...revisions]}));
    notify('Code hierarchy saved');close();
  }
  return <div className="qv-modal-backdrop"><section role="dialog" aria-modal="true" aria-label="Manage codes" className="qv-modal ct-manager">
    <button className="qv-modal-close" aria-label="Close manager" onClick={close}><X size={18}/></button>
    <h2>Manage codes</h2>
    <div className="cp-bar">
      {books.length>1&&<select aria-label="Manage codebook" value={activeBook} onChange={e=>setActiveBook(e.target.value)}>{books.map(b=><option key={b}>{b}</option>)}</select>}
      Parent codes
      <Help label="Parent codes">Codes with the same parent are peers. Choose No parent to move a code to the top level. A parent includes its children in Analysis. A change to the hierarchy can require review. Choose alternatives directly on a timeline clip.</Help>
    </div>
    <div className="ct-library">
      <details className="rel-section"><summary>Relationships &amp; history</summary><RelationshipHistory study={study} book={activeBook}/></details>
      {!visible.length&&<p>No active codes</p>}
      {[...new Set(visible.map(streamOf))].map(k=>{
        const group=visible.filter(c=>streamOf(c)===k);
        return <section key={k}>{localStream(group[0])!=='General'&&<h3>{localStream(group[0])}</h3>}
          <div className="ct-code-row"><b>Code</b><b>Parent code</b><span/></div>
          {group.map(c=><div key={c.id} className="ct-code-row">
            <span><i style={{background:c.color}}/>{c.label}{c.textOnly&&<small>Text only</small>}{c.synthesizedFrom&&<small>Parent</small>}</span>
            <select aria-label={'Parent of '+c.label} value={c.parentId??''} onChange={e=>change({...changes,[c.id]:e.target.value})}>
              <option value="">No parent</option>
              {codes.filter(x=>streamOf(x)===k&&!x.synthesizedFrom&&(!x.textOnly||c.textOnly)&&(!x.archived||x.id===c.parentId)&&!descendantIds(draft,c.id).has(x.id)).map(x=><option key={x.id} value={x.id}>{x.label}</option>)}
            </select>
            <button className="qv-text-button" disabled={!!pending.length} aria-label={'Edit '+c.label} onClick={()=>edit(c.id)}><Pencil size={13}/>Edit</button>
          </div>)}
        </section>
      })}
    </div>
    {!!pending.length&&<div className="cu-impact"><strong>Hierarchy · All participants</strong>
      {pending.map(c=><div key={c.id}>{c.label} · {codes.find(x=>x.id===study.codes.find(old=>old.id===c.id)?.parentId)?.label??'No parent'} → {codes.find(x=>x.id===c.parentId)?.label??'No parent'}</div>)}
      <small>Parent totals in Analysis may change. Clip decisions stay the same. {!!affected.size&&count(affected.size,'completed task')+' will need review.'}</small>
    </div>}
    <div className="cp-bar"><button className="qv-text-button" onClick={close}>{pending.length?'Cancel':'Done'}</button>
      {!!pending.length&&<button className="qv-button qv-primary" onClick={save}>Save hierarchy · {pending.length}</button>}</div>
  </section></div>
}

import React,{useRef,useState} from 'react';
import {ArrowRight, Check, ChevronLeft, ChevronRight, FolderOpen, Link2, X} from 'lucide-react';
import {personRole, Batch, Source, Purpose, Layout, layouts, roles, unique, blockKey, templateKey, targetFor, resolve, checks, splitReady, remapBlock, commitBatch, assignTemplate, parseSequences} from './assignment';
import {createBatch, demoBatch, readOnline, readSource, titles} from './batchSources';
import {storeFiles} from './fileStore';
import {Study} from './model';
import {requestText,confirmAction} from './dialogs';
import './batch.css';

type Props={study:Study;setStudy:React.Dispatch<React.SetStateAction<Study>>;close:()=>void;legacy:()=>void;done:(before:Study,next:Study)=>void;demo:boolean};
const message=(e:unknown)=>e instanceof Error?e.message:'Could not import.';
const sections=['Assignments','Task & order','Review'];
const caption=(s:Source)=>[s.participant,s.condition].filter(Boolean).join(' · ');
export default function BatchImport({study,setStudy,close,legacy,done,demo}:Props){
  const [batch,setBatch]=useState<Batch|undefined>(()=>demo?demoBatch():study.assignmentDraft);
  const [step,setStep]=useState(demo?1:0),[layout,setLayout]=useState<Layout>('participant');
  const [links,setLinks]=useState(''),[web,setWeb]=useState(false),[error,setError]=useState(''),[info,setInfo]=useState('');
  const [busy,setBusy]=useState(''),[shared,setShared]=useState(false),[taskText,setTaskText]=useState(batch?.tasks.join(', ')??'');
  const input=useRef<HTMLInputElement>(null), binaries=useRef<{key:string;file:File}[]>([]);
  const [index,setIndex]=useState(0),[page,setPage]=useState(0),[paste,setPaste]=useState('');
  const [scope,setScope]=useState('all'),[byOrder,setByOrder]=useState(false);
  const [partial,setPartial]=useState(false);
  const [reviewScope,setReviewScope]=useState(false);
  const load=async(files?:FileList)=>{
    if(files&&!files.length)return;
    setError('');setBusy('Preparing…');
    try{
      const list=files?Array.from(files).filter(f=>!f.webkitRelativePath.split('/').some(v=>v.startsWith('.')||v==='__MACOSX')):links.split(/\r?\n/).filter(l=>l.trim());
      if(!list.length)throw Error('Select at least one material.');
      const sources:Source[]=[],blobs:{key:string;file:File}[]=[];
      for(const item of list){
        setBusy('Reading '+(sources.length+1)+' / '+list.length);
        const {file,source}=typeof item==='string'?await readOnline(item):{file:item,source:await readSource(item,layout)};
        blobs.push({key:source.fileKey!,file});sources.push(source);
      }
      binaries.current=blobs;
      const b=createBatch(sources,files?layouts[layout]:'Online snapshots');
      if(!b.tasks.length)b.tasks=study.assignmentTemplate?.tasks??[];
      setPartial(false);setBatch(b);setTaskText(b.tasks.join(', '));setIndex(0);setStep(0);setPage(0);setShared(false);setPaste('');setInfo('');
    }catch(e){setError(message(e))}finally{setBusy('')}
  };
  const b=batch;
  const blocks=Array.from(new Map(b?.sources.map(f=>[blockKey(f),f])).values()).sort((a,z)=>caption(a).localeCompare(caption(z),'en',{numeric:true}));
  const current=blocks[index]??blocks[0];
  const active=b?.sources.filter(f=>blockKey(f)===blockKey(current)).sort((a,z)=>a.relative.localeCompare(z.relative,'en',{numeric:true}))??[];
  const {errors,pending,trials}=b?checks(b):{errors:new Map<string,string>(),pending:new Set<string>(),trials:new Map<string,Source[]>()};
  const duplicates=unique(blocks.filter(f=>blocks.some(g=>g.participant===f.participant&&f.condition!==g.condition)||study.participants.some(p=>p.id===f.participant)).map(f=>f.participant));
  const participants=unique(blocks.map(f=>f.participant));
  const tasks=b?.tasks??[];
  const split=b&&(errors.size||pending.size)?splitReady(b):undefined;
  const trialCount=split?checks(split.ready).trials.size:trials.size;
  const orderRows=blocks.filter(f=>b?.sources.some(g=>blockKey(f)===blockKey(g)&&g.purpose!=='pending'&&!personRole(g.purpose)));
  const missingOrder=orderRows.filter(f=>tasks.some(t=>!b?.sequences[blockKey(f)]?.includes(t)));
  const issues=b?.sources.filter(f=>pending.has(f.id)||errors.has(f.id))??[];
  const ordered=[...trials.values()].sort((a,z)=>{
    const group=caption(a[0]).localeCompare(caption(z[0]),'en',{numeric:true});
    const rank=(s:Source)=>{const list=byOrder?b!.sequences[blockKey(s)]:tasks;return list?.indexOf(resolve(s,b!))??-1};
    return group||rank(a[0])-rank(z[0]);
  });
  const change=(patch:Partial<Batch>)=>{setPartial(false);if(b)setBatch({...b,...patch});setError('');setInfo('')};
  const edit=(f:Source,patch:Partial<Source>)=>change({sources:b!.sources.map(s=>s.id===f.id?{...s,...patch}:s)});
  const choose=(i:number)=>{setStep(i);setPage(0);setError('');setInfo('');setReviewScope(false);setPartial(false)};
  function sequence(f:Source,seq:string[]){
    change({sequences:{...b!.sequences,[blockKey(f)]:seq}});
  }
  function useTemplate(saved=false){
    const match=assignTemplate(b!,blockKey(current),scope==='condition',saved?study.assignmentTemplate?.slots:undefined);
    change({sources:match.sources});setInfo(match.count+' unassigned files matched by relative path.');
  }
  async function save(draft:boolean){
    if(!b)return;
    setBusy('Saving…');setError('');
    try{
      const next=draft?{...study,assignmentDraft:b}:commitBatch(study,split&&partial?split.ready:b);
      if(!draft&&split&&partial)next.assignmentDraft=split.remaining;
      if(!draft&&!b.demo&&(!partial||!issues.some(f=>active.includes(f)))){
        const slots=Object.fromEntries(active.filter(f=>f.purpose!=='pending').map(f=>[templateKey(f),{purpose:f.purpose,target:f.target}]));
        if(Object.keys(slots).length)next.assignmentTemplate={tasks,slots};
      }
      if(binaries.current.length)await storeFiles(binaries.current);
      if(draft){setStudy(next);close()}else done(study,next);
    }catch(e){setError(message(e))}finally{setBusy('')}
  }
  const navigate=(n:number)=>n>8&&<div className="ba-nav">
    <button className="qv-icon-button" aria-label="Previous page" disabled={!page} onClick={()=>setPage(page-1)}><ChevronLeft size={16}/></button>
    {page+1} / {Math.ceil(n/8)}
    <button className="qv-icon-button" aria-label="Next page" disabled={(page+1)*8>=n} onClick={()=>setPage(page+1)}><ChevronRight size={16}/></button></div>;
  const rename=async()=>{
    const id=await requestText('Project-wide ID for '+caption(current)+'? This changes only this condition in the incoming batch.');
    if(!id)return;
    try{
      const updated=remapBlock(b!,current,id.trim());setShared(false);
      const order=unique(updated.sources.map(f=>caption(f))).sort((a,z)=>a.localeCompare(z,'en',{numeric:true}));
      setIndex(Math.max(0,order.indexOf(caption({...current,participant:id.trim()}))));
      change(updated);
    }catch(e){setError(message(e))}
  };
  const exit=async()=>{if(!b||b.demo||b===study.assignmentDraft||await confirmAction('Close without saving changes to this batch?'))close()};
  return <div className="qv-modal-backdrop"><section className={'qv-modal ba '+(b?'ba-wide':'')} role="dialog" aria-label="Batch assignment" aria-modal="true">
    <button className="qv-modal-close" disabled={!!busy} aria-label="Close batch" onClick={exit}><X size={18}/></button>
    <h2>{b?'Batch assignment':'Import materials'}</h2>
    {!b?<fieldset disabled={!!busy}>
      <div className="switcher"><button aria-pressed={!web} onClick={()=>setWeb(false)}><FolderOpen size={15}/>Local folder</button><button aria-pressed={web} onClick={()=>setWeb(true)}><Link2 size={15}/>Online files</button></div>
      {web?<><label className="qv-field">Paste from a spreadsheet · one file per row
        <small>Participant ⇥ Condition ⇥ Task ⇥ Role ⇥ Filename ⇥ URL</small>
        <textarea rows={5} value={links} onChange={e=>setLinks(e.target.value)} placeholder={'P01\tTool A\tTask A\toutcome\tfinal.png\thttps://…'}/></label>
        <small>Roles: recording, camera, transcript, outcome, shared, interview, interview-outcome, palette, reference, pending. Use direct HTTPS links that allow cross-origin access. Files are downloaded as local copies.</small>
        <button className="qv-button qv-primary" onClick={()=>load()} disabled={!links.trim()}>Download & review</button></>:<>
      <label className="qv-field">Folders inside your selected directory
        <select aria-label="Folder structure" value={layout} onChange={e=>setLayout(e.target.value as Layout)}>{Object.entries(layouts).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label>
      <div className="ba-path">Study / {layouts[layout]} / files</div>
      <input type="file" multiple hidden {...{webkitdirectory:'',directory:''}} ref={input} onChange={e=>{if(e.target.files)void load(e.target.files);if(input.current)input.current.value=''}}/>
      <button className="qv-button qv-primary" onClick={()=>input.current?.click()}><FolderOpen size={16}/>Choose study folder</button>
      <button className="qv-text-button" onClick={legacy}>Single participant or synchronized cameras <ArrowRight size={14}/></button></>}
    </fieldset>:<>
    <div className="ba-bar"><span>{b.label}</span><span>{participants.length} participants · {b.sources.length} files</span></div>
    <div className="ba-tabs">{sections.map((label,i)=><button key={i} aria-pressed={step===i} onClick={()=>choose(i)}>{i+1}　{label}</button>)}</div>
    <fieldset disabled={!!busy}>
    {step===0&&<>
      <div className="ba-fields"><label className="qv-field">Tasks · comma separated
        <input value={taskText} onChange={e=>setTaskText(e.target.value)} onBlur={()=>{
          const values=unique(taskText.split(',').map(t=>t.trim()).filter(Boolean));
          if(JSON.stringify(tasks)!==JSON.stringify(values))change({tasks:values,sequences:{}});
        }} placeholder="Freestyle, Contrast, Theme"/></label>
        <label className="qv-field">Default tool / condition<input value={b.condition} onChange={e=>change({condition:e.target.value})} placeholder="e.g. Color Buddy"/></label></div>
      <div className="ba-bar"><div className="ba-nav"><select aria-label="Participant and condition" value={index} onChange={e=>setIndex(+e.target.value)}>{blocks.map((s,i)=><option key={i} value={i}>{caption(s)}</option>)}</select>
      <button className="qv-icon-button" disabled={!index} aria-label="Previous participant" onClick={()=>setIndex(index-1)}><ChevronLeft size={15}/></button>
      <button className="qv-icon-button" disabled={index===blocks.length-1} aria-label="Next participant" onClick={()=>setIndex(index+1)}><ChevronRight size={15}/></button><button className="qv-text-button" onClick={rename}>Edit ID</button></div>
      <span>{active.length} files · {issues.filter(f=>active.includes(f)).length} to review</span></div>
      <div className="ba-scroll"><table><thead><tr><th>Relative path</th><th>Role</th><th>Assign to</th></tr></thead><tbody>{active.map(f=><tr key={f.id}>
        <td>{f.taskFolder?f.taskFolder+' / ':''}{f.relative}
        {errors.has(f.id)&&<small className="ba-warn">{errors.get(f.id)}</small>}
        {['recording','camera'].includes(f.purpose)&&<label className="ba-time"> <input aria-label={'Seconds for '+f.path} type="number" step="any" min="0" value={+f.duration.toFixed(3)} onChange={e=>edit(f,{duration:+e.target.value})}/> s</label>}</td>
        <td><select aria-label={'Role · '+f.path} value={f.purpose} onChange={e=>edit(f,{purpose:e.target.value as Purpose})}>{roles(f.kind).map(p=><option value={p} key={p}>{titles[p]}</option>)}</select></td>
        <td>{personRole(f.purpose)?'Participant':f.purpose==='pending'?'—':<select aria-label={'Target · '+f.path} value={f.target} onChange={e=>edit(f,{target:e.target.value})}>
          <option value="">Choose…</option>
          <optgroup label="By task">{tasks.map(t=><option key={t} value={targetFor(t)}>{t}</option>)}</optgroup>
          <optgroup label="By execution order">{tasks.map((t,i)=><option key={t} value={'order:'+(i+1)}>Order {i+1}</option>)}</optgroup></select>}</td>
      </tr>)}</tbody></table></div>
      <div className="ba-bar"><div className="ba-nav">
      <select aria-label="Template scope" value={scope} onChange={e=>setScope(e.target.value)}><option value="all">All participants</option><option value="condition">Same condition</option></select>
      <button className="qv-button" onClick={()=>useTemplate()}>Apply matching paths</button></div>
      {study.assignmentTemplate&&<button className="qv-text-button" onClick={()=>useTemplate(true)}>Use saved template</button>}</div>
      <small>Exact paths only. Assigned files stay in place. The selected participant supplies the template for future imports.</small>
    </>}
    {step===1&&<>
      <div className="ba-bar"><b>Actual order per participant and condition</b><span>{missingOrder.length} unspecified</span></div>
      <div className="ba-scroll"><table><thead><tr><th>Participant</th><th>Condition</th><th>Execution order</th><th>Files</th></tr></thead>
      <tbody>{orderRows.slice(page*8,page*8+8).map(f=>{
        const seq=b.sequences[blockKey(f)]??[];
        const files=b.sources.filter(g=>blockKey(g)===blockKey(f));
        const left=files.filter(g=>pending.has(g.id)).length;
        return <tr key={blockKey(f)}><td><b>{f.participant}</b></td><td>{f.condition||b.condition||'—'}</td><td><div className="ba-nav">
        {tasks.map((t,i)=><select aria-label={caption(f)+' · position '+(i+1)} key={t} value={seq[i]??''} onChange={e=>{
          const v=e.target.value;
          const list=tasks.map((_,j)=>seq[j]||'');
          const old=list.indexOf(v);if(v&&old>=0)list[old]=list[i];list[i]=v;
          const remaining=tasks.filter(k=>!list.includes(k));
          if(v&&remaining.length===1)list[list.indexOf('')]=remaining[0];
          sequence(f,list);
        }}><option value="">{i+1} · —</option>{tasks.map(name=><option key={name} value={name}>{i+1} · {name}</option>)}</select>)}
        </div></td><td className={left?'ba-warn':''}>{files.length-left} / {files.length}</td></tr>
      })}</tbody></table></div>
      {navigate(orderRows.length)}
      <details><summary>Paste orders from a spreadsheet</summary>
        <label className="qv-field">ID, optional condition, then tasks in execution order. No header.
        <textarea rows={3} placeholder={'P01\tFreestyle\tContrast\tTheme\nP02\tT\tC\tF'} value={paste} onChange={e=>setPaste(e.target.value)}/></label>
        <button className="qv-button" disabled={!paste.trim()} onClick={()=>{try{change({sequences:parseSequences(paste,b)});setPaste('');setInfo('Order updated.')}catch(e){setError(message(e))}}}>Apply pasted orders</button></details>
      {b.demo&&<small>Simulated D03 · recorded order: Contrast → Freestyle → Theme.</small>}
    </>}
    {step===2&&<>
      <div className="ba-bar"><div className="switcher"><button aria-pressed={!byOrder} onClick={()=>{setByOrder(false);setPage(0)}}>By task</button><button aria-pressed={byOrder} onClick={()=>{setByOrder(true);setPage(0)}}>By order</button></div>
        <span>{trials.size} trials · {b.sources.filter(f=>personRole(f.purpose)).length} participant files</span></div>
      {issues.length>0&&<button className="qv-button" onClick={()=>setReviewScope(!reviewScope)}>{reviewScope?'All trials':'Review '+issues.length+' unresolved files'}</button>}
      {reviewScope&&issues.length?issues.slice(0,12).map(f=><button className="ba-issue" key={f.id} onClick={()=>{setIndex(blocks.findIndex(g=>blockKey(g)===blockKey(f)));const useOrder=f.target.startsWith('order:')&&pending.has(f.id)&&f.purpose!=='pending';choose(useOrder?1:0);if(useOrder)setPage(Math.max(0,Math.floor(orderRows.findIndex(g=>blockKey(g)===blockKey(f))/8)))}}>{f.path} · {errors.get(f.id)??'Pending'} ↗</button>):<>
      <div className="ba-scroll"><table><thead><tr>{['Participant','Task','Order','Recording','Transcript','Outcome'].map(s=><th key={s}>{s}</th>)}</tr></thead>
      <tbody>{ordered.slice(page*8,page*8+8).map(group=>{
        const f=group[0],task=resolve(f,b),i=b.sequences[blockKey(f)]?.indexOf(task)??-1;
        return <tr key={f.id}><td><button className="qv-text-button" onClick={()=>{setIndex(blocks.findIndex(g=>blockKey(g)===blockKey(f)));choose(0)}}>{f.participant} ↗</button><small>{f.condition||b.condition}</small></td><td>{task}</td><td>{i>=0?i+1:'—'}</td>
        {['recording','transcript','outcome'].map(role=><td key={role}>{group.filter(g=>g.purpose===role||(role==='recording'&&g.purpose==='camera')||(role==='outcome'&&g.purpose==='palette')).map(g=>g.label).join(' + ')||'—'}</td>)}</tr>
      })}</tbody></table></div>{navigate(ordered.length)}</>}
      {!!split?.ready.sources.length&&!b.demo&&<label className="ba-confirm"><input type="checkbox" checked={partial} onChange={e=>setPartial(e.target.checked)}/> Import complete blocks only · {trialCount} trials. Keep {split.remaining.sources.length} files in the draft.</label>}
      {!!duplicates.length&&<label className="ba-confirm"><input type="checkbox" checked={shared} onChange={e=>setShared(e.target.checked)}/> {duplicates.length} repeated IDs refer to the same people. Append trials and keep prior data.</label>}
      {!!b.demo&&<small>Preview only · no project data will be changed.</small>}
    </>}
    </fieldset></>}
    {error&&<div className="qv-error" role="alert">{error}</div>}
    {info&&<div className="ba-info" role="status">{info}</div>}
    {busy&&<div role="status">{busy}</div>}
    {b&&<div className="ba-foot"><span className={issues.length?'ba-warn':''}>{b.sources.length-issues.length} / {b.sources.length} ready</span>
      {!b.demo&&<button disabled={!!busy} className="qv-text-button" onClick={()=>save(true)}>Save draft</button>}
      {step===0&&!b.demo&&<button className="qv-text-button" disabled={!!busy} onClick={async()=>{
        if(await confirmAction('Discard this batch and choose new materials? Imported trials will stay unchanged.')){
          if(study.assignmentDraft)setStudy(s=>({...s,assignmentDraft:undefined}));
          setBatch(undefined);binaries.current=[];setError('');setInfo('');
        }
      }}>Discard</button>}
      {step>0&&<button className="qv-button" disabled={!!busy} onClick={()=>choose(step-1)}>Back</button>}
      {step<2?<button className="qv-button qv-primary" onClick={()=>choose(step+1)}>Next <ArrowRight size={15}/></button>:
      <button className="qv-button qv-primary" disabled={!!busy||(!!issues.length&&!partial)||(!shared&&!!duplicates.length&&!b.demo)} onClick={()=>b.demo?close():save(false)}><Check size={15}/>{b.demo?'Finish preview':partial?'Import complete blocks':'Import batch'}</button>}</div>}
  </section></div>
}

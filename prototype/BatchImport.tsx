import NameEditor from './NameEditor';
import {alias,conditionTitle} from './model';
import {taskCount} from './taskRepetitions';
import Help,{AssignmentHeaders} from './Help';
import PlacementFields from './PlacementFields';
import {placement,toSlot,isShared,roleNames} from './scopes';
import {conditionValue,recordingFor} from './assignment';
import React,{useRef,useState} from 'react';
import {ArrowRight, Copy, Check, ChevronLeft, ChevronRight, FolderOpen, Link2, X} from 'lucide-react';
import {Batch, Source, Layout, layouts, unique, blockKey, axisTitle, Axis, targetFor, resolve, checks, splitReady, remapBlock, commitBatch, parseSequences} from './assignment';
import {createBatch, demoBatch, readOnline, readSource} from './batchSources';
import {storeFiles} from './fileStore';
import {Study} from './model';
import {requestText,confirmAction} from './dialogs';
import {useDraftWarning} from './libraryStorage';
import MatchPreview from './MatchPreview';
import {saveRules,sourceTask} from './matching';
import './batch.css';

type Props={study:Study;setStudy:React.Dispatch<React.SetStateAction<Study>>;close:()=>void;single:()=>void;done:(before:Study,next:Study)=>void;demo:boolean};
const message=(e:unknown)=>e instanceof Error?e.message:'Could not import.';
const sections=['Assignments','Task & order','Review'];
const caption=(s:Source)=>[s.participant,s.condition].filter(Boolean).join(' · ');
export default function BatchImport({study,setStudy,close,single,done,demo}:Props){
  const [batch,setBatch]=useState<Batch|undefined>(()=>demo?demoBatch():study.assignmentDraft);
  const [step,setStep]=useState(demo?1:0),[layout,setLayout]=useState<Layout>('participant');
  const [links,setLinks]=useState(''),[web,setWeb]=useState(false),[error,setError]=useState(''),[info,setInfo]=useState('');
  const [busy,setBusy]=useState(''),[shared,setShared]=useState(false),[taskText,setTaskText]=useState(batch?.tasks.join(', ')??'');
  const input=useRef<HTMLInputElement>(null), binaries=useRef<{key:string;file:File}[]>([]);
  const [index,setIndex]=useState(0),[page,setPage]=useState(0),[paste,setPaste]=useState('');
  const existingAxis=conditionTitle(study);
  const [axis,setAxis]=useState<Axis>(existingAxis==='Tool'||existingAxis==='Condition'?existingAxis:'Custom');
  const [custom,setCustom]=useState(axis==='Custom'?existingAxis:'');
  const [taskFilter,filterTask]=useState('');
  const [preview,setPreview]=useState<'current'|'saved'>();
  const [undo,setUndo]=useState<Source[]>();
  const [scope,setScope]=useState('condition'),[byOrder,setByOrder]=useState(false);
  const [partial,setPartial]=useState(false);
  const [naming,setNaming]=useState<string>();
  const [reviewScope,setReviewScope]=useState(false);
  const load=async(files?:FileList)=>{
    if(files&&!files.length)return;
    setError('');setBusy('Preparing…');
    try{
      const list=files?Array.from(files).filter(f=>!f.webkitRelativePath.split('/').some(v=>v.startsWith('.')||v==='__MACOSX')):links.split(/\r?\n/).filter(l=>l.trim());
      if(!list.length)throw Error('Select at least one material.');
      const sources:Source[]=[],blobs:{key:string;file:File}[]=[];
      const identities=new Map<string,string>();
      for(const item of list){
        setBusy('Reading '+(sources.length+1)+' / '+list.length);
        const {file,source}=typeof item==='string'?await readOnline(item,identities):{file:item,source:await readSource(item,layout)};
        blobs.push({key:source.fileKey!,file});sources.push(source);
      }
      binaries.current=blobs;
      const b=createBatch(sources,files?layouts[layout]:'Online snapshots');
      if(files){
        b.layout=layout;
        if(hasLevel){b.axis=axis;b.customLabel=custom.trim()}
      }
      filterTask('');setPreview(undefined);setUndo(undefined);setScope('condition');
      if(!b.tasks.length)b.tasks=study.assignmentTemplate?.tasks??[];
      setPartial(false);setBatch(b);setTaskText(b.tasks.join(', '));setIndex(0);setStep(0);setPage(0);setShared(false);setPaste('');setInfo('');
    }catch(e){setError(message(e))}finally{setBusy('')}
  };
  const b=batch;
  useDraftWarning(!!b&&!b.demo&&b!==study.assignmentDraft);
  const hasLevel=['group','groupedTask','nested','full'].includes(layout);
  const level=layout==='nested'||layout==='full'?2:1;
  const factor=b?axisTitle(b):axisTitle({axis,customLabel:custom});
  const axisSelect=(value:Axis,onChange:(a:Axis)=>void)=> <select aria-label="Folder meaning" value={value} onChange={e=>onChange(e.target.value as Axis)}>
    <option>Condition</option><option value="Tool">Tool (condition)</option><option>Group</option><option value="Custom">Custom condition…</option>
  </select>;
  const customInvalid=(value:string)=>!value.trim()||/^(group|participant|task)$/i.test(value.trim());
  const badLabel=b?.axis==='Custom'&&customInvalid(b.customLabel??'');
  const blocks=Array.from(new Map(b?.sources.map(f=>[blockKey(f),f])).values()).sort((a,z)=>caption(a).localeCompare(caption(z),'en',{numeric:true}));
  const current=blocks[index]??blocks[0];
  const active=b?.sources.filter(f=>blockKey(f)===blockKey(current)).sort((a,z)=>a.relative.localeCompare(z.relative,'en',{numeric:true}))??[];
  const hasGroups=blocks.some(f=>!!f.condition);
  const groups=unique(blocks.map(f=>f.condition)).sort((a,z)=>a.localeCompare(z,'en',{numeric:true}));
  const peers=blocks.filter(f=>f.condition===current?.condition);
  const position=peers.indexOf(current);
  const canMatchLocally=groups.length>1&&peers.length>1;
  const displayed=taskFilter&&b?active.filter(f=>sourceTask(f,b)===taskFilter):active;
  const selectBlock=(f:Source)=>{setIndex(blocks.indexOf(f));setInfo('');setError('')};
  const {errors,pending,trials}=b?checks(b,study):{errors:new Map<string,string>(),pending:new Set<string>(),trials:new Map<string,Source[]>()};
  const duplicates=unique(blocks.filter(f=>blocks.some(g=>g.participant===f.participant&&!!f.condition&&!!g.condition&&f.condition!==g.condition)||study.participants.some(p=>p.id===f.participant)).map(f=>f.participant));
  const participants=unique(blocks.map(f=>f.participant));
  const tasks=b?.tasks??[];
  const split=b&&(errors.size||pending.size)?splitReady(b,study):undefined;
  const trialCount=split?checks(split.ready).trials.size:trials.size;
  const orderRows=blocks.filter(f=>b?.sources.some(g=>blockKey(f)===blockKey(g)&&g.purpose!=='pending'&&!isShared(placement(g).scope)));
  const sharedFiles=b?.sources.filter(f=>isShared(placement(f).scope))??[];
  const missingOrder=orderRows.filter(f=>tasks.some(t=>!b?.sequences[blockKey(f)]?.includes(t)));
  const issues=b?.sources.filter(f=>pending.has(f.id)||errors.has(f.id))??[];
  const ordered=[...trials.values()].sort((a,z)=>{
    const group=caption(a[0]).localeCompare(caption(z[0]),'en',{numeric:true});
    const rank=(s:Source)=>{const list=byOrder?b!.sequences[blockKey(s)]:tasks;return list?.indexOf(resolve(s,b!))??-1};
    return group||rank(a[0])-rank(z[0]);
  });
  const change=(patch:Partial<Batch>)=>{setUndo(undefined);setPartial(false);if(b)setBatch({...b,...patch});setError('');setInfo('')};
  const edit=(f:Source,patch:Partial<Source>)=>change({sources:b!.sources.map(s=>s.id===f.id?{...s,...patch,suggested:false}:s)});
  const choose=(i:number)=>{setStep(i);setPage(0);setError('');setInfo('');setReviewScope(false);setPartial(false)};
  function sequence(f:Source,seq:string[]){
    change({sequences:{...b!.sequences,[blockKey(f)]:seq}});
  }
  async function save(draft:boolean){
    if(!b)return;
    setBusy('Saving…');setError('');
    try{
      const next=draft?{...study,assignmentDraft:b}:commitBatch(study,split&&partial?split.ready:b);
      if(!draft&&split&&partial)next.assignmentDraft=split.remaining;
      if(!draft&&!b.demo&&(!partial||!issues.some(f=>active.includes(f)))){
        const slots=saveRules(active);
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
    const id=await requestText('Project-wide ID for '+caption(current)+'? This changes only the selected folder in this batch.');
    if(!id)return;
    try{
      const updated=remapBlock(b!,current,id.trim());setShared(false);
      const order=Array.from(new Map(updated.sources.map(f=>[blockKey(f),f])).values()).sort((a,z)=>caption(a).localeCompare(caption(z),'en',{numeric:true}));
      setIndex(order.findIndex(f=>blockKey(f)===blockKey({...current,participant:id.trim()})));
      change(updated);
    }catch(e){setError(message(e))}
  };
  const exit=async()=>{if(preview){setPreview(undefined);return}if(!b||b.demo||b===study.assignmentDraft||await confirmAction('Close without saving changes to this batch?'))close()};
  if(naming!==undefined&&b)return <NameEditor study={study} batch={b} initial="files" focus={naming}
    close={()=>setNaming(undefined)} save={names=>{setBatch({...b,names});setNaming(undefined)}}/>;
  return <div className="qv-modal-backdrop"><section className={'qv-modal ba '+(b?'ba-wide':'')} role="dialog" aria-label="Batch assignment" aria-modal="true">
    <button className="qv-modal-close" disabled={!!busy} aria-label="Close batch" onClick={exit}><X size={18}/></button>
    <h2>{b?'Batch assignment':'Import materials'}</h2>
    {!b?<fieldset disabled={!!busy}>
      <div className="switcher"><button aria-pressed={!web} onClick={()=>setWeb(false)}><FolderOpen size={15}/>Local folder</button><button aria-pressed={web} onClick={()=>setWeb(true)}><Link2 size={15}/>Online files</button></div>
      {web?<><label className="qv-field"><span>Spreadsheet rows<Help label="Spreadsheet rows">Paste one file per row, without headers. Use tabs between columns. For participant interviews, leave Condition and Task empty. Use direct HTTPS links that allow downloads. Files are saved locally.</Help></span>
        <textarea aria-label="Online file rows" rows={5} value={links} onChange={e=>setLinks(e.target.value)} placeholder="Paste rows here"/></label>
        <div className="ba-nav">Column order<Help label="Column order">Participant → Condition → Task → Link to → File type → In Outcomes → Filename → URL. For multiple recordings, add the recording filename after URL. Legacy six-column rows also work.</Help>
          <span>Link to &amp; file type<Help label="File links and types">Link files to a participant, condition, task or recording. File types include {Object.keys(roleNames).map(key=>key==='submission'?'outcome':key).join(', ')}. Enter yes or no for In Outcomes.</Help></span>
          <button className="qv-text-button" onClick={()=>setLinks(v=>(v?v.trimEnd()+'\n':'')+'P01\t\t\tparticipant\tinterview\tyes\tinterview.txt\thttps://…\nP01\tTool A\tTheme\ttask\toutcome\tyes\tfinal.png\thttps://…')}>Insert example rows</button>
        </div>
        <button className="qv-button qv-primary" onClick={()=>load()} disabled={!links.trim()}>Download & review</button></>:<>
      <label className="qv-field"><span>Folder structure<Help label="Folder structure">Choose the levels inside your study folder. For Study / A / P01 / Theme / final.png, select Group / Participant / Task and set the first level to Condition.</Help></span>
        <select aria-label="Folder structure" value={layout} onChange={e=>setLayout(e.target.value as Layout)}>{Object.entries(layouts).map(([k,v])=><option value={k} key={k}>{v}</option>)}</select></label>
      {hasLevel&&<div className="ba-nav">
        <label className="qv-field"><span>Level {level}<Help label="Folder meaning">Groups stay the same for a participant. Conditions can vary by task, for example when switching tools.</Help></span>{axisSelect(axis,setAxis)}</label>
        {axis==='Custom'&&<label className="qv-field">Condition name<input aria-label="Custom condition name" maxLength={36} value={custom} placeholder="e.g. Interface" onChange={e=>setCustom(e.target.value)}/></label>}
      </div>}
      {hasLevel&&axis==='Custom'&&customInvalid(custom)&&<small className="ba-warn">Enter a distinct condition name.</small>}
      <div className="ba-path">Study / {hasLevel?layouts[layout].replace(/Group|Condition/,()=>factor):layouts[layout]} / files</div>
      <input type="file" multiple hidden {...{webkitdirectory:'',directory:''}} ref={input} onChange={e=>{if(e.target.files)void load(e.target.files);if(input.current)input.current.value=''}}/>
      <button className="qv-button qv-primary" disabled={hasLevel&&axis==='Custom'&&customInvalid(custom)} onClick={()=>input.current?.click()}><FolderOpen size={16}/>Choose study folder</button>
      <button className="qv-text-button" onClick={single}>Add participant <ArrowRight size={14}/></button></>}
    </fieldset>:<>
    <div className="ba-bar"><span>{b.layout?layouts[b.layout].replace(/Group|Condition/,()=>factor):b.label.replace(/Group|Condition/,()=>factor)}</span><span>{participants.length} {participants.length===1?'participant':'participants'} · {b.sources.length} files</span>
      <button className="qv-text-button name-offer" disabled={!!busy} onClick={()=>setNaming('')}>Suggested names</button>
    </div>
    {preview?<MatchPreview study={study} batch={b} model={current} local={canMatchLocally&&scope==='condition'} task={taskFilter}
      stored={preview==='saved'?study.assignmentTemplate?.slots:undefined}
      cancel={()=>setPreview(undefined)} apply={(next,count)=>{change(next);setUndo(b.sources);setPreview(undefined);setInfo(count+' assignments updated.')}}/>:<>
    <div className="ba-tabs">{sections.map((label,i)=><button key={i} aria-pressed={step===i} disabled={!!badLabel&&i!==0} onClick={()=>choose(i)}>{i+1}　{label}</button>)}</div>
    <fieldset disabled={!!busy}>
    {step===0&&<>
      <div className="ba-batch-options">
        <label className="qv-field"><span>Tasks<Help label="Tasks">Separate task names with commas. Set each participant’s actual sequence in Task &amp; order.</Help></span>
          <input value={taskText} onChange={e=>setTaskText(e.target.value)} onBlur={()=>{
            const values=unique(taskText.split(',').map(t=>t.trim()).filter(Boolean));
            if(JSON.stringify(tasks)!==JSON.stringify(values)){filterTask('');change({tasks:values,sequences:{}})}
          }} placeholder="Search, Review, Submit"/></label>
        {hasGroups&&<label className="qv-field"><span>{b.label==='Online snapshots'?'Condition column':'Folder meaning'}<Help label="Folder meaning">Group is fixed for each participant. Conditions can vary by task.</Help></span>{axisSelect(b.axis??'Condition',a=>change({axis:a}))}</label>}
        {b.axis==='Custom'&&<label className="qv-field">Condition name<input aria-label="Custom condition name" maxLength={36} value={b.customLabel??''} onChange={e=>change({customLabel:e.target.value})}/></label>}
        {(b.axis==='Group'||b.sources.some(f=>!f.condition&&placement(f).scope!=='participant'))&&<label className="qv-field"><span>Default condition<Help label="Default condition">Used when a file has no condition, including files organized by group.</Help></span><input value={b.condition} onChange={e=>change({condition:e.target.value})} placeholder="Optional"/></label>}
      </div>
      {badLabel&&<small className="ba-warn">Enter a distinct condition name.</small>}
      <div className="ba-filters">
        {hasGroups&&<label className="qv-field">{factor}
          <select aria-label="Filter folder value" value={current.condition} onChange={e=>selectBlock(blocks.find(f=>f.condition===e.target.value)!)}>
            {groups.map(g=><option key={g} value={g}>{g||(b.sources.every(f=>f.condition||placement(f).scope==='participant')?'Participant files':'No condition')} · {blocks.filter(f=>f.condition===g).length} {blocks.filter(f=>f.condition===g).length===1?'person':'people'}</option>)}
          </select></label>}
        <label className="qv-field ba-person">Participant · {position+1} of {peers.length}
          <select aria-label="Participant" value={position} onChange={e=>selectBlock(peers[+e.target.value])}>{peers.map((s,i)=><option key={blockKey(s)} value={i}>{alias(b.names?.participants,s.participant)||s.participant}</option>)}</select>
        </label>
        <div className="ba-nav">
          <button className="qv-icon-button" disabled={position<=0} aria-label="Previous participant" onClick={()=>selectBlock(peers[position-1])}><ChevronLeft size={15}/></button>
          <button className="qv-icon-button" disabled={position>=peers.length-1} aria-label="Next participant" onClick={()=>selectBlock(peers[position+1])}><ChevronRight size={15}/></button>
          <button className="qv-text-button" onClick={rename}>Edit ID</button>
        </div>
        <label className="qv-field">Task
          <select aria-label="Filter task files" value={taskFilter} onChange={e=>{filterTask(e.target.value);setInfo('')}}>
            <option value="">All tasks</option>{unique([...tasks,...active.map(f=>f.taskFolder),taskFilter]).filter(Boolean).map(t=><option key={t}>{t}</option>)}
          </select>
        </label>
      </div>
      {(blocks.length>1||study.assignmentTemplate)&&<div className="ba-match" role="group" aria-label="Match assignments">
        <strong><Copy size={17}/> <span>{blocks.length>1?<>Match {taskFilter||'all'} files across</>:'Saved assignments'}<Help label="Match assignments">Use the visible assignments from {current.participant} as a template. Choose All tasks to fill unassigned files with the same name in other tasks. Preview the new assignments before applying them.</Help></span></strong>
        {blocks.length>1&&<select aria-label="Assignment scope" value={canMatchLocally?scope:'all'} onChange={e=>setScope(e.target.value)}>
          {canMatchLocally&&<option value="condition">{current.condition||'No condition'} only</option>}<option value="all">All participants</option>
        </select>}
        {study.assignmentTemplate&&<button className="qv-text-button" onClick={()=>setPreview('saved')}>Preview saved rules</button>}
        {blocks.length>1&&<button className="qv-button qv-primary" disabled={!displayed.length} onClick={()=>setPreview('current')}>Preview matches <ArrowRight size={15}/></button>}
      </div>}
      <div className="ba-scroll ba-placements"><table><thead><tr><th>{displayed.length} {displayed.length===1?'file':'files'}{displayed.some(f=>issues.includes(f))?' · '+displayed.filter(f=>issues.includes(f)).length+' to review':''}</th><AssignmentHeaders/></tr></thead><tbody>{!displayed.length&&<tr><td colSpan={5}>No files for this task. <button className="qv-text-button" onClick={()=>filterTask('')}>Show all tasks</button></td></tr>}{displayed.map(f=>{
        const a=placement(f),task=resolve(f,b);
        const views=a.scope==='recording'?active.filter(v=>task&&resolve(v,b)===task&&['recording','camera'].includes(v.purpose)):[];
        return <tr key={f.id}>
        <td><button className="qv-text-button name-source" title="Edit display name" onClick={()=>setNaming(f.id)}>
          {alias(b.names?.files,f.id)||((f.taskFolder?f.taskFolder+' / ':'')+f.relative)}
        </button>
        {alias(b.names?.files,f.id)&&<small>{f.relative}</small>}
        {errors.has(f.id)&&<small className="ba-warn">{errors.get(f.id)}
          {f.purpose==='outcome'&&errors.get(f.id)?.includes('copies of the same file')&&<button className="qv-text-button" onClick={()=>{
            change({sources:b.sources.filter(s=>s.id!==f.id)});setUndo(b.sources);setInfo('Duplicate excluded.');
          }}>Exclude this copy</button>}</small>}
        {['recording','camera'].includes(f.purpose)&&<label className="ba-time"> <input aria-label={'Seconds for '+f.path} type="number" step="any" min="0" value={+f.duration.toFixed(3)} onChange={e=>edit(f,{duration:+e.target.value})}/> s</label>}</td>
        <PlacementFields kind={f.kind} path={f.path} value={a} change={next=>edit(f,toSlot(next,f.target||(f.taskFolder?targetFor(f.taskFolder):'')))}/>
        <td>{a.scope==='participant'?f.participant:a.scope==='condition'?conditionValue(b,f):<>
          <select aria-label={'Target · '+f.path} value={f.target} onChange={e=>edit(f,{target:e.target.value,recordingTarget:undefined})}>
            <option value="">Choose task…</option>
            <optgroup label="By task">{tasks.map(t=><option key={t} value={targetFor(t)}>{t}</option>)}</optgroup>
            <optgroup label="By execution order">{tasks.map((t,i)=><option key={t} value={'order:'+(i+1)}>Order {i+1}</option>)}</optgroup>
          </select>
          {a.scope==='recording'&&<select aria-label={'Recording · '+f.path} value={recordingFor(views,f)?.relative??''} onChange={e=>edit(f,{recordingTarget:e.target.value})}>
            <option value="">Choose recording…</option>{views.map(v=><option key={v.id} value={v.relative}>{v.relative}</option>)}
          </select>}
        </>}</td>
      </tr>})}</tbody></table></div>
    </>}
    {step===1&&<>
      <div className="ba-bar"><b>Execution order<Help label="Execution order">Set the order for each participant when assigning by position or comparing sequences. Participant and condition files need no order.</Help></b><span>{missingOrder.length} unspecified</span></div>
      <div className="ba-scroll"><table><thead><tr><th>Participant</th><th>{factor}</th><th>Execution order</th><th>Files</th></tr></thead>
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
        <label className="qv-field"><span>Order rows<Help label="Order rows">Paste one row per participant, without headers. Start with ID, optional {factor}, then tasks in execution order. Separate columns with tabs or commas.</Help></span>
        <textarea rows={3} placeholder={'P01\tSearch\tReview\tSubmit\nP02\tReview\tSubmit\tSearch'} value={paste} onChange={e=>setPaste(e.target.value)}/></label>
        <button className="qv-button" disabled={!paste.trim()} onClick={()=>{try{change({sequences:parseSequences(paste,b)});setPaste('');setInfo('Order updated.')}catch(e){setError(message(e))}}}>Apply pasted orders</button></details>
      {b.demo&&<small>D03<Help label="Sample order">Recorded order for D03 is Contrast → Freestyle → Theme.</Help></small>}
    </>}
    {step===2&&<>
      <div className="ba-bar"><div className="switcher"><button aria-pressed={!byOrder} onClick={()=>{setByOrder(false);setPage(0)}}>By task</button><button aria-pressed={byOrder} onClick={()=>{setByOrder(true);setPage(0)}}>By order</button></div>
        <span>{taskCount(trials.size)} · {sharedFiles.filter(f=>placement(f).scope==='participant').length} participant files · {sharedFiles.filter(f=>placement(f).scope==='condition').length} condition files</span></div>
      {issues.length>0&&<button className="qv-button" onClick={()=>setReviewScope(!reviewScope)}>{reviewScope?'All tasks':'Review '+issues.length+' unresolved files'}</button>}
      {reviewScope&&issues.length?issues.map(f=><button className="ba-issue" key={f.id} onClick={()=>{filterTask('');setIndex(blocks.findIndex(g=>blockKey(g)===blockKey(f)));const useOrder=f.target.startsWith('order:')&&pending.has(f.id)&&f.purpose!=='pending';choose(useOrder?1:0);if(useOrder)setPage(Math.max(0,Math.floor(orderRows.findIndex(g=>blockKey(g)===blockKey(f))/8)))}}>{f.path} · {errors.get(f.id)??'Pending'} ↗</button>):<>
      {!!sharedFiles.length&&<details open={!trials.size}><summary>Participant &amp; condition materials · {sharedFiles.length}</summary>
        <div className="ba-scroll"><table><thead><tr><th>Participant</th><th>Link to</th><th>File type</th><th>In Outcomes</th><th>File</th></tr></thead>
          <tbody>{sharedFiles.map(f=>{const a=placement(f);return <tr key={f.id}><td>{f.participant}</td><td>{a.scope==='participant'?'Participant':factor+' · '+conditionValue(b,f)}</td><td>{roleNames[a.materialRole]}</td><td>{a.asOutcome?'Yes':'—'}</td><td>{alias(b.names?.files,f.id)||f.label}</td></tr>})}</tbody></table></div></details>}
      {!!trials.size&&<div className="ba-scroll"><table><thead><tr>{['Participant',factor,'Task','Order','Recording','Transcript','Outcome'].map(s=><th key={s}>{s}</th>)}</tr></thead>
      <tbody>{ordered.slice(page*8,page*8+8).map(group=>{
        const f=group[0],task=resolve(f,b),i=b.sequences[blockKey(f)]?.indexOf(task)??-1;
        return <tr key={f.id}><td><button className="qv-text-button" onClick={()=>{filterTask('');setIndex(blocks.findIndex(g=>blockKey(g)===blockKey(f)));choose(0)}}>{alias(b.names?.participants,f.participant)||f.participant} ↗</button></td><td>{f.condition||b.condition||'—'}</td><td>{alias(b.names?.tasks,task)||task}</td><td>{i>=0?i+1:'—'}</td>
        {['recording','transcript','outcome'].map(role=><td key={role}>{group.filter(g=>g.purpose===role||(role==='recording'&&g.purpose==='camera')||(role==='outcome'&&placement(g).asOutcome)).map(g=>g.submissionName?.trim()||alias(b.names?.files,g.id)||g.label).join(' + ')||'—'}</td>)}</tr>
      })}</tbody></table></div>}{navigate(ordered.length)}</>}
      {!!split?.ready.sources.length&&!b.demo&&<label className="ba-confirm"><input type="checkbox" checked={partial} onChange={e=>setPartial(e.target.checked)}/> Import complete blocks only · {taskCount(trialCount)}. Keep {split.remaining.sources.length} files in the draft.</label>}
      {!!duplicates.length&&<label className="ba-confirm"><input type="checkbox" checked={shared} onChange={e=>setShared(e.target.checked)}/> {duplicates.length} repeated IDs refer to the same people. Append tasks and keep prior data.</label>}
      {!!b.demo&&<small>Preview only · no project data will be changed.</small>}
    </>}
    </fieldset></>}</>}
    {error&&<div className="qv-error" role="alert">{error}</div>}
    {(info||undo)&&!preview&&<div className="ba-info" role="status">{info||'Batch changes applied.'} {undo&&<button className="qv-text-button" onClick={()=>change({sources:undo})}>Undo</button>}</div>}
    {busy&&<div role="status">{busy}</div>}
    {b&&!preview&&<div className="ba-foot"><span className={issues.length?'ba-warn':''}>{b.sources.length-issues.length} / {b.sources.length} ready</span>
      {step===0&&issues.length>0&&<button className="qv-text-button" onClick={()=>{setReviewScope(true);setStep(2);setPage(0)}}>Review {issues.length} unresolved</button>}
      {!b.demo&&<button disabled={!!busy} className="qv-text-button" onClick={()=>save(true)}>Save draft</button>}
      {step===0&&!b.demo&&<button className="qv-text-button" disabled={!!busy} onClick={async()=>{
        if(await confirmAction('Discard this batch and choose new materials? Imported tasks will stay unchanged.')){
          if(study.assignmentDraft)setStudy(s=>({...s,assignmentDraft:undefined}));
          setBatch(undefined);binaries.current=[];setError('');setInfo('');
        }
      }}>Discard</button>}
      {step>0&&<button className="qv-button" disabled={!!busy} onClick={()=>choose(!orderRows.length?0:step-1)}>Back</button>}
      {step<2?<button className="qv-button qv-primary" disabled={!!badLabel} onClick={()=>choose(!orderRows.length?2:step+1)}>Next <ArrowRight size={15}/></button>:
      <button className="qv-button qv-primary" disabled={!!busy||!!badLabel||(!!issues.length&&!partial)||(!shared&&!!duplicates.length&&!b.demo)} onClick={()=>b.demo?close():save(false)}><Check size={15}/>{b.demo?'Finish preview':partial?'Import complete blocks':'Import batch'}</button>}</div>}
  </section></div>
}

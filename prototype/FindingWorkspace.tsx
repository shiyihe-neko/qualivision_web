import {useExperiment,ExperimentEvent} from './experimentContext';
import {LiveChart} from './LiveReport';
import type {ReportRecipe} from './reportRecipe';
import {dependencyStatus} from './analysisDependencies';
import {findingStatus,reviewFinding,refreshLinkedEvidence} from './claimDependencies';
import React,{useState,useRef,useEffect} from 'react';
import {ArrowUp,ArrowDown,Plus,X,ChartColumn,Library,FileText,Quote,Film,Table2,ArrowUpRight,Trash2} from 'lucide-react';
import {type Study,type Finding,type ReportRef,type AnalysisResult,type ReportDraft} from './model';
import {draftFor,move,unused,findingCoverage,type ReportOptions} from './reporting';
import {ClipActions} from './ClipActions';
import {ResultTable} from './ResultTable';
import {ReportPreview} from './ReportPreview';
import {useDraftWarning} from './libraryStorage';
import './reporting.css';
import {FindingChecks} from './FindingChecks';
import {ComparisonInputReview} from './ComparisonInputReview';
import {SentenceChecks} from './SentenceChecks';
import {CheckRow} from './OmissionInspector';
import {linkInspection} from './evidenceInspection';

type StudySetter=React.Dispatch<React.SetStateAction<Study>>;
export type ReportPage='Findings'|'Evidence library'|'Report preview';
type Common={study:Study;active:string};
type DialogProps=Common&{result:AnalysisResult|null;error?:string;save:(target:string,title:string,inputs?:boolean)=>void;close:()=>void};
export function FindingDialog({study,result,active,save,close,error}:DialogProps){
  const choices=result?draftFor(study).findings:[];
  const [target,setTarget]=useState(choices.find(f=>f.id===active)?.id||choices[0]?.id||'');
  const [title,setTitle]=useState('');
  const [inputs,setInputs]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const el=dialog.current!;el.showModal();el.querySelector<HTMLElement>('input,select')?.focus();return ()=>el.close()},[]);
  const duplicate=choices.find(f=>f.id===target)?.items.some(i=>i.id===result?.id);
  const submit=target?'Add to finding':result?'Create & add':'Create finding';
  return <dialog className="qr-dialog" ref={dialog} onCancel={close} aria-label={result?'Add to report':'New finding'}>
    <form onSubmit={e=>{e.preventDefault();if(!duplicate&&(target||title.trim()))save(target,title,inputs)}}>
      <div className="qr-row"><h2>{result?'Add to report':'New finding'}</h2><button type="button" className="qv-icon-button" aria-label="Close" onClick={close}><X size={17}/></button></div>
      {result&&<div className="qr-summary"><b>{result.title}</b><small>{result.evidence?[result.evidence.source,result.evidence.participant,result.evidence.range].join(' · '):result.scope}</small></div>}
      {!!choices.length&&<label className="qv-field">Finding<select value={target} onChange={e=>setTarget(e.target.value)}>
        {choices.map((f,i)=><option key={f.id} value={f.id}>{i+1}. {f.title||'Untitled finding'}{f.excluded?' (excluded)':''}</option>)}
        <option value="">＋ New finding</option></select></label>}
      {!target&&<label className="qv-field">Finding title<input autoFocus required value={title} placeholder="What did you observe?" onChange={e=>setTitle(e.target.value)}/></label>}
      {duplicate&&<p>Already attached to this finding.</p>}
      {result?.recipe?.figure==='streams'&&!!result.recipe.settings.planComparison&&<details><summary>Advanced</summary><label><input type="checkbox" checked={inputs} onChange={e=>setInputs(e.target.checked)}/> Save comparison inputs</label><p>Recalculate this comparison after the project changes. Saves coding, definitions and the included sample; original files stay separate. The report chart continues to use current data.</p></details>}
      {error&&<p role="alert">{error}</p>}
      <div className="qr-actions"><button className="qv-button" type="button" onClick={close}>Cancel</button><button className="qv-button qv-primary" disabled={!!duplicate||!target&&!title.trim()}>{submit}</button></div>
    </form>
  </dialog>;
}

type Props=Common&{renderFigure:(r:ReportRecipe)=>React.ReactNode;reportEdition:string;setReportEdition:(id:string)=>void;sourceStudy:Study;options:ReportOptions;setOptions:(v:ReportOptions)=>void;setStudy:StudySetter;page:ReportPage;go:(p:ReportPage)=>void;select:(id:string)=>void;
  add:(item:AnalysisResult|null)=>void;analyze:()=>void;open:(id:string,start?:number,recordingIds?:string[])=>void;notify:(s:string)=>void};
export function ReportNav({page,go}:{page:ReportPage;go:(p:ReportPage)=>void}){
  return <div className="qr-nav">{(['Findings','Evidence library','Report preview'] as const).map((label,i)=>{
    const Icon=[FileText,Library,ArrowUpRight][i];
    return <button key={label} aria-pressed={page===label} onClick={()=>go(label)}><Icon size={15}/>{label}</button>
  })}</div>;
}
function arrows(i:number,n:number,what:string,change:(step:number)=>void){
  return n>1&&<>{[-1,1].map(step=><button className="qv-icon-button" key={step} disabled={i+step<0||i+step>=n} aria-label={'Move '+what+(step<0?' up':' down')} onClick={()=>change(step)}>{step<0?<ArrowUp size={15}/>:<ArrowDown size={15}/>}</button>)}</>;
}
function ItemIcon({a}:{a:AnalysisResult}){
  const Icon=a.image||a.recipe?ChartColumn:a.evidence?a.evidence.observationId?Film:Quote:Table2;
  return <Icon size={16}/>;
}
// A paragraph edit is one project operation, rather than one audit record per
// keystroke. Blur commits before navigation; concurrent text is never replaced.
function FindingText({kind,value,save}:{kind:'title'|'interpretation';value:string;save:(text:string,expected:string)=>boolean}){
  const [draft,setDraft]=useState({base:value,text:value}),dirty=draft.text!==draft.base;
  useDraftWarning(dirty);
  useEffect(()=>{if(!dirty&&value!==draft.base)setDraft({base:value,text:value})},[value,dirty,draft.base]);
  const commit=()=>{if(dirty&&save(draft.text,draft.base))setDraft(d=>({...d,base:d.text}))};
  const shared={value:draft.text,onChange:(e:React.ChangeEvent<HTMLInputElement|HTMLTextAreaElement>)=>setDraft(d=>({...d,text:e.target.value})),onBlur:commit};
  return <>{kind==='title'?<input {...shared} className="qr-title" aria-label="Finding title" placeholder="What did you observe?"/>:
    <textarea {...shared} aria-label="Interpretation" placeholder="What does the evidence suggest? Note any limits or exceptions." rows={3}/>}
    {dirty&&value!==draft.base&&<small role="alert">This text changed elsewhere. Your draft is kept. <button className="qv-text-button" onClick={()=>setDraft({base:value,text:value})}>Discard draft</button></small>}</>;
}
export function Reporting({renderFigure,reportEdition,setReportEdition,options,setOptions,study,sourceStudy,setStudy,page,go,active,select,add,analyze,open,notify}:Props){
  const experiment=useExperiment();
  const draft=draftFor(study),list=draft.findings,rest=unused(study);
  const f=list.find(x=>x.id===active)??list[0],index=list.indexOf(f);
  const items=new Map(study.analysisResults?.map(a=>[a.id,a]));
  const [confirm,setConfirm]=useState('');
  function edit(patch:Partial<ReportDraft>){setStudy(s=>({...s,report:{...draftFor(s),...patch}}))}
  function change(patch:Partial<Finding>){edit({findings:list.map(x=>x===f?{...x,...patch}:x)})}
  function update(id:string,patch:Partial<ReportRef>){change({items:f.items.map(r=>r.id===id?{...r,...patch}:r)})}
  function saveText(field:'title'|'interpretation',text:string,expected:string){
    if(f[field]!==expected){notify('This finding changed. Your draft was kept.');return false}
    const id=f.id;
    setStudy(s=>{const draft=draftFor(s),current=draft.findings.find(x=>x.id===id);
      if(!current||current[field]!==expected)throw Error('This finding changed. Review its current text before saving.');
      return {...s,report:{...draft,findings:draft.findings.map(x=>x.id===id?{...x,[field]:text}:x)}}});
    return true;
  }
  if(page==='Report preview')return <ReportPreview editionId={reportEdition} setEdition={setReportEdition} options={options} setOptions={setOptions} study={study} sourceStudy={sourceStudy} setStudy={setStudy} reviewFindings={id=>{if(id)select(id);go('Findings')}} notify={notify}/>;
  const coverage=f&&findingCoverage(study,f.items.flatMap(ref=>items.get(ref.id)??[]));
  const status=f&&findingStatus(study,f);
  return <div className="qr-work">
    <aside>
      <div className="qr-row"><strong>Findings · {list.length}</strong><button className="qv-text-button" onClick={()=>add(null)}><Plus size={14}/>New finding</button></div>
      <div className="qr-list">{list.map((entry,i)=><button key={entry.id} aria-pressed={entry===f} onClick={()=>{select(entry.id);setConfirm('')}}>
        <span>{String(i+1).padStart(2,'0')}</span><div>{entry.title||'Untitled finding'}<small>{entry.items.length} {entry.items.length===1?'item':'items'}{experiment.features.findingReminders?' · '+findingStatus(study,entry).label:''}{entry.excluded?' · Excluded':''}</small></div>
      </button>)}</div>
      {!!rest.length&&<details className="qr-pool" open={!list.length}><summary>Unassigned · {rest.length}</summary>
        <small>Kept in the project. Excluded from exports.</small>
        {rest.map(a=><div key={a.id}><details><summary>{a.title}</summary><small>{a.scope}</small>
          {a.image&&<img src={a.image} alt={a.title}/>}<small>{a.evidence?.quote||a.note}</small></details>
          <div className="qr-row"><button className="qv-text-button" onClick={()=>add(a)}>Add to finding</button>
          <button className="qv-icon-button" aria-label={'Delete unassigned '+a.title} onClick={()=>{if(window.confirm('Permanently remove this unassigned item from the project?'))setStudy(s=>({...s,analysisResults:s.analysisResults?.filter(x=>x.id!==a.id)}))}}><Trash2 size={14}/></button></div></div>)}
      </details>}
      <details className="qr-fields"><summary>Report details</summary>
        <label>Report title<input value={draft.title} onChange={e=>edit({title:e.target.value})}/></label>
        <label>Research question<textarea rows={3} value={draft.question} onChange={e=>edit({question:e.target.value})}/></label>
      </details>
    </aside>
    {!f?<div className="qr-start"><FileText size={28}/><h2>What did you find?</h2>
      <p>Start with an observation, or add a chart or excerpt to create your first finding.</p>
      <div className="qr-actions"><button className="qv-button qv-primary" onClick={()=>add(null)}><Plus size={15}/>New finding</button>
      <button className="qv-button" onClick={analyze}>Browse charts</button></div></div>:
    <section className="qr-edit" key={f.id}>
      <div className="qr-row"><span className="qr-kicker">Finding {String(index+1).padStart(2,'0')}</span>
        <div className="qr-actions"><label><input type="checkbox" checked={!f.excluded} onChange={e=>change({excluded:!e.target.checked})}/> Include in report</label>
        {arrows(index,list.length,'finding',step=>{select(f.id);edit({findings:move(list,index,step)})})}
        <button aria-label="Delete finding" className="qv-icon-button" onClick={()=>setConfirm(f.id)}><Trash2 size={15}/></button></div>
      </div>
      {confirm===f.id&&<div className="qr-notice">Delete this finding and its interpretation? Attached items stay in the project.
        <div className="qr-actions"><button className="qv-button" onClick={()=>setConfirm('')}>Cancel</button><button className="qv-button" onClick={()=>{edit({findings:list.filter(x=>x!==f)});setConfirm('');select('')}}>Delete finding</button></div></div>}
      <FindingText kind="title" value={f.title} save={(text,expected)=>saveText('title',text,expected)}/>
      <FindingText kind="interpretation" value={f.interpretation} save={(text,expected)=>saveText('interpretation',text,expected)}/>
      {!experiment.features.findingReminders&&<details className="qx-method" onToggle={e=>{if(e.currentTarget.open)experiment.event('reporting','Opened checks',f.id)}}><summary>Review finding</summary><p>Open the checks below to inspect this finding. Automatic notices are off for this session.</p></details>}
      {experiment.features.findingReminders&&<div className={'qr-finding-review '+(status.state==='current'?'is-reviewed':'')} role="status">
        <div><strong>{status.label}</strong><small>{status.state==='current'?'Interpretation and linked evidence reviewed together.':status.state==='unreviewed'?'Check this interpretation against its linked evidence.':status.textChanged?'Interpretation or review links changed. Check the current text and evidence.':'Saved interpretation is kept. Check the affected sources below.'}</small></div>
        <button className="qv-button" disabled={!status.canReview||status.state==='current'} onClick={()=>{
          const expected=status.inputs,id=f.id;
          try{setStudy(s=>reviewFinding(s,id,expected))}catch(e){notify((e as Error).message)}
        }}>Mark finding reviewed</button>
        {(status.textChanged||status.items.some(i=>i.reason)||status.values.some(v=>v.state!=='match'||!v.attached)||status.sentences.enabled&&status.sentences.pending>0)&&<details><summary>What needs checking</summary>
          {status.textChanged&&<small>Interpretation or evidence selection changed.</small>}
          {status.sentences.enabled&&status.sentences.pending>0&&<small>{status.sentences.pending} sentences need review.</small>}
          {status.items.filter(i=>i.reason).map(i=><small key={i.id}>{i.title} · {i.reason}</small>)}
          {status.values.filter(v=>v.state!=='match'||!v.attached).map(v=><small key={v.value.id}>{v.value.label} · {v.attached?v.label:'Source detached'}</small>)}
          {!f.items.length&&<small>Add supporting evidence or a counterexample.</small>}
        </details>}
      </div>}
      {experiment.features.findingReminders&&status.state==='review'&&<ExperimentEvent stage="reporting" action="Displayed review reminder" object={f.id}/>}
      {!experiment.features.findingReminders&&<button className="qv-button" disabled={!status.canReview||status.state==='current'} onClick={()=>{const expected=status.inputs,id=f.id;setStudy(s=>reviewFinding(s,id,expected))}}>Mark finding reviewed</button>}
      <SentenceChecks key={'sentences:'+f.id} study={study} finding={f} setStudy={setStudy} open={open} notify={notify}/>
      {!!study.evidenceInspections?.some(r=>r.findingId===f.id)&&<details className="ei-panel"><summary>Inspection notes · {study.evidenceInspections.filter(r=>r.findingId===f.id).length}</summary>{study.evidenceInspections.filter(r=>r.findingId===f.id).map(r=><CheckRow key={r.id} record={r} study={study} setStudy={setStudy} notify={notify}/>)}</details>}
      <FindingChecks key={f.id} study={study} finding={f} setStudy={setStudy} open={open} notify={notify}/>
      <div className="qr-row qr-section"><div><strong>Evidence · {f.items.length}</strong>
        {coverage&&<small className="qr-coverage" title="Distinct participants and task types, plus traceable clips or excerpts. Task types are names; each participant’s attempt is a task instance. Snapshots without source data are excluded.">{coverage}</small>}</div><div className="qr-actions">
        <button className="qv-button" onClick={()=>{select(f.id);analyze()}}><ChartColumn size={15}/>Add chart</button>
        <button className="qv-button" onClick={()=>{select(f.id);go('Evidence library')}}><Plus size={15}/>Add evidence</button>
      </div></div>
      {!f.items.length&&<p className="qr-empty">Add an analysis chart, a video clip or a coded excerpt to support or challenge this finding.</p>}
      {f.items.map((ref,i)=>{
        const a=items.get(ref.id);if(!a)return null;
        const e=a.evidence;
        const linked=status.items.find(i=>i.id===a.id);
        const task=e?.observationId?study.observations.find(o=>o.id===e.observationId):linked?.record?.task;
        const clip=task&&a.origins?.clips.length===1&&study.evidence.find(c=>c.id===a.origins!.clips[0]&&c.observationId===task.id);
        const freshness=dependencyStatus(study,a);
        return <article className="qr-item" key={a.id}>
          <div className="qr-row"><strong><ItemIcon a={a}/>{a.title}</strong>
            <div className="qr-actions">
              <select aria-label={'Role of '+a.title} value={ref.counter?'counter':'support'} onChange={ev=>{const role=ev.target.value==='counter'?'counter':'support';if(a.inspectionId)setStudy(s=>linkInspection(s,a.inspectionId!,f.id,role));else update(ref.id,{counter:role==='counter'})}}>
                <option value="support">Supporting</option><option value="counter">Counterexample</option>
              </select>
              {arrows(i,f.items.length,'item',step=>change({items:move(f.items,i,step)}))}
              <button className="qv-icon-button" aria-label={'Detach '+a.title} onClick={()=>change({items:f.items.filter(x=>x!==ref)})}><X size={16}/></button>
            </div>
          </div>
          <small>{[e?.source,e?.participant,e?.task,e?.range,a.scope].filter(Boolean).join(' · ')}</small>
          {linked?.reason&&linked.reason!=='Not reviewed'&&<small className="qr-notice">{linked.reason}
            {linked.outdated&&!linked.blocked&&linked.record&&<>
              {linked.record.quote&&<blockquote>Current source: {linked.record.quote}</blockquote>}
              <button className="qv-text-button" onClick={()=>{try{setStudy(s=>refreshLinkedEvidence(s,a.id,linked.input))}catch(e){notify((e as Error).message)}}}>Update linked evidence</button>
            </>}
          </small>}
          {(freshness.state==='review'||freshness.state==='missing')&&<small className="qr-notice">
            <button className="qv-text-button" onClick={()=>go('Report preview')}>Preview updates</button>
          </small>}
          {!a.recipe&&!a.evidence&&<small>Saved snapshot · {new Date(a.created).toLocaleDateString()}</small>}
          {a.recipe&&<LiveChart study={sourceStudy} item={a} render={renderFigure}/>}
          <ComparisonInputReview study={sourceStudy} item={a} open={open} notify={notify}/>
          {a.image&&<details open={f.items.length<=2}><summary>Chart snapshot · {new Date(a.created).toLocaleDateString()}</summary><img src={a.image} alt={a.title}/></details>}
          {!!a.rows.length&&!a.image&&<details><summary>Results · {a.rows.length} rows</summary><ResultTable rows={a.rows}/></details>}
          {e?.quote&&<blockquote>{e.quote}</blockquote>}
          {linked?.record?.code&&linked.record.version!==undefined&&linked.record.version!==linked.record.code.version&&<details className="qr-source-context"><summary>Code definition · v{linked.record.version} → v{linked.record.code.version}</summary>
            <p>Used at coding: {a.definition||'Earlier definition unavailable'}</p><p>Current definition: {linked.record.code.definition}</p>
          </details>}
          {linked?.record?.material?.text&&<details className="qr-source-context"><summary>Original source · {linked.record.material.label}</summary><pre>{linked.record.material.text}</pre></details>}
          {task&&e&&(clip?<ClipActions study={study} task={task} clip={clip} open={open} label="Play clip"/>:
            <button className="qv-text-button" onClick={()=>open(task.id,e.start??linked?.record?.timing?.start,e.recordingIds)}>Open in Workspace <ArrowUpRight size={14}/></button>)}
          <input aria-label={'Caption for '+a.title} value={ref.caption??''} placeholder="Add a caption…" onChange={ev=>update(ref.id,{caption:ev.target.value})}/>
        </article>;
      })}
      <div className="qr-row"><small>Saved with this project</small><button className="qv-text-button" onClick={()=>go('Report preview')}>Preview report →</button></div>
    </section>}
  </div>;
}

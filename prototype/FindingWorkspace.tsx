import React,{useState,useRef,useEffect} from 'react';
import {ArrowUp,ArrowDown,Plus,X,ChartColumn,Library,FileText,Quote,Film,Table2,ArrowUpRight,Trash2} from 'lucide-react';
import {type Study,type Finding,type ReportRef,type AnalysisResult,type ReportDraft} from './model';
import {draftFor,move,unused,findingCoverage,type ReportOptions} from './reporting';
import {ClipActions} from './ClipActions';
import {ResultTable} from './ResultTable';
import {ReportPreview} from './ReportPreview';
import './reporting.css';

type StudySetter=React.Dispatch<React.SetStateAction<Study>>;
export type ReportPage='Findings'|'Evidence library'|'Report preview';
type Common={study:Study;active:string};
type DialogProps=Common&{result:AnalysisResult|null;save:(target:string,title:string)=>void;close:()=>void};
export function FindingDialog({study,result,active,save,close}:DialogProps){
  const choices=result?draftFor(study).findings:[];
  const [target,setTarget]=useState(choices.find(f=>f.id===active)?.id||choices[0]?.id||'');
  const [title,setTitle]=useState('');
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const el=dialog.current!;el.showModal();el.querySelector<HTMLElement>('input,select')?.focus();return ()=>el.close()},[]);
  const duplicate=choices.find(f=>f.id===target)?.items.some(i=>i.id===result?.id);
  const submit=target?'Add to finding':result?'Create & add':'Create finding';
  return <dialog className="qr-dialog" ref={dialog} onCancel={close} aria-label={result?'Add to report':'New finding'}>
    <form onSubmit={e=>{e.preventDefault();if(!duplicate&&(target||title.trim()))save(target,title)}}>
      <div className="qr-row"><h2>{result?'Add to report':'New finding'}</h2><button type="button" className="qv-icon-button" aria-label="Close" onClick={close}><X size={17}/></button></div>
      {result&&<div className="qr-summary"><b>{result.title}</b><small>{result.evidence?[result.evidence.source,result.evidence.participant,result.evidence.range].join(' · '):result.scope}</small></div>}
      {!!choices.length&&<label className="qv-field">Finding<select value={target} onChange={e=>setTarget(e.target.value)}>
        {choices.map((f,i)=><option key={f.id} value={f.id}>{i+1}. {f.title||'Untitled finding'}{f.excluded?' (excluded)':''}</option>)}
        <option value="">＋ New finding</option></select></label>}
      {!target&&<label className="qv-field">Finding title<input autoFocus required value={title} placeholder="What did you observe?" onChange={e=>setTitle(e.target.value)}/></label>}
      {duplicate&&<p>Already attached to this finding.</p>}
      <div className="qr-actions"><button className="qv-button" type="button" onClick={close}>Cancel</button><button className="qv-button qv-primary" disabled={!!duplicate||!target&&!title.trim()}>{submit}</button></div>
    </form>
  </dialog>;
}

type Props=Common&{options:ReportOptions;setOptions:(v:ReportOptions)=>void;setStudy:StudySetter;page:ReportPage;go:(p:ReportPage)=>void;select:(id:string)=>void;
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
export function Reporting({options,setOptions,study,setStudy,page,go,active,select,add,analyze,open,notify}:Props){
  const draft=draftFor(study),list=draft.findings,rest=unused(study);
  const f=list.find(x=>x.id===active)??list[0],index=list.indexOf(f);
  const items=new Map(study.analysisResults?.map(a=>[a.id,a]));
  const [confirm,setConfirm]=useState('');
  function edit(patch:Partial<ReportDraft>){setStudy(s=>({...s,report:{...draftFor(s),...patch}}))}
  function change(patch:Partial<Finding>){edit({findings:list.map(x=>x===f?{...x,...patch}:x)})}
  function update(id:string,patch:Partial<ReportRef>){change({items:f.items.map(r=>r.id===id?{...r,...patch}:r)})}
  if(page==='Report preview')return <ReportPreview options={options} setOptions={setOptions} study={study} notify={notify}/>;
  const coverage=f&&findingCoverage(study,f.items.flatMap(ref=>items.get(ref.id)??[]));
  return <div className="qr-work">
    <aside>
      <div className="qr-row"><strong>Findings · {list.length}</strong><button className="qv-text-button" onClick={()=>add(null)}><Plus size={14}/>New finding</button></div>
      <div className="qr-list">{list.map((entry,i)=><button key={entry.id} aria-pressed={entry===f} onClick={()=>{select(entry.id);setConfirm('')}}>
        <span>{String(i+1).padStart(2,'0')}</span><div>{entry.title||'Untitled finding'}<small>{entry.items.length} {entry.items.length===1?'item':'items'}{entry.excluded?' · Excluded':''}</small></div>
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
      <input className="qr-title" aria-label="Finding title" value={f.title} placeholder="What did you observe?" onChange={e=>change({title:e.target.value})}/>
      <textarea aria-label="Interpretation" placeholder="What does the evidence suggest? Note any limits or exceptions." rows={3} value={f.interpretation} onChange={e=>change({interpretation:e.target.value})}/>
      <div className="qr-row qr-section"><div><strong>Evidence · {f.items.length}</strong>
        {coverage&&<small className="qr-coverage" title="Unique participants, tasks and traceable clips or excerpts across charts and evidence. Snapshots without source data are excluded.">{coverage}</small>}</div><div className="qr-actions">
        <button className="qv-button" onClick={()=>{select(f.id);analyze()}}><ChartColumn size={15}/>Add chart</button>
        <button className="qv-button" onClick={()=>{select(f.id);go('Evidence library')}}><Plus size={15}/>Add evidence</button>
      </div></div>
      {!f.items.length&&<p className="qr-empty">Add an analysis chart, a video clip or a coded excerpt to support or challenge this finding.</p>}
      {f.items.map((ref,i)=>{
        const a=items.get(ref.id);if(!a)return null;
        const e=a.evidence;
        const task=e?.observationId&&study.observations.find(o=>o.id===e.observationId);
        const clip=task&&a.origins?.clips.length===1&&study.evidence.find(c=>c.id===a.origins!.clips[0]&&c.observationId===task.id);
        return <article className="qr-item" key={a.id}>
          <div className="qr-row"><strong><ItemIcon a={a}/>{a.title}</strong>
            <div className="qr-actions">
              <select aria-label={'Role of '+a.title} value={ref.counter?'counter':'support'} onChange={ev=>update(ref.id,{counter:ev.target.value==='counter'})}>
                <option value="support">Supporting</option><option value="counter">Counterexample</option>
              </select>
              {arrows(i,f.items.length,'item',step=>change({items:move(f.items,i,step)}))}
              <button className="qv-icon-button" aria-label={'Detach '+a.title} onClick={()=>change({items:f.items.filter(x=>x!==ref)})}><X size={16}/></button>
            </div>
          </div>
          <small>{[e?.source,e?.participant,e?.task,e?.range,a.scope].filter(Boolean).join(' · ')}</small>
          {a.image&&<details open={f.items.length<=2}><summary>Chart snapshot · {new Date(a.created).toLocaleDateString()}</summary><img src={a.image} alt={a.title}/></details>}
          {!!a.rows.length&&!a.image&&<details><summary>Results · {a.rows.length} rows</summary><ResultTable rows={a.rows}/></details>}
          {e?.quote&&<blockquote>{e.quote}</blockquote>}
          {task&&e&&(clip?<ClipActions study={study} task={task} clip={clip} open={open} label="Play clip"/>:
            <button className="qv-text-button" onClick={()=>open(task.id,e.start,e.recordingIds)}>Open in Workspace <ArrowUpRight size={14}/></button>)}
          <input aria-label={'Caption for '+a.title} value={ref.caption??''} placeholder="Add a caption…" onChange={ev=>update(ref.id,{caption:ev.target.value})}/>
        </article>;
      })}
      <div className="qr-row"><small>Saved with this project</small><button className="qv-text-button" onClick={()=>go('Report preview')}>Preview report →</button></div>
    </section>}
  </div>;
}

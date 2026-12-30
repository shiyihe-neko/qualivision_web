import React,{useMemo,useState} from 'react';
import {BarChart3,ArrowRight,Search,Users} from 'lucide-react';
import {strata} from './statistics';
import type {Row} from './model';
import './statisticsStart.css';
import {statisticQuestion,type StatSource,type StatStart} from './statisticsData';
export type {StatVariable,StatSource,StatStart} from './statisticsData';

type Props={sources:StatSource[];rows:Row[];groups:Record<string,string>;start:(request:StatStart)=>void;upload:()=>void;initialGrouping?:string};
const questions=[['Descriptive','Summarize','Typical values and variation'],['Group comparison','Compare groups','Compare the two groups selected above'],['Matrix','Find relationships','See how the selected measures vary together'],['Clustering','Find similar patterns','Group participants with similar profiles']] as const;
export function StatisticsStart({sources,rows,groups,start,upload,initialGrouping}:Props){
  const [sourceId,selectSource]=useState(''),[selected,select]=useState<string[]>([]),[search,find]=useState('');
  const [grouping,groupBy]=useState(initialGrouping??''),[pair,setPair]=useState<string[]>([]);
  const source=sources.find(s=>s.id===sourceId)??sources[0];
  const selectedVariables=selected.flatMap(id=>source?.variables.find(v=>v.id===id)??[]);
  const items=(source?.variables??[]).filter(v=>v.label.toLowerCase().includes(search.trim().toLowerCase()));
  const scopedRows=source?.rows??rows;
  const choices=useMemo(()=>Object.entries(groups).filter(([key])=>['condition','task','group'].includes(key)||key.startsWith('cluster_')).map(([key,label])=>({key,label,levels:[...strata(scopedRows,key)].filter(([name])=>name&&!['Unspecified','No group assigned','Not clustered'].includes(name))})).filter(g=>g.levels.length>1),[scopedRows,groups]);
  const split=choices.find(c=>c.key===grouping)??choices[0];
  const chosen=pair.filter(p=>split?.levels.some(([name])=>p===name));
  const members=(rs:Row[])=>new Set(rs.map(r=>r.participant)).size;
  const taskCaption=(rs:Row[])=>{const n=new Set(rs.flatMap(r=>r.observation_id?[r.observation_id]:[])).size;return n?' · '+n+(n===1?' task':' tasks'):''};
  function pick(id:string){select(prev=>prev.includes(id)?prev.filter(v=>v!==id):[...prev,id])}
  function drop(e:React.DragEvent,index:number){
    e.preventDefault();const id=e.dataTransfer.getData('application/qualivision-measure');
    if(!source?.variables.some(v=>v.id===id))return;
    select(prev=>{const next=[...prev];next[index]=id;return [...new Set(next.filter(Boolean))]});
  }
  return <div className={'st-start'+(split?' has-groups':'')}>
    <div className="st-heading"><div><h3>Start with your data</h3><p>Choose measures, then a question. Your current participant and task filters apply.</p></div><button className="qv-button" onClick={upload}>Add data</button></div>
    <div className="st-sources" role="group" aria-label="Data sources">{sources.map(s=><button key={s.id} aria-pressed={s.id===source?.id} onClick={()=>{selectSource(s.id);select([]);find('')}}><BarChart3 size={18}/><span><strong>{s.label}</strong><small>{s.detail}</small></span></button>)}</div>
    {source?<div className="st-pick">
      <div className="st-selection" role="group" aria-label="Selected measures">{[0,1].map(i=><div key={i} className="st-slot" onDragOver={e=>e.preventDefault()} onDrop={e=>drop(e,i)}>
        <small>{i?'Compare with · optional':'Measure'}</small>{selectedVariables[i]?<button aria-label={'Remove '+selectedVariables[i].label} onClick={()=>pick(selectedVariables[i].id)}>{selectedVariables[i].label}<span>×</span></button>:<span>{i?'Choose another measure':'Click a measure below'}</span>}
      </div>)}{selectedVariables.length>2&&<span className="st-extra">+{selectedVariables.length-2} selected for matrix or clustering</span>}</div>
      <div className="st-search"><Search size={14}/><input aria-label="Find a measure" placeholder="Find a measure" value={search} onChange={e=>find(e.target.value)}/>{!!selected.length&&<button className="qv-text-button" onClick={()=>select([])}>Clear</button>}</div>
      <div className="st-variables" role="group" aria-label="Available measures">{items.map(v=><button key={v.id} draggable onDragStart={e=>e.dataTransfer.setData('application/qualivision-measure',v.id)} aria-pressed={selected.includes(v.id)} onClick={()=>pick(v.id)}>{v.label}{selected.includes(v.id)&&<b>✓</b>}</button>)}{!items.length&&<span>{source.variables.length?'No matching measures.':'No numeric values in the current selection. Change filters or add a numeric data table.'}</span>}</div>
    </div>:<p>No numeric measures in this selection. Add a numeric table or select coded timeline data.</p>}
    {!!split&&<div className="st-groups"><div><Users size={16}/><strong>Compare who?</strong><select aria-label="Comparison grouping" value={split.key} onChange={e=>{groupBy(e.target.value);setPair([])}}>{choices.map(c=><option key={c.key} value={c.key}>{c.label}</option>)}</select><small>Choose two groups for a difference comparison.</small></div>
      <div role="group" aria-label="Groups to compare">{split.levels.map(([name,rs])=><button key={name} aria-pressed={chosen.includes(name)} onClick={()=>setPair(chosen.includes(name)?chosen.filter(p=>p!==name):[...chosen.slice(-1),name])}>{chosen.includes(name)&&<b>{chosen.indexOf(name)?'B':'A'}</b>}<span>{name}<small>{members(rs)}{members(rs)===1?' person':' people'}{taskCaption(rs)}</small></span></button>)}</div>
    </div>}
    <div className="st-questions" role="group" aria-label="Analysis questions">{questions.map(([view,label,detail])=>{
      const {enabled,hint}=statisticQuestion(view,selectedVariables,scopedRows,split?.key??'overall',chosen);
      return <button key={view} disabled={!enabled} onClick={()=>start({view,variables:selectedVariables,source:source.id,by:split?.key??'overall',left:chosen[0]??'',right:chosen[1]??''})}><strong>{label}<ArrowRight size={16}/></strong><span>{hint}</span></button>;
    })}</div>
  </div>;
}

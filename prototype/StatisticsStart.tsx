import React,{useMemo} from 'react';
import {Search,Users,X} from 'lucide-react';
import {strata} from './statistics';
import type {Row} from './model';
import './statisticsStart.css';
import {useAnalysisState} from './analysisContext';
import {statisticQuestion,variableIdentity,executableVariable,selectionRows,type StatSource,type StatStart} from './statisticsData';
export type {StatVariable,StatSource,StatStart} from './statisticsData';
type Props={sources:StatSource[];rows:Row[];groups:Record<string,string>;start:(request:StatStart)=>void;upload:()=>void;initialGrouping?:string};
const questions=[['Descriptive','Summarize'],['Group comparison','Compare groups'],['Matrix','Find relationships'],['Clustering','Find similar patterns']] as const;
export function StatisticsStart({sources,rows,groups,start,upload,initialGrouping}:Props){
  const [sourceId,selectSource]=useAnalysisState('start.source',''),[selected,select]=useAnalysisState<string[]>('start.selected',[]),[search,find]=useAnalysisState('start.search','');
  const [grouping,groupBy]=useAnalysisState('start.grouping',initialGrouping??''),[pair,setPair]=useAnalysisState<string[]>('start.pair',[]);
  const [question,setQuestion]=useAnalysisState('start.question','Descriptive');
  const source=sourceId?sources.find(s=>s.id===sourceId):sources[0];
  const catalog=sources.flatMap(s=>s.variables);
  const variables=selected.flatMap(id=>catalog.find(v=>variableIdentity(v)===id)??[]);
  const missing=selected.length-variables.length;
  const scopedRows=useMemo(()=>selectionRows(sources,variables,rows),[sources,selected,rows]);
  const executable=variables.map(executableVariable);
  const choices=useMemo(()=>Object.entries(groups).filter(([key])=>['condition','task','group'].includes(key)||key.startsWith('cluster_')).map(([key,label])=>({key,label,levels:[...strata(scopedRows,key)].filter(([name])=>name&&!['Unspecified','No group assigned','Not clustered'].includes(name))})).filter(g=>g.levels.length>1),[scopedRows,groups]);
  const split=choices.find(c=>c.key===grouping);
  const chosen=pair.filter(p=>split?.levels.some(([name])=>p===name));
  const check=statisticQuestion(question,executable,scopedRows,split?.key??'overall',chosen);
  const items=(source?.variables??[]).filter(v=>v.label.toLowerCase().includes(search.trim().toLowerCase()));
  function pick(id:string){const next=selected.includes(id)?selected.filter(v=>v!==id):[...selected,id];select(next);if(next.length>1&&['Descriptive','Group comparison'].includes(question))setQuestion('Matrix');if(next.length===1&&question==='Matrix')setQuestion('Descriptive')}
  const n=new Set(scopedRows.map(r=>r.participant)).size,tasks=new Set(scopedRows.flatMap(r=>r.observation_id?[r.observation_id]:[])).size;
  const label=question==='Descriptive'?'Show summary':question==='Group comparison'?'Compare selected groups':question==='Matrix'?'Show relationships':'Show similar patterns';
  return <div className="st-start">
    <div className="st-heading"><div><h3>Choose what to analyze</h3><p>Select measures from your tables or coding. Add another measure to compare them.</p></div><button className="qv-button" onClick={upload}>Manage data</button></div>
    <div className="st-sources" role="group" aria-label="Data sources">{sources.map(s=><button key={s.id} aria-pressed={s===source} onClick={()=>{selectSource(s.id);find('')}}><span><strong>{s.label}</strong><small>{s.detail}</small></span></button>)}</div>
    {!source&&sourceId&&<p role="alert">The selected table is no longer available. Choose a source above.</p>}
    {source&&<div className="st-pick"><div className="st-search"><Search size={14}/><input aria-label="Find a measure" placeholder="Find a measure" value={search} onChange={e=>find(e.target.value)}/></div>
      <div className="st-variables" role="group" aria-label="Available measures">{items.map(v=><button key={variableIdentity(v)} aria-pressed={selected.includes(variableIdentity(v))} onClick={()=>pick(variableIdentity(v))}>{v.label}{v.unit?' ('+v.unit+')':''}{selected.includes(variableIdentity(v))&&<b>✓</b>}</button>)}{!items.length&&<span>{source.variables.length?'No matching measures.':'No matched numeric values here. Check column types, links or filters in Data.'}</span>}</div></div>}
    {!!selected.length&&<div className="st-selection" role="group" aria-label="Selected measures">{variables.map(v=><button className="qv-button" key={variableIdentity(v)} onClick={()=>pick(variableIdentity(v))} aria-label={'Remove '+(sources.find(s=>s.id===v.source)?.label??'Coding')+' · '+v.label}><span>{sources.find(s=>s.id===v.source)?.label??'Coding'} · <strong>{v.label}</strong></span><X size={13}/></button>)}<button className="qv-text-button" onClick={()=>select([])}>Clear</button></div>}
    {!!missing&&<p role="alert">{missing} selected measures are unavailable. Remove unavailable measures before continuing. <button className="qv-text-button" onClick={()=>select(selected.filter(id=>catalog.some(v=>variableIdentity(v)===id)))}>Remove unavailable</button></p>}
    {!!variables.length&&<><p className="st-sample" role="status">{n} {n===1?'participant':'participants'}{tasks?' · '+tasks+' task rows':''} · {variables.every(v=>v.grain==='participant')?'One value per participant':'Task measures are averaged per participant for tests; missing values stay missing.'}</p>
      <div className="st-question-picker" role="group" aria-label="Analysis questions">{questions.filter(([view])=>variables.length===1||!['Descriptive','Group comparison'].includes(view)).map(([view,name])=><button key={view} aria-pressed={question===view} onClick={()=>setQuestion(view)}>{name}</button>)}</div>
      {question==='Group comparison'&&<div className="st-groups"><div><Users size={16}/><strong>Compare who?</strong><select aria-label="Comparison grouping" value={split?.key??''} onChange={e=>{groupBy(e.target.value);setPair([])}}><option value="">Choose a grouping</option>{choices.map(c=><option key={c.key} value={c.key}>{c.label}</option>)}</select></div>
        <div role="group" aria-label="Groups to compare">{split?.levels.map(([name,rs])=><button key={name} aria-pressed={chosen.includes(name)} onClick={()=>setPair(chosen.includes(name)?chosen.filter(p=>p!==name):[...chosen.slice(-1),name])}>{chosen.includes(name)&&<b>{chosen.indexOf(name)?'B':'A'}</b>}<span>{name}<small>{new Set(rs.map(r=>r.participant)).size} participants</small></span></button>)}</div>
        {!choices.length&&<p>No grouping with two levels in the selected data.</p>}</div>}
      <div className="st-run"><button className="qv-button qv-primary" disabled={missing>0||!check.enabled} onClick={()=>start({view:question,variables:executable,source:variables[0].source??'coding',by:split?.key??'overall',left:chosen[0]??'',right:chosen[1]??''})}>{label}</button><small>{check.hint}</small></div></>}
    {!sources.length&&<p>No numeric or timed coding data yet. Use Manage data to add the material available for your project.</p>}
  </div>;
}

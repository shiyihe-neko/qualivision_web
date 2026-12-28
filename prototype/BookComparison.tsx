import {participantLabel} from './model';
import {conditionTask} from './taskContext';
import {rowOrigins} from './reporting';
import {AddFigure} from './AddFigure';
import React,{useState} from 'react';
import {ArrowRight,GitBranch,X} from 'lucide-react';
import {bookOf,booksOf} from './codeGroups';
import {compareDefinitions,createAlternative,pairedResults} from './alternatives';
import type {Code,Study} from './model';
import {versionsOf} from './revisionData';
import {useDraftWarning} from './libraryStorage';
import Help from './Help';
import './alternatives.css';

type DialogProps={study:Study;initial:Code;setStudy:(study:Study)=>void;close:(code?:Code)=>void};
export function AlternativeDialog({study,initial,setStudy,close}:DialogProps){
  const source=initial;
  const [name,setName]=useState('');
  const [copy,setCopy]=useState(false),[reason,setReason]=useState(''),[error,setError]=useState('');
  useDraftWarning(!!name||!!reason);
  const base=bookOf(source);
  const ids=new Set(study.codes.filter(c=>!c.archived&&bookOf(c)===base).map(c=>c.id));
  const clips=new Set(study.assignments.filter(a=>ids.has(a.codeId)).map(a=>a.evidenceId)).size;
  const quotes=study.materials?.reduce((n,m)=>n+(m.annotations??[]).filter(a=>a.codeId&&ids.has(a.codeId)).length,0)??0;
  return <div className="qv-modal-backdrop"><form className="qv-modal alt-dialog" aria-label="Duplicate codebook" role="dialog" aria-modal="true" onSubmit={e=>{
    e.preventDefault();
    try{
      const result=createAlternative(study,{scope:'book',mode:copy?'copy':'empty',name,reason:reason.trim()||"Duplicate codebook",codeId:source.id});
      setStudy(result.study);close(result.code);
    }catch(e){setError((e as Error).message)}
  }}>
    <button type="button" className="qv-modal-close" aria-label="Close" onClick={()=>close()}><X size={18}/></button>
    <h2>Duplicate codebook</h2>
    <strong>{base} · {ids.size} active codes</strong>
    <label className="qv-field">New codebook name<input required placeholder={base+' B'} value={name} onChange={e=>setName(e.target.value)}/></label>
    <label className="qv-field">Reason (optional)<input value={reason} onChange={e=>setReason(e.target.value)} placeholder="e.g. Count only deliberate changes"/></label>
    <label className="alt-copy"><input type="checkbox" checked={copy} onChange={e=>setCopy(e.target.checked)} disabled={!clips&&!quotes}/>
      Copy existing coding · {clips} {clips===1?'clip':'clips'} · {quotes} text {quotes===1?'annotation':'annotations'}
      <Help label="Copy coding">Copies active marks, alternatives, groups and clip memos. Outcome links and standalone notes stay in place. Review each copied codebook before comparing results.</Help></label>
    <div className="alt-footer"><small>{copy?'Independent copies, pending review':'Start with no coding'} · {base} stays unchanged</small>
      <button className="qv-button qv-primary" disabled={!name.trim()}><GitBranch size={14}/>Duplicate codebook</button></div>
    {error&&<div role="alert">{error}</div>}
  </form></div>
}

export type Pair=[string,string];
type ComparisonProps={study:Study;current?:string;initial?:Pair;analyze?:(pair:Pair)=>void;observations?:Set<string>;openTask?:(id:string)=>void};
export function BookComparison({study,current,initial,analyze,observations,openTask}:ComparisonProps){
  const names=booksOf(study.codes);
  const branch=study.alternativeBooks?.find(b=>b.name===current)??study.alternativeBooks?.findLast(b=>!current||b.source===current);
  const [pair,setPair]=useState<Pair>((initial?.every(n=>names.includes(n))?initial:undefined)??(branch?[branch.source,branch.name]:[current??names[0],names.find(n=>n!==(current??names[0]))!]));
  const [left,right]=pair;
  const [selected,setSelected]=useState('auto');
  const relation=study.alternativeBooks?.find(b=>pair.includes(b.name)&&pair.includes(b.source));
  const pairs=compareDefinitions(study,left,right).sort((p,q)=>Number(!!q.a&&!!q.b)-Number(!!p.a&&!!p.b));
  const linked=pairs.filter(p=>p.a&&p.b);
  const comparable=linked.filter(p=>!p.a!.archived&&!p.b!.archived);
  const focus=selected==='auto'&&relation?.scope==='code'?linked[0]:comparable.find(p=>p.a!.id===selected);
  const results=observations?pairedResults(study,observations,
    focus?[focus.a!]:study.codes.filter(c=>bookOf(c)===left),
    focus?[focus.b!]:study.codes.filter(c=>bookOf(c)===right)):null;
  const cell=(c?:Code)=>{
    if(!c)return <td>—</td>;
    const parent=study.codes.find(x=>x.id===c.parentId);
    const source=study.codes.find(x=>x.id===c.alternativeOf?.id);
    const baseline=source&&versionsOf(study,source).find(v=>v.code.version===c.alternativeOf!.version)?.code;
    const count=study.assignments.filter(a=>a.codeId===c.id).length;
    return <td><strong><i style={{background:c.color}}/>{c.label} {c.archived&&<small>Archived</small>}</strong>
      <small>{parent?parent.label+' · ':''}{c.kind} · {count} {count===1?'clip':'clips'}</small>
      {c.definition&&<p>{c.definition}</p>}
      {source&&<small>From {bookOf(source)} / {baseline?.label??source.label}</small>}</td>;
  };
  return <div className="book-compare">
    <div className="alt-fields">{pair.map((name,i)=><label key={i} className="qv-field">Codebook {i?'B':'A'}
      <select value={name} onChange={e=>{const value=e.target.value;setSelected('auto');setPair(value===pair[1-i]?[right,left]:i?[left,value]:[value,right])}}>
        {names.map(n=><option key={n}>{n}</option>)}</select></label>)}</div>
    <div className="book-relation"><GitBranch size={15}/>{relation?<><strong>{relation.source} → {relation.name}</strong>
      <span>{relation.scope==='book'?'Whole codebook':'One code'} · {relation.mode==='copy'?'Coding copied':'Started empty'}</span></>:
      <span>{linked.length?'Shared code origins':'No recorded relationship'}</span>}
      {analyze&&<button className="qv-text-button" onClick={()=>analyze(pair)}>Compare results <ArrowRight size={14}/></button>}
    </div>
    {relation&&!results&&<p className="branch-reason">{relation.reason} · {new Date(relation.at).toLocaleDateString()}</p>}
    {!results?<><table><thead><tr><th>{left}</th><th>{right}</th><th>Changes <Help label="Codebook changes">Compares current definitions. Rows match by recorded origin. Counts include all direct clip labels, even before review.</Help></th></tr></thead>
      <tbody>{pairs.map(({a,b,changes})=><tr key={a?.id??b!.id}>{cell(a)}{cell(b)}<td>{a&&b?changes.join(' · ')||'Unchanged':a?'A only':'B only'}</td></tr>)}</tbody></table></>:
      <>
        {!!linked.length&&<label className="book-pair-filter">Compare<select aria-label="Compare coding results" value={focus?.a?.id??'all'} onChange={e=>setSelected(e.target.value)}>
          <option value="all">All active codes in each book</option>{linked.map(({a,b})=><option disabled={a!.archived||b!.archived} key={a!.id} value={a!.id}>{a!.label} ↔ {b!.label}</option>)}</select></label>}
        <div className="book-paired"><strong>{results.count} / {results.total} tasks reviewed in both</strong>
          <AddFigure target=".book-compare" origins={()=>rowOrigins(results.left.rows.map(({task})=>({participant:task.participantId,task:task.task})))} title={'Codebook comparison · '+left+' / '+right} note={focus?[focus.a!.label,focus.b!.label].join(' / '):'All active codes in each book'} disabled={!results.count}/>
          <Help label="Paired tasks">Uses the participant, condition, task and tag filters above. Only timed tasks marked complete for the selected codebooks on both sides contribute. A code pair counts direct labels. Whole books count shared clips once and overlapping seconds once per task.</Help>
        </div>
        <table><thead><tr><th>Measure</th><th>{left}</th><th>{right}</th></tr></thead><tbody>
          {([['reviewed','Reviewed tasks'],['clips','Clips'],['events','Point events'],['seconds','Coded seconds']] as const).map(([key,title])=>
            <tr key={key}><td>{title}</td>{[results.left,results.right].map((v,i)=><td key={i}>{key!=='reviewed'&&!results.count?'—':key==='seconds'?+v[key].toFixed(3):v[key]}</td>)}</tr>)}
        </tbody></table>
        {!results.count?<small>Mark the relevant codebooks Complete in Workspace for the same task in both books.</small>:
          <details><summary>By task · clips and coded seconds</summary><table><thead><tr><th>Task</th><th>{left}</th><th>{right}</th></tr></thead><tbody>
            {results.left.rows.map(({task:o},i)=><tr key={o.id}><td><button className="qv-text-button" onClick={()=>openTask?.(o.id)}>{participantLabel(study,o.participantId)} · {conditionTask(o,study)} {o.order?'· #'+o.order:''}</button></td>
              {[results.left,results.right].map((v,j)=><td key={j}>{v.rows[i].clips} · {+v.rows[i].seconds.toFixed(3)} s</td>)}</tr>)}
          </tbody></table></details>}
      </>}
  </div>;
}

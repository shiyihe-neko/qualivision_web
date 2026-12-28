import {repeatedTasks,repeatLabel} from './taskRepetitions';
import {conditionTask} from './taskContext';
import React,{useMemo,useState} from 'react';
import {ArrowUpRight,ChevronRight,Search,SlidersHorizontal} from 'lucide-react';
import type {Study,Code,Observation} from './model';
import {groupUsage,usageCounts,reviewTasks,type Usage} from './codeUsage';
import {localStream} from './codeGroups';
import {versionDiff,versionsOf,revisionSummary} from './revisionData';
import './codeUsage.css';

type Open=(id:string,time?:number,ids?:string[])=>void;
export const count=(n:number,word:string)=>n+' '+word+(n===1?'':'s');
const describe=(uses:Usage[])=>{
  const {participants,clips,quotes}=usageCounts(uses);
  return [count(participants,'participant'),clips&&count(clips,'clip'),quotes&&count(quotes,'excerpt')].filter(Boolean).join(' · ');
};
export function ChangeImpact({study,code,uses,draft}:{study:Study;code:Code;uses:Usage[];draft?:Code}){
  const completed=useMemo(()=>reviewTasks(study,code,'complete'),[study,code]);
  const fields=draft?versionDiff(code,draft).map(d=>d.field):[];
  return <div className="cu-impact">
    <strong>{draft?'Shared definition · '+(fields.length?fields.join(', ')+' changed':'All participants'):'Direct use'}</strong>
    <div>{describe(uses)}</div>
    <small>Existing evidence stays linked. {draft&&code.parentId!==draft.parentId&&'Parent totals in Analysis may change. '}{completed.length>0&&count(completed.length,'completed task')+' in '+localStream(code)+' will need review.'}</small>
  </div>;
}
export function Pager({total,page,change,size=10}:{total:number;page:number;change:(n:number)=>void;size?:number}){
  if(total<=size)return null;
  return <div className="cu-pager">
    <button type="button" disabled={!page} onClick={()=>change(page-1)}>Previous</button>
    <span>{page*size+1}–{Math.min(total,(page+1)*size)} of {total}</span>
    <button type="button" disabled={(page+1)*size>=total} onClick={()=>change(page+1)}>Next</button>
  </div>;
}
function PersonRows({uses,open,summary}:{uses:Usage[];open:Open;summary:boolean}){
  const [page,go]=useState(0);
  const index=Math.min(page,Math.max(0,Math.ceil(uses.length/8)-1));
  return <div className="cu-uses">
    {uses.slice(index*8,index*8+8).map(r=><div className="cu-use" key={r.id}>
      <span className={'cu-role '+(r.role==='Alternative'?'alt':'')}>{r.role==='Independent'?'Standalone':r.role}</span>
      <div><strong>{[summary&&r.label,r.source,r.task&&conditionTask(r.task),r.range].filter(Boolean).join(' · ')}</strong>
        {r.role==='Alternative'&&r.primaryLabel&&<div>Primary · {r.primaryLabel}</div>}
        {r.peers&&<div>{r.role==='Kept together'?'Kept with':r.role==='Primary'?'Alternatives':'Other alternatives'} · {r.peers}</div>}
        <small>{r.location}</small>{r.note&&<p>{r.note}</p>}
      </div>
      {r.task&&<button className="qv-text-button" onClick={()=>open(r.task!.id,r.start,r.ids)}>Open <ArrowUpRight size={13}/></button>}
    </div>)}
    <Pager total={uses.length} page={index} change={go} size={8}/>
  </div>;
}
function ReviewList({study,tasks,open,code}:{study:Study;tasks:Observation[];open:Open;code:Code}){
  const repeats=repeatedTasks(study.observations);
  const [page,go]=useState(0);
  return <details className="cu-review"><summary>Stream review · {localStream(code)} · {count(tasks.length,'task')}</summary>
    <p>These tasks cover the whole stream, including other codes. The stream changed after review. Open each task to check the coding, then mark the stream complete in Workspace.</p>
    {tasks.slice(page*8,page*8+8).map(t=><button className="qv-text-button" key={t.id} onClick={()=>open(t.id)}>
      {t.participantId} · {[conditionTask(t,study),repeatLabel(repeats,t.id)].filter(Boolean).join(' · ')} <ArrowUpRight size={13}/></button>)}
    <Pager total={tasks.length} page={page} change={go} size={8}/>
  </details>;
}
export function UsagePanel({study,code,uses,open,initialVersion}:{study:Study;code:Code;uses:Usage[];open:Open;initialVersion?:number}){
  const [query,search]=useState(''),[version,setVersion]=useState(initialVersion?String(initialVersion):''),[role,setRole]=useState(''),[source,setSource]=useState('');
  const [page,go]=useState(0);
  const [filters,showFilters]=useState(false);
  const participants=useMemo(()=>new Map(study.participants.map(p=>[p.id,p.name])),[study.participants]);
  const matches=(id:string)=>[id,participants.get(id)].join(' ').toLowerCase().includes(query.trim().toLowerCase());
  const rows=uses.filter(r=>matches(r.participant)&&(!role||r.role===role)&&(!source||r.source===source)&&
    (!version||String(r.version)===version));
  const people=groupUsage(rows);
  const tasks=useMemo(()=>reviewTasks(study,code,'stale'),[study,code]).filter(t=>matches(t.participantId));
  const scope=JSON.stringify([query,version,role,source]);
  const snapshot=version&&versionsOf(study,code).find(v=>v.code.version===Number(version));
  const applied=[role,source].filter(Boolean).length;
  const sources=[...new Set(uses.map(r=>r.source))];
  const roles=[...new Set(uses.map(r=>r.role))];
  const canFilter=sources.length>1||roles.length>1;
  return <div className="cu-panel">
    <div className="cu-filters" onChangeCapture={()=>go(0)}>
      <div className="cu-count" aria-live="polite">{rows.length!==uses.length&&'Showing '+rows.length+' of '+uses.length+' uses · '}{describe(rows)}</div>
      <label className="cu-search"><Search size={14}/><input type="search" aria-label="Find participant" placeholder="Find participant" value={query} onChange={e=>search(e.target.value)}/></label>
      {canFilter&&<button className="qv-button" aria-expanded={filters} onClick={()=>showFilters(!filters)}><SlidersHorizontal size={14}/>Filters{applied?' · '+applied:''}</button>}
      {(query||applied>0)&&<button className="qv-text-button" onClick={()=>{go(0);search('');setVersion('');setRole('');setSource('')}}>Clear</button>}
      {filters&&<div className="cu-options">
        {sources.length>1&&<label>Source<select value={source} onChange={e=>setSource(e.target.value)}>
          <option value="">All sources</option>{sources.map(s=><option key={s}>{s}</option>)}
        </select></label>}
        {roles.length>1&&<label>Role on clip<select value={role} onChange={e=>setRole(e.target.value)}>
          <option value="">All roles</option>{roles.map(s=><option value={s} key={s}>{s==='Independent'?'Standalone':s}</option>)}
        </select></label>}
      </div>}
    </div>
    {snapshot&&<div className="cu-note cu-context">
      Filtered by change · {revisionSummary(study,snapshot)}
      {snapshot.revision?.at&&' · '+new Date(snapshot.revision.at).toLocaleString()}
      <button className="qv-text-button" onClick={()=>{setVersion('');search('');setRole('');setSource('');go(0)}}>Show all uses</button>
    </div>}
    {people.slice(page*10,page*10+10).map(([id,list])=>{
      const {clips,quotes,choices}=usageCounts(list);
      return <details className="cu-person" key={scope+id} open={people.length===1}>
        <summary><ChevronRight size={15}/><strong>{id}</strong>{participants.get(id)!==id&&<small>{participants.get(id)}</small>}
          <span>{[clips&&count(clips,'clip'),quotes&&count(quotes,'excerpt'),choices&&count(choices,'group')+' with alternatives'].filter(Boolean).join(' · ')}</span>
        </summary>
        <PersonRows uses={list} open={open} summary={!!code.synthesizedFrom}/>
      </details>
    })}
    {!people.length&&<p className="cu-empty">{!uses.length?'No evidence yet. Child codes have their own usage lists.':'No uses match these filters.'}</p>}
    <Pager page={page} total={people.length} change={go}/>
    {!!tasks.length&&!role&&!source&&!version&&<ReviewList key={query} {...{study,open,code,tasks}}/>}
  </div>;
}

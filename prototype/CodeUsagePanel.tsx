import {ClipActions} from './ClipActions';
import {repeatedTasks,repeatLabel} from './taskRepetitions';
import {conditionTask} from './taskContext';
import React,{useMemo,useState} from 'react';
import {ArrowUpRight,ChevronRight,Search,SlidersHorizontal} from 'lucide-react';
import {participantLabels,type Study,type Code} from './model';
import {groupUsage,usageCounts,reviewTasks,type Usage} from './codeUsage';
import {bookOf} from './codeGroups';
import {versionDiff,versionsOf,revisionSummary} from './revisionData';
import './codeUsage.css';

type Open=(id:string,time?:number,ids?:string[])=>void;
export const count=(n:number,word:string)=>n+' '+word+(n===1?'':'s');
const describe=(uses:Usage[])=>{
  const {participants,clips,quotes}=usageCounts(uses);
  return [count(participants,'participant'),clips&&count(clips,'clip'),quotes&&count(quotes,'excerpt')].filter(Boolean).join(' · ');
};
export function ChangeImpact({study,code,uses,draft}:{study:Study;code:Code;uses:Usage[];draft?:Code}){
  const completed=useMemo(()=>{
    const ids=new Set(uses.filter(u=>u.clipId).map(u=>u.task?.id));
    return reviewTasks(study,code,'complete').filter(t=>ids.has(t.id));
  },[study,code,uses]);
  const fields=draft?versionDiff(code,draft).map(d=>d.field):[];
  return <div className="cu-impact">
    <strong>{draft?'Shared definition · '+(fields.length?fields.join(', ')+' changed':'All participants'):'Direct use'}</strong>
    <div>{describe(uses)}</div>
    <small>Existing evidence stays linked. {draft&&code.parentId!==draft.parentId&&'Parent totals in Analysis may change. '}{completed.length>0&&count(completed.length,'completed task')+' in '+bookOf(code)+' will need review.'}</small>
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
function PersonRows({study,uses,open,summary}:{study:Study;uses:Usage[];open:Open;summary:boolean}){
  const [page,go]=useState(0);
  const repeats=useMemo(()=>repeatedTasks(study.observations),[study.observations]);
  const index=Math.min(page,Math.max(0,Math.ceil(uses.length/8)-1));
  return <div className="cu-uses">
    {uses.slice(index*8,index*8+8).map(r=>{
      const context=[summary&&r.label,r.task&&conditionTask(r.task,study),r.task&&repeatLabel(repeats,r.task.id),r.location||r.source].filter(Boolean).join(' · ');
      const clip=r.clipId&&study.evidence.find(c=>c.id===r.clipId);
      const assigned=r.clipId&&study.assignments.find(a=>a.id===r.id);
      const current=assigned&&study.codes.find(c=>c.id===assigned.codeId);
      const prior=current&&r.version&&r.version<current.version?versionsOf(study,current).find(v=>v.code.version===r.version)?.code:undefined;
      const related=r.role==='Primary'?r.peers:r.primaryLabel;
      return <div className="cu-use" key={r.id}>
        <div className="cu-use-body">
          <div className="cu-use-line">
            <strong>{context}</strong>
            {prior&&<small title={[prior.label,prior.definition].filter(Boolean).join(' · ')}>v{prior.version}</small>}
            {r.role!=='Independent'&&<span className="cu-role" title={r.role==='Alternative'&&r.peers?'Other alternatives · '+r.peers:undefined}>{r.role}</span>}
            {related&&<small>{r.role==='Primary'?'Alternatives':'Primary'} · {related}</small>}
          </div>
          {r.note&&<p>{r.note}</p>}
        </div>
        {r.task&&clip?<ClipActions assignmentId={r.id} study={study} task={r.task} clip={clip} open={open} label={r.range} description={context+' · '+r.range}/>
          :r.task?<button className="qv-text-button" title="Open in Workspace" aria-label={'Open in Workspace · '+context+' '+r.range}
          onClick={()=>open(r.task!.id,r.start,r.ids)}>{r.range||'Open'} <ArrowUpRight size={13}/></button>:r.range&&<small>{r.range}</small>}
      </div>;
    })}
    <Pager total={uses.length} page={index} change={go} size={8}/>
  </div>;
}

export function UsagePanel({study,code,uses,open,initialVersion}:{study:Study;code:Code;uses:Usage[];open:Open;initialVersion?:number}){
  const [query,search]=useState(''),[version,setVersion]=useState(initialVersion?String(initialVersion):''),[role,setRole]=useState(''),[source,setSource]=useState('');
  const [page,go]=useState(0);
  const [filters,showFilters]=useState(false);
  const participants=useMemo(()=>participantLabels(study.participants),[study.participants]);
  const matches=(id:string)=>[id,participants.get(id)].join(' ').toLowerCase().includes(query.trim().toLowerCase());
  const rows=uses.filter(r=>matches(r.participant)&&(!role||r.role===role)&&(!source||r.source===source)&&
    (!version||String(r.version)===version));
  const people=groupUsage(rows).sort(([a],[b])=>(participants.get(a)??a).localeCompare(participants.get(b)??b,undefined,{numeric:true}));
  const scope=JSON.stringify([query,version,role,source]);
  const snapshot=version&&versionsOf(study,code).find(v=>v.code.version===Number(version));
  const applied=[role,source].filter(Boolean).length;
  const sources=[...new Set(uses.map(r=>r.source))];
  const roles=[...new Set(uses.map(r=>r.role))];
  const canFilter=sources.length>1||roles.length>1;
  if(!uses.length)return <p className="cu-empty">No direct uses yet.</p>;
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
          <option value="">All roles</option>{roles.map(s=><option value={s} key={s}>{s}</option>)}
        </select></label>}
      </div>}
    </div>
    {snapshot&&<div className="cu-note cu-context">
      Filtered by change · {revisionSummary(study,snapshot)}
      {snapshot.revision?.at&&' · '+new Date(snapshot.revision.at).toLocaleString()}
      <button className="qv-text-button" onClick={()=>{setVersion('');search('');setRole('');setSource('');go(0)}}>Show all uses</button>
    </div>}
    {people.slice(page*10,page*10+10).map(([id,list])=>{
      const {clips,quotes}=usageCounts(list);
      return <details className="cu-person" key={scope+id} open={people.length===1}>
        <summary><ChevronRight size={15}/><strong title={id}>{participants.get(id)??id}</strong>
          <span>{[clips&&count(clips,'clip'),quotes&&count(quotes,'excerpt')].filter(Boolean).join(' · ')}</span>
        </summary>
        <PersonRows study={study} uses={list} open={open} summary={!!code.synthesizedFrom}/>
      </details>
    })}
    {!people.length&&<p className="cu-empty">No uses match these filters.</p>}
    <Pager page={page} total={people.length} change={go}/>
  </div>;
}

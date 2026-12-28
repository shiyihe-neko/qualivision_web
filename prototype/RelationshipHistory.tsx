import {participantLabel} from './model';
import {repeatedTasks,repeatLabel} from './taskRepetitions';
import {conditionTask} from './taskContext';
import React,{useState} from 'react';
import {Pager} from './CodeUsagePanel';
import {codedIds,recordingDisplayNames} from './recordingEvidence';
import type {Study,Code} from './model';
import {descendantIds} from './analysisData';
import {relations,type Entry} from './clipRelations';
import {History} from 'lucide-react';
import {groupHistory} from './groupHistory';
import {Chip} from './RelationEditor';
import {ClipActions} from './ClipActions';

function GroupHistory({study,id,members,open}:{study:Study;id:string;members:Entry[];open:(task:string,t:number,ids?:string[])=>void}){
  const [page,go]=useState(0);
  const changes=React.useMemo(()=>groupHistory(study,id,members),[study,id,members]);
  const task=study.observations.find(o=>o.id===members[0].clip.observationId);
  return <div className="cu-group-history">
    <strong>Group history</strong>
    {!changes.length&&<p>No recorded changes for this group.</p>}
    {changes.slice(page*6,page*6+6).map(change=><div key={change.id}>
      <time title={new Date(change.at).toLocaleString()}>{new Date(change.at).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}</time>
      <span>{change.title}</span>
      {task&&change.clip&&<ClipActions study={study} task={task} clip={change.clip} open={open}/>}
    </div>)}
    <Pager page={page} total={changes.length} change={go} size={6}/>
  </div>;
}

export function RelationshipHistory({study,code,open}:{study:Study;code:Code;open:(task:string,t:number,ids?:string[])=>void}){
  const repeats=repeatedTasks(study.observations);
  const [query,search]=useState(''),[page,go]=useState(0),[expanded,show]=useState('');
  const tasks=new Map(study.observations.map(o=>[o.id,o]));
  const sessions=new Map(study.sessions.map(s=>[s.id,s.recordings]));
  const location=(task:string)=>{const o=tasks.get(task);return o?[participantLabel(study,o.participantId),conditionTask(o,study),repeatLabel(repeats,o.id)].filter(Boolean).join(' · '):'Former task'};
  const matches=(id:string)=>[location(id),tasks.get(id)?.participantId].join(' ').toLowerCase().includes(query.trim().toLowerCase());
  const ids=code.synthesizedFrom?descendantIds(study,code.id):new Set([code.id]);
  const current=[...relations(study)].filter(([,members])=>members[0].tag.relation?.kind==='choice'&&members.some(m=>ids.has(m.code.id)));
  const groups=current.filter(([,members])=>matches(members[0].clip.observationId));
  const reset=()=>{go(0);show('')};
  const searchable=current.length>1;
  return <div className="rel-history">
    {searchable&&<div className="cu-filters cu-group-filters">
      <input type="search" aria-label="Filter by participant or task" placeholder="Participant or task" value={query} onChange={e=>{search(e.target.value);reset()}}/>
    </div>}
    {groups.slice(page*8,page*8+8).map(([id,members])=>{
      const main=members.find(m=>!m.code.archived);
      return <section key={id} className="cu-group">
        <header><strong>{location(members[0].clip.observationId)}</strong>
          <span>{!main?'No active codes':'Analysis uses '+main.code.label+' by default'}</span>
          <button className="qv-icon-button" title="Group history" aria-label={'Group history · '+location(members[0].clip.observationId)}
            aria-expanded={expanded===id} onClick={()=>show(expanded===id?'':id)}><History size={16}/></button>
        </header>
        {members.map(({tag,code:c,clip})=>{
          const task=tasks.get(clip.observationId);
          const rs=sessions.get(task?.sessionId??'')??[];
          const sources=codedIds(rs,clip);
          return <div key={tag.id} className="rel-row">
            <span className={'rel-state '+(c.deletedAt?'deleted':c.archived?'archived':tag===main?.tag?'':'alternative')}>{c.deletedAt?'Deleted code':c.archived?'Archived':tag===main?.tag?'Primary':'Alternative'}</span>
            <Chip code={c}/><small>{recordingDisplayNames(rs,sources)||'Recording unspecified'}</small>
            {task&&<ClipActions assignmentId={tag.id} {...{study,task,clip,open}}/>}
          </div>;
        })}
        {expanded===id&&<GroupHistory {...{study,id,members,open}}/>}
      </section>
    })}
    <Pager page={page} total={groups.length} change={go} size={8}/>
    {!groups.length&&<p className="cu-empty">{query?'No current groups match this search.':'No current groups.'}
      {query&&<button className="qv-text-button" onClick={()=>{search('');reset()}}>Show all groups</button>}</p>}
  </div>
}

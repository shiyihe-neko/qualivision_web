import {repeatedTasks,repeatLabel} from './taskRepetitions';
import {conditionTask} from './taskContext';
import React,{useState} from 'react';
import {Pager,count} from './CodeUsagePanel';
import {codedIds,recordingNames} from './recordingEvidence';
import type {Study,Code,ClipEvent} from './model';
import {descendantIds} from './analysisData';
import {relations,clipActionKind} from './clipRelations';
import {timeLabel,clipRange} from './clipEditing';
import {Chip} from './RelationEditor';
import {ArrowUpRight} from 'lucide-react';

function Action({event:e,location}:{event:ClipEvent;location:string}){
  const choice=clipActionKind(e.action)==='choice';
  const label=choice?'Set as alternatives':e.action==='Ungrouped'?'Removed relationship':e.action==='Separated mark'?'Removed from group':e.action;
  const ranges=e.items.map(m=>timeLabel(m.start)+(m.end==null?'':'–'+timeLabel(m.end)));
  const sharedRange=new Set(ranges).size===1;
  const sharedSource=new Set(e.items.map(i=>i.source)).size===1;
  return <div className="cu-action">
    <div><strong>{label}</strong><time>{new Date(e.at).toLocaleString()}</time></div>
    <small>{[location,sharedRange&&ranges[0],sharedSource&&e.items[0]?.source].filter(Boolean).join(' · ')}</small>
    <div>{e.items.map((m,i)=>[choice&&(i===0?'Primary':'Alternative'),m.label,!sharedRange&&ranges[i],!sharedSource&&m.source].filter(Boolean).join(' ')).join(' · ')}</div>
  </div>;
}

export function RelationshipHistory({study,code,open}:{study:Study;code:Code;open:(task:string,t:number,ids?:string[])=>void}){
  const repeats=repeatedTasks(study.observations);
  const [query,search]=useState(''),[page,go]=useState(0),[past,goPast]=useState(0);
  const tasks=new Map(study.observations.map(o=>[o.id,o]));
  const people=new Map(study.participants.map(p=>[p.id,p.name]));
  const sessions=new Map(study.sessions.map(s=>[s.id,s.recordings]));
  const location=(task:string)=>{const o=tasks.get(task);return o?[o.participantId,conditionTask(o,study),repeatLabel(repeats,o.id)].filter(Boolean).join(' · '):'Former task'};
  const matches=(id:string)=>[location(id),people.get(tasks.get(id)?.participantId??'')].join(' ').toLowerCase().includes(query.trim().toLowerCase());
  const ids=code.synthesizedFrom?descendantIds(study,code.id):new Set([code.id]);
  const current=[...relations(study)].filter(([,members])=>members[0].tag.relation?.kind==='choice'&&members.some(m=>ids.has(m.code.id)));
  const groups=current.filter(([,members])=>matches(members[0].clip.observationId));
  const history=(study.clipEvents??[]).filter(e=>e.items.some(i=>ids.has(i.codeId)));
  const events=history.filter(e=>matches(e.task)).reverse();
  const reset=()=>{go(0);goPast(0)};
  const searchable=current.length>1||history.length>8;
  return <div className="rel-history">
    {searchable&&<div className="cu-filters cu-group-filters">
      <input type="search" aria-label="Filter by participant or task" placeholder="Participant or task" value={query} onChange={e=>{search(e.target.value);reset()}}/>
    </div>}
    {groups.slice(page*8,page*8+8).map(([id,members])=>{
      const main=members.find(m=>!m.code.archived);
      return <section key={id} className="cu-group">
        <header><strong>{location(members[0].clip.observationId)}</strong>
          <span>{!main?'No active codes':'Analysis uses '+main.code.label+' by default'}</span>
        </header>
        {members.map(({tag,code:c,clip})=>{
          const rs=sessions.get(tasks.get(clip.observationId)?.sessionId??'')??[];
          const sources=codedIds(rs,clip);
          return <div key={tag.id} className="rel-row">
            <span className={'rel-state '+(c.deletedAt?'deleted':c.archived?'archived':tag===main?.tag?'':'alternative')}>{c.deletedAt?'Deleted code':c.archived?'Archived':tag===main?.tag?'Primary':'Alternative'}</span>
            <Chip code={c}/><small>{recordingNames(rs,sources)||'Recording unspecified'}</small>
            <button className="rel-jump" onClick={()=>open(clip.observationId,clip.start,sources)}>{clipRange(clip)} <ArrowUpRight size={13}/></button>
          </div>;
        })}
      </section>
    })}
    <Pager page={page} total={groups.length} change={go} size={8}/>
    {!groups.length&&<p className="cu-empty">{query?'No current groups match this search.':'No current groups.'}
      {query&&<button className="qv-text-button" onClick={()=>{search('');reset()}}>Show all groups</button>}</p>}
    {!!events.length&&<details className="cu-log">
      <summary>Activity log · {count(events.length,'action')}</summary>
      {events.slice(past*8,past*8+8).map(e=><Action key={e.id} event={e} location={location(e.task)}/>)}
      <Pager page={past} total={events.length} change={goPast} size={8}/>
    </details>}
  </div>
}

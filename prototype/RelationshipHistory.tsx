import {repeatedTasks,repeatLabel} from './taskRepetitions';
import {conditionTask} from './taskContext';
import React,{useState} from 'react';
import {Pager,count} from './CodeUsagePanel';
import {codedIds,recordingNames} from './recordingEvidence';
import type {Study,Code,ClipEvent} from './model';
import {bookOf} from './codeGroups';
import {descendantIds} from './analysisData';
import {relations,clipActionKind} from './clipRelations';
import {timeLabel,clipRange} from './clipEditing';
import {Chip} from './RelationEditor';
import {ArrowDownRight,ArrowUpRight} from 'lucide-react';

function Action({event:e,location}:{event:ClipEvent;location:string}){
  const choice=clipActionKind(e.action)==='choice';
  const label=choice?'Grouped as alternatives':e.action==='Separated mark'?'Removed from group':e.action;
  const ranges=e.items.map(m=>timeLabel(m.start)+(m.end==null?'':'–'+timeLabel(m.end)));
  const sharedRange=new Set(ranges).size===1;
  const sharedSource=new Set(e.items.map(i=>i.source)).size===1;
  return <div className="cu-action">
    <div><strong>{label}</strong><time>{new Date(e.at).toLocaleString()}</time></div>
    <small>{[location,sharedRange&&ranges[0],sharedSource&&e.items[0]?.source].filter(Boolean).join(' · ')}</small>
    <div>{e.items.map((m,i)=>[choice&&(i===0?'Primary':'Alternative'),m.label,!sharedRange&&ranges[i],!sharedSource&&m.source].filter(Boolean).join(' ')).join(' · ')}</div>
  </div>;
}

export function RelationshipHistory({study,code,book,open}:{study:Study;code?:Code;book?:string;open?:(task:string,t:number,ids?:string[])=>void}){
  const repeats=repeatedTasks(study.observations);
  const [query,search]=useState(''),[kind,filter]=useState(''),[page,go]=useState(0),[past,goPast]=useState(0);
  const tasks=new Map(study.observations.map(o=>[o.id,o]));
  const people=new Map(study.participants.map(p=>[p.id,p.name]));
  const sessions=new Map(study.sessions.map(s=>[s.id,s.recordings]));
  const location=(task:string)=>{const o=tasks.get(task);return o?[o.participantId,conditionTask(o,study),repeatLabel(repeats,o.id)].filter(Boolean).join(' · '):'Former task'};
  const matches=(id:string)=>[location(id),people.get(tasks.get(id)?.participantId??'')].join(' ').toLowerCase().includes(query.trim().toLowerCase());
  const ids=code?.synthesizedFrom?descendantIds(study,code.id):new Set(study.codes.filter(c=>code?c.id===code.id:!book||bookOf(c)===book).map(c=>c.id));
  const visible=(c:Code)=>ids.has(c.id);
  const all=[...relations(study)].filter(([,members])=>members.some(m=>visible(m.code))&&matches(members[0].clip.observationId));
  const byKind=(key:string)=>key?all.filter(([,members])=>members[0].tag.relation?.kind===key):all;
  const groups=byKind(kind);
  const archived=study.codes.filter(c=>c.archived&&visible(c));
  const parents=code?[]:study.codes.flatMap(p=>{
    const children=study.codes.filter(c=>c.parentId===p.id||p.synthesizedFrom?.includes(c.id));
    return children.length&&(visible(p)||children.some(visible))?[{p,children}]:[];
  });
  const events=(study.clipEvents??[]).filter(e=>(!kind||clipActionKind(e.action)===kind)&&matches(e.task)&&e.items.some(i=>ids.has(i.codeId))).reverse();
  const reset=()=>{go(0);goPast(0)};
  return <div className="rel-history">
    {!code&&parents.map(({p,children})=><div className="rel-row" key={p.id}><span className="rel-state">{p.synthesizedFrom?'Summary parent':'Parent'}</span><Chip code={p}/><ArrowDownRight size={15}/>
      {children.map(c=><Chip key={c.id} code={c}/>)}</div>)}
    {!code&&archived.map(c=><div key={c.id} className="rel-row"><span className={c.deletedAt?'rel-state deleted':'rel-state archived'}>{c.deletedAt?'Deleted code':'Archived'}</span><Chip code={c}/><small>Evidence retained</small></div>)}
    <div className="cu-filters cu-group-filters">
      <div role="group" aria-label="Current clip groups">{[['','All groups'],['choice','Alternatives'],['keep','Kept together']].map(([key,label])=>
        <button key={key} aria-pressed={kind===key} onClick={()=>{filter(key);reset()}}>{label} <span>{byKind(key).length}</span></button>)}</div>
      <input type="search" aria-label="Find participant or task" placeholder="Participant or task" value={query} onChange={e=>{search(e.target.value);reset()}}/>
    </div>
    {code&&<p className="cu-note">Each group applies only to the clips shown. The codes stay independent in the codebook.</p>}
    {groups.slice(page*8,page*8+8).map(([id,members])=>{
      const keep=members[0].tag.relation?.kind==='keep',main=members.find(m=>!m.code.archived);
      return <section key={id} className="cu-group">
        <header><strong>{location(members[0].clip.observationId)}{!code&&' · '+bookOf(members[0].code)}</strong>
          <span>{!main?'No active codes':keep?'Analysis includes all active codes':'Analysis uses '+main.code.label+' by default'}</span>
        </header>
        {members.map(({tag,code:c,clip})=>{
          const rs=sessions.get(tasks.get(clip.observationId)?.sessionId??'')??[];
          const sources=codedIds(rs,clip);
          return <div key={tag.id} className="rel-row">
            <span className={'rel-state '+(c.deletedAt?'deleted':c.archived?'archived':keep?'kept':tag===main?.tag?'':'alternative')}>{c.deletedAt?'Deleted code':c.archived?'Archived':keep?'Kept together':tag===main?.tag?'Primary':'Alternative'}</span>
            <Chip code={c}/><small>{recordingNames(rs,sources)||'Recording unspecified'}</small>
            {open?<button className="rel-jump" onClick={()=>open(clip.observationId,clip.start,sources)}>{clipRange(clip)} <ArrowUpRight size={13}/></button>:<small>{clipRange(clip)}</small>}
          </div>;
        })}
      </section>
    })}
    <Pager page={page} total={groups.length} change={go} size={8}/>
    {!groups.length&&<p className="cu-empty">{kind==='keep'?'No current groups are kept together.':kind==='choice'?'No current groups have alternatives.':query?'No current groups match this search.':'No current groups.'}
      {(kind||query)&&<button className="qv-text-button" onClick={()=>{filter('');search('');reset()}}>Show all groups</button>}</p>}
    {!!events.length&&<details className="cu-log" key={kind}>
      <summary>Activity log · {count(events.length,'action')}{kind==='keep'?' to keep codes together':kind==='choice'?' to group alternatives':''}</summary>
      <p className="cu-note">One group can change several times. Only the current groups above apply in Analysis.</p>
      {events.slice(past*8,past*8+8).map(e=><Action key={e.id} event={e} location={location(e.task)}/>)}
      <Pager page={past} total={events.length} change={goPast} size={8}/>
    </details>}
  </div>
}

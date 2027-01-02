import React,{useEffect,useRef} from 'react';
import {X} from 'lucide-react';
import {participantLabel,type Study} from './model';
import {conditionTask} from './taskContext';
import {clipRange} from './clipEditing';
import {ClipActions,type OpenClip} from './ClipActions';
import {impactEvidence} from './planImpact';
import {pairedMetrics,type PairedData,type PairMetric,type TaskPair} from './pairedStreams';
import type {Entry} from './clipRelations';

function versionDefinition(study:Study,m:Entry){
  const version=m.tag.codeVersion;
  return m.code.version===version?m.code.definition:study.revisions.flatMap(r=>[r.before,r.after]).find(c=>c?.id===m.code.id&&c.version===version)?.definition??'Earlier definition unavailable';
}
export function ImpactEvidence({study,data,tasks,metric,item,close,open}:{study:Study;data:PairedData;tasks:TaskPair[];metric:PairMetric;item:string;close:()=>void;open:OpenClip}){
  const root=useRef<HTMLElement>(null),row=pairedMetrics(tasks,data.codes,metric).find(r=>r.key===item);
  const cases=impactEvidence(data,tasks,metric,item);
  useEffect(()=>{root.current?.scrollIntoView({block:'nearest'})},[item,metric]);
  if(!row)return null;
  const fmt=(n:number|null)=>n===null?'—':String(+n.toFixed(3))+row.unit;
  function mark(m:Entry,side:string,index:number){
    return <div className="sp-evidence-mark" key={m.tag.id+':'+index}>
      <ClipActions study={study} task={study.observations.find(o=>o.id===m.clip.observationId)!} clip={m.clip} open={open}
        description={side+' · '+m.code.label+' · '+clipRange(m.clip)}
        label={<span title={versionDefinition(study,m)}><b style={{borderColor:m.code.color}}>{m.code.label}</b> · {clipRange(m.clip)} <small>v{m.tag.codeVersion}</small></span>}/>
      {m.clip.sourceAnchors?.some(a=>a.review)&&<small>Source changed · verify timestamps</small>}
    </div>;
  }
  return <aside className="sp-evidence qx-detail" aria-label="Difference evidence" ref={root} data-html2canvas-ignore>
    <div className="qa-line"><strong>{row.name} · changed evidence</strong><span>{cases.length} {cases.length===1?'task':'tasks'}</span>
      <button className="qv-icon-button" aria-label="Close difference evidence" onClick={close}><X size={16}/></button></div>
    <p>Play a clip here or open its original time in Workspace. Your coding is unchanged.
      {metric==='Share'?' Other codes are shown because they contribute to the share denominator.':''}
      {metric==='Probability'?' All outgoing transitions from the first code are shown, including the probability denominator.':''}</p>
    {!cases.length&&<p>No changed evidence for this measure in these tasks. Equal counts can still hide boundary changes in other measures.</p>}
    {cases.map(({pair,matches,values})=><article className="sp-evidence-task" key={pair.task.id}>
      <strong>{participantLabel(study,pair.task.participantId)} · {conditionTask(pair.task,study)} · Trial {pair.task.trial}</strong>
      <small>A {fmt(values[0])} → B {fmt(values[1])}{values[0]!==null&&values[1]!==null?' · B − A '+(+(values[1]-values[0]).toFixed(3))+(row.unit==='%'?' pp':row.unit):''}</small>
      <div className="sp-evidence-lanes">{matches.map((groups,i)=><section key={i} aria-label={'Evidence '+(i?'B':'A')}>
        <h4>{i?'B':'A'} · {data.labels[i]}</h4>
        {!groups.length&&<p>No matching marks · 0</p>}
        {groups.map((group,j)=><div className="sp-evidence-match" key={j}>{group.map((m,k)=>mark(m,i?'B':'A',k))}</div>)}
      </section>)}</div>
      {row.key==='coverage'&&<details><summary>Common time denominator · {pair.coverage?.denominator==null?'Unavailable':pair.coverage.denominator+' s'} · {data.denominatorLabel}</summary>
        {pair.coverage?.marks.map((m,i)=>mark(m,'Common eligibility',i))}
        {!pair.coverage?.marks.length&&<p>{pair.coverage?.denominator==null?'No reviewed eligible time. Coverage is missing on both sides.':'The same original task bounds are used on both sides.'}</p>}
      </details>}
    </article>)}
  </aside>;
}

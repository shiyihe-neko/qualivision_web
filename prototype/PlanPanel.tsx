import React from 'react';
import {type Study} from './model';
import {planBooks,plansFor} from './codingPlans';
import {comparisonPlans,type PlanComparison} from './planImpact';
import {comparisonIntentLabel,intentKinds,intentDecisions,type ComparisonIntent} from './comparisonIntent';
import {useExperiment} from './experimentContext';
type Overrides=[string,string][];
// Preserve access to saved work without creating new versions or changing today's timeline.
export function AnalysisPlans({study,book,value,change}:{study:Study;book?:string;value:Overrides;change:(v:Overrides)=>void}){
  const books=planBooks(study).filter(b=>!book||b===book),selected=new Map(value);
  if(!books.length)return null;
  return <details className="rel-analysis"><summary>Earlier work · {books.some(b=>selected.get(b))?'Saved results selected':'Using current timeline'}</summary>
    {books.map(b=><label key={b} className="rel-row">{b}
      <select aria-label={'Earlier work · '+b} value={selected.get(b)??''} onChange={e=>change([...selected.set(b,e.target.value)])}>
        <option value="">Current timeline</option>
        {plansFor(study,b).map(p=><option key={p.id} value={p.id}>{p.name}{p.primary?' · Previous default':''}</option>)}
      </select>
    </label>)}
  </details>
}

export function PlanComparisonControls({study,value,change,exit,useSecond}:{study:Study;value:PlanComparison;change:(v:PlanComparison)=>void;exit:()=>void;useSecond:()=>void}){
  const experiment=useExperiment();
  const options=comparisonPlans(study,value.bookId);
  const intent=value.intent??{version:1 as const,kind:'unspecified' as const,reason:'',decision:'undecided' as const};
  const update=(patch:Partial<ComparisonIntent>)=>{change({...value,intent:{...intent,...patch}});experiment.event('comparison','Changed comparison intent')};
  return <div><div className="sp-plan-controls" role="group" aria-label="Compare coding versions">
    <label>A<select aria-label="Coding version A" value={value.first} onChange={e=>change({...value,first:e.target.value,intent:undefined})}>
      {options.map(p=><option key={p.id} value={p.id} disabled={p.id===value.second}>{p.label}</option>)}</select></label>
    <button className="qv-text-button" aria-label="Swap coding versions" title="Swap A and B" onClick={()=>change({...value,first:value.second,second:value.first})}>⇄</button>
    <label>B<select aria-label="Coding version B" value={value.second} onChange={e=>change({...value,second:e.target.value,intent:undefined})}>
      {options.map(p=><option key={p.id} value={p.id} disabled={p.id===value.first}>{p.label}</option>)}</select></label>
    <button className="qv-text-button" onClick={useSecond}>Use B in analysis</button>
    <button className="qv-button" onClick={exit}>Exit comparison</button>
  </div><details className="qx-method"><summary>Comparison purpose · {comparisonIntentLabel(value.intent)}</summary>
    <label>Purpose <select aria-label="Comparison purpose" value={intent.kind} onChange={e=>update({kind:e.target.value as ComparisonIntent['kind']})}>{Object.entries(intentKinds).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
    <p>{intent.kind==='correction'?'Check a proposed correction against the source. Keeping a comparison does not certify both versions as valid.':intent.kind==='coexistence'?'Two labels can both apply. This note does not make them mutually exclusive or change clip relationships.':intent.kind==='interpretation'?'Preserve a different possible reading without assuming that either is correct.':'Optional: describe why you are comparing these versions. No purpose is inferred for existing work.'}</p>
    <label>Reason · optional<textarea key={JSON.stringify([value.first,value.second,intent.reason])} aria-label="Comparison reason" rows={2} maxLength={2000} defaultValue={intent.reason} onBlur={e=>{if(e.target.value!==intent.reason)update({reason:e.target.value})}}/></label>
    <label>Decision <select aria-label="Comparison decision" value={intent.decision} onChange={e=>update({decision:e.target.value as ComparisonIntent['decision']})}>{Object.entries(intentDecisions).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
    <p>Changing a time denominator or normalization changes the analysis basis, not the coding. Use Calculation &amp; included data for that setting; A/B still uses one common basis. Purpose and reason are saved with views and linked analyses; report text is not changed.</p>
  </details></div>;
}

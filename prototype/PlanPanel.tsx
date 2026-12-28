import React from 'react';
import {type Study} from './model';
import {planBooks,plansFor} from './codingPlans';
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

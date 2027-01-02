import React,{useState} from 'react';
import {comparisonMedia,replayComparisonInputs,currentComparison} from './comparisonInputs';
import {StreamComparison} from './StreamComparison';
import {FigureContext} from './AddFigure';
import {pairedMetrics,type PairMetric} from './pairedStreams';
import {ResultTable} from './ResultTable';
import {download,type AnalysisResult,type Study,type Row} from './model';

export function ComparisonInputReview({study,item,open,notify}:{study:Study;item:AnalysisResult;open:(id:string,time?:number,recordings?:string[])=>void;notify:(s:string)=>void}){
 const [expanded,expand]=useState(false),[side,setSide]=useState<'saved'|'current'>('saved'),[metric,setMetric]=useState<PairMetric>('Count');
 if(item.recipe?.figure!=='streams'||!item.recipe.settings.planComparison)return null;
 const input=item.comparisonInputs;
 let replay:ReturnType<typeof replayComparisonInputs>|undefined,error='',current:ReturnType<typeof currentComparison>|undefined,currentError='';
 if(expanded&&input){try{replay=replayComparisonInputs(input)}catch(e){error=(e as Error).message}try{current=currentComparison(item,study)}catch(e){currentError=(e as Error).message}}
 const saved=replay&&comparisonMedia(replay.study,study),data=side==='saved'?replay?.data:current;
 const before=replay?pairedMetrics([...replay.data.pairs.values()],replay.data.codes,metric):[];
 const after=current?pairedMetrics([...current.pairs.values()],current.codes,metric):[];
 const rows:Row[]=[...new Set([...before,...after].map(r=>r.key))].map(key=>{
  const a=before.find(r=>r.key===key),b=after.find(r=>r.key===key);
  return {Measure:(a??b)!.name,Unit:(a??b)!.unit.trim(),'Saved A':a?.values[0]??null,'Saved B':a?.values[1]??null,'Current A':b?.values[0]??null,'Current B':b?.values[1]??null};
 });
 return <details className="qr-source-context" onToggle={e=>expand(e.currentTarget.open)}>
  <summary>Advanced · Comparison inputs{input?' · saved':''}</summary>
  {!input?<p>Inputs not saved. This older comparison refreshes from current project data. Add the comparison again and choose Save comparison inputs to make a new reproducible record.</p>:<>
   <p>Saved {new Date(input.capturedAt).toLocaleString()} · {input.engine}. Recalculated from saved coding, task bounds and definitions. Original files are referenced separately.</p>
   {error&&<p role="alert">{error}</p>}{currentError&&<p role="status">Current comparison unavailable: {currentError}</p>}
   {!!rows.length&&<><label>Measure <select aria-label="Saved comparison measure" value={metric} onChange={e=>setMetric(e.target.value as PairMetric)}>{(['Overview','Count','Duration','Share','Transitions','Probability'] as PairMetric[]).map(m=><option key={m}>{m}</option>)}</select></label><ResultTable rows={rows.map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,typeof v==='number'?+v.toPrecision(6):v])))}/></>}
   <div className="qr-actions" role="group" aria-label="Comparison input version"><button className="qv-button" aria-pressed={side==='saved'} onClick={()=>setSide('saved')}>Saved inputs</button><button className="qv-button" aria-pressed={side==='current'} onClick={()=>setSide('current')}>Current inputs</button>
    <button className="qv-text-button" onClick={()=>download(item.id+'-comparison-inputs.json',JSON.stringify(input,null,2),'application/json')}>Download inputs</button></div>
   {expanded&&data&&<><p role="status">{side==='saved'?'Saved inputs · independent of later project edits':'Current inputs · reflects the present project'}</p>
    <FigureContext.Provider value={null}><StreamComparison study={side==='saved'?saved!:study} data={data} by="overall" order={[]} mode={metric==='Overview'?'Statistics':['Transitions','Probability'].includes(metric)?'Transitions':'Frequency'} metricOverride={metric} inputVersion={side} open={(id,time,recordings)=>{
     if(side==='current'){open(id,time,recordings);return}
     const task=saved!.observations.find(o=>o.id===id),now=study.observations.find(o=>o.id===id);
     const media=saved!.sessions.find(s=>s.id===task?.sessionId)?.recordings.filter(r=>!recordings?.length||recordings.includes(r.id))??[];
     if(!task||!now||now.sessionId!==task.sessionId||now.start!==task.start||now.end!==task.end||!media.length||media.some(r=>!r.fileKey&&!r.src)){notify('The saved source version is unavailable or its timeline changed. Saved values and references are retained.');return}
     open(id,time,recordings);
    }}/></FigureContext.Provider>
   </>}
  </>}
 </details>;
}

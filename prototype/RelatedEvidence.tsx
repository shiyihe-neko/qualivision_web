import React,{useMemo,useState} from 'react';
import {ClipButtons} from './ClipActions';
import {ArrowLeft,ArrowRight,ArrowUpRight,Download} from 'lucide-react';
import {bookOf,codeLabel} from './codeGroups';
import {evidenceBooks,evidenceChoices,evidenceIndex,matchGroups,searchEvidence,type SearchMode,type SearchScope} from './evidenceSearch';
import {download,taskLabel,type Observation,type Study,type Code} from './model';
import {compactClipRange} from './clipEditing';
import {textFileLabel} from './recordingEvidence';
import {evidenceCSV,type RecordItem} from './sourceEvidence';
import {CodeOptions,EvidenceBook,EvidenceSearch} from './EvidenceControls';
import Help from './Help';
import type {Playback} from './playback';
import {RecodeNotice,RecodePicker} from './RecodePicker';
import {EvidencePlayer} from './EvidencePlayer';

type Props={study:Study;origin:Observation;tags:string[];seed:RecordItem[];playback:Playback;pause:()=>void;close:()=>void;open:(row:RecordItem)=>void};
export function RelatedEvidence({study,origin,tags,seed,close,open,pause,playback}:Props){
  const index=useMemo(()=>evidenceIndex(study,origin,seed.map(r=>r.id),tags),[study,origin,seed,tags]);
  const [preview,setPreview]=useState<RecordItem>();
  const [scope,setScope]=useState<SearchScope>(()=>index.hits.some(h=>h.row.participant===origin.participantId)?'tasks':'others');
  const [sameTask,setSameTask]=useState(false);
  const task=taskLabel(study,origin.task);
  const taskSwitch=scope==='others'&&!!task.trim()&&task!=='Task activity';
  const scoped=useMemo(()=>({scope,sameTask:taskSwitch&&sameTask}),[scope,taskSwitch,sameTask]);
  const {codes:available,sharedDiffers,showCodes,sequences}=useMemo(()=>evidenceChoices(index,scoped),[index,scoped]);
  const defaultChoice=index.shared.size?'shared':'all';
  const [choice,choose]=useState(defaultChoice);
  const [query,setQuery]=useState('');
  const [limit,setLimit]=useState(10);
  const codeId=choice.startsWith('code:')?choice.slice(5):'';
  const pattern=choice.startsWith('pair:')?choice.slice(5):'';
  const mode:SearchMode=choice==='sequence'||pattern?'sequence':choice==='shared'?'shared':'all';
  const results=useMemo(()=>searchEvidence(index,{...scoped,mode,query,codeId,pattern}),
    [index,scoped,mode,query,codeId,pattern]);
  const codes=study.codes.filter(c=>(showCodes&&available.has(c.id))||c.id===codeId);
  const patterns=Array.from(index.patterns).filter(([key])=>sequences.has(key)||key===pattern);
  const showPicker=sharedDiffers||codes.length>0||patterns.length>0||mode==='sequence';
  const reset=()=>{choose(defaultChoice);setQuery('');setLimit(10)};
  const sections=evidenceBooks(results.slice(0,limit),hit=>hit.row.code);
  const showBooks=new Set(study.codes.filter(c=>!c.deletedAt&&!c.archived).map(bookOf)).size>1;
  const exportMatches=()=>{
    const rows=Array.from(new Set(results.flatMap(h=>h.next?[h.row,h.next]:[h.row])));
    download('qualivision-matches.csv',evidenceCSV(rows,index.records),'text/csv');
  };
  const label=(code?:Code)=><span className="ev-match-label">
    {code&&<i style={{background:code.color}}/>}{code?.label??'Note'}
  </span>;
  const mark=(r:RecordItem,peers:RecordItem[])=>{
    const name=r.material?textFileLabel(r.material):r.file;
    const badge=!index.primary(r)&&<small>Alternative</small>;
    if(r.clip){
      const range=compactClipRange(r.clip,peers.flatMap(p=>p.clip?[p.clip]:[]));
      return <ClipButtons label={<><time>{range}</time>{badge}</>}
        description={[r.code?.label,index.labels.get(r.id),range].filter(Boolean).join(' · ')}
        play={()=>{pause();setPreview(r)}} jump={()=>open(r)}/>;
    }
    return <button className="qv-text-button ev-mark" title={['Open in Workspace',index.labels.get(r.id),name,r.range].filter(Boolean).join(' · ')}
      aria-label={['Open in Workspace',r.code?.label,r.range,name].filter(Boolean).join(' ')}
      onClick={()=>open(r)}>{name}<ArrowUpRight size={13}/>{badge}</button>;
  };
  return <section className="qv-panel qv-workspace-evidence" aria-label="Evidence">
    <header className="qv-panel-heading">
      <button className="qv-text-button ev-back" onClick={close}><ArrowLeft size={15}/>This task</button>
      <strong>Find similar</strong>
      {!!results.length&&<span role="status" className="ev-count">{results.length} {results.length===1?'match':'matches'}</span>}
      <Help label="Find similar">Match codes or consecutive clip starts from this task. Choose a specific code or All evidence to include alternatives.</Help>
      <button className="qv-icon-button" aria-label="Export matching evidence CSV" disabled={!results.length} onClick={exportMatches}><Download size={15}/></button>
    </header>
    <RecodeNotice area="evidence"/>
    <section className="ev-tools" onChange={()=>setLimit(10)}>
      <EvidenceSearch value={query} change={setQuery} related/>
      <select aria-label="Search scope" value={scope} onChange={e=>setScope(e.target.value as SearchScope)}>
        <option value="tasks">This participant · Other tasks</option>
        <option value="others">Other participants</option>
      </select>
      {taskSwitch&&<div className="ev-order ev-task-scope" role="group" aria-label="Task scope">
        <button aria-pressed={!sameTask} onClick={()=>{setSameTask(false);setLimit(10)}}>All tasks</button>
        <button aria-pressed={sameTask} data-hint={'Match '+task+' across conditions'} onClick={()=>{setSameTask(true);setLimit(10)}}>Same task</button>
      </div>}
      {showPicker&&<select aria-label="Match by" value={choice==='shared'&&!sharedDiffers?'all':choice} onChange={e=>choose(e.target.value)}>
        {sharedDiffers&&<option value="shared">Codes from this task</option>}
        {(patterns.length>1||choice==='sequence')&&<option value="sequence">Same sequence</option>}
        <option value="all">All evidence</option>
        <CodeOptions codes={codes} prefix="code:"/>
        {patterns.length>0&&<optgroup label="Sequences">
          {patterns.map(([key,{row,next}])=><option key={key} value={'pair:'+key}>{codeLabel(row.code!,study.codes)} → {codeLabel(next.code!,study.codes)}</option>)}
        </optgroup>}
      </select>}
      {(query||choice!==defaultChoice&&(choice!=='all'||sharedDiffers))&&<button className="qv-text-button" onClick={reset}>Reset</button>}
    </section>
    <div className="evidence-sections">
      {!results.length&&<section role="status" className="ev-none">No matches
        {(query||codeId||mode==='sequence'||mode==='shared'&&sharedDiffers)
          ?<button className="qv-text-button" onClick={()=>{choose('all');setQuery('');setLimit(10)}}>Show all evidence</button>
          :scoped.sameTask&&<button className="qv-text-button" onClick={()=>{setSameTask(false);setLimit(10)}}>Show all tasks</button>}
      </section>}
      {sections.map(({book,items})=><section className="ev-book" key={book}>
        {book&&(showBooks||book!=='Main')&&<EvidenceBook name={book}/>}
        {matchGroups(items).map(({key,groups})=><section key={key} className="ev-context-group">
          <h4>{index.labels.get(groups[0][0].row.id)}</h4>
          {groups.map(group=>{
            const {row,next}=group[0];
            const peers=group.flatMap(h=>h.next?[h.row,h.next]:[h.row]);
            return <div className="ev-hit" key={JSON.stringify([row.id,next?.id])}>
              <div className="ev-hit-name">
                {label(row.code)}
                {next?.code&&<><ArrowRight size={14}/>{bookOf(next.code)!==book&&<strong>{bookOf(next.code)}</strong>}{label(next.code)}</>}
              </div>
              <div className="ev-hit-list">
                {group.map(({row,next})=>{
                  const details=!next&&(row.quote||row.memo);
                  return <div className={'ev-hit-item'+(details?' has-note':'')} key={JSON.stringify([row.id,next?.id])}>
                    {mark(row,peers)}{next&&<><ArrowRight size={13}/>{mark(next,peers)}</>}
                    {details&&<span className="ev-snippet">{row.quote&&<q>{row.quote}</q>}{row.memo}</span>}
                  </div>;
                })}
              </div>
            </div>;
          })}
        </section>)}
      </section>)}
      {results.length>limit&&<button className="qv-text-button ev-more" onClick={()=>setLimit(limit+10)}>Show more</button>}
    </div>
    {preview?.clip&&preview.task&&<EvidencePlayer project={study.id} clip={preview.clip} observation={preview.task}
      actions={<RecodePicker study={study} id={preview.id} close={()=>setPreview(undefined)}/>}
      context={index.labels.get(preview.id)} recordings={study.sessions.find(s=>s.id===preview.task!.sessionId)?.recordings??[]}
      playback={playback} close={()=>setPreview(undefined)} jump={id=>open(id?{...preview,recordingIds:[id]}:preview)}/>}
  </section>;
}

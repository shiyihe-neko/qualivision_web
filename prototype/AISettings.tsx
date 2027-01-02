import {ProposalHistory} from './ProposalAssist';
import {ExperimentSettings} from './ExperimentSettings';
import {researchTiming} from './experiment';
import {AIActivityHistory} from './AIActivity';
import React,{useEffect,useState} from 'react';
import {ArrowLeftRight,BookOpen,ChartNoAxesCombined,ChevronDown,ChevronRight,FileText,FlaskConical,History,Mic,PlugZap,ShieldCheck,Sparkles,Tags} from 'lucide-react';
import {adapterUrl,CONFIG_KEY,defaults,getAIKey,loadAIConfig,setAIKey} from './aiClient';
import {effective,eventRows,levelIds,levels,stageIds,stages,toggleAssistance,onDemandPlan,type Level,type ResearchRun} from './assistance';
import {useResearch} from './Research';
import {download,toCsv} from './model';
import {confirmAction} from './dialogs';
import {useDraftWarning} from './libraryStorage';

const icons={preparation:Mic,codebook:BookOpen,coding:Tags,comparison:ArrowLeftRight,analysis:ChartNoAxesCombined,reporting:FileText};
const descriptions={off:'No assistance.',demand:'Wait for me to ask.',proactive:'Offer a suggestion that I can open or dismiss.',automatic:'Show a draft immediately for review.'};
const locations={preparation:'Participants',codebook:'Codebook',coding:'Workspace',comparison:'Compare',analysis:'Analysis',reporting:'Evidence & reporting'};
export default function AISettings({notify}:{notify:(s:string)=>void}){
  const {plan,change,active,error,study,openEvidence}=useResearch();
  const [showLog,show]=useState(false);
  const enabled=stageIds.filter(s=>plan.levels[s]!=='off');
  const practicing=!!active?.examples;
  const live=effective(plan,'preparation')!=='off'&&!practicing;
  return <div className="ai-settings">
    <header><h1>AI & research</h1><span>AI creates drafts. You decide what to keep and publish.</span></header>
    {error&&<p role="alert">{error}</p>}
    <div className="ai-layout">
      <section className="qv-panel">
        <div className="ai-heading">
          <Sparkles size={18}/><h2>AI assistance</h2>
          <button type="button" className="ai-switch" role="switch" aria-label="AI assistance" aria-checked={plan.enabled}
            onClick={()=>change(toggleAssistance(plan,!plan.enabled))}>{plan.enabled?'On':'Off'}<i/></button>
        </div>
        <p className="ai-summary" role="status">{!plan.enabled?'Turn on AI when you want help.':
          !enabled.length?'Choose a stage in Advanced.':practicing?'Practice uses local examples only. No files are sent.':
          live?'Use Ask AI for a draft, or Workspace → Transcript for transcription.':'Use Ask AI in enabled stages for a draft.'}</p>
        <p className="ai-policy">Requests are confirmed before sending. Drafts stay separate until you review them; AI never publishes a report.</p>
        <details className="ai-advanced"><summary><ChevronRight size={14}/>Advanced</summary>
        <AIActivityHistory study={study} open={openEvidence}/>
        <div className="ai-body"><p>Adjust assistance by stage. These preferences stay in this browser for this project.</p>
        <button className="qv-text-button" onClick={()=>change(onDemandPlan(plan))}>Use on demand for all stages</button></div>
        <div className="ai-stages">{stageIds.map(id=>{
          const Icon=icons[id],mode=plan.levels[id];
          return <label key={id}>
            <Icon size={17}/><span><b>{stages[id][0]}</b>
              <small>{practicing?locations[id]+' · '+descriptions[mode]:stages[id][1]}{!practicing&&id!=='preparation'&&mode!=='off'&&<em>Compatible proposal service required</em>}</small></span>
            <select aria-label={stages[id][0]+' assistance'} className={mode!=='off'?'chosen':''} value={mode}
              onChange={e=>change({...plan,levels:{...plan.levels,[id]:e.target.value as Level}})}>
              {levelIds.map(k=><option key={k} value={k}>{levels[k]}</option>)}
            </select>
          </label>;
        })}</div>
        <details className="ai-help"><summary><ChevronRight size={14}/>How do these levels work?</summary>
          {levelIds.map(k=><p key={k}><b>{levels[k]}</b> · {descriptions[k]}</p>)}
          <p>Practice demonstrates all four levels. Live transcription always requires confirmation. Live proposals require confirmation before sending and human review before changing project data.</p>
        </details>
        <Connection notify={notify}/>
        <ResearchPanel showLog={showLog} show={show}/>
        </details>
        <div className="ai-foot"><ShieldCheck size={16}/>Configure a compatible service in Advanced. Your existing coding and reports stay under your control.</div>
      </section>
      <div className="ai-side">
        <ProposalHistory/>
      </div>
    </div>
    {showLog&&<LogPanel close={()=>show(false)}/>}
  </div>;
}

function ResearchPanel({showLog,show}:{showLog:boolean;show:(s:boolean)=>void}){
  const {active,start,stop,plan}=useResearch();
  const [condition,setCondition]=useState(''),[examples,practice]=useState(false);
  const enabled=stageIds.filter(id=>effective(plan,id)!=='off');
  return <section className="qv-panel">
    <div className="ai-heading"><FlaskConical size={18}/><h2>Research mode</h2><span className={'ai-pill'+(active?' on':'')}>{active?'Logging':'Off'}</span></div>
    <div className="ai-body">
      {active?<><b>{active.condition||'Unlabeled session'}</b><p role="status">{active.examples?'Practice':'Study'} · {active.events.length} {active.events.length===1?'event':'events'} · Started {new Date(active.started).toLocaleTimeString()}</p>
        <p>{active.examples&&!enabled.length?'Practice paused.':active.examples?'Open '+enabled.map(s=>locations[s]).join(', ')+' to try the selected levels.':enabled.includes('preparation')?'Open Workspace → Transcript to request transcription.':enabled.length?'Manual activity is logged. Start a practice session to try examples.':'AI is off for all stages. Manual activity is logged.'}</p></>:
        <><p>Record a session to compare manual work and AI assistance. Works with AI off.</p>
        <label className="ai-field">Condition <small>Optional</small>
          <input value={condition} maxLength={80} onChange={e=>setCondition(e.target.value)} placeholder="e.g. Baseline or Group B"/></label>
        <label className="ai-check"><input type="checkbox" checked={examples} onChange={e=>practice(e.target.checked)}/>
          <span>Practice with examples<small>Try all stages locally. No model calls or changes from example decisions.</small></span></label></>}
      {(active?.examples??examples)&&!enabled.length&&<p className="ai-warn">Turn on AI assistance and choose a level for at least one stage to practice.</p>}
      <ExperimentSettings/>
      <div className="ai-actions">
        {active?<button className="qv-button ai-stop" onClick={stop}>Stop session</button>:
          <button className="qv-button qv-primary" disabled={examples&&!enabled.length} onClick={()=>start(condition,examples)}>Start session</button>}
        <button className="qv-button" aria-expanded={showLog} onClick={()=>show(!showLog)}><History size={15}/>{showLog?'Hide log':'View log'}</button>
      </div>
      <small>Logs stay in this browser, separate from reports and backups. Use a condition label without names. Switching projects or reloading ends the session.</small>
    </div>
  </section>;
}

function Connection({notify}:{notify:(s:string)=>void}){
  const [saved,save]=useState(loadAIConfig),[config,edit]=useState(saved);
  const [key,setKey]=useState(()=>getAIKey(saved.endpoint));
  const [testing,busy]=useState(false),[status,message]=useState('');
  const {active,track}=useResearch();
  const dirty=JSON.stringify(saved)!==JSON.stringify(config)||key!==getAIKey(saved.endpoint);
  useDraftWarning(dirty);
  async function test(){
    busy(true);message('');
    try{
      const res=await fetch(adapterUrl(config.endpoint)+'/health',{headers:key?{Authorization:'Bearer '+key}:{},redirect:'error',signal:AbortSignal.timeout(12000)});
      if(!res.ok||(await res.json()).status!=='ok')throw Error();
      message('Service reachable. This check does not test the model.');
    }catch{message('Could not connect. Check the address and make sure the service is running.')}
    finally{busy(false)}
  }
  function commit(){
    try{
      const next={...config,endpoint:adapterUrl(config.endpoint),model:config.model.trim()};
      if(!next.model){message('Enter the model name provided by your service.');return}
      localStorage.setItem(CONFIG_KEY,JSON.stringify(next));setAIKey(next.endpoint,key);save(next);edit(next);
      message('Connection saved.');notify('AI service settings saved.');
      track('settings','Changed setup',{source:'transcription',model:next.model});
    }catch{message('Check the service address and browser storage.')}
  }
  function disconnect(){
    try{
      localStorage.removeItem(CONFIG_KEY);setAIKey('','');setKey('');save(defaults);edit(defaults);
      track('settings','Changed setup',{source:'transcription'});
      message('Connection removed from this browser.');
    }catch{message('Could not remove this connection. Check browser storage.')}
  }
  return <details className="qv-panel ai-connection">
    <summary className="ai-heading"><PlugZap size={17}/><h2>AI service</h2><span>{saved.model?'Configured':'Not set up'}</span><ChevronDown size={15}/></summary>
    <div className="ai-body">
      <p>Use a compatible service for live transcription. This connection is shared across projects in this browser.</p>
      <fieldset disabled={testing}>
        <label className="ai-field">Service URL<input type="url" value={config.endpoint} onChange={e=>{edit({...config,endpoint:e.target.value});setKey('');message('')}}/></label>
        <label className="ai-field">Model name<input placeholder="Provided by your service" value={config.model} onChange={e=>{edit({...config,model:e.target.value});message('')}}/></label>
        <label className="ai-field">Transcript language<select value={config.language} onChange={e=>edit({...config,language:e.target.value})}>
          <option value="auto">Auto-detect</option><option value="en">English</option><option value="zh">Chinese</option></select></label>
        <label className="ai-field">API key <small>Optional · This tab only</small><input type="password" autoComplete="off" value={key} onChange={e=>{setKey(e.target.value);message('')}}/></label>
        <div className="ai-actions"><button className="qv-button" onClick={test} disabled={!!active?.examples}>{testing?'Testing…':'Test connection'}</button>
          <button className="qv-button qv-primary" onClick={commit}>Save connection</button>
          {saved.model&&<button className="qv-text-button" onClick={disconnect}>Disconnect</button>}</div>
        {status&&<p role="status">{status}</p>}
      </fieldset>
      <details className="ai-help"><summary>Service requirements</summary>
        <p>A compatible HTTP adapter must accept GET /health and POST /transcribe. Proposals use POST /propose with the documented structured response. Testing sends the key if provided, without media.</p>
        <p>After confirmation, the service receives the original file (up to 20 MB), file name, recording and session IDs, model and language. Check its data policy before use.</p>
      </details>
    </div>
  </details>;
}

function LogPanel({close}:{close:()=>void}){
  const {active,history,clear}=useResearch();
  const [runs,update]=useState<ResearchRun[]>([]);
  const [selected,select]=useState(''),[limit,more]=useState(30);
  useEffect(()=>{update(history())},[history,active]);
  useEffect(()=>{document.querySelector('.ai-log')?.scrollIntoView({block:'start'})},[]);
  const filtered=selected?runs.filter(r=>r.id===selected):runs;
  const rows=eventRows(filtered);
  const dates=(r:ResearchRun)=>(r.condition||'Session')+' · '+new Date(r.started).toLocaleString();
  const title='qualivision-interactions';
  async function remove(){
    if(!await confirmAction('Delete '+filtered.length+' selected session log(s) from this browser? This cannot be undone. The project will stay unchanged.'))return;
    clear(filtered.map(r=>r.id));select('');update(history());
  }
  return <section className="qv-panel ai-log" aria-label="Interaction log">
    <div className="ai-heading"><History size={16}/><h2>Interaction log</h2><span>{rows.length} events</span>
      <button className="qv-icon-button" aria-label="Close interaction log" onClick={close}><ChevronDown size={15}/></button></div>
    <div className="ai-body"><p>Includes time, stage, level, condition, model and decisions. Excludes media, transcript text, typed edits, participant IDs and credentials.</p>
    {!runs.length?<p>No sessions yet. Start a session to record activity.</p>:<>
      <div className="ai-actions">
        <select aria-label="Session log" value={selected} onChange={e=>{select(e.target.value);more(30)}}>
          <option value="">All sessions</option>{runs.map(r=><option key={r.id} value={r.id}>{dates(r)}</option>)}
        </select>
        <button className="qv-button" onClick={()=>download(title+'.csv',toCsv(rows),'text/csv')}>Export CSV</button>
        <button className="qv-button" onClick={()=>download(title+'.json',JSON.stringify(filtered,null,2),'application/json')}>Export JSON</button>
        <button className="qv-button" onClick={()=>download(title+'-timing.csv',toCsv(filtered.map(r=>({session:r.id,...researchTiming(r)}))),'text/csv')}>Export timing summary</button>
        {!active&&<button className="qv-text-button" onClick={remove}>Delete {selected?'session':'all logs'}</button>}
      </div>
      <div className="ai-table"><table><thead><tr><th>Time</th><th>Condition</th><th>Stage</th><th>Level</th><th>Interaction</th><th>Source</th></tr></thead>
      <tbody>{rows.slice().sort((a,b)=>b.time.localeCompare(a.time)||b.event-a.event).slice(0,limit).map(r=><tr key={r.session+r.event}>
        <td title={new Date(r.time).toLocaleString()}>{new Date(r.time).toLocaleTimeString()}</td><td>{r.condition||'—'}</td>
        <td>{r.stage==='settings'?'Settings':stages[r.stage][0]}</td><td>{r.stage==='settings'?'—':levels[r.level]}</td>
        <td>{r.action}{r.view?' · '+r.view:''}{r.duration_ms!==null&&r.duration_ms>=100?' · '+(r.duration_ms/1000).toFixed(1)+' s':''}
          {r.setup&&<details><summary>Stage settings</summary>
            <div>{r.examples?'Practice':'Study'} · AI {JSON.parse(r.setup).enabled?'on':'off'}</div>
            {stageIds.map(id=><div key={id}>{stages[id][0]} · {levels[effective(JSON.parse(r.setup),id)]}</div>)}
          </details>}{r.model&&<small> · {r.model}</small>}</td>
        <td>{r.source}</td></tr>)}</tbody></table></div>
      {rows.length>limit&&<button className="qv-text-button" onClick={()=>more(limit+30)}>Show more</button>}
    </>}</div>
  </section>;
}

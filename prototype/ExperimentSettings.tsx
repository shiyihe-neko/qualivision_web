import React,{useState} from 'react';
import {buildIdentity} from './buildIdentity';
import {loadAIConfig} from './aiClient';
import {validExperiment,experimentService} from './experiment';
import {useResearch} from './Research';
export function ExperimentSettings(){
 const {configuration,configure,active,taskCode,chooseTaskCode}=useResearch();
 const [protocol,setProtocol]=useState(configuration?.protocol??''),[dataset,setDataset]=useState(configuration?.dataset??''),[tasks,setTasks]=useState(configuration?.taskOrder.join(', ')??'');
 const [features,setFeatures]=useState(configuration?.features??{ai:false,impactPreview:true,findingReminders:true}),[error,warn]=useState('');
 const connection=loadAIConfig();
 const current={version:1 as const,protocol,build:buildIdentity,dataset,...features.ai?{ai:{service:experimentService(connection.endpoint),model:connection.model,language:connection.language as 'en'|'zh'|'auto',proposal:'propose-v1' as const,transcription:'transcribe-v1' as const}}:{},taskOrder:tasks.split(',').map(s=>s.trim()).filter(Boolean),features};
 return <details className="ai-help"><summary>Experiment configuration · {configuration?'Saved':'Optional'}</summary>
  <p>Use research codes only. Controls apply after Start session; manual source checks and data protections stay available.</p>
  <fieldset disabled={!!active}><label className="ai-field">Protocol code<input aria-label="Protocol code" value={protocol} onChange={e=>setProtocol(e.target.value)} placeholder="pilot-v1"/></label>
   <label className="ai-field">Dataset version code<input aria-label="Dataset version code" value={dataset} onChange={e=>setDataset(e.target.value)} placeholder="synthetic-v1"/></label>
   <label className="ai-field">Task order codes<input aria-label="Task order codes" value={tasks} onChange={e=>setTasks(e.target.value)} placeholder="T01, T02, T03"/></label>
   {([['ai','Allow AI requests'],['impactPreview','Impact previews'],['findingReminders','Automatic finding review notices']] as const).map(([key,label])=><label className="ai-check" key={key}><input type="checkbox" checked={features[key]} onChange={e=>setFeatures({...features,[key]:e.target.checked})}/>{label}</label>)}
   <small>Build · {buildIdentity}</small>{features.ai&&<p>AI model · {connection.model||'Configure a model first'} · protocols propose-v1 / transcribe-v1. The model and assistance levels stay fixed during this session.</p>}
   <div className="ai-actions"><button type="button" className="qv-button" onClick={()=>{if(!validExperiment(current)){warn('Use distinct task codes and protocol/dataset codes without names, paths or spaces.');return}configure(current);warn('')}}>Save experiment configuration</button>
    {configuration&&<button type="button" className="qv-text-button" onClick={()=>configure(undefined)}>Use ordinary session</button>}</div>
  </fieldset>
  {configuration&&<small>Saved for {configuration.build}. {configuration.build!==buildIdentity?'Build changed: save the reviewed configuration again.':'The saved setup is captured when a session starts.'}</small>}
  {active?.configuration&&<label className="ai-field">Current task code<select aria-label="Current task code" value={taskCode} onChange={e=>chooseTaskCode(e.target.value)}>{active.configuration.taskOrder.map(t=><option key={t}>{t}</option>)}</select></label>}
  {error&&<p role="alert">{error}</p>}
 </details>;
}

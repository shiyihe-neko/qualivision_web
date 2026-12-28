import {useFiles} from './fileContext';
import React,{useState} from 'react';
import {Check,ChevronDown,ChevronLeft,Ellipsis,FileText,Upload} from 'lucide-react';
import {uid,type Material,type Observation,type Session,type Study} from './model';
import {recordingLabel,shortRecording,textFileLabel} from './recordingEvidence';
import {scopeCaption} from './scopes';
import {defaultSourceLink,sourceLinks} from './sourceLinks';
import {type dockSources} from './sourceEvidence';
import {outcomeFileKind,sourceMaterial} from './outcomeUpload';
import {storeFiles} from './fileStore';
import RecordingTranscriptActions from './RecordingTranscriptActions';
import './sourcePicker.css';

const types={transcript:'Transcript',submission:'Outcome',interview:'Interview',reference:'Other text'};
type Kind=keyof typeof types;
type Props={
  study:Study;setStudy:React.Dispatch<React.SetStateAction<Study>>;observation:Observation;session:Session;
  sources:ReturnType<typeof dockSources>;outcomeNames:Map<string,string|undefined>;active?:Material;
  available:Material[];empty:boolean;close:()=>void;choose:(file:Material)=>void;configureAI:()=>void;
  recordingId?:string;actions:React.ReactNode;
};

export default function SourcePicker({study,setStudy,session,observation:o,sources,outcomeNames,active,choose,available,empty,close,configureAI,recordingId,actions}:Props){
  const directUpload=!empty&&!available.length;
  const [kind,setKind]=useState<Kind|undefined>(directUpload?'transcript':undefined);
  const [selected,setSelected]=useState<string>();
  const manager=useFiles();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [recording,setRecording]=useState(recordingId);
  const source=session.recordings.find(r=>r.id===recording)??session.recordings[0];
  const links=React.useMemo(()=>sourceLinks(study,session,o),[study,session,o]);
  const owner=links.options.find(link=>link.value===selected)??defaultSourceLink(links,kind,source?.id);
  function changeType(next?:Kind){
    setSelected(undefined);
    setKind(next);setError('');
  }
  async function upload(file:File){
    if(!kind||busy)return;
    setError('');setBusy(true);
    try{
      if(outcomeFileKind(file)!=='text')throw Error('Choose a text file.');
      const text=await file.text();
      if(!text.trim())throw Error('This file has no text to code.');
      const {scope,recordingTarget}=owner;
      const m=sourceMaterial(study,o,{scope,recordingTarget,
        materialRole:kind,asOutcome:kind==='submission'},{id:uid('file'),label:file.name,kind:'text',text});
      await storeFiles([{key:m.id,file}]);
      setStudy(s=>({...s,materials:[...(s.materials??[]),m]}));
      choose(m);
    }catch(e){setError(e instanceof Error?e.message:'Unable to read this file.')}
    finally{setBusy(false)}
  }
  if(!kind)return <div className="sp-library">
    <div className="sp-actions">
      {source&&<RecordingTranscriptActions hasTranscript={sources.scripts.some(m=>m.recordingId===source.id)}
        study={study} setStudy={setStudy} key={source.id} recording={source} session={session} open={choose} configureAI={configureAI}>
        {session.recordings.length>1&&<label className="sp-scope"><select aria-label="Recording to transcribe" value={source.id} onChange={e=>setRecording(e.target.value)}>
          {session.recordings.map(r=><option key={r.id} value={r.id} title={recordingLabel(session.recordings,r.id)}>{shortRecording(session.recordings,r.id)}</option>)}
        </select><ChevronDown size={14}/></label>}
      </RecordingTranscriptActions>}
      <button className="qv-text-button sp-add" onClick={()=>changeType('transcript')}><Upload size={14}/>Upload file</button>
    </div>
    {!empty&&<div className="sp-groups" role="group" aria-label="Available files">
        {available.map(m=>{
          const current=m.id===active?.id;
          const name=outcomeNames.get(m.id)||textFileLabel(m);
          const view=m.recordingId||m.scopeRecordingId;
          const scope=view?shortRecording(session.recordings,view):scopeCaption(m);
          return <React.Fragment key={m.id}>
            <div className="sp-row" data-current={current}>
              <button className="sp-choice" title={m.path||m.label} aria-pressed={current} onClick={()=>choose(m)}>
                {current?<Check size={15}/>:<FileText size={15}/>}
                <span>{name}</span>
                <small title={scope}>{scope.replace(/^(Video|Audio) (\d+) · .+$/,'$1 $2')}</small>
              </button>
              <button className="sp-more" aria-label={'File options for '+name} title="File options"
                onClick={()=>manager.open({m,action:'menu'})}><Ellipsis size={16}/></button>
            </div>
            {current&&actions&&<div className="se-options wp-source-tools">{actions}</div>}
          </React.Fragment>
        })}
    </div>}
  </div>;
  return <div className="sp-library sp-new">
    <div className="sp-title">
      <button className="sp-more" disabled={busy} aria-label="Back to files" onClick={()=>directUpload?close():changeType()}><ChevronLeft size={16}/></button>
      <strong>Upload file</strong>
    </div>
    <div className="sp-upload">
        <label className="sp-field">
          File type
          <span className="sp-scope">
            <select disabled={busy} value={kind} onChange={e=>changeType(e.target.value as Kind)}>
              {(Object.keys(types) as Kind[]).map(k=><option key={k} value={k}>{types[k]}</option>)}
            </select>
            <ChevronDown size={14}/>
          </span>
        </label>
        <label className="sp-field">
          Link to
          <span className="sp-scope">
            <select title={owner.label} disabled={busy} value={owner.value} onChange={e=>setSelected(e.target.value)}>
              {links.options.map(link=><option key={link.value} value={link.value}>{link.label}</option>)}
            </select>
            <ChevronDown size={14}/>
          </span>
        </label>
        <label className="qv-file-link"><Upload size={14}/>{busy?'Adding…':'Choose file'}
          <input hidden disabled={busy} type="file" aria-label={'Upload '+types[kind].toLowerCase()}
            accept={kind==='transcript'?(owner.scope==='recording'?'.txt,.md,.srt,.vtt':'.txt,.md'):'.txt,.md,.csv,.tsv,.json,.srt,.vtt'}
            onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void upload(file)}}/>
        </label>
      </div>
      {owner.scope==='condition'&&<details className="sp-preview">
        <summary><ChevronDown size={13} aria-hidden="true"/>View {links.count}</summary>
        <ul>{links.preview.map(item=><li key={item.id}>{item.label}</li>)}</ul>
      </details>}
      {kind==='transcript'&&<small className="sp-format">{
        owner.scope==='recording'?'TXT, MD, SRT or VTT · Timestamps sync with the selected recording.':
        owner.scope!=='task'?'TXT or MD · Shared without playback sync.':
        session.recordings.length?'TXT or MD · Timestamps follow the '+links.unit+' timeline.':'TXT or MD'
      }</small>}
    {error&&<small role="alert">{error}</small>}
  </div>;
}

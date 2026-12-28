import {conditionTask} from './taskContext';
import {CodeTree} from './CodeTree';
import React,{useState} from 'react';
import {Copy,Plus,Undo2,X} from 'lucide-react';
import type {Study,Observation,Recording,VersionMark,VersionTask,StreamPair} from './model';
import {streamKey,timelineRows} from './codeGroups';
import {clipRange,sourceKey,timeLabel} from './clipEditing';
import {fillVersion,compareMarks,savePair,startVersions,taskMarks,writeVersionMark} from './streamVersions';
import {useDraftWarning} from './libraryStorage';
import {confirmAction} from './dialogs';
import Help from './Help';
import './streamVersions.css';

type Props={coderMode:boolean;study:Study;observation:Observation;recordings:Recording[];streams:string[];time:number;commit:(s:Study)=>void;seek:(t:number)=>void;close:()=>void};
type Side=0|1;
type Draft={marks:VersionTask['marks'];reviewed:boolean;fill:boolean};
type Edit={side:Side;id?:string;codeId:string;start:string;end:string;ids:string[]};

export default function StreamVersions(props:Props){
  const {coderMode,study,observation:o,streams,close,commit,recordings,time,seek}=props;
  const context=[study.participants.find(p=>p.id===o.participantId)?.name||o.participantId,conditionTask(o,study)].join(' · ');
  const [stream,setStream]=useState(()=>streams.find(k=>study.streamPairs?.some(p=>p.stream===k&&(coderMode?p.kind==='coders':!p.kind)&&p.tasks.some(t=>t.observationId===o.id)))??streams[0]);
  const matching=(study.streamPairs??[]).filter(p=>coderMode?p.kind==='coders':!p.kind);
  const pairs=matching.filter(p=>p.stream===stream);
  const recent=(list:StreamPair[])=>list.findLast(p=>p.tasks.some(t=>t.observationId===o.id));
  const [key,setKey]=useState(()=>recent(pairs)?.id??'');
  const pair=pairs.find(p=>p.id===key);
  const saved=pair?.tasks.find(t=>t.observationId===o.id);
  const [labels,setLabels]=useState<[string,string]>(['','']);
  const names=pair?.labels??labels;
  const all=React.useMemo(()=>taskMarks(study,o.id,stream),[study,o.id,stream]);
  const codes=study.codes.filter(c=>streamKey(c)===stream&&!c.textOnly&&!c.archived);
  const [draft,setDraft]=useState<Draft>();
  const [history,setHistory]=useState<Draft[]>([]);
  const data=draft??saved;
  const [edit,setEdit]=useState<Edit>();
  const [view,setView]=useState(coderMode?'0':'both');
  const [error,setError]=useState('');
  const [dirtyForm,setDirtyForm]=useState(false);
  const dirty=!!draft||dirtyForm;
  useDraftWarning(dirty);
  const leave=async()=>!dirty||await confirmAction('Discard unsaved version changes for '+context+'?');
  async function change(next:string,id:string){
    if(!await leave())return;
    setKey(id);setStream(next);setView(coderMode?'0':'both');setHistory([]);setEdit(undefined);setDraft(undefined);
    setDirtyForm(false);setError('');setLabels(['','']);
  }
  function begin(copy:boolean){
    if(!pair&&coderMode){
      const taken=(study.streamPairs??[]).filter(p=>p.stream===stream).flatMap(p=>p.labels.map(n=>n.toLowerCase()));
      if(names.some(n=>taken.includes(n.trim().toLowerCase()))){
        setError('A name is already in use in this codebook. Select the saved pair above or enter distinct names.');
        return;
      }
      setLabels([names[0].trim(),names[1].trim()]);
    }
    if(!pair&&!coderMode){
      const used=pairs.flatMap(p=>p.labels.map(n=>n.toLowerCase()));
      let i=1;
      while(['Original','Alternative'].some(n=>used.includes((n+(i===1?'':' '+i)).toLowerCase())))i++;
      const suffix=i===1?'':' '+i;
      setLabels(['Original'+suffix,'Alternative'+suffix]);
    }
    const source=all.filter(m=>!study.codes.find(c=>c.id===m.tag.codeId)?.variantOf).map(m=>({...m,tag:{...m.tag,alternative:undefined}}));
    setDraft({marks:coderMode?startVersions(copy?source:[],false):startVersions(all,copy),reviewed:false,fill:false});setView(coderMode?'0':'both');
  }
  function update(side:Side,marks:VersionMark[],fill=false){
    if(!data)return;
    setHistory([...history.slice(-19),data]);
    setDraft({marks:side===0?[marks,data.marks[1]]:[data.marks[0],marks],reviewed:false,fill:fill||data.fill});
    setEdit(undefined);setDirtyForm(false);setError('');
  }
  function save(){
    if(!data)return;
    try{
      const result=savePair(study,stream,names,{...data,observationId:o.id,at:new Date().toISOString()},pair?.id,!!saved,coderMode?'coders':undefined);
      commit(result.study);setKey(result.saved.id);setDraft(undefined);setDirtyForm(false);setError('');setHistory([]);
    }catch(e){setError((e as Error).message)}
  }
  async function open(side:Side,m?:VersionMark,codeId?:string){
    if(dirtyForm&&!await confirmAction('Discard the changes to this mark?'))return;
    const start=m?.clip.start??Math.max(o.start,Math.min(o.end-.001,time));
    seek(start);setError('');setDirtyForm(false);
    setEdit({side,id:m?.tag.id,codeId:codeId??m?.tag.codeId??codes[0]?.id,start:String(start),
      end:String(m?.clip.end??Math.min(o.end,+(start+1).toFixed(4))),ids:m?(m.clip.recordingIds??[]):recordings.map(r=>r.id)});
  }
  function apply(){
    if(!edit||!data)return;
    try{
      update(edit.side,writeVersionMark(study,o.id,stream,data.marks[edit.side],{
        id:edit.id,codeId:edit.codeId,start:parseFloat(edit.start),end:parseFloat(edit.end),recordingIds:edit.ids}));
    }catch(e){setError((e as Error).message)}
  }
  const patch=(values:Partial<Edit>)=>{if(edit)setEdit({...edit,...values});setDirtyForm(true);setError('')};
  const length=Math.max(.001,o.end-o.start);
  const filled=React.useMemo(()=>data?fillVersion(...data.marks):[],[data?.marks]);
  const extra=filled.length-(data?.marks[1].length??0);
  const label=(i:Side)=>names[i].trim()||(i?'Alternative':'Original');
  const used=new Set(data?.marks.flat().map(m=>m.tag.codeId));
  const comparison=React.useMemo(()=>data&&compareMarks(data.marks),[data?.marks]);
  function track(side:Side){
    if(!data||!comparison)return null;
    const marks=data.marks[side];
    const rows=timelineRows({...study,assignments:marks.map(m=>m.tag)},study.codes.filter(c=>marks.some(m=>m.tag.codeId===c.id)),
      marks.map(m=>m.clip),'book',length*.012);
    const same=comparison.same[side];
    const solo=coderMode&&(view==='0'||view==='1');
    return <div key={side} className="sv-line" aria-label={label(side)}>
      <div><b>{label(side)}</b><small>{marks.length} {marks.length===1?'mark':'marks'}{!solo&&(' · '+(same.size+' exact '+(same.size===1?'match':'matches')))}</small></div>
      <div>{rows.map(row=><div className="sv-bar" key={row.key} style={{height:row.height*22+10}}
        onClick={e=>{const r=e.currentTarget.getBoundingClientRect();seek(o.start+length*(e.clientX-r.left)/r.width)}}>
        {row.marks.map(({clip,code,lane,assignmentId})=>{
          const title=[label(side),code.label,clipRange(clip),sourceKey(recordings,clip),solo?'':same.has(assignmentId)?'In both tracks':'No exact match'].filter(Boolean).join(' · ');
          return <button type="button" key={assignmentId} aria-label={title} title={title} aria-pressed={edit?.side===side&&edit.id===assignmentId}
            onClick={e=>{e.stopPropagation();void open(side,marks.find(m=>m.tag.id===assignmentId))}}
            style={{left:100*(clip.start-o.start)/length+'%',width:clip.end===undefined?6:100*(clip.end-clip.start)/length+'%',background:code.color,top:6+lane*22,
              opacity:view==='diff'&&same.has(assignmentId) ? 0.18 : 1}}/>;
        })}
        <i className="qv-playhead" style={{left:100*Math.max(0,Math.min(1,(time-o.start)/length))+'%'}}/>
      </div>)}{!rows.length&&<div className="sv-bar">No marks yet</div>}</div>
      <button type="button" className="qv-text-button" aria-label={'Add mark to '+label(side)} onClick={()=>open(side)}><Plus size={14}/>Add</button>
    </div>;
  }
  return <section className="sv-panel" aria-label={coderMode?"Two coders":"Saved versions"}>
    <div className="sv-head"><strong>{coderMode?"Two coders":"Saved versions"}</strong>
      <Help label="Compare readings">{coderMode?'Take turns in this browser. Coding as one person hides the other track. Compare shows both on the same clock. This is a display choice, not an access restriction.':'Open a previously saved pair of snapshots. Your current timeline stays unchanged.'}</Help>
      {streams.length>1?<select aria-label="Codebook" value={stream} onChange={e=>{const k=e.target.value;void change(k,recent(matching.filter(p=>p.stream===k))?.id??'')}}>
        {streams.map(k=><option key={k} value={k}>{k}</option>)}
      </select>:<small>{stream}</small>}
      {!!pairs.length&&<select aria-label={coderMode?'Coder pair':'Saved versions'} value={key} onChange={e=>change(stream,e.target.value)}>
        <option value="">{coderMode?'New coder pair':'New comparison'}</option>{pairs.map(p=><option key={p.id} value={p.id}>{p.labels.join(' / ')}{p.tasks.some(t=>t.observationId===o.id)?'':' · Add this task'}</option>)}</select>}
      <small>{context}</small>
      <button type="button" className="qv-icon-button" aria-label={coderMode?'Close two coders':'Close versions'} onClick={async()=>{if(await leave())close()}}><X size={15}/></button>
    </div>
    {!data&&coderMode?<div className="sv-start cr-setup">
      <strong>Code the same task separately</strong><small>Take turns in this browser. Each person gets their own timeline.</small>
      {!pair?<div className="sv-labels">{names.map((name,i)=><label key={i}>Coder {i+1}<input value={name} placeholder={i?'Second name':'First name'} onChange={e=>{setError('');setLabels(i?[labels[0],e.target.value]:[e.target.value,labels[1]])}}/></label>)}</div>:<b>{names.join(' and ')}</b>}
      <div className="cr-actions"><button className="qv-button qv-primary" disabled={!names[0].trim()||!names[1].trim()||names[0].trim().toLowerCase()===names[1].trim().toLowerCase()} onClick={()=>begin(false)}>Start two blank tracks</button>
      {all.some(m=>!study.codes.find(c=>c.id===m.tag.codeId)?.variantOf)&&<button className="qv-button" disabled={!names[0].trim()||!names[1].trim()||names[0].trim().toLowerCase()===names[1].trim().toLowerCase()} onClick={()=>begin(true)}>Use current coding for {names[0].trim()||'coder 1'} only</button>}</div>
    </div>:!data?<div className="sv-start">
      <div><strong>{pair?pair.labels[0]:'Original'} · {all.length} marks</strong><small>Your working timeline stays unchanged. How should {pair?pair.labels[1]:'the second version'} start?</small></div>
      <button className="qv-button qv-primary" onClick={()=>begin(true)}><Copy size={15}/>Duplicate timeline</button>
      <button className="qv-button" onClick={()=>begin(false)}><Plus size={15}/>Start empty</button>
    </div>:<>
      {!coderMode&&!pair&&<div className="sv-labels">{names.map((name,i)=><label key={i}>{i?'Second version':'First version'}<input value={name} onChange={e=>setLabels(i?[labels[0],e.target.value]:[e.target.value,labels[1]])}/></label>)}</div>}
      <div className="sv-tools">
        {coderMode?<div className="cr-tabs">{['0','1','both','diff'].map((v,i)=><button key={v} disabled={!!edit} aria-pressed={view===v} onClick={()=>setView(v)}>{i<2?'Code as '+names[i]:i===2?'Compare':'Differences'}</button>)}</div>:<select aria-label="Compare versions" disabled={!!edit} value={view} onChange={e=>setView(e.target.value)}>
          <option value="both">Both versions</option><option value="diff">Highlight differences</option>
          <option value="0">{label(0)} only</option><option value="1">{label(1)} only</option>
        </select>}
        <Help label="Compare versions">Select a mark to edit just that row. Highlight differences fades matches with the same code revision, time and recording selection. Stacked marks share time or space within one version.</Help>
        <button className="qv-text-button" disabled={!!edit||!history.length} onClick={()=>{setDraft(history.at(-1)===saved?undefined:history.at(-1));setHistory(history.slice(0,-1));setError('')}}><Undo2 size={14}/>Undo edit</button>
        {!coderMode&&extra>0&&view!=='0'&&<><button className="qv-button" disabled={!!edit} onClick={()=>update(1,filled,true)}>Copy {extra} missing {extra===1?'segment':'segments'} to {label(1)}</button>
          <Help label="Copy uncovered marks">Copy parts of {label(0)} where {label(1)} has no coding for the same recordings. If the first covers 4–10 s and the second covers 7–12 s, only 4–7 s is added. Undo edit reverses this step.</Help></>}
      </div>
      {coderMode&&(view==='0'||view==='1')&&!edit&&<div className="cr-coder"><strong>{names[Number(view)]} · {timeLabel(time)}</strong>
        <CodeTree study={study} codes={codes} render={c=><button className="cc-chip" key={c.id} onClick={()=>open(view==='0'?0:1,undefined,c.id)}><i style={{background:c.color}}/>{c.label}</button>}/></div>}
      <div className="sv-line sv-scale"><span/><span>{[0,.5,1].map(f=><span key={f}>{timeLabel(o.start+length*f)}</span>)}</span></div>
      {([0,1] as const).map(side=>(view==='both'||view==='diff'||view===String(side))&&track(side))}
      <div className="track-key">{study.codes.filter(c=>used.has(c.id)&&(!coderMode||view==='both'||view==='diff'||data.marks[Number(view)].some(m=>m.tag.codeId===c.id))).map(c=><span key={c.id}><i style={{background:c.color}}/>{c.label}</span>)}</div>
      {coderMode&&comparison&&(view==='both'||view==='diff')&&<div className="cr-comparison">
        {comparison.differences.length===0?<small>{data.marks[0].length?'Both tracks match exactly.':'Both tracks are empty.'}</small>:
          <><div className="cr-summary"><strong>Different marks · {comparison.differences.length} {comparison.differences.length===1?'time range':'time ranges'}</strong>
            <Help label="Different marks">A match needs the same start, end, recordings, code and revision. A dash means no unmatched mark for that exact range. Select a row to jump to it.</Help></div>
          <div className="cr-diffs"><div><b>Time &amp; recording</b><b>{label(0)}</b><b>{label(1)}</b></div>
            {comparison.differences.map(({clip,marks},i)=><button key={i} type="button" onClick={()=>seek(clip.start)}>
              <span>{clipRange(clip)} · {sourceKey(recordings,clip)}</span>
              {marks.map((list,side)=><span key={side}>{!list.length?'—':list.map(m=>{
                const code=study.codes.find(c=>c.id===m.tag.codeId);
                return <span key={m.tag.id}><i style={{background:code?.color}}/>{code?.label}{code?.version!==m.tag.codeVersion?' · Earlier settings':''}</span>
              })}</span>)}
            </button>)}</div></>}
      </div>}
      {edit&&<form className="sv-edit" onSubmit={e=>{e.preventDefault();apply()}}>
        <strong>{edit.id?'Edit':'Add'} · {label(edit.side)}</strong>
        <label>Code<select value={edit.codeId} onChange={e=>patch({codeId:e.target.value})}>{codes.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
        <label>Start (s)<input required type="number" step="any" value={edit.start} onChange={e=>patch({start:e.target.value})}/></label>
        {codes.find(c=>c.id===edit.codeId)?.kind==='interval'&&<label>End (s)<input required type="number" step="any" value={edit.end} onChange={e=>patch({end:e.target.value})}/></label>}
        {recordings.length>1&&<label>Recording<select value={edit.ids.length===recordings.length?'all':edit.ids.length===1?edit.ids[0]:'original'}
          onChange={e=>patch({ids:e.target.value==='all'?recordings.map(r=>r.id):[e.target.value]})}>
          <option value="all">All recordings</option>{edit.ids.length!==1&&edit.ids.length!==recordings.length&&<option disabled value="original">{edit.ids.map(id=>'#'+(recordings.findIndex(r=>r.id===id)+1)).join(' + ')||'Task time'}</option>}
          {recordings.map((r,i)=><option key={r.id} value={r.id}>#{i+1} · {r.label}</option>)}</select></label>}
        {codes.find(c=>c.id===edit.codeId)?.kind==='interval'&&<button type="button" className="qv-text-button" onClick={()=>patch({end:String(time)})}>End here</button>}
        <button className="qv-button qv-primary">Apply</button><button type="button" className="qv-text-button" onClick={()=>{setEdit(undefined);setDirtyForm(false);setError('')}}>Cancel</button>
        {edit.id&&<button type="button" className="qv-text-button sv-delete" onClick={()=>update(edit.side,data.marks[edit.side].filter(m=>m.tag.id!==edit.id))}>Delete mark</button>}
      </form>}
      <div className="sv-foot">
        <label><input type="checkbox" disabled={!!edit} checked={data.reviewed} onChange={e=>setDraft({...data,reviewed:e.target.checked})}/>Include this task in Analysis</label>
        <Help label="Include this task in Analysis">Check after reviewing both versions. Saving alone keeps them available for editing. Changing marks pauses inclusion until you review again. {coderMode?'Tasks without these two tracks stay out of coder statistics.':'Other tasks keep their original coding.'}</Help>
        <small role="status">{dirtyForm?'Apply your edit':draft?'Unsaved changes':data.reviewed?'Saved · Ready for analysis':'Saved · Excluded from analysis'}</small>
        <button className="qv-button qv-primary" disabled={!draft||!!edit} onClick={save}>{coderMode?'Save tracks':saved?'Save changes':'Save versions'}</button>
      </div>
    </>}
    {error&&<div role="alert">{error}</div>}
  </section>
}

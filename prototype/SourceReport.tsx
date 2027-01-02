/// <reference types="vite/client" />
import {groupDisplayName} from './comparison';
import {participantLabel,taskLabel} from './model';
import {conditionTask,selectedConditions} from './taskContext';
import {evidenceResult} from './reporting';
import type {AnalysisResult} from './model';
import {groupName} from './projectTables';
import {labels} from './comparison';
import type {Row} from './model';
import {ClipActions} from './ClipActions';
import {shortRecording,textFileLabel,recordingDisplayNames} from './recordingEvidence';
import React,{useEffect,useMemo,useState} from 'react';
import {Download,Plus} from 'lucide-react';
import {download,type Study,type Material,type MaterialAnnotation} from './model';
import {groupLabel,codeLabel} from './codeGroups';
import {collectEvidence,evidenceForRecording,groupEvidence,evidenceTotals,evidenceCSV,type EvidenceScope,type RecordItem} from './sourceEvidence';
import './sourceEvidence.css';
import type {RenderMatch} from './EvidenceMatch';

type Comparison={by:string;dimension:string;rows:Row[]};
type Props={inspection?:React.ReactNode;pick?:(item:AnalysisResult)=>void;onSessionChange?:(session:string)=>void;comparison?:Comparison;roles?:Map<string,string>;preview?:boolean;complete?:Set<string>;workspaceRecording?:{session:string;id:string};playClip?:(clip:NonNullable<RecordItem['clip']>,preferred?:string)=>void;renderMatch?:RenderMatch;reading?:string;study:Study;filter:EvidenceScope;openEvidence:(id:string,time?:number,ids?:string[])=>void;onText?:(m:Material,a:MaterialAnnotation)=>void};
export default function SourceReport({inspection,pick,onSessionChange,comparison,roles,preview,complete,workspaceRecording,playClip,renderMatch,reading,study,filter,openEvidence,onText}:Props){
  const compact=!!onText;
  const [selectedSource,setSource]=useState(''),[code,setCode]=useState('');
  const [notes,includeNotes]=useState(compact);
  const [recording,setRecording]=useState('');
  const records=useMemo(()=>collectEvidence(study,filter),[study,filter.participantIds,filter.taskNames,filter.conditionNames,filter.participant,filter.task,filter.condition,filter.tags,filter.observationId,filter.taskIds]);
  const choices=useMemo(()=>{
    const active=new Set(records.map(r=>r.sessionId));
    return study.sessions.filter(s=>active.has(s.id)).flatMap(s=>s.recordings.map(r=>({
      id:r.id,session:s.id,key:JSON.stringify([s.id,r.id]),
      name:[participantLabel(study,s.participantId),taskLabel(study,s.label),shortRecording(s.recordings,r.id)].filter(Boolean).join(' · ')
    })));
  },[study,records]);
  const selected=workspaceRecording??choices.find(r=>r.key===recording);
  useEffect(()=>{
    onSessionChange?.(selected?.session??'');
    return ()=>onSessionChange?.('');
  },[onSessionChange,selected?.session]);
  const selection=choices.find(r=>r.session===selected?.session&&r.id===selected.id);
  useEffect(()=>{if(recording&&!selection)setRecording('')},[recording,selection]);
  const all=selected?evidenceForRecording(records,selected.session,selected.id):records;
  const visibleClips=selected&&compact?new Set(all.flatMap(x=>x.clip?[x.clip.id]:[])):undefined;
  const index=new Map(all.filter(r=>r.clip).map(r=>[r.id,r]));
  const marked=new Set(records.map(r=>r.code?.id));
  const codes=study.codes.filter(c=>!c.archived&&!c.deletedAt&&(!c.synthesizedFrom||marked.has(c.id)));
  const supporting=new Map<string,RecordItem[]>();
  for(const r of all)for(const id of r.links??[])supporting.set(id,[...supporting.get(id)??[],r]);
  const linkedClips=new Set(supporting.keys());
  const sources=['Video','Transcript',...['Interview','Audio','Other text'].filter(name=>all.some(r=>r.source===name))];
  const source=selectedSource==='Text only'||sources.includes(selectedSource)?selectedSource:'';
  const accepts=(kind:string)=>!source||(source==='Text only'?!['Video','Audio'].includes(kind):kind===source);
  const rows=all.filter(r=>accepts(r.source)&&
    (r.code?(!code||code===r.code.id):notes&&!code));
  const counts=evidenceTotals(rows);
  const by=comparison?.by??'overall';
  const dimension=comparison?.dimension??'Overall';
  const taskRows=new Map(comparison?.rows.map(r=>[r.observation_id,r]));
  const people=new Map(study.participants.map(p=>[p.id,p]));
  const evidenceGroups=new Map<string,RecordItem[]>();
  const groupKeys=new Map<string,string[]>();
  if(comparison)for(const r of rows){
    const person=people.get(r.participant);
    const record=taskRows.get(r.task?.id??'')??{participant:r.participant,group:groupName(person?.group),participant_tags:person?.tags?.join(', ')??'',
      condition:r.task?.condition||r.material?.scopeCondition||'Shared / no condition',task:r.task?.task??'Shared / no task',
      session:r.sessionId??'Shared / no session',execution_order:r.task?.order??'Unspecified',trial:r.task?.trial??''};
    const keys=by==='observation_id'&&!r.task?['Shared / no task']:labels(record,by);
    groupKeys.set(r.id,keys);
    for(const key of keys){
      if(!evidenceGroups.has(key))evidenceGroups.set(key,[]);
      evidenceGroups.get(key)!.push(r);
    }
  }
  const conditions=selectedConditions(filter);
  const reportScope=[reading,conditions.length?'Conditions · '+conditions.join(', '):'',filter.participantIds?.length?'Participants · '+filter.participantIds.map(id=>participantLabel(study,id)).join(', '):'',filter.taskNames?.length?'Tasks · '+filter.taskNames.map(task=>taskLabel(study,task)).join(', '):'',by!=='overall'&&'Compare by '+dimension].filter(Boolean).join(' · ');

  const visible=new Set(rows.map(r=>r.id));
  const countLinks=all.reduce((sum,r)=>sum+(r.links?.filter(id=>visible.has(r.id)||visible.has(id)).length??0),0);
  const groups=compact?[...rows.filter(r=>r.annotation),...rows.filter(r=>r.clip)].map(r=>[r]):groupEvidence(rows);
  const participants=new Map<string,RecordItem[][]>();
  if(!compact)for(const group of groups){
    const person=group[0].participant;
    if(!participants.has(person))participants.set(person,[]);
    participants.get(person)!.push(group);
  }
  const byCode=new Map<string,RecordItem[]>();
  for(const r of rows)if(r.code){const list=byCode.get(r.code.id)??[];list.push(r);byCode.set(r.code.id,list)}
  const sourceName=(r:RecordItem)=>recordingDisplayNames(study.sessions.find(s=>s.id===r.sessionId)?.recordings??[],r.recordingIds)||r.recording;
  const fileName=(r:RecordItem)=>r.material?textFileLabel(r.material):r.file;
  function card(r:RecordItem):React.ReactNode{
    const parents=(r.links??[]).flatMap(id=>index.get(id)??[]);
    const clip=r.clip?r:undefined;
    return <article key={r.id}>
      <div className="se-record"><b data-source={r.source}>{r.source}</b>
        {r.code?<strong><i style={{background:r.code.color}}/>{r.code.label}</strong>:<strong>Note</strong>}
        {r.code&&groupLabel(r.code)&&<small>{groupLabel(r.code)}</small>}
        {!compact&&r.clip&&roles?.get(r.id)&&<small>{roles.get(r.id)}</small>}
        {!compact&&r.clip&&r.task&&complete&&!complete.has(r.task.id)&&<small className="qa-preview">In progress</small>}
        {pick&&<button className="qv-text-button" onClick={()=>pick({...evidenceResult(r,roles?.get(r.id),study),preliminary:!!r.task&&!!complete&&!complete.has(r.task.id)})}><Plus size={14}/>Add to finding</button>}
        {onText&&r.material&&r.annotation&&<button className="qv-text-button" onClick={()=>onText(r.material!,r.annotation!)}>Edit</button>}
        {clip?.task&&clip.clip&&(playClip?
          <button className="qv-text-button" onClick={()=>playClip(clip.clip!,selected?.id)}>Preview</button>:
          <ClipActions study={study} task={clip.task} clip={clip.clip} preferred={selected?.id} open={openEvidence} label="Play clip"/>)}
      </div>
      <small>{[participantLabel(study,r.participant),r.task&&conditionTask(r.task,study),!r.clip&&r.scope,!r.clip&&fileName(r),r.range].filter(Boolean).join(' · ')}</small>
      {r.recording&&<div className="em-attribution"><strong>{r.clip?'Coded on':r.source==='Transcript'?'Transcript from':'Source'}</strong> {sourceName(r)}</div>}
      {r.quote&&<blockquote>“{r.quote}”</blockquote>}
      {r.memo&&<p>{r.memo}</p>}
      {compact&&r.annotation&&renderMatch?.(r,visibleClips)}
      {compact&&r.clip&&supporting.get(r.id)?.map(q=><details key={q.id} className="se-support">
        <summary>Linked · {q.source} {q.recording&&'from '+sourceName(q)} · {q.range||fileName(q)}</summary><blockquote>{q.quote}</blockquote>
      </details>)}
      {!compact&&parents.map(p=><div className="se-connected" key={p.id}>
        <small>Linked to {p.source.toLowerCase()} · {p.task&&conditionTask(p.task,study)} · {p.range} · {sourceName(p)}</small>
        {p.task&&p.clip&&<ClipActions study={study} task={p.task} clip={p.clip} preferred={r.recordingIds[0]??selected?.id} open={openEvidence} label="Play clip"/>}
      </div>)}
      {r.stale&&<small className="se-stale">Some linked clips are outside this view or unavailable.</small>}
    </article>
  }
  function bundle(group:RecordItem[]){
    if(group.length===1)return card(group[0]);
    const clips=group.filter(r=>r.clip).length,quotes=group.length-clips;
    return <details className="se-bundle" key={group[0].id} open={groups.length<5}><summary>
      <strong>{group[0].code?.label} · {clips} {clips===1?'clip':'clips'} · {quotes} {quotes===1?'excerpt':'excerpts'}</strong>
    </summary>{group.map(card)}</details>;
  }
  return <section className={compact?'se-report compact':'se-report qv-panel'}>
    <div className="se-controls">
      <select aria-label="Evidence source" value={source} onChange={e=>setSource(e.target.value)}><option value="">All sources</option><option>Text only</option>{sources.map(s=><option key={s}>{s}</option>)}</select>
      {!compact&&choices.length>1&&<select aria-label="Evidence recording" value={selection?.key??''} onChange={e=>setRecording(e.target.value)}>
        <option value="">All recordings</option>{choices.map(r=><option value={r.key} key={r.key}>{r.name}</option>)}
      </select>}
      <select aria-label="Evidence code" value={code} onChange={e=>setCode(e.target.value)}><option value="">All codes</option>{codes.map(c=><option key={c.id} value={c.id}>{codeLabel(c,codes)}</option>)}</select>
      {!compact&&<>
        {!code&&<label><input type="checkbox" checked={notes} onChange={e=>includeNotes(e.target.checked)}/> Include uncoded text notes</label>}
        <button className="qv-button" disabled={!rows.length} onClick={()=>download(preview?'qualivision-evidence-preview.csv':'qualivision-evidence.csv',evidenceCSV(rows,all,reportScope,roles,groupKeys),'text/csv')}><Download size={14}/> CSV</button>
      </>}
    </div>
    {inspection}
    <div>
      <div className="se-totals">{compact&&workspaceRecording&&<small>Timeline filter · {selection?.name??'Selected recording'}</small>}{counts.clips} {counts.clips===1?'clip':'clips'} · {counts.quotes} coded {counts.quotes===1?'excerpt':'excerpts'}{(countLinks>0||counts.quotes>0)&&<> · {countLinks} {countLinks===1?'link':'links'}</>}{counts.notes?' · '+counts.notes+(counts.notes===1?' note':' notes'):''}</div>
      {comparison&&by!=='overall'&&rows.length>0&&<div className="se-summary">
        <table><thead><tr><th>{dimension}</th><th>Participants</th><th>Tasks with evidence</th>{sources.filter(accepts).map(s=><th key={s}>{s}</th>)}</tr></thead>
        <tbody>{[...evidenceGroups].sort(([a],[b])=>a.localeCompare(b,'en',{numeric:true})).map(([key,list])=><tr key={key}><td>{groupDisplayName(study,by,key)}</td><td>{new Set(list.map(r=>r.participant)).size}</td><td>{new Set(list.flatMap(r=>r.task?[r.task.id]:[])).size}</td>
          {sources.filter(accepts).map(s=>{const t=evidenceTotals(list.filter(r=>r.source===s));return <td key={s}>{t.clips+t.quotes+t.notes}</td>})}</tr>)}</tbody></table>
        <small>Distinct clips and text records by source. Shared text stays separate from individual tasks.{by==='tag'?' A participant may have several tags.':''}</small>
      </div>}
      {!compact&&!!byCode.size&&<details className="se-summary"><summary>Evidence counts by code</summary>
        <table><thead><tr><th>Code</th>{sources.filter(accepts).map(s=><th key={s}>{s}</th>)}<th>Linked clips</th><th>Participants</th></tr></thead>
        <tbody>{[...byCode.values()].map(list=>{
          const c=list[0].code!;
          return <tr key={c.id}><td><i style={{background:c.color}}/>{codeLabel(c,codes)}</td>
            {sources.filter(accepts).map(s=>{const totals=evidenceTotals(list.filter(r=>r.source===s));return <td key={s}>{totals.clips+totals.quotes}</td>})}
            <td>{new Set(list.flatMap(r=>r.clip&&linkedClips.has(r.id)?[r.clip.id]:(r.links??[]).map(id=>index.get(id)!.clip!.id))).size}</td>
            <td>{new Set(list.map(r=>r.participant)).size}</td></tr>
        })}</tbody></table>
        <small>Each clip and coded excerpt counts once per code. Linked clips show how many distinct clips have supporting text. Shared interviews appear once.</small>
      </details>}
      {!compact&&!!groups.length&&<div className="qa-report-title">Evidence by participant · {participants.size}</div>}
      <div className="se-list">{compact?groups.map(bundle):[...participants].sort(([a],[b])=>a.localeCompare(b,'en',{numeric:true})).map(([person,sets])=>{
        const totals=evidenceTotals(sets.flat());
        return <details key={person} className="qa-group" open={participants.size===1}>
          <summary>{participantLabel(study,person)}<span>{totals.clips} clips · {totals.quotes} excerpts{totals.notes?' · '+totals.notes+' notes':''}</span></summary>
          {sets.map(bundle)}
        </details>;
      })}{!rows.length&&<p className="se-hint">{'No evidence matches these filters.'}</p>}</div>
    </div>
  </section>
}

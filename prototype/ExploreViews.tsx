import {useSetting} from './LiveReport';
import React,{useState,useMemo} from 'react';
import {Download} from 'lucide-react';
import {type Study,type Code,type Row,download,toCsv} from './model';
import {entries,type Entry} from './clipRelations';
import {sections} from './comparison';
import {bookOf,booksOf} from './codeGroups';
import {streamStatus} from './streamReviews';
import {markOrigins,rowOrigins} from './reporting';
import {AddFigure} from './AddFigure';
import {CodedTimeline} from './CodedTimeline';
import {OverlapAnalysis} from './OverlapAnalysis';
import {ChartComparisonPanel} from './ChartComparisonPanel';
import type {ChartSelection} from './chartSelection';
import {cooccurrences,phases,type Proximity} from './exploration';
import Help from './Help';
import './explore.css';

export type Scope={study:Study;rows:Row[];by:string;order:string[];open:(id:string,time?:number,recordings?:string[])=>void};
export const fmt=(v:number)=>String(+v.toFixed(2));
export function usedCodes(study:Study){
  const ids=new Set(study.assignments.map(a=>a.codeId));
  return study.codes.filter(c=>ids.has(c.id));
}
export function Options<T extends string>({label,items,value,on}:{label:string;items:readonly T[];value:T;on:(v:T)=>void}){
  return <div className="qa-options" role="group" aria-label={label}>{items.map(t=><button key={t} aria-pressed={t===value} onClick={()=>on(t)}>{t}</button>)}</div>;
}
export function Export({study,marks,title,note,rows,source}:{source?:Row[];study:Study;marks:Entry[];title:string;note:string;rows:Row[]}){
  if(!rows.length)return null;
  return <div className="ex-actions"><AddFigure figure="explore" origins={()=>{const origins=markOrigins(study,marks);return source?{...origins,...rowOrigins(source,origins.clips)}:origins}} title={title} note={note} rows={rows}/>
    <button className="qv-icon-button" aria-label={'Download '+title} onClick={()=>download(title+'.csv',toCsv(rows),'text/csv')}><Download size={16}/></button></div>;
}
export function useDrill(p:Scope,scope:string){
  const [view,set]=useState<{study:Study;key:string;selection:ChartSelection}>();
  const key=JSON.stringify([scope,p.by]);
  const selection=view?.study===p.study&&view.key===key?view.selection:undefined;
  return {show:(selection:ChartSelection)=>set({study:p.study,key,selection}),detail:selection&&<Evidence {...p} key={selection.title} selection={selection} dismiss={()=>set(undefined)}/>};
}
function Evidence({study,rows,order,open,selection,dismiss}:Scope&{selection:ChartSelection;dismiss:()=>void}){
  const [timeline,toggle]=useState(false),[clip,show]=useState<ChartSelection>();
  const ids=new Set([...(selection.taskIds??[]),...selection.items.flat().map(m=>m.clip.observationId)]);
  const subset=rows.filter(r=>ids.has(String(r.observation_id)));
  const relevant=study.evidence.filter(e=>ids.has(e.observationId));
  const back=<><button className="qv-text-button" onClick={()=>toggle(false)}>← Outcomes &amp; clips</button><strong>{selection.title}</strong></>;
  if(timeline&&relevant.some(e=>e.end===undefined))return <div className="qx-detail ex-evidence">
    <OverlapAnalysis order={order} by="overall" eligible={subset} study={study} open={open} tasks={ids} stream="" book="" embedded={back}/>
  </div>;
  if(timeline)return <div className="qx-detail ex-evidence">
    <CodedTimeline study={study} rows={subset} participantOrder={order} codes={usedCodes(study)} by="overall" show={show} open={open} dismiss={()=>show(undefined)}
      controls={back}/>
    {clip&&<ChartComparisonPanel study={study} selection={clip} open={open} dismiss={()=>show(undefined)}/>}
  </div>;
  return <ChartComparisonPanel study={study} selection={selection} open={open} dismiss={dismiss}
    action={relevant.length>0&&<button className="qv-button" onClick={()=>{show(undefined);toggle(true)}}>View timeline</button>}/>;
}
export function Heat({scale,text,hint,on}:{scale:number;text:string;hint:string;on?:()=>void}){
  const a=Math.min(1,Math.abs(scale)),rgb=scale<0?[181,76,22]:[23,94,171];
  const style={backgroundColor:'rgb('+rgb.map(c=>Math.round(247+(c-247)*a)).join(',')+')',color:a>.675?'white':'#101b24'};
  return <button type="button" className="ex-cell" style={style} title={hint} aria-label={hint} disabled={!on} onClick={on}>{text}</button>;
}
export function HeatTable({columns,labels,cell,caption}:{columns:string[];labels:string[];cell:(i:number,j:number)=>React.ReactNode;caption:string}){
  return <div className="qa-scroll ex-scroll"><table className="ex-grid" aria-label={caption}><thead><tr><th>{caption}</th>{columns.map((x,j)=><th key={j}>{x}</th>)}</tr></thead>
    <tbody>{labels.map((y,i)=><tr key={i}><th scope="row">{y}</th>{columns.map((_,j)=><td key={j}>{cell(i,j)}</td>)}</tr>)}</tbody></table></div>;
}
export function Cooccurrence(p:Scope&{sequence:Study;preview:boolean;book:string;change:(v:string)=>void}){
  const [mode,set]=useSetting<Proximity>('pattern.mode','Same task'),[seconds,time]=useSetting('pattern.seconds',5),[other,choose]=useSetting('pattern.other','');
  const left=usedCodes(p.study),book=p.book||left[0]&&bookOf(left[0]);
  const books=booksOf(p.sequence.codes.filter(c=>!c.deletedAt&&!c.archived&&!c.textOnly&&!c.variantOf));
  const rightBook=books.includes(other)?other:book,cross=rightBook!==book;
  const study=useMemo(()=>{
    if(!cross)return p.study;
    const tasks=new Set(p.rows.map(r=>String(r.observation_id)));
    const valid=new Set(p.sequence.observations.filter(t=>tasks.has(t.id)&&(p.preview||streamStatus(p.sequence,t,rightBook)==='complete')).map(t=>t.id));
    const extra=entries(p.sequence).filter(m=>valid.has(m.clip.observationId)&&bookOf(m.code)===rightBook&&!m.code.deletedAt&&!m.code.archived&&!m.code.variantOf&&!m.code.textOnly);
    const list=entries(p.study).concat(extra);
    return {...p.study,evidence:[...new Map(list.map(m=>[m.clip.id,m.clip])).values()],assignments:list.map(m=>m.tag)};
  },[p.study,p.sequence,p.rows,p.preview,cross,rightBook]);
  const right=cross?usedCodes(study).filter(c=>bookOf(c)===rightBook):left;
  const {show,detail}=useDrill({...p,study},JSON.stringify([mode,seconds]));
  const marks=entries(study);
  const both=new Set(marks.filter(m=>bookOf(m.code)===rightBook).map(m=>m.clip.observationId));
  if(cross)for(const t of study.observations)if(streamStatus(study,t,rightBook)==='complete')both.add(t.id);
  const rows=cross?p.rows.filter(r=>both.has(String(r.observation_id))):p.rows;
  const groups=sections(rows,marks,p.by,study);
  const rule=mode==='Within'?'Within '+seconds+' s':mode;
  const note='Each cell counts distinct tasks with both codes. Overlap requires shared time. Within includes gaps up to the chosen limit. Select a cell to see matching clips.';
  const data:Row[]=[];
  const grids=groups.map(g=>{
    const pairs=cooccurrences(g.marks,left,right,mode,seconds);
    for(const a of left)for(const b of right)if(a.id!==b.id)data.push({Group:g.label,Eligible_tasks:g.rows.length,Rule:rule,Book:book,Code:a.label,Other_book:rightBook,Other_code:b.label,Tasks:pairs(a.id,b.id).size});
    return {g,pairs};
  });
  const max=data.reduce((n,r)=>Math.max(n,Number(r.Tasks)),1);
  return <section className="ex-view">
    <div className="ex-line"><Options label="Code summary view" items={['Frequency','Share','Co-occurrence']} value="Co-occurrence" on={p.change}/>
      <Help label="Co-occurrence">{note}</Help>
      <select aria-label="Co-occurrence rule" value={mode} onChange={e=>set(e.target.value as Proximity)}>{['Same task','Overlap','Within'].map(t=><option key={t}>{t}</option>)}</select>
      {mode==='Within'&&<label><input aria-label="Gap in seconds" type="number" min={0} max={3600} value={seconds} onChange={e=>time(Math.min(3600,Math.max(0,+e.target.value)))}/> s</label>}
      {books.length>1&&<label className="qx-control">With<select aria-label="Second codebook" value={rightBook} onChange={e=>choose(e.target.value)}>{books.map(t=><option key={t}>{t}</option>)}</select></label>}
      <span>{rows.length} {rows.length===1?'task':'tasks'}</span>
      <Export study={study} source={rows} marks={marks.filter(m=>!cross||both.has(m.clip.observationId))} rows={data} title={'Co-occurrence · '+rule} note={note}/></div>
    {!data.length?<div className="qa-empty">{cross?'No shared tasks with marks in both codebooks. Try a different book or include coding in progress.':'Choose at least two codes with marks in this selection.'}</div>:grids.map(({g,pairs})=><React.Fragment key={g.key}>
      {p.by!=='overall'&&<h4>{g.label}</h4>}
      <HeatTable caption="Tasks with both" columns={right.map(c=>c.label)} labels={left.map(c=>c.label)} cell={(i,j)=>{
        const a=left[i],b=right[j],hits=pairs(a.id,b.id);
        if(a.id===b.id)return '—';
        const title=(p.by==='overall'?'':g.label+' · ')+a.label+' × '+b.label+' · '+rule;
        return <Heat scale={hits.size/max} text={String(hits.size)} hint={title+' · '+hits.size+' tasks'} on={hits.size?()=>show({title,items:[...hits.values()].flat().map(m=>[m])}):undefined}/>;
      }}/></React.Fragment>)}
    {detail}
  </section>;
}

export function Temporal(p:Scope&{controls:React.ReactNode;codes:Code[]}){
  const [bins,set]=useSetting('pattern.bins',5),[metric,change]=useSetting('pattern.metric','Starts');
  const coverage=metric==='Coverage',marks=entries(p.study);
  const {show,detail}=useDrill(p,metric+bins);
  const codes=p.codes.filter(c=>!coverage||c.kind!=='point');
  const labels=Array.from({length:bins},(_,j)=>j*100/bins+'–'+(j+1)*100/bins+'%');
  const note='Each task is split into equal parts from start to finish, including uncoded time. Cells average starts or the percentage of each part covered by a code across tasks. Overlaps within a code count once.';
  const data:Row[]=[];
  const grids=sections(p.rows,marks,p.by,p.study).map(g=>{
    const series=phases(p.study,g.rows,g.marks,codes,bins,coverage);
    for(const c of codes)series.get(c.id)!.forEach((cell,j)=>data.push({Group:g.label,Tasks:g.rows.length,Code:c.label,Phase:labels[j],Metric:metric,Mean:cell.value}));
    return {g,series};
  });
  const max=coverage?100:data.reduce((n,r)=>Math.max(n,Number(r.Mean)),0)||1;
  return <section className="ex-view">
    <div className="ex-line">{p.controls}<Help label="Temporal patterns">{note}</Help>
      <Options label="Phase measure" items={['Starts','Coverage']} value={metric} on={change}/>
      <select aria-label="Number of phases" value={bins} onChange={e=>set(+e.target.value)}>{[5,10,20].map(n=><option key={n} value={n}>{n} phases</option>)}</select>
      <span>{p.rows.length} {p.rows.length===1?'task':'tasks'}</span>
      <Export study={p.study} source={p.rows} marks={coverage?marks.filter(m=>m.clip.end!==undefined):marks} rows={data} title={'Temporal patterns · '+metric+' · '+bins+' phases'} note={note}/></div>
    {!codes.length?<div className="qa-empty">Coverage needs intervals. Choose Starts to include point marks.</div>:grids.map(({g,series})=><React.Fragment key={g.key}>
      {p.by!=='overall'&&<h4>{g.label+' · '}{g.rows.length} {g.rows.length===1?'task':'tasks'}</h4>}
      <HeatTable columns={labels} labels={codes.map(c=>c.label)} caption={coverage?'Mean coverage':'Starts per task'} cell={(i,j)=>{
        const c=codes[i],{items,value}=series.get(c.id)![j],title=(p.by==='overall'?'':g.label+' · ')+c.label+' · '+labels[j],text=fmt(value)+(coverage?'%':'');
        return <Heat scale={value/max} text={text} hint={title+' · '+text} on={items.length?()=>show({title,items:items.map(m=>[m])}):undefined}/>;
      }}/></React.Fragment>)}
    {detail}
  </section>;
}

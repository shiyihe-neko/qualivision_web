import {AddFigure} from './AddFigure';
import {useSetting} from './LiveReport';
import React,{useMemo,useState} from 'react';
import type {AddResult} from './ResultTable';
import {rowOrigins} from './reporting';
import {Download,FilePlus2} from 'lucide-react';
import {participantLabel,toCsv,download,type Code,type Row,type Study} from './model';
import {entries} from './clipRelations';
import {sections} from './comparison';
import {linkMeasures,type LinkedPoint,type LinkCodes} from './linkedAnalysis';
import {ChartComparisonPanel} from './ChartComparisonPanel';
import type {ChartSelection} from './chartSelection';
import type {OpenClip} from './ClipActions';
import Help from './Help';

type Axis='frequency'|'transition'|'outcome';
const fmt=(n:number)=>String(+n.toPrecision(4));
const coefficient=(n?:number)=>n==null?'—':n.toFixed(2);
type Props={add:AddResult;study:Study;rows:Row[];codes:Code[];by:string;metric:string;label:string;initial:Partial<LinkCodes>;changeCodes:(v:Partial<LinkCodes>)=>void;open:OpenClip;data:()=>void};
function scale(values:number[]){
  const lo=values.reduce((a,v)=>Math.min(a,v),Infinity),hi=values.reduce((a,v)=>Math.max(a,v),-Infinity);
  if(!values.length)return {ticks:[],pos:(_v:number)=>50};
  if(lo===hi)return {ticks:[lo],pos:(_v:number)=>50};
  const min=lo,max=hi;
  return {ticks:[min,(min+max)/2,max],pos:(v:number)=>(v-min)/(max-min)*100};
}
function Scatter({x,y,points,title,measure,r,reason,highlight,hover,select,name,scales}:{
  scales:Record<Axis,ReturnType<typeof scale>>;x:Axis;y:Axis;points:LinkedPoint[];title:string;measure:string;r?:number;reason?:string;highlight:string[];
  hover:(ids:string[])=>void;select:(points:LinkedPoint[])=>void;name:(id:string)=>string;
}){
  const sx=scales[x],sy=scales[y];
  const clusters=new Map<string,LinkedPoint[]>();
  for(const point of points){
    const k=JSON.stringify([point[x],point[y]]);
    if(!clusters.has(k))clusters.set(k,[]);
    clusters.get(k)!.push(point);
  }
  return <div className="ql-plot">
    <div className="ql-title"><strong>{y==='transition'?'Frequency × transitions':x==='frequency'?'Code frequency':'Transitions'}</strong><b>r = {coefficient(r)}</b></div>
    <div className="ql-y">↑ {measure}</div>
    <div className="ql-space">
      {sy.ticks.map(v=><div key={v} className="ql-gridline" style={{bottom:sy.pos(v)+'%'}}><span>{fmt(v)}</span></div>)}
      {sx.ticks.map(v=><span key={v} className="ql-tick" style={{left:sx.pos(v)+'%'}}>{fmt(v)}</span>)}
      {[...clusters].map(([key,members])=>{
        const p=members[0],ids=members.map(m=>m.id),active=ids.some(id=>highlight.includes(id));
        const text=ids.map(name).join(', ')+' · '+title+' '+fmt(p[x])+' · '+measure+' '+fmt(p[y]);
        return <button key={key} title={text} aria-label={text} className={'ql-dot'+(active?' active':'')} style={{left:sx.pos(p[x])+'%',bottom:sy.pos(p[y])+'%'}}
          onMouseEnter={()=>hover(ids)} onMouseLeave={()=>hover([])} onFocus={()=>hover(ids)} onBlur={()=>hover([])} onClick={()=>select(members)}>
          {ids.length>1?ids.length:null}</button>;
      })}
    </div>
    <div className="ql-x">{title}</div>
    {r==null&&reason&&points.length>=3&&<div className="ql-reason">No variation in one or both measures.</div>}
  </div>;
}

export function LinkedAnalysis({add,study,rows,codes,by,metric,label,initial:picked,changeCodes:set,open,data}:Props){
  const [rate,setRate]=useSetting('linked.rate',false);
  const [joint,showJoint]=useSetting('linked.joint',false);
  const [hovered,hover]=useState<string[]>([]);
  const [focus,pick]=useState<{selection:ChartSelection;ids:string[];scope:unknown;group?:string}>();
  const marks=useMemo(()=>entries(study),[study]);
  const used=new Set(marks.map(m=>m.code.id));
  const options=codes.filter(c=>!c.archived&&!c.variantOf).sort((a,b)=>Number(used.has(b.id))-Number(used.has(a.id)));
  const find=(id?:string)=>options.find(c=>c.id===id);
  const code=find(picked.code)??options[0],from=find(picked.from)??code,to=find(picked.to)??options.find(c=>c!==from)??from;
  const groups=useMemo(()=>code?sections(rows,marks,by,study).map(g=>({...g,...linkMeasures(g.rows,g.marks,{code:code.id,from:from.id,to:to.id},metric,rate)})):[],
    [rows,marks,by,study,code,from,to,metric,rate]);
  const scales=useMemo(()=>{
    const sample=groups.flatMap(g=>g.points);
    return {frequency:scale(sample.map(p=>p.frequency)),transition:scale(sample.map(p=>p.transition)),outcome:scale(sample.map(p=>p.outcome))};
  },[groups]);
  if(!code)return <div className="qa-empty">Add a video code in Codebook to compare frequency and transitions with a score or time. <button className="qv-text-button" onClick={data}>View data</button></div>;
  const name=(id:string)=>participantLabel(study,id);
  const active=focus?.scope===groups?focus:undefined;
  const control=(key:keyof LinkCodes,value:Code,title:string)=><label>{title}<select value={value.id} onChange={e=>set({code:code.id,from:from.id,to:to.id,[key]:e.target.value})}>
    {options.map(c=><option key={c.id} value={c.id}>{c.label}</option>)}</select></label>;
  const titles={frequency:code.label,transition:from.label+' → '+to.label};
  const unit=rate?'per minute':'per task';
  const savedResult={
    title:'Relationships · '+label,
    note:titles.frequency+' frequency and '+titles.transition+' '+unit+'. Pearson r uses one point per participant per group. Tasks without the outcome are excluded. A dash indicates fewer than three participants or no variation.',
    rows:groups.map(g=>({Group:g.label,Participants:g.points.length,Tasks:g.valid.length,'Excluded tasks':g.missing,
      'Frequency × outcome':coefficient(g.frequency.estimate?.r),'Transitions × outcome':coefficient(g.transition.estimate?.r),'Frequency × transitions':coefficient(g.joint.estimate?.r)})),
    origins:rowOrigins(groups.flatMap(g=>g.valid),groups.flatMap(g=>g.points.flatMap(p=>[...p.hits,...p.pairs].flat().map(m=>m.clip.id)))),
    restricted:by!=='overall'
  };
  const csv=groups.flatMap(g=>g.points.map(p=>({group:g.label,participant_id:p.id,task_ids:JSON.stringify(p.tasks),tasks:p.tasks.length,
    unit,code:code.label,frequency:p.frequency,from:from.label,to:to.label,transitions:p.transition,measure:label,value:p.outcome})));
  return <>
    <div className="qs-line ql-controls">{control('code',code,'Frequency')}{control('from',from,'Transition from')}{control('to',to,'To')}
      <div className="qa-options">{['Per task','Per minute'].map((t,i)=><button key={t} aria-pressed={rate===!!i} onClick={()=>setRate(!!i)}>{t}</button>)}</div>
      <Help label="Linked measures">Each point represents one participant in a group. Counts use matching coded tasks or their total minutes. Task values are averaged per person. Blank values are excluded. Select a point to inspect clips and outcomes. Pearson r describes linear association, not causation.</Help>
      <div className="qs-actions"><button className="qv-text-button" onClick={data}>Link CSV</button>
      <AddFigure {...savedResult} figure="relationships" target=".qs-work" origins={()=>savedResult.origins} settings={{linkCodes:{code:code.id,from:from.id,to:to.id}}} disabled={!csv.length}/>
      <button className="qv-icon-button" aria-label="Export linked measures" disabled={!csv.length} onClick={()=>download('linked-measures.csv',toCsv(csv),'text/csv')}><Download size={16}/></button></div>
    </div>
    {!rows.length&&<div className="qa-empty">No coded tasks in this selection. Check the codebook and coding scope.</div>}
    {groups.map(g=>{
      const select=(members:LinkedPoint[],axis:'frequency'|'transition')=>pick({scope:groups,group:g.key,ids:members.map(p=>p.id),
        selection:{title:[g.label,titles[axis],members.map(p=>name(p.id)).join(', ')].join(' · '),taskIds:members.flatMap(p=>p.tasks),
          items:members.flatMap(p=>axis==='frequency'?p.hits:p.pairs)}});
      return <section key={g.key} className="ql-group">
        <div className="ql-meta">{by!=='overall'&&<strong>{g.label}</strong>}
          <strong>{g.points.length} {g.points.length===1?'participant':'participants'}</strong><span>{g.valid.length} matched {g.valid.length===1?'task':'tasks'}</span>
          {!!g.missing&&<span>{g.missing} {g.missing===1?'task':'tasks'} without a value{g.people>g.points.length&&' · '+(g.people-g.points.length)+(g.people-g.points.length===1?' participant excluded':' participants excluded')}</span>}
          {g.points.length>0&&g.points.length<3&&<span>r needs 3+ participants</span>}
          {g.points.length>0&&<button className="qv-text-button" aria-pressed={joint} onClick={()=>showJoint(!joint)}>Frequency × transitions <b>r = {coefficient(g.joint.estimate?.r)}</b> {joint?'−':'+'}</button>}</div>
        {!g.points.length?<div className="qa-empty">No matches. Check IDs or choose another measure.</div>:<>
        <div className="ql-charts">{(['frequency','transition'] as const).map(x=>
          <Scatter scales={scales} key={x} x={x} y="outcome" title={titles[x]+' · '+unit} measure={label} points={g.points} name={name}
            highlight={hovered.length?hovered:active?.ids??[]} hover={hover} select={ps=>select(ps,x)} r={g[x].estimate?.r} reason={g[x].reason}/>)}
          {joint&&<Scatter scales={scales} x="frequency" y="transition" title={titles.frequency+' · '+unit} measure={titles.transition+' · '+unit} points={g.points} name={name}
            highlight={hovered.length?hovered:active?.ids??[]} hover={hover} select={ps=>select(ps,'transition')} r={g.joint.estimate?.r} reason={g.joint.reason}/>}
        </div>
        <details className="qx-method"><summary>Participant values</summary><div className="qa-scroll"><table>
          <thead><tr><th>Participant</th><th>Tasks</th><th>{titles.frequency}</th><th>{titles.transition}</th><th>{label}</th></tr></thead>
          <tbody>{g.points.map(p=><tr key={p.id}><th>{name(p.id)}</th><td>{p.tasks.length}</td>
            {(['frequency','transition'] as const).map(x=><td key={x}><button className="qv-text-button" aria-label={name(p.id)+' · '+titles[x]} onClick={()=>select([p],x)}>{fmt(p[x])}</button></td>)}
            <td>{fmt(p.outcome)}</td></tr>)}</tbody>
        </table></div></details></>}
        {active&&active.group===g.key&&<ChartComparisonPanel study={study} selection={active.selection} open={open} dismiss={()=>pick(undefined)}/>}
      </section>;
    })}
  </>;
}

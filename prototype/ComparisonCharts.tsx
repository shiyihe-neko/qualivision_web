import {useAnalysisState} from './analysisContext';
import {ReportRuntime} from './LiveReport';
import Help from './Help';
import {compactDuration} from './outcomes';
import {taskCount} from './taskRepetitions';
import {ChartComparisonPanel} from './ChartComparisonPanel';
import type {ChartSelection} from './chartSelection';
import {markOrigins} from './reporting';
import {AddFigure} from './AddFigure';
import React,{useMemo,useState} from 'react';
import {ChevronRight,Download} from 'lucide-react';
import {type Code,type Row,type Study,download,toCsv} from './model';
import {entries,type Entry} from './clipRelations';
import {streamKey,typeLabels} from './codeGroups';
import {DurationSummary} from './DurationSummary';
import {codeSeries,transitions} from './analysisPatterns';
import {cell,distribution,divisor,focusBranches,hierarchy,sections,units,weight,type Section,type Settings,type AnalysisScope,type Tree,type Unit} from './comparison';

type Props={onSummaryChange?:(v:'Frequency'|'Share'|'Co-occurrence')=>void;sequence?:Study;relate?:(c:Partial<import('./linkedAnalysis').LinkCodes>)=>void;scope?:AnalysisScope;study:Study;rows:Row[];by:string;dimension:string;mode:string;config:Settings;update:(v:Partial<Settings>)=>void;
  open:(id:string,time?:number,recordings?:string[])=>void;preview:boolean;report?:boolean};
type Drill=ChartSelection&{key?:string;link?:Partial<import('./linkedAnalysis').LinkCodes>};
type View=Props&{selected?:Drill;groups:Section[];codes:Code[];show:(d:Drill)=>void};
const num=(n:number)=>+n.toFixed(3);
const pct=(n:number)=>(100*n).toFixed(1)+'%';
const round=(n:number,d:boolean)=>num(n)+(d?' s':'');
function Key({code,all}:{code:Code;all:Code[]}){
  return <span className="qa-name"><i style={{background:code.color}}/>{all.some(c=>c.id!==code.id&&c.label===code.label)&&streamKey(code)+' / '}{code.label}</span>;
}
function Switch<T extends string>({values,value,on}:{values:readonly T[];value:T;on:(v:T)=>void}){
  return <div className="qa-options qx-control">{values.map(v=><button key={v} aria-pressed={v===value} onClick={()=>on(v)}>{v}</button>)}</div>;
}
function SummaryView({view,title}:{view:Props;title:string}){
  if(!view.onSummaryChange||!view.scope)return <>{title}</>;
  return <><Switch values={['Frequency','Share','Co-occurrence'] as const} value={view.mode==='Share'?'Share':'Frequency'} on={view.onSummaryChange}/>
    <span className="qx-export">{title}</span></>;
}
function save(p:Props,title:string,rows:Row[]){
  return <button className="qv-icon-button qx-control" aria-label={'Download '+title} disabled={!rows.length}
    onClick={()=>{
      const selected_participants=[...new Set(p.rows.map(row=>row.participant))].join(', ');
      const selected_tasks=[...new Set(p.rows.map(row=>row.task))].join(', ');
      const csv=toCsv(rows.map(r=>({scope:p.preview?'Preview':'Complete only',compare_by:p.dimension,...r,
        selected_participants,selected_tasks,...p.scope?{codebook:p.scope.book}:{}})));
      download(title+(p.preview?'-preview':'')+'.csv',csv,'text/csv');
    }}><Download size={15}/></button>;
}
const sample=(g:Section)=>g.people+' '+(g.people===1?'participant':'participants')+' · '+taskCount(g.rows.length);
export function Patterns(p:Props){
  const {study,rows,by,mode}=p;
  const marks=useMemo(()=>entries(study),[study]);
  const groups=useMemo(()=>sections(rows,marks,by,study),[rows,marks,by,study]);
  const codes=codeSeries(marks).map(x=>x.code);
  const replay=React.useContext(ReportRuntime)?.replay;
  const signature=JSON.stringify([study.id,study.evidence,study.assignments,study.codes,rows.map(r=>r.observation_id),p.config,by,mode]);
  const [focus,setFocus]=useAnalysisState<{signature:string;detail:Drill}|undefined>('patterns.focus',undefined,!replay);
  const selected=focus?.signature===signature?focus.detail:undefined;
  const props={...p,groups,codes,selected,show:(detail:Drill)=>setFocus({signature,detail})};
  if(p.mode==='Share'&&!p.scope)return <div className="qa-empty">Add a video code in Codebook to see shares.
    {p.onSummaryChange&&<button className="qv-text-button" onClick={()=>p.onSummaryChange!('Frequency')}>Show frequency</button>}</div>;
  if(p.scope&&(!codes.length||!groups.length))return <div className="qa-empty">No recording marks in {p.scope.book} for this selection. Choose another codebook or adjust the filters.</div>;
  if(!codes.length||!groups.length)return <div className="qa-empty">No matching marks. Try another task, codebook or coding scope.</div>;
  return <section className="qa-panel qx">
    {mode==='Transitions'?<TransitionView {...props}/>:mode==='Share'?<Shares {...props}/>:<Frequency {...props}/>}
    {selected&&<ChartComparisonPanel study={study} selection={selected} action={selected.link&&p.relate&&<button className="qv-button" onClick={()=>p.relate!(selected.link!)}>Compare with scores or time</button>} dismiss={()=>setFocus(undefined)} open={p.open}/>}
  </section>;
}
function Frequency(p:View){
  const {config:c,update,groups,show}=p,d=c.duration,grouped=p.by!=='overall';
  const intervalIds=new Set(groups.flatMap(g=>g.marks.flatMap(m=>m.clip.end===undefined?[]:[m.code.id])));
  const codes=d?p.codes.filter(code=>intervalIds.has(code.id)):p.codes;
  const mixed=!d&&codes.some(c=>c.kind!==codes[0].kind);
  const split=mixed&&!!c.splitTypes;
  const columns=codes.map((code,index)=>({code,index}));
  const panels=split?(['interval','point'] as const).map(kind=>({
    label:typeLabels[kind],items:columns.filter(({code})=>code.kind===kind)
  })):[{label:'',items:columns}];
  const style=!d&&c.frequency==='Box plot'||!grouped&&c.frequency==='Heatmap'?'Bars':c.frequency;
  const box=style==='Box plot',heat=style==='Heatmap';
  const rows=groups.map(g=>{
    const perCode=new Map<string,Entry[]>();
    for(const m of g.marks){
      if(!perCode.has(m.code.id))perCode.set(m.code.id,[]);
      perCode.get(m.code.id)!.push(m);
    }
    const cells=codes.map(code=>{
      const ms=[...new Map((perCode.get(code.id)??[]).map(m=>[m.clip.id,m])).values()];
      const lengths=ms.flatMap(m=>m.clip.end===undefined?[]:[weight(m,true)]);
      return {code,ms,lengths,q:distribution(lengths),v:(d?lengths.reduce((n,t)=>n+t,0):ms.length)/divisor(g,c.unit)};
    });
    return {g,cells,total:cells.reduce((sum,x)=>sum+x.v,0)};
  });
  const max=(box?1.05:1)*Math.max(.000001,...rows.map(r=>Math.max(...r.cells.map(x=>box?x.q?.max??0:x.v))));
  const intervals=d&&!p.selected?codeSeries(entries(p.study)).flatMap(x=>x.durations):[];
  const count=rows.reduce((n,r)=>n+r.cells.reduce((m,x)=>m+x.ms.length,0),0);
  const csv=rows.flatMap(({g,cells})=>cells.map(x=>({group:g.label,participants:g.people,tasks:g.rows.length,minutes:g.minutes,
    codebook:streamKey(x.code),code:x.code.label,code_type:typeLabels[x.code.kind],marks:x.ms.length,measure:box?'Interval length (s)':d?'Duration (s)':'Count',unit:box?'Seconds':units[c.unit],value:box?x.q?.median??null:x.v,...x.q})));
  const cellKey=(g:Section,code:Code)=>JSON.stringify([g.key,code.id]);
  function inspect(g:Section,x:typeof rows[number]['cells'][number]){
    show({key:cellKey(g,x.code),title:g.label+' · '+x.code.label,items:x.ms.filter(m=>!d||m.clip.end!==undefined).map(m=>[m])});
  }
  return <>
    <div className="qa-line qx-header"><strong className="summary-view"><SummaryView view={p} title={box?'Clip length distribution':d?'Duration by code':'Frequency by code'}/>
      <Help label={box?'Box plot':d?'Coded duration':'Frequency'}>
        {box?'A dot shows one duration or identical durations. The box spans the middle 50%, the line marks the median, and whiskers show the minimum and maximum.':d?'Each range adds its full length, including overlaps. Points have no duration.':'Each code counts once per clip, even across recordings.'}
        {!box&&!heat&&' Percentages show each code’s share of the group total.'}
        {!box&&c.unit!=='total'&&' Totals are divided by '+({task:'included tasks',participant:'distinct participants',minute:'included task minutes'})[c.unit]+'.'}
        {!p.report&&' Select a '+(heat?'cell':box?'row':'bar')+' to compare outcomes and clips.'}
      </Help></strong>
      <span>{grouped?groups.length+(groups.length===1?' group':' groups'):count+(count===1?' mark · ':' marks · ')+sample(groups[0])}<span className="qx-export"> · {box?'Seconds':units[c.unit]}</span></span>
      <div className="qx-tools">
      <Switch values={['Count','Duration']} value={d?'Duration':'Count'} on={v=>update({duration:v==='Duration',frequency:v==='Count'&&box?'Bars':style})}/>
      {mixed&&<Switch values={['Combined','By type']} value={split?'By type':'Combined'} on={v=>update({splitTypes:v==='By type'})}/>}
      {!box&&<select className="qx-control" aria-label="Frequency unit" value={c.unit} onChange={e=>update({unit:e.target.value as Unit})}>{Object.entries(units).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>}
      {(grouped||d)&&<select className="qx-control" aria-label="Frequency chart" value={style} onChange={e=>update({frequency:e.target.value as Settings['frequency']})}><option>Bars</option>{grouped&&<option>Heatmap</option>}{d&&<option>Box plot</option>}</select>}
      <div className="qx-actions">{!!codes.length&&<AddFigure figure="frequency" origins={()=>markOrigins(p.study,rows.flatMap(r=>r.cells.flatMap(x=>x.ms.filter(m=>!d||m.clip.end!==undefined))))} title={(box?'Clip length':d?'Duration':'Frequency')+' by code · '+style} rows={csv} restricted={grouped} note={box?'Median and quartiles in seconds.':(d?'Interval seconds':split?'Direct marks by type':'Direct marks')+' · '+units[c.unit]}/>}
      {save(p,'frequency',csv)}</div>
      </div>
    </div>
    {!codes.length?<p>No intervals in this selection. Switch to Count to include point events.</p>:panels.map(({label,items})=><React.Fragment key={label}>
      {label&&<h4 className="qa-type-heading">{label}</h4>}
      {heat?<div className="qa-scroll"><table className="qa-heat"><thead><tr><th>{p.dimension}</th>{items.map(({code})=><th key={code.id}><Key code={code} all={codes}/></th>)}</tr></thead>
      <tbody>{rows.map(({g,cells},i)=><tr key={i}><th>{g.label}<small>{sample(g)} · {compactDuration(g.minutes*60)}</small></th>{items.map(({index})=>cells[index]).map(x=><td key={x.code.id} style={{background:'rgba(8,122,105,'+x.v/max*.42+')'}}><button aria-label={g.label+' · '+x.code.label+' · '+round(x.v,d)} disabled={!x.v} aria-pressed={p.selected?.key===cellKey(g,x.code)} onClick={()=>inspect(g,x)}>{round(x.v,d)}</button></td>)}</tr>)}</tbody></table></div>:
      <div className="qa-bars qx-bars">{items.map(({code,index:i})=><div key={code.id}>
        {grouped&&<strong><Key code={code} all={codes}/></strong>}
        {rows.map(({g,cells,total},j)=>{
          const x=cells[i],q=x.q;
          return <button key={j} className="qa-bar" data-review-code={grouped?undefined:x.code.label} disabled={!x.v} aria-pressed={p.selected?.key===cellKey(g,x.code)} onClick={()=>inspect(g,x)} title={sample(g)+(box&&q?' · Min / Q1 / median / Q3 / max = '+Object.values(q).map(num).join(' / ')+' s':'')}>
            {grouped?<span>{g.label}</span>:<Key code={code} all={codes}/>}
            <span>{box?q&&<span className="qx-box" style={{color:code.color}}>
              {q.min===q.max?<span className="qx-point" style={{left:100*q.median/max+'%'}}/>:<>
              <i style={{left:100*q.min/max+'%',width:100*(q.max-q.min)/max+'%'}}/>
              <b style={{left:100*q.q1/max+'%',width:100*(q.q3-q.q1)/max+'%'}}/><em style={{left:100*q.median/max+'%'}}/></>}
            </span>:<i style={{background:code.color,width:100*x.v/max+'%'}}/>}</span>
            <b>{box?q?round(q.median,true):'—':round(x.v,d)}{!box&&<small>{total?(100*x.v/total).toFixed(1)+'%':'—'}</small>}</b></button>;
        })}</div>)}</div>}
    </React.Fragment>)}
    {!!intervals.length&&<DurationSummary values={intervals} scope="marks"/>}
    {grouped&&!heat&&<div className="qx-foot">
    {grouped&&!heat&&<details className="qx-method"><summary>Sample size by group</summary><div className="qa-scroll"><table><thead><tr><th>{p.dimension}</th><th>Participants</th><th>Tasks</th><th>Task time</th></tr></thead><tbody>{groups.map((g,i)=><tr key={i}><th>{g.label}</th><td>{g.people}</td><td>{g.rows.length}</td><td>{compactDuration(g.minutes*60)}</td></tr>)}</tbody></table></div></details>}
    </div>}
  </>;
}

function sector(start:number,end:number,r:number,R:number){
  const point=(a:number,rad:number)=>[150+rad*Math.sin(a),150-rad*Math.cos(a)].join(',');
  // Coincident SVG arc endpoints draw nothing. Use two semicircles for a full ring.
  if(end-start>=1-1e-10){
    const circle=(rad:number,sweep:number)=>'M150,'+(150-rad)+'A'+rad+','+rad+' 0 1 '+sweep+' 150,'+(150+rad)+'A'+rad+','+rad+' 0 1 '+sweep+' 150,'+(150-rad)+'Z';
    return circle(R,1)+(r?circle(r,0):'');
  }
  const a=start*Math.PI*2,b=end*Math.PI*2,flag=b-a>Math.PI?1:0;
  return 'M'+point(a,R)+'A'+R+','+R+' 0 '+flag+' 1 '+point(b,R)+(r?'L'+point(b,r)+'A'+r+','+r+' 0 '+flag+' 0 '+point(a,r):'L150,150')+'Z';
}
function layers(root:Tree){
  const items:{n:Tree;depth:number;start:number;end:number;path:string;ids:string[]}[]=[];
  function add(t:Tree,start:number,prefix:string,ids:string[]){
    for(const n of t.children.values()){
      const end=start+n.value/root.value,path=n.kind==='direct'?prefix:[prefix,n.name].filter(Boolean).join(' › '),next=[...ids,n.id];
      items.push({n,depth:ids.length,start,end,path,ids:next});
      add(n,start,path,next);start=end;
    }
  }
  add(root,0,'',[]);return items;
}
function Shares(p:View){
  const {config:c,update,groups,study,show,by}=p;
  const [highlight,setHighlight]=useState('');
  const scope=p.scope!;
  const d=c.duration;
  const trees=groups.map(g=>hierarchy(study,g.marks,scope,'codebook',d));
  const nested=trees.some(root=>[...root.children.values()].some(n=>n.children.size));
  const style=c.share==='Sunburst'&&!nested?'Pie':c.share;
  const sun=style==='Sunburst',stack=style==='Stacked';
  const flat=!sun;
  const roots=nested&&flat?groups.map(g=>hierarchy(study,g.marks,scope,'code',d)):trees;
  const present=new Set(roots.flatMap(root=>[...root.children.keys()]));
  const codes=study.codes.filter(code=>present.has(code.id));
  const {visible,crumbs}=focusBranches(roots,flat?[]:c.branch);
  const ids=crumbs.map(n=>n.id),trail=crumbs.map(n=>n.name).join(' › ');
  const context=[scope.book,trail].filter(Boolean).join(' › ');
  const full=(path:string)=>path?context+' › '+path:context;
  const description=(n:Tree,path:string)=>full(path)+(n.kind==='direct'?' · Applied to '+n.name+' itself, excluding subcodes':'');
  const rings=groups.map((g,i)=>{
    const root=visible[i];
    const arcs=root?layers(root).filter(a=>sun||a.depth===0):[];
    if(stack){
      const byId=new Map(arcs.map(a=>[a.n.id,a]));
      return {g,root,arcs:codes.flatMap(c=>byId.get(c.id)??[]),total:roots[i].value};
    }
    return {g,root,arcs,total:roots[i].value};
  });
  const scopedHighlight=highlight&&rings.some(r=>r.arcs.some(a=>a.n.id===highlight))?highlight:'';
  const peak=Math.max(0,...rings.map(r=>r.total));
  const levels=rings.reduce((max,r)=>r.arcs.reduce((n,a)=>Math.max(n,a.depth+1),max),1);
  const step=103/levels;
  const width=(name:string)=>Array.from(name).reduce((w,ch)=>w+(ch.charCodeAt(0)>255?11:6.3),0);
  const label=(a:ReturnType<typeof layers>[number])=>{
    const radius=42+(a.depth+.5)*step,angle=a.end-a.start>=1-1e-10?0:(a.start+a.end)*Math.PI;
    const fits=(w:number,h:number)=>step>=2*h+2&&w+6<=2*Math.PI*(radius-h)*(a.end-a.start)&&Math.hypot(w/2,radius+h)<=radius+step/2-1;
    const text=a.n.kind==='direct'?pct(a.end-a.start):a.n.name;
    let lines=[text];
    if(!fits(width(text),6)){
      const words=text.split(' ');
      if(words.length<2)return null;
      const split=Math.ceil(words.length/2);
      lines=[words.slice(0,split).join(' '),words.slice(split).join(' ')];
      if(!lines.every(line=>fits(width(line),11)))return null;
    }
    const rotation=angle*180/Math.PI+(Math.cos(angle)<0?180:0);
    const light=/^#[a-f0-9]{6}$/i.test(a.n.color)&&[.299,.587,.114].reduce((v,k,i)=>v+k*parseInt(a.n.color.slice(1+i*2,3+i*2),16),0)>151;
    return <text key={JSON.stringify(a.ids)} transform={'translate('+(150+radius*Math.sin(angle))+' '+(150-radius*Math.cos(angle))+') rotate('+rotation+')'}
      textAnchor="middle" y="3.5" fontSize="10" fontWeight="600" pointerEvents="none" aria-hidden="true"
      fill={light||a.n.kind==='direct'?'#122931':'white'}>{lines.map((line,i)=><tspan key={i} x="0" dy={i?11:lines.length>1?-5.5:0}>{line}</tspan>)}</text>;
  };
  const csv=rings.flatMap(({g,arcs,root,total})=>arcs.map(({n,depth,path})=>({group:g.label,participants:g.people,tasks:g.rows.length,
    chart:style,codebook:scope.book,breakdown:flat?'Direct codes':'Hierarchy',branch:trail||scope.name,path:full(path),level:ids.length+depth+1,
    scope_of_value:n.children.size?'Includes descendants':'Direct',unit:d?'Seconds':'Marks',value:n.value,group_total:total,
    branch_total:root!.value,share_percent:n.value*100/root!.value})));
  const inspect=(g:Section,n:Tree,path:string)=>show({link:n.children.size?undefined:{code:n.marks[0]?.code.id},title:g.label+' · '+path,items:n.marks.map(m=>[m])});
  const select=(g:Section,a:ReturnType<typeof layers>[number])=>{
    setHighlight('');
    if(!flat&&a.n.children.size)update({branch:[...ids,...a.ids]});
    else inspect(g,a.n,full(a.path));
  };
  return <>
    <div className="qa-line qx-header"><strong className="summary-view"><SummaryView view={p} title={d?'Share of coded duration':'Share of marks'}/>
      <Help label="Code shares">
        {ids.length?'Shares use the current branch. ':by!=='overall'?'Shares use each group’s total. ':'Shares use the codebook total. '}
        {sun?'Read from the center out. Lighter segments show marks applied to the parent itself, excluding subcodes. Select a parent to zoom in. ':'Each mark belongs to its directly assigned code. '}
        {stack&&'Totals use one scale across groups. Percentages fill each bar. '}
        {d&&'Overlapping ranges count separately. '}
        {!p.report&&'Select a code to compare outcomes and clips.'}
      </Help></strong>
      <span>{by==='overall'?sample(groups[0]):groups.length+' '+(groups.length===1?'group':'groups')}<span className="qx-export"> · {style} · {d?'Duration':'Count'} · {context}{flat?' · Direct codes':''}</span></span>
      <div className="qx-tools">
      <Switch values={['Count','Duration']} value={d?'Duration':'Count'} on={v=>update({duration:v==='Duration'})}/>
      <Switch values={nested?['Pie','Sunburst','Stacked']:['Pie','Stacked']} value={style} on={v=>update({share:v,branch:[]})}/>
      {stack&&<Switch values={['Total','100%']} value={c.stackTotals?'Total':'100%'} on={v=>update({stackTotals:v==='Total'})}/>}
      <div className="qx-actions"><AddFigure figure="share" origins={()=>markOrigins(study,rings.flatMap(r=>r.root?.marks??[]))} title={style+' · '+(d?'Duration':'Count')} rows={csv} disabled={!csv.length} restricted={by!=='overall'} note={context+(flat?' · Direct codes':' · Includes subcodes')+(stack?(c.stackTotals?' · Total':' · 100%'):'')}/>
      {save(p,'shares',csv)}</div>
      </div>
    </div>
    {sun&&<nav aria-label="Codebook path" className="qx-trail qx-control">
      {[scope.name,...crumbs.map(n=>n.name)].map((name,i)=><React.Fragment key={i}>
        {i>0&&<ChevronRight size={14}/>}
        {i===ids.length?<b aria-current="location">{name}</b>:<button onClick={()=>update({branch:ids.slice(0,i)})}>{name}</button>}
      </React.Fragment>)}
      <span className="qx-ring-hint">Inner rings include subcodes</span>
    </nav>}
    {stack&&<div className="qa-key qx-legend">{codes.map(code=><Key key={code.id} code={code} all={codes}/>)}</div>}
    <div className={stack?'qx-stacks':'qx-rings'+(rings.length===1?' solo':'')}>{rings.map(({g,root,arcs,total},i)=><div key={i} className="qx-card">
      {(stack||by!=='overall')&&<div className="qx-heading"><b>{g.label}</b> <small>{sample(g)} · {round(total,d)}{d?'':' marks'}{ids.length?' overall':''}</small></div>}
      {!root?.value?<p>{d?'No intervals':'No marks'}{ids.length?' in this branch':''}</p>:stack?<div className="qx-stack" style={{width:(c.stackTotals?root.value/peak*100:100)+'%'}}>{arcs.map(({n,path})=>{
        const f=n.value/root.value,title=g.label+' · '+full(path)+' · '+pct(f)+' · '+round(n.value,d)+(d?'':' marks');
        return <button key={n.id} onClick={()=>inspect(g,n,full(path))} style={{background:n.color,width:100*f+'%'}} aria-label={title} title={title}>{(c.stackTotals?n.value/peak:f)>.075&&<span>{c.stackTotals?round(n.value,d):pct(f)}</span>}</button>;
      })}</div>:<div className="qx-ring">
        <svg viewBox="0 0 300 300" role="img" aria-label={g.label+' · '+style+' · '+context}>
          {arcs.map((a,j)=>{
            const {n,start,end,depth,path}=a;
            const text=description(n,path)+' · '+round(n.value,d)+(d?'':n.value===1?' mark':' marks')+' · '+pct(n.value/root.value)+(n.children.size?' incl. subcodes · Zoom in':' · View outcomes & clips');
            return <path key={j} data-dim={!!scopedHighlight&&scopedHighlight!==n.id} onMouseEnter={()=>setHighlight(n.id)} onMouseLeave={()=>setHighlight('')} d={sector(start,end,sun?42+depth*step:0,sun?42+(depth+1)*step:145)} fill={n.color} fillOpacity={n.kind==='direct' ? .55 : 1} stroke="white" strokeWidth="1.5" onClick={()=>select(g,a)}><title>{text}</title></path>;
          })}
          {sun&&rings.length===1&&arcs.map(label)}
          {!sun&&arcs.map(({n,start,end},j)=>{
            const fraction=end-start,angle=(start+end)*Math.PI;
            if(fraction<.085)return null;
            const radius=arcs.length===1?0:fraction>.35?68:94;
            const x=150+radius*Math.sin(angle),y=150-radius*Math.cos(angle);
            const room=Math.min(145-radius,radius*Math.sin(Math.PI*Math.min(.5,fraction))||140);
            const named=rings.length===1&&Math.hypot(width(n.name)/2,14)<room-3;
            return <text key={j} x={x} y={y+(named?-3:4)} textAnchor="middle"
              fontSize="12" fontWeight="650" fill="white" stroke="#15282e80" strokeWidth="2" paintOrder="stroke" pointerEvents="none" aria-hidden="true">
              {named&&<tspan x={x} fontSize="11">{n.name}</tspan>}<tspan x={x} dy={named?15:0}>{pct(fraction)}</tspan>
            </text>;
          })}
          {sun&&<g className={ids.length?'qx-back':''} onClick={()=>ids.length&&update({branch:ids.slice(0,-1)})}>
            <circle cx="150" cy="150" r="41" fill="white"/>
            <text x="150" y="149" textAnchor="middle" fontSize="16" fontWeight="600">{num(root.value)}</text>
            <text x="150" y="163" textAnchor="middle" fontSize="11">{d?'seconds':root.value===1?'mark':'marks'}</text>
            {!!ids.length&&<text className="qx-control" x="150" y="178" textAnchor="middle" fontSize="10">↑ Back</text>}
          </g>}
        </svg>
        <div className="qx-tree">
          <div className="qx-pie-total"><span>{sun?'Code hierarchy':'By code'}</span><span>{round(root.value,d)}{d?'':root.value===1?' mark':' marks'}</span></div>
          {(sun?arcs:[...arcs].sort((a,b)=>b.n.value-a.n.value)).map((a,j)=>{
          const {n,path,depth}=a,branch=!!n.children.size;
          return <button key={j} aria-label={n.kind==='direct'?description(n,path)+' · '+round(n.value,d)+' · '+pct(n.value/root.value):undefined} data-highlight={highlight===n.id} onFocus={()=>setHighlight(n.id)} onBlur={()=>setHighlight('')}
            onMouseEnter={()=>setHighlight(n.id)} onMouseLeave={()=>setHighlight('')} data-review-code={by==='overall'&&!branch?n.marks[0]?.code.label:undefined} title={(branch?'Explore ':'See evidence for ')+description(n,path)} style={{paddingLeft:6+depth*15,fontWeight:branch?600:400}} onClick={()=>select(g,a)}>
            <span className="qa-name"><i style={{background:n.color,opacity:n.kind==='direct' ? .55 : 1}}/>{n.kind==='direct'&&depth?'This code only':n.name}</span>
            {branch?<span className="qx-zoom qx-control">Zoom in <ChevronRight size={13}/></span>:<span className="ql-share"><span>{round(n.value,d)}{!d&&(n.value===1?' mark':' marks')}</span><i><i style={{background:n.color,width:(n.value/root.value*100)+'%'}}/></i><b>{pct(n.value/root.value)}</b></span>}</button>;
        })}
          {!!ids.length&&<button className="qx-control qx-evidence" onClick={()=>inspect(g,root,context)}>View all evidence in this branch</button>}
        </div>
      </div>}
    </div>)}</div>
  </>;
}

type Matrix=ReturnType<typeof transitions>;
function Flow({result,codes,inspect,peak}:{peak:number;result:Matrix;codes:Code[];inspect:(a:Code,b:Code)=>void}){
  const pairs=codes.flatMap(a=>codes.map(b=>({a,b,...cell(result,a.id,b.id)})).filter(x=>x.count));
  const left=codes.filter(c=>pairs.some(x=>x.a===c)),right=codes.filter(c=>pairs.some(x=>x.b===c));
  const height=Math.max(190,codes.length*39),pad=19;
  const scale=(height-pad*codes.length)/peak;
  function bars(list:Code[],side:'a'|'b'){
    let top=30+(height-pad*list.length-scale*result.total)/2;
    return list.map(code=>{
      const value=pairs.reduce((s,p)=>s+(p[side]===code?p.count:0),0),h=value*scale;
      const rect={code,value,y:top,h,next:top};top+=h+pad;return rect;
    });
  }
  const aBars=bars(left,'a'),bBars=bars(right,'b');
  return <svg className="qx-flow" viewBox={'0 0 610 '+(height+42)} aria-label="Flow from earlier to next code">
    <text x="144" y="16" textAnchor="end">From</text><text x="466" y="16">Next</text>
    {pairs.map(({a,b,count,probability},i)=>{
      const l=aBars.find(x=>x.code===a)!,r=bBars.find(x=>x.code===b)!,y=l.next,z=r.next,h=scale*count;
      l.next+=h;r.next+=h;
      const title=a.label+' → '+b.label+' · '+count+' · '+pct(probability!);
      return <path key={i} d={`M158 ${y} C300 ${y} 310 ${z} 452 ${z} v${h} C310 ${z+h} 300 ${y+h} 158 ${y+h}Z`} fill={a.color} fillOpacity=".52" role="button" tabIndex={0} aria-label={title} onClick={()=>inspect(a,b)} onKeyDown={e=>{if(e.key==='Enter')inspect(a,b)}}><title>{title}</title></path>;
    })}
    {[aBars,bBars].map((bars,i)=>bars.map(({code,y,h,value})=><g key={i+code.id}>
      <rect x={i?452:150} y={y} width="8" height={h} rx="2" fill={code.color}/>
      <text x={i?466:144} y={y+h/2+4} textAnchor={i?'start':'end'}>{code.label.length>16?code.label.slice(0,15)+'…':code.label} · {value}<title>{code.label}</title></text>
    </g>))}
  </svg>;
}

function TransitionView(p:View){
  const {config:c,groups,update,show}=p;
  const stream=p.scope?.name??streamKey(p.codes[0]);
  const codes=p.codes;
  // A hidden code between two visible ones still breaks their adjacency.
  const source=p.sequence;
  const full=source&&sections(p.rows,entries(source).filter(m=>!m.code.deletedAt&&
    (!m.code.archived&&!m.code.variantOf||codes.some(c=>c.id===m.code.id))&&streamKey(m.code)===(p.scope?.key??stream)),p.by,p.study);
  const all=groups.map((g,i)=>({g,t:transitions(full?.[i].marks??g.marks,full?new Set(g.marks.map(m=>m.code.id)):undefined)}));
  const valid=all.filter(x=>x.t.total);
  const style=c.transition==='Difference'&&valid.length<2?'Probability':c.transition;
  const diff=style==='Difference',flow=style==='Flow',prob=style==='Probability';
  const first=valid.find(x=>x.g.key===c.left)??valid[0];
  const second=valid.find(x=>x!==first&&x.g.key===c.right)??valid.find(x=>x!==first);
  const displayed=diff?[first,second!]:all;
  const max=Math.max(1,...displayed.flatMap(x=>[...x.t.matrix.values()].map(row=>Math.max(...row.values()))));
  const total=displayed.reduce((n,x)=>n+x.t.total,0);
  const skip=displayed.reduce((n,x)=>n+x.t.skipped,0);
  const pairKey=(a:Code,b:Code,g:Section)=>JSON.stringify([g.key,a.id,b.id]);
  function inspect(a:Code,b:Code,sets:typeof all){
    const items=sets.flatMap(({t})=>t.edges.filter(e=>e.from[0].code.id===a.id&&e.to[0].code.id===b.id).map(e=>[...e.from,...e.to]));
    show({link:{code:a.id,from:a.id,to:b.id},key:pairKey(a,b,sets[0].g),title:sets.map(x=>x.g.label).join(' / ')+' · '+a.label+' → '+b.label,items});
  }
  function change(a:Code,b:Code){
    if(!diff)return null;
    const l=cell(first.t,a.id,b.id).probability,r=cell(second!.t,a.id,b.id).probability;
    return l===null||r===null?null:100*(l-r);
  }
  const csv=displayed.flatMap(({g,t})=>codes.flatMap(a=>codes.map(b=>{
    const x=cell(t,a.id,b.id);
    return {group:g.label,participants:g.people,tasks:g.rows.length,codebook:stream,from:a.label,to:b.label,count:x.count,outgoing:x.out,probability:x.probability,excluded_pairs:t.skipped,
      ...(diff?{difference:first.g.label+' minus '+second!.g.label,percentage_points:change(a,b)}:{})};
  })));
  return <>
    <div className="qa-line qx-header"><strong>Code transitions
      <Help label="Code transitions">
        {diff?'Subtract the second group’s probability from the first, in percentage points. ':flow?'Wider bands mean more transitions. All groups use the same scale. ':prob?'Each row shows the probability of the next code. A dash means no outgoing transitions. ':'Rows show the first code and columns show the next. '}
        Adjacent starts count within a task, including repeats. Pairs touching simultaneous starts of different codes are skipped.
        {p.by!=='overall'&&valid.length<2&&' Difference needs two groups with transitions.'}
        {!p.report&&' Select a '+(flow?'band':'cell')+' to compare paired clips and outcomes.'}
      </Help></strong><span><span className="qx-export">{stream} · {style} · </span>{p.by==='overall'&&sample(groups[0])+' · '}{total} {total===1?'transition':'transitions'}{p.by==='tag'?' across tag groups':''}{skip?' · '+skip+' excluded':''}</span>
      <div className="qx-tools">
      <Switch values={valid.length>=2?['Count','Probability','Flow','Difference']:['Count','Probability','Flow']} value={style} on={v=>update({transition:v})}/>
      <div className="qx-actions"><AddFigure figure="transitions" origins={()=>markOrigins(p.study,displayed.flatMap(({t})=>t.edges.flatMap(e=>[...e.from,...e.to].map(m=>({...m,pair:e.from[0].code.label+' → '+e.to[0].code.label})))))} title={'Transitions · '+style} restricted={p.by!=='overall'} rows={csv} disabled={!total} note={'Adjacent starts within each task and codebook. Pairs touching simultaneous starts of different codes are excluded.'}/>
      {save(p,'transitions',csv)}</div>
      </div>
    </div>
    {diff&&<div className="qa-key qx-delta"><b>{first.g.label} − {second!.g.label} (pp)</b><span><i style={{background:"#128473"}}/>Higher</span><span><i style={{background:"#da8325"}}/>Lower</span>
      {[first,second!].map((v,i)=><select className="qx-control" key={i} aria-label={i?'Subtract group':'First group'} value={v.g.key} onChange={e=>{
        const other=i?first:second!,label=e.target.value;
        const next=other.g.key===label?v.g.key:other.g.key;
        update(i?{right:label,left:next}:{left:label,right:next});
      }}>{valid.map(({g})=><option key={g.key} value={g.key}>{g.label}</option>)}</select>)}</div>}
    <div className="qx-panels ql-transitions">{(diff?[first]:all).map(({g,t},i)=><div className="qx-card" key={i}>
      {p.by!=='overall'&&<div className="qx-heading"><b>{diff?'Difference (pp)':g.label}</b><small>{diff?displayed.map(x=>x.g.label+' · '+x.t.total+' transitions').join(' / '):sample(g)+' · '+t.total+' transitions'}</small></div>}
      {!diff&&t.total>0&&<div className="ql-pairs" aria-label="Most frequent transitions"><span>Most frequent</span>
        {[...t.matrix].flatMap(([id,row])=>[...row].map(([next,count])=>({a:codes.find(c=>c.id===id)!,b:codes.find(c=>c.id===next)!,count,out:[...row.values()].reduce((s,v)=>s+v,0)})))
          .sort((a,b)=>b.count-a.count).slice(0,3).map(({a,b,count,out})=>
          <button key={JSON.stringify([a.id,b.id])} aria-pressed={p.selected?.key===pairKey(a,b,g)} onClick={()=>inspect(a,b,[{g,t}])}><Key code={a} all={codes}/> → <Key code={b} all={codes}/><b>{count}×{prob&&" · "+pct(count/out)}</b></button>)}
      </div>}
      {!t.total?<p>No transitions. Transitions need consecutive marks with distinct start times in the same task.</p>:flow?<Flow result={t} peak={Math.max(...valid.map(v=>v.t.total))} codes={codes} inspect={(a,b)=>inspect(a,b,[{g,t}])}/>:<div className="qa-scroll"><table className="qa-heat" style={{minWidth:Math.max(315,codes.length*85+125)}}>
        <thead><tr><th>From ↓ · Next →</th>{codes.map(a=><th key={a.id}>{a.label}</th>)}</tr></thead>
        <tbody>{codes.map(a=><tr key={a.id}><th><Key code={a} all={codes}/></th>{codes.map(b=>{
          const x=cell(t,a.id,b.id),delta=change(a,b);
          const text=diff?delta===null?'—':(delta>0?'+':'')+(+delta.toFixed(1)):prob?x.probability===null?'—':pct(x.probability):x.count||'–';
          const intensity=diff?Math.abs(delta??0)/100:prob?x.probability??0:x.count/max;
          const tip=a.label+' → '+b.label+' · '+(diff?displayed:[{g,t}]).map(v=>{const y=cell(v.t,a.id,b.id);return v.g.label+' '+(y.out?y.count+' / '+y.out:'no outgoing transitions')}).join(' · ');
          return <td key={b.id} style={{background:'rgba('+(delta!==null&&delta<0?'218,131,37':'8,122,105')+','+intensity*.46+')'}}>
            <button data-review-pair={p.by==='overall'?a.label+' → '+b.label:undefined} title={tip} aria-label={tip} aria-pressed={p.selected?.key===pairKey(a,b,g)} disabled={diff?delta===null||!displayed.some(v=>cell(v.t,a.id,b.id).count):!x.count} onClick={()=>inspect(a,b,diff?displayed:[{g,t}])}>{text}</button></td>;
        })}</tr>)}</tbody>
      </table></div>}
    </div>)}</div>
  </>;
}

import {useSetting,ReportRuntime} from './LiveReport';
import React,{useMemo,useState} from 'react';
import {entries} from './clipRelations';
import {descendantIds} from './analysisData';
import {sections} from './comparison';
import {type Row,type Study,participantLabel,uid} from './model';
import {correlation} from './statistics';
import {avg,cutTree,featureTable,groupAverages,hierarchyTree,profiles,type Feature,type Behavior,type Branch,type Profile} from './exploration';
import {Export,Heat,HeatTable,Options,fmt,useDrill,usedCodes,type Scope} from './ExploreViews';
import {AnalysisPicker} from './AnalysisPicker';
import Help from './Help';
import {validClusterSets,type ClusterSet,type GroupDestination} from './clusterGroups';
import {Users} from 'lucide-react';

type Apply={onApply:(set:ClusterSet,destination:GroupDestination)=>void;source:string};
export type ClusterSetup={metric:Behavior;codes?:string[];measures?:string[];count:number};
type Props=Scope&Apply&{initialCodes?:string[];setup?:ClusterSetup;remember:(setup:ClusterSetup)=>void;sequence:Study;matrix:boolean;extras:string[];extraLabels?:Record<string,string>};
type Data=Scope&Apply&{count:number;changeCount:(n:number)=>void;records:Row[];features:Feature[];numeric:Feature[];behavior:Behavior;byCode:boolean;label:string;settings:React.ReactNode};
const palette=['#087e70','#8651b0','#1763ac','#bd541d','#986c04','#ba456d','#535aaa','#487438'];
const people=(n:number)=>n+(n===1?' participant':' participants');
const ramp=(a:string,b:string)=><span className="ex-ramp">{a}<i/>{b}</span>;

export function ExploreStats(p:Props){
  const [target,setTarget]=useSetting('explore.target','Participants'),[metric,set]=useSetting<Behavior>('explore.metric',p.setup?.metric??'Count'),[selected,select]=useSetting<string[]>('explore.selected',p.matrix?[...p.setup?.codes?.map(id=>JSON.stringify(['Count',id]))??[],...p.setup?.measures??[]]:[]);
  const [count,changeCount]=useSetting('explore.count',p.setup?.count??2);
  const used=useMemo(()=>usedCodes(p.study),[p.study]);
  const byCode=!p.matrix&&!!used.length&&target==='Codes',behavior=byCode&&(metric==='Transitions'||metric==='Combined')?'Presence':metric;
  const [group,pick]=useSetting('explore.group','');
  const groups=useMemo(()=>sections(p.rows,[],p.by,p.study),[p.rows,p.by,p.study]);
  const g=groups.find(g=>g.key===group)??groups[0];
  const eligibleCodes=useMemo(()=>p.study.codes.filter(c=>!c.archived&&used.some(u=>descendantIds(p.study,c.id).has(u.id))),[p.study,used]);
  const allCodes=useMemo(()=>behavior==='Duration'?eligibleCodes.filter(c=>c.kind!=='point'):eligibleCodes,[eligibleCodes,behavior]);
  const [codeIds,changeCodes]=useSetting<string[]|undefined>('explore.codeIds',p.initialCodes??p.setup?.codes??used.map(c=>c.id));
  const codes=useMemo(()=>p.matrix||codeIds===undefined?allCodes:allCodes.filter(c=>codeIds.includes(c.id)),[allCodes,codeIds,p.matrix]);
  const [measures,setMeasures]=useSetting<string[]|undefined>('explore.measures',p.setup?.measures);
  const codeKeys=codes.map(c=>'code:'+c.id);

  const {fields,records}=useMemo(()=>{const table=featureTable(p.study,g?.rows??[],codes,behavior,p.sequence);return {...table,records:table.records.map(r=>r.coding_included===false?{...r,...Object.fromEntries(table.fields.map(f=>[f.id,null]))}:r)}},[p.study,g,codes,behavior,p.sequence]);
  const numeric=useMemo<Feature[]>(()=>[...(p.study.observations.length?[{id:'observed_seconds',label:'Task time (s)',codes:[]},{id:'mark_count',label:'All coded marks',codes:[]},{id:'duration_seconds',label:'Coded coverage (s)',codes:[]}]:[]),
    ...p.extras.map(id=>({id,label:p.extraLabels?.[id]??id.slice(9),codes:[]}))].filter(f=>(g?.rows??[]).some(r=>Number.isFinite(r[f.id]))),[p.study.observations.length,p.extras,p.extraLabels,g]);
  const options=useMemo(()=>p.matrix?[...fields,...numeric]:numeric,[p.matrix,fields,numeric]);
  const chosen=useMemo(()=>p.matrix?options.filter(f=>selected.includes(f.id)):numeric.filter(f=>measures?measures.includes(f.id):!used.length),[p.matrix,options,selected,numeric,measures,used.length]);
  const variables=[...allCodes.map(c=>({id:'code:'+c.id,label:c.label,section:'Codes'})),
    ...byCode?[]:numeric.map(f=>({id:f.id,label:f.label,section:'Quantitative measures'}))];
  const variableIds=[...codeKeys,...byCode?[]:chosen.map(f=>f.id)];
  const counts=[codes.length&&codes.length+(codes.length===1?' code':' codes'),!byCode&&chosen.length&&chosen.length+(chosen.length===1?' measure':' measures')].filter(Boolean).join(' + ');

  const features=useMemo(()=>p.matrix?(chosen.length?chosen:options):byCode?fields:[...fields,...chosen],[p.matrix,byCode,fields,chosen,options]);
  const label=[codes.length?behavior:'Measures',p.by!=='overall'&&g?.label].filter(Boolean).join(' · ');

  const key=JSON.stringify([target,behavior,g?.key,byCode?records.map(r=>r.participant):null]);
  const settings=<div className="ex-settings qx-control">
      {!p.matrix&&!!used.length&&<Options label="Cluster" items={['Participants','Codes']} value={target} on={t=>{setTarget(t);if(t==='Participants'&&metric==='Presence')set('Count')}}/>}
      {used.length>0&&<select aria-label="Coding measure" value={behavior} onChange={e=>{const next=e.target.value as Behavior;if(p.matrix)select(selected.map(id=>{try{const key=JSON.parse(id);return Array.isArray(key)&&['Count','Duration','Presence'].includes(key[0])?JSON.stringify([next,...key.slice(1)]):id}catch{return id}}));set(next)}}>
        <option value="Count">Code frequency</option><option value="Duration" disabled={!used.some(c=>c.kind!=='point')}>Code duration (s)</option>
        {byCode?<option value="Presence">Task presence</option>:<option value="Transitions">Transition counts</option>}
        {!byCode&&<option value="Combined">Frequency, time &amp; transitions</option>}
      </select>}
      {!p.matrix&&<AnalysisPicker multiple label="Clustering variables" prefix="Use" all="Variables"
        options={variables} value={variableIds} summary={counts||'Choose variables'}
        resetSelection={()=>{changeCodes(used.map(c=>c.id));setMeasures(undefined)}}
        selectionHeader={allCodes.length?<button type="button" className="qv-text-button" onClick={()=>changeCodes(codes.length===allCodes.length?[]:undefined)}>{codes.length===allCodes.length?'Clear codes':'All codes'}</button>:undefined}
        change={values=>{
          changeCodes(values.filter(id=>id.startsWith('code:')).map(id=>id.slice(5)));
          if(!byCode)setMeasures(values.filter(id=>!id.startsWith('code:')));
        }}/>}
      {p.matrix&&!!options.length&&<AnalysisPicker multiple label="Measures" options={options}
        all="All measures" summary={chosen.length>1?chosen.length+' measures':undefined}
        value={chosen.map(x=>x.id)} change={select}/>}
      {p.by!=='overall'&&g&&<select aria-label="Analysis group" value={g.key} onChange={e=>pick(e.target.value)}>{groups.map(x=><option key={x.key} value={x.key}>{x.label}</option>)}</select>}
    </div>;
  const replay=React.useContext(ReportRuntime)?.replay;
  const referenced=p.matrix?selected:measures??[];
  if(replay&&(group&&g?.key!==group||referenced.some(id=>!options.some(f=>f.id===id))||
      !p.matrix&&codeIds?.some(id=>!allCodes.some(c=>c.id===id))))return null;
  const props={...p,count,changeCount,onApply:(snapshot:ClusterSet,destination:GroupDestination)=>{
    p.remember({metric,codes:codeIds,measures,count});
    p.onApply(snapshot,destination);
  },rows:g?.rows??[],records,features,numeric,byCode,behavior,label,settings};
  return <div className="ex-work">
    {!records.length?<div className="qa-empty">No eligible rows. Broaden the filters or include coding in progress.</div>:
      p.matrix?<Matrix key={key} {...props}/>:<Clusters key={key} {...props}/>}
  </div>;
}

type Point={x:number;y:number;label:string;color?:string;on?:()=>void};
function Scatter({points,x,y}:{points:Point[];x:string;y:string}){
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const lo=Math.min(...xs),hi=Math.max(...xs),bottom=Math.min(...ys),top=Math.max(...ys);
  const at=(v:number,min:number,max:number)=>max===min?50:4+92*(v-min)/(max-min);
  const stacks=new Map<string,Point[]>();
  for(const p of points){
    const key=JSON.stringify([p.x,p.y]);
    if(!stacks.has(key))stacks.set(key,[]);
    stacks.get(key)!.push(p);
  }
  return <div className="ex-scatter"><b>{y}</b><div className="ex-plot">
    <span className="ex-top">{fmt(top)}</span><span className="ex-bottom">{fmt(bottom)}</span>
    {[...stacks.values()].map((list,j)=>{
      const {x:a,y:b}=list[0];
      return <div className="ex-dots" key={j} style={{left:at(a,lo,hi)+'%',bottom:at(b,bottom,top)+'%'}}>{list.map((p,i)=>{
        const title=p.label+' · '+x+' '+fmt(a)+' · '+y+' '+fmt(b);
        return <button key={i} type="button" disabled={!p.on} onClick={p.on} title={title} aria-label={title} style={{background:p.color||palette[0]}}/>;
      })}</div>;
    })}
  </div><div className="ex-axis"><span>{fmt(lo)}</span><b>{x}</b><span>{fmt(hi)}</span></div></div>;
}
function matched(p:Data,rows:Row[],codeIds?:string[]){
  const taskIds=[...new Set(rows.flatMap(r=>r.observation_id?[String(r.observation_id)]:[]))];
  const ids=new Set(taskIds);
  const items=entries(p.study).filter(m=>ids.has(m.clip.observationId)&&(!codeIds?.length||codeIds.includes(m.code.id))).map(m=>[m]);
  return {items,taskIds,rows,fields:Object.fromEntries(p.features.map(f=>[f.id,f.label]))};
}
function Matrix(p:Data){
  const {features:f,records}=p;
  const [pair,set]=useSetting<string[]>('explore.pair',[]);
  const drill=useDrill(p,JSON.stringify([pair,f.map(m=>m.id)]));
  const note=(records.some(r=>r.observation_id)?'Pearson r compares participant means from tasks with both values.':'Pearson r compares paired participant values.')+' Each pair can have a different sample. A dash means fewer than three people or no variation. Select a cell to inspect points. Exploratory associations do not establish causation.';
  const table=useMemo(()=>{
    if(f.length>32)return [];
    return f.map((x,i)=>f.map((y,j)=>j>i?correlation(records,x.id,y.id):null));
  },[records,f]);
  if(f.length>32||f.length<2)return <section><div className="ex-line">{p.settings}</div><div className="qa-empty">Select 2–32 measures to compare. You can also link scores in Data.</div></section>;
  const csv=table.flatMap((r,i)=>r.flatMap((c,j)=>c?[{Scope:p.label,X:f[i].label,Y:f[j].label,Participants:c.n,r:c.estimate?.r??null,Missing_rows:c.missing}]:[]));
  const [a,b]=pair.map(id=>f.findIndex(v=>v.id===id)),result=table[a]?.[b];
  const label=f.map(x=>x.label);
  const title='Correlation matrix · '+p.label;
  const tasks=result?records.filter(r=>Number.isFinite(r[f[a].id])&&Number.isFinite(r[f[b].id])):[];
  return <section>
    <div className="ex-line">{p.settings}<Help label="Correlation matrix">{note}</Help>{ramp('−1','+1')}
      <Export title={title} rows={csv} note={note} study={p.study} source={records} marks={matched(p,records).items.flat()}/></div>
    {!csv.some(r=>r.r!=null)&&<div className="ex-message" role="status">No estimates. Each pair needs three people with both measures and variation in each.</div>}
    <HeatTable columns={label} labels={label} caption="Pearson r" cell={(i,j)=>{
      if(i===j)return '—';
      const x=Math.min(i,j),y=Math.max(i,j),c=table[x][y]!,r=c.estimate?.r;
      const hint=label[i]+' × '+label[j]+' · '+people(c.n)+' · '+(c.reason??'r = '+fmt(r!));
      return <Heat scale={r??0} text={r==null?'—':fmt(r)} hint={hint} on={()=>set([f[x].id,f[y].id])}/>;
    }}/>
    {result&&<div className="ex-focus qx-detail"><div className="ex-line">
      <strong>{label[a]} × {label[b]}</strong>{people(result.n)}{result.estimate&&<b>r = {fmt(result.estimate.r)}</b>}
      {tasks.some(r=>r.observation_id)&&<button className="qv-button" onClick={()=>drill.show({title:label[a]+' × '+label[b],...matched(p,tasks)})}>View tasks</button>}
      <button className="qv-text-button" onClick={()=>set([])}>Close</button></div>
      {result.reason||<Scatter x={label[a]} y={label[b]} points={result.points.map(t=>({...t,label:participantLabel(p.study,t.id),on:tasks.some(r=>r.observation_id)?()=>drill.show({title:participantLabel(p.study,t.id),...matched(p,tasks.filter(r=>r.participant===t.id))}):undefined}))}/>}
    </div>}{result&&drill.detail}
  </section>;
}

function Tree({root,groups,samples,columns,z,open}:{root:Branch;groups:Branch[];samples:Profile[];columns:Feature[];z:number[][];open:(b:Branch)=>void}){
  const y=new Map(root.leaves.map((i,j)=>[i,j*36+18]));
  const lines:React.ReactNode[]=[];
  const color=(i:number)=>palette[groups.findIndex(g=>g.leaves.includes(i))];
  function draw(branch:Branch):[number,number]{
    if(!branch.children)return [150,y.get(branch.id)!];
    const [[x1,y1],[x2,y2]]=branch.children.map(draw);
    const x=6+138*(1-branch.height/root.height);
    const path='M'+x1+','+y1+'H'+x+'V'+y2+'H'+x2;
    const stroke=color(branch.leaves[0])===color(branch.leaves.at(-1)!)?color(branch.leaves[0]):'#96a7b8';
    const name='View branch · '+branch.leaves.length+' members · '+branch.leaves.slice(0,3).map(i=>samples[i].label).join(', ');
    lines.push(<g key={branch.id} role="button" tabIndex={0} aria-label={name} onClick={()=>open(branch)} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open(branch)}}}>
      <title>{name+' · distance '+fmt(branch.height)}</title><path d={path} stroke={stroke} strokeWidth={2}/><path d={path} stroke="transparent" strokeWidth={9}/></g>);
    return [x,(y1+y2)/2];
  }
  draw(root);
  return <div className="qa-scroll ex-scroll"><table className="ex-grid ex-tree"><thead><tr><th>More similar →</th><th></th>{columns.map(f=><th key={f.id} title={f.label}>{f.label}</th>)}</tr></thead>
    <tbody>{root.leaves.map((i,j)=><tr key={i}>{j===0&&<td rowSpan={samples.length} className="ex-branches"><svg width="150" height={samples.length*36} fill="none">{lines}</svg></td>}
      <th scope="row"><button onClick={()=>open({id:i,leaves:[i],height:0})}><i style={{background:color(i)}}/>{samples[i].label}</button></th>
      {columns.map((f,k)=><td key={f.id}><Heat scale={z[i][k]/2} text={fmt(samples[i].values[k])}
        hint={samples[i].label+' · '+f.label+' · '+fmt(samples[i].values[k])+' · z '+fmt(z[i][k])} on={()=>open({id:i,leaves:[i],height:0})}/></td>)}
    </tr>)}</tbody></table></div>;
}
function Clusters(p:Data){
  const {features,records,numeric,byCode}=p;
  const {count:k,changeCount:count}=p;
  const [view,switchTo]=useSetting('explore.view','Tree & heatmap'),[names,rename]=useSetting<Record<string,string>>('explore.names',{});
  const [axisX,setX]=useSetting('explore.axisX',0),[axisY,setY]=useSetting('explore.axisY',1);
  const [jointMeasures,setJointMeasures]=useSetting<string[]|undefined>('explore.jointMeasures',undefined);
  const defaultMeasures=features.filter(f=>!f.codes.length).map(f=>f.id);
  const displayMeasures=numeric.filter(f=>(jointMeasures??(defaultMeasures.length?defaultMeasures:numeric.slice(0,1).map(f=>f.id))).includes(f.id));
  const {samples,columns,missing}=useMemo(()=>profiles(p.study,records,features,byCode,p.behavior==='Presence'),[p.study,records,features,byCode,p.behavior]);
  const x=axisX<columns.length?axisX:0,y=axisY<columns.length&&axisY!==x?axisY:x===0?1:0;
  const tree=useMemo(()=>hierarchyTree(samples.map(s=>s.values)),[samples]);
  const drill=useDrill(p,JSON.stringify([k,view,p.label,features.map(f=>f.id)]));
  const unit=byCode?'codes':'participants';
  if(!features.length)return <section><div className="ex-line">{p.settings}</div><div className="qa-empty">Choose variables with data.{p.behavior==='Transitions'&&' Select both ends of a transition to include it.'}</div></section>;
  if(!tree)return <section><div className="ex-line">{p.settings}</div><div className="qa-empty">{samples.length>500?'Narrow the selection to 500 '+unit+' or fewer.':samples.length<2?'Clustering needs at least two '+unit+' with complete values.':'These profiles are identical. Choose a different measure or broaden the selection.'}</div></section>;
  const groups=cutTree(tree.root,Math.min(samples.length,k)),name=(i:number)=>'Group '+(i+1);
  const signature=(g:Branch)=>JSON.stringify([features.map(f=>f.id),g.leaves.map(i=>samples[i].id).sort()]);
  const label=(i:number)=>names[signature(groups[i])]?.trim()||name(i);
  function open(g:Branch){
    const members=g.leaves.map(i=>samples[i]),idx=groups.indexOf(g);
    const title=idx>=0?label(idx):members.length===1?members[0].label:members.length+' '+unit;
    drill.show({title,...matched(p,members.flatMap(m=>m.rows),members.flatMap(m=>m.codes))});
  }
  const note=(view==='Joint display'?'Each row describes a group. The arrow marks its largest difference from the overall mean, in standard deviations. Other measures describe the groups without changing membership. ':view==='Scatter'?'Each point is a member, colored by group. Axes show original values. ': 'Read from the names toward the left. Branches joining closer to the names indicate more similar profiles. Group colors identify members. Cell colors compare values within a column. Blue is above the column mean, orange below. ')+
    'Each variable is standardized before average-linkage clustering with Euclidean distance. '+(features.some(f=>f.codes.length)?'Parent codes include child marks; shared clips and overlapping time count once within a variable. ':'')+(p.behavior==='Presence'&&features.some(f=>f.codes.length)?'Each column is one task. A 1 marks presence. ':records.some(r=>r.observation_id)?'Values are averaged over each person’s complete tasks. ':'Each participant contributes their imported values. Only complete profiles are clustered. ')+'In the app, select a member or group to inspect its contributing records.';
  const axes=columns.map((c,i)=><option key={c.id} value={i}>{c.label}</option>);
  const joint=byCode?[]:groups.map((g,i)=>{
    const members=g.leaves.map(j=>samples[j]);
    const dominant=features.map((f,j)=>({f,value:avg(members.map(m=>m.values[j]))})).filter(m=>m.f.codes.length&&m.value>0&&(p.behavior!=='Combined'||m.f.label.endsWith(' (count)'))).sort((a,b)=>b.value-a.value);
    const top=dominant.filter(m=>m.value===dominant[0]?.value).map(m=>m.f.label).join(', ')||'—';
    const row:Row={Group:label(i),Participants:members.length,'Top behavior':top};
    {
      const shifts=features.map((_,j)=>avg(g.leaves.map(idx=>tree.z[idx][j])));
      const j=shifts.reduce((best,v,idx)=>Math.abs(v)>Math.abs(shifts[best])?idx:best,0);
      row['Largest difference']=Math.abs(shifts[j])<1e-9?'—':features[j].label+(shifts[j]>0?' ↑':' ↓');
      row['Group mean']=avg(members.map(m=>m.values[j]));
      row['Overall mean']=avg(samples.map(m=>m.values[j]));
    }
    for(const f of displayMeasures){
      const {value,n}=groupAverages(members,f.id);
      row['Mean · '+f.label]=value;row['N · '+f.label]=n;
    }
    return row;
  });
  const ranges=displayMeasures.map(f=>{
    const values=joint.map(r=>Number(r['Mean · '+f.label]));
    return {max:Math.max(...values,0),min:Math.min(...values,0)};
  });
  const csv=groups.flatMap((g,i)=>g.leaves.map(j=>({Group:label(i),Member:samples[j].label,ID:samples[j].id,Measure:p.label,...Object.fromEntries(columns.map((f,k)=>['Value '+(k+1)+' · '+f.label,samples[j].values[k]]))})));
  const jointView=view==='Joint display',scatter=view==='Scatter'&&columns.length>1;
  const hasTasks=records.some(r=>r.observation_id);
  const resultRows=samples.flatMap(s=>s.rows);
  return <section>
    <div className="ex-line ex-cluster-bar">
      {p.settings}<Options label="Cluster view" items={['Tree & heatmap',...columns.length>1?['Scatter']:[],...byCode?[]:['Joint display']]} value={scatter||jointView?view:'Tree & heatmap'} on={switchTo}/>
      <label className="qx-control"><select aria-label="Number of groups" value={groups.length} onChange={e=>count(+e.target.value)}>{Array.from({length:Math.min(8,samples.length)-1},(_,i)=><option value={i+2} key={i}>{i+2} groups</option>)}</select></label>
      <Help label="Clustering">{jointView?'Edit group names before saving. The arrow marks the biggest difference from the overall mean, in standard deviations. Values show the group mean and the overall mean. Only selected variables form the groups. Other measures describe them.':note}</Help>
      {jointView&&numeric.length>1&&<AnalysisPicker multiple label="Group measures" prefix="Show" all="Measures" options={numeric} value={displayMeasures.map(f=>f.id)} summary={displayMeasures.length+' '+(displayMeasures.length===1?'measure':'measures')} change={setJointMeasures} resetSelection={()=>setJointMeasures(undefined)}/>}
      <Export title={'Clustering · '+p.label+' · '+view} rows={jointView?joint:csv} note={note+' Grouping variables: '+(byCode?p.behavior:features.map(f=>f.label).join(', '))+'.'} study={p.study} source={resultRows} marks={matched(p,resultRows).items.flat()}/>
    </div>
    <div className="ex-line ex-legend">
      {!!missing&&<span className="ex-read">{missing} incomplete {p.study.observations.length?(missing===1?'task':'tasks'):(missing===1?'record':'records')} excluded</span>}
      {!byCode&&<SaveGroups study={p.study} onApply={p.onApply} source={p.source+' · '+p.label} features={features} groups={groups.map((g,i)=>({name:label(i),ids:g.leaves.map(j=>samples[j].id)}))}/>}
      {!jointView&&<>{groups.map((g,i)=><button key={i} disabled={!hasTasks} onClick={()=>open(g)}><i style={{background:palette[i]}}/>{label(i)} · {g.leaves.length}</button>)}{!scatter&&<><span className="ex-read">Numbers show {p.behavior==='Presence'?'presence per task':!p.study.observations.length?'participant values':'each person’s task averages'}.</span>{ramp('Below mean','Above mean')}</>}</>}
    </div>
    {jointView?<div className="qa-scroll ex-scroll"><table className="ex-joint"><thead><tr><th>Group</th><th title="Participants">People</th><th>Largest difference</th>{displayMeasures.map(f=><th key={f.id}>Mean · {f.label}</th>)}<th/></tr></thead><tbody>
      {groups.map((g,i)=><tr key={i}><td><i style={{background:palette[i]}}/><input aria-label={'Name for '+name(i)} value={names[signature(g)]??name(i)} maxLength={60} onChange={e=>rename({...names,[signature(g)]:e.target.value})}/><b className="qx-export">{label(i)}</b></td>
        <td>{g.leaves.length}</td><td>{joint[i]['Largest difference']}{joint[i]['Largest difference']!=='—'&&<small>{fmt(Number(joint[i]['Group mean']))} vs {fmt(Number(joint[i]['Overall mean']))} overall</small>}</td>{displayMeasures.map((f,j)=>{
          const v=joint[i]['Mean · '+f.label],n=joint[i]['N · '+f.label];
          return <td key={f.id}>{v==null?'—':fmt(Number(v))}{n!==g.leaves.length&&<small> n={n}</small>}{v!=null&&ranges[j].max>ranges[j].min&&<span className="ex-meter"><span style={{marginLeft:100*(Math.min(0,Number(v))-ranges[j].min)/(ranges[j].max-ranges[j].min)+'%',width:100*Math.abs(Number(v))/(ranges[j].max-ranges[j].min)+'%',background:palette[i]}}/></span>}</td>;
        })}<td>{hasTasks&&<button className="qv-text-button" onClick={()=>open(g)}>View tasks</button>}</td></tr>)}
      </tbody></table></div>:scatter?<><div className="ex-line qx-control">
        <label>X<select value={x} onChange={e=>{if(+e.target.value===y)setY(x);setX(+e.target.value)}}>{axes}</select></label>
        <label>Y<select value={y} onChange={e=>{if(+e.target.value===x)setX(y);setY(+e.target.value)}}>{axes}</select></label></div>
      <Scatter x={columns[x]?.label} y={columns[y]?.label} points={groups.flatMap((g,i)=>g.leaves.map(j=>({label:samples[j].label+' · '+label(i),x:samples[j].values[x],y:samples[j].values[y],color:palette[i],on:hasTasks?()=>open({id:j,leaves:[j],height:0}):undefined})))}/></>:
      <Tree {...tree} groups={groups} samples={samples} columns={columns} open={open}/>}
    {drill.detail}
  </section>;
}

function SaveGroups({study,onApply,source,features,groups}:Apply&{study:Study;features:Feature[];groups:ClusterSet['groups']}){
  const [expanded,expand]=useState(false);
  const [destination,go]=useState<GroupDestination>(study.observations.length?'Timeline':'Statistics');
  const saved=study.clusterSets??[];
  const base=(features.every(f=>!f.codes.length)?features.map(f=>f.label).join(' + '):source.split(' · ')[0]).slice(0,52);
  let n=1;
  const exists=(value:string)=>saved.some(s=>s.name.toLowerCase()===value.toLowerCase());
  while(exists(base+' '+n))n++;
  const [name,set]=useState<string>();
  const displayName=name??base+' '+n;
  const variables=features.map(f=>f.label);
  const value=displayName.trim();
  const draft={name:value,groups,source,variables};
  const error=!value?'Enter a name.':exists(value)?'This name is already in use.':
    !validClusterSets([{...draft,id:'cluster_draft',created:'draft'}],new Set(study.participants.map(p=>p.id)))?'Use distinct group names in Joint display.':'';
  const total=groups.reduce((s,g)=>s+g.ids.length,0);
  const unmatched=study.participants.length-total;
  return <div className="qx-control ex-apply" data-open={expanded}>
    {!expanded?<button className="qv-button" onClick={()=>expand(true)}><Users size={15}/>Use as groups</button>:
    <form onKeyDown={e=>{if(e.key==='Escape')expand(false)}} onSubmit={e=>{
      e.preventDefault();
      if(!error)onApply({...draft,id:uid('cluster'),created:new Date().toISOString()},destination);
    }}>
      <label>Group set<input autoFocus maxLength={60} value={displayName} onChange={e=>set(e.target.value)}/></label>
      <label>Open in<select value={destination} onChange={e=>go(e.target.value as GroupDestination)}>
        {(study.observations.length?['Timeline','Code summary','Statistics','Outcomes']:['Statistics','Outcomes']).map(d=><option key={d}>{d}</option>)}
      </select></label>
      <button className="qv-button qv-primary" disabled={!!error}>Save &amp; compare</button>
      <button type="button" className="qv-text-button" onClick={()=>expand(false)}>Cancel</button>
      <span role="status">{error||people(total)+' · Fixed membership'+(unmatched?' · '+unmatched+' not clustered':'')}</span>
      <Help label="Saved groups">These groups keep the same members across filters and tasks. Find them in Compare by and Group by. Your original participant groups stay unchanged. Other participants appear under Not clustered.</Help>
    </form>}
  </div>;
}

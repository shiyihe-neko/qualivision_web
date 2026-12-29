import {unionDuration} from './analysisData';
import {entries} from './clipRelations';
import type {Row,Study} from './model';

export const chartKinds={bar:'Bar',dot:'Dot plot',line:'Line',scatter:'Scatter',histogram:'Histogram',box:'Box plot',heat:'Heatmap',donut:'Donut'};
export type Kind=keyof typeof chartKinds;
export type Builder={kind:Kind;x:string;y:string;color:string;row:string;aggregate:'mean'|'median'|'sum'};
const base:Builder={kind:'bar',x:'code',y:'mark_count',color:'',row:'participant',aggregate:'sum'};
export const templates:{title:string;hint:string;config:Builder}[]=[
  {title:'Code frequency',hint:'Count direct uses of each code.',config:base},
  {title:'Coverage by task',hint:'Compare the spread of coded seconds.',config:{...base,kind:'box',x:'task',y:'duration_seconds'}},
  {title:'Participant × task',hint:'Find patterns in mean counts.',config:{...base,kind:'heat',x:'task',aggregate:'mean'}},
  {title:'Code share',hint:'See each code’s share of all uses.',config:{...base,kind:'donut'}},
  {title:'Individual tasks',hint:'Show each task as a dot, colored by task type.',config:{...base,kind:'dot',x:'participant',color:'task'}},
  {title:'Count and coverage',hint:'See how counts relate to seconds.',config:{...base,kind:'scatter',x:'mark_count',y:'duration_seconds',color:'task'}},
  {title:'Coverage distribution',hint:'Count tasks by coded percentage.',config:{...base,kind:'histogram',x:'',y:'duration_percent'}},
  {title:'Repeated trials',hint:'Track mean counts over trial numbers.',config:{...base,kind:'line',x:'trial',color:'task',aggregate:'mean'}}
];
export const preset=(kind:Kind)=>templates.find(t=>t.config.kind===kind)!.config;
export const codeMetrics=['mark_count','range_count','event_count','events_per_minute','duration_seconds','duration_percent'];
export const dimensions=(condition:string):Record<string,string>=>({code:'Code',participant:'Participant',condition,task:'Task',group:'Participant group',trial:'Trial',execution_order:'Execution order'});
export const byCode=(b:Builder)=>[b.x,b.color,b.kind==='heat'?b.row:''].includes('code');
export function patchBuilder(b:Builder,change:Partial<Builder>){
  const next={...b,...change};
  if(['events_per_minute','duration_percent'].includes(next.y)&&next.aggregate==='sum')next.aggregate='mean';
  if(!codeMetrics.includes(next.y)||next.kind==='scatter'||next.kind==='histogram'){
    if(next.x==='code')next.x='task';
    if(next.color==='code')next.color='';
    if(next.row==='code')next.row='participant';
  }
  if(next.kind==='heat'&&next.x===next.row)next.row=next.x==='participant'?'task':'participant';
  if(next.kind==='scatter'&&next.x===next.y)next.x=next.y==='mark_count'?'duration_seconds':'mark_count';
  if(next.x===next.color||['donut','heat'].includes(next.kind))next.color='';
  return next;
}
export function isBuilder(b:unknown):b is Builder{
  const o=b as Builder;
  return !!o&&Object.hasOwn(chartKinds,o.kind)&&['sum','mean','median'].includes(o.aggregate)&&
    [o.x,o.y,o.color,o.row].every(k=>typeof k==='string');
}

// Each included run contributes one value for every code used in this scope, including valid zeros.
export function codeRuns(study:Study,rows:Row[]){
  const clips=new Map<string,Map<string,Map<string,Study['evidence'][number]>>>();
  const names=new Map<string,string>();
  for(const {code,clip} of entries(study)){
    names.set(code.id,code.label);
    if(!clips.has(clip.observationId))clips.set(clip.observationId,new Map());
    const byId=clips.get(clip.observationId)!;
    if(!byId.has(code.id))byId.set(code.id,new Map());
    byId.get(code.id)!.set(clip.id,clip);
  }
  const obs=new Map(study.observations.map(o=>[o.id,o]));
  return rows.flatMap(row=>{
    const run=obs.get(String(row.observation_id));
    if(!row.coding_included||!run||run.end<=run.start)return [];
    const length=run.end-run.start;
    return [...names].map(([id,code])=>{
      const items=[...clips.get(run.id)?.get(id)?.values()??[]];
      const points=items.filter(c=>c.end===undefined).length;
      const seconds=unionDuration(items.flatMap(c=>c.end===undefined?[]:[[Math.max(run.start,c.start),Math.min(run.end,c.end)]]));
      return {...row,code,code_id:id,mark_count:items.length,range_count:items.length-points,event_count:points,events_per_minute:60*points/length,
        duration_seconds:seconds,duration_percent:100*seconds/length} as Row;
    });
  });
}
const escape=(name:string)=>name.replace(/[.\[\]\\]/g,'\\$&');
const palette=['#10796f','#7370bd','#d98538','#3186a6','#c65e76','#7a9651','#93664f','#567599','#b862ab','#947a32'];
export function buildChart(b:Builder,metrics:Record<string,string>,condition:string,group:string,dimension:string,codeColors:Record<string,string>={}){
  const {x,y,kind,color,row,aggregate}=b,dims=dimensions(condition);
  const split=group!=='overall'&&![x,color,kind==='heat'?row:''].includes(group);
  const title=(key:string)=>metrics[key]||dims[key]||key;
  const category=(k:string)=>({field:escape(k),type:['trial','execution_order'].includes(k)?'ordinal':'nominal',title:title(k)});
  const numeric=(k:string)=>({field:escape(k),type:'quantitative',title:title(k)});
  const dense=split||x==='participant'||(x==='code'&&Object.keys(codeColors).length>6);
  const axis={labelAngle:dense?-38:0,labelLimit:dense?140:165,labelOverlap:dense?false:'greedy'};
  const codeScale=Object.keys(codeColors).length?{domain:Object.keys(codeColors),range:Object.values(codeColors)}:{scheme:'tableau10'};
  const aggregateName={mean:'Mean',median:'Median',sum:'Total'}[aggregate];
  const yTitle=(kind==='donut'?'Total':aggregateName)+' · '+title(y);
  const value={...numeric(y),aggregate:kind==='donut'?'sum':aggregate,title:yTitle};
  const legend={labelLimit:180,orient:'bottom',columns:3};
  const colors=(k:string)=>({...category(k),scale:k==='code'?codeScale:{range:palette},legend});
  let mark:Record<string,unknown>={type:'bar',color:'#11796e',cornerRadiusTopLeft:3,cornerRadiusTopRight:3};
  let encoding:Record<string,unknown>={x:{...category(x),axis},y:{...value,stack:null},tooltip:[category(x),value]};
  const runTip=[category('participant'),category('task'),category('trial'),numeric(y)];
  let label=title(y)+' by '+title(x);
  if(kind==='bar'){
    if(color)encoding.xOffset=category(color);
    else if(x==='code')encoding.color={...colors('code'),legend:null};
    label=yTitle+' by '+title(x);
  }else if(kind==='line'){
    mark={type:'line',point:true,color:'#11796e',strokeWidth:2.5};label=yTitle+' by '+title(x);
  }else if(kind==='box'){
    mark={type:'boxplot',size:26,color:'#11796e',median:{color:'#163840'}};
    encoding={x:{...category(x),axis},y:numeric(y),...color?{xOffset:category(color)}:{}};
  }else if(kind==='dot'){
    mark={type:'circle',size:88,opacity:.8,color:'#11796e'};
    encoding={x:{...category(x),axis},xOffset:{field:'dot_index',type:'ordinal'},y:numeric(y),tooltip:runTip};
  }else if(kind==='scatter'){
    mark={type:'circle',size:95,opacity:.74,color:'#11796e'};
    encoding={x:numeric(x),y:numeric(y),tooltip:[...runTip,numeric(x)]};label=title(y)+' vs '+title(x);
  }else if(kind==='histogram'){
    const bin={...numeric(y),bin:{maxbins:12}},count={aggregate:'count',type:'quantitative',title:'Tasks'};
    encoding={x:bin,y:count,tooltip:[bin,count]};label=title(y)+' distribution';
  }else if(kind==='heat'){
    mark={type:'rect',stroke:'white',strokeWidth:2,cornerRadius:3};
    encoding={x:{...category(x),axis},y:category(row),color:{...value,scale:{scheme:'tealblues'},legend:{orient:'bottom'}},tooltip:[category(x),category(row),value]};
    label=yTitle+' by '+title(row)+' and '+title(x);
  }else if(kind==='donut'){
    mark={type:'arc',innerRadius:62,outerRadius:107,stroke:'white',strokeWidth:2};
    encoding={theta:{...value,stack:true},color:colors(x),tooltip:[category(x),value]};label=title(y)+' share by '+title(x);
  }
  if(color){
    encoding.color=colors(color);
    if(Array.isArray(encoding.tooltip))encoding.tooltip.push(category(color));
  }
  const filter=(key:string)=>{
    const field='datum['+JSON.stringify(key)+']';
    return 'isValid('+field+') && '+field+' !== ""';
  };
  const needed=[y,...(kind==='histogram'?[]:[x]),...(kind==='heat'?[row]:[]),...(color?[color]:[])];
  const transform:Record<string,unknown>[]=[{filter:needed.map(filter).join(' && ')}];
  if(kind==='dot')transform.push({window:[{op:'row_number',as:'dot_index'}],groupby:[x,...split?['analysis_group']:[]]});
  const plot={width:split?Math.max(300,x==='code'?Object.keys(codeColors).length*30:0):'container',height:kind==='heat'?{step:32}:250,mark:{...mark,cursor:'pointer'},encoding};
  const chart={...(kind==='heat'&&!split?{autosize:{type:'fit-x',contains:'padding'}}:{}),data:{name:byCode(b)?'code_runs':'observations'},transform,
    ...(split?{facet:{field:'analysis_group',type:'nominal',title:dimension},columns:2,spec:plot}:plot),
    config:{font:'system-ui',axis:{gridColor:'#e5edef',domainColor:'#ccdadd',labelColor:'#526876',titleColor:'#395361',titlePadding:12,labelPadding:6},
      view:{stroke:null},legend:{titleColor:'#395361',labelColor:'#395361'}}};
  return {label,split,needed,spec:JSON.stringify(chart,null,2)};
}

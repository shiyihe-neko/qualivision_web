import Help from './Help';
import React from 'react';
import {ArrowDownToLine,FilePlus2,RotateCcw,ArrowRight} from 'lucide-react';
import {chartKinds,templates,preset,dimensions,codeMetrics,patchBuilder,type Builder,type Kind} from './chartBuilder';

function Mini({kind}:{kind:Kind}){
  const colors=['#118174','#8581c8','#d69945','#57a2ae'];
  const dot=(v:number,i:number)=><circle key={i} cx={9+i*8} cy={43-v} r={3} fill={colors[i%2]}/>;
  const values=[15,29,19,36,24,14,20,32,10];
  return <svg viewBox="0 0 82 48" aria-hidden="true">
    {kind==='bar'?values.slice(0,5).map((v,i)=><rect key={i} x={7+i*14} y={43-v} width={10} height={v} rx={2} fill={colors[i%4]}/>):
     kind==='box'?[10,18,7].map((v,i)=><g key={i} transform={'translate('+(18+23*i)+' '+v+')'}><path d="M0 -4v29M-4 -4h8M-4 25h8" stroke="#577b80"/><rect x={-7} y={1} width={14} height={17} fill={colors[i]} rx={2}/><path d="M-7 10h14" stroke="white" strokeWidth={2}/></g>):
     kind==='heat'?Array.from({length:24},(_,i)=><rect key={i} x={6+i%6*12} y={4+Math.floor(i/6)*10} width={10} height={8} rx={1} fill="#087868" opacity={.15+(i*7%11)/13}/>):
     kind==='donut'?[0,45,75].map((v,i)=><circle key={i} cx={41} cy={24} r={15} fill="none" stroke={colors[i]} strokeWidth={10} strokeDasharray={(i===0?41:i===1?27:22)+' 100'} strokeDashoffset={-v*.9425}/>):
     kind==='histogram'?[6,11,19,30,36,28,17,11,4].map((v,i)=><rect key={i} x={5+i*8} y={43-v} width={7} height={v} fill={colors[0]}/>):
     kind==='line'?<g fill="none" strokeWidth={2.5}><path d="M4 34L23 20L40 28L59 10L78 5" stroke={colors[0]}/><path d="M4 39L23 30L40 35L59 22L78 27" stroke={colors[1]}/></g>:
     kind==='dot'?values.map((v,i)=><circle key={i} cx={15+Math.floor(i/3)*25} cy={43-v} r={3} fill={colors[i%3]}/>):
     [7,16,9,20,25,17,30,28,37].map(dot)}
  </svg>;
}
export function TemplateGallery({pick}:{pick:(b:Builder)=>void}){
  return <div className="qb-gallery">{templates.map(({title,hint,config})=>
    <button key={title} onClick={()=>pick(config)}><Mini kind={config.kind}/><span><strong>{title}</strong>{chartKinds[config.kind]} · {hint}</span><ArrowRight size={15}/></button>
  )}</div>;
}
type Selection={label:string;value:string;options:Record<string,string>;change:(id:string)=>void};
function Field({label,value,options,change}:Selection){
  return <label>{label}<select aria-label={label} value={value} onChange={e=>change(e.target.value)}>
    {Object.entries(options).map(([k,v])=><option key={k} value={k}>{v}</option>)}
  </select></label>;
}
type Props={relate:()=>void;b:Builder;reset:()=>void;set:(b:Builder)=>void;metrics:Record<string,string>;condition:string;split:React.ReactNode;
  dataset:React.ReactNode;title:string;caption:string;ready:boolean;add:()=>void;exportSvg:()=>void;children:React.ReactNode};
export function ChartBuilderPanel({relate,b,set,reset,metrics,condition,split,dataset,title,caption,ready,add,exportSvg,children}:Props){
  const patch=(p:Partial<Builder>)=>set(patchBuilder(b,p));
  const {kind,x,y,color,aggregate,row}=b;
  const dims=dimensions(condition);
  const omit=(list:Record<string,string>,...keys:string[])=>Object.fromEntries(Object.entries(list).filter(([k])=>!keys.includes(k)));
  const categories=codeMetrics.includes(y)&&!['histogram','scatter'].includes(kind)?dims:omit(dims,'code');
  const axes=kind==='line'?{trial:'Trial',execution_order:'Execution order'}:kind==='scatter'?omit(metrics,y):categories;
  return <div className="qb-layout">
    <div className="qb-fields">
      <div className="qb-heading"><strong>Chart settings <Help label="Chart settings">Choose the chart and measures first. Use grouping to compare conditions, tasks or participants.</Help></strong><button className="qv-text-button" onClick={reset}><RotateCcw size={13}/>Reset</button></div>
      <Field label="Chart type" value={kind} options={chartKinds} change={k=>{
        const next=preset(k as Kind);
        set(patchBuilder(next,{y:k==='donut'?next.y:y}));
      }}/>
      {kind!=='histogram'&&<Field label={kind==='donut'?'Slices':'X-axis'} value={x} options={axes} change={x=>patch({x})}/>}
      {kind==='heat'&&<Field label="Y-axis" value={row} options={omit(categories,x)} change={row=>patch({row})}/>}
      <Field label={['heat','donut','histogram'].includes(kind)?'Measure':'Y-axis'} value={y}
        options={kind==='donut'?{mark_count:metrics.mark_count,range_count:metrics.range_count,event_count:metrics.event_count,duration_seconds:metrics.duration_seconds}:metrics}
        change={y=>patch({y})}/>
      {['bar','line','heat'].includes(kind)&&<Field label="Summarize" value={aggregate} options={y==='duration_percent'||y==='events_per_minute'?{mean:'Mean',median:'Median'}:{sum:'Total',mean:'Mean',median:'Median'}} change={v=>patch({aggregate:v as Builder['aggregate']})}/>}
      <details className="ql-encoding" open={!!color||undefined}>
        <summary>{['heat','donut'].includes(kind)?'Grouping':'Color & grouping'}</summary>
      {!['heat','donut'].includes(kind)&&<Field label="Color" value={color} options={{'':kind==='bar'&&x==='code'?'Code colors':'None',...omit(categories,x)}} change={color=>patch({color})}/>}
      {split}
      </details>
      {dataset}
      <button className="qv-text-button" onClick={relate}>Compare frequency &amp; transitions ↗</button>
    </div>
    <div className="qb-preview">
      <div className="qb-heading"><strong>{title}{caption&&<Help label="Chart details">{caption} Select a value to compare outcomes and clips.</Help>}</strong><div className="qs-actions">
        <button className="qv-button" disabled={!ready} onClick={add}><FilePlus2 size={14}/>Add to report</button>
        <button className="qv-icon-button" aria-label="Export chart as SVG" disabled={!ready} onClick={exportSvg}><ArrowDownToLine size={16}/></button>
      </div></div>
      {children}

    </div>
  </div>;
}

import React from 'react';
import Help from './Help';
import {durationProfile} from './analysisPatterns';

const seconds=(n:number)=>+(n.toFixed(3))+' s';
type DurationPart=[number|string,string];

function DurationValue({value}:{value:number}){
  const ticks=Math.round(value*10);
  const hours=Math.floor(ticks/36000),minutes=Math.floor(ticks/600)%60,remainder=ticks%600/10;
  const parts:DurationPart[]=[];
  if(+value.toFixed(2)<60)parts.push([value>0&&value<.01?'<0.01':+value.toFixed(2),'s']);
  else{
    if(hours)parts.push([hours,'h']);
    if(minutes)parts.push([minutes,'m']);
    if(remainder||!parts.length)parts.push([remainder,'s']);
  }
  return <span className="duration-value" tabIndex={0} title={seconds(value)} aria-label={seconds(value)}>
    {parts.map(([number,unit])=><React.Fragment key={unit}><span>{number}</span><small>{unit}</small></React.Fragment>)}
    <span className="duration-precision" aria-hidden="true">{seconds(value)}</span>
  </span>;
}

export function DurationSummary({values,scope,labels}:{values:number[];scope:'clips'|'marks';labels?:string[]}){
  const stats=durationProfile(values);
  if(!stats)return null;
  const {n,mean,median,sd,min,max,points}=stats;
  const label=scope==='clips'?'Clip length':'Interval length';
  const unit=scope==='clips'?'clip':'interval';
  const explanation=scope==='clips'?'Each selected clip counts once, even if it has multiple codes.':'Each code counts once per clip. A clip with two codes contributes two intervals.';
  const peak=Math.max(...points.map(p=>p.count));
  const showCounts=points.length<=8&&points.every((p,i)=>!i||p.position-points[i-1].position>=12);
  const bars=labels&&labels.length===n&&n<=4;
  const same=min===max;
  return <section className="duration-summary" aria-label={label+' statistics'}>
    <div className="duration-caption">
      <strong>{label} <Help label={label+' statistics'}>{explanation} Point events have no duration.
        {bars?" Each bar shows one clip's duration.":!same&&' Taller marks show more observations.'}
        {n>1&&' Sample SD measures how much lengths vary around the mean.'}
        {' Values are rounded for display; hover or focus a value for seconds to three decimal places.'}</Help></strong>
      <span>{n.toLocaleString('en-US')} {unit}{n===1?'':'s'}{scope==='marks'&&' · All codes'}</span>
    </div>
    <div className="duration-body" data-visual={!!bars||n>1}>
    <dl className="duration-values" data-single={sd===null}>
      {sd===null?<div><dt>Duration</dt><dd><DurationValue value={mean}/></dd></div>:<>
        <div><dt>Mean</dt><dd><DurationValue value={mean}/></dd></div>
        <div><dt>Median</dt><dd><DurationValue value={median}/></dd></div>
        <div><dt>Sample SD</dt><dd><DurationValue value={sd}/></dd></div>
      </>}
    </dl>
    {(!!bars||n>1)&&<div className="duration-visual">
    {bars&&<div className="duration-by-clip">{values.map((value,i)=>
      <div key={i}><span title={labels[i]}>{labels[i]}</span><i><b style={{width:(max?100*value/max:0)+'%'}}/></i><strong><DurationValue value={value}/></strong></div>
    )}</div>}
    {!bars&&same&&n>1&&<div className="duration-same">All {n.toLocaleString('en-US')} {unit}s last <DurationValue value={mean}/></div>}
    {!bars&&!same&&<div className="duration-plot" role="img" aria-label={'Distribution from '+seconds(min)+' to '+seconds(max)}>
      <div className="duration-stems" data-counts={showCounts}>
        {points.map(({position,count,low,high},i)=><i key={i}
          title={(low===high?seconds(low):seconds(low)+' – '+seconds(high))+' · '+count+' '+unit+(count===1?'':'s')}
          style={{left:position+'%',height:100*count/peak+'%'}}>{showCounts&&<span>{count}</span>}</i>)}
      </div>
      <div className="duration-scale"><span><DurationValue value={min}/></span><span><DurationValue value={max}/></span></div>
    </div>}
    </div>}
    </div>
  </section>;
}

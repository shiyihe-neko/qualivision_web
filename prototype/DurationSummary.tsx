import React from 'react';
import Help from './Help';
import {durationProfile} from './analysisPatterns';

const seconds=(n:number)=>+(n.toFixed(3))+' s';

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
        {bars?' Each bar shows one clip in seconds.':!same&&' Taller marks show more observations.'}
        {n>1&&' Sample SD measures how much lengths vary around the mean.'}</Help></strong>
      <span>{n} {unit}{n===1?'':'s'}{scope==='marks'&&' · All codes'}</span>
    </div>
    {bars&&<div className="duration-by-clip">{values.map((value,i)=>
      <div key={i}><span title={labels[i]}>{labels[i]}</span><i><b style={{width:(max?100*value/max:0)+'%'}}/></i><strong>{seconds(value)}</strong></div>
    )}</div>}
    {!bars&&same&&n>1&&<div className="duration-same">All {n} {unit}s last <b>{seconds(mean)}</b></div>}
    {!bars&&!same&&<div className="duration-plot" role="img" aria-label={'Distribution from '+seconds(min)+' to '+seconds(max)}>
      <div className="duration-stems" data-counts={showCounts}>
        {points.map(({position,count,low,high},i)=><i key={i}
          title={(low===high?seconds(low):seconds(low)+' – '+seconds(high))+' · '+count+' '+unit+(count===1?'':'s')}
          style={{left:position+'%',height:100*count/peak+'%'}}>{showCounts&&<span>{count}</span>}</i>)}
      </div>
      <div className="duration-scale"><span>{seconds(min)}</span><span>{seconds(max)}</span></div>
    </div>}
    <dl className="duration-values">
      {sd===null?<div><dt>Duration</dt><dd>{seconds(mean)}</dd></div>:<>
        <div><dt>Mean</dt><dd>{seconds(mean)}</dd></div>
        <div><dt>Median</dt><dd>{seconds(median)}</dd></div>
        <div><dt>Sample SD</dt><dd>{seconds(sd)}</dd></div>
      </>}
    </dl>
  </section>;
}

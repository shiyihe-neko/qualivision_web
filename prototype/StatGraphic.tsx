import React from 'react';
import type {Row} from './model';
import {correlation,strata} from './statistics';
const fmt=(n:number)=>String(+n.toPrecision(4));
const colors=['#1266b7','#158476','#af5c24','#7953a8'];
export function statisticalPoints(rows:Row[],x:string,y?:string,participant=true){
  if(y){
    const paired=strata(rows.filter(r=>Number.isFinite(r[x])&&Number.isFinite(r[y])),'participant');
    return correlation(rows,x,y).points.map(p=>({x:p.x,y:p.y,rows:paired.get(p.id)??[]}));
  }
  const valid=rows.filter(r=>Number.isFinite(r[x]));
  return (participant?[...strata(valid,'participant').values()]:valid.map(r=>[r])).map(rs=>({
    x:rs.reduce((sum,r)=>sum+Number(r[x]),0)/rs.length,y:0,rows:rs
  }));
}
// Preserve extrema when thinning large plots. The complete values still feed
// every statistic; the display never invents points or averages them together.
export function sampledPoints<T extends {x:number;y:number}>(points:T[],limit:number):T[]{
  if(points.length<=limit)return points;
  const extrema=[0,0,0,0];
  points.forEach((p,i)=>{if(p.x<points[extrema[0]].x)extrema[0]=i;if(p.x>points[extrema[1]].x)extrema[1]=i;if(p.y<points[extrema[2]].y)extrema[2]=i;if(p.y>points[extrema[3]].y)extrema[3]=i});
  const keep=new Set(extrema),remaining=Math.max(0,limit-keep.size);
  for(let i=0;i<remaining;i++)keep.add(Math.round(i*(points.length-1)/Math.max(1,remaining-1)));
  return points.filter((_,i)=>keep.has(i));
}
type Props={rows:Row[];x:string;y?:string;label:string;secondLabel?:string;by:string;participant:boolean;participantOnly?:boolean;inspect?:(rows:Row[],keys:string[])=>void};
export function StatGraphic({rows,x,y,label,secondLabel,by,participant,participantOnly=false,inspect}:Props){
  const groups=[...strata(rows,by)].map(([name,rs])=>({name,points:statisticalPoints(rs,x,y,participant)})).filter(g=>g.points.length);
  const points=groups.flatMap(g=>g.points);
  if(!points.length)return null;
  if(groups.length>24)return <figure className="st-graphic"><p>More than 24 groups. Choose Overall or narrow the grouping for a readable plot. Tables and exports still include all values.</p></figure>;
  const xs=points.map(p=>p.x),ys=points.map(p=>p.y);
  const minX=xs.reduce((a,b)=>Math.min(a,b),Infinity),maxX=xs.reduce((a,b)=>Math.max(a,b),-Infinity);
  const minY=ys.reduce((a,b)=>Math.min(a,b),Infinity),maxY=ys.reduce((a,b)=>Math.max(a,b),-Infinity);
  const sx=(v:number)=>90+(maxX===minX?.5:(v-minX)/(maxX-minX))*600;
  const sy=(v:number)=>230-(maxY===minY?.5:(v-minY)/(maxY-minY))*170;
  const height=y?300:100+groups.length*55,keys=[x,...y?[y]:[]];
  return <figure className="st-graphic">
    <figcaption>{y?label+' × '+secondLabel:label} · {participantOnly?'participant values':participant?'participant means':'task values'}</figcaption>
    {y&&groups.length>1&&<div style={{display:'flex',gap:14,flexWrap:'wrap'}}>{groups.map((g,i)=><small key={g.name} style={{color:colors[i%colors.length]}}>● {g.name}</small>)}</div>}
    <svg role={inspect?'group':'img'} aria-label={(y?'Scatter plot of ':'Distribution of ')+label+(y?' and '+secondLabel:'')} viewBox={'0 0 760 '+height} style={{width:'100%',maxHeight:360}}>
      <line x1="90" x2="690" y1={height-55} y2={height-55} stroke="#b4c0cc"/>
      {[minX,...maxX===minX?[]:[(minX+maxX)/2,maxX]].map(v=><text key={v} x={sx(v)} y={height-32} textAnchor="middle" fontSize="12" fill="#566575">{fmt(v)}</text>)}
      {y&&<>
        <line x1="90" x2="90" y1="60" y2="230" stroke="#b4c0cc"/>
        {[minY,...maxY===minY?[]:[(minY+maxY)/2,maxY]].map(v=><text key={v} x="78" y={sy(v)+4} textAnchor="end" fontSize="12" fill="#566575">{fmt(v)}</text>)}
        <text x="90" y="35" fontSize="12">{secondLabel}</text>
      </>}
      {groups.map((g,i)=><g key={g.name}>
        {!y&&<text x="80" y={57+i*55} textAnchor="end" fontSize="12">{g.name.length>12?g.name.slice(0,11)+'…':g.name}</text>}
        {sampledPoints(g.points,Math.floor(2000/groups.length)).map((p,j)=><circle key={j} cx={sx(p.x)} cy={y?sy(p.y):54+i*55+(j%5-2)*4} r="4.5"
          role={inspect?'button':undefined} tabIndex={inspect?0:undefined}
          aria-label={inspect?'Inspect plotted value '+fmt(p.x)+(y?' × '+fmt(p.y):''):undefined}
          style={{cursor:inspect?'pointer':undefined}}
          onClick={()=>inspect?.(p.rows,keys)}
          onKeyDown={e=>{if(inspect&&['Enter',' '].includes(e.key)){e.preventDefault();inspect(p.rows,keys)}}}
          fill={colors[i%colors.length]} opacity=".72"><title>{fmt(p.x)}{y?' × '+fmt(p.y):''}</title>
        </circle>)}
      </g>)}
    </svg>
    <small>{points.length} {participant?'participant values':'task values'}{points.length>2000?' · Up to 2,000 dots displayed; summaries use all values.':' plotted'}
      {y?participantOnly?' · Each participant has both values.':' · Each pair uses tasks where both values are present.':' · Vertical offsets separate overlapping dots.'}
      {inspect?' In the app, select a dot for contributing records.':''}</small>
  </figure>;
}

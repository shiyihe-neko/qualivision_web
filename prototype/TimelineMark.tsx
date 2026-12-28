import React,{useRef,useState} from 'react';
import {clock,type Evidence,type Study} from './model';
import {dragTiming,type MarkDrag} from './rangeTools';
import {clamp} from './timelineTools';

type Bounds={start:number;end?:number};
export type Trim={editing:boolean;study:Study;begin:number;limit:number;pause:()=>void;save:(id:string,start:number,end?:number)=>void};
type Props={caption?:string;trim:Trim;id:string;clip:Evidence;left:number;right:number;selected:boolean;label:string;className:string;
  style:React.CSSProperties;hover:(id:string)=>void;select:(id:string,time:number)=>void};

export function TimelineMark({caption,trim,id,clip,left,right,label,className,style,selected,hover,select}:Props){
  const drag=useRef<{edge:MarkDrag;x:number;scale:number;pointer:number;value?:Bounds}>();
  const skip=useRef(false);
  const [preview,show]=useState<Bounds>();
  const range=preview??clip;
  if(!preview&&(range.start>right||(range.end??range.start)<left))return null;
  const span=right-left;
  const from=clamp(range.start,left,right),to=clamp(range.end??range.start,left,right);
  const pos={left:100*(from-left)/span+'%',width:range.end===undefined?8:100*(to-from)/span+'%'};
  function cancel(){drag.current=undefined;show(undefined)}
  function handle(edge:'start'|'end'){
    if(trim.editing||clip.end===undefined||range[edge]!<left||range[edge]!>right)return null;
    return <span data-edge={edge} className={'trim-edge trim-'+edge} title={'Drag '+edge+' · Esc to cancel'}/>;
  }
  return <button title={label} aria-label={label} aria-pressed={selected} className={className+(preview?' trimming':'')}
    onMouseEnter={()=>hover(id)} onMouseLeave={()=>hover('')} onFocus={()=>hover(id)} onBlur={()=>{hover('');cancel()}}
    onPointerDown={e=>{
      skip.current=false;
      if(trim.editing||e.button!==0||!e.isPrimary)return;
      const node=e.currentTarget;
      const edge=((e.target as HTMLElement).dataset.edge??'move') as MarkDrag;
      node.focus({preventScroll:true});node.setPointerCapture(e.pointerId);
      drag.current={edge,x:e.clientX,scale:span/node.parentElement!.getBoundingClientRect().width,pointer:e.pointerId};
    }}
    onPointerMove={e=>{
      const d=drag.current;
      if(!d||d.pointer!==e.pointerId||(!d.value&&Math.abs(e.clientX-d.x)<3))return;
      if(!d.value)trim.pause();
      skip.current=true;
      d.value=dragTiming(trim.study,{clip},d.edge,(e.clientX-d.x)*d.scale,{start:trim.begin,end:trim.limit});
      show(d.value);
    }}
    onPointerUp={e=>{
      const d=drag.current;
      if(!d||d.pointer!==e.pointerId)return;
      cancel();
      if(d.value&&(d.value.start!==clip.start||d.value.end!==clip.end))trim.save(id,d.value.start,d.value.end);
    }}
    onPointerCancel={cancel} onLostPointerCapture={cancel}
    onKeyDown={e=>{if(e.key==='Escape'&&drag.current){e.stopPropagation();skip.current=true;cancel()}}}
    style={{...style,...pos}} onClick={e=>{e.stopPropagation();if(!skip.current||e.detail===0)select(id,clip.start);skip.current=false}}>
    {caption&&!preview&&<span className="tl-mark-name">{caption}</span>}
    {handle('start')}{handle('end')}
    {preview&&<span className="trim-time" style={drag.current?.edge==='start'?{left:0}:{right:0}}>{clock(preview.start)}{preview.end!==undefined?' – '+clock(preview.end):''}</span>}
  </button>;
}

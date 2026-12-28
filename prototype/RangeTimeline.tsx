import React,{useRef,useState} from 'react';
import {Minus,Plus} from 'lucide-react';
import {clock} from './model';
import {clipDetailWindow,type ClipWindow} from './evidencePlayback';
import {clamp} from './timelineTools';
import {brushRange,durationLabel,maxScale,moveRange,ms,position,readClock,seekInRange,spanOf,windowAt} from './rangeTools';
import Help from './Help';
import type {WorkspaceRange} from './WorkspaceRanges';
import './rangeTimeline.css';

type Edge='start'|'end';
export type TimelineProps={
  selected?:boolean;pending?:boolean;clearMark?:()=>void;limits:ClipWindow;range:ClipWindow;time:number;
  update:(next:ClipWindow,edge:Edge)=>void;seek:(t:number)=>void;
};
export type TrackProps=TimelineProps & {view:ClipWindow;seekOnly?:boolean;live?:WorkspaceRange['live']};

export function ClockField({label,time,change,disabled}:{disabled?:boolean;label:string;time:number;change:(v:number)=>void}){
  const [draft,setDraft]=useState<string>();
  return <label>{label}<input type="text" disabled={disabled} aria-label={label} title="Minutes:seconds or total seconds"
    value={draft??clock(time)} onFocus={e=>e.currentTarget.select()} onChange={e=>setDraft(e.target.value)}
    onBlur={()=>{
      if(draft!==undefined&&draft!==clock(time)){
        const value=readClock(draft);
        if(value!==undefined)change(value);
      }
      setDraft(undefined);
    }} onKeyDown={e=>{
      if(e.key==='Enter')e.currentTarget.blur();
      if(e.key==='Escape'&&draft!==undefined){e.preventDefault();e.stopPropagation();setDraft(undefined)}
      if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();setDraft(undefined);change(time+(e.key==='ArrowUp'?1:-1))}
    }}/></label>;
}

// All tracks use this same coordinate system. Brushing only changes the draft.
export function RangeStrip({track,children,selection=false,height}:{track:TrackProps;children?:React.ReactNode;selection?:boolean;height?:number}){
  const {view,range,limits,time,update,seek}=track;
  const drag=useRef<{x:number;at:number;original:ClipWindow;move:boolean;changed:boolean;next?:ClipWindow}>();

  const at=(e:React.PointerEvent<HTMLDivElement>)=>{
    const rect=e.currentTarget.getBoundingClientRect();
    return view.start+spanOf(view)*clamp((e.clientX-rect.left)/rect.width,0,1);
  };
  const visible=range.end>view.start&&range.start<view.end;
  return <div className={'rt-strip'+(selection?' rt-selection':' track-strip')} style={{height}} tabIndex={track.clearMark?-1:undefined}
    title={track.pending||track.seekOnly?'Click to seek':selection&&track.selected!==false?'Drag the selection to move it or drag either edge to resize':'Drag to select a range or click to seek'}
    onPointerDown={e=>{
      if(e.button!==0||!e.isPrimary||(e.target as HTMLElement).closest('input,button'))return;
      if(track.seekOnly&&!track.pending)track.clearMark?.();
      if(track.seekOnly||track.pending){seek(seekInRange(at(e),track.selected?range:undefined));return}
      if(track.clearMark)e.currentTarget.focus({preventScroll:true});
      const t=at(e);
      drag.current={x:e.clientX,at:t,original:range,move:selection&&track.selected!==false&&t>=range.start&&t<=range.end,changed:false};
      e.currentTarget.setPointerCapture(e.pointerId);
    }}
    onPointerMove={e=>{
      const d=drag.current;
      if(!d||!e.isPrimary||!d.changed&&Math.abs(d.x-e.clientX)<3)return;
      d.changed=true;
      const t=at(e);
      const next=d.move?moveRange(limits,d.original,t-d.at):brushRange(view,d.at,t);
      if(next){d.next=next;update(next,d.move||t<d.at?'start':'end')}
    }}
    onPointerUp={e=>{
      const d=drag.current;
      if(!d||!e.isPrimary)return;
      drag.current=undefined;
      if(d.changed){if(d.next)seek(d.next.start);return}
      if((e.target as HTMLElement).closest('button'))return;
      const t=at(e);
      if(track.clearMark){track.clearMark();seek(seekInRange(t,track.selected?range:undefined))}
      else if(t>=range.start&&t<=range.end)seek(t);
      else {update(moveRange(limits,range,t-range.start),'start');seek(t)}
    }}
    onLostPointerCapture={()=>{drag.current=undefined}}>
    {track.selected!==false&&visible&&<div className="rt-highlight" style={{left:position(view,Math.max(range.start,view.start)),right:'calc(100% - '+position(view,Math.min(range.end,view.end))+')'}}/>}
    {children}
    {time>=view.start&&time<=view.end&&<i className="rt-head" style={{left:'var(--live-head, '+position(view,time)+')'}}/>}
  </div>;
}

export function RangeTimeline({children,...props}:TimelineProps & {children?:(track:TrackProps)=>React.ReactNode}){
  const {range,limits,update,time}=props;
  const [viewport,setViewport]=useState<ClipWindow>();
  const view=viewport??limits,track={...props,view};
  const full=spanOf(limits),scale=full/spanOf(view),max=maxScale(limits);
  React.useEffect(()=>{
    if(props.selected===false&&viewport&&(time<view.start||time>view.end))setViewport(windowAt(limits,scale,time));
  },[time,props.selected]);
  const center=(w:ClipWindow)=>(w.start+w.end)/2;
  function zoom(next:number,anchor=center(range)){
    setViewport(next<=1?undefined:windowAt(limits,next,anchor));
  }
  const pan=useRef<{x:number;center:number}>();
  const zoomAnchor=useRef<number>();
  const focus=props.selected!==false&&center(range)>=view.start&&center(range)<=view.end?center(range):
    time>=view.start&&time<=view.end?time:center(view);
  function change(edge:Edge,t:number){
    const v=edge==='start'?clamp(ms(t),limits.start,range.end-.001):clamp(ms(t),range.start+.001,limits.end);
    const next={...range,[edge]:v};
    if(v<view.start||v>view.end)setViewport(clipDetailWindow(limits,next));
    update(next,edge);
  }
  const detail=clipDetailWindow(limits,range);
  const length=spanOf(range);
  const approximate=length>=1&&Math.floor(range.end)-Math.floor(range.start)!==Math.round(length);
  const tickCount=spanOf(view)>=4?4:spanOf(view)>=2?2:1;
  return <div className={'rt-editor'+(children?' rt-streams':'')}>
    <div className="rt-tools">
      {props.selected===false?<span className="rt-hint">{props.pending?'Click the active code again to finish':'Drag to select · Click a code to start'}</span>:<>
      <ClockField label="Start" time={range.start} change={t=>change('start',t)}/>
      <ClockField label="End" time={range.end} change={t=>change('end',t)}/>
      <strong>{approximate?'≈ ':''}{durationLabel(length)}</strong></>}
      <div className="rt-zoom">
        <button className="qv-icon-button" aria-label="Zoom out" disabled={scale<=1} onClick={()=>zoom(scale/2,focus)}><Minus size={14}/></button>
        <input type="range" aria-label="Timeline zoom" min={0} max={Math.log2(max)} step="any" value={Math.log2(scale)}
          aria-valuetext={Math.round(scale)+'×'} disabled={max===1}
          onPointerDown={()=>{zoomAnchor.current=focus}} onLostPointerCapture={()=>{zoomAnchor.current=undefined}}
          onChange={e=>zoom(2**e.target.valueAsNumber,zoomAnchor.current??focus)}/>
        <button className="qv-icon-button" aria-label="Zoom in" disabled={scale>=max-.0001} onClick={()=>zoom(scale*2,focus)}><Plus size={14}/></button>
        {(scale>1.00001||props.selected!==false&&spanOf(detail)<full)&&<button className="qv-text-button rt-fit"
          onClick={()=>scale>1.00001?setViewport(undefined):zoom(full/spanOf(detail),center(detail))}>
          {scale>1.00001?'Full timeline':'Zoom to selection'}
        </button>}
        <Help label="Timeline">Zoom changes the time scale. Drag the overview to pan. Drag a block to move it or drag an edge to resize it. Click a block or point to delete it. A dot marks the current instant.</Help>
      </div>
    </div>
    {scale>1.00001&&<div className="rt-grid rt-pan">
      <span>Pan</span>
      <div role="slider" tabIndex={0} aria-label="Pan timeline" aria-valuemin={limits.start} aria-valuemax={limits.end-spanOf(view)}
        aria-valuenow={view.start} aria-valuetext={clock(view.start)+' to '+clock(view.end)}
        onKeyDown={e=>{
          if(['Home','End','ArrowLeft','ArrowRight'].includes(e.key)){
            e.preventDefault();zoom(scale,e.key==='Home'?limits.start:e.key==='End'?limits.end:center(view)+spanOf(view)*(e.key==='ArrowLeft'?-.2:.2));
          }
        }}
        onPointerDown={e=>{
          if(e.button!==0)return;
          const r=e.currentTarget.getBoundingClientRect(),t=limits.start+full*(e.clientX-r.left)/r.width;
          const anchor=t>=view.start&&t<=view.end?center(view):t;
          pan.current={x:e.clientX,center:anchor};zoom(scale,anchor);e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={e=>{const p=pan.current;if(p)zoom(scale,p.center+(e.clientX-p.x)*full/e.currentTarget.getBoundingClientRect().width)}}
        onLostPointerCapture={()=>{pan.current=undefined}}>
        {props.selected!==false&&<i style={{left:position(limits,range.start),width:100*spanOf(range)/full+'%'}}/>}
        <b style={{left:position(limits,view.start),width:100/scale+'%'}}/>
      </div>
    </div>}
    <div className="rt-grid rt-scale"><span/><div>
      {Array.from({length:tickCount+1},(_,i)=>clock(view.start+spanOf(view)*i/tickCount)).map((label,i,all)=>
        <span key={i}>{i&&label===all[i-1]?'':label}</span>)}
    </div></div>
    <div className="rt-grid rt-main">
      <span>{props.selected===false?'Timeline':'Selection'}</span>
      <RangeStrip track={track} selection>
        {props.selected!==false&&(['start','end'] as const).map(edge=>range[edge]>=view.start&&range[edge]<=view.end&&
          <input type="range" key={edge} className={'rt-handle '+edge} aria-label={'Selection '+edge} aria-valuetext={clock(range[edge])}
            min={view.start} max={view.end} value={range[edge]} step="any" onChange={e=>change(edge,e.target.valueAsNumber)}/>)}
      </RangeStrip>
    </div>
    {children?.(track)}
  </div>;
}

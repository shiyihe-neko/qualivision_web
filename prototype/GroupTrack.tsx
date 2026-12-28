import {RangeStrip,type TrackProps} from './RangeTimeline';
import {codingLanes,position} from './rangeTools';
import {TimelineMark,type Trim} from './TimelineMark';
import React from 'react';
import {ChevronRight} from 'lucide-react';
import {type Lane,type Mark,streamKey,bookOf} from './codeGroups';
import {type Recording,type Assignment} from './model';
import {displayClipRange,sourceKey} from './clipEditing';

export function AlternativeCount({count}:{count:number}){
  return count?<small className="alt-key">{count} clip alternative{count===1?'':'s'}</small>:null;
}

export function LiveBar({track,top,height}:{track:TrackProps;top:number;height:number}){
  const {live,view,time}=track;
  if(!live)return null;
  return <i className="rt-live-mark" aria-label={'Coding '+live.code.label}
    style={{top,height,background:live.code.color,left:position(view,Math.max(view.start,live.start)),
      right:'clamp(0%, calc(100% - var(--live-head, '+position(view,time)+')), 100%)'}}/>;
}

export function CodingLane({track,marks,showLive,children}:{track:TrackProps;marks:Mark[];showLive:boolean;children:(mark:Mark,top:number)=>React.ReactNode}){
  const {bars,count}=codingLanes(marks,track.view,showLive?track.live?.start:undefined,track.time);
  return <RangeStrip track={track} height={Math.max(1,count)*22+8}>
    {bars.map(({mark,lane})=>mark?children(mark,7+lane*22):<LiveBar key="live" track={track} top={7+lane*22} height={16}/>)}
  </RangeStrip>;
}

export function GroupTrack({trim,row,track,start,end,recordings,tags,expanded,toggle,selected,select,width,hover,highlighted,primaryLabels}:{
  trim:Trim;primaryLabels:Map<string,string>;highlighted?:string;row:Lane;tags:Map<string,Assignment>;start:number;end:number;track:TrackProps;recordings:Recording[];width:number;
  expanded:boolean;toggle:()=>void;selected:string;select:(id:string,t:number)=>void;hover:(id:string)=>void
}){
  const duration=Math.max(.001,end-start);
  // Expanded alternatives have their own tracks. In the regular view
  // each mark uses its actual times, even within an alternative group.
  const tracks:Mark[][]=[[]];
  let count=0;
  for(const mark of row.marks){
    const rel=tags.get(mark.assignmentId)?.relation;
    const rank=rel?.kind==='choice'?rel.rank:0;
    if(rank>0)count++;
    const index=expanded?rank:0;
    (tracks[index]??=[]).push(mark);
  }
  const action=(expanded?'Collapse':'Expand')+' alternatives for '+row.label;
  return <>{tracks.map((marks,i)=>{
    const single=i&&marks.length===1?marks[0]:undefined;
    const primary=single&&primaryLabels.get(tags.get(single.assignmentId)?.relation?.id??'');
    const showLive=i===0&&!!track.live&&streamKey(track.live.code)===row.key;
    return <div className="track-line rel-track" key={i}>
      <div className="track-name">{i?<span className="lane-child">{single?<>{single.code.label}<small>Alternative to {primary||"primary"}</small></>:'Alternative '+i}</span>:count?
        <button className="lane-disclosure" aria-expanded={expanded} aria-label={action} title={action} onClick={toggle}>
          <ChevronRight size={14}/><span>{row.label}<AlternativeCount count={count}/></span>
        </button>:row.label}</div>
      <CodingLane track={track} marks={marks} showLive={showLive}>
      {(m,top)=>{
        const {assignmentId:id,clip,code}=m;
        const rel=tags.get(id)?.relation;
        const alt=rel?.kind==='choice'&&!!rel.rank;
        const label=(rel?.kind==='choice'?(alt?'Alternative to '+(primaryLabels.get(rel.id)||'primary')+' on this clip':'Primary')+' · ':'')+bookOf(code)+' · '+code.label+' · '+displayClipRange(clip)+' · '+sourceKey(recordings,clip);
        const pixels=(Math.min(end,clip.end??clip.start)-Math.max(start,clip.start))*width/duration;
        return <TimelineMark caption={pixels>=62?code.label:undefined} key={id} {...{trim,id,clip,label,hover,select}} left={start} right={end} selected={selected===id}
          className={(clip.end===undefined?'track-point':'track-bar')+(alt?' rel-alt':'')+(highlighted&&rel?.id===highlighted?' rel-match':'')}
          style={{height:16,top,background:code.color}}/>;
      }}
      </CodingLane>
    </div>
  })}</>
}

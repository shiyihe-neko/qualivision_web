import {RangeStrip,type TrackProps} from './RangeTimeline';
import {codingLanes,position} from './rangeTools';
import {TimelineMark,type Trim} from './TimelineMark';
import React from 'react';
import {ChevronRight} from 'lucide-react';
import {type Lane,type Mark,bookOf} from './codeGroups';
import {type Recording,type Assignment} from './model';
import {displayClipRange,sourceKey} from './clipEditing';

export function AlternativeCount({count}:{count:number}){
  return count?<small className="alt-key">{count} alternative{count===1?'':'s'}</small>:null;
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

export function GroupTrack({completion,trim,row,track,start,end,recordings,tags,expanded,toggle,selected,select,width,hover,highlighted,primaryLabels}:{
  completion:React.ReactNode;trim:Trim;primaryLabels:Map<string,string>;highlighted?:string;row:Lane;tags:Map<string,Assignment>;start:number;end:number;track:TrackProps;recordings:Recording[];width:number;
  expanded:boolean;toggle:()=>void;selected:string;select:(id:string,t:number)=>void;hover:(id:string)=>void
}){
  const duration=Math.max(.001,end-start);
  const marks=expanded?row.marks:row.marks.filter(m=>!m.choice?.rank);
  const count=row.marks.filter(m=>m.choice?.rank).length;
  const showLive=!!track.live&&row.codes.some(c=>c.id===track.live?.code.id);
  const action=(expanded?'Collapse':'Expand')+' alternatives for '+row.label;
  return <div className="track-line rel-track">
      <div className="track-name"><div className="tl-book-options">
        {completion}
        {count>0&&<button className="lane-disclosure" aria-expanded={expanded} aria-label={action} title={action} onClick={toggle}>
          <ChevronRight size={14}/><AlternativeCount count={count}/>
        </button>}
      </div></div>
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
    </div>;
}

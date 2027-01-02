import type {Panels} from './WorkspaceLayout';
import {retime} from './clipRelations';
import {TimelineMark,type Trim} from './TimelineMark';
import {timeWindow,transcriptBars} from './timelineTools';

import type {WorkspaceRange} from './WorkspaceRanges';
import {RangeStrip,ClockField,type TrackProps} from './RangeTimeline';
import {RangeCodePicker} from './RangeCodePicker';
import {intersectsCut} from './workspaceCuts';
import {clamp} from './timelineTools';
import {durationLabel,codingLanes,seekInRange} from './rangeTools';
import {Minus,Plus,TextQuote,ChevronsDownUp,ChevronsUpDown,Download,Repeat,Search,Tag,Trash2,X,ZoomIn} from 'lucide-react';
import {CodeButton,TimelineCodes,type CodingAction} from './TimelineCodes';
import {GroupTrack,AlternativeCount,CodingLane,LiveBar} from './GroupTrack';
import './clipChoices.css';
import './plans.css';
import {comparisonMarks} from './clipChoices';
import {useView,useTimelineLayout} from './useView';
import {RecodeNotice} from './RecodePicker';
import {ClipEditor} from './ClipEditor';
import {codePath,sourceKey,displayClipRange} from './clipEditing';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ChevronRight,BookOpen,Undo2} from 'lucide-react';
import {evidenceCSV} from './sourceEvidence';
import {Study,Code,Evidence,Recording,Observation,clock,download,taskLabel} from './model';
import {bookOf,workspaceRows,layoutKeys,timelineLayouts,type TimelineLayout} from './codeGroups';
import {evidenceBooks,evidenceQuery,evidenceSummary} from './evidenceSearch';
import {textFileLabel} from './recordingEvidence';
import './evidenceList.css';
import type {Playback} from './playback';
import {RelatedEvidence} from './RelatedEvidence';
import {CodeOptions,EvidenceBook,EvidenceSearch} from './EvidenceControls';
import Help from './Help';
import './codingViews.css';
import type {RecordItem} from './sourceEvidence';
import type {RenderMatch} from './EvidenceMatch';

type Shared={study:Study;codes:Code[];clips:Evidence[]};
type TimelineProps=Omit<Shared,'codes'> & {focused:boolean;cuts:{start:number;end:number}[];panels:Panels;book:string;recordings:Recording[];commit:(next:Study)=>void;undo?:()=>void;selectMark:(t:number,id:string)=>void;clearMark:(id:string)=>void;start:number;end:number;time:number;seek:(t:number)=>void;children:React.ReactNode;
  transcriptRows:RecordItem[];openText:(row:RecordItem,t:number)=>void;pause:()=>void;notify:(s:string)=>void;
  range:WorkspaceRange;action:CodingAction; completion:(name:string)=>React.ReactNode; controls:React.ReactNode;toolsOpen:boolean;setup:(viewPicker:React.ReactNode)=>React.ReactNode;
};
function BookTitle({name}:{name:string}){
  return <strong className="tl-book-title"><BookOpen aria-hidden size={15}/>{name}</strong>;
}

// TODO(AI): Offer opt-in code and boundary suggestions during playback, flag
// potentially missed clips and learn from corrections. Suggestions remain
// separate from evidence until explicitly accepted by the coder.
export function CodingTimeline({focused,range,cuts,panels,transcriptRows,openText,pause,notify,study,book,clips,start:begin,end:limit,time,seek,children,recordings,commit,undo,selectMark,clearMark,action,completion,controls,toolsOpen,setup}:TimelineProps){
  const [mode,setMode]=useTimelineLayout(study.id);
  const [collapsed,setCollapsed]=useState<Set<string>>(new Set());
  const [selected,setSelected]=useState('');
  const [editing,setEditing]=useState(false);
  const [picker,setPicker]=useState<'live'|'whole'>();
  const {selection,selectTime,clearSelection,live}=range;
  const tracks=useRef<HTMLDivElement>(null);
  // Update only the playhead and draft fill at frame rate. Persist a mark once,
  // when the second click or the end of the selection finishes the interval.
  const readTime=useRef(range.readTime);
  readTime.current=range.readTime;
  const [hover,setHover]=useState('');
  const editor=useRef<HTMLDivElement>(null),ruler=useRef<HTMLDivElement>(null);
  const [width,setWidth]=useState(600);
  const [zoom,setZoom]=useState(1),[center,pan]=useState(time);
  const zoomMax=Math.min(256,Math.max(1,(limit-begin)/.5));
  const factor=focused?Math.min(zoom,zoomMax):1;
  const {left:start,right:end,span:duration}=timeWindow(begin,limit,factor,center);
  useEffect(()=>{
    const node=tracks.current;
    if(!node||!range.playing)return;
    let frame=0;
    const draw=()=>{
      node.style.setProperty('--live-head',100*(readTime.current()-start)/duration+'%');
      frame=requestAnimationFrame(draw);
    };
    draw();
    return ()=>{cancelAnimationFrame(frame);node.style.removeProperty('--live-head')};
  },[range.playing,start,duration,mode,book]);
  const scale=(next:number)=>{pan(time>=start&&time<=end?time:(start+end)/2);setZoom(Math.min(zoomMax,Math.max(1,next)))};
  useEffect(()=>{if(factor>1&&(time<start||time>end))pan(time)},[time,focused]);
  const quotes=useMemo(()=>transcriptBars(transcriptRows,book,'',start,end,duration*7/width),[transcriptRows,book,start,end,width]);
  const trim:Trim={study,begin,limit,pause,editing:editing||!!action.pendingId,save:(id,from,to)=>{
    const tag=study.assignments.find(a=>a.id===id);
    if(!tag)return;
    try{
      if(intersectsCut(cuts,from,to))return notify('Switch to Original to edit excluded time.');
      commit(retime(study,tag,tag.codeId,from,to,limit));
      notify('Clip updated · '+clock(from)+(to!==undefined?'–'+clock(to):''));
    }catch(error){notify(error instanceof Error?error.message:'Check the clip boundaries.')}
  }};

  const percent=(t:number)=>100*(t-start)/duration+'%';
  const display=useMemo(()=>{
    const byId=new Map(clips.map(c=>[c.id,c]));
    const items=comparisonMarks(study,study.assignments.flatMap(tag=>{
      const clip=byId.get(tag.evidenceId);return clip?[{clip,tag}]:[];
    }));
    return {...study,assignments:items.map(m=>m.tag)};
  },[study,clips]);
  const tags=useMemo(()=>new Map(display.assignments.map(a=>[a.id,a])),[display]);
  const primaryLabels=useMemo(()=>{
    const names=new Map(study.codes.map(c=>[c.id,c.label]));
    const primary=new Map<string,string>();
    for(const a of study.assignments)if(a.relation?.kind==='choice'&&a.relation.rank===0)
      primary.set(a.relation.id,names.get(a.codeId)??'');
    return primary;
  },[study.assignments,study.codes]);
  const rows=useMemo(()=>workspaceRows(display,book,clips,mode),[display,clips,mode,book]);
  const hasTracks=rows.length>0||quotes.length>0;
  useEffect(()=>{
    if(!ruler.current)return;
    const observer=new ResizeObserver(([entry])=>setWidth(Math.max(1,entry.contentRect.width)));
    observer.observe(ruler.current);return ()=>observer.disconnect();
  },[mode,book,hasTracks,focused]);
  const marks=useMemo(()=>rows.flatMap(r=>r.marks),[rows]);
  const visible=useMemo(()=>new Set(marks.map(m=>m.assignmentId)),[marks]);
  const solo=!focused&&!toolsOpen&&mode==='stream'&&rows.length===1&&!quotes.length&&
    !marks.some(m=>{const rel=tags.get(m.assignmentId)?.relation;return rel?.kind==='choice'&&rel.rank>0});
  const active=marks.find(m=>m.assignmentId===selected);
  const preview=marks.find(m=>m.assignmentId===hover);
  const focus=active??preview;
  const relation=focus&&tags.get(focus.assignmentId)?.relation;
  const highlighted=relation?.kind==='choice'?relation.id:undefined;
  const clear=()=>{clearMark(selected);setSelected('');setHover('')};
  const dismiss=()=>{clear();clearSelection()};
  const track:TrackProps={
    limits:{start:begin,end:limit},view:{start,end},range:selection??{start:begin,end:limit},
    selected:!!selection,time,seekOnly:!focused,pending:!!action.pendingId||editing,seek,live,
    clearMark:clear,
    update:(next,edge)=>{clear();selectTime(next);seek(next[edge])}
  };
  function overview(){
    const {bars,count}=codingLanes(marks,track.view,live?.start,time);
    if(!count)return null;
    const step=Math.min(5,16/count);
    const height=step>=3?step-1:step*.8;
    return <div className="tl-overview" aria-hidden="true" style={{height:(count-1)*step+height}}>
      {bars.map(({mark,lane,from,to})=>mark?<i key={mark.assignmentId} style={{background:mark.code.color,
        left:percent(from),width:100*(to-from)/duration+'%',top:lane*step,height}}/>:
        <LiveBar key="live" track={track} top={lane*step} height={height}/>)}
    </div>;
  }
  function adjust(edge:'start'|'end',value:number){
    if(!selection||live)return;
    const t=edge==='start'?clamp(value,begin,selection.end-.001):clamp(value,selection.start+.001,limit);
    track.update({...selection,[edge]:t},edge);
    if(t<start||t>end)pan(t);
  }
  const canSearch=range.codes.length>0&&!action.disabled&&!action.pendingId&&!editing;
  const previewBlocked=!!selection&&intersectsCut(cuts,selection.start,selection.end);
  const select=(id:string,t:number)=>{
    if(live)return;
    if(id===selected){clear();return}
    // The brush is a playback boundary. Inspecting a clip never moves it.
    selectMark(seekInRange(t,selection),id);
    const row=rows.find(r=>r.marks.some(m=>m.assignmentId===id&&m.choice?.rank));
    if(row&&collapsed.has(row.key))setCollapsed(prev=>{
      const next=new Set(prev);next.delete(row.key);return next;
    });
    setSelected(id);
  };
  useEffect(()=>{
    if(!active||live){if(selected)clear();return}
    if(!focused||editing)editor.current?.scrollIntoView({block:'nearest'});
  },[selected,active?.assignmentId,focused,editing,!!live]);
  async function removeSelection(){
    if(selection&&!live&&!editing&&!range.removeProblem&&await range.remove())clear();
  }
  const viewPicker=rows.length>0&&<select aria-label="Timeline view" title="By type separates time ranges and single points within each codebook" value={mode} onChange={e=>setMode(e.target.value as TimelineLayout)}>
        {layoutKeys.map(k=><option key={k} value={k}>{timelineLayouts[k]}</option>)}
      </select>;
  const ticks=[0,1,2,3,4].map(i=><span key={i}>{clock(start+duration*i/4)}</span>);
  const cutBands=cuts.filter(c=>c.start<end&&c.end>start).map(c=><i key={c.start} className="ws-cut-band"
    title={'Excluded from playback · '+clock(c.start)+'–'+clock(c.end)}
    style={{left:percent(Math.max(c.start,start)),width:100*(Math.min(c.end,end)-Math.max(c.start,start))/duration+'%'}}/>);
  const zoomControls=<div className="tl-zoom" role="group" aria-label="Timeline zoom">
      <span>{cuts.length?'Original time · Zoom':'Zoom'}</span>
      <button className="qv-icon-button" aria-label="Zoom out" title="Show more time" disabled={factor<=1} onClick={()=>scale(factor/2)}><Minus size={14}/></button>
      <input type="range" className="tl-scale" aria-label="Timeline zoom" min={0} max={Math.log2(zoomMax)} step="any" value={Math.log2(factor)}
        aria-valuetext={+factor.toFixed(1)+'×'} onChange={e=>scale(2**e.target.valueAsNumber)}/>
      <button className="qv-icon-button" aria-label="Zoom in" title="See finer detail around the current time" disabled={factor>=zoomMax} onClick={()=>scale(factor*2)}><Plus size={14}/></button>
      {factor>1&&<button className="qv-text-button tl-fit" title="Show the entire task" onClick={()=>scale(1)}>Show all</button>}
      {viewPicker}
    </div>;
  return <section {...panels.panel('coding')} data-folded={focused?false:panels.panel('coding')['data-folded']} className={'qv-panel qv-timeline coding-tracks tl-unified'+(focused?'':' tl-quick')} data-tools={toolsOpen} onKeyDown={e=>{if(picker)return;
      if(e.key==='Escape'&&live){e.stopPropagation();live.cancel();return}
      if((e.key==='Delete'||e.key==='Backspace')&&selection&&!live&&!active&&!editing&&!e.repeat&&
        (e.target as HTMLElement).matches('.rt-strip,.rt-handle')){
        e.preventDefault();void removeSelection();return;
      }
      if(e.key==='Escape'&&(active||selection)&&!editing){e.stopPropagation();if(active)clear();else dismiss()}
      if((e.key==='Delete'||e.key==='Backspace')&&active&&!editing&&!live&&!e.repeat&&(e.target as HTMLElement).matches('.track-bar[aria-pressed=true],.track-point[aria-pressed=true]')){
        e.preventDefault();editor.current?.querySelector<HTMLButtonElement>('.remove-mark')?.click()
      }}}>
    <header className="wp-header" {...(focused?{}:panels.header('coding'))}>
      {!focused&&panels.fold('coding')}<strong>Annotations</strong>
      <div className="track-heading">
        <Help label="Coding timeline">{focused
          ? 'Drag to select. Use Code entire range to tag the selection, or click a code to start and stop as you play. Click to seek without losing the selection. Delete range removes the selected time and its video coding. Undo restores both.'
          : 'Click a code to start, then click it again to finish. Point codes mark one instant. Drag a block or its edges to adjust it. Click a block to edit or delete it. Check Complete under a codebook when you finish this task. Review changes in Evidence or Codebook. Use Select range in Recordings to zoom, code a whole range or exclude time.'}</Help>
      </div>
      {focused&&zoomControls}
      <div className="wp-toolbar">
        {canSearch&&!selection&&(focused||toolsOpen||range.codes.length>=8)&&<button className="qv-icon-button" aria-label="Find code" title="Search codes, codebooks and definitions" onClick={()=>{pause();setPicker('live')}}><Search size={15}/></button>}
        {undo&&!live&&<button className="qv-icon-button" aria-label="Undo" title="Undo" onClick={()=>{clear();undo()}}><Undo2 size={15}/></button>}
        {controls}
      </div>{!focused&&panels.grip('coding')}
    </header>
    {picker&&<RangeCodePicker range={track.range} codes={range.codes} live={picker==='live'}
      used={c=>picker==='whole'&&range.applied.has(c.id)}
      apply={picker==='whole'?range.assignEntireRange:action.activate} close={()=>setPicker(undefined)}/>}
    {setup(!focused&&viewPicker)}
    {factor>1&&<div className="tl-window">
      <span>Showing <b>{clock(start)} – {clock(end)}</b></span>
      <label>Pan<input type="range" aria-label="Pan visible time range" title="Move the time window without changing video playback"
        aria-valuetext={clock(start)+' to '+clock(end)} min={begin} max={limit-duration} step="any" value={start}
        onChange={e=>pan(Number(e.target.value)+duration/2)}/></label>
      {(time<start||time>end)&&<button className="qv-text-button" onClick={()=>pan(time)}>Go to playhead</button>}
    </div>}
    <div ref={tracks} className={'track-body tl-'+(mode==='type'?'stream tl-type':mode)+(hasTracks?'':' tl-empty')+(solo?' tl-solo':'')} key={JSON.stringify([mode,book])} aria-label="Code tracks">
      {solo&&<div className="tl-solo-codes"><div className="tl-book-options"><BookTitle name={rows[0].book}/>{completion(rows[0].book)}</div><TimelineCodes codes={rows[0].codes} all={study.codes} action={action}/></div>}
      {!focused?hasTracks&&<div className="track-line tl-quick-scale">
        <span/>
        <div ref={ruler} className={'track-ruler'+(cuts.length?' has-cuts':'')} title={cuts.length?'Original time · Click to seek':'Click to seek'}
          onClick={e=>{
            const rect=e.currentTarget.getBoundingClientRect();
            if(!track.pending)clear();
            seek(start+duration*clamp((e.clientX-rect.left)/rect.width,0,1));
          }}>{ticks}{cutBands}</div>
      </div>:<div className="track-line tl-brush">
        <span className="tl-brush-label">{selection?'Selection':live?'Coding…':'Drag to select'}</span>
        <div ref={ruler}>
          <RangeStrip track={track} selection height={42}>
            <div className="track-ruler">{ticks}</div>
            {overview()}
            {cutBands}
            {selection&&(['start','end'] as const).map(edge=>selection[edge]>=start&&selection[edge]<=end&&
              <input key={edge} disabled={!!live} type="range" className={'rt-handle '+edge} aria-label={'Selection '+edge}
                aria-valuetext={clock(selection[edge])} min={start} max={end} step="any" value={selection[edge]}
                onChange={e=>adjust(edge,e.target.valueAsNumber)}/>)}
          </RangeStrip>
        </div>
        {selection&&<div className="tl-selection">
          <button className="qv-icon-button" aria-label="Repeat selection" aria-pressed={range.repeat} title="Repeat selection" disabled={previewBlocked} onClick={()=>range.setRepeat(!range.repeat)}><Repeat size={14}/>Repeat selection</button>
          <ClockField disabled={!!live} label="Start" time={selection.start} change={v=>adjust('start',v)}/>
          <span>–</span><ClockField disabled={!!live} label="End" time={selection.end} change={v=>adjust('end',v)}/>
          <span>{selection.end-selection.start>=1&&Math.floor(selection.end)-Math.floor(selection.start)!==Math.round(selection.end-selection.start)?'≈ ':''}{durationLabel(selection.end-selection.start)}</span>
          <button className="qv-icon-button" title="Zoom to selection" aria-label="Zoom to selection" onClick={()=>{
            pan((selection.start+selection.end)/2);setZoom(Math.min(zoomMax,Math.max(1,(limit-begin)/((selection.end-selection.start)*1.15))));
          }}><ZoomIn size={15}/></button>
          {live?<div className="tl-live-state">
            <span style={{background:live.code.color}}/>{live.code.label} · {range.playing?clock(Math.max(0,time-live.start)):'Started at '+clock(live.start)}
            <button className="qv-icon-button" aria-label="Cancel segment" title="Cancel segment (Esc)" onClick={live.cancel}><X size={14}/></button>
          </div>:<>
            {canSearch&&<button className="qv-text-button tl-whole" title="Choose a code for the entire selection" onClick={()=>{pause();setPicker('whole')}}><Tag size={13}/>Code entire range</button>}
            <button className="qv-text-button tl-delete-range" title={range.removeProblem||'Remove the selected time and its video coding from this task'} disabled={!!range.removeProblem||editing} onClick={removeSelection}><Trash2 size={13}/>Delete range</button>
            <button className="qv-icon-button" aria-label="Clear selection" title="Clear selection (Esc)" onClick={dismiss}><X size={15}/></button>
          </>}
        </div>}
      </div>}
      {quotes.length>0&&<div className="track-line tl-passages">
        <div className="track-name"><TextQuote size={14}/>Transcript</div>
        <div className="track-strip" style={{height:Math.max(...quotes.map(q=>q.lane+1))*18+8}}>
          {quotes.map(({row,from,to,lane,code})=><button key={row.id} title={code.label+' · '+clock(row.timing!.start)+'–'+clock(row.timing!.end)+' · '+row.quote}
            aria-label={'Open transcript · '+code.label+' · '+clock(row.timing!.start)+'–'+clock(row.timing!.end)} onClick={()=>{if(editing||live){notify('Finish the active mark first.');return}dismiss();openText(row,row.timing!.start<begin?begin:row.timing!.start)}}
            style={{backgroundColor:code.color,left:percent(from),width:100*(to-from)/duration+'%',top:6+lane*18}}/>)}
          {time>=start&&time<=end&&<i className="qv-playhead" style={{left:percent(time)}}/>}
        </div>
      </div>}
      {rows.map((row,i)=><div key={row.key} className="track-group">
        {mode!=='stream'&&(!i||rows[i-1].book!==row.book)&&<div className="cr-lane-title"><div className="tl-book-options"><BookTitle name={row.book}/>{completion(row.book)}</div></div>}
        {mode!=='code'?<>
          <GroupTrack completion={mode==='stream'&&!solo&&completion(row.book)} {...{trim,row,recordings,track,selected,start,end,tags,width,select,highlighted,primaryLabels}} hover={setHover} expanded={!collapsed.has(row.key)}
            toggle={()=>{
              if(active?.choice?.rank&&row.marks.includes(active))clear();
              setCollapsed(prev=>{const next=new Set(prev);if(!next.delete(row.key))next.add(row.key);return next});
            }}/>
          {!solo&&<div className="track-line tl-actions">
            {mode==='type'?<strong className="tl-kind">{row.label}</strong>:<BookTitle name={row.book}/>}
            <TimelineCodes codes={row.codes} all={study.codes} action={action}/>
          </div>}
        </>:<>
          <div className="track-line">
            <div className="tl-code-label">
              <CodeButton code={row.codes[0]} action={action} all={study.codes}/>
              <AlternativeCount count={row.marks.filter(m=>{
                const rel=tags.get(m.assignmentId)?.relation;
                return rel?.kind==='choice'&&rel.rank>0;
              }).length}/>
            </div>
            <CodingLane track={track} marks={row.marks} showLive={row.codes[0].id===live?.code.id}>
              {({assignmentId,clip,code},top)=>{
                const rel=tags.get(assignmentId)?.relation;
                const label=(rel?.kind==='choice'?rel.rank?'Alternative to '+(primaryLabels.get(rel.id)||'primary')+' on this clip · ':'Primary · ':'')+codePath(study,code)+' · '+displayClipRange(clip)+' · '+sourceKey(recordings,clip);
                return <TimelineMark key={assignmentId} {...{trim,clip,label,select}} id={assignmentId} hover={setHover} left={start} right={end} selected={selected===assignmentId}
                  className={(clip.end===undefined?'track-point':'track-bar')+(rel?.kind==='choice'&&rel.rank?' rel-alt':'')+(highlighted&&rel?.id===highlighted?' rel-match':'')}
                  style={{background:code.color,height:16,top}}/>;
              }}
            </CodingLane>
          </div>
        </>}
      </div>)}
    </div>
    {active&&!live&&<div className="tl-clip-editor" ref={editor}><ClipEditor onEditing={setEditing} visible={visible} select={id=>{const clip=study.evidence.find(e=>e.id===tags.get(id)?.evidenceId);if(clip)select(id,clip.start)}} key={active.assignmentId+active.code.id+displayClipRange(active.clip)+JSON.stringify(tags.get(active.assignmentId)?.relation)} assignmentId={active.assignmentId} {...{study,time,recordings,commit}} limit={limit} close={clear}/></div>}
    {children}
    {panels.resize(hasTracks?'coding':'notes')}
  </section>
}

type EvidenceProps=Shared & {inspection?:React.ReactNode;reviews:React.ReactNode;pause:()=>void;playback:Playback;origin:Observation;tags:string[];open:(row:RecordItem)=>void;rows:RecordItem[];openText:(r:RecordItem)=>void;excerpts:RecordItem[];renderMatch:RenderMatch;renderClip:(e:Evidence,group?:Code)=>React.ReactNode;filter:string;setFilter:(value:string)=>void};
export function EvidenceList({inspection,reviews,study,origin,tags,open,pause,playback,clips:availableClips,codes,excerpts:availableText,rows,openText,renderMatch,renderClip,filter,setFilter}:EvidenceProps){
  const [related,setRelated]=useState(false);
  const [source,pick]=useState('');
  const [query,setQuery]=useState('');
  const [expanded,setExpanded]=useState<Set<string>>(new Set());
  const [mode,setMode]=useView(study.id,'evidence',['code','time'] as const);
  const sources=Array.from(new Set(rows.map(r=>r.source)));
  const selected=sources.includes(source as RecordItem['source'])?source:'';

  const active=!!(query.trim()||selected||filter!=='all');
  const exportRows=useMemo(()=>{
    const matches=evidenceQuery(query);
    const clipSet=new Set(availableClips.map(e=>e.id)),textSet=new Set(availableText),codeSet=new Set(codes.map(c=>c.id));
    return rows.filter(r=>(!selected||r.source===selected)&&matches(r)&&
      (r.clip?clipSet.has(r.clip.id)&&r.code&&codeSet.has(r.code.id)&&(filter==='all'||filter===r.code.id):textSet.has(r)));
  },[rows,availableClips,availableText,codes,selected,query,filter]);
  if(related)return <RelatedEvidence {...{study,origin,tags,open,pause,playback}} seed={exportRows} close={()=>setRelated(false)}/>;
  const visible=new Set(exportRows.flatMap(r=>r.clip?[r.clip.id]:[]));
  const clips=availableClips.filter(c=>visible.has(c.id));
  const excerpts=exportRows.filter(r=>r.annotation);
  const notes=excerpts.filter(r=>!r.code);
  const groups=codes.map(code=>{
    const marked=new Set(exportRows.filter(r=>r.code?.id===code.id&&r.clip).map(r=>r.clip!.id));
    return {code,clips:clips.filter(c=>marked.has(c.id)),quotes:excerpts.filter(r=>r.code?.id===code.id)};
  }).filter(g=>g.clips.length||g.quotes.length);
  const books=evidenceBooks(groups,g=>g.code);
  const used=new Set(rows.map(r=>r.code?.id));
  const usedCodes=codes.filter(c=>used.has(c.id)||c.id===filter);
  const showBooks=new Set(study.codes.filter(c=>!c.deletedAt&&!c.archived).map(bookOf)).size>1||books.some(b=>b.book!=='Main');
  const summary=evidenceSummary(clips.length,excerpts.length-notes.length,notes.length);
  const allOpen=groups.every(g=>expanded.has(g.code.id));
  const reset=()=>{pick('');setFilter('all');setQuery('')};
  const textRows=(quotes:RecordItem[])=>quotes.length>0&&<div className="em-excerpts">
    {quotes.map(r=><div key={r.id} className="em-excerpt">
      <div className="ev-passage">
        <button className="qv-text-button" title={[r.material?textFileLabel(r.material):r.file,r.range,r.recordingIds.length?r.recording:''].filter(Boolean).join(' · ')}
          aria-label={'Open source · '+r.file+' '+r.range} onClick={()=>openText(r)}>
          {r.source==='Other text'&&r.material?textFileLabel(r.material):r.source} ↗
        </button>
        {!r.code&&<strong>Note</strong>}
        {r.code&&mode==='time'&&<strong><i style={{background:r.code.color}}/>{showBooks&&bookOf(r.code)+' · '}{r.code.label}</strong>}
        {r.quote&&<blockquote>“{r.quote}”</blockquote>}
      </div>
      {r.memo&&<small>{r.memo}</small>}
      {r.linkedTasks?.map(t=><small key={t.id}>Linked to this task · {taskLabel(study,t.task)}</small>)}
      {renderMatch(r,selected?undefined:visible)}
    </div>)}
  </div>;
  return <section className="qv-panel qv-workspace-evidence" aria-label="Evidence">
    <header className="qv-panel-heading">
      <strong>Evidence</strong>
      {summary&&<span className="ev-count">{summary}</span>}
      <Help label="Evidence">A clip with several codes appears under each one and counts once in the total. Review codebook changes here. After replacing a code, choose Review similar clips to update selected matches.</Help>
      <button className="qv-text-button" onClick={()=>setRelated(true)}><Search size={15}/>Find similar</button>
      {mode==='code'&&groups.length>1&&<button className="qv-icon-button" aria-label={allOpen?'Collapse all':'Expand all'}
        onClick={()=>setExpanded(new Set(allOpen?[]:groups.map(g=>g.code.id)))}>{allOpen?<ChevronsDownUp size={16}/>:<ChevronsUpDown size={16}/>}</button>}
      <button aria-label="Export evidence CSV" title="Export evidence CSV" className="qv-icon-button" disabled={!exportRows.length} onClick={()=>download('qualivision-evidence.csv',evidenceCSV(exportRows,rows),'text/csv')}><Download size={15}/></button>
    </header>
    {reviews}
    {inspection}
    <RecodeNotice area="evidence" taskId={origin.id}/>
    <section className="ev-tools">
      <EvidenceSearch value={query} change={setQuery}/>
      {sources.length>1&&<select aria-label="Evidence source" value={selected} onChange={e=>pick(e.target.value)}><option value="">All sources</option>{sources.map(s=><option key={s}>{s}</option>)}</select>}
      {(usedCodes.length>1||filter!=='all'||rows.some(r=>!r.code)&&usedCodes.length>0)&&<select aria-label="Filter evidence by code" value={filter} onChange={e=>{setFilter(e.target.value);if(e.target.value!=='all')setExpanded(new Set([e.target.value]))}}>
        <option value="all">All codes</option><CodeOptions codes={usedCodes}/>
      </select>}
      {active&&<button className="qv-text-button" onClick={reset}>Clear</button>}
      <div className="ev-order" role="group" aria-label="Evidence view">
        <button aria-pressed={mode==='code'} onClick={()=>setMode('code')}>By code</button>
        <button aria-pressed={mode==='time'} onClick={()=>setMode('time')}>By time</button>
      </div>
    </section>
    <div className="evidence-sections">
      {mode==='code'&&textRows(notes)}
      {!clips.length&&!excerpts.length&&<small>{active?'No matching evidence.':'No evidence yet.'}</small>}
      {mode==='time'?<div className="clip-grid">{[
        ...clips.map(clip=>({at:clip.start,id:clip.id,content:renderClip(clip)})),
        ...excerpts.map(r=>({at:r.timing?.start??Infinity,id:r.id,content:textRows([r])}))
      ].sort((a,b)=>a.at-b.at).map(entry=><React.Fragment key={entry.id}>{entry.content}</React.Fragment>)}</div>
      :books.map(({book,items:groups})=><section className="ev-book" key={book}>
        {showBooks&&<EvidenceBook name={book}/>}
        {groups.map(({code,clips:items,quotes})=>{
          const open=expanded.has(code.id);
          return <section key={code.id} className="clip-group">
            <button className="clip-summary" aria-expanded={open} onClick={()=>setExpanded(prev=>{
              const next=new Set(prev);if(open)next.delete(code.id);else next.add(code.id);return next;
            })}>
              <ChevronRight size={15}/><i style={{background:code.color}}/><strong>{code.label}{code.archived?' (archived)':''}</strong>
              <b>{evidenceSummary(items.length,quotes.length)}</b>
            </button>
            {open&&textRows(quotes)}{open&&items.length>0&&<div className="clip-grid">{items.map(e=>renderClip(e,code))}</div>}
          </section>
        })}
      </section>)}
    </div>
  </section>
}

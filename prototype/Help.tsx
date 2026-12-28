import React,{useId,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {CircleHelp} from 'lucide-react';
import './help.css';

export default function Help({label,children}:{label:string;children:React.ReactNode}){
  const id=useId(),anchor=useRef<HTMLSpanElement>(null),tip=useRef<HTMLDivElement>(null);
  const [open,setOpen]=useState(false);
  const pinned=useRef(false);
  const close=()=>{pinned.current=false;setOpen(false)};
  useLayoutEffect(()=>{
    if(!open)return;
    const place=()=>{
      if(!anchor.current||!tip.current)return;
      const rect=anchor.current.getBoundingClientRect(),box=tip.current;
      const left=Math.max(10,Math.min(innerWidth-box.offsetWidth-10,rect.left+rect.width/2-box.offsetWidth/2));
      const top=rect.bottom+8+box.offsetHeight<innerHeight-10?rect.bottom+8:rect.top-8-box.offsetHeight;
      box.style.left=left+'px';
      box.style.top=Math.max(10,top)+'px';
    };
    const outside=(e:Event)=>{if(!anchor.current?.contains(e.target as Node))close()};
    const escape=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}};
    place();
    window.addEventListener('resize',place);
    window.addEventListener('scroll',place,true);
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('keydown',escape,true);
    return ()=>{
      window.removeEventListener('resize',place);
      window.removeEventListener('scroll',place,true);
      document.removeEventListener('pointerdown',outside,true);
      document.removeEventListener('keydown',escape,true);
    };
  },[open,children]);
  const toggle=()=>{pinned.current=!pinned.current;setOpen(pinned.current)};
  return <span ref={anchor} role="button" tabIndex={0} className="qv-help" aria-label={label+' help'}
    aria-describedby={open?id:undefined} aria-expanded={open}
    onMouseEnter={()=>setOpen(true)} onMouseLeave={()=>{if(!pinned.current)close()}}
    onFocus={()=>setOpen(true)} onBlur={close}
    onClick={e=>{e.preventDefault();e.stopPropagation();toggle()}}
    onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();toggle()}}}>
    <CircleHelp size={15} aria-hidden="true"/>
    {open&&createPortal(<div ref={tip} role="tooltip" className="qv-help-tip" id={id}>{children}</div>,anchor.current?.closest('dialog')??document.body)}
  </span>;
}

export function AssignmentHeaders(){
  return <>
    <th>Link to<Help label="Link to">Who does this file belong to? A participant interview is shared across tasks. A recording transcript follows one video or audio file.</Help></th>
    <th>File type<Help label="File type">Choose how the file is used. A task can have several outcomes. Choose one Recording and mark the others as Additional recording. Select playback in Workspace.</Help></th>
    <th className="ba-outcome">In Outcomes<Help label="In Outcomes">Outcome files appear here automatically. You can also include interviews and other text, images or PDFs.</Help></th>
    <th>Assign to<Help label="Assign to">Select the task or recording. Participant and condition files are shared at their own level.</Help></th>
  </>;
}

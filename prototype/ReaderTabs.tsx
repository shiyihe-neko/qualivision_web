import React,{useLayoutEffect,useRef} from 'react';
import {X} from 'lucide-react';
import {compactFileName} from './recordingEvidence';

type Tab={id:string;name:string;path:string};
type Props={files:Tab[];active:string;primaryName?:string;panelId:string;select:(id:string)=>void;close:(id:string)=>void};

export default function ReaderTabs({files,active,primaryName,panelId,select,close}:Props){
  const strip=useRef<HTMLDivElement>(null);
  const root=useRef<HTMLDivElement>(null);
  const ids=['',...files.map(f=>f.id)];
  // Only scroll the file strip. The video and the Transcript tab stay in place.
  useLayoutEffect(()=>{
    const host=strip.current;
    const item=host?.querySelector<HTMLElement>('[data-current=true]');
    if(!host||!item)return;
    function reveal(host:HTMLElement,item:HTMLElement){
      const dx=item.offsetLeft-host.scrollLeft;
      if(dx<0)host.scrollLeft=item.offsetLeft;
      else if(dx+item.offsetWidth>host.clientWidth)host.scrollLeft=item.offsetLeft+item.offsetWidth-host.clientWidth;
    }
    reveal(host,item);
    const observer=new ResizeObserver(()=>reveal(host,item));
    observer.observe(host);
    observer.observe(item);
    return ()=>observer.disconnect();
  },[active,files.length]);
  function keyDown(e:React.KeyboardEvent<HTMLButtonElement>,id:string){
    const i=ids.indexOf(id);
    if(e.key==='Delete'&&id){e.preventDefault();close(id);return}
    const next=e.key==='Home'?0:e.key==='End'?ids.length-1:
      e.key==='ArrowRight'?(i+1)%ids.length:e.key==='ArrowLeft'?(i+ids.length-1)%ids.length:-1;
    if(next<0)return;
    e.preventDefault();
    root.current?.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus({preventScroll:true});
    select(ids[next]);
  }
  function tab(id:string,label:string,title?:string){
    return <button type="button" role="tab" className="sp-tab" aria-selected={active===id} aria-controls={panelId}
      tabIndex={active===id?0:-1} title={title||label} aria-label={label}
      onClick={()=>select(id)} onKeyDown={e=>keyDown(e,id)}>{compactFileName(label)}</button>;
  }
  return <div className="sp-tabs" ref={root} role="tablist" aria-label="Open files" onPointerDown={e=>e.stopPropagation()}>
    {tab('','Transcript',primaryName)}
    <div className="sp-strip" ref={strip}>
      {files.map(file=><div key={file.id} className="sp-file-tab" data-current={file.id===active}>
        {tab(file.id,file.name,file.path)}
        <button type="button" className="sp-close" title="Close tab" aria-label={'Close '+file.name}
          onClick={()=>close(file.id)}><X size={13}/></button>
      </div>)}
    </div>
  </div>;
}

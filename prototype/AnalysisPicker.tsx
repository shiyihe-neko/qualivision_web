import {taskMatchLabel} from './taskRepetitions';
import React,{useId,useLayoutEffect,useRef,useState} from 'react';
import {Check,ChevronDown,Search,type LucideIcon} from 'lucide-react';

type Option={id:string;label:string;disabled?:boolean;hint?:string;section?:string};
type Props={
  label:string;
  options:Option[];
  icon?:LucideIcon;
  all?:string;
  prefix?:string;
  hint?:string;
  summary?:string;
  note?:React.ReactNode;
} & ({
  multiple:true; value:string[]; change:(ids:string[])=>void;
  counts?:()=>Map<string,number>;
  selectionHeader?:React.ReactNode;resetSelection?:()=>void;
} | {
  multiple?:false; value:string; change:(id:string)=>void;
});

export function AnalysisPicker(props:Props){
  const {label,options,icon:Icon,all,prefix,hint,note}=props;
  const [open,setOpen]=useState(false);
  const [search,setSearch]=useState('');
  const root=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const panel=useRef<HTMLDivElement>(null);
  const id=useId();
  const values=props.multiple?props.value:props.value?[props.value]:[];
  const labels=React.useMemo(()=>new Map(options.map(o=>[o.id,o.label])),[options]);
  const names=values.map(key=>labels.get(key)??key);
  const text=props.summary??(names.length>1?names.length+' '+label.replace(/^Filter /,''):names[0]||all||label);
  const query=search.trim().toLocaleLowerCase();
  const matches=open?options.filter(o=>(o.label+' '+o.id).toLocaleLowerCase().includes(query)):[];
  const counts=open&&props.multiple?props.counts?.():undefined;

  function close(){
    setOpen(false);
    trigger.current?.focus({preventScroll:true});
  }
  function place(){
    const menu=panel.current,anchor=trigger.current;
    if(!menu||!anchor)return;
    const rect=anchor.getBoundingClientRect();
    const below=window.innerHeight-rect.bottom-12,above=rect.top-12;
    const up=below<Math.min(270,menu.scrollHeight)&&above>below;
    menu.style.maxHeight=Math.max(0,Math.min(340,up?above:below))+'px';
    menu.style.left=Math.max(6,Math.min(rect.left,window.innerWidth-menu.offsetWidth-6))+'px';
    menu.style.top=(up?rect.top-menu.offsetHeight-5:rect.bottom+5)+'px';
  }
  // Keep the menu anchored when a new selection changes the toolbar width.
  useLayoutEffect(()=>{if(open)place()});
  useLayoutEffect(()=>{
    if(!open)return;
    const outside=(e:Event)=>{if(!root.current?.contains(e.target as Node))setOpen(false)};
    const menu=panel.current!;
    const first=menu.querySelector<HTMLElement>('input[type=search],input[type=checkbox]:enabled,button[aria-pressed=true]')??menu.querySelector<HTMLElement>('button:enabled,input');
    first?.focus({preventScroll:true});
    if(first&&first.offsetTop>menu.clientHeight)first.scrollIntoView({block:'nearest'});
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('focusin',outside);
    window.addEventListener('resize',place);
    window.addEventListener('scroll',place,true);
    return ()=>{
      document.removeEventListener('pointerdown',outside,true);
      document.removeEventListener('focusin',outside);
      window.removeEventListener('resize',place);
      window.removeEventListener('scroll',place,true);
    };
  },[open]);
  function keyDown(e:React.KeyboardEvent){
    if(e.key==='Escape'&&open){e.preventDefault();close();return}
    if(e.target instanceof HTMLInputElement&&e.target.type==='radio')return;
    if(e.key!=='ArrowDown'&&e.key!=='ArrowUp')return;
    e.preventDefault();
    if(!open){setSearch('');setOpen(true);return}
    const rows=Array.from(panel.current!.querySelectorAll<HTMLElement>('button:enabled,input:enabled'));
    const index=rows.indexOf(e.target as HTMLElement);
    rows[(index+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length]?.focus();
  }
  return <div className="qa-picker-wrap" ref={root} onKeyDown={keyDown}>
    <button type="button" className="qa-picker" ref={trigger} aria-label={text===label?label:label+' · '+text}
      aria-expanded={open} aria-controls={open?id:undefined} data-filtered={!!all&&!!values.length}
      title={hint??(names.join(', ')||text)} onClick={()=>{setSearch('');setOpen(!open)}}>
      {Icon&&<Icon size={15}/>}
      {prefix&&<span className="qa-picker-prefix">{prefix}</span>}
      <span>{text}</span><ChevronDown size={14}/>
    </button>
    {open&&<div id={id} className="qa-pick-panel" ref={panel} role="group" aria-label={label}>
      {options.length>6&&<div className="qa-pick-search"><Search size={14}/>
        <input type="search" placeholder="Search…" aria-label={'Search '+label.replace(/^Filter /,'').toLowerCase()} value={search} onChange={e=>setSearch(e.target.value)}/>
      </div>}
      {note&&<div className="qa-pick-note">{note}</div>}
      {all&&(props.multiple?<div className="qa-pick-summary">
        {props.selectionHeader??<span>{values.length?values.length+' selected':all}</span>}
        <button type="button" className="qv-text-button" disabled={!props.resetSelection&&!values.length&&!search}
          aria-label={'Reset '+label.replace(/^Filter /,'').toLowerCase()}
          onClick={()=>{if(props.resetSelection)props.resetSelection();else props.change([]);setSearch('');panel.current?.querySelector<HTMLInputElement>('input')?.focus()}}>Reset</button>
      </div>:<button type="button" className="qa-pick-option" aria-pressed={!values.length}
        onClick={()=>{props.change('');close()}}>
        <Check size={15}/>{all}
      </button>)}
      {matches.map((o,index)=>{
        const checked=values.includes(o.id);
        if(!props.multiple)return <button type="button" key={o.id} className="qa-pick-option"
          disabled={o.disabled} aria-pressed={checked} title={o.hint} onClick={()=>{props.change(o.id);close()}}>
          <Check size={15}/><span>{o.label}</span>
        </button>;
        const count=counts?.get(o.id);
        const matchesLabel=counts?taskMatchLabel(count??0):undefined;
        return <React.Fragment key={o.id}>
          {o.section&&o.section!==matches[index-1]?.section&&<div className="ex-option-section">{o.section}</div>}
          <label className="qa-pick-option" data-empty={!!counts&&!count} title={o.hint}>
          <input type="checkbox" aria-description={matchesLabel} checked={checked} onChange={()=>props.change(checked?values.filter(v=>v!==o.id):[...values,o.id])}/>
          <span>{o.label}</span>
          {counts&&<small aria-hidden="true" title="Matching tasks with the other filters applied">{matchesLabel}</small>}
        </label></React.Fragment>;
      })}
      {!matches.length&&<div className="qa-pick-note">No matches</div>}
    </div>}
  </div>;
}

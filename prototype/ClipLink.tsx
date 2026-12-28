import React,{useState} from 'react';
import {Check,Link2} from 'lucide-react';
import {clipFragment} from './evidenceLinks';

export function ClipLink({project,id,compact=false}:{project:string;id:string;compact?:boolean}){
  const [status,set]=useState<'copied'|'manual'>();
  React.useEffect(()=>{
    if(status!=='copied'||!compact)return;
    const timer=setTimeout(()=>set(undefined),1800);
    return ()=>clearTimeout(timer);
  },[status,compact]);
  const label=status==='copied'?'Local link copied':'Copy local link';
  const url=new URL(location.pathname,location.origin);
  url.hash=clipFragment(project,id);
  const hint='Opens in a browser with this project. No files or permissions are shared.';
  return <span className="wp-link">
    <button type="button" title={status==='copied'?label:'Copy a link to this clip. Requires the same local project. No files are shared.'} aria-label={label} className={compact?'qv-icon-button':'qv-text-button'} onClick={async()=>{
      try{await navigator.clipboard.writeText(url.href);set('copied')}catch{set('manual')}
    }}>{compact&&status==='copied'?<Check size={16}/>:<Link2 size={compact?16:14}/>}{!compact&&label}</button>
    {!compact&&status&&<small role="status">{hint}</small>}
    {compact&&<span className="clip-link-status" role="status">{status==='copied'?label:''}</span>}
    {status==='manual'&&<input autoFocus aria-label="Local clip URL" value={url.href} readOnly onFocus={e=>e.target.select()}/>}
  </span>
}

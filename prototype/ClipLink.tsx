import React,{useState} from 'react';
import {Link2} from 'lucide-react';
import {clipFragment} from './evidenceLinks';

export function ClipLink({project,id}:{project:string;id:string}){
  const [status,set]=useState<'copied'|'manual'>();
  const url=new URL(location.pathname,location.origin);
  url.hash=clipFragment(project,id);
  const hint='Opens in a browser with this project. No files or permissions are shared.';
  return <span className="wp-link">
    <button type="button" title={hint} className="qv-text-button" onClick={async()=>{
      try{await navigator.clipboard.writeText(url.href);set('copied')}catch{set('manual')}
    }}><Link2 size={14}/>{status==='copied'?'Local link copied':'Copy local link'}</button>
    {status&&<small role="status">{hint}</small>}
    {status==='manual'&&<input autoFocus aria-label="Local clip URL" value={url.href} readOnly onFocus={e=>e.target.select()}/>}
  </span>
}

import React from 'react';
import {Bookmark,Radio,Square,X} from 'lucide-react';
import type {Code} from './model';
import {bookOf,localStream,streamKey,codeLabel} from './codeGroups';

export type CodingAction={
  activate:(code:Code)=>void;
  detach:(code:Code,parent:Code)=>void;
  disabled:boolean;
  pendingId?:string;
};

// Only a saved codebook parent belongs on a button. A choice belongs to a mark.
export function CodeButton({code,action,all,includeSummaries=true}:{code:Code;action:CodingAction;all:Code[];includeSummaries?:boolean}){
  if(code.synthesizedFrom)return <span className="rel-chip"><i style={{background:code.color}}/>{code.label} · Parent</span>;
  const label=codeLabel(code,all);
  const marking=action.pendingId===code.id;
  const hint=code.kind==='point'?'Mark at playhead':marking?'End segment':'Start segment at playhead';
  const parent=all.find(c=>c.id===code.parentId&&bookOf(c)===bookOf(code)&&localStream(c)===localStream(code));
  const summaries=includeSummaries&&all.filter(c=>!c.archived&&bookOf(c)===bookOf(code)&&c.synthesizedFrom?.includes(code.id));
  return <div className="tl-code-item">
    <button type="button" className={'qv-code-chip'+(marking?' recording':'')} aria-label={marking?label+' End segment':label} disabled={action.disabled||!!action.pendingId&&!marking&&code.kind==='interval'}
      title={[hint,code.label,code.definition].filter(Boolean).join(' · ')}
      style={{'--code-color':code.color} as React.CSSProperties} onClick={()=>action.activate(code)}>
      <span style={{background:code.color}}>{marking?<Square size={9} fill="currentColor"/>:code.kind==='point'?<Radio size={12}/>:<Bookmark size={12}/>}</span>
      <strong>{label}</strong>
    </button>
    {parent&&<button type="button" className="tl-parent-link" onClick={()=>action.detach(code,parent)}
      aria-label={'Remove '+parent.label+' as parent of '+code.label}
      title={'Make '+code.label+' independent. Clip alternatives stay the same.'}>
      <span>Parent · {parent.label}{parent.deletedAt?' (deleted)':parent.archived?' (archived)':''}</span><X size={11}/>
    </button>}
    {summaries&&summaries.map(c=><small key={c.id} className="tl-rollup" title="Included in this summary in Analysis">Summary · {c.label}</small>)}
  </div>;
}

export function TimelineCodes({codes,stream,action,all}:{codes:Code[];stream:string;action:CodingAction;all:Code[]}){
  // A choice can refer to another stream. Keep its button in its home stream.
  const ids=new Set(codes.filter(c=>streamKey(c)===stream).map(c=>c.id));
  const own=all.filter(c=>ids.has(c.id)&&!c.synthesizedFrom);
  const summaries=all.filter(c=>!c.archived&&c.synthesizedFrom?.some(id=>ids.has(id)));
  return <div className="tl-codes">
    {own.map(code=><CodeButton key={code.id} {...{code,action,all}} includeSummaries={false}/>)}
    {summaries.map(c=><small className="tl-rollup" key={c.id}>Analysis summary · {c.label} includes {own.filter(child=>c.synthesizedFrom!.includes(child.id)).map(child=>child.label).join(', ')}</small>)}
  </div>;
}

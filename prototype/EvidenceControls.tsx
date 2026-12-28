import React from 'react';
import {BookOpen,Search} from 'lucide-react';
import {codeLabel} from './codeGroups';
import type {Code} from './model';
import {evidenceBooks} from './evidenceSearch';

export function EvidenceBook({name}:{name:string}){
  return <h3 className="ev-book-title"><BookOpen size={15} aria-hidden/>{name}</h3>;
}

export function CodeOptions({codes,prefix=''}:{codes:Code[];prefix?:string}){
  return <>{evidenceBooks(codes,c=>c).map(({book,items})=>
    <optgroup key={book} label={'Codebook · '+book}>
      {items.map(c=><option key={c.id} value={prefix+c.id}>{codeLabel(c,codes)}{c.archived?' (archived)':''}</option>)}
    </optgroup>)}</>;
}

export function EvidenceSearch({value,change,related=false}:{value:string;change:(q:string)=>void;related?:boolean}){
  return <label className="ev-query"><Search size={15} aria-hidden/>
    <input type="search" value={value} onChange={e=>change(e.target.value)}
      aria-label={related?'Search matching evidence':'Search this task'}
      placeholder={related?'Search evidence, participants or tasks':'Search codes, excerpts or notes'}/>
  </label>;
}

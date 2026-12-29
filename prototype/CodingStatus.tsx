import React from 'react';
import {Circle,CheckCircle2} from 'lucide-react';
import type {CodingProgress} from './codingProgress';
import type {Observation} from './model';

type Props={coding:CodingProgress;task:Observation};

export function TaskStatus({coding,task}:Props){
  const state=coding.states.get(task.id);
  if(!state?.streams.length)return null;
  const books=coding.book?[coding.book]:state.streams;
  if(!coding.book&&state.complete&&books.length>1)return <span className="pf-book-status">
    <span data-complete="true" title={books.join(' · ')}><CheckCircle2 size={13} aria-hidden="true"/>Complete</span>
  </span>;
  return <span className="pf-book-status">{books.map(book=>{
    const complete=state.done.includes(book);
    const status=complete?'Complete':'Pending';
    const Icon=complete?CheckCircle2:Circle;
    return <span key={book} data-complete={complete} title={book+' · '+status} aria-label={book+' · '+status}>
      <Icon size={13} aria-hidden="true"/>{books.length===1?status:book}
    </span>;
  })}</span>;
}

export function TaskProgress({coding,tasks,size}:{coding:CodingProgress;tasks:Observation[];size:'overview'|'condition'|'person'|'detail'}){
  const {complete,total}=coding.summary(tasks);
  if(!total)return size==='overview'?<span className="pf-progress">No matching timed tasks</span>:null;
  const label=complete+' of '+total+(total===1?' task':' tasks')+' complete';
  return <span className={'pf-progress pf-progress-'+size} title={label+' · '+(coding.book||'All primary codebooks')}>
    <span className="pf-track" aria-hidden="true"><span style={{width:(100*complete/total)+'%'}}/></span>
    <span className="pf-ratio" aria-label={label}>{complete}/{total}{size!=='person'&&(total===1?' task':' tasks')}{size==='overview'&&' complete'}</span>
  </span>;
}

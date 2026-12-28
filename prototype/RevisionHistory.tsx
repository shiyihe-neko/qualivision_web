import React,{useState} from 'react';
import {ArrowRight,ChevronRight,GitCompareArrows} from 'lucide-react';
import type {Study,Code} from './model';
import {changeTitle,isKeyRevision,revisionSummary,Field,parentName,Version,versionDiff,versionsOf} from './revisionData';
import {bookOf} from './codeGroups';
import Help from './Help';
import {usageCounts,restoreDraft,type Usage} from './codeUsage';
import {count,Pager} from './CodeUsagePanel';
import './revisions.css';

const date=(at?:string)=>at&&Number.isFinite(Date.parse(at))?new Date(at).toLocaleString('en-US',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'}):'';

function Value({field,value,study,at}:{field:Field;value:string;study:Study;at?:string}){
  if(field==='Parent')return <>{parentName(study,value,at)}</>;
  if(field==='Color')return <span className="diff-color"><i style={{background:value}}/>{value}</span>;
  return <>{value||'—'}</>;
}

export default function RevisionHistory({study,code,select,initialVersion,usage:uses,inspect,restore}:{usage:Usage[];inspect:(n:number)=>void;restore:(c:Code)=>void;study:Study;code:Code;initialVersion?:number;select:(c:Code)=>void}){
  const versions=versionsOf(study,code);
  const initial=versions.findIndex(v=>v.code.version===initialVersion);
  const targetIndex=initial<0?versions.length-1:initial;
  const [to,setTo]=useState(targetIndex),[from,setFrom]=useState(targetIndex-1);
  const [all,setAll]=useState(false);
  const [expanded,expand]=useState(initial>=0);
  const [showAll,reveal]=useState(initial>=0&&!isKeyRevision(versions[initial],code.version));
  const [older,showOlder]=useState(initial>=0&&versions.length-initial>8);
  const visible=versions.map((v,i)=>({v,i})).reverse().filter(({v})=>showAll||isKeyRevision(v,code.version));
  const current=versions[to],base=versions[from];
  const diff=versionDiff(base?.code,current.code);
  const choose=(index:number)=>{
    if(index<0)return;
    if(versions.length-index>8)showOlder(true);
    setTo(index);setFrom(index-1);expand(true);
    if(!isKeyRevision(versions[index],code.version))reveal(true);
  };
  const [page,go]=useState(0);
  const [query,search]=useState('');
  const byVersion=new Map<number,Usage[]>();
  for(const r of uses)if(r.version&&!code.synthesizedFrom){
    if(!byVersion.has(r.version))byVersion.set(r.version,[]);
    byVersion.get(r.version)!.push(r);
  }
  const usage=(v:Version)=>{
    const {clips,quotes,participants}=usageCounts(byVersion.get(v.code.version)??[]);
    return [count(participants,'participant'),clips&&count(clips,'clip'),quotes&&count(quotes,'excerpt')].filter(Boolean).join(' · ');
  };
  const restorable=expanded&&!code.archived&&current.code.version!==code.version&&versionDiff(code,restoreDraft(study,code,current.code)).length>0;
  const changes=all?study.revisions.filter(r=>bookOf(r.after)===bookOf(code)&&[r.after.label,r.before?.label,r.reason,changeTitle({code:r.after,revision:r})].join(' ').toLowerCase().includes(query.trim().toLowerCase())).reverse():[];
  return <div className="revision-view">
    <div className="rev-top">
      <div role="group" aria-label="History scope">
        <button aria-pressed={!all} onClick={()=>setAll(false)}>This code</button>
        <button aria-pressed={all} onClick={()=>setAll(true)}>Whole codebook</button>
      </div>
      {!all&&<Help label="Code changes">Expand a change to see the reason, compare earlier settings or find evidence coded with those settings. Grouping clips does not change the code.</Help>}
    </div>
    {all?<><input type="search" className="cu-logsearch" aria-label="Find change" value={query} placeholder="Search code, change or reason" onChange={e=>{search(e.target.value);go(0)}}/><div className="rev-log">
      {!changes.length&&<small>No changes recorded for this codebook.</small>}
      {changes.slice(page*10,page*10+10).map(r=>{
        const target=study.codes.find(c=>c.id===r.codeId);
        const jump=()=>{
          if(!target)return;
          if(code.id===target.id){choose(versions.findIndex(v=>v.code.version===r.after.version));setAll(false)}
          else select(r.after);
        };
        return <button key={r.id} disabled={!target} onClick={jump}>
          <time>{date(r.at)}</time><i style={{background:r.after.color}}/>
          <span><strong>{r.after.label}</strong></span>
          <span>{revisionSummary(study,{code:r.after,revision:r})}</span><ArrowRight size={14}/>
        </button>;
      })}
    </div><Pager page={page} total={changes.length} change={go}/></>:<>

      <div className="rev-list">
        {study.revisions.filter(r=>r.merge?.targetId===code.id).reverse().map(r=>
          <section key={r.id}><button className="rev-summary" onClick={()=>select(r.after)}>
            <ArrowRight size={15}/><strong>Merged “{r.after.label}” into “{r.merge!.targetLabel}”</strong><span>View source history</span><time>{date(r.at)}</time>
          </button></section>)}
        {study.revisions.filter(r=>r.after.synthesizedFrom?.includes(code.id)&&!r.before?.synthesizedFrom?.includes(code.id)).reverse().map(r=>
          <section key={r.id}><button className="rev-summary" onClick={()=>select(r.after)}>
            <ArrowRight size={15}/><strong>Included in “{r.after.label}”</strong><span>Summary parent</span><time>{date(r.at)}</time>
          </button></section>)}
        {(older?visible:visible.slice(0,8)).map(({v,i})=>{
          const active=expanded&&i===to;
          const number=v.code.version;
          return <section key={number}>
            <button className="rev-summary" aria-expanded={active} onClick={()=>active?expand(false):choose(i)}>
              <ChevronRight size={15}/>
              <strong>{revisionSummary(study,v)}{number===code.version&&<small>Current</small>}</strong>
              <span>{byVersion.has(number)&&usage(v)}</span>
              <time>{date(v.revision?.at)}</time>
            </button>
            {active&&<div className="rev-expanded">
              {current.code.variantOf&&<p className="cu-note">Originally copied from {study.codes.find(c=>c.id===current.code.variantOf?.id)?.label??'another code'}. This code is independent.</p>}
              <div className="cu-version-actions">
                {!!byVersion.get(current.code.version)?.length&&<button className="qv-text-button" onClick={()=>inspect(current.code.version)}>View matching evidence <ArrowRight size={13}/></button>}
                {restorable&&<button className="qv-button" onClick={()=>restore(current.code)}>Restore these settings…</button>}
              </div>
              <div className="rev-comparison">
                {to>1&&<div className="rev-controls"><GitCompareArrows size={16}/>Compare with
                  <select aria-label="Compare with" value={from} onChange={e=>setFrom(+e.target.value)}>
                    {versions.slice(0,to).map((v,i)=><option key={i} value={i}>{i===to-1?'Previous change':revisionSummary(study,v)+(v.revision?' · '+date(v.revision.at):'')}</option>)}
                  </select>
                </div>}
                {current.revision?.reason&&<p className="rev-reason"><b>Reason</b>{current.revision.reason}</p>}
                <div className={'version-diff'+(base?'':' initial')}>
                  {!!base&&diff.length>0&&<div className="diff-row headings"><span>Field</span><span>{from===to-1?'Before':'Earlier'}</span><span>After</span></div>}
                  {diff.map(d=><div key={d.field} className="diff-row">
                    <b>{d.field}</b>
                    {base&&<span><Value study={study} field={d.field} value={d.before} at={base.revision?.at}/></span>}
                    <span><Value study={study} field={d.field} value={d.after} at={current.revision?.at}/></span>
                  </div>)}
                  {!diff.length&&<small>The settings match at both points.</small>}
                </div>
              </div>
            </div>}
          </section>
        })}
      </div>
      {visible.length>8&&<button className="qv-text-button rev-more" onClick={()=>showOlder(!older)}>{older?'Show latest 8':'Show '+(visible.length-8)+' older changes'}</button>}
      {(showAll||visible.length<versions.length)&&<button className="qv-text-button rev-more" onClick={()=>{reveal(!showAll);showOlder(!showAll);expand(false)}}>
        {showAll?'Show key changes only':'Show all '+versions.length+' changes · '+(versions.length-visible.length)+' minor '+(versions.length-visible.length===1?'edit':'edits')+' hidden'}
      </button>}
    </>}
  </div>
}

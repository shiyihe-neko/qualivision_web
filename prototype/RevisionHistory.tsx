import React,{useState} from 'react';
import {ArrowRight,ChevronRight,GitCompareArrows,GitMerge,GitBranch,Plus,Archive,RotateCcw,Pencil,Palette,Type,Layers,FileText} from 'lucide-react';
import type {Study,Code} from './model';
import {codeTimeline,changeTitle,isKeyRevision,revisionSummary,Field,parentName,Version,versionDiff,versionsOf} from './revisionData';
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

function EventLabel({study,v,related=false}:{study:Study;v:Version;related?:boolean}){
  const {code,revision:r}=v;
  const prev=r?.before;
  const changes=prev?versionDiff(prev,code):[];
  const moved=changes.some(d=>d.field==='Parent');
  const renamed=prev&&prev.label!==code.label;
  const recolored=prev&&prev.color!==code.color;
  const combined=code.synthesizedFrom&&!code.alternativeOf&&JSON.stringify(prev?.synthesizedFrom)!==JSON.stringify(code.synthesizedFrom);
  const Icon=r?.merge?GitMerge:combined?Layers:!prev?Plus:prev.archived!==code.archived?
    (code.archived?Archive:RotateCcw):moved?GitBranch:renamed?Type:recolored?Palette:
    changes.some(d=>d.field==='Definition')?FileText:Pencil;
  const tag=(label:string,color?:string)=><span className="rev-tag">{color&&<i style={{background:color}}/>}{label}</span>;
  const arrow=<ArrowRight size={14} aria-label="to"/>;
  const parent=(id?:string)=>tag(id?parentName(study,id,r?.at):'Top level');
  const action=r?.merge?'Merged':related?'Included in':combined?(prev?'Summary updated':'Combined'):changeTitle(v);
  return <>
    <span className="rev-icon" aria-hidden="true"><Icon size={15}/></span>
    <span className="rev-event">
      <span className="rev-action">{action}</span>
      {r?.merge?<>{tag(code.label,code.color)}{arrow}{tag(r.merge.targetLabel)}</>
        :combined&&!related?<>{code.synthesizedFrom!.map((id,i)=><React.Fragment key={id}>{i>0&&<Plus size={12}/>}{tag(parentName(study,id,r?.at))}</React.Fragment>)}{arrow}{tag(code.label,code.color)}</>
        :<>{prev&&(renamed||recolored)&&<>{tag(prev.label,prev.color)}{arrow}</>}{tag(code.label,code.color)}
          {prev&&moved&&<span className="rev-move">{parent(prev.parentId)}{arrow}{parent(code.parentId)}</span>}</>}
    </span>
  </>;
}

export default function RevisionHistory({study,code,select,initialVersion,usage:uses,inspect,restore}:{usage:Usage[];inspect:(n:number)=>void;restore:(c:Code)=>void;study:Study;code:Code;initialVersion?:number;select:(c:Code)=>void}){
  const versions=versionsOf(study,code);
  const initial=versions.findIndex(v=>v.code.version===initialVersion);
  const targetIndex=initial<0?versions.length-1:initial;
  const [to,setTo]=useState(targetIndex),[from,setFrom]=useState(targetIndex-1);
  const [all,setAll]=useState(false);
  const [expanded,expand]=useState(initial>=0);
  const [showAll,reveal]=useState(initial>=0&&!isKeyRevision(versions[initial],code.version));
  const [older,showOlder]=useState(initial>=0);
  const visible=codeTimeline(study,code,versions,showAll);
  const minor=versions.filter(v=>!isKeyRevision(v,code.version)).length;
  const current=versions[to],base=versions[from];
  const diff=versionDiff(base?.code,current.code);
  const choose=(index:number)=>{
    if(index<0)return;
    if(visible.findIndex(entry=>entry.index===index)>=8||!isKeyRevision(versions[index],code.version))showOlder(true);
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
  const term=query.trim().toLowerCase();
  const changes=all?study.revisions.filter(r=>{
    if(bookOf(r.after)!==bookOf(code))return false;
    const v={code:r.after,revision:r};
    return !term||[r.after.label,r.before?.label,r.reason,changeTitle(v),revisionSummary(study,v)].join(' ').toLowerCase().includes(term);
  }).reverse().sort((a,b)=>b.at.localeCompare(a.at)):[];
  return <div className="revision-view">
    <div className="rev-top">
      <div role="group" aria-label="History scope">
        <button aria-pressed={!all} onClick={()=>setAll(false)}>This code</button>
        <button aria-pressed={all} onClick={()=>setAll(true)}>Whole codebook</button>
      </div>
      {!all&&<Help label="History">Expand a change to see the reason, compare earlier settings or find evidence coded with those settings. Grouping clips does not change the code.</Help>}
    </div>
    {all?<><input type="search" className="cu-logsearch" aria-label="Find change" value={query} placeholder="Search code, change or reason" onChange={e=>{search(e.target.value);go(0)}}/><div className="rev-list rev-log">
      {!changes.length&&<small>{query.trim()?'No matching changes.':'No changes recorded for this codebook.'}</small>}
      {changes.slice(page*10,page*10+10).map(r=>{
        const target=study.codes.find(c=>c.id===r.codeId);
        const jump=()=>{
          if(!target)return;
          if(code.id===target.id){choose(versions.findIndex(v=>v.code.version===r.after.version));setAll(false)}
          else select(r.after);
        };
        return <section key={r.id}><button className="rev-summary" disabled={!target} onClick={jump}>
          <EventLabel study={study} v={{code:r.after,revision:r}}/>
          <time>{date(r.at)}</time><ArrowRight size={15}/>
        </button></section>;
      })}
    </div><Pager page={page} total={changes.length} change={go}/></>:<>
      <div className="rev-list">
        {(older?visible:visible.slice(0,8)).map(({v,index:i,related})=>{
          if(related)return <section key={v.revision!.id}><button className="rev-summary" onClick={()=>select(v.code)}>
            <EventLabel study={study} v={v} related/>
            <time>{date(v.revision?.at)}</time><ArrowRight size={15}/>
          </button></section>;
          const active=expanded&&i===to;
          const number=v.code.version;
          return <section key={number} className={number===code.version?'rev-current':''}>
            <button className="rev-summary" aria-expanded={active} onClick={()=>active?expand(false):choose(i)}>
              <EventLabel study={study} v={v}/>
              <span className="rev-info">
                {number===code.version&&<small>Current</small>}
                {byVersion.has(number)&&<span>{usage(v)}</span>}
                <time>{date(v.revision?.at)}</time>
              </span>
              <ChevronRight size={15}/>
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
      {minor>0&&<button className="qv-text-button rev-more" onClick={()=>{reveal(!showAll);showOlder(!showAll);expand(false)}}>
        {showAll?'Show key changes only':'Show all '+versions.length+' changes · '+minor+' minor '+(minor===1?'edit':'edits')+' hidden'}
      </button>}
    </>}
  </div>
}

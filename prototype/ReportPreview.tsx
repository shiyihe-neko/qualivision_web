import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Download,Printer,SlidersHorizontal,ChevronDown} from 'lucide-react';
import {download,type Study} from './model';
import {type ReportOptions,defaultReportOptions} from './reporting';
import {ResultTable} from './ResultTable';
import printStyles from './reportPaper.css?raw';
import './reportPaper.css';

import {prepareReview,type Review,type MediaMode,type MediaLink} from './reviewer';
import {EvidenceList,values,SavedReadingComparison} from './ReviewEvidence';
import {storedFileKeys} from './fileStore';
import {localSample,packageMedia} from './reviewMedia';
import runtime from './reviewRuntime.js?raw';
import {freezeReport,frozenReview,reportReadiness,reportInputToken,type FrozenReport} from './reportVersions';
import {aiUsageSummary,reportWithAIStatement} from './aiProvenance';
import {ReportComparison} from './ReportComparison';

function Paper({review,interactive,media,methods,edition,pending}:{review:Review;interactive:boolean;media:Set<number>;methods:boolean;edition?:FrozenReport;pending?:number}){
  const {doc,traces}=review;
  const linked=interactive&&traces.some(t=>t.all.rows.length);
  return <article className="qr-paper">
    <header><div>QualiVision · Report · {doc.date}{edition?' · Frozen version '+edition.number+' · '+edition.created:''}</div>
      {!!pending&&<span>Draft · {pending} {pending===1?'finding needs':'findings need'} review</span>}
      {doc.preliminary&&<span>Preliminary · Includes coding in progress</span>}</header>
    <h1>{doc.title}</h1>
    {doc.question&&<p className="qr-question">{doc.question}</p>}
    {linked&&<div className="qr-instructions">Open a finding’s evidence or select a chart to inspect its sources. {media.size?'Only the selected media files are included.':'No audio or video is included.'}</div>}
    {linked&&methods&&!!review.definitions.length&&<details className="qr-glossary"><summary>Codebook · {review.definitions.length} definitions</summary>
      {review.definitions.map((c,i)=><p key={i}><b>{c.code}</b>{c.stream&&' · '+c.stream}<br/>{c.definition}</p>)}</details>}
    {doc.findings.length>1&&<nav>{doc.findings.map((f,i)=><a key={i} href={'#finding-'+i}>{f.title?(i+1)+'. '+f.title:'Finding '+(i+1)}</a>)}</nav>}
    {doc.findings.map((f,i)=><section id={'finding-'+i} key={i}>
      <small>Finding {String(i+1).padStart(2,'0')}</small>{f.title&&<h2>{f.title}</h2>}
      {f.coverage&&<div className="qr-meta qr-coverage">{f.coverage}</div>}
      {f.interpretation&&<p>{f.interpretation}</p>}
      {interactive&&<EvidenceList data={traces[i].all} media={media} finding/>}
      {f.items.map((a,j)=>{
        const t=traces[i].items[j],canOpen=interactive&&!!t.rows.length&&!a.source;
        const codes=canOpen?values(t,'code'):[];
        return <figure key={j}>
        <figcaption><b>{a.counter&&<em>Counterexample · </em>}{a.title}</b>{a.source&&<span>{a.source}</span>}</figcaption>
        {a.details&&<div className="qr-meta">{a.details}</div>}
        {a.quote&&<blockquote>{a.quote}</blockquote>}
        {a.image&&(canOpen?<div className="qr-map"><button type="button" className="qr-chart" data-show="" aria-label={'View evidence for '+a.title}><img src={a.image} alt={a.title}/></button>
          {t.zones?.map((z,k)=><button key={k} data-show={z.value} data-field={z.field} className="qr-zone" title={'Show evidence · '+z.value} aria-label={'Show evidence · '+z.value}
            style={{left:z.x*100+'%',top:z.y*100+'%',width:z.w*100+'%',height:z.h*100+'%'}}/>)}</div>:<img src={a.image} alt={a.title}/>)}
        {!!a.rows.length&&<ResultTable rows={a.rows}/>}
        {a.note&&<p className="qr-meta">{a.note}</p>}
        {a.caption&&<p>{a.caption}</p>}
        {codes.length>1&&codes.length<=8&&<div className="qr-codes">Explore by code {codes.map(code=><button key={code} type="button" data-show={code}>{code}</button>)}</div>}
        {canOpen&&<EvidenceList data={t} media={media}/>}
        {t.comparison&&<SavedReadingComparison data={t.comparison} media={media} interactive={interactive}/>}
        {interactive&&t.unavailable&&<p className="qr-meta">{t.unavailable}</p>}
        {((a.definition&&(!interactive||!t.rows.length||t.legacy))||a.method)&&<details><summary>Methods &amp; code definitions</summary>
          {a.definition&&(!interactive||!t.rows.length||t.legacy)&&<p>{a.definition}</p>}{a.method&&<pre>{a.method}</pre>}</details>}
      </figure>})}
    </section>)}
    {doc.aiStatement&&<section className="qr-ai-use"><h2>AI use statement</h2><p>{doc.aiStatement}</p></section>}
  </article>;
}
function standalone(root:HTMLElement,interactive:boolean,links:Map<number,MediaLink>){
  const copy=root.cloneNode(true) as HTMLElement;
  // Export the approved default view, regardless of temporary preview filters.
  for(const panel of copy.querySelectorAll('.qr-readings')){
    panel.querySelectorAll<HTMLElement>('[data-reading-side]').forEach(side=>side.hidden=false);
    const select=panel.querySelector<HTMLSelectElement>('[data-reading-view]');if(select)select.value='both';
  }
  for(const d of copy.querySelectorAll('details'))d.open=!interactive;
  for(const panel of copy.querySelectorAll('.qr-trace')){
    const rows=panel.querySelectorAll<HTMLElement>('.qr-proof');
    rows.forEach(r=>r.hidden=false);
    panel.querySelector('.qr-total')!.textContent=rows.length+(rows.length===1?' record':' records');
    panel.querySelector('[data-clear]')?.setAttribute('hidden','');
  }
  // Use document-local references only, never the source project or participant IDs.
  if(interactive)copy.querySelectorAll<HTMLElement>('.qr-proof').forEach((row,i)=>{
    row.id='evidence-'+(i+1);
    const link=document.createElement('a');
    link.setAttribute('href','#'+row.id);
    link.textContent='Link to evidence '+(i+1);
    row.append(link);
  });
  for(const span of copy.querySelectorAll<HTMLElement>('[data-media]')){
    const m=links.get(Number(span.dataset.media));
    if(!m)throw Error('Missing media');
    const player=document.createElement(m.audio?'audio':'video');
    player.controls=true;player.preload='none';
    player.setAttribute('src',m.url+(m.start===undefined?'':'#t='+m.start+(m.end===undefined?'':','+m.end)));
    span.replaceWith(player);
  }
  const csp="default-src 'none'; base-uri 'none'; form-action 'none'; img-src data:; style-src 'unsafe-inline'; media-src 'self' file:; script-src "+(interactive?"'unsafe-inline'":"'none'");
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="'+csp+'"><meta name="viewport" content="width=device-width, initial-scale=1"><title>QualiVision report</title><style>'+printStyles+'</style></head><body>'+copy.innerHTML+(interactive?'<script>'+runtime+'</script>':'')+'</body></html>';
}

export function ReportPreview({editionId,setEdition,study,sourceStudy,setStudy,reviewFindings,notify,options,setOptions}:{editionId:string;setEdition:(id:string)=>void;study:Study;sourceStudy:Study;setStudy:React.Dispatch<React.SetStateAction<Study>>;reviewFindings:(id?:string)=>void;notify:(s:string)=>void;options:ReportOptions;setOptions:(o:ReportOptions)=>void}){
  const ref=useRef<HTMLDivElement>(null),identifiers=useRef<HTMLInputElement>(null);
  const [expanded,expand]=useState(false),[format,setFormat]=useState('HTML'),[busy,progress]=useState('');
  const [mode,setMode]=useState<MediaMode>('none'),[consent,confirm]=useState(false);
  const [picked,pick]=useState<string[]>([]),[available,setAvailable]=useState<Set<string>>();
  const [error,fail]=useState(''),[filter,search]=useState('');
  const [includeAI,includeStatement]=useState(false);
  const edition=sourceStudy.reportVersions?.find(v=>v.id===editionId);
  const effective=edition?.options??options,readiness=reportReadiness(sourceStudy);
  const interactive=format==='HTML',withFiles=!edition&&interactive&&mode!=='none';
  const baseReview=useMemo(()=>edition?frozenReview(edition):prepareReview(study,options,sourceStudy),[study,options,edition,sourceStudy]);
  const usage=useMemo(()=>edition?edition.aiUsage:aiUsageSummary(sourceStudy),[edition,sourceStudy]);
  const review=useMemo(()=>({...baseReview,doc:reportWithAIStatement(baseReview.doc,usage,includeAI)}),[baseReview,includeAI,usage]);
  const {doc,files}=review;
  const included=study.report?.findings.filter(f=>!f.excluded)??[];
  const counter=included.some(f=>f.items.some(i=>i.counter));
  const untitled=!edition&&options.findings&&included.some(f=>!f.title.trim());
  useEffect(()=>{
    if(!withFiles)return;
    let ignore=false;
    setAvailable(undefined);
    storedFileKeys(files.flatMap(f=>f.recording.fileKey?[f.recording.fileKey]:[]))
      .catch(()=>new Set<string>()).then(keys=>{if(!ignore)setAvailable(keys)});
    return ()=>{ignore=true};
  },[files,withFiles]);
  function resetMedia(next:MediaMode='none'){setMode(next);search('');pick([]);confirm(false);fail('')}
  const choices=new Map<string,string>(),media=new Set<number>();
  if(withFiles)files.forEach((f,i)=>{
    if(mode==='clips'&&f.end===undefined)return;
    if(!localSample(f.recording)&&!(f.recording.fileKey&&available?.has(f.recording.fileKey)))return;
    const key=mode==='clips'?f.key:f.file;
    if(!choices.has(key))choices.set(key,mode==='clips'?f.label:f.fullLabel);
    if(picked.includes(key))media.add(i);
  });
  const matches=[...choices].filter(([,label])=>label.toLowerCase().includes(filter.trim().toLowerCase()));
  const disabled=!!busy||!doc.findings.length||untitled||withFiles&&(!media.size||!consent);
  function freeze(){
    try{
      const expected=reportInputToken(sourceStudy),next=freezeReport(sourceStudy,study,options,expected),saved=next.reportVersions!.at(-1)!;
      setStudy(s=>{
        if(reportInputToken(s)!==expected)throw Error('The draft changed. Preview it again before saving a version.');
        return {...s,reportVersions:[...s.reportVersions??[],saved]};
      });
      resetMedia();includeStatement(false);expand(false);setEdition(saved.id);
    }catch(e){fail((e as Error).message)}
  }
  async function save(){
    if(!ref.current||disabled)return;
    const name='qualivision-'+(doc.preliminary?'preliminary-':'')+'report'+(edition?'-v'+edition.number:'-draft');
    const root=ref.current.cloneNode(true) as HTMLElement;
    try{
      progress('Preparing…');fail('');
      if(format==='Word'){await (await import('./reportWord')).saveWord(doc,name,edition?'Frozen version '+edition.number+' · '+edition.created:readiness.pending.length?'Draft · Findings need review':'Draft',review.traces);return}
      if(withFiles){
        const zip=await packageMedia(files,media,mode,links=>standalone(root,true,links),progress);
        const a=document.createElement('a');a.download=name+'.zip';a.href=URL.createObjectURL(zip);a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),30000);
        notify('Extract the ZIP and open report.html. Keep the media folder next to it.');
        return;
      }
      const html=standalone(root,interactive,new Map());
      if(interactive){download(name+'.html',html,'text/html');return}
      const frame=document.createElement('iframe');
      frame.style.cssText='position:fixed;left:-2000px;top:0;width:950px;height:1000px;border:0';
      frame.title='Print report';
      frame.onload=()=>{
        const win=frame.contentWindow;
        if(!win){frame.remove();return}
        win.addEventListener('afterprint',()=>frame.remove(),{once:true});
        win.focus();win.print();window.setTimeout(()=>frame.remove(),60000);
      };
      frame.srcdoc=html;document.body.append(frame);
    }catch{
      fail(withFiles?'Could not prepare the selected media in this browser. No files were shared. Check the local recordings or choose No media.':'Could not prepare the report. Please try Interactive HTML.');
      expand(true);
    }finally{progress('')}
  }
  const toggle=(key:keyof ReportOptions,label:string,help:string)=><label>
    <input type="checkbox" ref={key==='identifiers'?identifiers:undefined} checked={options[key]} onChange={e=>{
      resetMedia();setOptions({...options,[key]:e.target.checked,...(key==='evidence'?{counterexamples:e.target.checked}:{})});
    }}/><span>{label}<small>{help}</small></span>
  </label>;
  const linked=review.traces.some(t=>t.all.rows.length);
  return <div className="qr-preview">
    <div className="qr-edition"><label>Version <select aria-label="Report version" value={edition?.id??''} onChange={e=>{resetMedia();includeStatement(false);expand(false);setEdition(e.target.value)}}>
      <option value="">Current draft</option>{sourceStudy.reportVersions?.map(v=><option key={v.id} value={v.id}>Frozen v{v.number} · {new Date(v.created).toLocaleString()}</option>)}
    </select></label>
      {edition?<span>Fixed content · no media · draft changes do not update this version.</span>:<>
        <button className="qv-button" disabled={!readiness.ready||!!busy||!doc.findings.length||untitled} onClick={freeze}>Freeze version</button>
        {!!readiness.pending.length&&<button className="qv-text-button" onClick={()=>reviewFindings(readiness.pending[0].id)}>{readiness.pending.length} {readiness.pending.length===1?'finding needs':'findings need'} review →</button>}
      </>}
    </div>
    <ReportComparison study={sourceStudy} current={edition} open={reviewFindings}/>
    <fieldset disabled={!!busy} className="qr-controls">
    <div className="qr-row">
      <button className="qv-button qr-toggle" aria-expanded={expanded} aria-controls="qr-options" onClick={()=>expand(!expanded)}>
        <SlidersHorizontal size={15}/>Export options<ChevronDown size={14}/>
      </button>
      <div className="qr-actions"><select aria-label="Report format" value={format} onChange={e=>{resetMedia();setFormat(e.target.value)}}><option value="HTML">Interactive HTML</option><option>Word</option><option value="PDF">PDF via print</option></select>
      <button className="qv-button qv-primary" disabled={disabled} onClick={save}>{format==='PDF'?<Printer size={14}/>:<Download size={14}/>}{busy||(format==='PDF'?'Print / Save PDF':withFiles?'Download ZIP':'Download report')}</button></div>
    </div>
    <div id="qr-options" hidden={!expanded}>
      <div className="qr-options-grid"><label><input type="checkbox" checked={includeAI} disabled={!usage} onChange={e=>includeStatement(e.target.checked)}/><span>Include AI use statement<small>{usage?'Short project-level summary only. Requests, source text and detailed records stay in the project.':'This older frozen version has no saved AI summary. Current project activity will not be attributed to it.'}</small></span></label></div>
      {!edition&&<>
      <div className="qr-options-grid">
        {toggle('charts','Charts & statistics','Figures and tables added to each finding.')}
        {toggle('evidence',interactive?'Evidence & links':'Supporting evidence',interactive?'Quotes and chart records with links inside this export. Readers need access to the same report.':'Selected quotes and source references.')}
        {toggle('methods','Analysis details',options.identifiers?'Definitions, filters and saved queries.':'Code definitions and when results were saved.')}
        {counter&&options.evidence&&toggle('counterexamples','Counterexamples','Evidence you marked as contradicting a finding.')}
      </div>
      <div className="qr-access">
        <div className="qr-options-grid">{toggle('identifiers','Use original participant IDs','Off by default. Uses aliases such as R01 and hides figures that may identify people.')}</div>
        {interactive&&<label>Media <select value={mode} aria-label="Media included" onChange={e=>resetMedia(e.target.value as MediaMode)}>
          <option value="none">No media</option><option disabled={!linked} value="clips">Selected clips only</option><option disabled={!linked} value="full">Full recordings</option>
        </select></label>}
      </div>
      {withFiles&&<div className="qr-pick">
        <strong>{mode==='clips'?'Choose exact intervals to copy':'Choose entire recordings to share'} · {picked.length} selected</strong>
        <p>{mode==='clips'?'Only available local intervals can be trimmed. Point events stay as timestamps.':'Recipients get the entire original, including unrelated footage, audio and embedded metadata.'} Extract the ZIP before opening report.html.</p>
        {choices.size>8&&<input type="search" aria-label="Filter media" placeholder={mode==='clips'?'Find a participant, task or code':'Find a participant or recording'} value={filter} onChange={e=>search(e.target.value)}/>}
        <div>{!available?'Checking local files…':!choices.size?'No matching local media. Choose No media to export the evidence list.':
          !matches.length?'No matching files. Clear the search to see all.':matches.map(([key,label])=><label key={key}><input type="checkbox" checked={picked.includes(key)} onChange={e=>{confirm(false);pick(e.target.checked?[...picked,key]:picked.filter(x=>x!==key))}}/>{label}</label>)}</div>
        {!!picked.length&&<label className="qr-consent"><input type="checkbox" checked={consent} onChange={e=>confirm(e.target.checked)}/>I have permission to share {mode==='clips'?'these clips':'these entire recordings'}. Faces, voices and screens may identify people. Copies cannot be revoked.</label>}
      </div>}
      <div className="qr-row"><span>Share through a restricted channel. Downloaded copies cannot be revoked.</span>
        <button className="qv-text-button" onClick={()=>{resetMedia();includeStatement(false);setOptions(defaultReportOptions)}}>Reset to defaults</button></div>
      </>}
    </div>
    </fieldset>
    {error&&<div className="qr-error" role="alert">{error}</div>}
    <div className="qr-notice" role="status">
      <span>{effective.identifiers?'Original IDs included':'Participant aliases'} · {withFiles?(mode==='clips'?'Selected clips':'Full recordings')+' · '+picked.length+' selected':'No media'} · {interactive?'Offline report':'Static document'}. Anyone with a copy can read it. Check text and figures for identifying details.</span>
      {!!doc.withheld&&!edition&&<button className="qv-text-button" onClick={()=>{expand(true);requestAnimationFrame(()=>identifiers.current?.focus())}}>{doc.withheld} {doc.withheld===1?'result hidden':'results hidden'} due to possible identifiers</button>}
    </div>
    {!doc.findings.length?<div className="qa-empty">{included.length?'No content matches these options.':'Include at least one finding to preview the report.'}</div>:<>
      {untitled&&<div role="alert">Give each included finding a title before exporting.</div>}
      <div ref={ref} key={format+JSON.stringify(effective)+editionId}><Paper review={review} interactive={interactive} media={media} methods={effective.methods} edition={edition} pending={edition?0:readiness.pending.length}/></div></>}
  </div>;
}

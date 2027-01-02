import {isStudy,validateDataset,type Dataset,type Study} from './model';
import {datasetUpdateColumns,replaceDataset} from './datasetEditing';
import {upgradeIdentities} from './identityRegistry';

export type MeasureImportOptions={grain?:Dataset['grain'];key?:string;scope?:string};
export type MeasureImportPlan={projectId:string;dataset:Dataset;target:string;expected?:string;scope:string};

// The import entry points share matching and update rules. Preparation is read
// only: choosing a CSV never changes project data or creates an analysis.
export function prepareMeasureImport(study:Study,source:Dataset,options:MeasureImportOptions={}){
  const grain=options.grain??source.grain,key=options.key??source.key,scope=options.scope??'all';
  const contextual=key==='__context',joinKey=contextual?'participant_id':key;
  const rows=contextual?source.rows.map(r=>({...r,participant_id:scope})):source.rows;
  const dataset={...source,name:source.name.trim()||'External data',grain,key:joinKey,rows,
    measures:source.measures?.filter(m=>m.key!==joinKey)};
  const validation=validateDataset(study,rows,grain,joinKey);
  const wrongScope=scope!=='all'&&(!study.participants.some(p=>p.id===scope)||rows.some(r=>grain==='participant'?
    String(r[joinKey])!==scope:!study.observations.some(o=>o.id===String(r[joinKey])&&o.participantId===scope)));
  const invalidContext=contextual&&(grain!=='participant'||scope==='all'||rows.length!==1||source.rows.some(r=>Object.hasOwn(r,'participant_id')));
  const canImport=!!key&&rows.length>0&&!validation.duplicates.length&&!validation.unmatched.length&&!wrongScope&&!invalidContext;
  return {dataset,validation,wrongScope,invalidContext,canImport};
}

export function measureImportTargets(study:Study,dataset:Dataset){
  return study.datasets.filter(d=>d.grain===dataset.grain&&d.key===dataset.key);
}
export function suggestedMeasureTarget(study:Study,dataset:Dataset,preferred?:string){
  const targets=measureImportTargets(study,dataset);
  if(preferred&&targets.some(d=>d.id===preferred))return preferred;
  // Ambiguous names never select an overwrite target automatically.
  const named=targets.filter(d=>d.name===dataset.name);
  return named.length===1?named[0].id:'new';
}

// Preview the schema that an update will actually keep. CSV has no role/unit
// metadata; an unspecified incoming column must not appear to erase it.
export function importMeasureColumns(study:Study,source:Dataset,target:string):Dataset{
  if(target==='new')return source;
  try{
    const {previous,mapping}=datasetUpdateColumns(study,target,source);
    const incoming=upgradeIdentities({...study,datasets:[source]}).datasets[0];
    return {...source,measures:incoming.measures?.map(m=>{
      const old=previous.measures?.find(v=>v.key===(mapping.get(m.key)??m.key));
      return {...m,role:m.role??old?.role,...Object.hasOwn(m,'unit')?{unit:m.unit}:old&&Object.hasOwn(old,'unit')?{unit:old.unit}:{}};
    })};
  }catch{return source} // Matching errors are surfaced by the update preview.
}

export function measureImportPlan(study:Study,source:Dataset,target='new',options:MeasureImportOptions={}):MeasureImportPlan{
  const preview=prepareMeasureImport(study,source,options);
  if(!preview.canImport)throw Error('Resolve the ID column, duplicate IDs, unknown IDs or participant scope before importing.');
  const previous=target==='new'?undefined:study.datasets.find(d=>d.id===target);
  if(target!=='new'&&!previous)throw Error('This data table is no longer available. Choose an import target again.');
  const plan={projectId:study.id,dataset:structuredClone(preview.dataset),target,expected:previous&&JSON.stringify(previous),scope:options.scope??'all'};
  // Preflight referenced-column protection as well as matching, before asking
  // for replacement confirmation. Applying later revalidates the latest state.
  applyMeasureImport(study,plan);
  return plan;
}

export function measureUpdateSummary(study:Study,source:Dataset,target:string){
  if(target==='new')return undefined;
  const {previous,mapping,rows,missing}=datasetUpdateColumns(study,target,source);
  const before=new Set(previous.rows.map(r=>String(r[previous.key]))),after=new Set(rows.map(r=>String(r[source.key])));
  return {added:[...after].filter(id=>!before.has(id)).length,removed:[...before].filter(id=>!after.has(id)).length,
    retained:[...after].filter(id=>before.has(id)).length,renamed:[...mapping.entries()],missing};
}

export function applyMeasureImport(current:Study,plan:MeasureImportPlan):Study{
  if(current.id!==plan.projectId)throw Error('The project changed. Reopen the import preview.');
  const preview=prepareMeasureImport(current,plan.dataset,{scope:plan.scope});
  if(!preview.canImport)throw Error('Project IDs or participant scope changed. Reopen the import preview.');
  const {dataset}=preview;
  if(plan.target!=='new'){
    const previous=current.datasets.find(d=>d.id===plan.target);
    if(!previous||JSON.stringify(previous)!==plan.expected)throw Error('This table changed after the preview. Review the latest table before updating.');
    return upgradeIdentities(replaceDataset(current,plan.target,dataset));
  }
  if(current.datasets.some(d=>d.id===dataset.id))throw Error('This import is already linked. Choose a new CSV before importing again.');
  const next=upgradeIdentities({...current,datasets:[...current.datasets,dataset]});
  if(!isStudy(next))throw Error('The imported table has invalid values or links.');
  return next;
}

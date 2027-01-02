import {isStudy,uid,validateDataset,type Dataset,type Row,type Study} from './model';
import {legacyIdentity,upgradeIdentities} from './identityRegistry';

export function datasetUpdateColumns(study:Study,id:string,incoming:Dataset){
  const normalized=upgradeIdentities(study),previous=normalized.datasets.find(d=>d.id===id);
  if(!previous)throw Error('This data table is no longer available.');
  const fields=new Set(incoming.rows.flatMap(Object.keys)),mapping=new Map<string,string>();
  for(const measure of previous.measures??[]){
    if(fields.has(measure.key))continue;
    const matches=[...fields].filter(key=>key!==incoming.key&&!previous.measures?.some(other=>other.id!==measure.id&&other.key===key)&&
      (key===measure.label||measure.aliases.includes(key)));
    if(matches.length===1){
      if([...mapping.values()].includes(measure.key)||mapping.has(matches[0]))throw Error('Ambiguous renamed columns. Use the original column keys or import a separate table.');
      mapping.set(matches[0],measure.key);
    }
  }
  const resolved=new Set([...fields].map(key=>mapping.get(key)??key));
  const referenced=new Set([...normalized.views.flatMap(v=>v.datasetId===id?v.measureIds??[]:[]),
    ...normalized.analysisResults?.flatMap(a=>a.recipe?.settings.datasetId===id||(a.recipe?.settings['stats.bindings'] as {source?:string}[]|undefined)?.some(v=>v.source===id)?a.recipe?.measureIds??[]:[])??[]]);
  const missing=(previous.measures??[]).filter(m=>referenced.has(m.id)&&!resolved.has(m.key));
  return {previous,mapping,missing,rows:incoming.rows.map(row=>Object.fromEntries(Object.entries(row).map(([key,value])=>[mapping.get(key)??key,value])) as Row)};
}

export function editDatasetCell(study:Study,datasetId:string,rowKey:string,column:string,value:Row[string],reason:string,expected:Row[string]){
  const data=study.datasets.find(d=>d.id===datasetId),row=data?.rows.find(r=>String(r[data.key])===rowKey);
  if(!data||!row||column===data.key||!Object.hasOwn(row,column)||['_datasetId','__proto__','constructor','prototype'].includes(column))throw Error('This cell cannot be edited.');
  if(!Object.is(row[column],expected))throw Error('This cell changed. Reopen it before editing.');
  if(!reason.trim())throw Error('Add a short reason for the correction.');
  if(typeof value==='number'&&!Number.isFinite(value))throw Error('Enter a finite number or leave the value missing.');
  if(Object.is(row[column],value))return study;
  const edit={id:uid('measure-edit'),rowKey,column,before:row[column],after:value,reason:reason.trim(),at:new Date().toISOString(),actor:'local' as const};
  return {...study,datasets:study.datasets.map(d=>d.id!==data.id?d:{...d,rows:d.rows.map(r=>r===row?{...r,[column]:value}:r),edits:[...d.edits??[],edit]})};
}
export function replaceDataset(study:Study,id:string,incoming:Dataset){
  const previous=study.datasets.find(d=>d.id===id);
  if(!previous||previous.grain!==incoming.grain||previous.key!==incoming.key)throw Error('Choose a table with the same row type and ID column.');
  const columns=datasetUpdateColumns(study,id,incoming);
  if(columns.missing.length)throw Error('This update omits referenced measures: '+columns.missing.map(m=>m.label).join(', ')+'. Keep their column keys or import this as a separate table.');
  const check=validateDataset(study,incoming.rows,incoming.grain,incoming.key);
  if(check.duplicates.length||check.unmatched.length)throw Error('Resolve duplicate or unknown IDs before updating.');
  // Re-import updates values explicitly; previous revisions preserve the prior rows.
  const incomingMeasures=incoming.measures?.map(m=>({...m,key:columns.mapping.get(m.key)??m.key}));
  const measures=columns.previous.measures?.map(m=>{const incomingMeasure=incomingMeasures?.find(v=>v.key===m.key);return {...m,...incomingMeasure?.role?{role:incomingMeasure.role}: {},...incomingMeasure&&Object.hasOwn(incomingMeasure,'unit')?{unit:incomingMeasure.unit}: {}}})??[];
  for(const m of incomingMeasures??[])if(m.key!==incoming.key&&!measures.some(v=>v.key===m.key))
    measures.push({...m,id:legacyIdentity('measure',id,m.key)});
  const next={...study,datasets:study.datasets.map(d=>d.id===id?{...incoming,id,rows:columns.rows,measures,edits:previous.edits}:d)};
  if(!isStudy(next))throw Error('The updated table has invalid values or links.');
  return next;
}

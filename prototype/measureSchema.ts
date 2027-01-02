import type {Dataset,Study} from './model';

export const measureRoles={numeric:'Numeric · unspecified',continuous:'Continuous value',ordinal:'Ordered rating',count:'Count',duration:'Duration',proportion:'Proportion',category:'Category / group',identifier:'Identifier',exclude:'Exclude from analysis'} as const;
export type MeasureRole=keyof typeof measureRoles;
export function columnRole(d:Dataset,key:string):MeasureRole{
  const declared=d.measures?.find(m=>m.key===key)?.role;
  if(declared)return declared;
  if(key===d.key||/^(?:id|trial|execution_order|observation_id|participant_id|session_id|condition|group)$/i.test(key)||/(?:^|_)id$/i.test(key))return 'identifier';
  return d.rows.some(r=>typeof r[key]==='number'&&Number.isFinite(r[key]))?'numeric':'category';
}
export const numericRole=(role:MeasureRole)=>!['identifier','category','exclude'].includes(role);
export function numericColumns(d:Dataset){
  return [...new Set(d.rows.flatMap(Object.keys))].filter(k=>k!==d.key&&numericRole(columnRole(d,k))&&
    (d.rows.some(r=>typeof r[k]==='number'&&Number.isFinite(r[k]))||!!d.measures?.find(m=>m.key===k)?.role));
}
export function setMeasureSchema(s:Study,datasetId:string,key:string,role:MeasureRole,unit:string):Study{
  const d=s.datasets.find(d=>d.id===datasetId),m=d?.measures?.find(m=>m.key===key);
  if(!d||!m||key===d.key||!Object.hasOwn(measureRoles,role)||unit.length>80)throw Error('Choose an existing column and a valid role/unit.');
  return {...s,datasets:s.datasets.map(d=>d.id!==datasetId?d:{...d,measures:d.measures!.map(m=>m.key!==key?m:{...m,role,unit:unit.trim()||undefined})})};
}

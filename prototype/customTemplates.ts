import type {Row} from './model';
import {defaultSpec} from './analysisData';

export function chartRows(rows:Row[],by:string):Row[]{
  const counts=new Map<string,number>();
  return rows.map(row=>{
    const analysis_group=by==='overall'?'All tasks':String(row[by]||(by==='group'?'No group assigned':'Unspecified'));
    const run_index=(counts.get(analysis_group)??0)+1;
    counts.set(analysis_group,run_index);
    return {...row,analysis_group,run_index};
  });
}
export const sqlTemplates={
  'By participant':'SELECT participant, AVG(mark_count) AS mean_marks, COUNT(mark_count) AS tasks\nFROM observations\nWHERE mark_count IS NOT NULL\nGROUP BY participant',
  'By task':'SELECT task, AVG(mark_count) AS mean_marks, COUNT(mark_count) AS tasks\nFROM observations\nWHERE mark_count IS NOT NULL\nGROUP BY task',
  'Coded intervals':"SELECT observation_id, start_s, end_s, end_s - start_s AS seconds\nFROM coding\nWHERE kind = 'interval'\nORDER BY seconds DESC",
};
export function queryFields(rows:Row[]){
  const keys=[...new Set(rows.flatMap(Object.keys))];
  const value=keys.find(k=>rows.some(r=>Number.isFinite(r[k]))&&!rows.some(r=>typeof r[k]==='string'));
  const label=keys.find(k=>k!==value&&rows.some(r=>typeof r[k]==='string'))??keys.find(k=>k!==value);
  return value&&label?{label,value}:null;
}
export function chartTemplate(template:string,metric:string,title:string,query?:Row[]|null){
  if(template==='Group means')return defaultSpec(title);
  const result=template==='SQL result'?queryFields(query??[]):null;
  const box=template==='Group distribution';
  const axis=result?.label??'analysis_group',field=result?.value??metric;
  const escape=(name:string)=>name.replace(/[.\[\]\\]/g,'\\$&');
  return JSON.stringify({
    data:{name:result?'query_result':'observations'},width:'container',height:235,
    mark:{type:result?'bar':box?'boxplot':'circle',color:'#107669',...(!result&&!box?{size:100,opacity:0.7}:{})},
    encoding:{
      x:{field:escape(axis),type:'nominal',title:result?axis:null,axis:{labelAngle:0,labelLimit:110}},
      ...(!box&&!result?{xOffset:{field:'run_index',type:'ordinal'}}:{}),
      y:{field:escape(field),type:'quantitative',title:result?field:title},
      ...box?{}:{tooltip:[{field:escape(axis),type:'nominal'},...result?[]:[{field:'participant',type:'nominal'},{field:'task',type:'nominal'},{field:'trial',type:'ordinal'}],{field:escape(field),type:'quantitative'}]}
    }
  },null,2);
}

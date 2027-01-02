import type {AnalysisResult,Finding,Row,Study} from './model';
import {uid,participantLabel} from './model';
import {queryAnalysis,queryFromRecipe,analysisEngineVersion} from './analysisEngine';
import {canonicalInput,inputToken} from './analysisDependencies';
import {sourcesAvailable} from './reportRecipe';
import {statisticsSources,selectionRows,variableIdentity,type StatVariable} from './statisticsData';
import {describeGroup,compareGroups,correlation,strata} from './statistics';
import {initialSettings,sections,divisor,distribution,type Settings} from './comparison';
import {entries} from './clipRelations';
import {matchesTags} from './materials';
import {descendantIds} from './analysisData';
import {comparePlans,type PlanComparison} from './planImpact';
import {groupComparison,type GroupDesign} from './groupDesign';
import {pairedMetrics,taskDifference,type PairMetric} from './pairedStreams';

export type ReportedValue={version:1;id:string;itemId:string;key:string;label:string;value:number;precision:number;unit:string;basis:string;context:string};
export type ReportFact={key:string;label:string;value:number|null;unit:string;basis:string;context:string;rows:Row[]};
export const roundedValue=(value:number,precision=5)=>Number(value.toPrecision(precision));
export const showValue=(value:number|null,precision=5)=>value===null?'Missing':String(roundedValue(value,precision));
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const unique=(rows:Row[],key:string)=>[...new Set(rows.map(r=>String(r[key]??'')).filter(Boolean))].sort();
const units:Record<string,string>={observed_seconds:'s',duration_seconds:'s',duration_percent:'%',events_per_minute:'events/min',mark_count:'marks',event_count:'events',range_count:'ranges'};

// Reuse the same projections, joins and estimators as Analysis. No arbitrary
// chart image/SQL or free-text sentence is represented as automatically checked.
export function reportFacts(study:Study,item:AnalysisResult):{facts:ReportFact[];reason?:string}{
  const recipe=item.recipe;
  if(!recipe)return {facts:[],reason:'Fixed snapshot: inspect its saved table or original source manually.'};
  try{
    if(!sourcesAvailable(study,recipe))throw Error('An analysis source is unavailable.');
    const p=recipe.settings,q=queryFromRecipe(recipe),selected=queryAnalysis(study,q),by=String(p.group??'overall');
    const scope={participants:recipe.participantIds,tasks:recipe.taskNames,conditions:recipe.conditionNames,tags:recipe.tags,requireAll:recipe.requireAllTasks===true,cluster:recipe.clusterId};
    const facts:ReportFact[]=[];
    function add(key:unknown[],label:string,value:number|null,unit:string,basis:string,rows:Row[],rule:unknown,displayRows:Row[]=rows){
      facts.push({key:canonicalInput(key),label,value:finite(value)?value:null,unit,basis,rows:displayRows,
        context:inputToken([analysisEngineVersion,scope,rule,unit,unique(rows,'participant'),unique(rows,'observation_id')])});
    }
    if(recipe.figure==='streams'&&p.planComparison){
      const data=comparePlans(study,p.planComparison as PlanComparison,q),tasks=[...data.pairs.values()];
      const eligible=tasks.reduce((n,t)=>n+(t.coverage?.denominator??0),0);
      const basis=`${tasks.length} matched tasks; same original sample; ${data.denominatorLabel}; ${eligible} eligible seconds; overlapping intervals counted once; coverage pools eligible seconds; B − A; missing denominator stays missing.`;
      for(const metric of ['Overview','Count','Duration','Share','Transitions','Probability'] as PairMetric[])for(const r of pairedMetrics(tasks,data.codes,metric)){
        const delta=r.values.some(v=>v===null)?null:r.values[1]!-r.values[0]!;
        const records=tasks.map(t=>{const values=taskDifference(t,data.codes,metric,r);return {Participant:participantLabel(study,t.task.participantId),Task:t.task.task,'Eligible seconds':t.coverage?.denominator??null,A:values[0],B:values[1],'B − A':values.some(v=>v===null)?null:values[1]!-values[0]!}});
        for(const [side,value] of [...r.values,delta].entries())add(['pair',metric,r.key,side],`${r.name} · ${side===2?'B − A':data.labels[side]}`,value,side===2&&r.unit==='%'?'pp':r.unit.trim(),basis,data.rows,
          [{...p.planComparison as PlanComparison,intent:undefined},q.timeDefinition??{version:1,basis:'task'},tasks.map(t=>[t.task.id,t.coverage?.denominator]),metric,r.key,side],records);
      }
      return {facts};
    }
    const allowed=q.codeId&&q.codeId!=='all'?descendantIds(selected.data,q.codeId):new Set(selected.codes.map(c=>c.id));
    if(recipe.figure==='statistics'&&['Descriptive','Group comparison','Correlation'].includes(String(p.statsTab))){
      let rows=selected.rows,bindings=(p['stats.bindings'] as StatVariable[]|undefined)??[];
      const roster=!study.observations.length&&!!q.datasetId&&study.datasets.find(d=>d.id===q.datasetId)?.grain==='participant';
      if(bindings.length){
        const present=new Set(rows.map(r=>r.participant));
        const extra=!recipe.taskNames.length&&!recipe.conditionNames.length&&!recipe.requireAllTasks?study.participants.filter(person=>!present.has(person.id)&&(!recipe.participantIds.length||recipe.participantIds.includes(person.id))&&matchesTags(person.tags,recipe.tags)).map(person=>({participant:person.id,group:person.group,coding_included:false})):[];
        const base=[...rows,...extra],catalog=statisticsSources(selected.data,base,selected.codes.filter(c=>allowed.has(c.id)),'Coding');
        bindings=bindings.map(v=>{const current=catalog.flatMap(s=>s.variables).find(c=>variableIdentity(c)===variableIdentity(v));if(!current)throw Error('A linked measure has no available values.');return current});
        rows=selectionRows(catalog,bindings,base);
      }else if(!roster&&!q.preview&&!selected.choice)rows=rows.filter(r=>r.coding_reviewed);
      const participant=roster||bindings.length>0&&bindings.every(v=>v.grain==='participant')||p['stats.unit']!=='run';
      const metric=String(p.metric??'mark_count'),second=String(p['stats.second']??'duration_seconds');
      const definition=(key:string)=>{
        const bound=bindings.find(v=>variableIdentity(v)===key||v.id===key);
        const dataset=bound?.source&&bound.source!=='coding'?study.datasets.find(d=>d.id===bound.source):study.datasets.find(d=>d.id===q.datasetId);
        const measure=dataset?.measures?.find(m=>bound?variableIdentity(bound)===JSON.stringify(['measure',dataset.id,m.id]):'external_'+m.key===key);
        return {id:measure?JSON.stringify(['measure',dataset!.id,measure.id]):key,unit:measure?.unit??bound?.unit??units[key]??'',grain:measure?dataset!.grain:bound?.grain,role:measure?.role??bound?.role};
      };
      const measure=definition(metric),parts=strata(rows,by);
      const time=['duration_percent','duration_seconds'].includes(metric)?(q.timeDefinition?.basis==='code'?'eligible intervals from baseline coding':'whole task range after exclusions'):'source measure';
      const rule=[by,participant?'participant':'task',measure,q.timeDefinition??{version:1,basis:'task'},p.plans,p.readings];
      const basis=(rs:Row[])=>`${participant?'One mean per participant':'One value per task'}; ${unique(rs.filter(r=>finite(r[metric])),'participant').length} participants; ${rs.filter(r=>finite(r[metric])).length} valid records; ${rs.filter(r=>!finite(r[metric])).length} missing excluded; ${time}.`;
      const display=(rs:Row[],keys=[metric])=>rs.map(r=>({Participant:participantLabel(study,String(r.participant)),...r.observation_id?{Task:String(r.task??r.observation_id)}:{},...by!=='overall'?{Group:r[by]??null}:{},...Object.fromEntries(keys.map((k,i)=>[keys.length>1?(i?'Y':'X'):'Value',r[k]??null]))}));
      if(p.statsTab==='Descriptive')for(const [group,rs] of parts){
        const d=describeGroup(rs,metric,participant);
        for(const [name,value,unit] of [['N',d.n,participant?'participants':'tasks'],['Mean',d.mean,measure.unit],['Median',d.median,measure.unit],['Sample SD',d.sd,measure.unit],['Min',d.min,measure.unit],['Q1',d.q1,measure.unit],['Q3',d.q3,measure.unit],['Max',d.max,measure.unit],['Valid records',d.runs,'records'],['Missing records',d.missing,'records']] as const)
          add(['statistics',measure.id,group,name],`${group} · ${name}`,value??null,unit,basis(rs),rs,[rule,group],display(rs));
      }else if(p.statsTab==='Group comparison'){
        const a=String(p['stats.left']??''),b=String(p['stats.right']??'');
        if(!parts.has(a)||!parts.has(b)||a===b)throw Error('The saved comparison groups are unavailable.');
        const legacy=!Object.hasOwn(p,'stats.design'),design=p['stats.design'] as GroupDesign|undefined;
        const descriptiveOnly=!legacy&&(by.startsWith('cluster_')&&!design?.exploratory||p['stats.descriptiveOnly']===true);
        const comparison=groupComparison(parts.get(a)!,parts.get(b)!,metric,[by,a,b],design,legacy,descriptiveOnly);
        if(!legacy&&comparison.state!=='confirmed')throw Error('Confirm the study design for the current selection before checking its numbers.');
        const {test,summary,paired}=comparison,e=test?.estimate,rs=[...comparison.includedLeft,...comparison.includedRight];
        const method=descriptiveOnly?'Exploratory descriptive comparison; no inferential test; one mean per participant.':
          `${!legacy&&by.startsWith('cluster_')?'Exploratory, post-selection; ':''}${paired?'Paired t-test; complete pairs only':'Welch t-test; independent participants'}; repeated tasks averaged per person; ${test!.excluded} excluded; two-sided; no multiple-comparison correction.`;
        const values:readonly (readonly [string,number|undefined|null,string])[]=legacy?
          [['N A',test!.nA,'participants'],['N B',test!.nB,'participants'],['Mean A',e?.meanA,measure.unit],['Mean B',e?.meanB,measure.unit]]:
          [['N A',summary[0].n,'participants'],['N B',summary[1].n,'participants'],['Mean A',summary[0].mean,measure.unit],['Mean B',summary[1].mean,measure.unit]];
        const inferential=descriptiveOnly?[]:[['Difference A − B',e?.difference,measure.unit],['CI low',e?.low,measure.unit],['CI high',e?.high,measure.unit],['t',e?.t,''],['df',e?.df,''],['p',e?.p,'']] as const;
        const numericRule=legacy?[rule,a,b,test!.paired,test!.nA,test!.nB]:[rule,a,b,design,descriptiveOnly,summary.map(d=>d.n)];
        // Legacy contexts keep the original complete input set and estimator semantics.
        const inputs=legacy?[...parts.get(a)!,...parts.get(b)!]:rs;
        for(const [name,value,unit] of [...values,...inferential])
          add(['comparison',measure.id,a,b,name],name,value??null,unit,method,inputs,numericRule,display(rs));
      }else for(const [group,rs] of parts){
        const c=correlation(rs,metric,second),other=definition(second);
        for(const [name,value,unit] of [['N',c.n,'participants'],['Pearson r',c.estimate?.r,''],['p',c.estimate?.p,'']] as const)add(['correlation',measure.id,other.id,group,name],`${group} · ${name}`,value??null,unit,'Pearson correlation; paired measures averaged per participant; incomplete pairs excluded; two-sided p.',rs,[rule,other,group,c.n],display(rs,[metric,second]));
      }
      return {facts};
    }
    if(recipe.figure==='frequency'){
      const config={...initialSettings,...p.config as Partial<Settings>},rows=selected.rows.filter(r=>r.coding_included);
      const groups=sections(rows,entries(selected.data).filter(m=>allowed.has(m.code.id)),by,study);
      for(const g of groups)for(const code of selected.codes.filter(c=>allowed.has(c.id))){
        const marks=[...new Map(g.marks.filter(m=>m.code.id===code.id&&(!config.duration||m.clip.end!==undefined)).map(m=>[m.clip.id,m])).values()];
        const lengths=marks.flatMap(m=>m.clip.end===undefined?[]:[m.clip.end-m.clip.start]);
        const box=config.duration&&config.frequency==='Box plot',denom=divisor(g,config.unit);
        const value=box?distribution(lengths)?.median??null:denom?(config.duration?lengths.reduce((a,b)=>a+b,0):marks.length)/denom:null;
        const basis=`${g.people} participants; ${g.rows.length} tasks; ${config.unit}; ${config.duration?'full interval lengths summed, overlaps included':'one count per code–clip'}; ${box?'median interval length':'group total divided by '+denom}.`;
        const unit=(config.duration?'s':'marks')+(box||config.unit==='total'?'':config.unit==='minute'?'/min':config.unit==='participant'?'/participant':'/task');
        const records=g.rows.map(r=>{const ms=marks.filter(m=>m.clip.observationId===r.observation_id);return {Participant:participantLabel(study,String(r.participant)),Task:String(r.task),'Matching marks':ms.length,'Interval seconds':ms.reduce((n,m)=>n+(m.clip.end??m.clip.start)-m.clip.start,0)}});
        add(['frequency',g.key??g.label,code.id],`${g.label} · ${code.label}`,value,unit,basis,g.rows,[by,config.unit,config.duration,box,denom],records);
      }
      return {facts};
    }
    return {facts:[],reason:'This chart has no deterministic number bindings yet. Review its table and calculation manually.'};
  }catch(e){return {facts:[],reason:(e as Error).message}}
}
export function validReportedValues(values:ReportedValue[]|undefined){
  return values===undefined||Array.isArray(values)&&new Set(values.map(v=>v?.id)).size===values.length&&values.every(v=>v&&v.version===1&&
    ['id','itemId','key','label','unit','basis','context'].every(k=>typeof v[k as keyof ReportedValue]==='string')&&finite(v.value)&&Number.isInteger(v.precision)&&v.precision>=1&&v.precision<=10);
}
export function checkReportedValue(study:Study,value:ReportedValue){
  const item=study.analysisResults?.find(a=>a.id===value.itemId),result=item&&reportFacts(study,item),fact=result?.facts.find(f=>f.key===value.key);
  const state=!fact||fact.value===null?'missing':fact.unit!==value.unit||fact.context!==value.context?'scope':roundedValue(value.value,value.precision)!==roundedValue(fact.value,value.precision)?'value':'match';
  return {fact,state,label:state==='match'?'Value matches':state==='scope'?'Calculation basis changed':state==='value'?'Value differs':'Value unavailable',reason:result?.reason};
}
export const factToken=(fact:ReportFact)=>inputToken([fact.context,fact.value]);
export function linkReportedValue(study:Study,findingId:string,itemId:string,key:string,value:number,precision:number,expected:string):Study{
  const finding=study.report?.findings.find(f=>f.id===findingId),item=study.analysisResults?.find(a=>a.id===itemId),fact=item&&reportFacts(study,item).facts.find(f=>f.key===key);
  if(!finding?.items.some(r=>r.id===itemId)||!fact||fact.value===null||factToken(fact)!==expected)throw Error('The analysis changed. Check its current value before linking.');
  const record:ReportedValue={version:1,id:uid('reported-value'),itemId,key,label:fact.label,value,precision,unit:fact.unit,basis:fact.basis,context:fact.context};
  if(!validReportedValues([record]))throw Error('Enter a finite value and 1–10 significant digits.');
  return {...study,report:{...study.report!,findings:study.report!.findings.map(f=>f.id===findingId?{...f,values:[...f.values??[],record]}:f)}};
}

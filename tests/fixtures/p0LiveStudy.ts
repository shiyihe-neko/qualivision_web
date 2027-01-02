import {p0Fixture} from './p0Study';
import {observationRows} from '../../prototype/analysisData';
import {confirmGroupDesign} from '../../prototype/groupDesign';
import {analysisDependencies} from '../../prototype/analysisDependencies';
import {reportFacts} from '../../prototype/reportChecks';
import {queryAnalysis,queryFromRecipe} from '../../prototype/analysisEngine';
import {reviewFinding,findingInputs} from '../../prototype/claimDependencies';
import {freezeReport,reportInputToken} from '../../prototype/reportVersions';
import {defaultReportOptions} from '../../prototype/reporting';
import type {AnalysisResult} from '../../prototype/model';

export function p0LiveFixture(id='synthetic-p0-live-20270101-01',title='SYNTHETIC ONLY · Reading and design sync · 2027-01-01'){
 let s=p0Fixture(true);s.id=id;s.title=title;
 s.subtitle='Disposable integration project. No real study data or model calls.';
 s.views[0].planComparison!.intent={version:1,kind:'interpretation',reason:'SYNTHETIC initial reading reason',decision:'undecided'};
 s.views.push({...structuredClone(s.views[0]),id:'correction-view',name:'Synthetic correction check',planComparison:{...s.views[0].planComparison!,intent:{version:1,kind:'correction',reason:'SYNTHETIC correction reason',decision:'insufficient'}}});
 s.views.push({...structuredClone(s.views[0]),id:'coexistence-view',name:'Synthetic coexisting labels',planComparison:{...s.views[0].planComparison!,intent:{version:1,kind:'coexistence',reason:'SYNTHETIC labels may coexist',decision:'both'}}});
 const common={version:1 as const,participantIds:[],taskNames:[],conditionNames:[],tags:[],clusterId:''};
 const pair:AnalysisResult={id:'live-readings',title:'Synthetic coding readings',created:'2027-01-01T23:00:00Z',scope:'',note:'',rows:[],recipe:{...common,figure:'streams',settings:{mode:'Statistics',requestedBook:'Main',requestedStream:'Main',selectedCodeId:'all',preview:true,group:'overall',planComparison:structuredClone(s.views[0].planComparison)}}};
 const result=(id:string,group:string,a:string,b:string,dataset:string,method:'paired'|'independent',exploratory?:boolean):AnalysisResult=>{
  const recipe={...common,figure:'statistics',clusterId:group.startsWith('cluster_')?group:'',settings:{mode:'Statistics',statsTab:'Group comparison',preview:true,group,datasetId:dataset,metric:'external_score','stats.left':a,'stats.right':b,'stats.descriptiveOnly':group.startsWith('cluster_')&&!exploratory}};
  const rows=queryAnalysis(s,queryFromRecipe(recipe)).rows;
  const design=confirmGroupDesign(rows.filter(r=>r[group]===a),rows.filter(r=>r[group]===b),'external_score',[group,a,b],method,exploratory);
  return {id,title:'Synthetic '+id,created:'2027-01-01T23:00:00Z',scope:'',note:'',rows:[],recipe:{...recipe,settings:{...recipe.settings,'stats.design':design}}};
 };
 s.analysisResults=[pair,result('independent-design','group','A','B','scores','independent'),result('paired-design','condition','A','B','task-scores','paired'),result('cluster-descriptive','cluster_p0','Cluster 1','Cluster 2','scores','independent'),result('cluster-exploratory','cluster_p0','Cluster 1','Cluster 2','scores','independent',true)];
 for(const item of s.analysisResults)item.dependencies=analysisDependencies(s,item.recipe!);
 s.report={title:s.title,question:'Persistence verification only; no research conclusion is assumed.',findings:s.analysisResults.map((a,i)=>({id:'finding-'+a.id,title:a.title,interpretation:'Constructed data verify persistence and review. This is not a research conclusion.',items:[{id:a.id}]}))};
 for(const f of s.report.findings)s=reviewFinding(s,f.id,findingInputs(s,f));
 const svg='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="640" height="100"><rect width="640" height="100" fill="white"/><text x="20" y="40">SYNTHETIC frozen test edition</text><path d="M20 75h300" stroke="#1266b7" stroke-width="10"/></svg>');
 const resolved={...s,analysisResults:s.analysisResults!.map(a=>{const {recipe,...fixed}=a;return {...fixed,image:svg,rows:reportFacts(s,a).facts.map(f=>({Measure:f.label,Value:f.value,Unit:f.unit}))}})};
 return freezeReport(s,resolved,defaultReportOptions,reportInputToken(s));
}

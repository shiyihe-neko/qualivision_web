import {impactFixture} from './impactStudy';
import {reportFixture} from './reportStudy';
import {identityFixture} from './identityStudy';
import {upgradeProject} from '../../prototype/projectHistory';
import {evidenceResult} from '../../prototype/reporting';
import {collectEvidence} from '../../prototype/sourceEvidence';
import {analysisDependencies} from '../../prototype/analysisDependencies';
import {findingInputs,reviewFinding} from '../../prototype/claimDependencies';
import {reportFacts,linkReportedValue,factToken} from '../../prototype/reportChecks';
import type {ReportRecipe} from '../../prototype/reportRecipe';

export function reportCheckFixture(){
  let s=impactFixture();s.id='synthetic-report-checks-20270101';s.title='SYNTHETIC · report checks and saved readings';
  s.materials=identityFixture().materials;s=upgradeProject(s);
  const base=reportFixture();s.analysisResults=base.analysisResults!.filter(a=>a.recipe).map(a=>({...a,dependencies:analysisDependencies(s,a.recipe!)}));
  const excerpt={...evidenceResult(collectEvidence(s).find(r=>r.material?.id==='script-1')!,undefined,s),id:'excerpt-report'};
  const recipe:ReportRecipe={version:1,figure:'streams',participantIds:[],taskNames:[],conditionNames:[],tags:[],clusterId:'',settings:{mode:'Statistics',requestedBook:'Main',requestedStream:'Main',selectedCodeId:'all',preview:true,group:'overall',planComparison:{version:1,bookId:s.books![0].id,first:'plan-a',second:'plan-b'}}};
  s.analysisResults.push(excerpt,{id:'ab-report',title:'Two saved interpretations',created:'2027-01-01T12:00:00Z',scope:'Synthetic comparison',note:'',rows:[],restricted:false,recipe,dependencies:analysisDependencies(s,recipe)});
  s.report={...base.report!,title:s.title,findings:[...base.report!.findings,{id:'finding-ab',title:'Sensitivity to a second interpretation',interpretation:'Inspect both synthetic readings. No preferred finding is assumed.',items:[{id:'ab-report'}]}]};
  const item=s.analysisResults.find(a=>a.id==='ab-report')!,fact=reportFacts(s,item).facts.find(f=>JSON.parse(f.key)[1]==='Overview'&&JSON.parse(f.key)[2]==='coverage'&&JSON.parse(f.key)[3]===0)!;
  s=linkReportedValue(s,'finding-ab',item.id,fact.key,30,5,factToken(fact));
  for(const f of s.report!.findings)s=reviewFinding(s,f.id,findingInputs(s,f));
  return s;
}

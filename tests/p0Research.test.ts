import {test} from 'node:test';
import assert from 'node:assert/strict';
import {p0Fixture} from './fixtures/p0Study';
import {reportCheckFixture} from './fixtures/reportCheckStudy';
import {validExperiment,readExperiment,validateExperimentStart,configuredTask,requireExperimentFeature,guardExperimentAI,committedFindingReviews,experimentService,researchTiming,type ExperimentConfiguration} from '../prototype/experiment';
import {newRun,record,eventRows,readPlan,type Action} from '../prototype/assistance';
import {compareGroups} from '../prototype/statistics';
import {confirmGroupDesign,groupComparison,groupSample,validGroupDesign} from '../prototype/groupDesign';
import {validComparisonIntent,type ComparisonIntent} from '../prototype/comparisonIntent';
import {analysisDependencies} from '../prototype/analysisDependencies';
import {reportFacts} from '../prototype/reportChecks';
import {comparePlans} from '../prototype/planImpact';
import {projectTables,tableProject} from '../prototype/projectSheets';
import {mergeSheetProject,sheetConflictLabel} from '../prototype/sheetSync';
import {prepareSave} from '../prototype/projectHistory';
import {prepareReview} from '../prototype/reviewer';
import {defaultReportOptions} from '../prototype/reporting';
import {freezeReport,reportInputToken} from '../prototype/reportVersions';
import {localArchive,readLocalArchive} from '../prototype/projectArchive';
import {isStudy,type Row,type AnalysisResult,toCsv} from '../prototype/model';
import {observationRows} from '../prototype/analysisData';
import {requestProposal,proposalInput} from '../prototype/aiProposals';
const configuration=():ExperimentConfiguration=>({version:1,protocol:'pilot-v1',build:'qv-test-001',dataset:'synthetic-v1',taskOrder:['T01','T02','T03'],features:{ai:false,impactPreview:true,findingReminders:true}});
const rows=(values:(number|null)[],prefix='p'):Row[]=>values.map((score,i)=>({participant:prefix+i,observation_id:prefix+'-task-'+i,score}));
const close=(x:number,y:number,tolerance=1e-7)=>assert.ok(Math.abs(x-y)<tolerance,`${x} != ${y}`);
test('P0 experiment configuration is opt-in and rejects unknown/private fields, invalid task order and stale builds',()=>{
 assert.equal(readExperiment(null),undefined);assert.equal(newRun('ordinary',false).configuration,undefined);
 assert.ok(validExperiment(configuration()));assert.deepEqual(readExperiment(JSON.stringify(configuration())),configuration());
 for(const c of [{...configuration(),dataset:'/Users/private/name'},{...configuration(),taskOrder:['T01','T01']},{...configuration(),participantName:'private'},{...configuration(),features:{ai:false}},{...configuration(),features:{ai:true,impactPreview:true,findingReminders:true}}])assert.equal(validExperiment(c),false);
 assert.throws(()=>readExperiment('{}'),/invalid/);assert.throws(()=>validateExperimentStart(configuration(),'new-build'),/build changed/i);
 validateExperimentStart(configuration(),'qv-test-001');assert.throws(()=>configuredTask(configuration(),'other'),/task code/);
});
test('P0 feature controls reject the operation itself and fixed AI model/protocol cannot drift',()=>{
 let called=0;assert.throws(()=>requireExperimentFeature({...configuration().features,impactPreview:false},'impactPreview',()=>called++),/disabled/);assert.equal(called,0);
 requireExperimentFeature(configuration().features,'impactPreview',()=>called++);assert.equal(called,1);
 assert.throws(()=>guardExperimentAI(configuration(),{endpoint:'https://adapter.invalid',model:'model-v1',language:'en'},'propose-v1'),/disabled/);
 const c={...configuration(),features:{...configuration().features,ai:true},ai:{service:experimentService('https://adapter.invalid'),model:'model-v1',language:'en' as const,proposal:'propose-v1' as const,transcription:'transcribe-v1' as const}};
 assert.ok(validExperiment(c));guardExperimentAI(c,{endpoint:'https://adapter.invalid',model:'model-v1',language:'en'},'propose-v1');
 assert.throws(()=>guardExperimentAI(c,{endpoint:'https://another-adapter.invalid',model:'model-v1',language:'en'},'propose-v1'),/changed/);
 assert.throws(()=>guardExperimentAI(c,{endpoint:'https://adapter.invalid',model:'model-v2',language:'en'},'propose-v1'),/changed/);
 assert.throws(()=>guardExperimentAI(c,{endpoint:'https://adapter.invalid',model:'model-v1',language:'zh'},'transcribe-v1'),/changed/);
});
test('P0 AI Off rejects a real request entry before transport, independently of hidden buttons',async()=>{
 let calls=0;await assert.rejects(requestProposal(readPlan(null),{endpoint:'https://adapter.invalid',model:'model-v1',language:'en'},'',proposalInput(p0Fixture(),'coding','Synthetic question','Main','task-1'),new AbortController().signal,async()=>{calls++;return new Response('{}')}),/Enable assistance/);assert.equal(calls,0);
});
test('P0 three controlled sequences reconstruct source returns, request waiting, review and inactivity without content',()=>{
 const sequences:[Action,number,string|undefined][]=[['Started session',0,undefined],['Opened source',100,undefined],['Returned to analysis',400,undefined],['Changed task code',500,undefined],['Sent request',600,'request-1'],['Showed draft',800,'request-1'],['Opened proposal',900,'request-1'],['Edited and accepted',1100,'request-1'],['Activity paused',1200,undefined],['Activity resumed',1700,undefined],['Confirmed design',1800,undefined],['Stopped session',2000,undefined]];
 const run={...newRun('C01',false,configuration()),started:'2027-01-01T00:00:00Z'};const plan=readPlan(null);
 for(const [action,t,interaction] of sequences)run.events.push(record(run,plan,'analysis',action,{task_code:t>=500?'T02':'T01',interaction,object_run:1,...{text:'SECRET QUOTATION',path:'/Users/private',key:'SECRET KEY'}},new Date(Date.parse(run.started)+t)));
 assert.deepEqual(researchTiming(run),{elapsed_ms:2000,observed_idle_ms:500,observed_active_ms:1500,request_wait_ms:200,review_window_ms:300,open_requests:0,open_reviews:0});
 assert.equal(record(run,plan,'analysis','Opened view',{},new Date(run.started)).elapsed_ms,2000);
 const exported=JSON.stringify(run)+toCsv(eventRows([run]));for(const secret of ['SECRET','/Users/private'])assert.ok(!exported.includes(secret));
 assert.deepEqual(eventRows([run]).map(e=>e.task_code),['T01','T01','T01','T02','T02','T02','T02','T02','T02','T02','T02','T02']);
 const failed={...newRun('C02',false,configuration()),started:run.started};
 for(const [action,t] of [['Started session',0],['Sent request',20],['Request failed',90],['Stopped session',100]] as [Action,number][])failed.events.push(record(failed,plan,'coding',action,{interaction:'failed'},new Date(Date.parse(run.started)+t)));
 assert.equal(researchTiming(failed).request_wait_ms,70);assert.equal(researchTiming(failed).review_window_ms,0);
 const manual={...newRun('C03',false),started:run.started};manual.events=[record(manual,plan,'comparison','Inspected difference',{object_run:2}),record(manual,plan,'reporting','Reviewed finding',{object_run:3})];
 assert.equal(eventRows([manual])[0].protocol,'');assert.equal(manual.configuration,undefined);
});
test('P0 independent and complete-pair estimates match independent SciPy 1.16.2 reference values',()=>{
 const a=rows([0,4,7]),b=rows([12,16,20],'q');
 const design=confirmGroupDesign(a,b,'score','groupAB','independent'),result=groupComparison(a,b,'score','groupAB',design);
 const e=result.test!.estimate!;close(e.t,-4.01321346964514);close(e.df,3.9341138034304377);close(e.p,.016486268319366837);close(e.low,-20.922505525758005);close(e.high,-3.744161140908661);
 const paired=rows([3,3,11]),d=confirmGroupDesign(a,paired,'score','taskAB','paired'),p=groupComparison(a,paired,'score','taskAB',d).test!.estimate!;
 close(p.t,-1.3093073414159542);close(p.df,2);close(p.p,.32063377951324257);close(p.low,-8.57241060764698);close(p.high,4.57241060764698);
 assert.deepEqual(compareGroups(a,b,'score'),result.test);assert.deepEqual(compareGroups(a,paired,'score'),groupComparison(a,paired,'score','taskAB',d).test);
});
test('P0 overlapping samples cannot become independent when missing values are excluded',()=>{
 const a=rows([0,4,7]),b=[...rows([3,null,11]),...rows([30],'extra')];
 assert.throws(()=>confirmGroupDesign(a,b,'score','AB','independent'),/Shared/);
 assert.throws(()=>compareGroups(a,b,'score','independent'),/Shared/);
 assert.deepEqual(groupSample(a,b,'score'),{left:3,right:4,shared:3,validLeft:3,validRight:3,pairs:2,pairedExcluded:2,independentExcluded:1});
 const d=confirmGroupDesign(a,b,'score','AB','paired'),r=groupComparison(a,b,'score','AB',d);
 assert.equal(r.summary[0].n,2);assert.equal(r.summary[0].mean,3.5);assert.equal(r.summary[1].mean,7);assert.equal(r.test!.excluded,2);
});
test('P0 confirmation follows group membership, variable, and missingness rather than silently switching designs',()=>{
 const a=rows([0,4,7]),b=rows([12,16,20],'q'),d=confirmGroupDesign(a,b,'score','AB','independent');
 assert.equal(groupComparison(a,b,'score','AB',undefined).test,undefined);
 assert.equal(groupComparison(a,b,'score','AB',d).state,'confirmed');a[0].score=99;assert.equal(groupComparison(a,b,'score','AB',d).state,'confirmed');
 a[0].score=null;assert.equal(groupComparison(a,b,'score','AB',d).state,'changed');assert.equal(groupComparison(a,b,'score','AB',d).test,undefined);
 assert.equal(groupComparison(a,b,'score','BA',d).state,'changed');assert.equal(validGroupDesign({...d,method:'mixed'}),false);
});
test('P0 complete-pair descriptives remain correct when variance is unusable or pairs are missing',()=>{
 const a=rows([0,4,7]),b=rows([3,null,null]),d=confirmGroupDesign(a,b,'score','AB','paired');
 const r=groupComparison(a,b,'score','AB',d);assert.equal(r.test?.estimate,undefined);assert.equal(r.summary[0].mean,0);assert.equal(r.summary[0].n,1);assert.equal(r.summary[1].mean,3);
 const empty=rows([null,null,null]),r0=groupComparison(a,empty,'score','AB',confirmGroupDesign(a,empty,'score','AB','paired'));assert.equal(r0.summary[0].n,0);assert.equal(r0.summary[0].mean,undefined);
});
test('P0 reading purpose records uncertainty without reclassifying existing readings or changing their numeric results',()=>{
 const s=reportCheckFixture(),a=s.analysisResults!.find(a=>a.recipe?.figure==='streams')!,recipe=a.recipe!,before=analysisDependencies(s,recipe);
 const intent:ComparisonIntent={version:1,kind:'interpretation',reason:'PRIVATE INTERNAL REASON',decision:'insufficient'};
 assert.ok(validComparisonIntent(intent));assert.equal(validComparisonIntent({...intent,kind:'basis'}),false);
 const after={...recipe,settings:{...recipe.settings,planComparison:{...recipe.settings.planComparison as object,intent}}};
 assert.equal(before.values,analysisDependencies(s,after).values);assert.notEqual(before.meaning,analysisDependencies(s,after).meaning);
 assert.deepEqual(reportFacts(s,a),reportFacts(s,{...a,recipe:after}));
 assert.equal((recipe.settings.planComparison as any).intent,undefined);
 assert.deepEqual([...comparePlans(s,recipe.settings.planComparison as any,{preview:true}).pairs.keys()],[...comparePlans(s,after.settings.planComparison as any,{preview:true}).pairs.keys()]);
});
function scoreComparison(){
 const s=p0Fixture(),selected=observationRows(s,{participant:'',task:'',condition:'',tag:'',preview:true},'all','scores');
 const left=selected.filter(r=>r.group==='A'),right=selected.filter(r=>r.group==='B');
 const design=confirmGroupDesign(left,right,'external_score',['group','A','B'],'independent');
 const item:AnalysisResult={id:'confirmed-comparison',title:'Synthetic comparison',scope:'',note:'',created:'2027-01-01',rows:[],recipe:{version:1,figure:'statistics',participantIds:[],taskNames:[],conditionNames:[],tags:[],clusterId:'',settings:{statsTab:'Group comparison',group:'group',datasetId:'scores',metric:'external_score',preview:true,'stats.left':'A','stats.right':'B','stats.design':design}}};
 return {s,item,design};
}
test('P0 report numbers reuse the confirmed selection and refuse stale design; legacy recipes retain their values',()=>{
 const {s,item}=scoreComparison(),facts=reportFacts(s,item).facts;assert.ok(facts.length);close(facts.find(f=>f.label==='p')!.value!,.016486268319366837);
 const legacy=structuredClone(item);delete legacy.recipe!.settings['stats.design'];assert.deepEqual(reportFacts(s,legacy).facts.map(f=>f.value),facts.map(f=>f.value));
 s.datasets[0].rows[0].score=null;assert.match(reportFacts(s,item).reason!,/Confirm the study design/);assert.deepEqual(reportFacts(s,item).facts,[]);
});
test('P0 descriptive-only saved comparisons offer means and sample sizes without checkable p values',()=>{
 const {s,item}=scoreComparison();item.recipe!.settings['stats.descriptiveOnly']=true;
 const facts=reportFacts(s,item).facts;assert.deepEqual(facts.map(f=>f.label),['N A','N B','Mean A','Mean B']);assert.equal(facts[2].value,11/3);assert.ok(!facts.some(f=>f.label==='p'||f.label==='CI low'));
});
test('P0 new optional reading and design metadata survive JSON, Sheets codec, conflicts and ZIP without altering IDs',async()=>{
 const {s,item}=scoreComparison();s.analysisResults=[item];s.views[0].planComparison!.intent={version:1,kind:'correction',reason:'Synthetic review reason',decision:'undecided'};
 assert.ok(isStudy(s));const tables=projectTables(s,prepareSave(null,{active:s.id,projects:[s]},'synthetic-p0').journals[0].entries[0]),decoded=tableProject(tables).study;
 for(const candidate of [JSON.parse(JSON.stringify(s)),decoded,(await readLocalArchive(await localArchive(s,async()=>new Blob(['SYNTHETIC'])))).study]){
   assert.ok(isStudy(candidate));assert.deepEqual(candidate.views[0].planComparison,s.views[0].planComparison);assert.deepEqual(candidate.analysisResults![0].recipe!.settings['stats.design'],item.recipe!.settings['stats.design']);assert.deepEqual(candidate.evidence.map((e:any)=>e.id),s.evidence.map(e=>e.id));
 }
 const local=structuredClone(s),remote=structuredClone(s);local.views[0].planComparison!.intent!.reason='Local';remote.views[0].planComparison!.intent!.reason='Sheet';
 const merged=mergeSheetProject(s,local,remote);assert.equal(merged.conflicts.length,1);assert.equal(merged.unresolved.length,1);
 const resolved=mergeSheetProject(s,local,remote,{[merged.conflicts[0].path]:'remote'});assert.equal(resolved.study.views[0].planComparison!.intent!.reason,'Sheet');assert.ok(resolved.valid);
});

test('P0 discovered groups default to descriptive facts, even without a trusted old grouping recipe',()=>{
 const {s,item}=scoreComparison();const group='cluster_p0',selected=observationRows(s,{participant:'',task:'',condition:'',tag:'',preview:true},'all','scores').map(r=>({...r,[group]:r.group==='A'?'Cluster 1':'Cluster 2'}));
 const left=selected.filter(r=>r[group]==='Cluster 1'),right=selected.filter(r=>r[group]==='Cluster 2');
 const design=confirmGroupDesign(left,right,'external_score',[group,'Cluster 1','Cluster 2'],'independent');
 Object.assign(item.recipe!.settings,{group,'stats.left':'Cluster 1','stats.right':'Cluster 2','stats.design':design});item.recipe!.clusterId=group;
 const facts=reportFacts(s,item);assert.equal(facts.reason,undefined);assert.deepEqual(facts.facts.map(f=>f.label),['N A','N B','Mean A','Mean B']);
 item.recipe!.settings['stats.design']={...design,exploratory:true};assert.ok(reportFacts(s,item).facts.some(f=>f.label==='p'));
 assert.equal(groupComparison(left,right,'external_score',[group,'Cluster 1','Cluster 2'],design,false,true).test,undefined);
});
test('P0 optional internal reasons never enter default public review and later edits preserve frozen reports',()=>{
 const s=reportCheckFixture(),resolved={...s,analysisResults:s.analysisResults!.map(a=>{const {recipe,...fixed}=a;return fixed})};
 const frozen=freezeReport(s,resolved,defaultReportOptions,reportInputToken(s));const before=JSON.stringify(frozen.reportVersions);
 const item=frozen.analysisResults!.find(a=>a.recipe?.figure==='streams')!;
 (item.recipe!.settings.planComparison as any).intent={version:1,kind:'interpretation',reason:'PRIVATE_INTERNAL_REASON',decision:'insufficient'};
 assert.equal(JSON.stringify(frozen.reportVersions),before);
 const review=prepareReview({...frozen,analysisResults:frozen.analysisResults!.map(a=>{const {recipe,...rest}=a;return rest})},defaultReportOptions,frozen);
 assert.ok(!JSON.stringify(review).includes('PRIVATE_INTERNAL_REASON'));
});
test('P0 transcript receipt starts the review window and cancellation closes an actual sent request',()=>{
 const run={...newRun('C04',false),started:'2027-01-01T00:00:00Z'},plan=readPlan(null);
 for(const [action,t] of [['Sent request',0],['Received transcript',200],['Imported transcript',600],['Sent request',800],['Canceled',950]] as [Action,number][])run.events.push(record(run,plan,'preparation',action,{interaction: t<800?'a':'b'},new Date(Date.parse(run.started)+t)));
 assert.equal(researchTiming(run).request_wait_ms,350);assert.equal(researchTiming(run).review_window_ms,400);assert.equal(researchTiming(run).open_requests,0);
});

test('P0 independent and overlapping fixtures both preserve valid session/task links',()=>{assert.ok(isStudy(p0Fixture()));assert.ok(isStudy(p0Fixture(true)))});

test('P0 restoring or synchronizing a reviewed finding is not counted as a new human review',()=>{
 const a=reportCheckFixture(),b=structuredClone(a),f=b.report!.findings[0];f.review={...f.review!,at:'2027-01-01T01:00:00Z'};
 assert.deepEqual(committedFindingReviews(a,b),[f.id]);
 const op={id:'test-op',origin:'undo'};for(const origin of ['undo','redo','sheet','import','ai']){b.operations=[{...op,origin} as any];assert.deepEqual(committedFindingReviews(a,b),[])}
 b.operations=[{...op,origin:'human'} as any];assert.deepEqual(committedFindingReviews(a,b),[f.id]);
});

test('P0 reading/design conflict labels identify the saved work without exposing a raw field path',()=>{
 const s=p0Fixture(),item={id:'design-result',title:'My comparison'};s.analysisResults=[item as any];
 const label=(path:string[])=>sheetConflictLabel(s,{path:JSON.stringify(path),label:path.join(' › '),base:0,local:1,remote:2});
 assert.equal(label(['views','reading-view','planComparison','intent','reason']),'Compare readings · Comparison reason');
 assert.equal(label(['analysisResults','design-result','recipe','settings','planComparison','intent','kind']),'My comparison · Comparison purpose');
 assert.equal(label(['analysisResults','design-result','recipe','settings','stats.design','scope']),'My comparison · Confirmed sample');
 assert.equal(label(['analysisResults','design-result','recipe','settings','stats.design','method']),'My comparison · Study design');
 assert.equal(label(['analysisResults','design-result','recipe','settings','stats.design','exploratory']),'My comparison · Exploratory test');
});

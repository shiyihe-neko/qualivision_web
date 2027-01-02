import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reportCheckFixture} from './fixtures/reportCheckStudy';
import {reportFixture} from './fixtures/reportStudy';
import {reportFacts,linkReportedValue,factToken,checkReportedValue,validReportedValues} from '../prototype/reportChecks';
import {findingStatus,findingInputs,reviewFinding,refreshLinkedEvidence,linkedItemState} from '../prototype/claimDependencies';
import {freezeReport,frozenReview,reportInputToken,preserveFrozenReports} from '../prototype/reportVersions';
import {compareReportVersions} from '../prototype/reportDiff';
import {isStudy,newStudy,type Study,type AnalysisResult} from '../prototype/model';
import {upgradeProject,prepareSave,projectBackup} from '../prototype/projectHistory';
import {projectTables,tableProject} from '../prototype/projectSheets';
import {mergeSheetProject} from '../prototype/sheetSync';
import {defaultReportOptions} from '../prototype/reporting';
import {prepareReview} from '../prototype/reviewer';
import {renameMeasure,renameCodebook} from '../prototype/identityRegistry';
import {localArchive,readLocalArchive} from '../prototype/projectArchive';

const finding=(s:Study,id='finding-ab')=>s.report!.findings.find(f=>f.id===id)!;
const item=(s:Study,id='ab-report')=>s.analysisResults!.find(a=>a.id===id)!;
const state=(s:Study,id='finding-ab')=>findingStatus(s,finding(s,id));
function freeze(s:Study){const rendered={...s,analysisResults:s.analysisResults!.map(a=>{const {recipe,...rest}=a;return {...rest,rows:recipe?[{Synthetic:0}]:a.rows}})};return freezeReport(s,rendered,defaultReportOptions,reportInputToken(s))}
test('report checks reproduce A=.30 B=.20 with one fixed 120-second denominator, including zero deltas and missing denominators',()=>{
  const s=reportCheckFixture(),facts=reportFacts(s,item(s)).facts;
  const value=(key:string,side:number)=>facts.find(f=>JSON.stringify(JSON.parse(f.key).slice(1))===JSON.stringify(['Overview',key,side]))!;
  assert.equal(value('coverage',0).value,30);assert.equal(value('coverage',1).value,20);assert.equal(value('coverage',2).value,-10);assert.equal(value('coverage',2).unit,'pp');
  assert.equal(value('marks',2).value,0);assert.equal(state(s).canReview,true);assert.match(value('coverage',0).basis,/same original sample/);
  assert.equal(value('coverage',0).rows[0].A,30);assert.equal(value('coverage',0).rows[0].B,20);assert.equal(value('coverage',0).rows[0]['Eligible seconds'],120);
  item(s).recipe!.settings.timeDefinition={version:1,basis:'code',eligibleCodeId:'check'};
  assert.equal(reportFacts(s,item(s)).facts.find(f=>JSON.stringify(JSON.parse(f.key).slice(1))===JSON.stringify(['Overview','coverage',0]))!.value,null);
});
test('an overridden Original mark does not invalidate two saved readings that do not use it',()=>{
  const s=reportCheckFixture();s.evidence[0].end=60;
  assert.equal(state(s).state,'current');assert.equal(state(s,'finding-coding').state,'review');
});
test('a bound score retains zero, excludes missing, and rejects mismatched reported numbers rather than silently fixing prose',()=>{
  let s=reportFixture();const fact=reportFacts(s,item(s,'score-report')).facts.find(f=>f.label==='Overall · Mean')!;assert.equal(fact.value,0);
  s=linkReportedValue(s,'finding-score','score-report',fact.key,1,5,factToken(fact));assert.equal(state(s,'finding-score').canReview,false);
  assert.throws(()=>reviewFinding(s,'finding-score',findingInputs(s,finding(s,'finding-score'))),/linked numbers/);assert.match(finding(s,'finding-score').interpretation,/starts at zero/);
  s.datasets[0].rows[0].score=null;assert.equal(checkReportedValue(s,finding(s,'finding-score').values![0]).state,'missing');
});
test('changing values, unit/role, participant sample or coding affects only linked conclusions; unrelated columns do not invalidate numeric findings',()=>{
  let s=reportCheckFixture();const score=finding(s,'finding-score');s=reviewFinding(s,score.id,findingInputs(s,score));
  s.datasets[0].rows[0].missing=99;assert.equal(state(s,'finding-score').state,'current');
  s.codingPlans![0].edits[0].marks[0].clip.end=48;assert.equal(state(s).state,'review');assert.equal(state(s,'finding-score').state,'current');assert.equal(state(s).values[0].state,'value');
  s.datasets[0].rows[0].score=4;assert.equal(state(s,'finding-score').state,'review');
});
test('units and scope changes cannot be acknowledged by a matching numeric literal',()=>{
  let s=reportCheckFixture();const fact=reportFacts(s,item(s,'score-report')).facts.find(f=>f.label==='Overall · Mean')!;
  s=linkReportedValue(s,'finding-score','score-report',fact.key,0,5,factToken(fact));
  s.datasets[0].measures!.find(m=>m.key==='score')!.unit='points';assert.equal(checkReportedValue(s,finding(s,'finding-score').values![0]).state,'scope');
  assert.equal(state(s,'finding-score').canReview,false);
});
test('binding stale data is rejected, explicit links survive display renames, and arbitrary fixed snapshots are not automatically verified',()=>{
  let s=reportCheckFixture();const fact=reportFacts(s,item(s,'score-report')).facts.find(f=>f.label==='Overall · Mean')!;
  const stale=structuredClone(s);stale.datasets[0].rows[0].score=1;assert.throws(()=>linkReportedValue(stale,'finding-score','score-report',fact.key,0,5,factToken(fact)),/changed/);
  s=linkReportedValue(s,'finding-score','score-report',fact.key,0,5,factToken(fact));s=renameMeasure(renameCodebook(s,'Main','Strategy book'),'scores','score','Renamed score');
  assert.equal(checkReportedValue(s,finding(s,'finding-score').values![0]).state,'match');
  const snapshot={...item(s),recipe:undefined,rows:[{Mean:123}]};assert.deepEqual(reportFacts(s,snapshot).facts,[]);
});
test('numeric link metadata is optional for old projects and invalid or detached links never produce a verified finding',()=>{
  const s=reportCheckFixture();assert.ok(isStudy(s));assert.ok(isStudy(reportFixture()));
  for(const bad of [{...finding(s).values![0],value:NaN},{...finding(s).values![0],precision:0},{...finding(s).values![0],context:null}])assert.equal(validReportedValues([bad] as any),false);
  finding(s).items=[];assert.equal(state(s).canReview,false);assert.equal(state(s).values[0].attached,false);
});
test('a replaced but text-identical source must refresh the saved anchor before a claim can be reviewed',()=>{
  let s=reportCheckFixture();const a=item(s,'excerpt-report'),m=s.materials![0];
  // A reviewed replacement can have the same words; its new version is still a different citation.
  m.annotations![0].anchor={...m.annotations![0].anchor!,revision:'new-review-version'};
  const current=linkedItemState(s,a);assert.ok(current.outdated||current.blocked);assert.equal(state(s,'finding-excerpt').canReview,false);
});
test('saved reading comparison contains only the approved sample, precise side-specific ranges and aliases, and works without included media',()=>{
  const s=reportCheckFixture(),resolved={...s,analysisResults:s.analysisResults!.map(a=>{const {recipe,...rest}=a;return rest})};
  const review=prepareReview(resolved,defaultReportOptions,s),c=review.traces[3].items[0].comparison!;
  assert.ok(c);assert.deepEqual(c.labels,['Interpretation A','Interpretation B']);
  assert.equal(c.values.find(r=>r.Measure==='Coverage (pooled time)')!.A,30);assert.equal(c.values.find(r=>r.Measure==='Coverage (pooled time)')!.B,20);
  assert.ok(c.sides[0].rows.some(r=>r.range==='00:00–00:36'));assert.ok(c.sides[1].rows.some(r=>r.range==='00:00–00:24'));
  assert.ok(c.sides.flatMap(s=>s.rows).every(r=>r.person==='R01'));assert.ok(!JSON.stringify(c).includes('person-001'));
  assert.equal(prepareReview(resolved,{...defaultReportOptions,evidence:false},s).traces[3].items[0].comparison!.sides[0].rows.length,0);
});
test('frozen versions keep checked values and comparison ranges unchanged after current data and sources disappear',()=>{
  const s=freeze(reportCheckFixture()),v=s.reportVersions![0],before=JSON.stringify(v);assert.ok(isStudy(s));
  assert.equal(v.manifest.findings[3].values![0].value,30);assert.equal(v.manifest.findings[3].snapshotIndex,3);
  assert.ok(v.snapshot.traces[3].items[0].comparison!.sides.every(s=>s.rows.every(r=>!r.files.length)));
  const next={...s,codingPlans:[],materials:[],evidence:[],assignments:[]};assert.equal(JSON.stringify(next.reportVersions![0]),before);assert.deepEqual(frozenReview(v),frozenReview(next.reportVersions![0]));
  assert.throws(()=>preserveFrozenReports(s,{...s,reportVersions:[]}));
  const ambiguous=structuredClone(s);ambiguous.reportVersions![0].manifest.findings[1].snapshotIndex=0;assert.equal(isStudy(ambiguous),false);
});
test('report comparison identifies exact changed, added and removed conclusions, including two frozen editions and legacy manifests',()=>{
  let s=freeze(reportCheckFixture());const v1=s.reportVersions![0];finding(s,'finding-score').interpretation+=' Revised.';s=reviewFinding(s,'finding-score',findingInputs(s,finding(s,'finding-score')));s=freeze(s);
  const diffs=compareReportVersions(s,v1,s.reportVersions![1]);assert.deepEqual(diffs.find(d=>d.id==='finding-score')!.changes,['Interpretation changed']);assert.equal(diffs.find(d=>d.id==='finding-ab')!.changes.length,0);
  finding(s,'finding-ab').excluded=true;assert.match(compareReportVersions(s,v1).find(d=>d.id==='finding-ab')!.changes.join(),/Removed/);
  const legacy=structuredClone(v1);legacy.manifest.findings.forEach(f=>{delete f.snapshotIndex;delete f.values});assert.equal(compareReportVersions(s,legacy).length,4);
});
test('privacy aliases and export visibility do not manufacture changes or map a finding to another snapshot position',()=>{
  let s=reportCheckFixture();finding(s).title='Test person · Reading';s=reviewFinding(s,'finding-ab',findingInputs(s,finding(s)));s=freeze(s);
  assert.equal(compareReportVersions(s,s.reportVersions![0]).find(r=>r.id==='finding-ab')!.changes.length,0);
  const resolved={...s,analysisResults:s.analysisResults!.map(a=>{const {recipe,...rest}=a;return {...rest,restricted:a.id==='score-report'}})};
  const fixed=freezeReport(s,resolved,{...defaultReportOptions,findings:false},reportInputToken(s)).reportVersions!.at(-1)!;
  assert.equal(fixed.manifest.findings.find(f=>f.id==='finding-score')!.snapshotIndex,undefined);
  assert.equal(fixed.manifest.findings.find(f=>f.id==='finding-ab')!.snapshotIndex,2);
});
test('checks, citations and frozen comparison data round-trip project JSON, Sheets codec, conflict merge and ZIP backups',async()=>{
  const s=freeze(reportCheckFixture()),revision=prepareSave(null,{active:s.id,projects:[s]},'synthetic').journals[0].entries[0];
  const decoded=tableProject(projectTables(s,revision)).study,archive=await readLocalArchive(await localArchive(s,async()=>new Blob(['SYNTHETIC'])));
  for(const next of [projectBackup(JSON.parse(JSON.stringify(s))).study,decoded,archive.study]){assert.ok(isStudy(next));assert.deepEqual(next.report,JSON.parse(JSON.stringify(s.report)));assert.deepEqual(next.reportVersions,s.reportVersions)}
  const remote=structuredClone(s);remote.report!.findings[0].interpretation+=' remote';const merged=mergeSheetProject(s,s,remote);assert.ok(merged.valid);assert.equal(merged.conflicts.length,0);assert.deepEqual(merged.study.reportVersions,s.reportVersions);
});
test('statistical checks use participant means rather than treating repeated tasks as independent people',()=>{
  let s=newStudy('SYNTHETIC repeated measures');s.participants=[{id:'a',name:'A',group:'X'},{id:'b',name:'B',group:'Y'}];
  s.sessions=s.participants.map(p=>({id:p.id+'-session',participantId:p.id,label:'Session',duration:120,recordings:[]}));
  s.observations=s.participants.flatMap(p=>[0,1].map(i=>({id:p.id+i,sessionId:p.id+'-session',participantId:p.id,task:'Compare',condition:p.group,trial:i+1,start:i*60,end:(i+1)*60,reviewed:true})));
  s.datasets=[{id:'score',name:'Scores',grain:'observation',key:'task_id',rows:[{task_id:'a0',value:0},{task_id:'a1',value:10},{task_id:'b0',value:10},{task_id:'b1',value:null}],importedAt:'2027-01-01'}];s=upgradeProject(s);
  const recipe={version:1 as const,figure:'statistics',participantIds:[],taskNames:[],conditionNames:[],tags:[],clusterId:'',settings:{mode:'Statistics',statsTab:'Descriptive',datasetId:'score',metric:'external_value',preview:true,group:'overall','stats.unit':'participant'}};
  const a:AnalysisResult={id:'n',title:'Mean',scope:'',note:'',rows:[],created:'now',recipe};const facts=reportFacts(s,a).facts;
  assert.equal(facts.find(f=>f.label==='Overall · N')!.value,2);assert.equal(facts.find(f=>f.label==='Overall · Mean')!.value,7.5);
  assert.equal(facts.find(f=>f.label==='Overall · Valid records')!.value,3);assert.equal(facts.find(f=>f.label==='Overall · Missing records')!.value,1);
  a.recipe!.settings['stats.unit']='run';assert.equal(reportFacts(s,a).facts.find(f=>f.label==='Overall · N')!.value,3);assert.equal(reportFacts(s,a).facts.find(f=>f.label==='Overall · Mean')!.value,20/3);
  assert.ok(facts.every(f=>!Number.isNaN(f.value)));
});

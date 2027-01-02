import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSample} from '../prototype/samples';
import {identityFixture} from './fixtures/identityStudy';
import {upgradeProject,prepareSave} from '../prototype/projectHistory';
import {queryAnalysis,codingProjection,comparisonProjection} from '../prototype/analysisEngine';
import {analysisDependencies,dependencyStatus,reviewAnalysisResult} from '../prototype/analysisDependencies';
import {renameCodebook,renameMeasure} from '../prototype/identityRegistry';
import {editPassage,readerPassages} from '../prototype/materialContent';
import {relations,expandLegacy} from '../prototype/clipRelations';
import {chooseForClip} from '../prototype/clipChoices';
import {newPlan,setMain,changePlan} from '../prototype/codingPlans';
import {commitProjectCommand} from '../prototype/projectCommands';
import {projectTables,tableProject} from '../prototype/projectSheets';
import {type AnalysisResult,type Study} from '../prototype/model';
import type {ReportRecipe} from '../prototype/reportRecipe';
const recipe=():ReportRecipe=>({version:1,figure:'frequency',participantIds:[],taskNames:[],conditionNames:[],tags:[],clusterId:'',settings:{requestedBook:'Main',requestedStream:'Main',selectedCodeId:'all',preview:true,metric:'mark_count'}});
function tracked(s:Study,r=recipe()):AnalysisResult{return {id:'dependency-test',title:'Synthetic analysis',scope:'',note:'',rows:[],created:'2026-12-31',recipe:r,dependencies:analysisDependencies(s,r)}}

test('T09 pure scoped queries agree with hand-counted clips, union coverage and imported zero/missing data',()=>{
  const s=upgradeProject(identityFixture()),result=queryAnalysis(s,{book:'Main',preview:true,datasetId:'scores'});
  assert.equal(result.clips.length,1);assert.equal(result.rows[0].mark_count,1);assert.equal(result.rows[0].duration_seconds,3);
  assert.equal(result.rows[0].duration_percent,5);assert.equal(result.rows[0].external_score,0);assert.equal(result.rows[0].external_missing,null);
  assert.equal(s.assignments.length,1);assert.equal(queryAnalysis(s,{participantIds:['not-present'],preview:true}).rows.length,0);
});
test('T09 Analysis and Compare share one default/alternative coding projection',()=>{
  const s=upgradeProject(createSample('tasks')),base=s.assignments.find(a=>a.codeId==='explore')!;
  const withChoice=expandLegacy(chooseForClip(s,base.id,'reflect')),[group,entries]=[...relations(withChoice)][0];
  const alt=entries.find(e=>e.tag.id!==base.id)!;
  const query={book:'Main',preview:true,readings:[[group,alt.tag.id]] as [string,string][]};
  const analysis=queryAnalysis(withChoice,query),projection=codingProjection(withChoice,query).data,compare=comparisonProjection(withChoice,projection);
  const ids=new Set(analysis.clips.map(c=>c.id));assert.ok(compare.evidence.filter(c=>ids.has(c.id)).every(c=>analysis.taskIds.has(c.observationId)));
  assert.ok(analysis.data.assignments.some(a=>a.id===alt.tag.id));assert.ok(!compare.assignments.some(a=>a.id===base.id));
  assert.deepEqual(compare.assignments,analysis.data.assignments);
});
test('T09 the named primary coding plan is used by both default projections',()=>{
  let s=upgradeProject(identityFixture());s=newPlan(s,'Main','Test alternate');
  const plan=s.codingPlans![0];s=changePlan(s,plan,'task-1','assignment-1',[{codeId:'code-1',start:10,end:20,recordingIds:['video-1']}]);
  s=setMain(s,'Main',plan.id);
  const actual=queryAnalysis(s,{book:'Main',preview:true});assert.equal(actual.rows[0].duration_seconds,10);assert.equal(actual.clips[0].start,10);
  assert.equal(comparisonProjection(s,codingProjection(s).data).evidence[0].start,10);
  assert.equal(queryAnalysis(s,{book:'Main',preview:true,plans:[['Main','']]}).rows[0].duration_seconds,3);
});
test('T09 changing an unrelated participant clip leaves scoped fingerprints current; relevant timing invalidates values',()=>{
  const s=upgradeProject(createSample('tasks')),r=recipe();r.participantIds=['P01'];const result=tracked(s,r);
  const other=structuredClone(s),outside=other.evidence.find(e=>other.observations.find(o=>o.id===e.observationId)!.participantId!=='P01'&&e.end!==undefined)!;
  outside.end=outside.start+1;assert.equal(dependencyStatus(other,result).state,'current');
  const relevant=structuredClone(s),inside=relevant.evidence.find(e=>e.observationId==='O01'&&e.end!==undefined)!;inside.end=inside.start+1;
  assert.equal(dependencyStatus(relevant,result).values,true);
});
test('T09 codebook and measure display renames change labels without invalidating numeric or interpretive inputs',()=>{
  const s=upgradeProject(identityFixture()),r=recipe();r.settings.datasetId='scores';r.settings.metric='external_score';
  const result=tracked(s,r),named=renameMeasure(renameCodebook(s,'Main','Strategies'),'scores','score','Task score');
  const status=dependencyStatus(named,result);assert.equal(status.values,false);assert.equal(status.meaning,false);assert.equal(status.labels,true);
});
test('T09 source corrections require interpretation review for coding results without pretending the counts changed',()=>{
  const s=upgradeProject(identityFixture()),result=tracked(s),m=s.materials![0];
  const next=editPassage(s,m,readerPassages(s,m)[0],'Compare the options');
  const status=dependencyStatus(next,result);assert.equal(status.values,false);assert.equal(status.meaning,true);assert.equal(status.state,'review');
});
test('T09 a purely numeric summary is independent of unrelated transcript corrections',()=>{
  const s=upgradeProject(identityFixture()),r=recipe();r.figure='statistics';r.settings={...r.settings,statsTab:'Descriptive',metric:'external_score',datasetId:'scores'};
  const result=tracked(s,r),m=s.materials![0],next=editPassage(s,m,readerPassages(s,m)[0],'Compare the options');
  assert.equal(dependencyStatus(next,result).state,'current');
  next.datasets[0].rows[0].score=2;assert.equal(dependencyStatus(next,result).values,true);
});
test('T09 presentation-only settings and operation logs do not make analytical inputs stale',()=>{
  const s=upgradeProject(identityFixture()),r=recipe(),result=tracked(s,r);
  const layout={...result,recipe:{...r,settings:{...r.settings,layout:'stacked',showLabels:false,width:800}}};
  assert.equal(dependencyStatus(s,layout).state,'current');
  const command=commitProjectCommand(s,{...s,title:'Synthetic project renamed'},{actor:{kind:'local',id:'test'}}).study;
  assert.equal(dependencyStatus(command,result).state,'current');
});
test('T09 explicit interpretation review is guarded against stale previews and survives native Sheets round trip',()=>{
  const s=upgradeProject(identityFixture()),result=tracked(s);s.analysisResults=[result];
  s.evidence[0].end=5;assert.equal(dependencyStatus(s,result).state,'review');
  const expected=analysisDependencies(s,result.recipe!),next=reviewAnalysisResult(s,result.id,expected);
  assert.equal(dependencyStatus(next,next.analysisResults![0]).state,'current');assert.ok(next.analysisResults![0].reviewedAt);
  s.evidence[0].end=6;assert.throws(()=>reviewAnalysisResult(s,result.id,expected),/changed again/);
  const revision=prepareSave(null,{active:next.id,projects:[next]},'test').journals[0].entries[0],restored=tableProject(projectTables(next,revision)).study;
  assert.deepEqual(restored.analysisResults![0].dependencies,next.analysisResults![0].dependencies);
});
test('T09 missing inputs and older snapshots remain explicit rather than turning into fabricated zero results',()=>{
  const s=upgradeProject(identityFixture()),r=recipe();r.settings.datasetId='scores';const result=tracked(s,r);
  const missing={...s,datasets:[]};assert.equal(dependencyStatus(missing,result).state,'missing');
  assert.equal(dependencyStatus(s,{...result,dependencies:undefined}).state,'legacy');
  assert.throws(()=>queryAnalysis(s,{datasetId:'absent'}),/no longer available/);
});
test('T09 a live recipe distinguishes preview coverage from an untraceable legacy snapshot',async()=>{
  const {findingCoverage}=await import('../prototype/reporting');const s=upgradeProject(identityFixture());
  const result=s.analysisResults![0];assert.equal(findingCoverage(s,[result]),'Coverage in report preview');
  assert.equal(findingCoverage(s,[{...result,recipe:undefined}]),'Coverage unavailable');
});

test('external-only legacy and typed recipes ignore code definitions, but retain actual numeric and review inputs',async()=>{
  const {reportFacts}=await import('../prototype/reportChecks');
  const s=upgradeProject(identityFixture()),r=recipe();r.figure='statistics';r.settings={...r.settings,datasetId:'scores',metric:'score',statsTab:'Descriptive'};
  const result=tracked(s,r),changed=structuredClone(s);changed.codes[0].definition='Different interpretation';changed.codes[0].version++;
  assert.equal(dependencyStatus(changed,result).state,'current');
  assert.ok(!result.dependencies!.refs.some(r=>r.kind==='code'||r.kind==='material'));
  assert.equal(reportFacts(s,result).facts.find(f=>f.label==='Overall · Mean')!.value,0);
  changed.datasets[0].rows[0].score=9;assert.equal(dependencyStatus(changed,result).values,true);
  assert.equal(reportFacts(changed,result).facts.find(f=>f.label==='Overall · Mean')!.value,9);
  const filtered=tracked(s,{...r,settings:{...r.settings,preview:false}}),notReviewed=structuredClone(s);notReviewed.observations[0].reviewed=false;notReviewed.observations[0].streamReviews=[];
  assert.equal(dependencyStatus(notReviewed,filtered).values,true);
});
test('mixed correlation and coding summaries still require review after relevant code changes',()=>{
  const s=upgradeProject(identityFixture()),r=recipe();r.figure='statistics';r.settings={...r.settings,datasetId:'scores',metric:'external_score','stats.second':'mark_count',statsTab:'Correlation'};
  const result=tracked(s,r),changed=structuredClone(s);changed.codes[0].definition='Changed meaning';
  assert.equal(dependencyStatus(changed,result).meaning,true);
});
test('coverage names task types without inferring missing snapshot instance IDs',async()=>{
  const {findingCoverage,rowOrigins}=await import('../prototype/reporting');const s=upgradeProject(identityFixture());
  const item={...tracked(s),recipe:undefined,origins:rowOrigins([{participant:'P1',task:'Compare'},{participant:'P2',task:'Compare'},{participant:'P2',task:'Check'}])};
  assert.equal(findingCoverage(s,[item]),'2 participants · 2 task types');
});
test('participant-only bindings track included people with no video/task without inventing observations',async()=>{
  const {statisticsSources,executableVariable}=await import('../prototype/statisticsData'),{reportFacts}=await import('../prototype/reportChecks');
  const s=upgradeProject(identityFixture());s.participants.push({id:'no-task',name:'No task',group:'A'});s.datasets[0].rows.push({person_id:'no-task',score:4});
  const selected=queryAnalysis(s,{preview:true,datasetId:'scores'}),variable=executableVariable(statisticsSources(s,selected.rows,s.codes,'Main').find(d=>d.id==='scores')!.variables[0]);
  const r=recipe();r.figure='statistics';r.settings={...r.settings,statsTab:'Descriptive',datasetId:'scores',metric:variable.id,'stats.bindings':[variable]};
  const result=tracked(s,r),facts=reportFacts(s,result).facts;assert.equal(facts.find(f=>f.label==='Overall · N')!.value,2);assert.equal(facts.find(f=>f.label==='Overall · Mean')!.value,2);
  const edited=structuredClone(s);edited.datasets[0].rows[1].score=8;assert.equal(dependencyStatus(edited,result).values,true);
  assert.equal(edited.observations.length,1);assert.equal(edited.evidence.length,1);
});
test('legacy column resolution preserves built-in and already-prefixed meanings when raw names collide',async()=>{
  const {resolvedStatMetric}=await import('../prototype/statisticsData');const s=upgradeProject(identityFixture());
  s.datasets[0].rows[0].external_score=9;s.datasets[0].rows[0].mark_count=100;
  assert.equal(resolvedStatMetric(s,'scores','external_score'),'external_score');
  assert.equal(resolvedStatMetric(s,'scores','mark_count'),'mark_count');
  assert.equal(resolvedStatMetric(s,'scores','score'),'external_score');
  assert.equal(resolvedStatMetric(s,'absent','score'),'score');
});
test('definition impact includes actual coding and cited excerpts but excludes the independent legacy numeric finding',async()=>{
  const {nonAiCloseoutFixture}=await import('./fixtures/nonAiCloseoutStudy'),{codeChangeImpact}=await import('../prototype/codeChangeImpact');
  const s=nonAiCloseoutFixture(),before=JSON.stringify(s),code=s.codes[0],impact=codeChangeImpact(s,code,{...code,definition:'Compares alternatives before deciding; synthetic revision.'});
  assert.deepEqual(impact.analyses.map(a=>a.id).sort(),['coding-report','excerpt-report']);
  assert.deepEqual(impact.findings.map(f=>f.id).sort(),['finding-coding','finding-excerpt']);assert.equal(impact.tasks,4);
  assert.equal(JSON.stringify(s),before);assert.equal(s.observations.length,4);assert.equal(new Set(s.observations.map(o=>o.task)).size,2);
});

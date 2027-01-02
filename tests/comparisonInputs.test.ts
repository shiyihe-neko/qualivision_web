import {test} from 'node:test';
import {f02Concurrent} from './fixtures/f02Concurrent';
import assert from 'node:assert/strict';
import {impactFixture} from './fixtures/impactStudy';
import {p0LiveFixture} from './fixtures/p0LiveStudy';
import {workflowFixture} from './fixtures/workflowStudy';
import {upgradeProject,prepareSave} from '../prototype/projectHistory';
import {comparePlans,impactEvidence,type PlanComparison} from '../prototype/planImpact';
import {captureComparisonInputs,replayComparisonInputs,validComparisonInputs,comparisonMedia,comparisonMetrics} from '../prototype/comparisonInputs';
import {queryFromRecipe} from '../prototype/analysisEngine';
import {pairedMetrics} from '../prototype/pairedStreams';
import {projectTables,tableProject} from '../prototype/projectSheets';
import {mergeSheetProject} from '../prototype/sheetSync';
import {localArchive,readLocalArchive} from '../prototype/projectArchive';
import {isStudy,type Study,type AnalysisResult} from '../prototype/model';
import type {ReportRecipe} from '../prototype/reportRecipe';
const recipe=(s:Study,first='',second=s.codingPlans![0].id):ReportRecipe=>({version:1,figure:'streams',participantIds:[],taskNames:[],conditionNames:[],tags:[],clusterId:'',settings:{preview:true,group:'overall',planComparison:{version:1,bookId:s.books!.find(b=>b.label==='Main')!.id,first,second} satisfies PlanComparison}});
const numbers=(d:ReturnType<typeof comparePlans>)=>comparisonMetrics.map(m=>pairedMetrics([...d.pairs.values()],d.codes,m));
test('F02 QA concurrency setup refuses unrelated namespaces, projects and results without mutation',()=>{
 const s=impactFixture(),library={active:s.id,projects:[s]},before=structuredClone(library);
 assert.throws(()=>f02Concurrent(library,'ordinary-project'),/exact isolated/);
 assert.throws(()=>f02Concurrent(library,'f02-cloud-20270101'),/exact isolated/);assert.deepEqual(library,before);
 const known={...s,id:'synthetic-f02-live-20270101-01',title:'SYNTHETIC ONLY · guard test'};
 assert.throws(()=>f02Concurrent({active:known.id,projects:[known]},'f02-cloud-20270101'),/comparison is unavailable/);
});
test('F02 capture is explicit, value-owned, bounded and replays through the shared plan engine',()=>{
 const s=impactFixture(),before=structuredClone(s),r=recipe(s),input=captureComparisonInputs(s,r);
 assert.deepEqual(s,before);assert.ok(validComparisonInputs(input));assert.equal(isStudy({...s,analysisResults:[{id:'f02',title:'',created:'',scope:'',note:'',rows:[],recipe:r,comparisonInputs:input}]}),true);
 assert.deepEqual(numbers(replayComparisonInputs(input).data),numbers(comparePlans(s,r.settings.planComparison as PlanComparison,queryFromRecipe(r))));
 for(const key of ['analysisResults','reportVersions','report','operations','materials','transcripts'])assert.equal(Object.hasOwn(input.data,key),false);
 assert.ok(input.data.sessions.every(session=>session.recordings.every(r=>!r.src)));
 assert.equal(JSON.stringify(input).includes('SYNTHETIC frozen test edition'),false);
 s.evidence[0].end=18;s.codes[0].definition='Changed after save';s.observations[0].end=100;
 assert.notDeepEqual(numbers(comparePlans(s,r.settings.planComparison as PlanComparison,queryFromRecipe(r))),numbers(replayComparisonInputs(input).data));
 assert.deepEqual(input.data.evidence,before.evidence);assert.deepEqual(input.data.codes,before.codes);
});
test('F02 Original inheritance, code eligibility and numeric context remain reproducible after edits',()=>{
 const s=impactFixture();s.codingPlans![0].edits=[];
 s.datasets=[{id:'numeric',name:'Synthetic numbers',grain:'participant',key:'person',rows:[{person:s.participants[0].id,score:7}],importedAt:''}];
 const r=recipe(s);r.settings.datasetId='numeric';r.settings.timeDefinition={version:1,basis:'code',eligibleCodeId:'code-1'};
 const input=captureComparisonInputs(s,r),old=replayComparisonInputs(input),before=numbers(old.data);
 s.evidence[0].end=22;s.datasets[0].rows[0].score=99;
 assert.deepEqual(numbers(replayComparisonInputs(input).data),before);assert.equal(input.data.datasets[0].rows[0].score,7);
 assert.notDeepEqual(numbers(comparePlans(s,r.settings.planComparison as PlanComparison,queryFromRecipe(r))),before);
 assert.deepEqual(replayComparisonInputs(input).data.pairs.get('task-1')!.coverage,old.data.pairs.get('task-1')!.coverage);
});
test('F02 exact contribution evidence, filtered intervening codes, cuts and missing eligibility survive replay',()=>{
 const s=impactFixture();s.observations[0].workspaceCuts=[{start:70,end:80}];
 for(const [i,p] of s.codingPlans!.entries()){
  const m=p.edits[0].marks[0];m.clip.end=10;
  p.edits[0].marks.push({clip:{...m.clip,id:'middle-'+i,start:12,end:15},tag:{...m.tag,id:'middle-tag-'+i,evidenceId:'middle-'+i,codeId:'check'}},
   {clip:{...m.clip,id:'last-'+i,start:18,end:20},tag:{...m.tag,id:'last-tag-'+i,evidenceId:'last-'+i}});
 }
 const r=recipe(s,'plan-a','plan-b');r.settings.selectedCodeId='code-1';r.settings.timeDefinition={version:1,basis:'code',eligibleCodeId:'check'};
 const input=captureComparisonInputs(s,r),a=comparePlans(s,r.settings.planComparison as PlanComparison,queryFromRecipe(r)),b=replayComparisonInputs(input).data;
 assert.equal(b.pairs.get('task-1')!.coverage!.denominator,null);assert.equal(b.pairs.get('task-1')!.lanes[0].edges.total,0);
 for(const metric of comparisonMetrics)for(const row of pairedMetrics([...a.pairs.values()],a.codes,metric))assert.deepEqual(impactEvidence(b,[...b.pairs.values()],metric,row.key!),impactEvidence(a,[...a.pairs.values()],metric,row.key!));
});
test('F02 participant/task filters and require-all context retain the exact paired sample',()=>{
 const s=upgradeProject(workflowFixture()),r=recipe(s);r.participantIds=[s.participants[0].id];r.requireAllTasks=true;r.taskNames=[s.observations[0].task];
 const input=captureComparisonInputs(s,r),d=replayComparisonInputs(input).data;
 assert.deepEqual([...d.pairs.keys()],[s.observations[0].id]);assert.equal(input.data.participants.length,1);
 assert.ok(input.data.observations.every(o=>o.participantId===s.participants[0].id));
});
test('F02 unknown engines, malformed/nested projects and unsupported comparisons fail explicitly',()=>{
 const s=impactFixture(),r=recipe(s),input=captureComparisonInputs(s,r);
 assert.throws(()=>replayComparisonInputs({...input,engine:'unavailable-v0'}),/unavailable.*not be substituted/);
 const nested={...input,data:{...input.data,analysisResults:[{comparisonInputs:input}]}};assert.equal(validComparisonInputs(nested),false);
 assert.equal(validComparisonInputs({...input,capturedAt:'no-date'}),false);
 assert.throws(()=>captureComparisonInputs(s,{...r,figure:'statistics'}),/Only a two-plan/);
 assert.throws(()=>captureComparisonInputs(s,{...r,participantIds:['not-selected']}),/included tasks/);
 assert.equal(validComparisonInputs({...input,data:{...input.data,assignments:[{id:'bad'}]}}),false);
 assert.equal(isStudy({...s,analysisResults:[{id:'foreign',title:'',created:'',scope:'',note:'',rows:[],comparisonInputs:{...input,data:{...input.data,id:'another-project'}}}]}),false);
 s.codingPlans=[];assert.deepEqual(numbers(replayComparisonInputs(input).data).length,6);
 assert.throws(()=>comparePlans(s,r.settings.planComparison as PlanComparison),/no longer available/);
});
test('F02 saved source media cannot silently switch to a replacement or changed offset',()=>{
 const s=impactFixture(),saved=replayComparisonInputs(captureComparisonInputs(s,recipe(s))).study;
 s.sessions[0].recordings[0].src='synthetic-current.mp4';s.sessions[0].recordings[0].fileKey='current-file';
 assert.equal(comparisonMedia(saved,s).sessions[0].recordings[0].fileKey,'current-file');
 s.sessions[0].recordings[0].sourceRevision='replacement';
 assert.equal(comparisonMedia(saved,s).sessions[0].recordings[0].fileKey,undefined);assert.equal(comparisonMedia(saved,s).sessions[0].recordings[0].src,'');
});
test('F02 JSON, Sheets including text chunks, conflicts and ZIP retain inputs and frozen editions',async()=>{
 const s=p0LiveFixture();s.codes[0].definition='Synthetic long definition '.repeat(2200);
 const r=s.analysisResults![0].recipe!,input=captureComparisonInputs(s,r),frozen=JSON.stringify(s.reportVersions);
 const a:AnalysisResult={...s.analysisResults![0],comparisonInputs:input};s.analysisResults![0]=a;
 assert.ok(isStudy(s));assert.deepEqual(JSON.parse(JSON.stringify(s)).analysisResults[0].comparisonInputs,input);
 const head=prepareSave(null,{active:s.id,projects:[s]},'synthetic-f02').journals[0].entries[0],tables=projectTables(s,head),round=tableProject(tables).study;
 assert.ok(tables.get('_Text')!.length>2);
 assert.deepEqual(round.analysisResults![0].comparisonInputs,input);
 const l=structuredClone(s),remote=structuredClone(s);l.analysisResults![0].comparisonInputs!.recipe.settings.group='group';remote.analysisResults![0].comparisonInputs!.capturedAt='2027-01-02T00:00:00Z';
 const merge=mergeSheetProject(s,l,remote);assert.equal(merge.conflicts.length,1);assert.deepEqual(JSON.parse(merge.conflicts[0].path),['analysisResults',a.id,'comparisonInputs']);
 const resolved=mergeSheetProject(s,l,remote,{[merge.conflicts[0].path]:'remote'});assert.deepEqual(resolved.study.analysisResults![0].comparisonInputs,remote.analysisResults![0].comparisonInputs);assert.ok(resolved.valid);
 const originals=new Map<string,Blob>();for(const sess of s.sessions)for(const recording of sess.recordings)if(recording.fileKey)originals.set(recording.fileKey,new Blob(['Synthetic test']));
 for(const material of s.materials??[])if(material.fileKey)originals.set(material.fileKey,new Blob(['Synthetic text']));
 const zip=await readLocalArchive(await localArchive(round,async key=>originals.get(key)));
 assert.deepEqual(zip.study.analysisResults![0].comparisonInputs,input);assert.equal(JSON.stringify(zip.study.reportVersions),frozen);
 assert.deepEqual(numbers(replayComparisonInputs(zip.study.analysisResults![0].comparisonInputs!).data),numbers(replayComparisonInputs(input).data));
});

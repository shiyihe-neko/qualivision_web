import {test} from 'node:test';
import assert from 'node:assert/strict';
import {impactFixture} from './fixtures/impactStudy';
import {workflowFixture} from './fixtures/workflowStudy';
import {upgradeProject,prepareSave} from '../prototype/projectHistory';
import {comparePlans,comparisonBook,comparisonPlans,impactEvidence,validPlanComparison,type PlanComparison} from '../prototype/planImpact';
import {pairedMetrics,comparisonRecords} from '../prototype/pairedStreams';
import {renameCodebook} from '../prototype/identityRegistry';
import {renamePlan} from '../prototype/codingPlans';
import {analysisDependencies,dependencyStatus} from '../prototype/analysisDependencies';
import {sourcesAvailable,validRecipe,type ReportRecipe} from '../prototype/reportRecipe';
import {projectTables,tableProject} from '../prototype/projectSheets';
import {isStudy,type Study} from '../prototype/model';
const selection=(s:Study,first='plan-a',second='plan-b'):PlanComparison=>({version:1,bookId:s.books!.find(b=>b.label==='Main')!.id,first,second});
const coverage=(d:ReturnType<typeof comparePlans>)=>pairedMetrics([...d.pairs.values()],d.codes,'Overview').find(r=>r.key==='coverage')!;
const recipe=(s:Study):ReportRecipe=>({version:1,figure:'streams',participantIds:[],taskNames:[],conditionNames:[],tags:[],clusterId:'',settings:{mode:'Statistics',showPair:true,preview:true,requestedBook:'Main',requestedStream:'Main',selectedCodeId:'all',planComparison:selection(s),timeDefinition:{version:1,basis:'task'}}});
test('T16 A/B are pure projections, preserve identity and task bounds, and do not change the default or editing plan',()=>{
 const s=impactFixture();s.codingPlans![1].primary=true;s.editingPlan='plan-a';const before=structuredClone(s);
 const d=comparePlans(s,selection(s),{preview:true});assert.deepEqual(s,before);
 assert.deepEqual(d.labels,['Interpretation A','Interpretation B']);assert.equal(d.pairs.size,1);assert.deepEqual(d.pairs.get('task-1')!.lanes.map(l=>l.seconds),[36,24]);
 assert.equal(d.pairs.get('task-1')!.task.end,120);assert.equal(d.pairs.get('task-1')!.coverage!.denominator,120);
});
test('T16 hand-checkable correction/reading changes retain fixed 120-second coverage: .55 to .30, then .30 versus .20',()=>{
 const s=impactFixture();assert.deepEqual(coverage(comparePlans(s,selection(s,'','plan-a'),{preview:true})).values,[55.00000000000001,30]);
 assert.deepEqual(coverage(comparePlans(s,selection(s),{preview:true})).values,[30,20]);
});
test('T16 deleting the final mark yields a valid zero in the same paired task, while completed-only excludes incomplete tasks on both sides',()=>{
 const s=impactFixture();s.codingPlans![1].edits[0].marks=[];
 let d=comparePlans(s,selection(s),{preview:true});assert.equal(d.rows.length,1);assert.deepEqual(coverage(d).values,[30,0]);
 assert.deepEqual(pairedMetrics([...d.pairs.values()],d.codes,'Count').find(r=>r.key==='code-1')!.values,[1,0]);
 s.observations[0].reviewed=false;d=comparePlans(s,selection(s),{preview:false});assert.equal(d.rows.length,0);
 assert.equal(comparePlans(s,selection(s),{preview:true}).rows.length,1);
});
test('T16 shared participant/condition/tag filters apply once; plan changes never duplicate outcomes or participants',()=>{
 const s=upgradeProject(workflowFixture()),pick=selection(s,'','plan-more-checking');s.participants[0].tags=['focus'];
 let d=comparePlans(s,pick,{preview:true,participantIds:['person-001'],conditionNames:['A'],tags:['focus']});assert.deepEqual(d.rows.map(r=>r.observation_id),['task-1']);
 assert.equal(comparePlans(s,pick,{preview:true,participantIds:['person-001'],conditionNames:['B']}).rows.length,0);
 d=comparePlans(s,pick,{preview:true});assert.equal(d.rows.length,6);assert.equal(new Set(d.rows.map(r=>r.participant)).size,6);assert.equal(s.observations.length,6);
});
test('T16 coverage eligibility is fixed to baseline coding, respects reviewed/missing eligibility, and never becomes an invented zero',()=>{
 let s=impactFixture();s.codes.push({...s.codes[0],id:'speech',book:'Eligibility',bookId:undefined,label:'Speech'});
 s.evidence.push({id:'speech-clip',observationId:'task-1',start:0,end:120,memo:''});s.assignments.push({id:'speech-tag',evidenceId:'speech-clip',codeId:'speech',codeVersion:1});s=upgradeProject(s);
 let d=comparePlans(s,selection(s),{preview:true,timeDefinition:{version:1,basis:'code',eligibleCodeId:'speech'}});assert.deepEqual(coverage(d).values,[30,20]);
 assert.equal(d.pairs.get('task-1')!.coverage!.marks[0].clip.id,'speech-clip');
 s.evidence=s.evidence.filter(e=>e.id!=='speech-clip');s.assignments=s.assignments.filter(a=>a.id!=='speech-tag');
 d=comparePlans(s,selection(s),{preview:true,timeDefinition:{version:1,basis:'code',eligibleCodeId:'speech'}});assert.deepEqual(coverage(d).values,[null,null]);assert.equal(d.pairs.size,1);
});
test('T16 overlapping intervals and multiple cameras count elapsed footage once; a point contributes no time',()=>{
 let s=impactFixture();const second={...s.sessions[0].recordings[0],id:'video-2',sourceId:undefined,sourceRevision:undefined,offset:10};s.sessions[0].recordings.push(second);s=upgradeProject(s);
 const a=s.codingPlans![0].edits[0].marks,b=s.codingPlans![1].edits[0].marks;
 for(const m of [a[0],b[0]])m.clip.recordingIds=['video-1','video-2'];
 a.push({clip:{...a[0].clip,id:'overlap-a',start:5,end:15},tag:{...a[0].tag,id:'overlap-a-tag',evidenceId:'overlap-a'}});
 b.push({clip:{...b[0].clip,id:'point-b',start:5,end:undefined},tag:{...b[0].tag,id:'point-b-tag',evidenceId:'point-b'}});
 const d=comparePlans(s,selection(s),{preview:true});assert.deepEqual(coverage(d).values,[30,20]);assert.deepEqual(pairedMetrics([...d.pairs.values()],d.codes,'Overview').find(r=>r.key==='points')!.values,[0,1]);
});
test('T16 independent labels coexist on one clip; comparison does not silently turn them into an exclusive choice',()=>{
 const s=impactFixture();for(const p of s.codingPlans!){const m=p.edits[0].marks[0];p.edits[0].marks.push({clip:m.clip,tag:{...m.tag,id:m.tag.id+'-check',codeId:'check'}})}
 const d=comparePlans(s,selection(s),{preview:true});assert.deepEqual([...d.pairs.values()][0].lanes.map(l=>l.marks.length),[2,2]);
 assert.deepEqual(coverage(d).values,[30,20]);assert.deepEqual(pairedMetrics([...d.pairs.values()],d.codes,'Count').map(r=>r.values),[[1,1],[1,1]]);
});
test('T16 zero aggregate change retains opposing per-task contributions and locates their distinct evidence IDs',()=>{
 const s=impactFixture();s.participants.push({id:'p2',name:'Same display name',group:'A'});s.sessions.push({id:'s2',participantId:'p2',label:'Second',duration:120,recordings:[]});
 s.observations.push({...s.observations[0],id:'t2',sessionId:'s2',participantId:'p2'});
 for(const [i,p] of s.codingPlans!.entries()){const m=p.edits[0].marks[0];p.edits.push({id:'extra-'+i,observationId:'t2',marks:[{clip:{...m.clip,id:'extra-clip-'+i,observationId:'t2',end:i?36:24},tag:{...m.tag,id:'extra-tag-'+i,evidenceId:'extra-clip-'+i}}]})}
 const d=comparePlans(s,selection(s),{preview:true}),tasks=[...d.pairs.values()];assert.deepEqual(coverage(d).values,[25,25]);
 const evidence=impactEvidence(d,tasks,'Overview','coverage');assert.deepEqual(evidence.map(e=>e.pair.task.id),['task-1','t2']);assert.deepEqual(evidence.map(e=>e.matches[1][0][0].clip.id),['clip-b','extra-clip-1']);
});
test('T16 unchanged counts still allow checking boundary changes; display names and regenerated mark IDs alone create no false difference',()=>{
 const s=impactFixture(),d=comparePlans(s,selection(s),{preview:true});assert.equal(impactEvidence(d,[...d.pairs.values()],'Count','code-1').length,1);
 s.codingPlans![1].edits[0].marks[0].clip.end=36;
 const equal=comparePlans(s,selection(s),{preview:true});assert.equal(impactEvidence(equal,[...equal.pairs.values()],'Count','code-1').length,0);
});
test('T16 share evidence includes changed denominators even if target-code counts are unchanged',()=>{
 const s=impactFixture(),m=s.codingPlans![1].edits[0].marks[0];m.clip.end=36;
 s.codingPlans![1].edits[0].marks.push({clip:{...m.clip,id:'check-b',start:40,end:45},tag:{...m.tag,id:'check-tag-b',evidenceId:'check-b',codeId:'check'}});
 const d=comparePlans(s,selection(s),{preview:true}),tasks=[...d.pairs.values()];assert.deepEqual(pairedMetrics(tasks,d.codes,'Share').find(r=>r.key==='code-1')!.values,[100,50]);
 const evidence=impactEvidence(d,tasks,'Share','code-1');assert.equal(evidence[0].matches[1].length,2);
});
test('T16 transition evidence is ordered; changed outgoing edges remain visible for probabilities and missing denominators remain missing',()=>{
 const s=impactFixture();for(const [i,p] of s.codingPlans!.entries()){const m=p.edits[0].marks[0];m.clip.end=10;
 p.edits[0].marks.push({clip:{...m.clip,id:'edge-'+i,start:12,end:15},tag:{...m.tag,id:'edge-tag-'+i,evidenceId:'edge-'+i,codeId:i?'code-1':'check'}})}
 const d=comparePlans(s,selection(s),{preview:true}),tasks=[...d.pairs.values()],key=JSON.stringify(['code-1','check']);
 assert.deepEqual(pairedMetrics(tasks,d.codes,'Probability').find(r=>r.key===key)!.values,[100,0]);
 const e=impactEvidence(d,tasks,'Probability',key)[0];assert.equal(e.matches[0][0][0].clip.start,0);assert.equal(e.matches[0][0][1].clip.start,12);assert.equal(e.matches[1].length,1);
 const records=comparisonRecords(s,d,['Probability']);assert.ok(records.some(r=>r.item==='Compare → Check'&&r.second_value===0));
});
test('T16 renamed books/plans retain stable comparison identity; invalid/missing/cross-book choices fail explicitly',()=>{
 let s=impactFixture(),pick=selection(s);const id=pick.bookId;s=renameCodebook(s,id,'Strategies');s=renamePlan(s,s.codingPlans![0],'New A name');
 assert.equal(comparePlans(s,pick,{preview:true}).labels[0],'New A name');assert.equal(comparisonBook(s,pick).label,'Strategies');
 assert.throws(()=>comparePlans(s,{...pick,second:'missing'}),/no longer available/);assert.equal(validPlanComparison({...pick,second:pick.first}),false);
 assert.equal(comparisonPlans(s,'no-book').length,1);
});
test('T16 saved views and report recipes round-trip comparison IDs/denominator through JSON and Sheets; removed inputs mark unavailable',()=>{
 const s=impactFixture(),r=recipe(s);assert.ok(validRecipe(r));s.views=[{id:'view',name:'Compare',group:'overall',metric:'mark_count',participant:'',task:'',condition:'',weighting:'observation',codeId:'all',datasetId:'',spec:'',query:'',planComparison:selection(s)}];
 s.analysisResults=[{id:'result',title:'Impact',scope:'',note:'',created:'2026-12-31',rows:[],recipe:r}];assert.ok(isStudy(s));
 const v=prepareSave(null,{active:s.id,projects:[s]},'qa').journals[0].entries[0];const decoded=tableProject(projectTables(s,v)).study;
 assert.deepEqual(decoded.views[0].planComparison,selection(s));assert.deepEqual(decoded.analysisResults![0].recipe!.settings.planComparison,selection(s));assert.ok(sourcesAvailable(decoded,r));
 decoded.codingPlans=decoded.codingPlans!.filter(p=>p.id!=='plan-b');assert.equal(sourcesAvailable(decoded,r),false);
});
test('T16 dependencies follow both compared plans, distinguish renamed labels and ignore an unrelated unused plan',()=>{
 let s=impactFixture();const r=recipe(s),result={id:'r',title:'Impact',created:'2026-12-31',scope:'',note:'',rows:[],recipe:r,dependencies:analysisDependencies(s,r)};
 s.codingPlans![1].edits[0].marks[0].clip.end=12;assert.equal(dependencyStatus(s,result).state,'review');
 s=impactFixture();s=renamePlan(s,s.codingPlans![1],'Renamed B');assert.equal(dependencyStatus(s,result).state,'labels');
 s=impactFixture();s.codingPlans!.push({id:'unused',book:'Main',name:'Unused',edits:[]});assert.equal(dependencyStatus(s,result).state,'current');
});
test('T16 plan-promoted definition variants participate without reintroducing mutually exclusive primary alternatives',()=>{
 const s=impactFixture(),base=s.codes[0];s.codes.push({...base,id:'variant',label:'A different definition',variantOf:{id:base.id,version:1}});
 s.codingPlans![1].edits[0].marks[0].tag.codeId='variant';
 const d=comparePlans(s,selection(s),{preview:true});assert.ok(d.codes.some(c=>c.id==='variant'));assert.equal(d.pairs.get('task-1')!.lanes[1].marks.length,1);
 assert.equal(d.pairs.get('task-1')!.lanes[1].marks[0].code.id,'variant');assert.deepEqual(coverage(d).values,[30,20]);
});
test('T16 task-level probability export distinguishes a zero numerator from an unavailable outgoing denominator',()=>{
 const s=impactFixture();s.observations.push({...s.observations[0],id:'no-edge-task',trial:2});
 for(const [i,p] of s.codingPlans!.entries()){const m=p.edits[0].marks[0];m.clip.end=5;p.edits[0].marks.push({clip:{...m.clip,id:'transition-'+i,start:10,end:15},tag:{...m.tag,id:'transition-tag-'+i,evidenceId:'transition-'+i,codeId:i?'code-1':'check'}})}
 const d=comparePlans(s,selection(s),{preview:true}),rows=comparisonRecords(s,d,['Probability']);
 const none=rows.find(r=>r.observation_id==='no-edge-task'&&r.item==='Compare → Check')!;assert.equal(none.first_value,null);assert.equal(none.second_value,null);
 const zero=rows.find(r=>r.observation_id==='task-1'&&r.item==='Compare → Check')!;assert.equal(zero.first_value,100);assert.equal(zero.second_value,0);
});
test('T16 a tied onset never generates a fabricated ordered transition or its video evidence',()=>{
 const s=impactFixture();for(const p of s.codingPlans!){const m=p.edits[0].marks[0];p.edits[0].marks.push({clip:{...m.clip,id:m.clip.id+'-tie'},tag:{...m.tag,id:m.tag.id+'-tie',evidenceId:m.clip.id+'-tie',codeId:'check'}})}
 const d=comparePlans(s,selection(s),{preview:true});assert.deepEqual(pairedMetrics([...d.pairs.values()],d.codes,'Transitions'),[]);
 assert.deepEqual(impactEvidence(d,[...d.pairs.values()],'Transitions',JSON.stringify(['code-1','check'])),[]);
});

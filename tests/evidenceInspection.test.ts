import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inspectionFixture} from './fixtures/inspectionStudy';
import {inspectionSources,inspectionUnits,recordInspection,inspected,inspectionStatus,amendInspectionNote,linkInspection,validInspections} from '../prototype/evidenceInspection';
import {isStudy,type Study} from '../prototype/model';
import {prepareSave} from '../prototype/projectHistory';
import {projectTables,tableProject} from '../prototype/projectSheets';
import {mergeSheetProject} from '../prototype/sheetSync';
import {commitProjectCommand,compensateProjectCommand} from '../prototype/projectCommands';
import {findingStatus,findingInputs,reviewFinding,refreshLinkedEvidence,linkedItemState} from '../prototype/claimDependencies';
import {freezeReport,reportInputToken,frozenReview} from '../prototype/reportVersions';
import {defaultReportOptions} from '../prototype/reporting';
import {prepareReview} from '../prototype/reviewer';
import {localArchive,readLocalArchive} from '../prototype/projectArchive';
const video=(s:Study)=>inspectionSources(s,{observationId:'task-1'}).find(s=>s.kind==='time')!;
const text=(s:Study)=>inspectionSources(s,{participant:'text-only'})[0];
const ranges=(s:Study)=>inspectionUnits(s,video(s)).units;
test('F03 explicit scope, cuts and coding are independent of inspection; sampling does not mutate',()=>{
 const s=inspectionFixture(),before=structuredClone(s),units=ranges(s);
 assert.ok(units.some(u=>u.coded&&u.target.start===1&&u.target.end===4));
 assert.ok(units.filter(u=>!u.coded).some(u=>u.target.start<=40&&u.target.end>=50));
 assert.ok(units.every(u=>u.target.end<=20||u.target.start>=30));assert.ok(units.every(u=>!inspected(s,u)));
 assert.equal(inspectionUnits(s,video(s)).excluded,10);assert.deepEqual(s,before);
 assert.deepEqual(inspectionSources(s,{participant:'missing'}),[]);assert.equal(inspectionSources(s,{taskIds:new Set()}).length,0);
 assert.ok(inspectionSources(s,{participant:'text-only'}).every(s=>s.kind==='text'));
 assert.equal(inspectionSources({...s,materials:[],transcripts:[]},{observationId:'task-1'}).filter(s=>s.kind==='time').length,1);
});
test('F03 point events, other recordings and projected coding do not fill an uncoded interval',()=>{
 const s=inspectionFixture();s.evidence[0].end=undefined;assert.ok(ranges(s).every(u=>!u.coded));
 s.evidence[0].end=4;s.evidence[0].recordingIds=['another-recording'];assert.ok(ranges(s).every(u=>!u.coded));
 s.evidence[0].recordingIds=['video-1'];const coding={...s,assignments:[]};assert.ok(inspectionUnits(s,video(s),20,coding).units.every(u=>!u.coded));
});
test('F03 unknown media duration never borrows session duration; text-only passages retain context',()=>{
 const s=inspectionFixture(),unknown=inspectionSources(s,{observationId:'unknown-task'}).find(s=>s.kind==='time')!;
 assert.equal(inspectionUnits(s,unknown).units.length,0);assert.match(inspectionUnits(s,unknown).notice,/unknown/);
 const units=inspectionUnits(s,text(s)).units;assert.equal(units.length,3);assert.match(units[1].target.quote,/contradictory/);assert.match(units[1].before!,/opening/);assert.match(units[1].after!,/uncertain/);
 assert.equal(units[1].target.kind,'text');assert.equal(units[1].target.taskId,undefined);
});
test('F03 explicit checks preserve coding and support Undo; source rename keeps checks, replacement invalidates',()=>{
 let s=inspectionFixture();const unit=ranges(s).find(u=>!u.coded)!,coding=JSON.stringify([s.evidence,s.assignments]);
 const checked=recordInspection(s,unit,'Manually inspected; not a completeness claim.');
 assert.ok(validInspections(checked.study.evidenceInspections));assert.ok(isStudy(checked.study));assert.equal(inspected(checked.study,unit),true);assert.equal(JSON.stringify([checked.study.evidence,checked.study.assignments]),coding);
 const c=commitProjectCommand(s,checked.study,{id:'inspection-command',actor:{kind:'local',id:'test'}});assert.ok(c.operation?.undoable);
 const undo=compensateProjectCommand(c.study,'inspection-command',{id:'undo-check',actor:{kind:'local',id:'test'}});assert.equal(undo.study.evidenceInspections?.length??0,0);
 s=checked.study;s.sessions[0].recordings[0].label='Renamed';s.sessions[0].recordings[0].path='renamed.mp4';assert.equal(inspectionStatus(s,checked.record),'current');
 s.sessions[0].recordings[0].fileKey='replacement-original';assert.equal(inspectionStatus(s,checked.record),'review');assert.ok(!inspected(s,ranges(s)[0]));assert.throws(()=>recordInspection(s,unit,''),/changed/);
 s.sessions[0].recordings=[];assert.equal(inspectionStatus(s,checked.record),'missing');
});
test('F03 coding edits do not erase checks, while timing/cuts/text edits require recheck',()=>{
 const s=inspectionFixture(),checked=recordInspection(s,ranges(s).find(u=>!u.coded)!,'');
 checked.study.evidence[0].end=15;assert.equal(inspectionStatus(checked.study,checked.record),'current');
 assert.ok(recordInspection(checked.study,ranges(s)[0],'Checked before resegmentation'));
 for(const mutate of [(s:Study)=>{s.sessions[0].recordings[0].offset=1},(s:Study)=>{s.observations[0].workspaceCuts=[]}]){
  const changed=structuredClone(checked.study);mutate(changed);assert.equal(inspectionStatus(changed,checked.record),'review');
 }
 const t=recordInspection(s,inspectionUnits(s,text(s)).units[1],'Counterexample candidate');t.study.materials!.find(m=>m.id==='text-only-source')!.text+=' changed';assert.equal(inspectionStatus(t.study,t.record),'review');
});
test('F03 invalid records and forged/out-of-scope units cannot be saved',()=>{
 const s=inspectionFixture(),u=ranges(s)[0];assert.throws(()=>recordInspection(s,{...u,target:{...u.target,start:NaN}},''),/valid/);
 assert.throws(()=>recordInspection(s,{...u,target:{...u.target,start:20,end:25}},''),/available/);
 assert.throws(()=>recordInspection(s,{...u,target:{...u.target,participantId:'other'}},''),/valid/);
 const r=recordInspection(s,u,'').record;assert.equal(validInspections([r,r]),false);assert.equal(validInspections([{...r,target:{...r.target,kind:'text',materialId:'x',start:0.5}}]),false);
});
test('F03 undecided inspection stays internal; explicit support/counter and source review do not rewrite findings',()=>{
 const s=inspectionFixture(),checked=recordInspection(s,ranges(s).find(u=>!u.coded)!,'Possible exception');
 let next=linkInspection(checked.study,checked.record.id,'inspection-finding','undecided');assert.equal(next.report!.findings[0].items.length,0);assert.equal(next.analysisResults!.length,s.analysisResults!.length);
 next=linkInspection(next,checked.record.id,'inspection-finding','counter');assert.equal(next.report!.findings[0].items[0].counter,true);assert.equal(next.evidence.length,s.evidence.length);assert.equal(next.report!.findings[0].interpretation,s.report!.findings[0].interpretation);
 next=reviewFinding(next,'inspection-finding',findingInputs(next,next.report!.findings[0]));assert.equal(findingStatus(next,next.report!.findings[0]).state,'current');
 next.sessions[0].recordings[0].fileKey='changed';assert.equal(findingStatus(next,next.report!.findings[0]).canReview,false);assert.throws(()=>linkInspection(next,checked.record.id,'inspection-finding','support'),/Recheck/);
});
test('F03 report traces can play uncoded evidence, frozen editions stay unchanged after edits',()=>{
 const s=inspectionFixture(),checked=recordInspection(s,ranges(s).find(u=>u.target.start===30)!,'Inspected exception');
 let next=linkInspection(checked.study,checked.record.id,'inspection-finding','counter');
 const options={...defaultReportOptions,evidence:true,identifiers:true};const review=prepareReview(next,options);assert.equal(review.files.length,1);assert.equal(review.traces[0].all.rows[0].counter,true);assert.equal(review.files[0].start,30);
 next=reviewFinding(next,'inspection-finding',findingInputs(next,next.report!.findings[0]));next=freezeReport(next,next,options,reportInputToken(next));const frozen=JSON.stringify(frozenReview(next.reportVersions![0]));
 next.sessions[0].recordings[0].fileKey='replacement';assert.equal(prepareReview(next,options).files.length,0);assert.equal(JSON.stringify(frozenReview(next.reportVersions![0])),frozen);
});
test('F03 Sheets, whole-target conflicts, concurrent check additions and ZIP preserve checks',async()=>{
 const base=inspectionFixture(),a=recordInspection(base,ranges(base)[0],'First'),b=recordInspection(base,ranges(base)[1],'Second');
 const merge=mergeSheetProject(base,a.study,b.study);assert.equal(merge.conflicts.length,0);assert.equal(merge.study.evidenceInspections!.length,2);
 const head=prepareSave(null,{active:a.study.id,projects:[a.study]},'inspection-test').journals[0].entries[0];const tables=projectTables(a.study,head);assert.ok(tables.has('Inspection checks'));const round=tableProject(tables).study;assert.deepEqual(round.evidenceInspections,a.study.evidenceInspections);
 const local=structuredClone(round),remote=structuredClone(round);local.evidenceInspections![0].target.start+=0.1;remote.evidenceInspections![0].target.end-=0.1;
 const conflict=mergeSheetProject(round,local,remote);assert.equal(conflict.conflicts.length,1);assert.deepEqual(JSON.parse(conflict.conflicts[0].path),['evidenceInspections',a.record.id,'target']);
 const resolution=mergeSheetProject(round,local,remote,{[conflict.conflicts[0].path]:'remote'});assert.deepEqual(resolution.study.evidenceInspections,remote.evidenceInspections);
 const zip=await readLocalArchive(await localArchive(round,async()=>new Blob(['Synthetic original bytes'])));assert.deepEqual(zip.study.evidenceInspections,round.evidenceInspections);assert.ok(isStudy(zip.study));assert.ok(isStudy(base));
});

 test('F03 amended notes have stale-write guards and require explicit evidence refresh without losing inspection identity',()=>{
  const s=inspectionFixture(),check=recordInspection(s,ranges(s)[0],'Initial note');
  let next=linkInspection(check.study,check.record.id,'inspection-finding','support');const item=next.analysisResults!.at(-1)!;
  next=amendInspectionNote(next,check.record.id,'Amended note','Initial note');assert.throws(()=>amendInspectionNote(next,check.record.id,'Old edit','Initial note'),/changed/);
  const state=linkedItemState(next,item);assert.equal(state.outdated,true);assert.equal(findingStatus(next,next.report!.findings[0]).canReview,false);
  next=refreshLinkedEvidence(next,item.id,state.input);const current=next.analysisResults!.at(-1)!;assert.equal(current.inspectionId,check.record.id);assert.equal(current.note,'Amended note');assert.equal(linkedItemState(next,current).outdated,false);
 });

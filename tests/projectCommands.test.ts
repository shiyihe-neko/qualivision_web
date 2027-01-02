import {test} from 'node:test';
import assert from 'node:assert/strict';
import {identityFixture} from './fixtures/identityStudy';
import {upgradeProject,prepareSave} from '../prototype/projectHistory';
import {isStudy} from '../prototype/model';
import {commitProjectCommand,compensateProjectCommand,sameCommandState} from '../prototype/projectCommands';
import {editDatasetCell} from '../prototype/datasetEditing';
import {readerPassages,editPassage} from '../prototype/materialContent';
import {projectTables,tableProject} from '../prototype/projectSheets';
import {mergeSheetProject} from '../prototype/sheetSync';
import {renameCodebook} from '../prototype/identityRegistry';

const meta={actor:{kind:'local' as const,id:'synthetic-tab-A'}};
const sample=()=>upgradeProject(identityFixture());
test('T04 one multi-field clip edit is atomic and compensating Undo/Redo retains a complete operation chain',()=>{
  const s=sample(),candidate={...s,evidence:s.evidence.map(e=>({...e,start:2,end:5,memo:'Revised boundary'}))};
  const applied=commitProjectCommand(s,candidate,meta);assert.ok(applied.operation);assert.ok(isStudy(applied.study));
  assert.equal(applied.study.operations!.length,1);assert.ok(applied.operation.changes.length>=3);
  const undone=compensateProjectCommand(applied.study,applied.operation.id,meta);
  assert.equal(undone.study.evidence[0].start,1);assert.equal(undone.study.evidence[0].end,4);assert.equal(undone.study.evidence[0].memo,s.evidence[0].memo);
  assert.equal(undone.study.operations!.length,2);assert.equal(undone.operation!.compensates,applied.operation.id);
  const redone=compensateProjectCommand(undone.study,undone.operation!.id,meta,'redo');
  assert.equal(redone.study.evidence[0].start,2);assert.equal(redone.study.evidence[0].end,5);assert.equal(redone.study.operations!.length,3);
  assert.equal(redone.operation!.origin,'redo');assert.deepEqual(s.evidence[0].memo,'Synthetic evidence');
});
test('T04 undo touches only the corrected measure; a newer independent field is preserved and correction history is retained',()=>{
  const s=sample(),changed=editDatasetCell(s,'scores','person-001','score',5,'Checked independent source',0);
  const applied=commitProjectCommand(s,changed,meta),remote=structuredClone(applied.study);
  remote.datasets[0].rows[0].missing=12;
  const undone=compensateProjectCommand(remote,applied.operation!.id,meta);
  assert.equal(undone.study.datasets[0].rows[0].score,0);assert.equal(undone.study.datasets[0].rows[0].missing,12);
  assert.equal(undone.study.datasets[0].edits!.length,1);assert.equal(undone.study.operations![0].reason,'Checked independent source');
  assert.equal(undone.study.operations!.length,2);
});
test('T04 undo refuses a conflicting later correction, without mutating any project or audit fields',()=>{
  const s=sample(),applied=commitProjectCommand(s,editDatasetCell(s,'scores','person-001','score',5,'First correction',0),meta);
  const newer=commitProjectCommand(applied.study,editDatasetCell(applied.study,'scores','person-001','score',9,'Second correction',5),meta).study;
  const before=structuredClone(newer);
  assert.throws(()=>compensateProjectCommand(newer,applied.operation!.id,meta),/edited again/);assert.deepEqual(newer,before);
  const undone=compensateProjectCommand(newer,newer.operations!.at(-1)!.id,meta);assert.equal(undone.study.datasets[0].rows[0].score,5);
});
test('T04 invalid boundary/coding changes apply nothing, including no half-written audit record',()=>{
  const s=sample(),before=structuredClone(s);
  const candidate=structuredClone(s);candidate.evidence[0].end=100;
  assert.throws(()=>commitProjectCommand(s,candidate,meta));assert.deepEqual(s,before);assert.equal(s.operations,undefined);
  const other={...s,id:'different-project'};assert.throws(()=>commitProjectCommand(s,other,meta),/identity/);
});
test('T04 entity-level inverse preserves a subsequently added independent clip and restores ordering',()=>{
  const s=sample(),clip={...s.evidence[0],id:'new-clip',start:10,end:12},tag={...s.assignments[0],id:'new-assignment',evidenceId:clip.id};
  const applied=commitProjectCommand(s,{...s,evidence:[...s.evidence,clip],assignments:[...s.assignments,tag]},meta);
  const concurrent=structuredClone(applied.study);concurrent.evidence.push({...clip,id:'independent-clip',start:20,end:22});
  concurrent.assignments.push({...tag,id:'independent-tag',evidenceId:'independent-clip'});
  const undone=compensateProjectCommand(concurrent,applied.operation!.id,meta).study;
  assert.deepEqual(undone.evidence.map(e=>e.id),['clip-1','independent-clip']);assert.deepEqual(undone.assignments.map(a=>a.id),['assignment-1','independent-tag']);
  assert.ok(isStudy(undone));
});
test('T04 transcript Undo/Redo preserves cue identity, excerpts and immutable source revisions',()=>{
  const s=sample(),m=s.materials![0];
  const edited=editPassage(s,m,readerPassages(s,m)[0],'Compare the options'),applied=commitProjectCommand(s,edited,meta);
  const id=applied.study.materials![0].sourceRevision,undo=compensateProjectCommand(applied.study,applied.operation!.id,meta);
  assert.equal(undo.study.materials![0].sourceRevision,m.sourceRevision);assert.equal(undo.study.materials![0].text,m.text);
  assert.ok(undo.study.sourceVersions!.some(v=>v.id===id));assert.equal(undo.study.materials![0].annotations![0].quote,'Compare');
  const redo=compensateProjectCommand(undo.study,undo.operation!.id,meta,'redo');assert.equal(redo.study.materials![0].sourceRevision,id);
  assert.equal(redo.study.materials![0].annotations![0].cueId,m.annotations![0].cueId);assert.ok(isStudy(redo.study));
});
test('T04 a reversed operation cannot be applied twice, and legacy module notices can recognize the committed result',()=>{
  const s=sample(),candidate=editDatasetCell(s,'scores','person-001','score',5,'Correction',0),a=commitProjectCommand(s,candidate,meta);
  assert.equal(sameCommandState(candidate,a.study),true);
  const undo=compensateProjectCommand(a.study,a.operation!.id,meta);assert.throws(()=>compensateProjectCommand(undo.study,a.operation!.id,meta),/already reversed/);
});
test('T04 append-only AI decisions are retained even when no coding or text changes',()=>{
  const s=sample(),candidate={...s,aiReviews:[{interaction:'test-run',model:'synthetic-model',at:'2026-12-31T00:00:00Z',recordingId:'video-1',operation:'transcribe-v1' as const,decision:'declined' as const}]};
  const result=commitProjectCommand(s,candidate,{...meta,origin:'ai',originRunId:'synthetic-run',reason:'Human declined draft'});
  assert.equal(result.study.aiReviews!.length,1);assert.equal(result.operation!.undoable,false);assert.equal(result.operation!.originRunId,'synthetic-run');
  assert.equal(result.study.assignments[0].codeId,s.assignments[0].codeId);assert.ok(isStudy(result.study));
});
test('T04 operation history, compensations and actor/source metadata survive JSON and native Sheets codec',()=>{
  const s=sample(),a=commitProjectCommand(s,editDatasetCell(s,'scores','person-001','score',5,'Corrected from fixture',0),meta);
  const undo=compensateProjectCommand(a.study,a.operation!.id,meta).study;
  const revision=prepareSave(null,{active:undo.id,projects:[undo]},'synthetic-test').journals[0].entries[0];
  const restored=tableProject(projectTables(undo,revision)).study;
  assert.deepEqual(restored.operations,JSON.parse(JSON.stringify(undo.operations)));assert.equal(restored.datasets[0].rows[0].score,0);assert.equal(restored.datasets[0].edits!.length,1);
  const bad=structuredClone(restored);bad.operations![0].changes[0].path=['__proto__'];assert.equal(isStudy(bad),false);
});
test('T04 independent command histories merge with nonoverlapping data edits and remain safely undoable',()=>{
  const s=sample(),local=commitProjectCommand(s,editDatasetCell(s,'scores','person-001','score',5,'Local test',0),meta);
  const remote=commitProjectCommand(s,{...s,workspaceNotes:s.workspaceNotes!.map(n=>({...n,text:'Remote synthetic note'}))},{actor:{kind:'local',id:'synthetic-tab-B'}});
  const merged=mergeSheetProject(s,local.study,remote.study);assert.equal(merged.unresolved.length,0);assert.equal(merged.valid,true);assert.equal(merged.study.operations!.length,2);
  const undone=compensateProjectCommand(merged.study,local.operation!.id,meta).study;assert.equal(undone.datasets[0].rows[0].score,0);assert.equal(undone.workspaceNotes![0].text,'Remote synthetic note');
});
test('T04 codebook display renames can be safely undone while preserving registry IDs and report bindings',()=>{
  const s=sample(),a=commitProjectCommand(s,renameCodebook(s,'Main','Strategies'),meta);
  assert.equal(a.operation!.undoable,true);assert.equal(a.study.operations!.length,1);assert.equal(a.study.codes[0].bookId,s.codes[0].bookId);
  const undone=compensateProjectCommand(a.study,a.operation!.id,meta).study;
  assert.equal(undone.codes[0].book,'Main');assert.equal(undone.codes[0].bookId,s.codes[0].bookId);assert.equal(undone.analysisResults![0].recipe!.settings.requestedBook,'Main');
});
test('T04 legacy codebook Undo restores meaning as a new definition version without reusing past version numbers',()=>{
  const s=sample(),old=structuredClone(s);
  s.codes[0]={...s.codes[0],version:2,definition:'Revised definition'};
  s.revisions=[{id:'revision-2',codeId:s.codes[0].id,at:'2026-12-31',reason:'Test change',before:old.codes[0],after:s.codes[0]}];
  const next=commitProjectCommand(s,old,meta).study;
  assert.equal(next.codes[0].definition,old.codes[0].definition);assert.equal(next.codes[0].version,3);
  assert.deepEqual(next.revisions.map(r=>r.after.version),[2,3]);assert.ok(isStudy(next));
});

test('T04 report creation and annotation of a finding can be safely undone without discarding other analyses',()=>{
 const s=sample(),candidate={...s,report:{title:'Synthetic report',question:'An open research question',findings:[{id:'test-finding',title:'Observation',interpretation:'',items:[{id:s.analysisResults![0].id}]}]}};
 const applied=commitProjectCommand(s,candidate,meta);assert.equal(applied.operation!.undoable,true);
 const undone=compensateProjectCommand(applied.study,applied.operation!.id,meta).study;
 assert.equal(undone.report,undefined);assert.deepEqual(undone.analysisResults,s.analysisResults);assert.equal(undone.operations!.length,2);
});
test('T04 editing an existing coding plan commits its marks; plan edits are not mistaken for immutable measure corrections',async()=>{
  const {workflowFixture}=await import('./fixtures/workflowStudy');const {changePlan,planStudy}=await import('../prototype/codingPlans');
  const s=upgradeProject(workflowFixture()),plan=s.codingPlans![0];
  const candidate=changePlan(s,plan,'task-1','alternate-assignment-1',[{codeId:'code-1',start:2,end:5,recordingIds:['video-1']}]);
  const applied=commitProjectCommand(s,candidate,meta);assert.ok(applied.operation?.undoable);
  const edit=applied.study.codingPlans![0].edits[0];assert.equal(edit.marks[0].tag.codeId,'code-1');assert.equal(edit.marks[0].clip.start,2);
  assert.equal(planStudy(applied.study,[['Main',plan.id]]).assignments.find(a=>a.id===edit.marks[0].tag.id)!.codeId,'code-1');
  const undone=compensateProjectCommand(applied.study,applied.operation!.id,meta).study;
  assert.equal(undone.codingPlans![0].edits[0].marks[0].tag.codeId,'code-2');assert.equal(undone.codingPlans![0].edits[0].marks[0].clip.start,1);assert.ok(isStudy(undone));
});
test('T04 a review-only coding decision is retained without making it a destructive inverse',()=>{
  const s=sample(),decision={action:'keep' as const,at:'2026-12-31T08:00:00Z',fromId:'code-1',fromVersion:1,toId:'code-1',toVersion:1};
  const candidate={...s,assignments:s.assignments.map(a=>({...a,reviewLog:[decision]}))};
  const applied=commitProjectCommand(s,candidate,meta);assert.ok(applied.operation);assert.equal(applied.operation.undoable,false);
  assert.deepEqual(applied.study.assignments[0].reviewLog,[decision]);
  const edited=commitProjectCommand(applied.study,{...s,evidence:s.evidence.map(e=>({...e,memo:'Later note'}))},meta);
  assert.deepEqual(edited.study.assignments[0].reviewLog,[decision]);
});

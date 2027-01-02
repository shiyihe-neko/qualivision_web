import {test} from 'node:test';
import assert from 'node:assert/strict';
import {identityFixture} from './fixtures/identityStudy';
import {upgradeProject,prepareSave} from '../prototype/projectHistory';
import {captureTranscription,pendingTranscriptions,reviewTranscriptions,saveTranscriptionDrafts,transcriptionSourceCurrent,type TranscriptionDraft} from '../prototype/transcriptionReview';
import {replaceRecording} from '../prototype/workspaceData';
import {isStudy} from '../prototype/model';
import {projectTables,tableProject} from '../prototype/projectSheets';
import {commitProjectCommand,compensateProjectCommand} from '../prototype/projectCommands';
const sample=()=>upgradeProject(identityFixture());
const config={endpoint:'https://synthetic-transcription.invalid',model:'synthetic-model-v1',language:'en'};
const original='1\n00:00:01,000 --> 00:00:04,000\nFictional draft for testing';
function draft(s=sample(),interaction='synthetic-run'):TranscriptionDraft{return {request:captureTranscription(s,'video-1',config,interaction),original,text:original}}
function received(s=sample(),d=draft(s)){return {...s,aiReviews:[{...d.request,at:'2026-12-31T08:00:00Z',decision:'received' as const,draftText:d.original}]}}
test('T11 source-bound AI draft refuses same-ID recording replacement and applies no partial material or decision',()=>{
  const s=sample(),d=draft(s),changed=replaceRecording(received(s,d),'video-1','new-fake-key','replacement.webm',70,'video').next;
  const before=structuredClone(changed);assert.equal(transcriptionSourceCurrent(changed,d.request),false);
  assert.throws(()=>reviewTranscriptions(changed,[d],true),/source recording changed/);assert.deepEqual(changed,before);
  const rejected=reviewTranscriptions(changed,[d],false).study;assert.equal(rejected.materials!.length,s.materials!.length);assert.equal(pendingTranscriptions(rejected).length,0);
});
test('T11 source display rename and same-revision relink preserve request validity; timing changes require review',()=>{
  const s=sample(),d=draft(s);s.sessions[0].recordings[0].label='Renamed recording';s.sessions[0].recordings[0].fileKey='reattached-same-file';
  assert.equal(transcriptionSourceCurrent(s,d.request),true);
  s.sessions[0].recordings[0].offset=2;assert.equal(transcriptionSourceCurrent(s,d.request),false);
  assert.equal(transcriptionSourceCurrent({...s,id:'different-project'},d.request),false);
});
test('T12 edited acceptance retains AI original, human edit, original provider/model and source revision',()=>{
  const s=sample(),d=draft(s);d.text=original.replace('Fictional draft','Corrected fictional draft');
  const result=reviewTranscriptions(received(s,d),[d],true);assert.ok(isStudy(result.study));assert.equal(result.materials.length,1);
  const decision=result.study.aiReviews!.at(-1)!;assert.equal(decision.decision,'edited');assert.equal(decision.provider,config.endpoint);assert.equal(decision.language,'en');
  assert.equal(decision.model,'synthetic-model-v1');assert.equal(decision.reviewedText,d.text);assert.equal(result.study.aiReviews![0].draftText,original);
  assert.equal(result.materials[0].recordingAnchor!.revision,d.request.source.revision);assert.equal(result.materials[0].transcriptOrigin,'ai');
  assert.throws(()=>reviewTranscriptions(result.study,[d],true),/already been reviewed/);
});
test('T12 keep-for-later and project reload resume edited draft without invoking a model',()=>{
  const s=sample(),d=draft(s),r=received(s,d);d.text=original.replace('Fictional','Manually corrected');
  const kept=saveTranscriptionDrafts(r,[d]);assert.equal(kept.aiReviews!.at(-1)!.decision,'draft-saved');assert.equal(kept.materials!.length,s.materials!.length);
  const restored=upgradeProject(JSON.parse(JSON.stringify(kept))),pending=pendingTranscriptions(restored);
  assert.equal(pending.length,1);assert.equal(pending[0].text,d.text);assert.equal(pending[0].original,original);
  assert.equal(saveTranscriptionDrafts(restored,pending),restored);assert.equal(pendingTranscriptions(reviewTranscriptions(restored,pending,false).study).length,0);
});
test('T12 batch review is atomic: one malformed or stale draft blocks every acceptance',()=>{
  const s=sample(),a=draft(s,'one'),b=draft(s,'two');b.text='not timestamped';const before=structuredClone(s);
  assert.throws(()=>reviewTranscriptions(s,[a,b],true),/Check that each segment/);assert.deepEqual(s,before);
  assert.throws(()=>reviewTranscriptions(s,[a,a],true),/already been reviewed/);
});
test('T12 source-bound drafts and decision text survive JSON and Sheets codec, including oversized text',()=>{
  const s=sample(),d=draft(s);d.original=original+'x'.repeat(50000);d.text=d.original;
  const pending=received(s,d),revision=prepareSave(null,{active:s.id,projects:[pending]},'synthetic-actor').journals[0].entries[0];
  const decoded=tableProject(projectTables(pending,revision)).study;assert.ok(isStudy(decoded));assert.deepEqual(pendingTranscriptions(decoded),[d]);
  assert.equal(pendingTranscriptions(JSON.parse(JSON.stringify(decoded)))[0].original,d.original);
});
test('T12 human review Undo removes only accepted material, retains AI contribution and review history',()=>{
  const s=sample(),d=draft(s),before=received(s,d),result=reviewTranscriptions(before,[d],true),meta={actor:{kind:'local' as const,id:'synthetic-reviewer'}};
  const applied=commitProjectCommand(before,result.study,meta);assert.equal(applied.operation!.origin,'human');
  const reversed=compensateProjectCommand(applied.study,applied.operation!.id,meta).study;
  assert.equal(reversed.materials!.length,s.materials!.length);assert.equal(reversed.aiReviews!.at(-1)!.decision,'accepted');
  assert.equal(reversed.operations!.at(-1)!.compensates,applied.operation!.id);assert.ok(isStudy(reversed));
});
test('T12 legacy review records remain readable; malformed new source metadata is rejected',()=>{
  const s=sample();s.aiReviews=[{interaction:'legacy',model:'old',recordingId:'video-1',operation:'transcribe-v1',at:'2026-12-31',decision:'declined'}];
  assert.ok(isStudy(s));assert.deepEqual(pendingTranscriptions(s),[]);
  const invalid=received();invalid.aiReviews[0].source={...invalid.aiReviews[0].source,duration:NaN};assert.equal(isStudy(invalid),false);
});
test('T12 synthetic six-person fixture has no fabricated outcome and preserves the intended numeric sample',async()=>{
  const {workflowFixture}=await import('./fixtures/workflowStudy');const s=upgradeProject(workflowFixture());
  assert.ok(isStudy(s));assert.equal(s.participants.length,6);assert.equal(s.assignments.length,21);
  assert.deepEqual(s.datasets[0].rows.map(r=>r.score),[0,4,7,12,16,20]);assert.ok(s.observations.every(o=>!o.outcome));
  assert.equal(pendingTranscriptions(s).length,1);
});

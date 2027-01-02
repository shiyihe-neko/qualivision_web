import {test} from 'node:test';
import assert from 'node:assert/strict';
import {newStudy,isStudy,type Study} from '../prototype/model';
import {upgradeProject,prepareSave} from '../prototype/projectHistory';
import {upgradeIdentities,renameCodebook,renameMeasure,measureLabel} from '../prototype/identityRegistry';
import {upgradeSources,sourceCues,anchorIsCurrent,confirmRecordingSource,confirmMaterialReference} from '../prototype/sourceVersions';
import {renameFile,replaceFile,reviewUpload} from '../prototype/fileChanges';
import {editPassage,readerPassages,reanchorExcerpt,replaceMaterialCues,materialCues} from '../prototype/materialContent';
import {replaceRecording} from '../prototype/workspaceData';
import {projectTables,tableProject} from '../prototype/projectSheets';
import {replaceDataset,datasetUpdateColumns} from '../prototype/datasetEditing';
import {mergeSheetProject} from '../prototype/sheetSync';
import {statisticsSources} from '../prototype/statisticsData';
import {observationRows} from '../prototype/analysisData';
import {sourcesAvailable} from '../prototype/reportRecipe';

import {identityFixture} from './fixtures/identityStudy';
const copy=<T,>(x:T):T=>JSON.parse(JSON.stringify(x));
const upgraded=()=>upgradeProject(identityFixture());

test('T03 legacy migration is deterministic, idempotent, non-mutating and retains its exact baseline',()=>{
  const old=identityFixture(),original=copy(old),a=upgradeProject(old),b=upgradeProject(copy(old));
  assert.ok(isStudy(old));assert.ok(isStudy(a));assert.deepEqual(a,b);assert.deepEqual(old,original);assert.deepEqual(upgradeProject(a),a);
  assert.equal(a.codes[0].id,old.codes[0].id);assert.equal(a.materials![0].annotations![0].cueId,'cue-0');
  assert.equal(a.datasets[0].measures![0].key,'score');assert.equal(a.materials![0].annotations![0].anchor!.quote,'Compare');
  const previous=JSON.stringify({active:old.id,projects:[old]});
  const saved=prepareSave(previous,{active:a.id,projects:[a]},'test');
  assert.ok([...saved.additions.values()].some(v=>JSON.stringify(JSON.parse(v))===JSON.stringify(old)));
});
test('T03 codebook rename preserves identities, reviews and live recipes without replacing researcher prose',()=>{
  const s=upgraded(),id=s.codes[0].bookId!,measure=s.datasets[0].measures![0].id;
  const next=renameCodebook(s,id,'Decision strategies');
  assert.ok(isStudy(next));assert.equal(next.codes[0].bookId,id);assert.equal(next.codes[0].book,'Decision strategies');
  assert.equal(next.views[0].bookId,id);assert.equal(next.views[0].bookFilter,'Decision strategies');
  assert.equal(next.analysisResults![0].recipe!.settings.requestedBook,'Decision strategies');
  assert.equal(next.analysisResults![0].recipe!.settings.requestedStream,'Decision strategies');
  assert.equal(next.analysisResults![0].recipe!.settings.prose,'Main is a participant quotation');
  assert.deepEqual(next.analysisResults![0].recipe!.bookIds,[id]);assert.deepEqual(next.views[0].measureIds,[measure]);
  assert.equal(sourcesAvailable(next,next.analysisResults![0].recipe!),true);
  assert.deepEqual(renameCodebook(next,id,'Decision strategies'),upgradeIdentities(next));
});
test('T03 measure display rename and CSV update retain storage keys, correction joins and report inputs',()=>{
  const s=upgraded(),id=s.datasets[0].measures![0].id;
  const renamed=renameMeasure(s,'scores',id,'Task score');
  assert.equal(renamed.datasets[0].measures![0].id,id);assert.equal(measureLabel(renamed.datasets[0],'score'),'Task score');
  assert.deepEqual(renamed.datasets[0].rows,s.datasets[0].rows);assert.equal(renamed.views[0].metric,'external_score');
  const next=replaceDataset(renamed,'scores',{...renamed.datasets[0],id:'incoming',measures:undefined,rows:[{person_id:'person-001',score:5,missing:null}]});
  assert.equal(next.datasets[0].measures![0].id,id);assert.equal(next.datasets[0].measures![0].label,'Task score');
  const rows=observationRows(next,{participant:'',task:'',condition:'',preview:true},'all','scores');
  assert.equal(statisticsSources(next,rows,next.codes,'Main').find(v=>v.id==='scores')!.variables[0].label,'Task score');
  assert.equal(sourcesAvailable(next,next.analysisResults![0].recipe!),true);
  assert.throws(()=>renameMeasure(next,'scores',id,''));
});
test('T03 repeated file display rename and an explicitly unchanged relink retain source and cue identities',()=>{
  const s=upgraded(),m=s.materials![0],before=structuredClone(s);
  const renamed=renameFile(s,m,'Interview renamed').next,item=renamed.materials![0];
  assert.equal(item.id,m.id);assert.equal(item.fileKey,m.fileKey);assert.equal(item.path,m.path);assert.equal(item.sourceRevision,m.sourceRevision);
  const linked=reviewUpload(renamed,item,'replacement-cache-key',m.path,0,m.text);
  assert.equal(linked.original,true);assert.deepEqual(linked.change.next.sourceVersions,s.sourceVersions);
  assert.deepEqual(linked.change.next.materials![0].annotations,m.annotations);assert.deepEqual(s,before);
});
test('T03 a single SRT correction retains coded excerpt, cue identity and links, with a recoverable text revision',()=>{
  const s=upgraded(),before=structuredClone(s),m=s.materials![0],cue=readerPassages(s,m)[0];
  const next=editPassage(s,m,cue,'Compare the options'),updated=next.materials![0],a=updated.annotations![0];
  assert.ok(isStudy(next));assert.equal(a.cueId,cue.cueId);assert.equal(a.quote,'Compare');assert.deepEqual(a.assignmentIds,['assignment-1']);
  assert.equal(sourceCues(next,updated)[1].id,sourceCues(s,m)[1].id);assert.equal(a.anchor!.revision,updated.sourceRevision);
  assert.equal(next.sourceVersions!.find(v=>v.id===m.sourceRevision)!.text,m.text);assert.notEqual(updated.sourceRevision,m.sourceRevision);
  assert.deepEqual(s,before);assert.deepEqual(upgradeProject(next),next);
});
test('T03 replacement/resegmentation never reuses a positional cue for a different quote; review can explicitly relink',()=>{
  const s=upgraded(),m=s.materials![0];
  const text='1\n00:00:00,000 --> 00:00:01,000\nNew introduction\n\n2\n00:00:01,000 --> 00:00:04,000\nCompare alternatives\n\n3\n00:00:05,000 --> 00:00:08,000\nCheck the result';
  const next=replaceFile(s,m,'fake-revised-key','resegmented.srt',0,text).next,item=next.materials![0],a=item.annotations![0];
  assert.ok(isStudy(next));assert.equal(a.anchor!.review,'required');assert.equal(a.quote,'Compare');assert.deepEqual(a.assignmentIds,['assignment-1']);
  assert.equal(a.anchor!.revision,m.sourceRevision);assert.notEqual(sourceCues(next,item)[0].id,a.cueId);
  assert.equal(sourceCues(next,item)[2].id,sourceCues(s,m)[1].id);assert.equal(anchorIsCurrent(next,item,a),false);
  const reviewed=reanchorExcerpt(next,item.id,a.id,readerPassages(next,item)[1].id,item.sourceRevision!);
  const updated=reviewed.materials![0].annotations![0];assert.equal(updated.quote,'Compare');assert.equal(updated.anchor!.review,undefined);
  assert.equal(updated.anchor!.previous!.at(-1)!.revision,m.sourceRevision);assert.deepEqual(updated.assignmentIds,['assignment-1']);
  assert.throws(()=>reanchorExcerpt(reviewed,item.id,a.id,'missing',m.sourceRevision!));
});
test('T03 duplicate subtitle text and times are ambiguous, even when the subtitle index looks unchanged',()=>{
  const s=upgraded(),m=s.materials![0],text=m.text!.split('\n\n')[0];
  const next=replaceFile(s,m,'fake','ambiguous.srt',0,text+'\n\n'+text).next,item=next.materials![0];
  assert.equal(item.annotations![0].anchor!.review,'required');assert.ok(sourceCues(next,item).every(c=>c.id!=='cue-0'));
});
test('T03 video replacement preserves all analytical links and excludes destructive shortening',()=>{
  const s=upgraded(),before=structuredClone(s),r=s.sessions[0].recordings[0];
  s.observations[0].outcome={colors:[],note:'A textual outcome',materialId:'script-1',evidenceIds:['clip-1']};
  const {next}=replaceRecording(s,r.id,'fake-new-video','revised.webm',70,'video');
  assert.ok(isStudy(next));assert.equal(next.evidence[0].id,'clip-1');assert.deepEqual(next.assignments,s.assignments);assert.deepEqual(next.observations[0].outcome,s.observations[0].outcome);
  assert.equal(next.observations[0].end,60);assert.equal(next.workspaceNotes![0].text,s.workspaceNotes![0].text);
  assert.equal(next.evidence[0].sourceAnchors![0].revision,r.sourceRevision);assert.equal(next.evidence[0].sourceAnchors![0].review,'required');
  assert.equal(next.materials![0].recordingAnchor!.review,'required');assert.equal(next.materials![0].annotations![0].quote,'Compare');
  assert.throws(()=>replaceRecording(s,r.id,'short','short.webm',10,'video'),/shorter/);
  const rr=next.sessions[0].recordings[0],reviewed=confirmRecordingSource(next,r.id,rr.sourceRevision!);
  assert.equal(reviewed.evidence[0].sourceAnchors![0].revision,rr.sourceRevision);assert.equal(reviewed.evidence[0].sourceAnchors![0].previous!.at(-1)!.revision,r.sourceRevision);
  assert.equal(reviewed.observations[0].reviewed,false);assert.deepEqual(s.materials,before.materials);
});
test('T03 side-reader correction also retains a cue identity; structural subtitle changes require review',()=>{
  const s=upgraded(),m=s.materials![0],cues=materialCues(s,m);
  const edited=replaceMaterialCues(s,m,cues.map((c,i)=>i?c:{...c,text:'Compare other options'}));
  assert.equal(edited.materials![0].annotations![0].cueId,m.annotations![0].cueId);
  assert.equal(edited.materials![0].annotations![0].anchor!.review,undefined);
  const changed=replaceMaterialCues(edited,edited.materials![0],materialCues(edited,edited.materials![0]).map(c=>({...c,start:c.start+1,end:c.end+1})));
  assert.equal(changed.materials![0].annotations![0].anchor!.review,'required');
});
test('T03 native Sheet text edits produce repeatable source revisions and preserve old excerpt anchors',()=>{
  const s=upgraded(),rev=prepareSave(null,{active:s.id,projects:[s]},'test').journals[0].entries[0],tables=projectTables(s,rev);
  const grid=tables.get('Materials')!,text=grid[0].indexOf('text');grid[1][text]=s.materials![0].text!.replace('Compare options','Inspect alternatives');
  const a=tableProject(tables).study,b=tableProject(tables).study;
  assert.deepEqual(a,b);assert.equal(a.materials![0].annotations![0].anchor!.review,'required');
  assert.equal(a.materials![0].annotations![0].anchor!.quote,'Compare');assert.equal(a.materials![0].annotations![0].anchor!.revision,s.materials![0].sourceRevision);
  assert.notEqual(a.materials![0].sourceRevision,s.materials![0].sourceRevision);assert.ok(isStudy(a));
});
test('T03 JSON and Sheets codec preserve renamed identities, source history, review state and zero/missing values',()=>{
  let s=renameMeasure(renameCodebook(upgraded(),'Main','Strategies'),'scores','score','Task score');
  s=replaceFile(s,s.materials![0],'fake-new','new.srt',0,s.materials![0].text!.replace('Compare options','Compare alternatives')).next;
  const rev=prepareSave(null,{active:s.id,projects:[s]},'test').journals[0].entries[0];
  assert.deepEqual(tableProject(projectTables(s,rev)).study,upgradeProject(copy(s)));
  assert.deepEqual(upgradeProject(copy(s)),copy(s));assert.equal(s.datasets[0].rows[0].score,0);assert.equal(s.datasets[0].rows[0].missing,null);
  const local=renameCodebook(s,s.codes[0].bookId!,'Revised strategies'),remote=copy(s);remote.datasets[0].rows[0].score=3;
  const merged=mergeSheetProject(s,local,remote);assert.equal(merged.unresolved.length,0);assert.equal(merged.valid,true);
  assert.equal(merged.study.datasets[0].rows[0].score,3);assert.equal(merged.study.codes[0].bookId,s.codes[0].bookId);
});
test('T03 malformed identity/source metadata safely rejects import rather than discarding original data',()=>{
  const s=upgraded(),before=structuredClone(s),bad=copy(s);bad.materials![0].annotations![0].anchor!.revision='missing';
  assert.equal(isStudy(bad),false);assert.throws(()=>upgradeProject(bad));assert.deepEqual(s,before);
  const future={...s,identityVersion:2};assert.equal(isStudy(future),false);
  const removed=copy(s);removed.datasets[0].rows=[{person_id:'person-001',unrelated:5}];
  assert.equal(sourcesAvailable(removed,removed.analysisResults![0].recipe!),false);
});

test('T03 reattaching or renaming the unchanged original SRT never overwrites local transcript corrections',()=>{
 const s=upgraded(),m=s.materials![0],edited=editPassage(s,m,readerPassages(s,m)[0],'Compare the options'),item=edited.materials![0];
 const relinked=reviewUpload(edited,item,'new-cache','renamed-original.srt',0,m.text);assert.equal(relinked.original,true);
 assert.equal(relinked.change.next.materials![0].text,item.text);assert.equal(relinked.change.next.materials![0].sourceRevision,item.sourceRevision);
 const again=reviewUpload(relinked.change.next,relinked.change.next.materials![0],'another-cache','renamed-again.srt',0,m.text);
 assert.equal(again.original,true);assert.deepEqual(again.change.next.materials![0].annotations,item.annotations);
});
test('T03 renamed CSV headers reuse a unique known measure label; missing referenced fields are refused',()=>{
 const s=renameMeasure(upgraded(),'scores','score','Task score'),d=s.datasets[0];
 const incoming={...d,id:'new-import',measures:undefined,rows:[{person_id:'person-001','Task score':7,missing:null}]};
 const preview=datasetUpdateColumns(s,d.id,incoming);assert.equal(preview.mapping.get('Task score'),'score');
 const next=replaceDataset(s,d.id,incoming);assert.equal(next.datasets[0].rows[0].score,7);assert.equal(next.datasets[0].rows[0]['Task score'],undefined);
 assert.equal(next.datasets[0].measures![0].id,d.measures![0].id);
 assert.throws(()=>replaceDataset(s,d.id,{...incoming,rows:[{person_id:'person-001',unknown:7}]}),/omits referenced/);
});
test('T03 PDF/file notes retain their original anchor and can be explicitly confirmed against a replacement',()=>{
 const s=upgraded();s.materials!.push({id:'pdf-1',participantId:'person-001',sessionId:'session-1',kind:'pdf',role:'reference',label:'note.pdf',path:'note.pdf',src:'',fileKey:'fake-pdf',annotations:[{id:'pdf-note',quote:'Synthetic passage',text:'Review this claim'}]});
 const before=upgradeProject(s),m=before.materials!.find(m=>m.id==='pdf-1')!,next=replaceFile(before,m,'fake-pdf-2','revised.pdf',0).next;
 const item=next.materials!.find(m=>m.id===m.id&&m.id==='pdf-1')!;assert.equal(item.annotations![0].anchor!.review,'required');
 const reviewed=confirmMaterialReference(next,item.id,'pdf-note',item.sourceRevision!);
 const anchor=reviewed.materials!.find(m=>m.id===item.id)!.annotations![0].anchor!;
 assert.equal(anchor.revision,item.sourceRevision);assert.equal(anchor.previous!.at(-1)!.revision,m.sourceRevision);assert.ok(isStudy(reviewed));
});
test('T03 adding identity/source metadata preserves a pinned pre-upgrade baseline even with existing history and unchanged development app version',()=>{
  const old=identityFixture(),initial=prepareSave(null,{active:old.id,projects:[old]},'old-browser');
  const raw=JSON.stringify({active:old.id,projects:[old],storageVersion:1,appVersion:initial.journals[0].entries[0].app,journals:initial.journals});
  const next=upgradeProject(old),saved=prepareSave(raw,{active:next.id,projects:[next]},'new-browser');
  assert.equal(saved.journals[0].entries[0].kind,'upgrade');assert.equal(saved.journals[0].entries[1].kind,'baseline');
  assert.deepEqual(JSON.parse(saved.additions.get(saved.journals[0].entries[1].id)!),old);
  const committed=JSON.stringify({active:next.id,projects:[next],storageVersion:1,appVersion:saved.journals[0].entries[0].app,journals:saved.journals});
  assert.equal(prepareSave(committed,{active:next.id,projects:[next]},'new-browser').additions.size,0);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {aiReportFixture} from './fixtures/aiReportStudy';
import {activityState,aiUsageSummary,aiUseStatement,projectAIActivities,reportWithAIStatement,validAIUsageSummary} from '../prototype/aiProvenance';
import {newStudy,isStudy,type Study} from '../prototype/model';
import {defaultReportOptions} from '../prototype/reporting';
import {prepareReview} from '../prototype/reviewer';
import {freezeReport,frozenReview,reportInputToken} from '../prototype/reportVersions';
import {appendProposalEvent,proposalEvent,proposalInput} from '../prototype/aiProposals';
import {prepareSave,projectBackup} from '../prototype/projectHistory';
import {projectTables,tableProject} from '../prototype/projectSheets';
import {localArchive,readLocalArchive} from '../prototype/projectArchive';
import {commitProjectCommand,compensateProjectCommand} from '../prototype/projectCommands';

function frozen(s=aiReportFixture()){
  const resolved={...s,analysisResults:s.analysisResults?.map(a=>{const {recipe,...rest}=a;return {...rest,rows:recipe?[{value:0}]:a.rows}})};
  return freezeReport(s,resolved,defaultReportOptions,reportInputToken(s));
}
test('AI usage counts review decisions per activity, not per event, and includes the older transcription journal',()=>{
  const s=aiReportFixture(),before=JSON.stringify(s),usage=aiUsageSummary(s);
  assert.ok(isStudy(s));assert.ok(validAIUsageSummary(usage));assert.equal(usage.activities,5);assert.equal(usage.edited,2);assert.equal(usage.pending,1);assert.equal(usage.rejected,1);assert.equal(usage.failed,1);assert.equal(usage.accepted,0);
  assert.equal(projectAIActivities(s).find(a=>a.id==='qa-transcript')!.kind,'transcription');
  assert.equal(activityState(projectAIActivities(s).find(a=>a.id==='qa-failure')!),'failed');assert.equal(JSON.stringify(s),before);
});
test('default reports contain no AI statement or private request records; opt-in adds a safe project summary only',()=>{
  const s=aiReportFixture(),before=JSON.stringify(s),doc=prepareReview(s,defaultReportOptions).doc,usage=aiUsageSummary(s);
  assert.equal(doc.aiStatement,undefined);assert.equal(reportWithAIStatement(doc,usage).aiStatement,undefined);
  const opt=reportWithAIStatement(doc,usage,true);assert.match(opt.aiStatement!,/2 edited and accepted/);assert.match(opt.aiStatement!,/not attribution of every finding/);
  for(const content of [JSON.stringify(doc),JSON.stringify(opt)])for(const privateText of ['PRIVATE_QA_','synthetic-adapter.invalid','qa-codebook','sourceRevision','Human revised fictional definition'])assert.ok(!content.includes(privateText),privateText);
  assert.equal(reportWithAIStatement(opt,usage,false).aiStatement,undefined);assert.equal(doc.aiStatement,undefined);assert.equal(JSON.stringify(s),before);
});
test('an empty record is never described as proof of no AI use, and failed/canceled calls never count as accepted work',()=>{
  const s=newStudy('Synthetic manual');assert.match(aiUseStatement(aiUsageSummary(s)),/No AI activity is recorded/);
  const input=proposalInput(s,'analysis','Fictional request','Main');
  let next=appendProposalEvent(s,proposalEvent('canceled','requested','fake','https://example.invalid',input));next=appendProposalEvent(next,proposalEvent('canceled','canceled','fake','https://example.invalid',input));
  const usage=aiUsageSummary(next);assert.equal(usage.canceled,1);assert.equal(usage.accepted,0);assert.match(aiUseStatement(usage),/No human acceptance/);
});
test('frozen AI summary is captured at freeze time, remains opt-in at export, and never follows later project activity',()=>{
  const s=frozen(),v=s.reportVersions![0],before=JSON.stringify(v),doc=frozenReview(v).doc;
  assert.ok(isStudy(s));assert.equal(v.aiUsage!.activities,5);assert.equal(doc.aiStatement,undefined);
  const input=proposalInput(s,'analysis','Later fictional activity','Main');const next=appendProposalEvent(s,proposalEvent('later','requested','fake','https://example.invalid',input));
  assert.equal(aiUsageSummary(next).activities,6);assert.equal(next.reportVersions![0].aiUsage!.activities,5);
  assert.equal(JSON.stringify(v),before);assert.equal(reportWithAIStatement(doc,v.aiUsage,true).aiStatement,aiUseStatement(v.aiUsage!));
  const legacy=structuredClone(s);delete legacy.reportVersions![0].aiUsage;assert.ok(isStudy(legacy));
  assert.equal(reportWithAIStatement(frozenReview(legacy.reportVersions![0]).doc,legacy.reportVersions![0].aiUsage,true).aiStatement,undefined);
});
test('racing AI activity blocks freezing an out-of-date statement; invalid summaries fail validation without changing journals',()=>{
  const s=aiReportFixture(),expected=reportInputToken(s),input=proposalInput(s,'analysis','Later','Main');
  const changed=appendProposalEvent(s,proposalEvent('later','requested','fake','https://example.invalid',input));
  assert.throws(()=>freezeReport(changed,changed,defaultReportOptions,expected),/draft changed/);
  for(const mutate of [(s:Study)=>{s.reportVersions![0].aiUsage!.edited=-1},(s:Study)=>{(s.reportVersions![0].aiUsage as any).prompt='PRIVATE_QA'},(s:Study)=>{s.reportVersions![0].snapshot.doc.aiStatement='Injected disclosure'}]){
    const invalid=frozen();mutate(invalid);assert.equal(isStudy(invalid),false);
  }
});
test('internal AI records and frozen summaries round-trip project JSON, managed Sheets codec and ZIP backup without being report content',async()=>{
  const s=frozen(),json=JSON.parse(JSON.stringify(s)),revision=prepareSave(null,{active:s.id,projects:[s]},'synthetic').journals[0].entries[0];
  const sheet=tableProject(projectTables(s,revision)).study,backup=await readLocalArchive(await localArchive(s,async()=>new Blob(['SYNTHETIC ORIGINAL'])));
  for(const next of [projectBackup(json).study,sheet,backup.study]){
    assert.deepEqual(next.aiProposals,json.aiProposals);assert.deepEqual(next.aiReviews,json.aiReviews);assert.deepEqual(next.reportVersions,json.reportVersions);assert.ok(isStudy(next));
    assert.ok(!JSON.stringify(prepareReview(next,defaultReportOptions)).includes('PRIVATE_QA_PROMPT_47'));
  }
});
test('undoing adopted AI output preserves its original draft, human decision and internal usage history',()=>{
  const s=aiReportFixture(),before={...s,codes:s.codes.filter(c=>c.label!=='Reconsider'),aiProposals:s.aiProposals!.filter(e=>e.run!=='qa-codebook'||!['accepted','edited'].includes(e.event))};
  const committed=commitProjectCommand(before,s,{actor:{kind:'local',id:'synthetic'}}),undone=compensateProjectCommand(committed.study,committed.operation!.id,{actor:{kind:'local',id:'synthetic'}}).study;
  assert.ok(undone.aiProposals!.some(e=>e.run==='qa-codebook'&&e.event==='edited'));assert.equal(aiUsageSummary(undone).edited,2);
});

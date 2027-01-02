import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reportCheckFixture} from './fixtures/reportCheckStudy';
import {reportFixture} from './fixtures/reportStudy';
import {codeChangeImpact,commitCodeChange} from '../prototype/codeChangeImpact';
import {reportSentences,sentenceSummary,sentenceStatus,editSentenceCheck,checkSentenceNumber,reviewSentence,validSentenceChecks} from '../prototype/sentenceReview';
import {findingStatus,findingInputs,reviewFinding} from '../prototype/claimDependencies';
import {linkReportedValue,reportFacts,factToken} from '../prototype/reportChecks';
import {freezeReport,reportInputToken,validFrozenReports,frozenReview} from '../prototype/reportVersions';
import {defaultReportOptions,attach} from '../prototype/reporting';
import {isStudy,type Study} from '../prototype/model';
import {projectTables,tableProject} from '../prototype/projectSheets';
import {prepareSave,projectBackup} from '../prototype/projectHistory';
import {mergeSheetProject,sheetConflictLabel} from '../prototype/sheetSync';
import {commitProjectCommand,compensateProjectCommand} from '../prototype/projectCommands';
import {localArchive,readLocalArchive} from '../prototype/projectArchive';

const get=(s:Study,id='finding-ab')=>s.report!.findings.find(f=>f.id===id)!;
function sentences(){const s=reportCheckFixture();get(s).interpretation='Interpretation A covers 30% of eligible time. Context for this synthetic test.';get(s).sentenceChecks=[];return s}
function bindFirst(input:Study){let s=input;const f=get(s),sentence=reportSentences(f.interpretation)[0];
  s=checkSentenceNumber(s,f.id,sentence,sentence.numbers[0],{valueId:f.values![0].id});
  return editSentenceCheck(s,f.id,sentence.anchor,c=>({...c,sourceIds:['ab-report']}));
}
function reviewAll(input:Study){let s=bindFirst(input);for(const sentence of reportSentences(get(s).interpretation)){
  if(!sentence.numbers.length)s=editSentenceCheck(s,get(s).id,sentence.anchor,c=>({...c,contextOnly:true}));
  s=reviewSentence(s,get(s).id,sentence,sentenceStatus(s,get(s),sentence).inputs);
}return reviewFinding(s,get(s).id,findingInputs(s,get(s)))}
function freeze(s:Study){const resolved={...s,analysisResults:s.analysisResults!.map(a=>{const {recipe,...rest}=a;return rest})};return freezeReport(s,resolved,defaultReportOptions,reportInputToken(s))}
test('definition preview has no side effects, follows approved plans/text, and distinguishes unchanged numbers from changed meaning',()=>{
  const s=reportCheckFixture();s.streamPairs=[{id:'legacy-coders',stream:'Main',labels:['Coder one','Coder two'],kind:'coders',tasks:[{observationId:'task-1',fill:true,reviewed:true,at:'2027-01-01',marks:[s.codingPlans![0].edits[0].marks,s.codingPlans![1].edits[0].marks]}]}];
  const raw=JSON.stringify(s),code=s.codes[0],impact=codeChangeImpact(s,code,{...code,definition:'Only explicit comparisons with a stated criterion'});
  assert.equal(JSON.stringify(s),raw);assert.ok(impact.records.some(r=>r.reading==='Interpretation A'));assert.ok(impact.records.some(r=>r.record.source==='Transcript'));
  assert.ok(impact.records.some(r=>r.reading==='Coder one'));assert.ok(impact.records.some(r=>r.reading==='Coder two'));
  assert.ok(impact.analyses.find(a=>a.id==='ab-report')!.meaning);assert.equal(impact.analyses.find(a=>a.id==='ab-report')!.numeric,false);
  assert.ok(!impact.analyses.some(a=>a.id==='score-report'));assert.ok(!impact.findings.some(f=>f.id==='finding-score'));assert.ok(impact.findings.some(f=>f.id==='finding-ab'));
  const next=commitCodeChange(s,code,{...code,definition:'Only explicit comparisons with a stated criterion'},'Clarify meaning',impact.token);
  assert.equal(next.codes[0].version,2);assert.equal(next.assignments[0].codeVersion,1);assert.deepEqual(next.codingPlans,s.codingPlans);assert.equal(next.revisions.at(-1)!.before!.definition,code.definition);assert.equal(findingStatus(next,get(next)).state,'review');
});
test('definition preview rejects concurrent edits/data drift and validates parent cycles before any command',()=>{
  const s=reportCheckFixture(),code=s.codes[0],draft={...code,definition:'Another meaning'},preview=codeChangeImpact(s,code,draft);
  const concurrent=structuredClone(s);concurrent.codes[0].definition='Someone else';assert.throws(()=>commitCodeChange(concurrent,code,draft,'',preview.token),/changed elsewhere/);
  const data=structuredClone(s);data.codingPlans![0].edits[0].marks[0].clip.end=44;assert.throws(()=>commitCodeChange(data,code,draft,'',preview.token),/affected data changed/);
  assert.throws(()=>codeChangeImpact(s,code,{...draft,parentId:code.id}),/cycle/);
});
test('definition preview identifies fixed snapshots by code IDs, and an unused code does not manufacture affected findings',()=>{
  const s=reportCheckFixture(),code=s.codes[0];s.analysisResults!.push({id:'fixed',title:'Old fixed chart',rows:[],created:'2027-01-01',scope:'',note:'',origins:{participants:[],tasks:[],clips:[],marks:[{codeId:code.id,codeVersion:1,clipId:'clip-1',run:'task-1',participant:'person-001',task:'Compare options',start:0,end:1,recordings:[],code:'Compare',stream:'Main',definition:code.definition}]}});
  assert.equal(codeChangeImpact(s,code,{...code,definition:'New definition'}).analyses.find(a=>a.id==='fixed')!.snapshot,true);
  const numericOnly=reportFixture();numericOnly.codes.push({...code,id:'unused',book:'Other'});
  assert.deepEqual(codeChangeImpact(numericOnly,numericOnly.codes.at(-1)!,{...numericOnly.codes.at(-1)!,definition:'Unused definition'}).findings,[]);
});
test('sentence navigation preserves decimals, scientific notation, Chinese punctuation, direct quotes and contextual IDs',()=>{
  const list=reportSentences('Mean is 1.25, p = 2e-3. Dr. A said “Compare”. 这个数是0。没有预设结果！\nP01 is an ID.');
  assert.equal(list.length,5);assert.deepEqual(list[0].numbers.map(n=>n.value),[1.25,.002]);assert.deepEqual(list[1].quotes,['Compare']);assert.deepEqual(list[2].numbers.map(n=>n.value),[0]);assert.deepEqual(list[4].numbers,[]);
  assert.equal(reportSentences('Threshold p < .001.')[0].numbers[0].threshold,true);assert.equal(reportSentences('There are 1,234 records.')[0].numbers[0].value,1234);
});
test('a matching analysis value cannot approve a different number written in a sentence, including percent versus ratio',()=>{
  let s=sentences();get(s).interpretation='Interpretation A covers 40%.';s=bindFirst(s);const sentence=reportSentences(get(s).interpretation)[0];
  assert.equal(sentenceStatus(s,get(s),sentence).numbers[0].state,'text');assert.equal(findingStatus(s,get(s)).canReview,false);assert.throws(()=>reviewSentence(s,get(s).id,sentence,sentenceStatus(s,get(s),sentence).inputs),/Check each number/);
  get(s).interpretation='The ratio is 30%.';const token=reportSentences(get(s).interpretation)[0];get(s).values![0].unit='ratio';s=checkSentenceNumber(s,get(s).id,token,token.numbers[0],{valueId:get(s).values![0].id});s=editSentenceCheck(s,get(s).id,token.anchor,c=>({...c,sourceIds:['ab-report']}));assert.equal(sentenceStatus(s,get(s),token).numbers[0].state,'text');
});
test('each number needs its own check, thresholds require a manual note, and zero is not treated as missing',()=>{
  let s=sentences();get(s).interpretation='Coverage is 30% over 120 seconds, p < .001.';s=bindFirst(s);let sentence=reportSentences(get(s).interpretation)[0];
  assert.equal(sentenceStatus(s,get(s),sentence).ready,false);assert.throws(()=>checkSentenceNumber(s,get(s).id,sentence,sentence.numbers[1],{manual:''}),/short note/);
  s=checkSentenceNumber(s,get(s).id,sentence,sentence.numbers[1],{manual:'120-second synthetic task range checked.'});
  s=checkSentenceNumber(s,get(s).id,sentence,sentence.numbers[2],{valueId:get(s).values![0].id});assert.equal(sentenceStatus(s,get(s),sentence).numbers[2].state,'threshold');
  s=checkSentenceNumber(s,get(s).id,sentence,sentence.numbers[2],{manual:'Threshold syntax checked manually; this is synthetic text, not a p-value claim.'});assert.equal(sentenceStatus(s,get(s),sentence).ready,true);
  const zero=reportFixture();const f=get(zero,'finding-score');f.interpretation='The mean score is 0.';const fact=reportFacts(zero,zero.analysisResults!.find(a=>a.id==='score-report')!).facts.find(f=>f.label==='Overall · Mean')!;
  s=linkReportedValue(zero,f.id,'score-report',fact.key,0,5,factToken(fact));sentence=reportSentences(get(s,f.id).interpretation)[0];s=checkSentenceNumber(s,f.id,sentence,sentence.numbers[0],{valueId:get(s,f.id).values![0].id});s=editSentenceCheck(s,f.id,sentence.anchor,c=>({...c,sourceIds:['score-report']}));assert.equal(sentenceStatus(s,get(s,f.id),sentence).numbers[0].state,'match');
});
test('sentence review gates the finding, unchanged unique wording retains its check and changed/duplicate wording cannot inherit approval',()=>{
  let s=reviewAll(sentences());assert.equal(findingStatus(s,get(s)).state,'current');const original=get(s).interpretation;
  get(s).interpretation=original.replace('30%','40%');let summary=sentenceSummary(s,get(s));assert.equal(summary.sentences[0].reviewed,false);assert.equal(summary.sentences[1].reviewed,true);assert.equal(summary.earlier.length,1);assert.equal(findingStatus(s,get(s)).canReview,false);
  get(s).interpretation='Same sentence. Same sentence.';let sentence=reportSentences(get(s).interpretation)[0];s=editSentenceCheck(s,get(s).id,sentence.anchor,c=>({...c,contextOnly:true}));s=reviewSentence(s,get(s).id,sentence,sentenceStatus(s,get(s),sentence).inputs);
  get(s).interpretation='Same sentence.';summary=sentenceSummary(s,get(s));assert.equal(summary.sentences[0].reviewed,false);assert.ok(summary.earlier.length);
});
test('data/sample/coding-definition changes reopen affected sentence checks while a contextual sentence stays reviewed',()=>{
  let s=reviewAll(sentences());s.codingPlans![0].edits[0].marks[0].clip.end=48;
  assert.equal(sentenceSummary(s,get(s)).sentences[0].reviewed,false);assert.equal(sentenceSummary(s,get(s)).sentences[1].reviewed,true);
  s=reviewAll(sentences());const c=s.codes[0],edit={...c,definition:'Narrower meaning'};s=commitCodeChange(s,c,edit,'',codeChangeImpact(s,c,edit).token);
  assert.equal(sentenceSummary(s,get(s)).sentences[0].reviewed,false);assert.equal(sentenceSummary(s,get(s)).sentences[0].numbers[0].state,'match');assert.equal(findingStatus(s,get(s)).state,'review');
});
test('quotation check requires selected source text or an explicit manual check; detached/stale references cannot be approved',()=>{
  let s=reportFixture();const id='finding-excerpt';get(s,id).interpretation='The transcript says “Compare”.';let sentence=reportSentences(get(s,id).interpretation)[0];
  s=editSentenceCheck(s,id,sentence.anchor,c=>({...c,sourceIds:['excerpt-report']}));assert.equal(sentenceStatus(s,get(s,id),sentence).quoteMatches,true);s=reviewSentence(s,id,sentence,sentenceStatus(s,get(s,id),sentence).inputs);
  get(s,id).interpretation='The transcript says “Inspect”.';sentence=reportSentences(get(s,id).interpretation)[0];s=editSentenceCheck(s,id,sentence.anchor,c=>({...c,sourceIds:['excerpt-report']}));assert.equal(sentenceStatus(s,get(s,id),sentence).ready,false);
  s=editSentenceCheck(s,id,sentence.anchor,c=>({...c,quoteNote:'Manual paraphrase check recorded for this synthetic test.'}));assert.equal(sentenceStatus(s,get(s,id),sentence).ready,true);
  get(s,id).items=[];assert.equal(sentenceStatus(s,get(s,id),sentence).ready,false);
});
test('a stale source or concurrent source change prevents sentence approval without changing prose',()=>{
  let s=reportFixture();const id='finding-excerpt';get(s,id).interpretation='The transcript says “Compare”.';const sentence=reportSentences(get(s,id).interpretation)[0];s=editSentenceCheck(s,id,sentence.anchor,c=>({...c,sourceIds:['excerpt-report']}));const expected=sentenceStatus(s,get(s,id),sentence).inputs;
  s.codes[0].definition='New definition';assert.throws(()=>reviewSentence(s,id,sentence,expected),/sources changed/);
  s.materials![0].annotations![0].quote='Inspect';assert.equal(sentenceStatus(s,get(s,id),sentence).ready,false);assert.match(get(s,id).interpretation,/Compare/);
});
test('sentence metadata is optional for legacy findings, validated, and enabled for newly created findings',()=>{
  const s=reportCheckFixture();assert.equal(sentenceSummary(s,get(s)).enabled,false);assert.equal(findingStatus(s,get(s)).canReview,true);
  assert.deepEqual(attach(s,'','A new finding').report.findings.at(-1)!.sentenceChecks,[]);
  const checked=reviewAll(sentences());assert.ok(isStudy(checked));assert.ok(validSentenceChecks(get(checked).sentenceChecks));
  const c=get(checked).sentenceChecks![0];assert.equal(validSentenceChecks([{...c,sourceIds:[1]}] as any),false);assert.equal(validSentenceChecks([c,c]),false);assert.equal(validSentenceChecks([{...c,numbers:[{start:0,end:1,text:'WRONG',manual:'x'}]}]),false);
});
test('frozen reports retain original sentence decisions after edits and reject rewriting existing editions',()=>{
  let s=freeze(reviewAll(sentences()));const frozen=structuredClone(s.reportVersions![0]);assert.ok(frozen.manifest.findings.find(f=>f.id==='finding-ab')!.sentenceChecks?.length);assert.ok(validFrozenReports(s));
  const snapshot=JSON.stringify(frozenReview(frozen)),c=s.codes[0],edit={...c,definition:'Changed later'};s=commitCodeChange(s,c,edit,'',codeChangeImpact(s,c,edit).token);get(s).interpretation='Changed later.';
  assert.equal(JSON.stringify(frozenReview(s.reportVersions![0])),snapshot);assert.deepEqual(s.reportVersions![0],frozen);
});
test('sentence decisions round-trip JSON/managed-Sheets/ZIP and merge independent sentence edits without lost updates',async()=>{
  const s=reviewAll(sentences()),saved=JSON.parse(JSON.stringify(s)) as Study,revision=prepareSave(null,{active:s.id,projects:[s]},'synthetic').journals[0].entries[0],back=tableProject(projectTables(saved,revision)).study;assert.deepEqual(get(back).sentenceChecks,get(saved).sentenceChecks);
  assert.deepEqual(get(projectBackup(JSON.parse(JSON.stringify(s))).study).sentenceChecks,get(saved).sentenceChecks);
  const zip=await readLocalArchive(await localArchive(saved,async()=>new Blob(['SYNTHETIC'])));assert.deepEqual(get(zip.study).sentenceChecks,get(saved).sentenceChecks);
  const local=structuredClone(saved),remote=structuredClone(saved);get(local).sentenceChecks![0].quoteNote='Local note';get(remote).sentenceChecks![1].quoteNote='Remote note';const merged=mergeSheetProject(saved,local,remote);assert.equal(merged.unresolved.length,0);assert.equal(merged.valid,true);assert.equal(get(merged.study).sentenceChecks![0].quoteNote,'Local note');assert.equal(get(merged.study).sentenceChecks![1].quoteNote,'Remote note');
  get(remote).sentenceChecks![0].quoteNote='Conflicting note';assert.ok(mergeSheetProject(saved,local,remote).unresolved.length);
});
test('project Undo restores sentence links without rewriting interpretation or frozen reports',()=>{
  const base=sentences(),next=bindFirst(base),meta={id:'test-sentence-command',actor:{id:'test',kind:'local' as const}};
  const command=commitProjectCommand(base,next,meta);assert.ok(command.operation);const undone=compensateProjectCommand(command.study,command.operation!.id,{...meta,id:'undo-sentence-command'},'undo');
  assert.deepEqual(get(undone.study).sentenceChecks,[]);assert.equal(get(undone.study).interpretation,get(base).interpretation);
});
test('independent first sentence checks merge by stable anchor identity; divergent checks on the same sentence conflict',()=>{
  const base=sentences();delete get(base).sentenceChecks;const [first,second]=reportSentences(get(base).interpretation);
  const local=editSentenceCheck(base,get(base).id,first.anchor,c=>({...c,contextOnly:true})),remote=editSentenceCheck(base,get(base).id,second.anchor,c=>({...c,contextOnly:true}));
  const merged=mergeSheetProject(base,local,remote);assert.equal(merged.valid,true);assert.equal(merged.unresolved.length,0);assert.equal(get(merged.study).sentenceChecks!.length,2);
  const other=editSentenceCheck(base,get(base).id,first.anchor,c=>({...c,sourceIds:['ab-report']}));assert.equal(get(local).sentenceChecks![0].id,get(other).sentenceChecks![0].id);assert.ok(mergeSheetProject(base,local,other).unresolved.length);
});
test('a stale wording event cannot attach a check or approve its replacement',()=>{
  let s=sentences();const sentence=reportSentences(get(s).interpretation)[0];get(s).interpretation='New wording with 50%.';
  assert.throws(()=>checkSentenceNumber(s,get(s).id,sentence,sentence.numbers[0],{manual:'Old sentence'}),/number changed/);assert.throws(()=>reviewSentence(s,get(s).id,sentence,'old'),/sentence changed/);assert.deepEqual(get(s).sentenceChecks,[]);
});
test('sentence sync conflicts use finding titles and current sentence numbers; old wording does not acquire a current position',()=>{
  const base=reviewAll(sentences()),local=structuredClone(base),remote=structuredClone(base);get(local).sentenceChecks![0].quoteNote='Local';get(remote).sentenceChecks![0].quoteNote='Sheet';
  const conflict=mergeSheetProject(base,local,remote).conflicts[0];assert.equal(sheetConflictLabel(local,conflict),'Sensitivity to a second interpretation · Sentence 1 · Quote check note');
  const originalPath=conflict.path;get(local).interpretation='Replacement wording.';assert.equal(sheetConflictLabel(local,conflict),'Sensitivity to a second interpretation · Earlier wording · Quote check note');assert.equal(conflict.path,originalPath);
});

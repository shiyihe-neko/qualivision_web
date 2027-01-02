import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reportFixture} from './fixtures/reportStudy';
import {findingStatus,findingInputs,reviewFinding,refreshLinkedEvidence,linkedItemState} from '../prototype/claimDependencies';
import {freezeReport,frozenReview,reportInputToken,reportReadiness,retainFrozenReports} from '../prototype/reportVersions';
import {queryAnalysis} from '../prototype/analysisEngine';
import {editPassage,readerPassages} from '../prototype/materialContent';
import {renameMeasure,renameCodebook} from '../prototype/identityRegistry';
import {isStudy,newStudy,type Study} from '../prototype/model';
import {collectEvidence} from '../prototype/sourceEvidence';
import {evidenceResult,findingCoverage,markOrigins} from '../prototype/reporting';
import {impactFixture} from './fixtures/impactStudy';
import {analysisDependencies} from '../prototype/analysisDependencies';
import {mergeSheetProject} from '../prototype/sheetSync';
import {projectTables,tableProject} from '../prototype/projectSheets';
import {prepareSave,upgradeProject,projectBackup} from '../prototype/projectHistory';
import {commitProjectCommand,compensateProjectCommand} from '../prototype/projectCommands';
const find=(s:Study,id='finding-coding')=>s.report!.findings.find(f=>f.id===id)!;
const status=(s:Study,id='finding-coding')=>findingStatus(s,find(s,id));
function reviewed(s=reportFixture()){for(const f of s.report!.findings)s=reviewFinding(s,f.id,findingInputs(s,f));return s}
function resolved(s:Study){return {...s,analysisResults:s.analysisResults?.map(a=>{if(!a.recipe)return a;const {recipe,...rest}=a;
 return {...rest,rows:a.id==='score-report'?[{Mean:s.datasets[0].rows[0].score}]:[{Marks:queryAnalysis(s,{book:'Main',preview:true}).rows[0].mark_count}]}})}}
const opts={findings:true,charts:true,evidence:true,counterexamples:true,methods:true,identifiers:false};
const freeze=(s:Study)=>freezeReport(s,resolved(s),opts,reportInputToken(s));
test('T17 old and new findings load without fabricated review; explicit review records text and linked inputs',()=>{
 let s=reportFixture();assert.ok(isStudy(s));assert.equal(status(s).state,'unreviewed');s=reviewed(s);assert.ok(isStudy(s));assert.equal(status(s).state,'current');
 assert.equal(find(s).review!.actor,'local');assert.deepEqual(find(s).review!.items.map(i=>i.id),['coding-report']);
});
test('T17 score correction invalidates only the linked numeric conclusion and keeps all human prose',()=>{
 const s=reviewed(),before=s.report!.findings.map(f=>f.interpretation);s.datasets[0].rows[0].score=12;
 assert.equal(status(s,'finding-score').state,'review');assert.equal(status(s).state,'current');assert.equal(status(s,'finding-excerpt').state,'current');
 assert.deepEqual(s.report!.findings.map(f=>f.interpretation),before);
});
test('T17 coding changes invalidate coding conclusions but not a purely quantitative summary',()=>{
 const s=reviewed();s.evidence[0].end=8;assert.equal(status(s).state,'review');assert.equal(status(s,'finding-score').state,'current');
});
test('T17 transcript correction invalidates source-related findings, leaves numeric summaries current, and protects stale saved excerpts',()=>{
 let s=reviewed();const m=s.materials![0];s=editPassage(s,m,readerPassages(s,m)[0],'Compare revised alternatives');
 assert.equal(status(s).state,'review');assert.equal(status(s,'finding-score').state,'current');assert.notEqual(status(s,'finding-excerpt').state,'current');
 assert.equal(s.analysisResults!.find(a=>a.id==='excerpt-report')!.evidence!.quote,'Compare');
});
test('T17 changing code definition requires review while display-only renames preserve review',()=>{
 let s=reviewed();s=renameMeasure(renameCodebook(s,'Main','Strategies'),'scores','score','Task score');assert.equal(status(s).state,'current');assert.equal(status(s,'finding-score').state,'current');
 s.codes[0].definition='A changed meaning';assert.equal(status(s).state,'review');assert.notEqual(status(s,'finding-excerpt').state,'current');
});
test('T17 adding, detaching, marking counterexamples and editing captions or interpretation invalidates the explicit claim baseline',()=>{
 for(const mutate of [(s:Study)=>{find(s).interpretation+=' revised'},(s:Study)=>{find(s).items[0].counter=true},(s:Study)=>{find(s).items[0].caption='Limit'},
   (s:Study)=>{find(s).items.push({id:'score-report'})},(s:Study)=>{find(s).items=[]}]){
   const s=reviewed();mutate(s);assert.equal(status(s).state,'review');
 }
});
test('T17 no evidence is not silently verified; excluded unresolved findings do not block a separate report',()=>{
 const s=reviewed();find(s).items=[];assert.equal(status(s).canReview,false);assert.throws(()=>reviewFinding(s,find(s).id,findingInputs(s,find(s))),/Add evidence/);
 find(s).excluded=true;assert.equal(reportReadiness(s).ready,true);
});
test('T17 stale review is rejected after a second edit and preserves the newer data',()=>{
 const s=reviewed(),expected=findingInputs(s,find(s,'finding-score'));s.datasets[0].rows[0].score=7;
 assert.throws(()=>reviewFinding(s,'finding-score',expected),/changed again/);assert.equal(s.datasets[0].rows[0].score,7);
});
test('T17 evidence snapshot can be explicitly refreshed but never silently overwritten by marking a finding reviewed',()=>{
 let s=reviewed();s.materials![0].annotations![0].quote='Options';const f=find(s,'finding-excerpt'),item=s.analysisResults!.find(a=>a.id==='excerpt-report')!;
 assert.equal(findingStatus(s,f).canReview,false);assert.throws(()=>reviewFinding(s,f.id,findingInputs(s,f)),/verify/);
 const expected=linkedItemState(s,item).input;s=refreshLinkedEvidence(s,item.id,expected);assert.equal(s.analysisResults!.find(a=>a.id===item.id)!.evidence!.quote,'Options');
 assert.equal(status(s,'finding-excerpt').state,'review');s=reviewFinding(s,f.id,findingInputs(s,find(s,f.id)));assert.equal(status(s,f.id).state,'current');
});
test('T17 removed evidence and changed source anchors block verification and freeze',()=>{
 const s=reviewed();s.materials=[];assert.equal(status(s,'finding-excerpt').state,'missing');assert.throws(()=>freeze(s),/Review each/);
 const t=reviewed();t.evidence[0].sourceAnchors![0].review='required';assert.equal(status(t).canReview,false);
});
test('T17 review and Undo use the existing guarded command/audit mechanism',()=>{
 const s=reportFixture(),id=find(s).id,changed=reviewFinding(s,id,findingInputs(s,find(s)));
 const result=commitProjectCommand(s,changed,{actor:{kind:'local',id:'synthetic'}});assert.equal(result.operation!.undoable,true);
 const undone=compensateProjectCommand(result.study,result.operation!.id,{actor:{kind:'local',id:'synthetic'}});assert.equal(status(undone.study).state,'unreviewed');
});
test('T17 frozen version contains rendered values, sanitized aliases, source references and no file locators',()=>{
 const s=reviewed(),next=freeze(s),v=next.reportVersions![0];assert.ok(isStudy(next));assert.equal(v.number,1);assert.equal(v.snapshot.doc.findings[1].items[0].rows[0].Mean,0);
 assert.ok(v.manifest.items.some(i=>i.recipe));assert.equal(v.manifest.findings.length,3);
 assert.ok(!JSON.stringify(v.snapshot).includes('fake-media-key'));assert.ok(!JSON.stringify(v.snapshot).includes('original.webm'));assert.deepEqual(frozenReview(v).files,[]);
 assert.equal(s.reportVersions,undefined);assert.ok(v.snapshot.traces[2].all.rows[0].counter);
});
test('T17 new values and prose cannot change an existing edition; a new reviewed edition preserves both versions',()=>{
 let s=freeze(reviewed());const prior=JSON.stringify(s.reportVersions![0]);s.datasets[0].rows[0].score=12;
 assert.throws(()=>freeze(s),/Review each/);s=reviewFinding(s,'finding-score',findingInputs(s,find(s,'finding-score')));s=freeze(s);
 assert.equal(JSON.stringify(s.reportVersions![0]),prior);assert.equal(s.reportVersions![1].number,2);assert.equal(s.reportVersions![1].snapshot.doc.findings[1].items[0].rows[0].Mean,12);
});
test('T17 failed refresh and racing draft edits prevent freeze',()=>{
 const s=reviewed();assert.throws(()=>freezeReport(s,s,opts,reportInputToken(s)),/could not refresh/);
 const expected=reportInputToken(s);s.report!.question+=' changed';assert.throws(()=>freezeReport(s,resolved(s),opts,expected),/draft changed/);
});
test('T17 fixed editions cannot be edited/deleted by normal commands; draft edits and history restoration preserve them',()=>{
 const s=freeze(reviewed()),bad=structuredClone(s);bad.reportVersions![0].snapshot.doc.title='changed';
 assert.throws(()=>commitProjectCommand(s,bad,{actor:{kind:'local',id:'test'}}),/cannot be edited/);
 assert.throws(()=>commitProjectCommand(s,{...s,reportVersions:[]},{actor:{kind:'local',id:'test'}}),/cannot be edited/);
 const old=reportFixture(),restored=retainFrozenReports(s,old);assert.deepEqual(restored.reportVersions,s.reportVersions);assert.equal(restored.report!.findings[0].review,undefined);
 const draft=commitProjectCommand(s,{...s,title:'A renamed project'},{actor:{kind:'local',id:'test'}}).study;assert.deepEqual(draft.reportVersions,s.reportVersions);
});
test('T17 freeze is an explicit append-only audit operation, not an Undo that removes a saved edition',()=>{
 const s=reviewed(),result=commitProjectCommand(s,freeze(s),{actor:{kind:'local',id:'test'}});
 assert.equal(result.operation!.undoable,false);assert.ok(result.operation!.areas.includes('reportVersions'));
});
test('T17 review baselines and frozen report content round-trip through project JSON and managed Sheets',()=>{
 const s=freeze(reviewed()),revision=prepareSave(null,{active:s.id,projects:[s]},'test').journals[0].entries[0];
 const tables=projectTables(s,revision);assert.ok(tables.has('Report versions'));const decoded=tableProject(tables).study;
 assert.deepEqual(decoded.reportVersions,s.reportVersions);assert.deepEqual(decoded.report,s.report);assert.deepEqual(projectBackup(JSON.parse(JSON.stringify(s))).study.reportVersions,s.reportVersions);
});
test('T17 legacy projects still migrate; invalid review or version metadata is rejected without modifying originals',()=>{
 const s=reportFixture();assert.ok(isStudy(upgradeProject(s)));const copy=structuredClone(s);(find(copy) as any).review={version:1};assert.equal(isStudy(copy),false);
 const frozen=freeze(reviewed()),invalid=structuredClone(frozen);invalid.reportVersions![0].snapshot.traces[0].all.rows.push({} as any);assert.equal(isStudy(invalid),false);
 const missing=structuredClone(frozen);(missing.reportVersions![0].snapshot as any).files=[{path:'private'}];assert.equal(isStudy(missing),false);assert.ok(isStudy(frozen));
});
test('T17 two-plan conclusions track either compared plan even when the changed plan is not the active reading',()=>{
 let s=impactFixture();const recipe={version:1 as const,figure:'streams',participantIds:[],taskNames:[],conditionNames:[],tags:[],clusterId:'',settings:{mode:'Statistics',preview:true,requestedBook:'Main',requestedStream:'Main',selectedCodeId:'all',planComparison:{version:1,bookId:s.books![0].id,first:'plan-a',second:'plan-b'}}};
 s.analysisResults=[{id:'ab',title:'A/B coverage',scope:'',note:'',rows:[],created:'2026-12-31',recipe,dependencies:analysisDependencies(s,recipe)}];
 s.report={title:'Two readings',question:'',findings:[{id:'f',title:'Synthetic interpretation',interpretation:'Both readings should be checked.',items:[{id:'ab'}]}]};
 s=reviewFinding(s,'f',findingInputs(s,find(s,'f')));s.codingPlans![1].edits[0].marks[0].clip.end=12;assert.equal(status(s,'f').state,'review');
});
test('T17 untimed text-only evidence works without tasks, recordings, images or numeric measures',()=>{
 let s=newStudy('Synthetic text only');s.participants=[{id:'reader',name:'Fictional reader',group:''}];
 s.codes=[{id:'theme',label:'Theme',definition:'An observed idea',kind:'interval',textOnly:true,color:'#234567',version:1,archived:false}];
 s.materials=[{id:'interview',participantId:'reader',kind:'text',role:'reference',label:'Synthetic interview',path:'interview.txt',src:'',context:'independent',scope:'participant',interview:true,text:'Synthetic reflection.',
   annotations:[{id:'quote',codeId:'theme',codeVersion:1,from:0,to:9,quote:'Synthetic',text:'A fictional excerpt'}]}];
 s=upgradeProject(s);const row=collectEvidence(s)[0];assert.ok(row);const item=evidenceResult(row);s.analysisResults=[item];
 s.report={title:'Text only',question:'',findings:[{id:'f',title:'Reflection',interpretation:'A test interpretation',items:[{id:item.id}]}]};
 s=reviewFinding(s,'f',findingInputs(s,find(s,'f')));const next=freezeReport(s,s,opts,reportInputToken(s));assert.ok(isStudy(next));
 assert.equal(next.reportVersions![0].snapshot.traces[0].all.rows[0].quote,'Synthetic');assert.deepEqual(frozenReview(next.reportVersions![0]).files,[]);
});
test('T17 timed transcript evidence retains excerpt coverage and a real navigation timestamp without inventing a video clip',()=>{
 const s=reportFixture(),item=s.analysisResults!.find(a=>a.id==='excerpt-report')!;
 assert.equal(item.evidence!.observationId,'task-1');assert.equal(item.evidence!.start,1);assert.deepEqual(item.origins!.clips,[]);
 assert.match(findingCoverage(s,[item]),/1 excerpt/);
});
test('T17 frozen snapshots remain readable after live sources disappear, and cannot be changed by Sheets merge',()=>{
 const s=freeze(reviewed()),snapshot=JSON.stringify(frozenReview(s.reportVersions![0]));const local=structuredClone(s),remote=structuredClone(s);
 local.materials=[];local.evidence=[];local.assignments=[];
 assert.equal(JSON.stringify(frozenReview(local.reportVersions![0])),snapshot);
 remote.reportVersions![0].snapshot.doc.title='Remote rewrite';assert.equal(mergeSheetProject(s,s,remote).valid,false);
 remote.reportVersions=[];assert.equal(mergeSheetProject(s,s,remote).valid,false);
});
test('T17 no findings, hidden content or a stale rendered interpretation cannot be frozen as a reviewed edition',()=>{
 const empty=reportFixture();empty.report!.findings=[];assert.throws(()=>freeze(empty),/Review each/);
 const s=reviewed();assert.throws(()=>freezeReport(s,resolved(s),{...opts,findings:false,charts:false,evidence:false,counterexamples:false},reportInputToken(s)),/No report content/);
 const stale=resolved(s);stale.report=structuredClone(stale.report);stale.report!.findings[0].interpretation='Another interpretation';assert.throws(()=>freezeReport(s,stale,opts,reportInputToken(s)),/out of date/);
});
test('T17 code definition revisions never silently relabel old evidence with the latest meaning',()=>{
 const original=reviewed(),next=structuredClone(original),before={...next.codes[0]};next.codes[0]={...before,version:2,definition:'A narrower second definition'};
 next.revisions.push({id:'new-definition',codeId:before.id,before,after:next.codes[0],reason:'Synthetic test',at:'2026-12-31'});
 const row=collectEvidence(next).find(r=>r.material?.id==='script-1')!,item=evidenceResult(row,undefined,next);
 assert.equal(item.definition,before.definition);assert.equal(item.evidence!.codeVersion,1);assert.equal(status(next,'finding-excerpt').state,'review');assert.equal(status(next,'finding-excerpt').canReview,true);
 const marks=markOrigins(next,[{clip:next.evidence[0],code:next.codes[0],tag:next.assignments[0]}]);assert.equal(marks.marks![0].definition,before.definition);assert.equal(marks.marks![0].codeVersion,1);
});
test('T17 reviewing one conclusion cannot silently acknowledge another conclusion sharing the same chart',()=>{
 let s=reviewed();s.report!.findings.push({id:'shared',title:'Another interpretation',interpretation:'A separate human claim.',items:[{id:'coding-report'}]});
 s=reviewFinding(s,'shared',findingInputs(s,find(s,'shared')));s.evidence[0].end=8;
 s=reviewFinding(s,'finding-coding',findingInputs(s,find(s)));
 assert.equal(status(s).state,'current');assert.equal(status(s,'shared').state,'review');
});
test('T17 conflicting offline edition numbers fail restoration before an invalid library can replace the current project',()=>{
 const s=freeze(reviewed()),other=structuredClone(s);other.reportVersions![0].id='another-offline-edition';
 assert.throws(()=>retainFrozenReports(s,other),/conflicting report editions/);assert.ok(isStudy(s));
});

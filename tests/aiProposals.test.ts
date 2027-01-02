import {test} from 'node:test';
import assert from 'node:assert/strict';
import {workflowFixture} from './fixtures/workflowStudy';
import {proposalInput,validateArtifact,proposalCurrent,proposalEvent,appendProposalEvent,decideProposal,requestProposal,proposalOutputsAvailable} from '../prototype/aiProposals';
import {isStudy} from '../prototype/model';
import {readPlan,toggleAssistance,onDemandPlan,stageIds} from '../prototype/assistance';
import {commitProjectCommand,compensateProjectCommand} from '../prototype/projectCommands';
import {planStudy} from '../prototype/codingPlans';
import {projectTables,tableProject} from '../prototype/projectSheets';
import {prepareSave} from '../prototype/projectHistory';
import {mergeSheetProject} from '../prototype/sheetSync';
const model='SYNTHETIC CONTRACT · no model call',endpoint='https://synthetic-adapter.invalid';
test('the simple AI switch defaults to on demand and preserves advanced research choices',()=>{
 const initial=readPlan(null),enabled=toggleAssistance(initial,true);assert.ok(enabled.enabled);assert.ok(stageIds.every(id=>enabled.levels[id]==='demand'));assert.ok(stageIds.every(id=>initial.levels[id]==='off'));
 const custom={...enabled,levels:{...enabled.levels,coding:'proactive' as const,reporting:'off' as const}};
 assert.deepEqual(toggleAssistance(toggleAssistance(custom,false),true),custom);
 assert.ok(stageIds.every(id=>onDemandPlan(custom).levels[id]==='demand'));assert.equal(onDemandPlan({...custom,enabled:false}).enabled,false);
});
function draft(stage:'codebook'|'coding'|'analysis'='coding'){
 let s=workflowFixture();const input=proposalInput(s,stage,'Review this fictional evidence','Main',stage==='codebook'?undefined:'task-1');
 const artifact=stage==='coding'?{kind:'coding' as const,suggestions:[{assignmentId:'assignment-1',codeId:'code-2',reason:'Fictional alternative'}]}:stage==='codebook'?{kind:'codebook' as const,codes:[{label:'Reconsider',definition:'Revisits an earlier decision',kind:'interval' as const}]}:{kind:'critique' as const,text:'This is a hypothesis requiring source review.',citations:['clip-1']};
 s=appendProposalEvent(s,proposalEvent('synthetic-run','requested',model,endpoint,input));s=appendProposalEvent(s,proposalEvent('synthetic-run','received',model,endpoint,input,{artifact:validateArtifact(input,artifact)}));return {s,input,artifact};
}
test('structured AI proposals preserve current coding and create a traceable comparison version',()=>{
 const {s,input}=draft(),next=decideProposal(s,'synthetic-run','accept');assert.ok(isStudy(next));
 assert.deepEqual(next.assignments,s.assignments);assert.deepEqual(next.evidence,s.evidence);assert.equal(next.editingPlan,s.editingPlan);
 const plan=next.codingPlans!.at(-1)!;assert.equal(plan.primary,undefined);assert.equal(plan.edits[0].source,'assignment-1');
 assert.equal(planStudy(next,[['Main',plan.id]]).assignments.find(a=>a.evidenceId===plan.edits[0].marks[0].clip.id)!.codeId,'code-2');
 assert.deepEqual(next.aiProposals!.at(-1)!.outputs,[plan.id]);assert.ok(proposalCurrent(s,input));
 assert.throws(()=>decideProposal(next,'synthetic-run','accept'));
});
test('an undone proposal keeps its decision while its removed comparison output is unavailable',()=>{
 const {s}=draft(),accepted=decideProposal(s,'synthetic-run','accept');
 const command=commitProjectCommand(s,accepted,{actor:{kind:'local',id:'synthetic-reviewer'}});
 const decision=accepted.aiProposals!.at(-1)!;assert.ok(proposalOutputsAvailable(command.study,decision));
 const undone=compensateProjectCommand(command.study,command.operation!.id,{actor:{kind:'local',id:'synthetic-reviewer'}}).study;
 assert.equal(proposalOutputsAvailable(undone,decision),false);assert.ok(undone.aiProposals!.some(e=>e.id===decision.id));assert.deepEqual(undone.assignments,s.assignments);
});
test('AI source snapshots reject stale coding, changed definitions and replaced recording revisions; rejection remains possible',()=>{
 const {s,input}=draft();assert.equal(proposalCurrent({...s,codes:s.codes.map(c=>({...c,definition:'Changed'}))},input),false);
 const replaced={...s,sessions:s.sessions.map(session=>({...session,recordings:session.recordings.map(r=>({...r,sourceRevision:'replacement-test'}))}))};
 assert.equal(proposalCurrent(replaced,input),false);assert.throws(()=>decideProposal(replaced,'synthetic-run','accept'));
 assert.equal(decideProposal(replaced,'synthetic-run','reject').aiProposals!.at(-1)!.event,'rejected');
});
test('unknown AI references, executable content, invalid kind and duplicate replacements never enter project coding',()=>{
 const {input}=draft();assert.throws(()=>validateArtifact(input,{kind:'coding',suggestions:[{assignmentId:'not-present',codeId:'code-1',reason:'x'}]}));
 assert.throws(()=>validateArtifact(input,{kind:'sql',query:'DELETE FROM Coding'}));
 const suggestion={assignmentId:'assignment-1',codeId:'code-2',reason:'x'};assert.throws(()=>validateArtifact(input,{kind:'coding',suggestions:[suggestion,suggestion]}));
 const critique=proposalInput(workflowFixture(),'analysis','Check this','Main','task-1');assert.throws(()=>validateArtifact(critique,{kind:'critique',text:'An interpretation',citations:['invented-clip']}));
});
test('reviewed codebook edits retain original model artifact and support guarded project Undo',()=>{
 const {s,artifact}=draft('codebook');assert.equal(artifact.kind,'codebook');if(artifact.kind!=='codebook')return;
 const next=decideProposal(s,'synthetic-run','accept',{...artifact,codes:[{...artifact.codes[0],label:'Human revised label'}]});
 const committed=commitProjectCommand(s,next,{actor:{kind:'local',id:'synthetic-reviewer'}});assert.equal(committed.operation!.originRunId,'synthetic-run');
 assert.equal(next.aiProposals!.find(e=>e.event==='received')!.artifact!.kind,'codebook');assert.equal(next.aiProposals!.at(-1)!.event,'edited');
 const undone=compensateProjectCommand(committed.study,committed.operation!.id,{actor:{kind:'local',id:'synthetic-reviewer'}}).study;
 assert.deepEqual(undone.codes,s.codes);assert.equal(undone.aiProposals!.at(-1)!.event,'edited');
});
test('Off sends no request; enabled contract uses only the bounded selected context and validates its response',async()=>{
 const {input,artifact}=draft();let calls=0;const send=async(_url:any,request:any)=>{calls++;assert.equal(request.redirect,'error');assert.ok(!request.body.includes('base64'));return new Response(JSON.stringify({artifact}),{status:200})};
 const off=readPlan(null),config={endpoint,model,language:'en'};
 await assert.rejects(requestProposal(off,config,'memory-key',input,new AbortController().signal,send as typeof fetch));assert.equal(calls,0);
 const plan={...off,enabled:true,levels:{...off.levels,coding:'demand' as const}};
 assert.deepEqual(await requestProposal(plan,config,'memory-key',input,new AbortController().signal,send as typeof fetch),artifact);assert.equal(calls,1);
 await assert.rejects(requestProposal(plan,{...config,endpoint:'http://remote.invalid'},'',input,new AbortController().signal,send as typeof fetch));
});
test('proposal journals round trip Sheets and merge disjoint runs without credentials',()=>{
 const {s}=draft('codebook'),revision=prepareSave(null,{active:s.id,projects:[s]},'test').journals[0].entries[0];
 assert.deepEqual(tableProject(projectTables(s,revision)).study.aiProposals,JSON.parse(JSON.stringify(s.aiProposals)));assert.ok(!JSON.stringify(s.aiProposals).includes('memory-key'));
 const base=workflowFixture(),a={...base,aiProposals:[s.aiProposals![0]]},b={...base,aiProposals:[{...s.aiProposals![0],id:'separate-event',run:'different-run'}]};
 const merged=mergeSheetProject(base,a,b);assert.ok(merged.valid);assert.equal(merged.conflicts.length,0);assert.equal(merged.study.aiProposals?.length,2);
});

test('AI impact preview is read-only, scopes exact task IDs and preserves human-edited drafts',async()=>{
 const {comparePlans}=await import('../prototype/planImpact'),{bookIdentity}=await import('../prototype/identityRegistry');
 const {s,input,artifact}=draft();const before=JSON.stringify(s),scratch=decideProposal(s,'synthetic-run','accept',artifact),id=scratch.aiProposals!.at(-1)!.outputs![0];
 const preview=comparePlans(scratch,{version:1,bookId:bookIdentity(scratch,'Main')!.id,first:'',second:id},{preview:true,taskIds:['task-1']});
 assert.deepEqual(preview.rows.map(r=>r.observation_id),['task-1']);assert.equal(JSON.stringify(s),before);
 assert.ok(isStudy(appendProposalEvent(s,proposalEvent('synthetic-run','draft-saved',model,endpoint,input,{artifact}))));
});

test('book and recording display renames preserve proposal references through the identity registry',async()=>{
 const {renameCodebook}=await import('../prototype/identityRegistry');const {s,input}=draft(),renamed=renameCodebook(s,'Main','Renamed codebook');
 renamed.sessions[0].recordings[0].label='Renamed original recording';assert.ok(proposalCurrent(renamed,input));
 const next=decideProposal(renamed,'synthetic-run','accept');assert.equal(next.codingPlans!.at(-1)!.book,'Renamed codebook');assert.ok(isStudy(next));
});

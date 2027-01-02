import './evidenceInspection.test';
import './p0Research.test';
import './comparisonInputs.test';
import './measureImport.test';
import './definitionSentence.test';
import './reportChecks.test';
import './aiProvenance.test';
import './liveFieldsCompatibility.test';
import './reportAliases.test';
import './directoryBackup.test';
import './aiProposals.test';
import './reportVersions.test';
import './statisticsCatalogue.test';
import './planImpact.test';
import './transcriptionReview.test';
import './analysisDependencies.test';
import './projectCommands.test';
import './identitySources.test';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSample} from '../prototype/samples';
import {type Study,newStudy,isStudy,parseCsv,toCsv,validateDataset} from '../prototype/model';
import {observationRows,participantMeasures,summarize,unionDuration} from '../prototype/analysisData';
import {missingTranscripts,transcriptionEstimate} from '../prototype/transcriptionInventory';
import {statisticsSources,statisticQuestion,availableStatMetrics,type StatVariable} from '../prototype/statisticsData';
test('statistics catalogue has no manufactured sources for an empty project or untimed text-only coding',()=>{
 const s=newStudy('Interviews');assert.deepEqual(statisticsSources(s,[],[],'Coding'),[]);
 s.codes=[{id:'theme',label:'Local theme',definition:'',color:'#123456',kind:'interval',textOnly:true,archived:false,version:1}];
 assert.deepEqual(statisticsSources(s,[],s.codes,'Interview themes'),[]);
 assert.deepEqual(availableStatMetrics([{observed_seconds:null,mark_count:null}],{observed_seconds:'Time',mark_count:'Count'}),{});
});
test('numeric-only statistics discovers arbitrary column names, preserves zero, and does not invent tasks or times',()=>{
 const s=newStudy('Sensors');s.participants=[{id:'sensor-A',name:'Sensor A',group:'Rack west'},{id:'sensor-B',name:'Sensor B',group:'Rack east'}];
 s.datasets=[{id:'instrument-readings',name:'Instrument measurements',grain:'participant',key:'device_id',importedAt:'2026-12-30',rows:[{device_id:'sensor-A',temperature:0,flag:'ok'},{device_id:'sensor-B',temperature:22,flag:'review'}]}];
 const rows=participantMeasures(s,s.datasets[0],[]),sources=statisticsSources(s,rows,[],'');
 assert.deepEqual(sources.map(v=>v.label),['Instrument measurements']);assert.deepEqual(sources[0].variables.map(v=>v.key),['external_temperature']);assert.equal(sources[0].rows[0].external_temperature,0);assert.equal(sources[0].detail,'2 matched participants');
});
test('untimed tasks with numeric results offer actual imported values without coded or duration measures',()=>{
 const s=createSample('tasks');s.evidence=[];s.assignments=[];s.codes=[];s.observations=s.observations.map(o=>({...o,start:0,end:0,reviewed:false}));
 const rows=observationRows(s,filters,'all','performance'),sources=statisticsSources(s,rows,[],'');
 assert.ok(sources.length);assert.ok(sources.every(source=>source.id!=='coding'));
 assert.ok(sources.every(source=>source.variables.every(v=>v.id.startsWith('external_'))));
});
test('task duration without coding is labelled task measures, and unmatched tables do not fabricate values',()=>{
 const s=createSample('tasks');s.assignments=[];s.evidence=[];s.codes=[];
 const rows=observationRows(s,{...filters,preview:true},'all','');
 const sources=statisticsSources(s,rows,[],'Nonexistent coding');
 assert.equal(sources[0].label,'Task measures');assert.deepEqual(sources[0].variables.map(v=>v.id),['observed_seconds']);
 const filtered=statisticsSources(s,[{participant:'not-in-table',observation_id:'not-in-table',observed_seconds:null}],[],'');
 assert.ok(filtered.every(source=>source.variables.length===0));assert.ok(filtered.every(source=>source.detail==='No numeric values in this selection'));
});
test('catalogue joins each selected table independently and never treats uncoded tasks as zero code counts',()=>{
 const s=createSample('tasks');s.datasets.push({id:'other',name:'Other measures',grain:'participant',key:'participant_id',rows:[{participant_id:'P01',custom_index:123}],importedAt:'2026-12-30'});
 const rows=observationRows(s,{...filters,preview:true},'all','performance');rows[0].coding_included=false;
 const sources=statisticsSources(s,rows,s.codes,'Main');
 const coding=sources.find(v=>v.id==='coding')!;assert.equal(coding.rows[0]['code:explore'],null);assert.equal(coding.rows[1]['code:explore'],1);
 const other=sources.find(v=>v.id==='other')!;assert.equal(other.rows[0].external_custom_index,123);assert.equal(other.rows[0].external_score,undefined);assert.equal(other.detail,'1 matched participant');
});
test('analysis questions require actual participant samples and variation rather than a selection count alone',()=>{
 const x:StatVariable={id:'x',key:'x',kind:'measure',label:'User-defined x'},y:StatVariable={id:'y',key:'y',kind:'measure',label:'User-defined y'};
 const rows=[{participant:'a',group:'West',x:0,y:1},{participant:'b',group:'West',x:1,y:3},{participant:'c',group:'East',x:3,y:7},{participant:'d',group:'East',x:5,y:11}];
 assert.equal(statisticQuestion('Descriptive',[x],rows,'overall',[]).enabled,true);assert.equal(statisticQuestion('Group comparison',[x],rows,'group',['West','East']).enabled,true);
 assert.equal(statisticQuestion('Group comparison',[x],rows.slice(0,3),'group',['West','East']).enabled,false);
 assert.equal(statisticQuestion('Matrix',[x,y],rows,'overall',[]).enabled,true);assert.equal(statisticQuestion('Matrix',[x,y],rows.slice(0,2),'overall',[]).enabled,false);
 assert.equal(statisticQuestion('Clustering',[x],rows,'overall',[]).enabled,true);
 const constant=rows.map(r=>({...r,x:0}));assert.equal(statisticQuestion('Matrix',[x,y],constant,'overall',[]).enabled,false);assert.equal(statisticQuestion('Clustering',[x],constant,'overall',[]).enabled,false);
 assert.equal(statisticQuestion('Group comparison',[x,y],rows,'group',['West','East']).enabled,false);
});
test('transcript preparation counts only recordings without a linked nonempty transcript',()=>{
 const s=createSample('tasks');const before=missingTranscripts(s);assert.ok(before.length);
 const item=before[0];s.materials=[{id:'test-linked-transcript',participantId:item.session.participantId,sessionId:item.session.id,recordingId:item.recording.id,kind:'text',role:'transcript',label:'Uploaded transcript',path:'test.srt',src:'',text:'text',transcriptOrigin:'uploaded'}];
 assert.equal(missingTranscripts(s).length,before.length-1);
 s.materials[0].text=' ';assert.equal(missingTranscripts(s).length,before.length);
 s.materials[0].text='text';s.materials[0].recordingId=undefined;s.materials[0].role='reference';assert.equal(missingTranscripts(s).length,before.length);
 assert.deepEqual(missingTranscripts(newStudy('No media')),[]);
});
test('transcription estimates require matching model, nonnegative rates and explicit provenance',()=>{
 const q={model:'mock',currency:'USD',costPerMinute:0.0032,secondsPerMinute:[1,2] as [number,number],basis:'Service measurement'};
 const estimate=transcriptionEstimate(q,'mock',5400)!;assert.ok(Math.abs(estimate.cost-0.288)<1e-12);assert.deepEqual(estimate.range,[90,180]);
 assert.equal(transcriptionEstimate(q,'other-model',5400),undefined);assert.equal(transcriptionEstimate({...q,costPerMinute:-1},'mock',5400),undefined);assert.equal(transcriptionEstimate({...q,secondsPerMinute:[3,2]},'mock',5400),undefined);assert.equal(transcriptionEstimate({...q,basis:''},'mock',5400),undefined);assert.equal(transcriptionEstimate(q,'mock',NaN),undefined);
});
test('transcription lifecycle decisions round trip in project backups and Sheets without storing media or credentials',()=>{
 const s=projectBackup(createSample('tasks')).study;s.aiReviews=(['requested','received','accepted','edited','declined','failed','canceled'] as const).map((decision,i)=>({interaction:'test-'+i,model:'mock',at:'2026-12-30T06:00:00Z',recordingId:s.sessions[0].recordings[0].id,operation:'transcribe-v1',decision,estimate:{currency:'USD',cost:0,basis:'Local mock'}} as const));
 assert.ok(isStudy(s));assert.deepEqual(projectBackup(s).study.aiReviews,s.aiReviews);
 const rev=prepareSave(null,{active:s.id,projects:[s]},'browser').journals[0].entries[0];
 assert.deepEqual(tableProject(projectTables(s,rev)).study.aiReviews,s.aiReviews);
});
const filters={participant:'',task:'',condition:''};
test('both samples preserve valid evidence and unequal observation counts',()=>{
 for(const template of ['tasks','sessions'] as const){const study=createSample(template);assert.ok(isStudy(study));assert.ok(isStudy(JSON.parse(JSON.stringify(study))));}
 const study=createSample('tasks');assert.deepEqual(study.participants.map(p=>study.observations.filter(o=>o.participantId===p.id).length),[3,3,2]);
});
test('point counts differ from interval duration, parent codes include descendants',()=>{
 const study=createSample('tasks');const rows=observationRows(study,filters,'help','performance');
 assert.equal(rows[0].event_count,2);assert.equal(rows[1].event_count,1);assert.equal(rows[0].duration_seconds,0);
 const parent=observationRows(study,filters,'strategy','performance');assert.equal(parent[0].duration_seconds,19);assert.equal(parent[0].event_count,0);
});
test('multi-label assignments do not duplicate events or duration; overlaps form a union',()=>{
 const s=createSample('tasks');s.assignments.push({...s.assignments[0],id:'duplicate-label',codeId:'reflect'});
 const rows=observationRows(s,filters,'all','');assert.equal(rows[0].duration_seconds,19);assert.equal(rows[0].event_count,3);
 assert.equal(unionDuration([[0,10],[5,12],[15,20],[0,3]]),17);
});
test('archived assignments remain stored and are excluded from active statistics',()=>{
 const s=createSample('tasks');s.codes.find(c=>c.id==='help')!.archived=true;
 assert.equal(observationRows(s,filters,'all','')[0].event_count,1);assert.equal(observationRows(s,filters,'help','')[0].event_count,2);assert.equal(s.evidence.length,36);
});
test('participant/task/condition filters keep only the intended observations',()=>{
 const rows=observationRows(createSample('tasks'),{participant:'P01',task:"Route planning",condition:''},'all','');
 assert.deepEqual(rows.map(r=>r.observation_id),['O01','O02']);
});
test('different weighting returns the documented task-score values',()=>{
 const rows=observationRows(createSample('tasks'),filters,'all','performance');
 assert.deepEqual(summarize(rows,'condition','external_score','observation').map(r=>r.value),[6,8.25]);
 assert.deepEqual(summarize(rows,'condition','external_score','participant').map(r=>r.value),[6.167,8.167]);
});
test('missing measurements remain null and are omitted, not treated as zero',()=>{
 const s=createSample('tasks');s.datasets.find(d=>d.id==='performance')!.rows[1].score=null;
 const rows=observationRows(s,filters,'all','performance');const b=summarize(rows,'condition','external_score','observation')[1];assert.equal(b.n,3);assert.equal(b.missing,1);assert.equal(b.value,8);
});
test('CSV handles BOM, Unicode, quotes, commas, multiline fields and zero-prefixed identifiers',()=>{
 const records=[{participant_id:'001',memo:'中文, "quoted"\nnext line',score:8,empty:null}];
 assert.deepEqual(parseCsv(toCsv(records)),records);assert.equal(parseCsv('record_key,value\n001,4')[0].record_key,'001');
 assert.throws(()=>parseCsv('id,id\na,b'));assert.throws(()=>parseCsv('id,value\na'));assert.throws(()=>parseCsv('id,value\na,"open'));assert.throws(()=>parseCsv('__proto__,v\na,b'));
});
test('imports reject duplicate or unknown join keys and accept valid measurements',()=>{
 const s=createSample('tasks');assert.equal(validateDataset(s,[{observation_id:'O01',score:5}],'observation','observation_id').matched,1);
 assert.deepEqual(validateDataset(s,[{observation_id:'O01'},{observation_id:'O01'}],'observation','observation_id').duplicates,['O01']);
 assert.deepEqual(validateDataset(s,[{participant_id:'P99'}],'participant','participant_id').unmatched,['P99']);
});
test('backups reject broken evidence references, invalid times and duplicate identity',()=>{
 let s=createSample('tasks');s.evidence[0].end=999;assert.equal(isStudy(s),false);
 s=createSample('tasks');s.assignments[0].codeId='missing';assert.equal(isStudy(s),false);
 s=createSample('tasks');s.participants.push({...s.participants[0]});assert.equal(isStudy(s),false);
});
test('backups reject cyclic code hierarchy, overlapping observations and malformed records',()=>{
 let s=createSample('tasks');s.codes[0].parentId='explore';assert.equal(isStudy(s),false);
 s=createSample('tasks');s.observations[1].start=40;assert.equal(isStudy(s),false);
 assert.equal(isStudy({schemaVersion:1,id:'x',title:'x',subtitle:'x',template:'tasks'}),false);
 s=createSample('tasks');s.assignments[0].codeId='help';assert.equal(isStudy(s),false);
});
test('unfinished coding is missing, while completed coding with no events is zero',()=>{
 const s=createSample('tasks');s.evidence=[];s.assignments=[];
 s.observations[0].reviewed=false;
 const rows=observationRows(s,filters,'all','');assert.equal(rows[0].event_count,null);assert.equal(rows[1].event_count,0);
 assert.equal(summarize(rows,'overall','event_count','observation')[0].missing,1);
});

test('English sample migration preserves edits, identity, and custom research data', async()=>{
 const {migrateSampleToEnglish}=await import('../prototype/sampleMigration');
 const sample=createSample('tasks');
 sample.title='界面策略与任务表现';sample.observations[0].task='路线规划';
 sample.evidence[0].memo='用户自己的中文研究笔记';
 const migrated=migrateSampleToEnglish(sample);
 assert.equal(migrated.title,'Interface strategies & task performance');
 assert.equal(migrated.observations[0].task,'Route planning');
 assert.equal(migrated.evidence[0].memo,'用户自己的中文研究笔记');
 assert.deepEqual(migrated.assignments,sample.assignments);
 assert.deepEqual(migrated.observations.map(o=>[o.id,o.start,o.end]),sample.observations.map(o=>[o.id,o.start,o.end]));
 const custom={...sample,id:'my-custom-study'};
 assert.equal(migrateSampleToEnglish(custom),custom);
});

import {assembleImport, codingTargets, participantFolders, materialKind, parseTags, suggestedRole, upgradeMaterials} from '../prototype/materials';
import type {ImportItem} from '../prototype/materials';
const item=(overrides:Partial<ImportItem>={}):ImportItem=>({id:'import-video',fileKey:'local-key',path:'batch/P04/video1.mp4',label:'video1.mp4',participantId:'P04',kind:'video',role:'primary',duration:60,context:'task',...overrides});
test('folders group by participant, preserving nested resources and leading-zero IDs',()=>{
 const files=[{path:'batch/001/video1.mp4',name:'video1.mp4'},{path:'batch/001/artifacts/design.png',name:'design.png'},{path:'batch/002/audio.wav',name:'audio.wav'},{path:'batch/README.txt',name:'README.txt'},{path:'batch/001/.DS_Store',name:'.DS_Store'}];
 const groups=participantFolders(files,'batch');assert.deepEqual([...groups.keys()],['001','002']);assert.equal(groups.get('001')!.length,2);
 assert.deepEqual([...participantFolders([{path:'P04/video1.mp4',name:'video1.mp4'}],'single').keys()],['P04']);
 assert.deepEqual([...participantFolders([{path:'audio.wav',name:'audio.wav'}],'single','P99').keys()],['P99']);
 assert.throws(()=>participantFolders([{path:'audio.wav',name:'audio.wav'}],'single'));
});
test('interviews and text do not silently join the task recording clock',()=>{
 assert.equal(suggestedRole('video1.mp4'),'primary');assert.equal(suggestedRole('post-task-interview.wav'),'reference');assert.equal(suggestedRole('think-aloud.txt'),'transcript');assert.equal(materialKind('final-design.PNG'),'image');
 const before=createSample('tasks'),next=assembleImport(before,[item(),item({id:'interview',fileKey:'ref',label:'interview.wav',path:'batch/P04/interview.wav',kind:'audio',role:'reference',duration:12,context:'independent'}),item({id:'script',fileKey:'script',label:'think-aloud.txt',kind:'text',role:'transcript',duration:0,text:'script'})],['json','config'],'Design task','Config');
 const session=next.sessions.find(s=>s.participantId==='P04')!;
 assert.equal(session.recordings.length,1);assert.equal(session.recordings[0].id,'import-video');assert.equal(next.materials!.length,3);assert.equal(next.participants.find(p=>p.id==='P04')!.tags!.length,2);assert.ok(isStudy(next));assert.equal(before.participants.length,3);
});
test('audio-only input becomes a valid task recording and existing participants gain sessions',()=>{
 const before=createSample('tasks');const next=assembleImport(before,[item({participantId:'P01',kind:'audio',label:'audio.wav'})],['json','config'],'Audio task','');
 assert.equal(next.participants.length,3);assert.equal(next.sessions.length,before.sessions.length+1);assert.equal(next.evidence.length,before.evidence.length);assert.equal(next.sessions.at(-1)!.recordings[0].kind,'audio');assert.ok(isStudy(next));
});
test('reference-only materials create no fabricated task timeline',()=>{
 const next=assembleImport(createSample('tasks'),[item({kind:'image',role:'reference',duration:0})],['config'],'','');
 assert.ok(next.participants.some(p=>p.id==='P04'));assert.equal(next.sessions.some(s=>s.participantId==='P04'),false);assert.ok(isStudy(next));
});
test('coding stores selected view IDs and media offsets; invalid target coverage is rejected',()=>{
 const recordings=[{id:'v1',label:'Screen',src:'',offset:0,duration:60},{id:'v2',label:'Context',src:'',offset:2,duration:62}];
 assert.deepEqual(codingTargets(recordings,['v2'],10,20),[{recordingId:'v2',start:12,end:22}]);
 assert.equal(codingTargets(recordings,['v1','v2'],10).length,2);assert.throws(()=>codingTargets(recordings,[],10));assert.throws(()=>codingTargets(recordings,['interview'],10));assert.throws(()=>codingTargets(recordings,['v1'],59,61));
 const s=upgradeMaterials(createSample('tasks'));s.evidence[0].recordingIds=['interview'];assert.equal(isStudy(s),false);
});
test('tag filtering and overlapping tag groups preserve unique counts within each group',()=>{
 const s=upgradeMaterials(createSample('tasks'));const rows=observationRows(s,{...filters,tag:'json'},'help','');assert.equal(rows.length,6);
 const groups=summarize(rows,'tag','event_count','observation');assert.equal(groups.find(g=>g.label==='json')!.n,6);assert.equal(groups.find(g=>g.label==='config')!.n,6);
 assert.deepEqual(parseTags('json, config, json; exploratory'),['json','config','exploratory']);
});
test('blank projects can be saved before the first participant import',()=>{
 const s=createSample('tasks');s.participants=[];s.sessions=[];s.observations=[];s.evidence=[];s.assignments=[];s.transcripts=[];s.datasets=[];s.materials=[];assert.ok(isStudy(s));
});

import {assignParticipantTags, matchesTags} from '../prototype/materials';
import {canPlaceRight, followsTaskClock, formatTimedText, materialCues, parseTimedText, patchMaterial, replaceMaterialCues, taskTranscriptMaterials} from '../prototype/materialContent';
import type {Material} from '../prototype/model';
test('AND tag matching and scoped reassignment preserve unrelated participants and coding',()=>{
 const s=upgradeMaterials(createSample('tasks'));s.participants[1].tags=['config'];
 assert.deepEqual(s.participants.filter(p=>matchesTags(p.tags,['json','config'])).map(p=>p.id),['P01']);
 const added=assignParticipantTags(s,['P01','P03'],['review','review'],'add');
 assert.deepEqual(added.participants[1],s.participants[1]);assert.equal(added.participants[0].tags!.filter(t=>t==='review').length,1);
 const removed=assignParticipantTags(added,['P01'],['config'],'remove');assert.deepEqual(removed.participants[0].tags,['json','review']);assert.deepEqual(removed.participants[2],added.participants[2]);
 const replaced=assignParticipantTags(added,['P01'],['visual'],'replace');assert.deepEqual(replaced.participants[0].tags,['visual']);assert.deepEqual(replaced.evidence,s.evidence);
 assert.deepEqual(assignParticipantTags(replaced,['P01'],[],'replace').participants[0].tags,[]);
 assert.throws(()=>assignParticipantTags(s,['unknown'],['json'],'add'));
});
test('SRT and VTT timestamps retain multiline content and do not fabricate alignment for plain text',()=>{
 const srt='1\n00:00:01,250 --> 00:00:04,500\nFirst line\nSecond line\n\n2\n00:00:05,000 --> 00:00:07,000\nNext';
 const cues=parseTimedText(srt);assert.equal(cues.length,2);assert.equal(cues[0].start,1.25);assert.equal(cues[0].text,'First line\nSecond line');
 assert.deepEqual(parseTimedText(formatTimedText(cues)).map(c=>[c.start,c.end,c.text]),cues.map(c=>[c.start,c.end,c.text]));
 assert.equal(parseTimedText('WEBVTT\n\n00:01.000 --> 00:03.000 align:start\nHello')[0].end,3);
 assert.equal(parseTimedText('ordinary think-aloud text').length,0);assert.equal(parseTimedText('00:66:00,000 --> 00:67:00,000\nInvalid').length,0);
});
test('material placement is independent of timed text behavior; interviews stay static',()=>{
 const m:Material={id:'text',participantId:'P01',sessionId:'P01-S1',label:'Think aloud',path:'script.srt',kind:'text',role:'transcript',src:'',context:'task',text:'1\n00:00:01,000 --> 00:00:05,000\nTask'};
 assert.equal(canPlaceRight(m),true);assert.equal(followsTaskClock(m,'P01-S1'),true);assert.equal(followsTaskClock({...m,textMode:'static'},'P01-S1'),false);assert.equal(followsTaskClock(m,'P01-S2'),false);
 assert.equal(followsTaskClock({...m,context:'independent',textMode:'timed'},'P01-S1'),false);
 assert.equal(canPlaceRight({...m,kind:'video'}),false);assert.equal(canPlaceRight({...m,kind:'audio',role:'primary'}),false);assert.equal(canPlaceRight({...m,kind:'image',role:'reference'}),true);
});
test('native transcript edits stay linked and material annotations survive project backup',()=>{
 const s=upgradeMaterials(createSample('tasks'));const m=taskTranscriptMaterials(s,'P01')[0];const cues=materialCues(s,m);assert.ok(cues.length);
 const edited=replaceMaterialCues(s,m,cues.map((c,i)=>i===0?{...c,text:'Revised transcript'}:c));assert.equal(edited.transcripts.find(t=>t.id===cues[0].id)!.text,'Revised transcript');
 assert.throws(()=>replaceMaterialCues(s,m,[{id:'bad',start:0,end:999,text:'bad'}]));
 const annotated=patchMaterial(edited,m,{annotations:[{id:'note-1',text:'Interpretation',quote:'Revised',start:cues[0].start,end:cues[0].end}]});
 const restored=JSON.parse(JSON.stringify(annotated));assert.ok(isStudy(restored));assert.equal(restored.materials!.find((x:Material)=>x.id===m.id)!.annotations![0].text,'Interpretation');
 restored.materials!.find((x:Material)=>x.id===m.id)!.annotations![0].end=-1;assert.equal(isStudy(restored),false);
});

test('participant intersections support zero, one, two, three and four required tags without requiring an exact tag count',()=>{
 const s=upgradeMaterials(createSample('tasks'));
 s.participants[0].tags=['json','config','reviewed','expert','extra'];s.participants[1].tags=['json','config'];s.participants[2].tags=['visual','config'];
 const selections=[[],['config'],['json','config'],['json','config','reviewed'],['json','config','reviewed','expert'],['json','visual']];
 const expected=[['P01','P02','P03'],['P01','P02','P03'],['P01','P02'],['P01'],['P01'],[]];
 selections.forEach((tags,i)=>{
  const people=s.participants.filter(p=>matchesTags(p.tags,tags)).map(p=>p.id);assert.deepEqual(people,expected[i]);
  const rows=observationRows(s,{...filters,tags},'help','');assert.deepEqual([...new Set(rows.map(r=>r.participant))],expected[i]);
 });
 assert.equal(observationRows(s,{...filters,tags:['json','config']},'help','').length,6);
 assert.equal(observationRows(s,{...filters,tags:['json','config','reviewed']},'help','').length,3);
});
test('saved analysis views preserve multi-tag intersections and legacy single-tag views remain valid',()=>{
 const s=upgradeMaterials(createSample('tasks'));
 const view={id:'view-tags',name:'json config',group:'condition',metric:'event_count',participant:'',task:'',condition:'',weighting:'observation',codeId:'all',datasetId:'',spec:'{}',query:'SELECT * FROM observations',tags:['json','config']};
 s.views.push(view);const restored=JSON.parse(JSON.stringify(s));assert.ok(isStudy(restored));assert.deepEqual(restored.views[0].tags,['json','config']);
 s.views=[{...view,tags:undefined,tag:'json'}];assert.ok(isStudy(s));assert.equal(observationRows(s,{...filters,tag:s.views[0].tag},'all','').length,6);
});

import {isRecordingTranscript, matchedTranscriptRecording, recordingTranscriptMaterial, validateRecordingCues} from '../prototype/recordingTranscripts';
test('sidecar filenames uniquely match a recording, never an interview or an ambiguous basename',()=>{
 const sources=[{id:'screen',path:'P04/video1.mp4',label:'Screen'},{id:'room',path:'P04/video2.mp4',label:'Room'}];
 assert.equal(matchedTranscriptRecording('P04/video1.srt',sources),'screen');assert.equal(matchedTranscriptRecording('P04/transcripts/video2.transcript.vtt',sources),'room');
 assert.equal(matchedTranscriptRecording('P04/interview.srt',sources),undefined);assert.equal(matchedTranscriptRecording('P04/video1.txt',sources),undefined);
 assert.equal(matchedTranscriptRecording('video1.srt',[...sources,{id:'other',path:'other/video1.mp4',label:'Other'}]),undefined);
});
test('folder imports bind named sidecars while interviews and final designs stay supplementary',()=>{
 const s=createSample('tasks');const text='1\n00:00:04,000 --> 00:00:10,000\nThink aloud';
 const result=assembleImport(s,[item(),item({id:'sidecar',path:'batch/P04/video1.srt',label:'video1.srt',kind:'text',role:'transcript',duration:0,text}),item({id:'interview-text',path:'batch/P04/interview.srt',label:'interview.srt',kind:'text',role:'transcript',context:'independent',duration:0,text}),item({id:'design',kind:'image',role:'reference',duration:0})],[],'Task','');
 const paired=result.materials!.find(m=>m.id==='sidecar')!;assert.equal(paired.recordingId,'import-video');assert.equal(isRecordingTranscript(paired),true);
 assert.equal(isRecordingTranscript(result.materials!.find(m=>m.id==='interview-text')!),false);assert.ok(isStudy(result));
});
test('late transcript import binds to an existing participant recording without fabricating another session',()=>{
 const s=createSample('tasks'),source=s.sessions[0].recordings[0];
 const result=assembleImport(s,[item({id:'late-text',participantId:'P01',recordingId:source.id,path:'video.srt',kind:'text',role:'transcript',duration:0,text:'1\n00:00:03,000 --> 00:00:06,000\nLater transcript'})],[],'','');
 assert.equal(result.sessions.length,s.sessions.length);assert.equal(result.materials!.at(-1)!.sessionId,s.sessions[0].id);assert.ok(isStudy(result));
 assert.throws(()=>assembleImport(s,[item({participantId:'P03',recordingId:source.id,kind:'text',role:'transcript',text:'bad'})],[],'',''));
});
test('recording transcripts use source timestamps, keep camera offsets, and remain separate per recording',()=>{
 const s=createSample('tasks'),session=s.sessions[0],r=session.recordings[1];r.duration=100;
 const m=recordingTranscriptMaterial(s,r.id,'context.srt','1\n00:00:04,000 --> 00:00:10,000\nContext speech','uploaded');
 s.materials=[m];const cues=materialCues(s,m);assert.equal(cues[0].start,2);assert.equal(cues[0].end,8);
 const edited=replaceMaterialCues(s,m,[{...cues[0],text:'Edited context speech'}]);assert.equal(parseTimedText(edited.materials![0].text!)[0].start,4);
 assert.ok(isStudy(edited));assert.equal(edited.materials![0].recordingId,r.id);assert.equal(s.transcripts[0].text,edited.transcripts[0].text);
 assert.throws(()=>validateRecordingCues([{id:'bad',start:99,end:101,text:'Bad'}],100));
 const ai=recordingTranscriptMaterial(s,session.recordings[0].id,'ai.srt','1\n00:00:01,000 --> 00:00:02,000\nAI text','ai');assert.equal(ai.transcriptOrigin,'ai');
});

import {colorStudy} from '../prototype/colorStudy';
import {parsePalette, paletteMetrics, toggleLink, removeEvidence, measures, taskDuration, taskIdsByClipCode, matchingOutcomeClips, clipCodeRunCounts} from '../prototype/outcomes';
test('outcome duration uses the whole task range and stays separate from optional card metrics',()=>{
 const s=createSample('tasks');
 s.datasets=[];
 const o={...s.observations[0],outcome:undefined,start:10,end:177.43};
 assert.deepEqual(measures(s,o),{});
 assert.deepEqual(taskDuration(o),{label:'2m 47s',description:'Task duration · 167.43 s'});
 assert.equal(taskDuration({start:0,end:3599.9})?.label,'1h');
 assert.equal(taskDuration({start:0,end:0.4})?.label,'<1s');
 assert.equal(taskDuration({start:4,end:4}),undefined);
 assert.equal(taskDuration({start:5,end:4}),undefined);
});
test('outcome measures use imported data without inferring palette scores',()=>{
 const s=createSample('tasks');
 const o={...s.observations[0],outcome:{colors:['#000000','#FFFFFF'],note:'',evidenceIds:[]}};
 s.datasets=[];
 assert.deepEqual(measures(s,o),{});
 s.datasets=[{id:'results',name:'Results',grain:'observation',key:'task_id',importedAt:'',rows:[{task_id:o.id,score:0}]}];
 assert.deepEqual(measures(s,o),{'Results · score':0});
 assert.deepEqual(measures(s,{...o,outcome:undefined}),{'Results · score':0});
});
test('clip code matches exact task runs once, including clips without outcome links',()=>{
 const s=createSample('tasks');
 const [a,b]=s.observations;
 a.outcome=undefined;
 s.evidence=[{id:'a1',observationId:a.id,start:0,memo:''},{id:'a2',observationId:a.id,start:1,end:3,memo:''},{id:'b',observationId:b.id,start:0,memo:''}];
 s.assignments=s.evidence.map(e=>({...s.assignments[0],id:e.id,evidenceId:e.id,codeId:e.id==='b'?'reflect':'help'}));
 const result=taskIdsByClipCode(s);
 assert.deepEqual([...result.get('help')!],[a.id]);
 assert.deepEqual([...result.get('reflect')!],[b.id]);
 assert.equal(result.has('strategy'),false);
});

test('clip code union, same run and same clip keep exact evidence and never combine repeated runs',()=>{
 const s=createSample('tasks');
 const [a,b,c,d]=s.observations;
 s.observations=[a,{...a,id:b.id},c,d];
 const clips=[['a1',a.id],['a2',a.id],['a3',a.id],['b1',b.id],['c1',c.id],['d1',d.id]];
 s.evidence=clips.map(([id,observationId])=>({id,observationId,start:0,end:3,memo:''}));
 s.assignments=[['a1','explore'],['a2','evaluate'],['a3','other'],['b1','evaluate'],['c1','explore'],['c1','evaluate'],['c1','evaluate'],['d1','explore']]
   .map(([evidenceId,codeId],i)=>({...s.assignments[0],id:String(i),evidenceId,codeId}));
 const ids=['explore','evaluate'];
 assert.equal(matchingOutcomeClips(s,[],'any'),undefined);
 const any=matchingOutcomeClips(s,ids,'any')!,all=matchingOutcomeClips(s,ids,'all')!,same=matchingOutcomeClips(s,ids,'same')!;
 assert.deepEqual([...any.keys()],[a.id,b.id,c.id,d.id]);
 assert.deepEqual([...all.keys()],[a.id,c.id]);
 assert.deepEqual([...all.get(a.id)!],['a1','a2']);
 assert.deepEqual([...same],[[c.id,new Set(['c1'])]]);
 assert.equal(clipCodeRunCounts(s,[a,b,c],'any',any).get('evaluate'),3);
 assert.equal(clipCodeRunCounts(s,[a,b,c],'all',all).get('evaluate'),2);
 assert.equal(clipCodeRunCounts(s,[a,b,c],'same',same).get('evaluate'),1);
 assert.equal(clipCodeRunCounts(s,[a,b],'same',same).size,0);
 assert.equal(matchingOutcomeClips(s,['absent','explore'],'same')!.size,0);
});
test('conflicting participants, conditions, tags and codes suggest only effective resets',()=>{
 const study=createSample('tasks');
 study.observations=study.observations.map(o=>({...o,condition:'Group '+o.participantId}));
 const scope={participantIds:['P01','P02'],conditionNames:['Group P03'],taskNames:[]};
 const conflict=filterFeedback(study,scope,[]);
 assert.equal(conflict.empty,true);
 assert.deepEqual(conflict.recover.sort(),['conditions','participants']);
 assert.deepEqual(conflict.excluded,['P01','P02']);
 const partial=filterFeedback(study,{...scope,conditionNames:['Group P02']},[]);
 assert.equal(partial.empty,false);
 assert.deepEqual(partial.excluded,['P01']);
 assert.deepEqual(partial.recover,[]);
 const people={...scope,conditionNames:[]};
 assert.deepEqual(filterFeedback(study,people,[],new Map()).recover,['codes']);
 assert.deepEqual(filterFeedback(study,people,['unknown']).recover,['tags']);
 assert.deepEqual(filterFeedback(study,scope,['unknown']).recover,[]);
 assert.deepEqual(filterFeedback(study,{...people,taskNames:['missing']},[]).recover,['tasks']);
});
test('a saved submission cannot reference a different trial or a deleted clip',()=>{
  const study=colorStudy(), o=study.observations[0], other=study.observations[1];
  assert.ok(isStudy(JSON.parse(JSON.stringify(study))));
  const id=o.outcome!.evidenceIds[0];
  assert.throws(()=>toggleLink(study,other.id,id));
  const removed=removeEvidence(study,id);
  assert.ok(isStudy(removed));
  assert.ok(!removed.observations[0].outcome!.evidenceIds.includes(id));
  other.outcome!.evidenceIds.push(id);
  assert.equal(isStudy(study),false);
});

test('multi-codebook coverage is independent, and union across codebooks does not inflate duration',()=>{
  const study=colorStudy();
  const first=(stream:string)=>observationRows(study,{...filters,stream},'all','')[0];
  assert.equal(first('Behavior').duration_seconds,15);
  assert.equal(first('Tool interaction').duration_seconds,10);
  assert.equal(first('Reasoning').duration_seconds,10);
  assert.equal(first('Response').event_count,1);
  assert.equal(first('Response').duration_seconds,0);
  assert.equal(first('').duration_seconds,15);
  assert.equal(first('').event_count,1);
  assert.equal(first('').palette,study.observations[0].outcome!.colors.join(' '));
});

test('color metrics use the submitted HEX values and missing values stay missing',()=>{
  assert.deepEqual(parsePalette('ff0000, #00ff00\n0000ff'),['#FF0000','#00FF00','#0000FF']);
  assert.throws(()=>parsePalette('#ff00fg'));
  assert.deepEqual(paletteMetrics([]),{});
  assert.deepEqual(paletteMetrics(['#000000']),{'Min contrast':21});
  assert.deepEqual(paletteMetrics(['#000000','#FFFFFF']),{'Min contrast':1,'Min RGB gap':441.7});
});

test('repeated imports attach the palette and image to the correct task without mixing cases',()=>{
  const batch=(id:string,text:string)=>[item({id}),item({id:id+'-colors',kind:'text',role:'transcript',label:'palette.txt',text,path:'palette.txt',context:'independent'}),
    item({id:id+'-image',kind:'image',role:'reference',label:'final.png',context:'independent'})];
  const s=assembleImport(createSample('tasks'),batch('a','#112233 #FFFFFF'),[],'Theme','Tool A');
  const next=assembleImport(s,batch('b','#334455 #FFFFFF'),[],'Freestyle','Tool A');
  assert.equal(next.observations.at(-2)?.outcome?.colors[0],'#112233');
  assert.equal(next.observations.at(-1)?.outcome?.materialId,'b-image');
  assert.ok(isStudy(next));
});


import {assignTemplate, Batch, blockKey, checks, commitBatch, parseSequences, remapBlock, resolve, Source, splitPath, splitReady} from '../prototype/assignment';
function mixedBatch(): Batch {
 const tasks=['Freestyle','Contrast','Theme'];
 const sources:Source[]=[];
 for(const participant of ['A','B']) {
   for(const [i,t] of tasks.entries()){
     const label='take'+(i+1)+'.mp4';
     sources.push({participant,condition:'Blue',relative:label,path:participant+'/'+label,taskFolder:'',label,id:participant+i,kind:'video',duration:6,purpose:'recording',target:'order:'+(i+1)});
     sources.push({participant,condition:'Blue',relative:t+'.json',path:participant+'/'+t+'.json',taskFolder:'',label:t+'.json',id:participant+t,kind:'text',duration:0,purpose:'outcome',text:'{}',target:'task:'+t});
   }
 }
 return {sources,tasks,sequences:{},condition:'',label:'test'};
}
test('explicit directory layouts preserve person identity and task boundaries',()=>{
 assert.deepEqual(splitPath('Set/Blue/007/Y/final.png','groupedTask'),splitPath('Set/007/Blue/Y/final.png','full'));
 assert.equal(splitPath('Set/007/Blue/Y/final.png','full').participant,'007');
 assert.equal(splitPath('Set/007/interview.md','full').taskFolder,'');
 assert.equal(splitPath('Set/007/interview.md','full').relative,'interview.md');
 assert.equal(splitPath('Set/007/Condition/recording.mp4','nested').condition,'Condition');
 assert.throws(()=>splitPath('Set/007/interview.md','group'));
});
test('order-based files follow actual sequence, named outcomes stay with tasks',()=>{
 const b=mixedBatch();b.sequences=parseSequences('A,F,C,T\nB,T,C,F',b);
 const next=commitBatch(createSample('tasks'),b);
 const trial=next.observations.find(o=>o.participantId==='B'&&o.task==='Theme')!;
 assert.equal(trial.order,1);assert.equal(trial.outcome?.materialId,'BTheme');
 assert.equal(next.sessions.find(s=>s.id===trial.sessionId)!.recordings[0].id,'B0');
 assert.ok(isStudy(JSON.parse(JSON.stringify(next))));
 assert.throws(()=>parseSequences('A,F,F,T',b));assert.throws(()=>parseSequences('Z,F,C,T',b));
});
test('missing orders hold only the incomplete block and never borrow other files',()=>{
 const b=mixedBatch();b.sequences=parseSequences('A,F,C,T',b);
 assert.equal(checks(b).pending.size,3);
 const {ready,remaining}=splitReady(b);
 assert.equal(ready.sources.length,6);assert.equal(remaining.sources.length,6);
 assert.equal(resolve(remaining.sources[0],b),'');
 assert.throws(()=>commitBatch(createSample('tasks'),b));
});
test('path template fills exact unassigned slots only, preserving missing positions',()=>{
 const b=mixedBatch();b.sources=b.sources.filter(f=>f.id!=='B1');
 for(const s of b.sources)if(s.participant==='B'&&s.purpose==='recording'){s.purpose='pending';s.target=''}
 const result=assignTemplate(b,blockKey(b.sources[0]));assert.equal(result.count,2);
 assert.equal(result.sources.find(f=>f.id==='B2')?.target,'order:3');
 assert.equal(result.sources.find(f=>f.id==='BTheme')?.target,'task:Theme');
});
test('reused group-local IDs can be separated, and a repeated source is blocked',()=>{
 const b=mixedBatch();b.sequences=parseSequences('A,F,T,C',b);
 const adjusted=remapBlock(b,b.sources[0],'Blue-01');
 assert.equal(resolve(adjusted.sources[0],adjusted),'Freestyle');
 assert.throws(()=>remapBlock(b,b.sources[0],'B'));
 b.sources.push({...b.sources[1],id:'duplicated'});
 assert.equal(checks(b).errors.size,2);
});
test('no media is required for comparison and elapsed time stays missing',()=>{
 const b=mixedBatch();b.sources=b.sources.filter(f=>f.purpose==='outcome');
 const next=commitBatch(createSample('tasks'),b);
 assert.ok(isStudy(JSON.parse(JSON.stringify(next))));
 const rows=observationRows(next,{...filters,participant:'A'},'all','');
 assert.equal(rows.length,3);assert.ok(rows.every(r=>r.observed_seconds===null&&r.event_count===null));
 const repeated=commitBatch(next,{...b,sources:b.sources.map(f=>({...f,id:f.id+'repeat'}))});
 assert.equal(repeated.observations.at(-1)?.trial,2);
});

import {setInterviewOutcome,addWorkspaceNote,replaceRecording, replaceText, saveOutcome, outcomesFor} from '../prototype/workspaceData';
test('participant outcome follows the person, camera outcomes stay inside a task',()=>{
 let s=upgradeMaterials(createSample('tasks'));const o=s.observations[0],r=s.sessions[0].recordings[0];
 const result={colors:['#123456'],note:'final',evidenceIds:[]};
 s=saveOutcome(s,o,'participant',result);s=saveOutcome(s,o,r.id,result);
 assert.equal(outcomesFor(s,s.observations[0]).filter(x=>x.value).length,2);
 assert.equal(outcomesFor(s,s.observations[1]).filter(x=>x.value).length,1);
 assert.equal(outcomesFor(s,s.observations[3]).filter(x=>x.value).length,0);
 assert.ok(isStudy(JSON.parse(JSON.stringify(s))));
});
test('replacing a single recording retains evidence, scripts, task outcomes and timed notes for source review',()=>{
 let s=colorStudy();const o=s.observations[0],r=s.sessions[0].recordings[0];
 s=addWorkspaceNote(s,o,'participant memo');s=addWorkspaceNote(s,o,'watch here',[r.id],2,4);
 assert.throws(()=>addWorkspaceNote(s,o,'bad',['other'],2));
 s=saveOutcome(s,o,'participant',{colors:[],note:'keep',evidenceIds:[]});
 assert.throws(()=>replaceRecording(s,r.id,'short','short.mp4',16,'video'),/shorter/);
 const {next}=replaceRecording(s,r.id,'new','v2.mp4',s.sessions[0].duration,'video');
 assert.equal(next.observations[0].end,o.end);assert.deepEqual(next.observations[0].outcome,o.outcome);
 assert.equal(next.evidence.length,s.evidence.length);assert.deepEqual(next.assignments,s.assignments);
 assert.deepEqual(next.transcripts,s.transcripts);assert.equal(next.participants[0].sharedOutcome?.note,'keep');
 assert.deepEqual(next.workspaceNotes?.map(n=>n.text),['participant memo','watch here']);
 assert.ok(next.evidence.find(e=>e.observationId===o.id)?.sourceAnchors?.some(a=>a.review==='required'));
 assert.equal(s.workspaceNotes?.length,2);assert.ok(isStudy(next));
});
test('replacing one camera preserves both source bindings and flags only changed recording references',()=>{
 let s=upgradeMaterials(createSample('tasks'));const o=s.observations[0],[r,a]=s.sessions[0].recordings;
 const result={colors:['#111111'],note:'ok',evidenceIds:[]};
 for(const key of ['trial',r.id,a.id])s=saveOutcome(s,o,key,result);
 s=addWorkspaceNote(s,o,'two cameras',[r.id,a.id],5);s=addWorkspaceNote(s,o,'one camera',[r.id],6);
 const {next}=replaceRecording(s,r.id,'v2','v2.mp4',96,'video');
 assert.equal(next.workspaceNotes?.length,2);assert.deepEqual(next.workspaceNotes?.[0].recordingIds,[r.id,a.id]);
 assert.deepEqual(next.evidence[0].recordingIds,s.evidence[0].recordingIds);
 const anchors=next.evidence[0].sourceAnchors!;assert.equal(anchors.filter(x=>x.review).length,1);
 assert.ok(next.observations[0].cameraOutcomes?.[a.id]);assert.ok(next.observations[0].cameraOutcomes?.[r.id]);
 assert.ok(next.observations[0].outcome);assert.equal(next.observations[1].reviewed,false);assert.equal(next.observations[2].reviewed,true);assert.ok(isStudy(next));
});
test('script replacement preserves text codes and video coding while marking the former source for review',()=>{
 const s=colorStudy();const m=taskTranscriptMaterials(s,'P01')[0];
 const coded=patchMaterial(s,m,{annotations:[{id:'a1',codeId:s.codes[0].id,codeVersion:1,quote:'Start',text:''}]});
 const next=replaceText(coded,m,'new.txt','Updated'),note=next.materials?.find(x=>x.id===m.id)?.annotations?.[0];
 assert.equal(note?.id,'a1');assert.equal(note?.quote,'Start');assert.equal(note?.anchor?.review,'required');
 assert.deepEqual(next.evidence.map(({sourceAnchors,...e})=>e),s.evidence);assert.deepEqual(next.assignments,s.assignments);
 assert.equal(next.transcripts.some(t=>t.recordingId===m.recordingId),false);assert.throws(()=>replaceText(coded,m,'bad.srt','No timestamps'));assert.ok(isStudy(next));
});
test('one batch supports a primary recording, extra angle, interview and shared outcome',()=>{
 const b=mixedBatch();b.sources=b.sources.slice(0,2);const [video,text]=b.sources;
 b.sources.push({...video,id:'camera-2',purpose:'camera'}, {...text,id:'shared',purpose:'shared'}, {...text,id:'interview',purpose:'interview'});
 b.sequences=parseSequences('A,F,C,T',b);
 const s=commitBatch(createSample('tasks'),b);
 assert.equal(s.sessions.at(-1)?.recordings.length,2);
 assert.equal(s.participants.at(-1)?.sharedOutcome?.materialId,'shared');
 assert.ok(s.materials?.find(m=>m.id==='interview')?.interview);
 assert.ok(isStudy(s));
});

test('an interview can appear beside the submission without duplicating annotations',()=>{
 let s=upgradeMaterials(createSample('tasks'));
 const o=s.observations[0];
 const id=o.participantId+'-interview-text';
 const interview=s.materials!.find(m=>m.id===id)!;
 interview.annotations=[{id:'excerpt',text:'Keep this note'}];
 const original=s.observations[0].outcome;
 s=setInterviewOutcome(s,id,true);
 const displayed=(s:Study,i:number)=>outcomesFor(s,s.observations[i]).filter(r=>r.value?.materialId===id).length;
 assert.equal(displayed(s,0),1);
 assert.equal(displayed(s,1),1);
 assert.equal(displayed(s,3),0);
 assert.ok(isStudy(JSON.parse(JSON.stringify(s))));
 s=setInterviewOutcome(s,id,false);
 assert.equal(displayed(s,0),0);
 assert.deepEqual(s.observations[0].outcome,original);
 assert.deepEqual(s.materials!.find(m=>m.id===id)?.annotations,interview.annotations);
 assert.throws(()=>setInterviewOutcome(s,'missing',true));
});
test('batch interview outcomes coexist with a different shared participant submission',()=>{
 const b=mixedBatch();b.sources=b.sources.slice(0,2);const text=b.sources[1];
 b.sources.push({...text,id:'shared',purpose:'shared'}, {...text,id:'post',purpose:'interview-outcome'});
 b.sequences=parseSequences('A,F,C,T',b);
 const s=commitBatch(createSample('tasks'),b);
 const ids=outcomesFor(s,s.observations.at(-1)!).map(r=>r.value?.materialId);
 assert.ok(ids.includes('post')&&ids.includes('shared'));
 assert.ok(isStudy(s));
});

test('general projects start with only a name and can be restored before coding',()=>{
 const s=newStudy('  Research pilot  ');
 assert.equal(s.title,'Research pilot');
 assert.equal(s.template,undefined);
 for(const list of [s.participants,s.observations,s.sessions,s.codes,s.views,s.materials])assert.deepEqual(list,[]);
 assert.ok(isStudy(JSON.parse(JSON.stringify(s))));
 assert.throws(()=>newStudy('   '));
 assert.notEqual(s.id,newStudy(s.title).id);
});
test('a blank project accepts task order, outcomes and repeated sessions without predefined codes',()=>{
 const b=mixedBatch();b.sequences=parseSequences('A,F,C,T\nB,T,C,F',b);
 const s=commitBatch(newStudy('Research'),b);
 assert.equal(s.observations.length,6);
 assert.equal(s.participants.length,2);
 assert.equal(s.codes.length,0);
 const more={...b,sources:b.sources.map(f=>({...f,id:'next-'+f.id}))};
 const second=commitBatch(s,more);
 assert.equal(second.participants.length,2);
 assert.equal(second.sessions.length,12);
 assert.equal(second.observations.at(-1)?.trial,2);
 assert.equal(second.observations.find(o=>o.participantId==='B'&&o.task==='Theme')?.order,1);
 assert.ok(isStudy(JSON.parse(JSON.stringify(second))));
});

import {applyProposals,patternKey,propose,saveRules} from '../prototype/matching';
import {conditionTitle} from '../prototype/model';
function pathExample(participant:string,condition:string,task='contrast'):Source{
 const relative='event_'+participant+'_stream.json';
 return {id:condition+'-'+participant+'-'+task,participant,condition,taskFolder:task,
   path:[condition,participant,task,relative].join('/'),relative,label:relative,kind:'text',
   purpose:'outcome',duration:0,target:'task:'+task,suggested:true};
}
function folderStudy(sources:Source[]):Batch{
 return {axis:'Tool',label:'Tool / Participant / Task',sources,condition:'',sequences:{},tasks:['contrast','free']};
}
test('copy a corrected JSON assignment only inside the selected tool and task',()=>{
 const base=pathExample('P01','A'),match=pathExample('P02','A'),other=pathExample('P03','B');
 const b=folderStudy([base,match,other,pathExample('P02','A','free')]);
 base.purpose='task-reference';
 const {changes}=propose(b,base,true,'contrast');
 assert.equal(changes.length,1);assert.equal(changes[0].file,match);
 assert.equal(changes[0].protected,false);
 assert.equal(propose(b,base,false,'contrast').changes.length,2);
 const result=applyProposals(b,changes,new Set([match.id]));
 assert.equal(match.purpose,'outcome');
 assert.equal(result.sources[1].purpose,'task-reference');
 assert.equal(result.sources[2].purpose,'outcome');
 assert.equal(result.sources[3].purpose,'outcome');
 const imported=commitBatch(newStudy('Files'),result);
 assert.equal(conditionTitle(imported),'Tool');
 const log=imported.materials!.find(m=>m.id===match.id)!;
 assert.ok(log.taskReference&&log.sessionId===imported.observations[1].sessionId);
 assert.equal(imported.participants[0].group,'Ungrouped');
});
test('ID substitution protects embedded digits, manual edits, old drafts and ambiguous matches',()=>{
 const base=pathExample('P01','A'),other=pathExample('P02','A');
 base.purpose='task-reference';other.suggested=false;
 const b=folderStudy([base,other]);
 assert.equal(propose(b,base,true,'').changes[0].protected,true);
 delete other.suggested;
 assert.equal(propose(b,base,true,'').changes[0].protected,true);
 assert.notEqual(patternKey(base),patternKey({...other,relative:'event_P020_stream.json'}));
 assert.notEqual(patternKey(base),patternKey({...other,taskFolder:'free'}));
 const rules=saveRules([base]);
 assert.equal(propose(folderStudy([other]),other,true,'',rules).changes.length,1);
 b.sources.push({...other,id:'duplicate'});
 assert.equal(propose(b,base,true,'').changes.length,0);
});
test('participant group belongs to the person and remains separate from conditions',()=>{
 const first=pathExample('P01','Novice'),other=pathExample('P01','Expert');
 const b=folderStudy([first]);b.axis='Group';b.condition='Editor';
 const s=commitBatch(newStudy('Groups'),b);
 assert.equal(s.participants[0].group,'Novice');assert.equal(s.observations[0].condition,'Editor');
 assert.equal(observationRows(s,filters,'all','')[0].group,'Novice');
 assert.throws(()=>commitBatch(s,{...b,sources:[other]}));
 assert.equal(checks({...b,sources:[first,other]}).errors.size,2);
 const repeated=commitBatch(newStudy('Two interfaces'),{...b,sources:[first,other],axis:'Custom',customLabel:'Interface'});
 assert.equal(repeated.participants.length,1);
 assert.deepEqual(repeated.observations.map(o=>o.condition),['Novice','Expert']);
 assert.equal(conditionTitle(repeated),'Interface');
 assert.ok(isStudy(JSON.parse(JSON.stringify(repeated))));
});
test('the preview preserves execution order and reports conflicts by task',()=>{
 const b=mixedBatch();b.sequences=parseSequences('A,F,C,T\nB,T,C,F',b);
 const file=b.sources.find(f=>f.id==='B0')!;file.purpose='pending';file.target='';
 const {changes}=propose(b,b.sources[0],true,'');
 const next=applyProposals(b,changes,new Set([file.id]));
 assert.equal(resolve(next.sources.find(f=>f.id===file.id)!,next),'Theme');
 next.sources.push({...next.sources[1],id:'extra',relative:'more.json'});
 assert.match(checks(next).errors.get('extra')!,/Freestyle.*2 copies of the same file/);
});

import {Scope,placement,toSlot,appliesTo} from '../prototype/scopes';
import {parseOnlineRow,createBatch} from '../prototype/importRows';
import {sharedOutcomes} from '../prototype/workspaceData';
import {commitSession} from '../prototype/sessionImport';
function scopeFile(id:string,scope:Scope,condition='',task='',participant='P01'):Source{
  return {id,participant,condition,taskFolder:task,relative:id+'.txt',label:id+'.txt',path:participant+'/'+id+'.txt',
    text:'Text '+id,kind:'text',duration:0,...toSlot({scope,materialRole:'interview',asOutcome:true},'task:'+task)};
}
test('participant, condition and task interviews remain distinct across three tasks and two tools',()=>{
  const b=createBatch([scopeFile('debrief','participant'),scopeFile('exitA','condition','A'),scopeFile('exitB','condition','B'),
    scopeFile('a1','task','A','Theme'),scopeFile('a2','task','A','Contrast'),scopeFile('b1','task','B','Theme'),
    scopeFile('other','participant','','','P02')],'Scoped study');
  const s=commitBatch(newStudy('Scoped study'),b);
  assert.equal(s.sessions.length,3);
  const ids=(i:number)=>outcomesFor(s,s.observations[i]).flatMap(r=>r.value?.materialId??[]);
  assert.deepEqual(ids(0),['debrief','exitA','a1']);
  assert.deepEqual(ids(1),['debrief','exitA','a2']);
  assert.deepEqual(ids(2),['debrief','exitB','b1']);
  assert.equal(sharedOutcomes(s,s.observations.map(o=>o.participantId)).length,3);
  assert.deepEqual(sharedOutcomes(s,['P01','P01'],new Map([['P01',new Set(['B'])]])).map(x=>x.row.value?.materialId),['debrief','exitB']);
  assert.equal(appliesTo(s.materials!.find(m=>m.id==='exitA')!,s.observations[2]),false);
  assert.ok(isStudy(JSON.parse(JSON.stringify(s))));
  const toggled=setInterviewOutcome(setInterviewOutcome(s,'exitA',false),'exitA',true);
  assert.equal(outcomesFor(toggled,s.observations[2]).some(x=>x.value?.materialId==='exitA'),false);
});
test('participant interviews work without observations and numeric condition labels keep their own scope',()=>{
  const s=commitBatch(newStudy('Interviews'),createBatch([scopeFile('debrief','participant'),scopeFile('exit','condition','1')],'No video'));
  assert.equal(s.observations.length,0);
  assert.equal(sharedOutcomes(s,['P01']).length,2);
  assert.equal(sharedOutcomes(setInterviewOutcome(s,'debrief',false),['P01']).length,1);
  assert.equal(checks(createBatch([scopeFile('empty','condition')],'missing')).errors.size,1);
});
test('online rows accept independent scope, role, outcome and an optional recording, including six-column legacy input',()=>{
  const parse=(...fields:string[])=>parseOnlineRow(fields.join('\t'));
  const url='https://example.org/file';
  const general=parse('P01','','','Participant','Interview','YES','exit.txt',url);
  assert.equal(general.slot.target,'');
  assert.deepEqual(placement(general.slot),{scope:'participant',materialRole:'interview',asOutcome:true,recordingTarget:undefined});
  assert.equal(placement(parse('P01','A','Theme','task','interview','no','exit.txt',url).slot).asOutcome,false);
  assert.equal(placement(parse('P01','A','Theme','recording','log','yes','log.json',url,'top.mp4').slot).recordingTarget,'top.mp4');
  assert.equal(placement(parse('P01','','','interview-outcome','exit.txt',url).slot).scope,'participant');
  assert.throws(()=>parse('P01','','','unknown','interview','yes','exit.txt',url));
  assert.throws(()=>parse('P01','','','participant','interview','maybe','exit.txt',url));
});
test('recording scope requires a unique view, stays independent of timed text and retains its references on replacement',()=>{
  const video={...scopeFile('main','task','A','Theme'),kind:'video' as const,duration:60,relative:'main.mp4',
    ...toSlot({scope:'task',materialRole:'recording',asOutcome:false},'task:Theme')};
  const camera={...video,id:'second',relative:'top.mp4',...toSlot({scope:'task',materialRole:'camera',asOutcome:false},'task:Theme')};
  const script=scopeFile('script','recording','A','Theme');
  const b=createBatch([scopeFile('general','participant'),video,camera,script],'Two cameras');
  assert.ok(checks(b).errors.has('script'));
  script.recordingTarget='top.mp4';
  const s=commitBatch(newStudy('Multi-view'),b);
  const m=s.materials!.find(m=>m.id==='script')!;
  assert.equal(m.scopeRecordingId,'second');assert.equal(isRecordingTranscript(m),false);
  const other=replaceRecording(s,'main','new-file','other.mp4',60,'video').next;
  assert.equal(other.materials!.some(x=>x.id==='script'),true);
  const next=replaceRecording(s,'second','new-file','new.mp4',60,'video').next;
  assert.equal(next.materials!.some(x=>x.id==='script'),true);
  assert.equal(next.materials!.find(x=>x.id==='script')!.recordingAnchor?.review,'required');
  assert.equal(next.materials!.some(x=>x.id==='general'),true);
  const invalid=structuredClone(s);invalid.materials!.find(x=>x.id==='script')!.scopeRecordingId='missing';
  assert.equal(isStudy(invalid),false);
});
test('shared matching rules carry scope, role and outcome flag but resolve the destination tool',()=>{
  const a=scopeFile('exit','condition','A'),b={...scopeFile('exit','participant','','','P02'),condition:'B',id:'other',suggested:true};
  const batch=createBatch([a,b],'Copy');
  const {changes}=propose(batch,a,false,'');
  assert.equal(changes.length,1);
  const next=commitBatch(newStudy('Matched'),applyProposals(batch,changes,new Set(['other'])));
  assert.equal(next.materials!.find(x=>x.id==='other')!.scopeCondition,'B');
  assert.equal(sharedOutcomes(next,['P02'])[0].row.scope,'condition');
});
test('condition edits affect only matching trials of the same participant and preserve the separate shared interview',()=>{
  const b=createBatch([scopeFile('general','participant'),scopeFile('a','task','A','Theme'),scopeFile('b','task','A','Contrast'),scopeFile('c','task','B','Theme')],'Edit');
  const s=commitBatch(newStudy('Conditions'),b);
  const edited=saveOutcome(s,s.observations[0],'condition',{note:'A only',colors:[],evidenceIds:[]});
  assert.ok(isStudy(edited));
  assert.deepEqual(edited.observations.map(o=>outcomesFor(edited,o).some(r=>r.value?.note==='A only')),[true,true,false]);
  assert.equal(sharedOutcomes(edited,['P01']).length,2);
  assert.equal(sharedOutcomes(saveOutcome(edited,edited.observations[1],'condition'),['P01']).length,1);
});
test('single-session import supports interview-only and later recording-scoped uploads without extra trials',()=>{
  const script=item({kind:'text',duration:0,text:'Exit',id:'exit',role:'transcript',path:'exit.txt',label:'exit.txt'});
  const s=commitSession(newStudy('Single'),[{...script,assignment:{scope:'participant',materialRole:'interview',asOutcome:true}}],[],'','');
  assert.equal(s.observations.length,0);
  const withVideo=commitSession(s,[{...item(),assignment:{scope:'task',materialRole:'recording',asOutcome:false}}],[],'Theme','A');
  const joined=commitSession(withVideo,[{...script,id:'extra',assignment:{scope:'recording',recordingTarget:'import-video',materialRole:'interview',asOutcome:true}}],[],'','');
  assert.equal(joined.observations.length,1);
  assert.equal(outcomesFor(joined,joined.observations[0]).filter(r=>r.value).length,2);
  assert.ok(isStudy(joined));
});
test('one trial keeps three named JSON submissions, a hidden file and one participant interview',()=>{
  const make=(name:string,show=true):Source=>({...pathExample('P01','A'),id:name,path:'P01/contrast/'+name+'.json',
    relative:name+'.json',label:name+'.json',text:JSON.stringify({name}),
    ...toSlot({scope:'task',materialRole:'submission',asOutcome:show,submissionName:name},'task:contrast')});
  const b=folderStudy([make('Palette'),make('Process'),make('Design'),make('Draft',false),scopeFile('Interview','participant')]);
  assert.equal(checks(b).errors.size,0);
  const s=commitBatch(newStudy('Multiple'),b);
  assert.ok(isStudy(JSON.parse(JSON.stringify(s))));
  assert.equal(s.observations.length,1);
  const o=s.observations[0];
  const submissions=(study:Study)=>outcomesFor(study,study.observations[0]).filter(r=>r.scope==='task'&&r.value);
  assert.deepEqual(submissions(s).map(r=>r.label),['Palette','Process','Design']);
  assert.equal(sharedOutcomes(s,['P01']).length,1);
  const process=submissions(s)[1];
  const edited=saveOutcome(s,o,process.id,{...process.value!,name:'Log',note:'Keep'});
  const added=saveOutcome(edited,o,'new-submission',{name:'Reflection',note:'More',colors:[],evidenceIds:[]});
  const removed=saveOutcome(added,o,submissions(s)[2].id);
  assert.deepEqual(submissions(removed).map(r=>r.label),['Palette','Log','Reflection']);
  assert.equal(removed.materials!.length,5);
  assert.equal(removed.observations[0].additionalSubmissions![0].value.note,'Keep');
  assert.ok(isStudy(removed));
  assert.equal(isStudy(saveOutcome(s,o,process.id,o.outcome)),false);
});
test('submission duplication uses source identity within a trial, not the filename or role',()=>{
  const a={...pathExample('P01','A'),sourceIdentity:'url1'};
  const b={...a,id:'second',sourceIdentity:'url2'};
  assert.equal(checks(folderStudy([a,b])).errors.size,0);
  assert.equal(checks(folderStudy([a,{...b,sourceIdentity:'url1',label:'alias.json'}])).errors.size,2);
  assert.equal(checks(folderStudy([a,{...b,sourceIdentity:'url1',target:'task:free'}])).errors.size,0);
});
test('unique extension matching is opt-in and never matches ambiguous siblings or other task folders',()=>{
  const a={...pathExample('P01','A'),relative:'data/result.json',submissionName:'Final'};
  const b={...pathExample('P02','A'),relative:'data/other.JSON'};
  const next={...pathExample('P03','A'),relative:'data/unknown.json'};
  const sibling={...next,id:'alt',relative:'data/second.json'};
  const other={...pathExample('P04','A','free'),relative:'data/free.json'};
  const group=folderStudy([a,b,next,sibling,other]);
  assert.equal(propose(group,a,false,'').changes.length,0);
  const {changes,skipped}=propose(group,a,false,'',undefined,true);
  assert.deepEqual(changes.map(c=>c.file.id),[b.id]);
  assert.equal(changes[0].reason,'Unique extension');
  assert.equal(skipped.filter(x=>x.reason.includes('Multiple files')).length,2);
  assert.equal(applyProposals(group,changes,new Set([b.id])).sources[1].submissionName,'Final');
  const saved=saveRules([a]);
  assert.equal(propose(folderStudy([b]),b,false,'',saved,true).changes.length,1);
  group.sources.push({...a,id:'other',relative:'data/extra.json',purpose:'pending'});
  assert.equal(propose(group,a,false,'',undefined,true).changes.length,0);
  assert.equal(propose(folderStudy([b]),b,false,'',saveRules([a,group.sources.at(-1)!]),true).changes.length,0);
});
test('extra submissions survive import and replacing their sole recording',()=>{
  const items=['final.png','final-2.png','final-3.png'].map(label=>({
    ...item({id:label,path:label,label,kind:'image',role:'reference',duration:0}),
    assignment:{scope:'task' as const,materialRole:'submission' as const,asOutcome:true}
  }));
  const s=commitSession(newStudy('One'),[{...item(),assignment:{scope:'task',materialRole:'recording',asOutcome:false}},...items],[],'Design','A');
  assert.equal(s.observations[0].additionalSubmissions?.length,2);
  const after=replaceRecording(s,'import-video','new','new.mp4',80,'video').next;
  assert.deepEqual(after.observations[0].additionalSubmissions,s.observations[0].additionalSubmissions);
  assert.equal(outcomesFor(after,after.observations[0]).filter(r=>r.value).length,3);
  assert.ok(isStudy(after));
});

import {suggestSession,prepareSession} from '../prototype/sessionImport';

test('participant folder keeps same-named media in three tasks and one shared interview',()=>{
  const files=['Contrast','Freestyle','Theme'].flatMap(task=>{
    const file=(label:string,kind:ImportItem['kind'],text?:string)=>({
      ...item({id:task+label,path:'P04/'+task+'/'+label,label,kind,text,role:kind==='video'?'primary':'reference'}),task
    });
    return [file('recording.mp4','video'),file('recording.srt','text','1\n00:00:00,000 --> 00:00:01,000\nHi'),
      file('palette.png','image'),file('palette.json','text','{"hex":["#000000"]}')];
  });
  const interview={...item({id:'exit',label:'interview.txt',path:'P04/interview.txt',kind:'text',role:'reference',text:'Done'}),task:''};
  const items=suggestSession([...files,interview]);
  const study=commitSession(newStudy('Participant folder'),items,['pilot'],'','Tool A');
  assert.equal(study.participants.length,1);
  assert.equal(study.observations.length,3);
  assert.equal(study.materials?.length,13);
  assert.equal(study.materials?.filter(m=>m.scope==='participant'&&m.interview&&!m.sessionId).length,1);
  for(const o of study.observations){
    const session=study.sessions.find(s=>s.id===o.sessionId)!;
    assert.deepEqual(session.recordings.map(r=>r.id),[o.task+'recording.mp4']);
    assert.equal(study.materials?.find(m=>m.id===o.task+'recording.srt')?.recordingId,session.recordings[0].id);
    assert.equal(o.additionalSubmissions?.length,1);
    assert.equal(o.condition,'Tool A');
  }
});
test('individual files support task overrides, cameras and repair of an unmatched transcript',()=>{
  const video={...item(),task:'Design'};
  const camera={...item({id:'view',path:'view.mp4',label:'view.mp4',duration:25}),task:'Design'};
  const script={...item({id:'script',path:'video1.srt',label:'video1.srt',kind:'text',role:'transcript',text:'1\n00:00:00,000 --> 00:00:01,000\nHi'}),task:'Other'};
  const study=newStudy('Files');
  const misplaced=prepareSession(study,suggestSession([video,camera,script]),'','').batch;
  assert.ok(checks(misplaced).errors.has('script'));
  const fixed=suggestSession([video,camera,{...script,task:'Design'}]);
  assert.equal(fixed[1].assignment.materialRole,'camera');
  assert.equal(fixed[2].assignment.recordingTarget,video.id);
  const imported=commitSession(study,fixed,[],'','');
  assert.equal(imported.sessions[0].recordings.length,2);
  const separate=commitSession(study,suggestSession([video,{...camera,task:'Other'}]),[],'','');
  assert.deepEqual(separate.observations.map(o=>o.task),['Design','Other']);
});

import {projectRows,recordingStatus,orderedAttempts} from '../prototype/projectTables';
test('a local recording without a URL is not necessarily missing',()=>{
  const recording={id:'r',label:'recording.mp4',src:'',fileKey:'media',offset:0};
  assert.equal(recordingStatus(recording,undefined),'Checking…');
  assert.equal(recordingStatus(recording,'error'),'Could not check');
  assert.equal(recordingStatus(recording,new Set(['media'])),'Saved in this browser');
  assert.equal(recordingStatus(recording,new Set()),'Missing in this browser');
  assert.equal(recordingStatus({...recording,fileKey:undefined},new Set()),'No file attached');
  assert.equal(recordingStatus({...recording,src:'/samples/test.mp4'},new Set()),'Sample recording');
});
test('project tables distinguish task order from repeated attempts and keep export IDs',()=>{
  const study=newStudy('Tables');
  study.participants=[{id:'P05',name:'P05',group:'Ungrouped'}];
  const base={participantId:'P05',sessionId:'s',task:'Theme',condition:'QualPal',conditionLabel:'Tool',trial:1,start:0,end:20,reviewed:false};
  study.observations=[{...base,id:'a',trial:2,order:3},{...base,id:'b',order:1},{...base,id:'c',task:'Contrast'}];
  assert.deepEqual(orderedAttempts(study).map(o=>o.id),['b','a','c']);
  const rows=projectRows(study,'observations',undefined);
  assert.equal(rows[1].attempt,2);
  assert.equal(rows[1].execution_order,3);
  assert.equal(rows[2].execution_order,null);
  assert.equal(rows[2].observation_id,'c');
  assert.equal(rows[2].condition,'QualPal');
  assert.equal(projectRows(study,'participants',undefined)[0].group,'');
  assert.equal(study.participants[0].group,'Ungrouped');
});
test('session CSV retains sessions with no recording as well as multiple camera views',()=>{
  const study=newStudy('Media');
  const base={id:'s1',participantId:'P01',label:'Theme',duration:10};
  const camera={id:'a',label:'screen',src:'',offset:0,fileKey:'f1'};
  study.sessions=[{...base,recordings:[camera,{...camera,id:'b',fileKey:'f2'}]},{...base,id:'s2',duration:0,recordings:[]}];
  const rows=projectRows(study,'media',new Set(['f1']));
  assert.deepEqual(rows.map(r=>r.file_status),['Saved in this browser','Missing in this browser','No recording']);
});

import {repeatedTasks,taskNumber,repeatLabel,taskCount,taskMatchLabel} from '../prototype/taskRepetitions';
test('analysis pickers distinguish no matches from a numeric task total',()=>{
  assert.deepEqual([0,1,6].map(taskMatchLabel),['No matches','1 task','6 tasks']);
  assert.equal(taskCount(0),'0 tasks');
});
test('only repeated tasks for the same person and condition show a number, independently of Order',()=>{
  const s=newStudy('No repeats');
  const base={participantId:'P01',sessionId:'s',task:'Theme',condition:'A',trial:1,start:0,end:15,reviewed:false};
  s.observations=[{...base,id:'one',order:3},{...base,id:'tool-b',condition:'B',trial:2},
    {...base,id:'person-b',participantId:'P02'},{...base,id:'other-task',task:'Contrast'}];
  assert.equal(repeatedTasks(s.observations).size,0);
  const plain=projectRows(s,'observations',undefined);
  assert.ok(plain.every(r=>!('attempt' in r)&&!('trial' in r)&&'execution_order' in r));
  assert.equal(taskNumber(s.observations,base),2);
  s.observations.push({...base,id:'two',trial:2,order:1});
  const numbers=repeatedTasks(s.observations);
  assert.deepEqual([...numbers],[['one',1],['two',2]]);
  assert.equal(repeatLabel(numbers,'tool-b'),'');
  assert.equal(repeatLabel(numbers,'two'),'Attempt 2');
  const rows=projectRows(s,'observations',undefined);
  assert.equal(rows.find(r=>r.observation_id==='two')?.execution_order,1);
  assert.equal(rows.find(r=>r.observation_id==='one')?.attempt,1);
  assert.ok(!('attempt' in rows.find(r=>r.observation_id==='tool-b')!));
  assert.equal(taskNumber(s.observations,base,'two'),2);
  assert.equal(taskNumber(s.observations,{...base,task:'New task'},'two'),1);
  s.observations[4].task='New task';
  assert.equal(repeatedTasks(s.observations).size,0);
});
test('legacy repeated task numbers are disambiguated without changing project data',()=>{
  const base={participantId:'P01',sessionId:'s',task:'Theme',condition:'Unspecified',trial:1,start:0,end:15,reviewed:false};
  const data=[{...base,id:'one'},{...base,id:'two',condition:''}];
  assert.deepEqual([...repeatedTasks(data)],[['one',1],['two',2]]);
  assert.deepEqual(data.map(o=>o.trial),[1,1]);
});

import {changeRecording,renameFile,renameFiles,replaceFile} from '../prototype/fileChanges';
import {playlist,atPosition,coverTime} from '../prototype/playlist';
import {participantMaterials} from '../prototype/materials';

test('remove one recording clears only its dependent records and prunes clip links',()=>{
  let s=upgradeMaterials(createSample('tasks'));
  const [a,b]=s.sessions[0].recordings,o=s.observations[0];
  const [single,shared]=s.evidence;
  single.recordingIds=[a.id];
  shared.mediaTimes=[a,b].map(r=>({recordingId:r.id,start:shared.start+r.offset}));
  const result={colors:[],note:'task',evidenceIds:[single.id,shared.id]};
  s=saveOutcome(s,o,'trial',result);
  s=saveOutcome(s,o,'new-submission',{...result,note:'second'});
  s=addWorkspaceNote(s,o,'participant');
  s=addWorkspaceNote(s,o,'single',[a.id],1);
  s=addWorkspaceNote(s,o,'shared',[a.id,b.id],2);
  const before=structuredClone(s);
  const {next}=changeRecording(s,a.id);
  assert.deepEqual(s,before);
  assert.ok(isStudy(next));
  assert.ok(!next.assignments.some(x=>x.evidenceId===single.id));
  assert.deepEqual(next.evidence.find(e=>e.id===shared.id)?.recordingIds,[b.id]);
  assert.equal(next.evidence.find(e=>e.id===shared.id)?.mediaTimes?.length,1);
  assert.deepEqual(next.observations[0].outcome?.evidenceIds,[shared.id]);
  assert.deepEqual(next.observations[0].additionalSubmissions?.[0].value.evidenceIds,[shared.id]);
  assert.deepEqual(next.workspaceNotes?.map(n=>n.text),['participant','shared']);
  assert.deepEqual(next.workspaceNotes?.[1].recordingIds,[b.id]);
  assert.deepEqual(next.sessions[1],s.sessions[1]);
});
test('moving an extra recording to another participant carries only source-specific clips, transcripts, outcomes and notes',()=>{
  let s=upgradeMaterials(createSample('sessions'));
  const o=s.observations[0],dest=s.observations[2],[a,b]=s.sessions[0].recordings;
  const [single,shared]=s.evidence;
  single.recordingIds=[b.id];
  const m=recordingTranscriptMaterial(s,b.id,'example.srt','1\n00:00:01,000 --> 00:00:03,000\nHi','uploaded');
  s.materials!.push(m);
  s=addWorkspaceNote(s,o,'single',[b.id],1);
  s=addWorkspaceNote(s,o,'shared',[a.id,b.id],2);
  s=saveOutcome(s,o,b.id,{note:'recording',evidenceIds:[],colors:[]});
  s=saveOutcome(s,o,'trial',{note:'task',evidenceIds:[single.id],colors:[]});
  const {next}=changeRecording(s,b.id,dest.id);
  assert.ok(isStudy(next));
  assert.equal(next.evidence.find(x=>x.id===single.id)?.observationId,dest.id);
  assert.deepEqual(next.evidence.find(x=>x.id===shared.id)?.recordingIds,[a.id]);
  assert.equal(next.workspaceNotes?.[0].participantId,dest.participantId);
  assert.equal(next.workspaceNotes?.[1].participantId,o.participantId);
  assert.equal(next.materials?.find(x=>x.id===m.id)?.participantId,dest.participantId);
  assert.equal(next.observations[2].cameraOutcomes?.[b.id].note,'recording');
  assert.deepEqual(next.observations[0].outcome?.evidenceIds,[]);
  assert.equal(next.observations[0].outcome?.note,'task');
  assert.throws(()=>changeRecording(s,b.id,o.id));
});
test('removing the last recording retains static task and participant outcomes and allows a move back',()=>{
  const s=colorStudy(),o=s.observations[0],rec=s.sessions[0].recordings[0];
  const {next}=changeRecording(s,rec.id);
  assert.ok(isStudy(next));
  assert.equal(next.observations[0].end,0);
  assert.deepEqual(next.observations[0].outcome?.colors,o.outcome?.colors);
  assert.equal(next.observations[0].outcome?.evidenceIds.length,0);
  const another=next.sessions[1].recordings[0];
  const moved=changeRecording(next,another.id,o.id).next;
  assert.ok(isStudy(moved));
  assert.equal(moved.sessions[0].duration,another.duration);
  assert.equal(moved.sessions[0].recordings[0].id,another.id);
});
test('single-file replacement retains outcome assignment and other files, rejects wrong types and invalid transcript times',()=>{
  let s=colorStudy();
  const o=s.observations[0],m=s.materials![0];
  m.annotations=[{id:'note',text:'old'}];
  s=saveOutcome(s,o,'trial',{materialId:m.id,note:'old',evidenceIds:[s.evidence[0].id],colors:[]});
  const {next}=replaceFile(s,m,'fresh','updated.json',0,'{"new":true}');
  assert.equal(next.observations[0].outcome?.materialId,m.id);
  assert.equal(next.observations[0].outcome?.note,'old');
  assert.deepEqual(next.evidence.map(({sourceAnchors,...e})=>e),s.evidence);
  assert.equal(next.materials?.find(x=>x.id===m.id)?.text,'{"new":true}');
  assert.equal(next.materials?.find(x=>x.id===m.id)?.annotations?.[0].id,'note');
  assert.equal(next.materials?.find(x=>x.id===m.id)?.annotations?.[0].anchor?.review,'required');
  assert.throws(()=>replaceFile(s,m,'k','image.png',0));
  const transcript=participantMaterials(s,o.participantId).find(x=>x.recordingId)!;
  assert.throws(()=>replaceFile(s,transcript,'k','wrong.srt',0,'1\n00:00:00,000 --> 00:50:00,000\nx'));
  const renamed=renameFile(s,m,'Summary').next;
  assert.equal(renamed.materials![0].path,m.path);
  assert.deepEqual(renamed.materials![0].annotations,m.annotations);
});
test('playlist maps boundaries and reordered parts to source times without changing evidence',()=>{
  const s=colorStudy(),o=s.observations[0],a=s.sessions[0].recordings[0],b={...a,id:'extra',duration:o.end+10};
  s.sessions[0].recordings.push(b);
  const {parts,total}=playlist([a,b],o,true);
  assert.equal(total,o.end*2+10);
  assert.equal(atPosition(parts,o.end)?.part.id,b.id);
  assert.equal(atPosition(parts,o.end+2)?.time,2);
  assert.equal(atPosition(parts,total)?.time,b.duration);
  assert.equal(playlist([b,a],o,true).parts[0].id,b.id);
  assert.equal(playlist([a,b],{...o,start:2,end:4},false).total,4);
  const extended=coverTime(s,o,b.duration);
  assert.ok(isStudy(extended));
  assert.deepEqual(extended.evidence,s.evidence);
  assert.equal(extended.observations[0].end,b.duration);
  assert.throws(()=>coverTime(s,o,b.duration+1));
});

import {markStream,progress,reviseStreams,streamStatus} from '../prototype/streamReviews';
import {saveCodingNote} from '../prototype/codingNotes';

test('reviewed codebooks distinguish observed zero from pending at code, book and task level',()=>{
  let s=colorStudy();
  const o=s.observations[0];
  o.reviewed=false;
  s.evidence=[];s.assignments=[];
  s.observations.forEach(x=>{if(x.outcome)x.outcome.evidenceIds=[]});
  s=markStream(s,o.id,'Response',true);
  assert.deepEqual(progress(s,s.observations[0]).done,['Response']);
  assert.equal(observationRows(s,filters,'Keep','')[0].event_count,0);
  assert.equal(observationRows(s,{...filters,stream:'Response'},'all','')[0].event_count,0);
  assert.equal(observationRows(s,{...filters,stream:'Behavior'},'all','')[0].duration_seconds,null);
  assert.equal(observationRows(s,filters,'all','')[0].event_count,null);
  for(const stream of progress(s,s.observations[0]).remaining)s=markStream(s,o.id,stream,true);
  assert.equal(observationRows(s,filters,'all','')[0].duration_seconds,0);
  assert.ok(s.observations[0].reviewed);
  s=markStream(s,o.id,'Response',false);
  assert.equal(observationRows(s,filters,'Keep','')[0].event_count,null);
  assert.ok(isStudy(JSON.parse(JSON.stringify(s))));
});

test('legacy completion preserves other codebooks across a code revision and records re-review',()=>{
  const s=colorStudy(),o=s.observations[0];
  const next=reviseStreams(s,{...s,codes:s.codes.map(c=>c.id==='Explore'?{...c,label:'Look around',version:2}:c)});
  assert.equal(streamStatus(next,next.observations[0],'Behavior'),'stale');
  assert.equal(streamStatus(next,next.observations[0],'Response'),'complete');
  assert.equal(next.observations[0].reviewed,false);
  const checked=markStream(next,o.id,'Behavior',true);
  assert.ok(checked.observations[0].reviewed);
  assert.deepEqual(checked.observations[0].streamReviews?.filter(r=>r.stream==='Behavior').map(r=>r.versions.find(v=>v.id==='Explore')?.version),[1,2]);
  assert.deepEqual(checked.evidence,s.evidence);
  const replaced=replaceRecording(checked,s.sessions[0].recordings[0].id,'other','other.mp4',checked.sessions[0].duration,'video').next;
  assert.deepEqual(progress(replaced,replaced.observations[0]).done,[]);
  assert.ok(checked.observations[0].reviewed);
});

test('time notes become coded clips only on a valid save, keeping their original sources',()=>{
  const s=colorStudy(),o=s.observations[0],ids=[s.sessions[0].recordings[0].id];
  const input={start:2,limit:o.end,ids,text:'Pauses to compare'};
  const noted=saveCodingNote(s,o.id,input);
  const noteId=noted.workspaceNotes![0].id;
  assert.equal(noted.evidence.length,s.evidence.length);
  const link={...input,noteId,codeId:'Explore'};
  assert.throws(()=>saveCodingNote(noted,o.id,link),/end time/);
  assert.throws(()=>saveCodingNote(noted,o.id,{...link,start:4,end:6}),/original/);
  assert.throws(()=>saveCodingNote(noted,o.id,{...link,ids:[],end:6}),/original/);
  assert.equal(noted.workspaceNotes!.length,1);
  const saved=saveCodingNote(noted,o.id,{...link,end:6});
  const clip=saved.evidence.at(-1)!;
  assert.deepEqual([clip.start,clip.end,clip.memo,clip.recordingIds],[2,6,input.text,ids]);
  assert.equal(saved.workspaceNotes!.length,0);
  assert.equal(saved.assignments.at(-1)?.codeId,'Explore');
  const updated=saveCodingNote(saved,o.id,{...input,text:'Second look',clipId:clip.id});
  assert.equal(updated.evidence.length,saved.evidence.length);
  assert.equal(updated.evidence.at(-1)?.memo,input.text+'\nSecond look');
  assert.throws(()=>saveCodingNote(saved,s.observations[1].id,{...input,clipId:clip.id}),/this task/);
  assert.ok(isStudy(JSON.parse(JSON.stringify(updated))));
});

test('range notes cannot be shortened into points and clip media time follows offset',()=>{
  const s=colorStudy(),o=s.observations[0],r=s.sessions[0].recordings[0];
  r.offset=5;
  const input={start:3,end:7,limit:o.end,ids:[r.id],text:'Looks at result'};
  const noted=saveCodingNote(s,o.id,input);
  const noteId=noted.workspaceNotes![0].id;
  assert.throws(()=>saveCodingNote(noted,o.id,{...input,noteId,codeId:'Keep'}),/duration code/);
  const saved=saveCodingNote(noted,o.id,{...input,noteId,codeId:'Explore'});
  assert.deepEqual(saved.evidence.at(-1)?.mediaTimes,[{recordingId:r.id,start:8,end:12}]);
  assert.equal(saved.workspaceNotes?.length,0);
});

import {bookOf,streamKey,similarColors,colorChoices,timelineRows,evidenceGroups} from '../prototype/codeGroups';

test('codebooks isolate identically named streams, reviews, analysis and parent relationships',()=>{
  let s=colorStudy();
  const o=s.observations[0],base=s.codes[0],second={...base,id:'also-explore',book:'Interviews'};
  assert.equal(bookOf(base),'Behavior');
  s=reviseStreams(s,{...s,codes:[...s.codes,second]});
  assert.equal(streamStatus(s,s.observations[0],streamKey(base)),'complete');
  assert.equal(streamStatus(s,s.observations[0],streamKey(second)),'open');
  assert.equal(observationRows(s,{...filters,stream:streamKey(second)},'all','')[0].event_count,null);
  s=markStream(s,o.id,streamKey(second),true);
  assert.equal(observationRows(s,{...filters,stream:streamKey(second)},'all','')[0].duration_seconds,0);
  assert.ok(isStudy(JSON.parse(JSON.stringify(s))));
  assert.equal(isStudy({...s,codes:[...s.codes,{...second,id:'child',parentId:base.id}]}),false);
});

test('color warnings stay within a book and offer distinct alternatives without changing saved colors',()=>{
  const c=colorStudy().codes[0];
  const codes=[c,{...c,id:'other-book',book:'Second'},{...c,id:'hidden',archived:true}];
  const draft={...c,id:'fresh',stream:'Other',color:'#2963ac'};
  assert.deepEqual(similarColors(codes,draft),[c]);
  assert.equal(similarColors(codes,c).length,0);
  const choices=colorChoices(codes,draft);
  assert.equal(new Set(choices).size,3);
  for(const color of choices)assert.equal(similarColors(codes,{...draft,color}).length,0);
  assert.equal(c.color,'#2963AB');
});

test('stream timeline packs overlapping codes and a point into visible lanes and separates books',()=>{
  const s=colorStudy();
  const codes=[s.codes[0],s.codes[1],{...s.codes[2],book:'Decisions'}];
  const clips=[{id:'a',observationId:'o',memo:'',start:0,end:5},{id:'b',observationId:'o',memo:'',start:3,end:7},{id:'c',observationId:'o',memo:'',start:3}];
  s.assignments=clips.map((e,i)=>({id:String(i),evidenceId:e.id,codeId:codes[i%2].id,codeVersion:1}));
  const rows=timelineRows(s,codes,clips,'stream',.2);
  assert.equal(rows.length,2);
  assert.equal(rows[0].height,3);
  assert.equal(timelineRows(s,codes,clips,'code').length,3);
  assert.equal(timelineRows(s,codes,clips,'book').length,2);
});

test('grouped evidence shows the same clip under each assigned code exactly once',()=>{
  const s=colorStudy(),clip=s.evidence[0];
  s.assignments=s.codes.slice(0,2).map((c,i)=>({id:String(i),evidenceId:clip.id,codeId:c.id,codeVersion:c.version}));
  const groups=evidenceGroups(s,s.codes,[clip]);
  assert.equal(groups.length,2);
  assert.ok(groups.every(g=>g.clips.length===1&&g.clips[0]===clip));
  assert.equal(evidenceGroups(s,[s.codes[0]],[clip]).length,1);
});

test('a timestamp note adds no coding, even when the playhead is at the end',()=>{
  const s=colorStudy(),o=s.observations[0];
  const next=saveCodingNote(s,o.id,{start:o.end,limit:o.end,ids:[s.sessions[0].recordings[0].id],text:'Final observation'});
  assert.equal(next.workspaceNotes?.[0].start,o.end);
  assert.equal(next.workspaceNotes?.[0].end,undefined);
  assert.equal(next.assignments,s.assignments);
  assert.equal(next.evidence,s.evidence);
  assert.ok(isStudy(next));
});

import {editMark,removeMark,sourceKey,overlaps,codePath,clipRange,compactClipRange} from '../prototype/clipEditing';
import {versionDiff,versionsOf,versionUsage,changeTitle} from '../prototype/revisionData';

test('timeline editing updates source times and preserves unrelated clips, links and the original assignment version',()=>{
  const s=colorStudy(),clip=s.evidence[2],tag=s.assignments.find(a=>a.evidenceId===clip.id)!;
  s.sessions[0].recordings[0].offset=2;
  s.codes.find(c=>c.id===tag.codeId)!.version=2;
  const result=editMark(s,tag.id,tag.codeId,9.12,11.82);
  assert.equal(result.evidence[2].mediaTimes![0].start,9.12+2);
  assert.equal(result.evidence[2].mediaTimes![0].end,11.82+2);
  assert.equal(result.evidence[2].memo,clip.memo);
  assert.equal(result.assignments.find(a=>a.id===tag.id)!.codeVersion,1);
  assert.equal(result.observations,s.observations);
  assert.equal(result.evidence[1],s.evidence[1]);
  assert.equal(clip.end,15);
  assert.ok(isStudy(result));
  assert.throws(()=>editMark(s,tag.id,tag.codeId,8,7));
  assert.throws(()=>editMark(s,tag.id,tag.codeId,-1,3));
  assert.throws(()=>editMark(s,tag.id,tag.codeId,9,s.observations[0].end));
  assert.throws(()=>editMark(s,tag.id,'Keep',8,11));
  assert.throws(()=>editMark(s,tag.id,'Preview',8,11));
  const recoded=editMark(s,tag.id,'Explore',9,15);
  assert.equal(recoded.assignments.find(a=>a.id===tag.id)!.codeId,'Explore');
  assert.equal(recoded.evidence,s.evidence);
});

test('a point stays a point, removing one code keeps a shared clip, deleting the last prunes every submission link',()=>{
  let s=colorStudy();
  const point=s.evidence[3],pointTag=s.assignments.find(a=>a.evidenceId===point.id)!;
  s=editMark(s,pointTag.id,pointTag.codeId,12.5);
  assert.equal(s.evidence[3].end,undefined);
  assert.equal(clipRange(s.evidence[3]),'00:12.5');
  const clip=s.evidence[2],tags=s.assignments.filter(a=>a.evidenceId===clip.id);
  s.observations[0].additionalSubmissions=[{id:'extra',value:{colors:[],note:'second',evidenceIds:[clip.id]}}];
  s=removeMark(s,tags[0]);
  assert.ok(s.evidence.includes(clip)&&s.observations[0].outcome!.evidenceIds.includes(clip.id));
  for(const t of tags.slice(1))s=removeMark(s,t);
  assert.ok(!s.evidence.includes(clip));
  assert.ok(!s.observations[0].outcome!.evidenceIds.includes(clip.id));
  assert.deepEqual(s.observations[0].additionalSubmissions![0].value.evidenceIds,[]);
  assert.ok(isStudy(s));
});

test('recording membership is distinct from temporal overlap, shared recording sets appear once',()=>{
  const s=colorStudy(),source=s.sessions[0].recordings[0];
  const recordings=[source,{...source,id:'second'}];
  const clips=s.evidence.slice(0,3).map((e,i)=>({...e,recordingIds:[[source.id],['second'],['second',source.id]][i]}));
  const rows=timelineRows(s,s.codes.slice(0,3),clips,'stream',0,c=>sourceKey(recordings,c));
  assert.deepEqual(rows.map(r=>r.source).sort(),['#1','#1 + #2','#2']);
  assert.equal(rows.flatMap(r=>r.marks).length,3);
  assert.equal(overlaps(clips[0],clips[1]),false);
  assert.equal(overlaps(clips[0],{...clips[1],start:4.9}),true);
  assert.equal(overlaps(clips[0],{...clips[1],start:5,end:undefined}),false);
  assert.equal(overlaps(clips[0],clips[0]),false);
  assert.equal(codePath(s,{...s.codes[1],parentId:s.codes[0].id}),'Behavior / Explore / Evaluate');
});

test('revision timeline recovers a prior version without fabricating a dated decision and compares only changed fields',()=>{
  const s=colorStudy(),a=s.codes[0],b={...a,label:'Try',version:2},c={...b,version:3,definition:'Try another shade',color:'#654321'};
  s.codes[0]=c;
  s.revisions=[{id:'b',codeId:a.id,at:'2026-11-01',reason:'clarify',before:a,after:b},
    {id:'c',codeId:a.id,at:'2026-11-02',reason:'distinguish',before:b,after:c}];
  const versions=versionsOf(s,c);
  assert.deepEqual(versions.map(v=>v.code.version),[1,2,3]);
  assert.equal(versions[0].revision,undefined);
  assert.equal(changeTitle(versions[1]),'Renamed');
  assert.deepEqual(versionDiff(b,c).map(d=>d.field),['Definition','Color']);
  assert.deepEqual(versionDiff(a,c).map(d=>d.field),['Name','Definition','Color']);
  assert.ok(versionUsage(s,a).clips>0);
  assert.equal(versionUsage(s,c).clips,0);
});

import {visibleTimes} from '../prototype/compareTimes';
import type {Mark} from '../prototype/codeGroups';
function testMark(index:number,start:number,end?:number,id='m'+index):Mark{
  return {assignmentId:id,code:colorStudy().codes[index],clip:{id,observationId:'task',start,end,memo:''},lane:0};
}
test('time comparison splits partial overlaps only in the display and restores original ranges',()=>{
  const marks=[testMark(0,11,13),testMark(1,12,14)];
  const ranges=(filter:'all'|'overlap'|'separate')=>visibleTimes(marks,filter).map(m=>[m.part.start,m.part.end]);
  assert.deepEqual(ranges('overlap'),[[12,13],[12,13]]);
  assert.deepEqual(ranges('separate'),[[11,12],[13,14]]);
  assert.deepEqual(ranges('all'),[[11,13],[12,14]]);
  assert.equal(visibleTimes(marks,'overlap')[0].clip,marks[0].clip);
});
test('adjacent intervals and the same code repeated are not cross-code overlap',()=>{
  const marks=[testMark(0,0,5),testMark(0,3,5,'repeat'),testMark(1,5,9)];
  assert.equal(visibleTimes(marks,'overlap').length,0);
  assert.equal(visibleTimes(marks,'separate').length,3);
});
test('comparison counts different codes on one clip, including nested ranges',()=>{
  const a=testMark(0,0,10),b=testMark(1,2,4),c=testMark(2,6,9);
  const result=visibleTimes([a,b,c],'separate');
  assert.deepEqual(result.map(m=>[m.part.start,m.part.end]),[[0,2],[4,6],[9,10]]);
  assert.equal(visibleTimes([a,{...b,clip:a.clip}],'overlap').length,2);
});
test('instant events overlap at equal times and the start, but not the end, of a duration',()=>{
  const a=testMark(0,1,3),b=testMark(1,1),c=testMark(2,3);
  assert.deepEqual(visibleTimes([a,b,c],'overlap').map(m=>m.part),[{start:1,end:undefined},{start:1,end:undefined}]);
  assert.deepEqual(visibleTimes([a,b,c],'separate').map(m=>m.assignmentId),[a.assignmentId,c.assignmentId]);
  assert.equal(visibleTimes([b,{...c,clip:b.clip}],'overlap').length,2);
});

import {createAlternative,compareDefinitions,pairedResults,restoreCodeAlternatives} from '../prototype/alternatives';
import {reviewKey} from '../prototype/codeGroups';
const altOptions={codeId:'explore',name:'Trial B',scope:'code',mode:'copy',reason:'Check intentional exploration'} as const;

test('a code alternative is independent from the parent tree, original clips and default totals',()=>{
  const s=createSample('tasks'),before=structuredClone(s);
  const {study:b,code}=createAlternative(s,{...altOptions,label:'Intentional',definition:'Deliberate search'});
  assert.deepEqual(s,before);
  assert.equal(code.parentId,undefined);
  assert.deepEqual(code.variantOf,{id:'explore',version:1});
  assert.equal(bookOf(code),'Main');assert.equal(code.alternativeOf,undefined);
  assert.equal(code.version,1);
  assert.equal(b.codes.length,s.codes.length+1);
  const first=b.assignments.find(a=>a.codeId===code.id)!;
  assert.notEqual(first.evidenceId,s.evidence[0].id);
  const changed=editMark(b,first.id,code.id,5,9);
  assert.equal(changed.evidence[0].end,15);
  assert.throws(()=>editMark(b,first.id,'explore',5,9));
  assert.deepEqual(observationRows(changed,filters,'all',''),observationRows(s,filters,'all',''));
  assert.equal(progress(changed,changed.observations[0]).complete,true);
  assert.equal(streamStatus(changed,changed.observations[0],reviewKey(code)),'open');
  assert.ok(isStudy(JSON.parse(JSON.stringify(changed))));
  assert.ok(isStudy(removeMark(changed,first)));
  assert.equal(b.alternativeBooks,undefined);
  assert.equal(streamKey(code),streamKey(s.codes[1]));
  assert.equal(observationRows(b,{...filters,stream:streamKey(code)},'all','')[0].duration_seconds,19);
});

test('whole-book copying preserves local hierarchy and shared clips and skips archived codes',()=>{
  const s=createSample('tasks');
  s.codes.find(c=>c.id==='retry')!.archived=true;
  s.assignments.push({...s.assignments[0],codeId:'reflect',id:'second'});
  const {study:b,code}=createAlternative(s,{...altOptions,scope:'book'});
  const copies=b.codes.filter(c=>bookOf(c)==='Trial B');
  assert.equal(copies.length,4);
  assert.equal(code.parentId,copies.find(c=>c.alternativeOf?.id==='strategy')!.id);
  const first=b.assignments.find(a=>a.codeId===code.id)!;
  assert.equal(b.assignments.filter(x=>x.evidenceId===first.evidenceId).length,2);
  assert.equal(compareDefinitions(b,'Main','Trial B').filter(p=>p.b&&p.changes.length).length,0);
  assert.ok(isStudy(b));
  assert.throws(()=>createAlternative(b,{...altOptions,scope:'book',name:' trial b '}));
  const nested=createAlternative(b,{...altOptions,scope:'book',name:'Third',codeId:code.id,mode:'empty'});
  assert.ok(isStudy(nested.study));
  assert.equal(compareDefinitions(nested.study,'Main','Third').find(p=>p.b?.id===nested.code.id)?.a?.id,'explore');
  nested.code.alternativeOf!.id=nested.code.id;
  assert.equal(isStudy(nested.study),false);
});

test('paired results distinguish pending reviews from genuine zeros and use only paired task IDs',()=>{
  const s=createSample('tasks');
  const {study:b,code}=createAlternative(s,{...altOptions,mode:'empty'});
  assert.deepEqual(s.evidence,b.evidence);
  const tasks=new Set(s.observations.slice(0,2).map(o=>o.id));
  const report=(study:Study)=>pairedResults(study,tasks,[s.codes[1]],[code]);
  assert.equal(report(b).count,0);
  assert.equal(report(b).left.reviewed,2);
  const reviewed=markStream(b,s.observations[0].id,reviewKey(code),true);
  const results=report(reviewed);
  assert.equal(results.count,1);
  assert.equal(results.left.seconds,11);
  assert.equal(results.right.seconds,0);
  assert.equal(results.right.clips,0);
  assert.equal(report(markStream(reviewed,s.observations[0].id,'Main',false)).count,0);
  assert.ok(isStudy(reviewed));
});

test('only coded annotations are copied, and independent same-name books have no mapping',()=>{
  const s=createSample('tasks');
  s.materials=[{id:'interview',participantId:'P01',label:'Interview',path:'interview.txt',kind:'text',role:'reference',src:'',text:'My text',
    annotations:[{id:'quote',from:0,to:2,quote:'My',text:'A',codeId:'explore',codeVersion:1},{id:'note',text:'Note'}]}];
  const {study:b,code}=createAlternative(s,altOptions);
  const notes=b.materials![0].annotations!;
  assert.equal(notes.length,3);assert.notEqual(notes[2].id,'quote');assert.equal(notes[2].codeId,code.id);
  assert.equal(s.materials[0].annotations!.length,2);
  b.codes.push({...s.codes[1],id:'independent',book:'Independent',parentId:undefined});
  assert.ok(compareDefinitions(b,'Main','Independent').every(p=>!p.a||!p.b));
  assert.ok(isStudy(JSON.parse(JSON.stringify(b))));
});

import {taskMarks,splitVersions,initialB,savePair,versionStudy,detachRecordingVersions} from '../prototype/streamVersions';

test('old single-code books return to the original stream and keep IDs, reviews and assignments',()=>{
  const s=createSample('tasks');
  const base=s.codes[1];
  const old={...base,id:'old',parentId:undefined,book:'check',alternativeOf:{id:base.id,version:1}};
  s.codes.push(old);
  s.alternativeBooks=[{scope:'code',source:'Main',name:'check',reason:'Verify',mode:'copy',at:'2026-12-17'}];
  s.assignments.push({...s.assignments[0],id:'old-tag',codeId:old.id});
  const reviewed=markStream(s,'O01',streamKey(old),true);
  assert.ok(isStudy(reviewed));
  const moved=restoreCodeAlternatives(reviewed);
  assert.ok(isStudy(moved));assert.deepEqual(restoreCodeAlternatives(moved),moved);
  const c=moved.codes.at(-1)!;
  assert.equal(c.label,'check');assert.equal(c.variantOf?.id,base.id);
  assert.equal(bookOf(c),'Main');assert.equal(streamKey(c),streamKey(base));
  assert.equal(moved.assignments.at(-1)?.codeId,c.id);
  assert.equal(moved.alternativeBooks?.length,0);
  assert.equal(streamStatus(moved,moved.observations[0],reviewKey(c)),'complete');
  assert.equal(bookOf(old),'check');
});

test('saved readings split uncovered ranges, keep different recording sets and leave the working timeline unchanged',()=>{
  const s=createSample('tasks');
  const marks=taskMarks(s,'O01','Main');
  const first=marks[0],second=marks.find(m=>m.tag.codeId==='reflect')!;
  second.clip.start=7;second.clip.end=11;
  first.clip.recordingIds=['one'];second.clip.recordingIds=['one'];
  const before=structuredClone(marks);
  const chosen=initialB(s,marks);
  assert.deepEqual([...chosen],[second.tag.id]);
  const [a,b]=splitVersions(marks,chosen,true);
  assert.equal(a.length,marks.length-1);
  assert.deepEqual(b.filter(m=>m.tag.codeId==='explore').map(m=>[m.clip.start,m.clip.end]),[[4,7],[11,15]]);
  assert.equal(splitVersions(marks,chosen,false)[1].length,1);
  assert.deepEqual(marks,before);
  second.clip.recordingIds=['two'];
  assert.equal(initialB(s,marks).size,0);
  assert.equal(splitVersions(marks,chosen,true)[1][0].clip.end,15);
});

test('named versions apply only to specified tasks, preserve unrelated participants and separate pending from zero',()=>{
  const s=createSample('tasks');
  const first=s.observations[0],second=s.observations[1];
  const marks=taskMarks(s,first.id,'Main');
  const selected=marks.find(m=>m.tag.codeId==='reflect')!;
  selected.clip.start=10;selected.clip.end=18;
  const task={observationId:first.id,reviewed:true,at:'2026-12-17',fill:true,marks:splitVersions(marks,new Set([selected.tag.id]),true)};
  const {saved,study}=savePair(s,'Main',['Reading A','Reading B'],task);
  assert.ok(isStudy(JSON.parse(JSON.stringify(study))));
  const read=(side:number)=>observationRows(versionStudy(study,saved,side),{...filters,stream:'Main'},'all','');
  const a=read(0),b=read(1);
  assert.equal(a[0].duration_seconds,11);assert.equal(b[0].duration_seconds,14);
  assert.equal(b[0].event_count,a[0].event_count);
  assert.deepEqual(a.slice(1),b.slice(1));
  const other=observationRows(s,{...filters,stream:'Main'},'all','').find(r=>r.participant==='P02')!;
  assert.equal(b.find(r=>r.participant==='P02')!.duration_seconds,other.duration_seconds);
  s.evidence[0].end=9;
  assert.equal(read(0)[0].duration_seconds,11);
  assert.throws(()=>savePair(study,'Main',['A','B'],task,saved.id));
  assert.throws(()=>savePair(study,'Main',['reading A','C'],task));
  const more=taskMarks(study,second.id,'Main');
  const added=savePair(study,'Main',saved.labels,{...task,reviewed:false,observationId:second.id,marks:splitVersions(more,new Set([more[0].tag.id]),true)},saved.id);
  assert.equal(added.saved.tasks.length,2);
  assert.equal(observationRows(versionStudy(added.study,added.saved,1),{...filters,stream:'Main'},'all','')[1].duration_seconds,null);
  assert.ok(isStudy(added.study));
  const changed=structuredClone(added.study);
  const recordings=changed.sessions.find(x=>x.id===first.sessionId)!.recordings;
  detachRecordingVersions(changed,new Set([first.id]),recordings[0].id);
  assert.equal(changed.streamPairs![0].tasks[0].reviewed,false);
  assert.deepEqual(changed.streamPairs![0].tasks[0].marks[0][0].clip.recordingIds,[recordings[1].id]);
  detachRecordingVersions(changed,new Set([first.id]),recordings[1].id);
  assert.equal(changed.streamPairs![0].tasks.length,1);
  assert.equal(added.saved.tasks.length,2);
});

import {fillVersion,markSignature,startVersions,writeVersionMark} from '../prototype/streamVersions';
test('duplicate keeps overlapping marks on both sides and editing one copy never affects the other',()=>{
  const s=createSample('tasks'),o=s.observations[0];
  const original=taskMarks(s,o.id,'Main');
  original[1].clip.start=6;
  const [a,b]=startVersions(original,true);
  assert.deepEqual(a,b);
  assert.notEqual(a[0].clip,b[0].clip);
  assert.deepEqual(startVersions(original,false),[original,[]]);
  const input={id:b[0].tag.id,codeId:'reflect',start:8,end:12,recordingIds:[]};
  const edited=writeVersionMark(s,o.id,'Main',b,input);
  assert.equal(a[0].clip.start,4);
  assert.deepEqual(original,a);
  assert.ok(edited.some(m=>m.clip.start===8&&m.tag.codeId==='reflect'));
  assert.throws(()=>writeVersionMark(s,o.id,'Main',b,{...input,end:56}));
  const task={observationId:o.id,reviewed:true,at:'2026-12-17',fill:false,marks:startVersions(original,true)};
  const {study,saved}=savePair(s,'Main',['Original','Alternate'],task);
  const revised=savePair(study,'Main',saved.labels,{...task,reviewed:false,marks:[a,edited]},saved.id,true);
  assert.equal(revised.saved.tasks.length,1);
  assert.equal(saved.tasks[0].reviewed,true);
  assert.deepEqual(revised.saved.tasks[0].marks,[a,edited]);
  assert.ok(isStudy(JSON.parse(JSON.stringify(revised.study))));
});
test('copy gaps is repeatable and respects event types and recording offsets',()=>{
  const s=createSample('tasks'),o=s.observations[0],stream='Main';
  const ids=[s.sessions[0].recordings[1].id];
  const a=writeVersionMark(s,o.id,stream,[],{codeId:'explore',start:4,end:10,recordingIds:ids});
  const b=writeVersionMark(s,o.id,stream,[],{codeId:'reflect',start:7,end:12,recordingIds:ids});
  const filled=fillVersion(a,b);
  assert.deepEqual(filled.map(m=>[m.clip.start,m.clip.end]),[[4,7],[7,12]]);
  assert.deepEqual(filled[0].clip.mediaTimes,[{recordingId:ids[0],start:6,end:9}]);
  assert.deepEqual(fillVersion(a,filled),filled);
  assert.equal(markSignature(b[0]),markSignature(filled[1]));
  const point=writeVersionMark(s,o.id,stream,[],{codeId:'help',start:5,recordingIds:ids});
  assert.equal(fillVersion(a,point)[0].clip.end,10);
  assert.equal(fillVersion(point,a).length,1);
});

import {candidates,chooseForClip,clipPairs,codeFamilies} from '../prototype/clipChoices';
import {compareMarks,versionOptions} from '../prototype/streamVersions';
test('a different interpretation belongs to one assignment, with live unchanged context in both readings',()=>{
  const s=createSample('tasks'),o=s.observations[0],group='Main';
  const original=taskMarks(s,o.id,group),first=original[0].tag;
  assert.ok(candidates(s,first).some(c=>c.id==='reflect'));
  assert.throws(()=>chooseForClip(s,first.id,first.codeId));
  assert.throws(()=>chooseForClip(s,first.id,'retry'));
  assert.throws(()=>chooseForClip(s,first.id,'missing'));
  const next=chooseForClip(s,first.id,'reflect');
  assert.equal(next.evidence,s.evidence);
  assert.equal(next.assignments.length,s.assignments.length);
  assert.equal(first.alternative,undefined);
  assert.ok(isStudy(JSON.parse(JSON.stringify(next))));
  const check=(study:typeof s)=>{
    const [pair]=clipPairs(study);
    assert.equal(pair.tasks.length,1);
    const [a,b]=[0,1].map(i=>taskMarks(versionStudy(study,pair,i),o.id,group));
    assert.equal(a[0].tag.codeId,first.codeId);
    assert.equal(b[0].tag.codeId,'reflect');
    assert.deepEqual(a.slice(1),b.slice(1));
    assert.deepEqual(a.map(m=>m.clip),b.map(m=>m.clip));
    assert.equal(a.length,original.length);
    return b;
  };
  check(next);
  const updated={...next,evidence:next.evidence.map(e=>e.id===original[1].clip.id?{...e,start:18}:e)};
  assert.equal(check(updated)[1].clip.start,18);
  assert.equal(clipPairs(chooseForClip(next,first.id)).length,0);
  const invalid=structuredClone(next);
  invalid.assignments.find(x=>x.id===first.id)!.alternative!.codeId='missing';
  assert.equal(isStudy(invalid),false);
});
test('coder tracks persist independently and do not borrow results for tasks neither person reviewed',()=>{
  const s=createSample('tasks'),o=s.observations[0],stream='Main';
  const original=taskMarks(s,o.id,stream),marks=startVersions(original,false);
  assert.equal(marks[1].length,0);
  const first=original[0].clip;
  marks[1]=writeVersionMark(s,o.id,stream,[],{codeId:'reflect',start:first.start,end:first.end,recordingIds:first.recordingIds??[]});
  const task={marks,observationId:o.id,reviewed:true,fill:false,at:'2026-12-19'};
  const {study,saved}=savePair(s,stream,['Alex','Sam'],task,undefined,false,'coders');
  const origin=prepareSave(null,{active:s.id,projects:[s]},'browser');
  const change=prepareSave(origin.json,{active:s.id,projects:[study]},'browser');
  assert.deepEqual(change.journals[0].entries[0].tracks,[{pair:saved.id,task:o.id,stream,labels:['Alex','Sam']}]);
  assert.ok(isStudy(JSON.parse(JSON.stringify(study))));
  assert.equal(versionOptions(study).filter(x=>x.pair.kind==='coders').length,2);
  assert.deepEqual(taskMarks(study,o.id,stream),original);
  assert.equal(taskMarks(versionStudy(study,saved,0),o.id,stream).length,original.length);
  const second=versionStudy(study,saved,1);
  assert.equal(second.assignments.length,1);
  assert.equal(second.assignments[0].codeId,'reflect');
  const rows=observationRows(second,{...filters,stream},'all','');
  assert.equal(rows[0].duration_seconds,11);
  assert.ok(rows.slice(1).every(r=>r.duration_seconds===null&&!r.coding_reviewed));
  const diff=compareMarks(marks);
  assert.equal(diff.differences[0].marks[1][0].tag.codeId,'reflect');
  assert.equal(diff.differences[0].marks[0][0].tag.codeId,original[0].tag.codeId);
  assert.equal(diff.same[0].size,0);
  assert.equal(compareMarks(startVersions(original,true)).differences.length,0);
});
test('definition alternatives and children stay in the same visual family',()=>{
  const s=createSample('tasks'),base=s.codes[0];
  const child={...base,id:'child',parentId:base.id};
  const peer={...base,id:'other',variantOf:{id:child.id,version:1}};
  const all=[base,{...base,id:"unrelated"},child,peer];
  const groups=codeFamilies({...s,codes:all},all);
  assert.deepEqual(groups[0].codes,[base,child,peer]);
});

import {comparisonMarks,reading} from '../prototype/clipChoices';
test('a previously copied alternative appears once on the selected span without deleting either evidence record',()=>{
  const {study,code}=createAlternative(createSample('tasks'),{...altOptions,label:'check'});
  const task=study.observations[0].id;
  const original=taskMarks(study,task,'Main');
  const source=original.find(m=>m.tag.codeId==='explore')!;
  const copy=original.find(m=>m.tag.codeId===code.id)!;
  assert.notEqual(copy.clip.id,source.clip.id);
  const chosen=chooseForClip(study,source.tag.id,code.id);
  const raw=taskMarks(chosen,task,'Main');
  const visible=comparisonMarks(chosen,raw);
  assert.equal(visible.length,raw.length-1);
  const [pair]=clipPairs(chosen);
  for(const side of [0,1]){
    const projected=taskMarks(versionStudy(chosen,pair,side),task,'Main');
    assert.equal(projected.length,visible.length);
    assert.equal(projected.filter(m=>m.tag.codeId===code.id).length,side);
    assert.equal(projected.filter(m=>m.tag.codeId==='explore').length,1-side);
  }
  assert.equal(taskMarks(chosen,task,'Main').length,original.length);
  assert.deepEqual(chosen.evidence,study.evidence);
  assert.deepEqual(comparisonMarks(study,original),original);
  for(const patch of [{recordingIds:['different']},{start:source.clip.start+.001},{end:source.clip.end!+.01}]){
    const edited=raw.map(m=>m.tag.id===copy.tag.id?{...m,clip:{...m.clip,...patch}}:m);
    assert.equal(reading(comparisonMarks(chosen,edited),true).length,raw.length);
  }
});
test('a concurrent independent code stays in the original and counts once in the alternate reading',()=>{
  const study=createSample('tasks');
  const marks=taskMarks(study,study.observations[0].id,'Main');
  const first=marks[0];
  const second=marks.find(m=>m.tag.codeId==='reflect')!;
  const same=[{clip:first.clip,tag:{...first.tag,alternative:{codeId:second.tag.codeId,codeVersion:1}}},
    {tag:second.tag,clip:{...first.clip,id:second.clip.id}}];
  assert.equal(reading(same,false).length,2);
  assert.deepEqual(reading(same,true).map(m=>m.tag.codeId),['reflect']);
});

import {bookMarks,newPlan,editing,changePlan,restoreEdit,setMain,planStudy,mainFor,renamePlan} from '../prototype/codingPlans';
test('coding versions inherit the other participants and only replace the chosen assignment',()=>{
 const base=createSample('tasks'),task=base.observations[0].id;
 const a=bookMarks(base,'Main',task)[0];
 const s=newPlan(base,'Main','Revisit'),p=editing(s)!;
 assert.deepEqual(bookMarks(s,'Main',task,p),bookMarks(base,'Main',task));
 const split=changePlan(s,p,task,a.tag.id,[{codeId:'explore',start:4,end:9,recordingIds:[]},{codeId:'reflect',start:9,end:15,recordingIds:[]}]);
 assert.equal(split.assignments,base.assignments);
 assert.equal(split.evidence,base.evidence);
 assert.equal(editing(split)!.edits.length,1);
 assert.equal(observationRows(planStudy(split),filters,'explore','')[0].duration_seconds,11);
 const primary=setMain(split,'Main',p.id);
 const result=planStudy(primary);
 assert.equal(observationRows(result,filters,'explore','')[0].duration_seconds,5);
 assert.equal(observationRows(result,filters,'reflect','')[0].duration_seconds,14);
 assert.equal(observationRows(planStudy(primary,[['Main','']]),filters,'explore','')[0].duration_seconds,11);
 assert.deepEqual(observationRows(result,filters,'all','').slice(1),observationRows(base,filters,'all','').slice(1));
 assert.ok(isStudy(JSON.parse(JSON.stringify(primary))));
 assert.equal(mainFor(primary,'Main')!.id,p.id);
 const e=editing(primary)!.edits[0];
 const exclude=changePlan(primary,editing(primary)!,task,e.marks[0].tag.id,[]);
 assert.equal(observationRows(planStudy(exclude),filters,'explore','')[0].duration_seconds,0);
 assert.equal(observationRows(planStudy(exclude),filters,'reflect','')[0].duration_seconds,14);
 const restore=restoreEdit(exclude,editing(exclude)!,e.id);
 assert.deepEqual(bookMarks(restore,'Main',task,editing(restore)),bookMarks(base,'Main',task));
 assert.equal(mainFor(setMain(restore,'Main',''),'Main'),undefined);
});
test('adding new codes, changing rhythm, copying and resetting a plan do not overwrite a sibling or original',()=>{
 const s=newPlan(createSample('tasks'),'Main','V1'),p=editing(s)!,task=s.observations[0].id;
 s.codes.push({...s.codes[1],id:'new',label:'Change',stream:'Other',parentId:undefined});
 s.codes.push({...s.codes[1],id:'outside',label:'Other book',book:'Secondary',parentId:undefined});
 const m=bookMarks(s,'Main',task,p)[0],input={start:5,end:9,recordingIds:[],codeId:'new'};
 assert.throws(()=>changePlan(s,p,task,m.tag.id,[{...input,codeId:'outside'}]),/active code/);
 assert.throws(()=>changePlan(s,p,task,m.tag.id,[{...input,start:10}]),/time/);
 const revised=changePlan(s,p,task,m.tag.id,[input]);
 const second=newPlan(revised,'Main','V2');
 assert.notEqual(editing(second)!.edits[0].marks[0].tag.id,editing(revised)!.edits[0].marks[0].tag.id);
 const added=changePlan(second,editing(second)!,task,undefined,[{codeId:'retry',start:2,recordingIds:[]}]);
 assert.equal(editing(added)!.edits.length,2);
 assert.equal(added.codingPlans![0].edits.length,1);
 assert.equal(bookMarks(added,'Main',task,editing(added)).length,bookMarks(s,'Main',task).length+1);
 const later={...added,evidence:[...added.evidence,{...m.clip,id:'later',start:40,end:43}],assignments:[...added.assignments,{...m.tag,id:'later-tag',evidenceId:'later'}]};
 assert.ok(bookMarks(later,'Main',task,editing(later)).some(x=>x.tag.id==='later-tag'));
 assert.throws(()=>renamePlan(added,editing(added)!,'v1'));
 assert.throws(()=>newPlan(added,'Main','Original'));
 assert.ok(isStudy(JSON.parse(JSON.stringify(added))));
});
test('removing one recording preserves other recording targets on version-specific clips',()=>{
 const s=newPlan(createSample('tasks'),'Main','Sources'),o=s.observations[0];
 const ids=s.sessions.find(x=>x.id===o.sessionId)!.recordings.map(r=>r.id);
 const next=changePlan(s,editing(s)!,o.id,undefined,[{codeId:'retry',start:12,recordingIds:ids}]);
 detachRecordingVersions(next,new Set([o.id]),ids[0]);
 assert.deepEqual(editing(next)!.edits[0].marks[0].clip.recordingIds,ids.slice(1));
 detachRecordingVersions(next,new Set([o.id]),ids[1]);
 assert.equal(editing(next)!.edits.length,0);
 assert.ok(isStudy(next));
});
test('a named version can adopt one saved choice without counting the definition trial twice',()=>{
 const {study,code}=createAlternative(createSample('tasks'),{...altOptions,label:'change'});
 const task=study.observations[0].id,source=bookMarks(study,'Main',task)[0];
 const original=chooseForClip(study,source.tag.id,code.id);
 const next=newPlan(original,'Main','Reinterpretation',true);
 const projected=planStudy(setMain(next,'Main',editing(next)!.id));
 assert.ok(isStudy(JSON.parse(JSON.stringify(next))));
 assert.equal(projected.assignments.filter(a=>a.codeId===code.id).length,1);
 assert.equal(observationRows(projected,filters,'explore','')[0].duration_seconds,0);
 assert.equal(observationRows(projected,filters,code.id,'')[0].duration_seconds,11);
 assert.equal(observationRows(projected,filters,'all','')[0].duration_seconds,19);
});
test('removing an original recording preserves affected plan integrity and never hides a moved clip at its destination',()=>{
 const s=newPlan(createSample('tasks'),'Main','Test'),task=s.observations[0].id;
 const rec=s.sessions[0].recordings[0].id;
 const m=bookMarks(s,'Main',task)[0];
 m.clip.recordingIds=[rec];
 const revised=changePlan(s,editing(s)!,task,m.tag.id,[]);
 const moved=changeRecording(revised,rec,s.observations[3].id).next;
 assert.ok(isStudy(moved));
 assert.equal(editing(moved)!.edits.length,0);
 assert.ok(bookMarks(moved,'Main',s.observations[3].id,editing(moved)).some(x=>x.tag.id===m.tag.id));
});

import {addClipCode,swapChoice,withChoice} from '../prototype/clipChoices';
import {savePlanChoice} from '../prototype/codingPlans';

test('swapping two ordinary codes changes only the selected clip and its default analysis',()=>{
 const s=createSample('tasks'),m=bookMarks(s,'Main',s.observations[0].id)[0];
 const paired=chooseForClip(s,m.tag.id,'reflect'),a=paired.assignments.find(x=>x.id===m.tag.id)!;
 const swapped=swapChoice(paired,a);
 const next={...paired,assignments:paired.assignments.map(x=>x===a?swapped:x)};
 assert.equal(next.codes,s.codes);
 assert.equal(swapped.alternative?.codeId,'explore');
 assert.equal(swapped.codeId,'reflect');
 assert.deepEqual(next.assignments.filter(x=>x.id!==a.id),s.assignments.filter(x=>x.id!==a.id));
 assert.ok(isStudy(JSON.parse(JSON.stringify(next))));
 assert.equal(observationRows(planStudy(next),filters,'explore','')[0].duration_seconds,0);
 assert.equal(observationRows(versionStudy(next,clipPairs(next)[0],1),filters,'explore','')[0].duration_seconds,11);
 assert.equal(clipPairs(chooseForClip(next,a.id)).length,0);
});
test('adding a code from one clip creates an independent definition with no copied marks',()=>{
 const s=createSample('tasks'),source=s.codes.find(c=>c.id==='explore')!;
 const {study,code}=addClipCode(s,source,'New reading');
 assert.equal(code.variantOf,undefined);
 assert.equal(code.parentId,undefined);
 assert.equal(code.kind,source.kind);
 assert.equal(study.assignments,s.assignments);
 assert.ok(isStudy(study));
 assert.throws(()=>addClipCode(study,source,' new READING '));
});
test('a named version can swap one inherited choice without altering the original',()=>{
 const s=createSample('tasks'),task=s.observations[0].id,m=bookMarks(s,'Main',task)[0];
 const p=newPlan(s,'Main','Test');
 const updated=savePlanChoice(p,editing(p)!,m,withChoice(p,m.tag,'reflect'));
 const plan=editing(updated.study)!;
 const chosen=bookMarks(updated.study,'Main',task,plan).find(x=>x.tag.id===updated.id)!;
 const next=savePlanChoice(updated.study,plan,chosen,swapChoice(updated.study,chosen.tag)).study;
 assert.deepEqual(bookMarks(next,'Main',task),bookMarks(s,'Main',task));
 assert.equal(editing(next)!.edits.length,1);
 const primary=planStudy(setMain(next,'Main',plan.id));
 assert.equal(observationRows(primary,filters,'explore','')[0].duration_seconds,0);
 assert.equal(observationRows(versionStudy(primary,clipPairs(primary)[0],1),filters,'explore','')[0].duration_seconds,11);
 assert.ok(isStudy(JSON.parse(JSON.stringify(next))));
});

import {addReading,codingAlternatives,entries,expandLegacy,groupClips,nearby,recordRemovals,restoreCoding,relations,resolveReadings,retime,synthesize,unlink} from '../prototype/clipRelations';
function threeReadings(){
 const s=createSample('tasks'),a=s.assignments[0];
 const b=addReading(s,a,s.codes.find(c=>c.id==='reflect')!,7,17,48);
 return addReading(b,b.assignments[0],s.codes.find(c=>c.id==='help')!,9,undefined,48);
}
test('three readings keep independent intervals, point events and defaults after a JSON round trip',()=>{
 const s=threeReadings(),[id,ms]=[...relations(s)][0];
 assert.ok(isStudy(JSON.parse(JSON.stringify(s))));
 assert.deepEqual(ms.map(m=>[m.clip.start,m.clip.end]),[[4,15],[7,17],[9,undefined]]);
 const row=(n:number)=>observationRows(resolveReadings(s,[[id,ms[n].tag.id]]),filters,'all','')[0];
 assert.equal(row(0).duration_seconds,19);
 assert.equal(row(1).duration_seconds,18);
 assert.equal(row(2).duration_seconds,8);
 assert.equal(row(2).event_count,4);
 assert.equal(resolveReadings(s).assignments.length,s.assignments.length-2);
 const next=groupClips(s,ms.map(x=>x.tag.id),'choice',ms[1].tag.id);
 assert.equal(observationRows(resolveReadings(next),filters,'all','')[0].duration_seconds,18);
 assert.equal(observationRows(resolveReadings(s),filters,'all','')[0].duration_seconds,19);
});
test('keep all synthesizes a parent with union coverage and preserves current parents and events',()=>{
 const s=threeReadings(),ms=[...relations(s).values()][0];
 const kept=groupClips(s,ms.map(x=>x.tag.id),'keep');
 const parent=synthesize(kept,kept.assignments[0],'Combined');
 assert.equal(parent.codes.find(c=>c.id==='explore')?.parentId,'strategy');
 const row=observationRows(resolveReadings(parent),filters,parent.codes.at(-1)!.id,'')[0];
 assert.equal(row.duration_seconds,21);
 assert.equal(row.event_count,3);
 assert.ok(isStudy(parent));
 const copied=createAlternative(parent,{...altOptions,scope:'book',name:'Second'}).study;
 assert.equal(relations(copied).size,2);
 assert.ok(isStudy(JSON.parse(JSON.stringify(copied))));
 const copy=copied.codes.find(c=>c.book==='Second'&&c.synthesizedFrom)!;
 assert.ok(copy.synthesizedFrom!.every(id=>copied.codes.find(c=>c.id===id)?.book==='Second'));
});
test('unlink and remove preserve other evidence, archive falls back to the first active reading',()=>{
 const s=threeReadings(),ms=[...relations(s).values()][0];
 const archived={...s,codes:s.codes.map(c=>c.id==='explore'?{...c,archived:true}:c)};
 assert.ok(resolveReadings(archived).assignments.some(a=>a.id===ms[1].tag.id));
 const deleted=recordRemovals(s,removeMark(s,ms[0].tag));
 assert.equal(deleted.clipEvents!.at(-1)!.action,'Deleted mark');
 assert.equal(relations(deleted).values().next().value![0].tag.relation?.rank,0);
 const independent=unlink(deleted,ms[1].tag);
 assert.equal(relations(independent).size,0);
 assert.equal(independent.assignments.length,s.assignments.length-1);
 assert.ok(isStudy(independent));
});
test('overlap selection can span streams but not books, tasks or disjoint independent marks',()=>{
 const s=threeReadings(),ms=[...relations(s).values()][0];
 const u=unlink(s,ms[0].tag);
 u.codes.find(c=>c.id==='help')!.stream='General events';
 const a=u.assignments[0],ids=nearby(u,a).map(m=>m.tag.id);
 assert.equal(ids.length,3);
 assert.ok(isStudy(groupClips(u,ids,'choice')));
 assert.throws(()=>groupClips(u,[a.id,u.assignments[1].id],'keep'));
 assert.throws(()=>groupClips(u,[a.id,u.assignments.at(-3)!.id],'choice'));
 u.codes.find(c=>c.id==='help')!.book='Another';
 assert.throws(()=>groupClips(u,ids,'choice'));
});
test('legacy choices upgrade once and retiming a grouped shared clip leaves the other source alone',()=>{
 const s=createSample('tasks'),a=s.assignments[0];
 const v=expandLegacy(chooseForClip(s,a.id,'reflect'));
 assert.equal(expandLegacy(v),v);
 assert.equal(relations(v).size,1);
 assert.ok(isStudy(v));
 const sibling={...a,id:'independent',codeId:'reflect'};
 const kept=groupClips({...s,assignments:[...s.assignments,sibling]},[a.id,sibling.id],'keep');
 const changed=retime(kept,kept.assignments[0],'explore',6,11,48);
 const ms=entries(changed);
 assert.equal(ms[0].clip.start,6);
 assert.equal(ms.at(-1)!.clip.start,4);
 assert.ok(isStudy(changed));
});

import {codeHierarchy,workspaceRows} from '../prototype/codeGroups';
test('timeline places siblings together after their explicit parent, even when the child was created first',()=>{
 const [root,child,sibling,leaf,other]=createSample('tasks').codes;
 const grandchild={...leaf,parentId:child.id};
 const tree=codeHierarchy([grandchild,child,root,sibling,other]);
 assert.deepEqual(tree.roots.map(c=>c.id),[root.id,other.id]);
 assert.deepEqual(tree.children.get(root.id)?.map(c=>c.id),[child.id,sibling.id]);
 assert.deepEqual(tree.ordered.map(c=>c.id),[root.id,child.id,leaf.id,sibling.id,other.id]);
});
test('timeline groups children within a book regardless of legacy tracks',()=>{
 const [root,child,sibling,peer]=createSample('tasks').codes;
 const codes=[root,{...child,book:'Another book'},{...sibling,stream:'Another stream'},{...peer,variantOf:{id:root.id,version:root.version}}];
 assert.deepEqual(codeHierarchy(codes).roots,[codes[0],codes[1],codes[3]]);
 assert.deepEqual(codeHierarchy(codes).children.get(root.id),[codes[2]]);
});
test('workspace separates identical streams in two books, preserving the alternative group in each',()=>{
 const book=createAlternative(threeReadings(),{...altOptions,scope:'book',name:'Second'}).study;
 for(const name of ['Main','Second']){
   const rows=workspaceRows(book,name,book.evidence,'stream');
   assert.ok(rows.length);
   assert.ok(rows.every(r=>r.book===name&&r.codes.every(c=>bookOf(c)===name)));
   const marks=rows.flatMap(r=>r.marks);
   assert.equal(marks.filter(m=>book.assignments.find(a=>a.id===m.assignmentId)?.relation?.kind==='choice').length,3);
   assert.equal(new Set(marks.map(m=>m.assignmentId)).size,marks.length);
   const a=book.assignments.find(a=>a.id===marks[0].assignmentId)!;
   assert.ok(nearby(book,a).every(m=>bookOf(m.code)===name));
 }
});
test('by codebook keeps alternatives with their primary, by code keeps their original labels',()=>{
 const s=threeReadings();
 const members=[...relations(s).values()][0];
 s.codes=s.codes.map(c=>c.id===members[1].code.id?{...c,stream:'Reflection'}:c);
 const rows=workspaceRows(s,'Main',s.evidence,'stream');
 const group=new Set(members.map(m=>m.tag.id));
 assert.deepEqual(rows.map(r=>r.label),['Main']);
 assert.equal(rows[0].marks.filter(m=>group.has(m.assignmentId)).length,3);
 const codes=workspaceRows(s,'Main',s.evidence,'code');
 for(const m of members)assert.ok(codes.find(r=>r.key===m.code.id)!.marks.some(x=>x.assignmentId===m.tag.id));
});
test('editing legacy shared evidence preserves other books and prevents cross-book recoding',()=>{
 const s=createSample('tasks'),a=s.assignments[0];
 const other={...s.codes.find(c=>c.id===a.codeId)!,id:'other',book:'Second',parentId:undefined};
 const b={...a,id:'otherMark',codeId:other.id};
 const shared={...s,codes:[...s.codes,other],assignments:[...s.assignments,b]};
 assert.throws(()=>retime(shared,a,other.id,6,11,48));
 const edited=retime(shared,a,a.codeId,6,11,48);
 assert.equal(entries(edited).find(m=>m.tag.id===a.id)!.clip.start,6);
 assert.equal(entries(edited).find(m=>m.tag.id===b.id)!.clip.start,4);
 assert.throws(()=>groupClips(shared,[a.id,b.id],'choice'));
});

import {matchingOverlap} from '../prototype/clipRelations';
test('reusing a matching overlap keeps its assignment, timing and recording scope',()=>{
 const s=threeReadings(),g=[...relations(s).values()][0];
 const free=unlink(s,g[0].tag);
 const list=nearby(free,free.assignments[0]),a=list[0],b=list.find(x=>x.code.id==='reflect')!;
 const found=matchingOverlap(list,a,b.code,7,17)!;
 assert.equal(found.tag.id,b.tag.id);
 assert.equal(matchingOverlap(list,a,b.code,7,16),undefined);
 assert.equal(matchingOverlap([{...b,clip:{...b.clip,recordingIds:['other']}}],a,b.code,7,17),undefined);
 assert.equal(matchingOverlap(g,g[0],b.code,7,17),undefined);
 const next=groupClips(free,[a.tag.id,found.tag.id],'choice',a.tag.id);
 assert.equal(next.assignments.length,free.assignments.length);
 assert.equal(next.evidence.length,free.evidence.length);
 assert.ok(isStudy(next));
});
test('keeping a pair then choosing the other primary leaves the third overlapping mark alone',()=>{
 const s=threeReadings(),g=[...relations(s).values()][0];
 const free=unlink(s,g[0].tag),[a,b,c]=g.map(m=>m.tag.id);
 const kept=groupClips(free,[a,b],'keep',a);
 const alt=groupClips(kept,[a,b],'choice',b);
 assert.equal(resolveReadings(kept).assignments.length,free.assignments.length);
 assert.ok(resolveReadings(alt).assignments.some(m=>m.id===b));
 assert.ok(!resolveReadings(alt).assignments.some(m=>m.id===a));
 assert.ok(alt.assignments.some(m=>m.id===c&&!m.relation));
 assert.ok(isStudy(alt));
});

import {setClipParent} from '../prototype/clipRelations';
import {parentsFor,distinctCodes,detachParent} from '../prototype/clipParents';
test('a code can be a clip alternative without acquiring a parent or changing its other uses',()=>{
 const s=threeReadings();
 const [main,other]=[...relations(s).values()][0];
 const id=main.code.id;
 const changed=detachParent(s,id);
 assert.equal(changed.codes.find(c=>c.id===id)?.parentId,undefined);
 assert.equal(changed.revisions.length,s.revisions.length+1);
 assert.deepEqual(changed.assignments,s.assignments);
 assert.deepEqual(changed.evidence,s.evidence);
 const regrouped=groupClips(changed,[main.tag.id,other.tag.id],'choice',other.tag.id);
 assert.ok(regrouped.assignments.find(a=>a.id===main.tag.id)?.relation?.rank);
 assert.deepEqual(regrouped.codes,changed.codes);
 assert.equal(detachParent(regrouped,id),regrouped);
 assert.ok(isStudy(JSON.parse(JSON.stringify(regrouped))));
});
test('removing one parent keeps the code’s own children and preserves all clip choices',()=>{
 const s=threeReadings();
 const nested=setClipParent(s,s.assignments[0],'explore');
 const changed=detachParent(nested,'explore');
 assert.equal(changed.codes.find(c=>c.id==='explore')?.parentId,undefined);
 assert.equal(changed.codes.find(c=>c.id==='reflect')?.parentId,'explore');
 assert.deepEqual(changed.assignments,s.assignments);
 assert.ok(isStudy(changed));
});
test('a clip choice can promote a member, reverse that edge, or reuse a third parent without changing readings',()=>{
 const base=createSample('tasks');
 const s=addReading(base,base.assignments[0],base.codes.find(c=>c.id==='reflect')!,7,17,48);
 const a=s.assignments[0],group=[...relations(s).values()][0];
 assert.deepEqual(parentsFor(s,distinctCodes(group)).map(c=>c.id),['strategy']);
 const p=setClipParent(s,a,'explore');
 assert.equal(p.codes.find(c=>c.id==='reflect')!.parentId,'explore');
 assert.equal(p.codes.find(c=>c.id==='explore')!.parentId,'strategy');
 assert.deepEqual(resolveReadings(p).assignments,resolveReadings(s).assignments);
 assert.equal(p.revisions.length,s.revisions.length+1);
 assert.ok(isStudy(JSON.parse(JSON.stringify(p))));
 const reverse=setClipParent(p,a,'reflect');
 assert.equal(reverse.codes.find(c=>c.id==='reflect')!.parentId,'strategy');
 assert.equal(reverse.codes.find(c=>c.id==='explore')!.parentId,'reflect');
 assert.ok(isStudy(reverse));
 const moved=setClipParent(reverse,a,'retry');
 assert.ok(['explore','reflect'].every(id=>moved.codes.find(c=>c.id===id)!.parentId==='retry'));
 assert.equal(moved.assignments,s.assignments);
 assert.equal(moved.evidence,s.evidence);
 assert.ok(isStudy(moved));
 const summary=synthesize(s,a,'Joint strategy');
 assert.deepEqual(summary.codes.at(-1)!.synthesizedFrom,['explore','reflect']);
 assert.ok(isStudy(summary));
});
test('kept marks can share a parent across the book, excluding invalid targets and cyclic hierarchies',()=>{
 const s=threeReadings(),ms=[...relations(s).values()][0];
 const kept=groupClips(s,ms.map(m=>m.tag.id),'keep');
 const a=kept.assignments[0],p=setClipParent(kept,a,'explore');
 assert.ok(isStudy(p));
 assert.equal(resolveReadings(p).assignments.length,kept.assignments.length);
 assert.equal(p.codes.find(c=>c.id==='help')!.parentId,'explore');
 for(const invalid of [{archived:true},{book:'Other'},{parentId:'explore'}]){
   const draft={...kept,codes:kept.codes.map(c=>c.id==='retry'?{...c,...invalid}:c)};
   assert.throws(()=>setClipParent(draft,a,'retry'));
 }
 const mixed={...kept,codes:kept.codes.map(c=>c.id==='help'?{...c,stream:'Other'}:c)};
 assert.equal(setClipParent(mixed,a,'explore').codes.find(c=>c.id==='help')!.parentId,'explore');
 const summary=synthesize(mixed,a,'Summary');
 assert.ok(isStudy(summary));
 assert.equal(summary.codes.find(c=>c.id==='reflect')!.parentId,'strategy');
});
test('extending an existing summary keeps its other children and clip decisions',()=>{
 const s=threeReadings(),ms=[...relations(s).values()][0];
 const pair=groupClips(s,ms.slice(0,2).map(m=>m.tag.id),'choice');
 const summary=synthesize(pair,pair.assignments[0],'Joint strategy');
 const full=groupClips(summary,ms.map(m=>m.tag.id),'choice');
 const updated=setClipParent(full,full.assignments[0],summary.codes.at(-1)!.id);
 assert.deepEqual(updated.codes.at(-1)!.synthesizedFrom,['explore','reflect','help']);
 assert.equal(updated.codes.at(-1)!.version,2);
 assert.deepEqual(updated.assignments,full.assignments);
 assert.ok(isStudy(updated));
});
test('legacy definition trials can become clip parents without losing their provenance',()=>{
 const base=createSample('tasks');
 const {study:s,code}=createAlternative(base,{...altOptions,label:'change'});
 const source=s.assignments[0],trial=s.assignments.find(a=>a.codeId===code.id)!;
 const pair=groupClips(s,[source.id,trial.id],'choice');
 const promoted=setClipParent(pair,pair.assignments[0],code.id);
 assert.equal(promoted.codes.find(c=>c.id==='explore')?.parentId,code.id);
 assert.deepEqual(promoted.codes.find(c=>c.id===code.id)?.variantOf,code.variantOf);
 assert.equal(resolveReadings(planStudy(promoted)).assignments.some(a=>a.id===trial.id),false);
 assert.ok(isStudy(promoted));
});

import {applyPlayback,initialPlayback,playbackRates,seekRecording,volumeAt} from '../prototype/playback';
test('scrubbing skips busy preview seeks but commits the final recording offset at the chosen speed',()=>{
 const media={muted:false,volume:1,currentTime:4,duration:35,seeking:true,defaultPlaybackRate:1,playbackRate:1};
 applyPlayback(media,{...initialPlayback,rate:2},true);
 seekRecording(media,20,3,true);
 assert.equal(media.currentTime,4);
 seekRecording(media,9,3,false);
 assert.equal(media.currentTime,12);
 assert.equal(media.playbackRate,2);
 media.seeking=false;
 seekRecording(media,2,-3,true);
 assert.equal(media.currentTime,0);
 seekRecording(media,34,3,false);
 assert.equal(media.currentTime,35);
});
test('volume zero remembers the listening level and moving the slider restores sound',()=>{
 const quiet=volumeAt(initialPlayback,37);
 const muted=volumeAt(quiet,0);
 assert.deepEqual(muted,{rate:1,volume:37,muted:true});
 assert.deepEqual(volumeAt(muted,65),{rate:1,volume:65,muted:false});
 const media={muted:false,volume:1,playbackRate:1,defaultPlaybackRate:1};
 applyPlayback(media,muted,true);
 assert.ok(media.muted);
 applyPlayback(media,{...muted,muted:false},true);
 assert.equal(media.volume,.37);
 assert.equal(media.muted,false);
});
test('only the active source is audible, speed applies to all recordings and never changes the playhead',()=>{
 const media=[0,2].map(offset=>({muted:false,volume:1,currentTime:12+offset,defaultPlaybackRate:1,playbackRate:1}));
 assert.deepEqual(playbackRates,[0.5,1,1.5,2]);
 assert.equal(initialPlayback.rate,1);
 for(const rate of playbackRates){
   for(const active of [0,1]){
     media.forEach((m,i)=>applyPlayback(m,{rate,volume:55,muted:false},i===active));
     assert.deepEqual(media.map(m=>m.muted),[active!==0,active!==1]);
     assert.ok(media.every(m=>m.playbackRate===rate&&m.defaultPlaybackRate===rate&&m.volume===.55));
     assert.deepEqual(media.map(m=>m.currentTime),[12,14]);
   }
 }
});

import {playableWindow,previewRange,saveExcerpt,initialClip,clipDetailWindow} from '../prototype/evidencePlayback';
import {linkedClips,setClipLink} from '../prototype/workspaceData';

test('clip preview respects task boundaries, offsets, and context around a point',()=>{
  const study=createSample('tasks'),o=study.observations[0],r=study.sessions[0].recordings[1];
  const limits=playableWindow(o,r,22);
  assert.deepEqual(limits,{start:0,end:20});
  assert.deepEqual(playableWindow(o,{...r,offset:-3},99),{start:3,end:48});
  assert.deepEqual(previewRange(study.evidence[0],limits),{start:4,end:15});
  assert.deepEqual(previewRange(study.evidence[2],limits),{start:18,end:20});
  assert.equal(previewRange(study.evidence[1],limits),undefined);
  assert.deepEqual(previewRange({...study.evidence[2],start:.5},limits),{start:0,end:3.5});
});
test('a saved excerpt survives a backup and leaves coding, timestamps and analysis unchanged',()=>{
  const s=createSample('tasks'),e=s.evidence[0],r=s.sessions[0].recordings[1];
  const excerpt={recordingId:r.id,title:'Check route',start:8.1,end:9.25};
  const copy=saveExcerpt(s,e.id,excerpt);
  assert.ok(isStudy(JSON.parse(JSON.stringify(copy))));
  assert.deepEqual(copy.evidence[0],{...e,excerpt});
  assert.equal(copy.assignments,s.assignments);
  assert.deepEqual(observationRows(copy,filters,'strategy',''),observationRows(s,filters,'strategy',''));
  assert.deepEqual(previewRange(copy.evidence[0],{start:0,end:48}),{start:8.1,end:9.25});
  assert.equal(saveExcerpt(copy,e.id).evidence[0].excerpt,undefined);
  assert.throws(()=>saveExcerpt(s,e.id,{...excerpt,end:8}));
  assert.throws(()=>saveExcerpt(s,e.id,{...excerpt,end:49}));
  assert.throws(()=>saveExcerpt(s,e.id,{...excerpt,recordingId:'missing'}));
});
test('evidence can link to multiple outcomes, unlink independently, and never cross tasks',()=>{
  let s=createSample('tasks');
  const [o,other]=s.observations,id=s.evidence[0].id,r=s.sessions[0].recordings[0].id;
  const value={colors:[],note:'A result',evidenceIds:[]};
  for(const key of ['trial','new-submission',r])s=saveOutcome(s,o,key,value);
  const extra='submission:'+s.observations[0].additionalSubmissions![0].id;
  assert.equal(linkedClips(s,s.observations[0]).size,0);
  for(const key of ['trial',extra,r])s=setClipLink(s,o.id,id,key,true);
  assert.deepEqual([...linkedClips(s,s.observations[0])],[id]);
  s=setClipLink(s,o.id,id,'trial',false);
  assert.deepEqual(s.observations[0].outcome!.evidenceIds,[]);
  assert.equal(observationRows(s,filters,'','')[0].linked_clips,id);
  assert.throws(()=>setClipLink(s,other.id,id,'trial',true));
  assert.ok(isStudy(s));
  s=removeEvidence(s,id);
  assert.equal(linkedClips(s,s.observations[0]).size,0);
  assert.ok(isStudy(s));
});

import {collectEvidence,evidenceTotals,evidenceCSV,videoMatches,textSource} from '../prototype/sourceEvidence';
import {activeStreams as videoStreams} from '../prototype/streamReviews';
test('text excerpts retain source and scope across a backup without changing video metrics',()=>{
 const s=upgradeMaterials(createSample('tasks')),o=s.observations[0],tag=s.assignments[0];
 const m=taskTranscriptMaterials(s,o.participantId)[0],cue=materialCues(s,m)[0];
 const before=observationRows(s,filters,'all','');
 const a={id:'q',quote:cue.text,from:0,to:cue.text.length,codeId:tag.codeId,codeVersion:1,taskId:o.id,cueId:cue.id,start:cue.start,end:cue.end,text:'Live comment',assignmentId:tag.id};
 const t=patchMaterial(s,m,{annotations:[a]});
 const interview:Material={kind:'text',role:'transcript',src:'',path:'folder/results.txt',label:'Debrief',text:'I compared the options.',participantId:o.participantId,id:'debrief',scope:'participant',materialRole:'interview',context:'independent',
   annotations:[{id:'answer',quote:'I compared the options.',text:'Retrospective',codeId:tag.codeId,codeVersion:1,assignmentId:tag.id},{id:'n',text:'Note with no code'}]};
 const restored:Study=JSON.parse(JSON.stringify(patchMaterial(t,interview,{})));
 assert.ok(isStudy(restored));
 const rows=collectEvidence(restored,{participant:o.participantId});
 assert.equal(rows.filter(r=>r.source==='Interview'&&r.code).length,1);
 assert.equal(rows.find(r=>r.source==='Interview')!.task,undefined);
 assert.equal(rows.find(r=>r.source==='Transcript')!.task!.id,o.id);
 assert.deepEqual(evidenceTotals(rows),{clips:evidenceTotals(collectEvidence(s,{participant:o.participantId})).clips,quotes:2,linked:2,notes:1});
 assert.deepEqual(observationRows(restored,filters,'all',''),before);
 assert.equal(collectEvidence(restored,{participant:'P02'}).some(r=>r.material),false);
 assert.equal(collectEvidence(restored,{task:s.observations[2].task}).some(r=>r.source==='Transcript'),false);
 assert.equal(collectEvidence(restored,{condition:o.condition,tags:['visual']}).some(r=>r.material),false);
 const csv=evidenceCSV(rows.filter(r=>r.source==='Interview'),rows);
 assert.match(csv,/results.txt/);assert.match(csv,/Retrospective/);assert.match(csv,/Screen recording/);assert.doesNotMatch(csv,/Live comment/);
});
test('suggestions require the same participant, recording, code and overlapping time, including point events',()=>{
 const s=upgradeMaterials(createSample('tasks')),o=s.observations[0],m=taskTranscriptMaterials(s,'P01')[0];
 const a={id:'a',quote:'speech',text:'',start:4,end:15,codeId:'explore',codeVersion:1,assignmentId:s.assignments[0].id};
 assert.equal(videoMatches(s,m,a,o).length,1);
 assert.equal(videoMatches(s,m,{...a,codeId:'help',start:20,end:24},o).length,1);
 assert.equal(videoMatches(s,m,{...a,codeId:'help',end:20},o).length,0);
 assert.equal(videoMatches(s,m,{...a,start:15,end:17},o).length,0);
 assert.equal(videoMatches(s,m,a,s.observations[3]).length,0);
 s.evidence[0].recordingIds=[s.sessions[0].recordings[1].id];
 assert.equal(videoMatches(s,m,a,o).length,0);
 const t=patchMaterial(s,m,{annotations:[a]});
 const row=collectEvidence(t).find(r=>r.annotation)!;
 assert.ok(row.stale);assert.deepEqual(row.links,[]);
 t.assignments=t.assignments.filter(x=>x.id!==a.assignmentId);
 assert.equal(collectEvidence(t).find(r=>r.annotation)?.quote,'speech');
});
test('text-only codes stay out of video review, and participant notes do not enter the report',()=>{
 const s=upgradeMaterials(createSample('tasks')),before=videoStreams(s);
 s.codes.push({...s.codes[0],id:'written',label:'Motivation',textOnly:true,book:'Text',stream:'Experience'});
 const m:Material={participantId:'P01',id:'research',kind:'text',role:'transcript',label:'reasons.txt',path:'reasons.txt',src:'',materialRole:'interview',scope:'participant',text:'=a',
   annotations:[{id:'a',quote:'=a',codeVersion:1,codeId:'written',text:''}]};
 s.workspaceNotes=[{id:'private',participantId:'P01',text:'private remark'}];
 const updated=patchMaterial(s,m,{});
 assert.equal(textSource(m),'Interview');assert.deepEqual(videoStreams(updated),before);
 const rows=collectEvidence(updated);assert.equal(rows.filter(r=>r.code?.id==='written').length,1);
 assert.doesNotMatch(evidenceCSV(rows,rows),/private remark/);
 assert.match(evidenceCSV(rows,rows),/'=a/);
});

import {saveExcerptLinks,excerptTime,linkIds,clipOptions,groupEvidence,allowsText} from '../prototype/sourceEvidence';
test('many-to-many links keep independent times, group once, and round-trip without changing clip metrics',()=>{
 const s=upgradeMaterials(createSample('tasks')),o=s.observations[0],m=taskTranscriptMaterials(s,'P01')[0];
 const cue=materialCues(s,m)[0],tag=s.assignments[0];
 const a={id:'qa',text:'note',quote:cue.text,codeId:tag.codeId,codeVersion:1,taskId:o.id,cueId:cue.id,start:4.5,end:8,customTime:true,assignmentIds:[tag.id,tag.id]};
 const next=saveExcerptLinks(s,m,a,o,{recordingId:m.recordingId!,start:30,end:33});
 const second=next.assignments.at(-1)!;
 assert.equal(next.assignments.length,s.assignments.length+1);
 assert.deepEqual(excerptTime(a,cue),{start:4.5,end:8});
 assert.deepEqual(excerptTime({...a,customTime:false},cue),{start:cue.start,end:cue.end});
 assert.deepEqual(clipOptions(next,m,a,o).map(x=>x.overlap),[true,false]);
 const interview:Material={kind:'text',role:'transcript',src:'',path:'interview.txt',label:'Debrief',text:'I looked twice.',participantId:o.participantId,id:'debrief',scope:'participant',materialRole:'interview',context:'independent'};
 const b={id:'b',text:'',quote:interview.text,codeId:tag.codeId,codeVersion:1,assignmentIds:[tag.id,second.id]};
 const restored:Study=JSON.parse(JSON.stringify(saveExcerptLinks(next,interview,b,o)));
 assert.ok(isStudy(restored));
 const rows=collectEvidence(restored,{observationId:o.id}),groups=groupEvidence(rows);
 assert.equal(groups[0].length,4);
 assert.equal(groups.flat().length,rows.length);
 assert.deepEqual(evidenceTotals(groups[0]),{clips:2,quotes:2,linked:2,notes:0});
 assert.deepEqual(rows.find(r=>r.source==='Transcript')!.links,[tag.id,second.id]);
 assert.equal(rows.find(r=>r.source==='Transcript')!.range,'00:04.5–00:08');
 assert.deepEqual(observationRows(restored,filters,'all',''),observationRows(next,filters,'all',''));
 const csv=evidenceCSV(groups[0],rows);
 assert.ok(csv.includes(tag.id+' | '+second.id));
 assert.ok(csv.includes(m.id+'/qa | debrief/b'));
 const unlinked=saveExcerptLinks(restored,m,{...a,start:25,end:27,assignmentIds:[second.id]},o);
 const updated=collectEvidence(unlinked,{observationId:o.id});
 assert.deepEqual(updated.find(r=>r.source==='Transcript')!.links,[second.id]);
 assert.deepEqual(updated.find(r=>r.source==='Interview')!.links,[tag.id,second.id]);
 assert.deepEqual(unlinked.evidence,restored.evidence);
 assert.equal(collectEvidence(removeEvidence(unlinked,second.evidenceId)).find(r=>r.source==='Transcript')?.stale,true);
});
test('shared codes, legacy links and source restrictions validate independently of overlap',()=>{
 const s=upgradeMaterials(createSample('tasks')),o=s.observations[0],m=taskTranscriptMaterials(s,'P01')[0],tag=s.assignments[0];
 const code=s.codes.find(c=>c.id===tag.codeId)!;
 const a={id:'a',quote:'speech',text:'',codeId:code.id,codeVersion:code.version,taskId:o.id,start:20,end:22,assignmentId:tag.id};
 assert.deepEqual(linkIds(a),[tag.id]);
 assert.deepEqual(linkIds({...a,assignmentIds:[]}),[]);
 assert.equal(allowsText(code,m),true);
 assert.equal(allowsText({...code,textSources:['Interview']},m),false);
 assert.equal(videoMatches(s,m,a,o).length,0);
 assert.equal(collectEvidence(saveExcerptLinks(s,m,a,o)).find(r=>r.annotation)!.links?.length,1);
 assert.throws(()=>saveExcerptLinks(s,m,{...a,assignmentId:s.assignments.find(t=>t.codeId!==a.codeId)!.id},o));
 assert.throws(()=>saveExcerptLinks(s,m,a,s.observations[3]));
 assert.throws(()=>saveExcerptLinks(s,m,{...a,customTime:true,end:19},o));
 assert.throws(()=>saveExcerptLinks(s,m,a,o,{recordingId:m.recordingId!,recordingIds:s.sessions[0].recordings.map(r=>r.id),start:4,end:15}));
 assert.throws(()=>saveExcerptLinks(s,m,a,o,{recordingId:'wrong',start:18,end:19}));
 assert.throws(()=>saveExcerptLinks({...s,codes:[{...code,textSources:[]}]},m,a,o));
});

import {setExcerptClipLink} from '../prototype/sourceEvidence';
test('Evidence can link later actions directly and unlink individually without touching excerpt or clip times',()=>{
 const s=upgradeMaterials(createSample('tasks')),o=s.observations[0],m=taskTranscriptMaterials(s,'P01')[0],cue=materialCues(s,m)[0];
 const a={id:'phrase',quote:cue.text,text:'memo',start:0.65,end:5,customTime:true,codeId:'help',codeVersion:1,taskId:o.id,cueId:cue.id};
 const base=patchMaterial(s,m,{annotations:[a]});
 const matches=clipOptions(base,m,a,o);
 assert.equal(matches.length,2);
 assert.ok(matches.every(x=>!x.overlap));
 const [first,second]=matches.map(x=>x.tag.id);
 const toggle=(study:Study,id:string,linked=true)=>setExcerptClipLink(study,m.id,a.id,o,id,linked);
 assert.deepEqual(collectEvidence(base).find(r=>r.annotation)?.links,[]);
 const both=toggle(toggle(toggle(base,first),first),second);
 const quote=collectEvidence(both).find(r=>r.annotation)!;
 assert.equal(quote.range,'00:00.65–00:05');
 assert.deepEqual(quote.links,[first,second]);
 assert.deepEqual(both.evidence,base.evidence);
 assert.deepEqual(both.assignments,base.assignments);
 assert.deepEqual(collectEvidence(toggle(both,first,false)).find(r=>r.annotation)?.links,[second]);
 assert.throws(()=>toggle(base,s.assignments[0].id));
 assert.throws(()=>setExcerptClipLink(base,m.id,a.id,s.observations[3],first,true));
 assert.ok(isStudy(both));
});

import {codedIds,recordingLabel,preferredSources,compactFileName,shortRecording} from '../prototype/recordingEvidence';
import {evidenceForRecording} from '../prototype/sourceEvidence';
test('a transcript belongs to its recording even when its linked clip covers two same-named cameras',()=>{
 const s=upgradeMaterials(createSample('tasks')),o=s.observations[0],rs=s.sessions[0].recordings,[one,two]=rs;
 one.label=two.label='recording.mp4';
 one.path='screen/recording.mp4';two.path='face/recording.mp4';
 const tag=s.assignments[0],base=taskTranscriptMaterials(s,'P01')[0];
 const m:Material={...base,id:'camera2-script',recordingId:two.id,transcriptSessionId:undefined,materialRole:'transcript',
   text:'1\n00:00:02,000 --> 00:00:05,000\nTesting\n',textMode:'timed'};
 const a={id:'camera2-excerpt',quote:'Testing',text:'',start:2,end:5,customTime:true,codeId:tag.codeId,codeVersion:1,taskId:o.id,assignmentIds:[tag.id]};
 const scoped=saveExcerptLinks(s,m,a,o,{recordingId:two.id,recordingIds:[two.id],start:4,end:15});
 assert.deepEqual(scoped.evidence.at(-1)!.recordingIds,[two.id]);
 assert.equal(clipOptions(s,{...m,recordingId:undefined},a,o).length,0);
 const targets=[two.id];
 assert.throws(()=>saveExcerptLinks(s,m,a,o,{recordingId:two.id,recordingIds:[one.id],start:30,end:33}),/Code on/);
 const next=saveExcerptLinks(s,m,a,o,{recordingId:two.id,recordingIds:targets,start:30,end:33});
 targets[0]=one.id;
 const clip=next.evidence.at(-1)!;
 assert.deepEqual(clip.recordingIds,[two.id]);
 assert.deepEqual(clip.mediaTimes?.map(t=>t.recordingId),[two.id]);
 assert.equal(clipOptions(next,base,a,o).some(x=>x.clip.id===clip.id),false);
 const rows=collectEvidence(next,{observationId:o.id}),q=rows.find(r=>r.annotation?.id===a.id)!;
 assert.deepEqual(q.recordingIds,[two.id]);
 assert.equal(q.recording,'#2 · face/recording.mp4');
 assert.equal(q.links?.length,2);
 const shared=rows.find(r=>r.id===tag.id)!;
 assert.equal(shared.recording,'#1 · screen/recording.mp4 + #2 · face/recording.mp4');
 assert.deepEqual(preferredSources(shared.recordingIds,q.recordingIds[0]),[two.id]);
 const screen=evidenceForRecording(rows,o.sessionId,one.id);
 assert.ok(screen.some(r=>r.id===tag.id));
 assert.ok(!screen.some(r=>r.id===q.id||r.clip?.id===clip.id));
 assert.equal(evidenceForRecording(rows,o.sessionId,two.id).find(r=>r.id===q.id)?.links?.length,2);
 assert.ok(evidenceCSV([q],rows).includes(one.id+' + '+two.id));
 assert.ok(!evidenceCSV(screen,screen).includes('Testing'));
 assert.equal(recordingLabel(rs,two.id),'#2 · face/recording.mp4');
 assert.deepEqual(codedIds(rs,{...clip,recordingIds:undefined}),[two.id]);
 assert.deepEqual(codedIds(rs,{...clip,recordingIds:undefined,mediaTimes:undefined}),[]);
 assert.deepEqual(codedIds([one],{...clip,recordingIds:undefined,mediaTimes:undefined}),[one.id]);
});

import {independentCodes,codeUsage,groupUsage,usageCounts,reviewTasks,restoreDraft} from '../prototype/codeUsage';
test('old definition trials become independent codes, preserving only explicit clip decisions and provenance',()=>{
 const base=upgradeMaterials(createSample('tasks'));
 const {study,code}=createAlternative(base,{...altOptions,label:'check'});
 const main=study.assignments[0],trial=study.assignments.find(a=>a.codeId===code.id)!;
 const pair=groupClips(study,[main.id,trial.id],'choice');
 const before=JSON.stringify(pair);
 const next=independentCodes(pair);
 assert.equal(JSON.stringify(pair),before);
 assert.ok(isStudy(JSON.parse(JSON.stringify(next))));
 assert.equal(independentCodes(next),next);
 assert.deepEqual(next.revisions,pair.revisions);
 assert.deepEqual(next.assignments,pair.assignments);
 assert.deepEqual(next.evidence,pair.evidence);
 assert.equal(next.codes.find(c=>c.id===code.id)?.variantOf,undefined);
 assert.equal(next.codes.find(c=>c.id===main.codeId)?.parentId,base.codes.find(c=>c.id===main.codeId)?.parentId);
 const uses=codeUsage(next,code);
 assert.equal(uses.filter(u=>u.role==='Alternative').length,1);
 assert.ok(uses.some(u=>u.role==='Independent'&&u.participant!=='P01'));
 assert.equal(relations(next).size,1);
 const resolved=resolveReadings(planStudy(next));
 assert.ok(!resolved.assignments.some(a=>a.id===trial.id));
 assert.equal(resolved.assignments.filter(a=>a.codeId===code.id).length,uses.length-1);
 assert.equal(reviewTasks(next,code,'stale').length>0,true);
 const legacy=independentCodes(chooseForClip(study,main.id,code.id));
 assert.equal(legacy.assignments.length,study.assignments.length);
 assert.equal(relations(legacy).size,1);
});
test('direct usage keeps participants, versions, recording sources and child totals distinct',()=>{
 const s=upgradeMaterials(createSample('tasks')),o=s.observations[0],code=s.codes.find(c=>c.id==='explore')!;
 const parent=s.codes.find(c=>c.id===code.parentId)!;
 const m=taskTranscriptMaterials(s,o.participantId)[0];
 const next=saveExcerptLinks(s,m,{id:'qv-usage',text:'note',quote:'excerpt',start:4,end:5,codeId:code.id,codeVersion:1,taskId:o.id,assignmentIds:[s.assignments[0].id]},o);
 const uses=codeUsage(next,code),counts=usageCounts(uses);
 assert.equal(counts.participants,groupUsage(uses).length);
 assert.equal(counts.clips,versionUsage(next,code).clips);
 assert.equal(counts.quotes,1);
 assert.equal(uses.find(r=>r.source==='Transcript')?.ids[0],m.recordingId);
 assert.equal(uses.find(r=>r.id===s.assignments[0].id)?.ids.length,2);
 assert.ok(!codeUsage(next,parent).some(u=>uses.some(r=>r.id===u.id)));
 assert.equal(codeUsage(next,{...code,archived:true}).length,uses.length);
 const many=Array.from({length:250},(_,i)=>({...uses[0],participant:'P'+(250-i)}));
 assert.equal(groupUsage(many)[9][0],'P10');
 assert.equal(usageCounts(many).participants,250);
});
test('restoring a former definition proposes only safe changes and cannot reinstate an invalid parent',()=>{
 const s=createSample('tasks'),code=s.codes.find(c=>c.id==='explore')!;
 const parent=s.codes.find(c=>c.id===code.parentId)!;
 const old={...code,label:'Old name',parentId:undefined,archived:true,version:1};
 const result=restoreDraft(s,{...code,version:4},old);
 assert.equal(result.parentId,undefined);
 assert.equal(result.version,4);
 assert.equal(result.archived,false);
 assert.equal(result.label,'Old name');
 assert.equal(restoreDraft(s,parent,{...parent,parentId:code.id}).parentId,parent.parentId);
 assert.equal(restoreDraft(s,code,{...code,parentId:'missing'}).parentId,code.parentId);
 assert.throws(()=>restoreDraft(s,code,parent));
});

import {isKeyRevision,revisionSummary} from '../prototype/revisionData';
import {clipActionKind} from '../prototype/clipRelations';

test('key changes show actual names and parents, preserving minor edits and original evidence revisions',()=>{
  const s=colorStudy(),initial={...s.codes[0],parentId:undefined},parent=s.codes[1];
  const rename={...initial,label:'Exploration',version:2};
  const moved={...rename,parentId:parent.id,version:3};
  const recolor={...moved,color:'#ABCDEF',version:4};
  const latest={...recolor,definition:'Look for another option',version:5};
  const snapshots=[initial,rename,moved,recolor,latest];
  s.codes[0]=latest;
  s.revisions=snapshots.map((after,i)=>({id:'r'+i,at:'2026-12-1'+i,codeId:initial.id,reason:'review',before:snapshots[i-1]??null,after}));
  const revisions=versionsOf(s,latest);
  assert.deepEqual(revisions.filter(v=>isKeyRevision(v,5)).map(v=>v.code.version),[1,2,3,5]);
  assert.ok(isKeyRevision(revisions[3],4));
  assert.equal(revisionSummary(s,revisions[1]),'Name · '+initial.label+' → Exploration');
  assert.equal(revisionSummary(s,revisions[2]),'Parent · None → '+parent.label);
  assert.equal(revisionSummary(s,revisions[3]),'Recolored');
  const clip=codeUsage(s,latest)[0];
  assert.equal(clip.version,1);
  assert.ok(revisions.every(v=>!/(?:^| )v[0-9]+/.test(revisionSummary(s,v))));
  assert.deepEqual(versionsOf(s,latest).map(v=>v.code.version),[1,2,3,4,5]);
});

test('current groups and earlier grouping actions stay separate with multiple alternatives and recording sources',()=>{
  const s=upgradeMaterials(threeReadings()),members=[...relations(s).values()][0];
  const [a,b,c]=members;
  const use=codeUsage(s,b.code).find(r=>r.id===b.tag.id)!;
  assert.equal(use.role,'Alternative');
  assert.equal(use.primaryLabel,a.code.label);
  assert.equal(use.peers,c.code.label);
  const kept=groupClips(s,members.map(m=>m.tag.id),'keep');
  const split=unlink(kept,kept.assignments.find(r=>r.id===a.tag.id)!,true);
  assert.equal(codeUsage(split,a.code).find(r=>r.id===a.tag.id)?.role,'Independent');
  const log=split.clipEvents!;
  assert.equal(log.filter(e=>clipActionKind(e.action)==='keep').length,1);
  assert.ok(log.filter(e=>clipActionKind(e.action)==='choice').length>=1);
  assert.equal(clipActionKind(log.at(-1)!.action),undefined);
  assert.ok(log.at(-2)!.items[0].source?.includes('#1'));
  assert.ok(isStudy(JSON.parse(JSON.stringify(split))));
});

import {combineCodes} from '../prototype/clipRelations';
test('a summary records its sources without changing the codes, clips or current reading',()=>{
 const s=upgradeMaterials(threeReadings()),ms=[...relations(s).values()][0];
 const next=synthesize(s,ms[0].tag,'Joint strategy');
 assert.deepEqual(next.codes.slice(0,-1),s.codes);
 assert.deepEqual(next.codes.at(-1)?.synthesizedFrom,ms.map(m=>m.code.id));
 assert.deepEqual(next.assignments,s.assignments);
 assert.deepEqual(next.evidence,s.evidence);
 assert.match(next.revisions.at(-1)!.reason,/No clips changed/);
 assert.ok(isStudy(JSON.parse(JSON.stringify(next))));
});
test('a parent alternative follows just the chosen source and can be selected independently in analysis',()=>{
 const s=upgradeMaterials(threeReadings()),[id,ms]=[...relations(s)][0];
 const next=synthesize(s,ms[0].tag,'Joint strategy',ms[1].tag.id);
 const added=relations(next).get(id)!.at(-1)!;
 assert.equal(added.code.id,next.codes.at(-1)!.id);
 assert.notEqual(added.clip.id,ms[1].clip.id);
 assert.deepEqual([added.clip.start,added.clip.end],[7,17]);
 assert.deepEqual(added.clip.recordingIds,ms[1].clip.recordingIds);
 assert.deepEqual(added.clip.mediaTimes,ms[1].clip.mediaTimes);
 assert.deepEqual(resolveReadings(next).assignments.map(a=>a.id),resolveReadings(s).assignments.map(a=>a.id));
 assert.ok(workspaceRows(next,'Main',next.evidence,'stream').some(row=>row.marks.some(m=>m.assignmentId===added.tag.id)));
 const picked=resolveReadings(next,[[id,added.tag.id]]);
 assert.equal(observationRows(picked,filters,'all','')[0].duration_seconds,18);
 assert.ok(collectEvidence(picked).some(r=>r.code?.id===added.code.id));
 assert.ok(isStudy(JSON.parse(JSON.stringify(next))));
 assert.throws(()=>combineCodes(s,ms.map(m=>m.code.id),'Twice',ms.slice(0,2).map(m=>m.tag.id)),/one source/);
});
test('Keep all requires explicit confirmation and respects the chosen primary point',()=>{
 const s=upgradeMaterials(threeReadings()),[id,ms]=[...relations(s)][0];
 const kept=groupClips(s,ms.map(m=>m.tag.id),'keep'),group=[...relations(kept).values()][0];
 const point=group.find(m=>m.clip.end===undefined)!;
 assert.throws(()=>synthesize(kept,group[0].tag,'Combined',point.tag.id),/Confirm/);
 const changed=synthesize(kept,group[0].tag,'Combined',point.tag.id,true);
 const list=relations(changed).get(group[0].tag.relation!.id)!;
 assert.equal(list[0].tag.id,point.tag.id);
 assert.equal(list.at(-1)!.clip.end,undefined);
 assert.equal(list.at(-1)!.code.kind,'point');
 assert.equal(relations(s).get(id)!.length,3);
 assert.ok(isStudy(JSON.parse(JSON.stringify(changed))));
});
test('combine only annotates selected participants and rejects cross-book combinations',()=>{
 const s=upgradeMaterials(createSample('tasks')),clips=entries(s).filter(m=>m.code.id==='explore');
 const person=(oid:string)=>s.observations.find(o=>o.id===oid)!.participantId;
 const selected=[clips[0],clips.find(m=>person(m.clip.observationId)!==person(clips[0].clip.observationId))!];
 const next=combineCodes(s,['explore','reflect'],'Joint strategy',selected.map(m=>m.tag.id));
 assert.equal(next.evidence.length,s.evidence.length+2);
 assert.deepEqual(next.evidence.slice(-2).map(c=>c.observationId),selected.map(m=>m.clip.observationId));
 assert.equal(relations(next).size,2);
 assert.deepEqual(resolveReadings(next).evidence,s.evidence);
 assert.ok(isStudy(JSON.parse(JSON.stringify(next))));
 assert.throws(()=>combineCodes({...s,codes:s.codes.map(c=>c.id==='reflect'?{...c,book:'Other'}:c)},['explore','reflect'],'Cross'),/same codebook/);
});

import {compareClipTotals} from '../prototype/analysisData';
test('compare default and chosen readings on the same affected completed tasks only',()=>{
 const s=threeReadings(),[id,ms]=[...relations(s)][0];
 const primary=observationRows(resolveReadings(s),filters,'all','');
 const picked=observationRows(resolveReadings(s,[[id,ms[1].tag.id]]),filters,'all','');
 const relevant=new Set([ms[0].clip.observationId]);
 const result=compareClipTotals(primary,picked,relevant);
 assert.equal(result.count,1);
 assert.equal(result.primary.seconds,19);
 assert.equal(result.selected.seconds,18);
 assert.equal(compareClipTotals(primary,picked.map(r=>({...r,coding_reviewed:false})),relevant).count,0);
});

import {mergeCodes,mergePreview,selectMatchingClips} from '../prototype/mergeCodes';
test('select all works across pages, respects searches, timing type and earlier manual choices',()=>{
 const all=Array.from({length:18},(_,i)=>({id:'a'+i,clipId:'c'+i,kind:'interval' as const,group:i<2?'pair':undefined,rank:i===0?1:0}));
 all[3].clipId=all[2].clipId;
 const picked=selectMatchingClips(all,all,[]);
 assert.equal(picked.length,16);
 assert.ok(picked.includes('a17')&&picked.includes('a1')&&!picked.includes('a0'));
 const subset=selectMatchingClips(all,all.slice(0,7),['a0','a17']);
 assert.deepEqual(subset,['a0','a17','a2','a4','a5','a6']);
 assert.deepEqual(selectMatchingClips(all,all,[],'point'),[]);
});
test('merging existing codes preserves original clips, independent text boundaries and linked evidence across participants',()=>{
 const s=upgradeMaterials(createSample('tasks')),o=s.observations[0],m=taskTranscriptMaterials(s,'P01')[0];
 const cue=materialCues(s,m)[0],tag=s.assignments[0];
 const linked=saveExcerptLinks(s,m,{id:'qa',text:'note',quote:cue.text,codeId:tag.codeId,codeVersion:1,taskId:o.id,cueId:cue.id,start:4.5,end:8,customTime:true,assignmentIds:[tag.id]},o);
 const original=JSON.stringify(linked);
 const result=mergeCodes(linked,'explore','reflect');
 assert.equal(JSON.stringify(linked),original);
 assert.deepEqual(result.evidence,linked.evidence);
 assert.equal(result.codes.length,linked.codes.length);
 assert.ok(result.codes.find(c=>c.id==='explore')!.archived);
 assert.deepEqual(result.codes.find(c=>c.id==='reflect'),linked.codes.find(c=>c.id==='reflect'));
 assert.equal(result.assignments.filter(a=>a.codeId==='explore').length,0);
 assert.equal(result.assignments.find(a=>a.id===tag.id)?.codeId,'reflect');
 const quote=collectEvidence(result).find(r=>r.annotation?.id==='qa')!;
 assert.equal(quote.code?.id,'reflect');
 assert.equal(quote.range,'00:04.5–00:08');
 assert.deepEqual(quote.links,[tag.id]);
 assert.equal(result.revisions.at(-1)?.merge?.targetId,'reflect');
 assert.ok(isStudy(JSON.parse(JSON.stringify(result))));
});
test('exact matching alternatives collapse once and retain primary rank, notes, outcomes and excerpt links',()=>{
 const s=upgradeMaterials(createSample('tasks')),tag=s.assignments[0],m=taskTranscriptMaterials(s,'P01')[0];
 const paired=addReading(s,tag,s.codes.find(c=>c.id==='reflect')!,4,15,48);
 const group=[...relations(paired).values()][0],copy=group[1];
 copy.clip.memo='Second interpretation';
 const o=paired.observations[0];
 o.outcome={colors:[],note:'Outcome',evidenceIds:[group[0].clip.id,copy.clip.id]};
 const linked=saveExcerptLinks(paired,m,{id:'q',text:'',quote:'Clip',codeId:'explore',codeVersion:1,taskId:o.id,assignmentIds:[tag.id]},o);
 const next=mergeCodes(linked,'explore','reflect');
 assert.equal(next.assignments.length,paired.assignments.length-1);
 assert.equal(next.evidence.length,paired.evidence.length-1);
 assert.equal(relations(next).size,0);
 assert.deepEqual(next.observations[0].outcome?.evidenceIds,[copy.clip.id]);
 assert.deepEqual(collectEvidence(next).find(r=>r.annotation?.id==='q')?.links,[copy.tag.id]);
 assert.match(next.evidence.find(e=>e.id===copy.clip.id)!.memo,/Second interpretation\nBrowsing/);
 assert.ok(isStudy(JSON.parse(JSON.stringify(next))));
});
test('different timing and recording identities are kept, without changing the chosen primary',()=>{
 const s=upgradeMaterials(threeReadings()),[id,ms]=[...relations(s)][0];
 const next=mergeCodes(s,'explore','reflect');
 assert.deepEqual(relations(next).get(id)?.map(x=>x.clip),ms.map(x=>x.clip));
 assert.equal(relations(next).get(id)![0].tag.id,ms[0].tag.id);
 const rs=s.sessions[0].recordings;
 assert.ok(rs.length>=2);
 ms[1].clip.start=ms[0].clip.start;ms[1].clip.end=ms[0].clip.end;
 ms[0].clip.recordingIds=[rs[0].id];ms[1].clip.recordingIds=[rs[1].id];
 assert.equal(mergeCodes(s,'explore','reflect').evidence.length,s.evidence.length);
});
test('merging into a child lifts the branch and reroutes other children and summary coverage',()=>{
 const s=combineCodes(upgradeMaterials(createSample('tasks')),['strategy','explore'],'Overall');
 const next=mergeCodes(s,'strategy','explore');
 assert.equal(next.codes.find(c=>c.id==='explore')?.parentId,undefined);
 assert.equal(next.codes.find(c=>c.id==='reflect')?.parentId,'explore');
 assert.deepEqual(next.codes.at(-1)?.synthesizedFrom,['explore']);
 assert.ok(isStudy(JSON.parse(JSON.stringify(next))));
});
test('merge preview disallows incompatible evidence types, archived targets and unrelated books',()=>{
 const s=upgradeMaterials(createSample('tasks'));
 const a=s.codes.find(c=>c.id==='explore')!,b=s.codes.find(c=>c.id==='reflect')!;
 assert.throws(()=>mergeCodes(s,a.id,'help'),/Points/);
 assert.throws(()=>mergePreview(s,a,{...b,book:'Other'}),/same|this codebook/);
 assert.throws(()=>mergePreview(s,a,{...b,archived:true}),/active/);
 assert.throws(()=>mergeCodes(s,a.id,a.id),/different/);
});

import {agreement,codeSeries,coderSources,describe,transitions} from '../prototype/analysisPatterns';
test('preview counts unfinished intervals without marking the task reviewed or imputing zeros',()=>{
 const s=createSample('tasks');
 s.observations.forEach(o=>{o.reviewed=false;o.streamReviews=[]});
 const id=s.observations[0].id;
 s.evidence=s.evidence.filter(e=>e.observationId===id);
 const complete=observationRows(s,filters,'all','');
 const preview=observationRows(s,{...filters,preview:true},'all','');
 assert.equal(complete[0].mark_count,null);
 assert.equal(preview[0].mark_count,5);
 assert.equal(preview[0].event_count,3);
 assert.equal(preview[0].duration_seconds,19);
 assert.equal(preview[0].coding_reviewed,false);
 assert.equal(preview[1].mark_count,null);
 assert.equal(preview[1].coding_included,false);
 assert.equal(s.observations[0].reviewed,false);
});
test('shared camera marks count once, clip statistics exclude points and use sample SD',()=>{
 const s=createSample('tasks'), list=entries(s);
 const rows=codeSeries([...list,list[0]]);
 assert.equal(rows.reduce((n,x)=>n+x.count,0),36);
 assert.equal(rows.flatMap(x=>x.durations).length,16);
 assert.deepEqual(describe([3,1,2]),{n:3,mean:2,median:2,sd:1});
 assert.equal(describe([3])?.sd,null);
 assert.equal(describe([]),null);
});
test('transition edges do not cross tasks or codebooks and omit adjacent tied starts',()=>{
 const s=createSample('tasks'), a=entries(s)[0];
 const mark=(start:number,id:string,task='t',book='design')=>({...a,clip:{...a.clip,start,observationId:task},code:{...a.code,id,book}});
 const result=transitions([mark(0,'a'),mark(1,'b'),mark(2,'c'),mark(2,'d'),mark(3,'c'),mark(4,'b','second'),mark(5,'j','t','other')]);
 assert.equal(result.total,1);assert.equal(result.skipped,2);assert.equal(result.matrix.get('a')?.get('b'),1);
});
test('agreement keeps separate recordings, reviewed coder pairs and full units only',()=>{
 const s=createSample('tasks'), o=s.observations[0], rs=s.sessions.find(session=>session.id===o.sessionId)!.recordings;
 const first=entries(s)[0];
 const make=(a:number,b:number,r=rs[0].id)=>({tag:first.tag,clip:{...first.clip,observationId:o.id,start:o.start+a,end:o.start+b,recordingIds:[r]}});
 const pair:import('../prototype/model').StreamPair={id:'p',kind:'coders',stream:'Main',labels:['A','B'],tasks:[{observationId:o.id,reviewed:true,fill:false,at:'now',marks:[[make(0,10),make(1,5)],[make(2,12),make(2,4,rs[1].id)]]}]};
 const ids=new Set([o.id]);
 const shared=coderSources(s,pair,ids);
 assert.equal(shared.length,1);
 assert.equal(coderSources(s,{...pair,kind:'clips'},ids).length,0);
 assert.equal(coderSources(s,pair,new Set()).length,0);
 const source={...shared[0],end:o.start+20.75};
 const r=agreement(source,first.tag.codeId,1)!;
 assert.deepEqual([r.n,r.both,r.onlyA,r.onlyB,r.neither],[20,8,2,2,8]);
 assert.equal(r.observed,.8);assert.ok(Math.abs(r.kappa!-.6)<1e-8);
 assert.equal(agreement(source,'absent',1)?.kappa,null);
 assert.equal(agreement(source,'absent',30),null);
 pair.tasks[0].reviewed=false;assert.equal(coderSources(s,pair,ids).length,0);
});
test('report task selection limits evidence and exports coding scope and clip roles',()=>{
 const s=createSample('tasks');
 const id=s.observations[0].id;
 const rows=collectEvidence(s,{taskIds:new Set([id])});
 assert.ok(rows.length>0&&rows.every(r=>!r.task||r.task.id===id));
 assert.deepEqual(collectEvidence(s,{taskIds:new Set()}),[]);
 const csv=parseCsv(evidenceCSV(rows,rows,'Preview',new Map([[rows[0].id,'Alternative']])));
 assert.equal(csv[0].analysis_scope,'Preview');assert.equal(csv[0].clip_choice,'Alternative');
});
test('one alternative changes the same mark in frequency and reporting without rewriting the primary',()=>{
 const s=threeReadings(),[group,choices]=[...relations(s)][0];
 for(const chosen of choices){
   const projected=resolveReadings(s,[[group,chosen.tag.id]]);
   const report=collectEvidence(projected).filter(r=>choices.some(m=>m.tag.id===r.id));
   const visible=codeSeries(entries(projected)).flatMap(row=>row.items.map(clip=>[row.code.id,clip.id]));
   assert.deepEqual(report.map(r=>r.id),[chosen.tag.id]);
   assert.ok(visible.some(([code,clip])=>code===chosen.code.id&&clip===chosen.clip.id));
   assert.equal(report[0].clip?.start,chosen.clip.start);
   assert.equal(report[0].clip?.end,chosen.clip.end);
 }
 assert.equal(relations(s).get(group)![0].tag.id,choices[0].tag.id);
});

import {cell,distribution,divisor,focusBranches,frequencyLayout,hierarchy,sections,comparisonOptions,analysisOptions,selectedRuns,runCounts,runContext} from '../prototype/comparison';
import {pooledAgreement} from '../prototype/analysisPatterns';
test('frequency defaults to a matrix for dense comparisons and keeps box plots',()=>{
  assert.equal(frequencyLayout(1,12,'Heatmap'),'Bars');
  assert.equal(frequencyLayout(2,3,'Bars'),'Bars');
  assert.equal(frequencyLayout(4,3,'Bars'),'Heatmap');
  assert.equal(frequencyLayout(5,1,'Bars'),'Heatmap');
  assert.equal(frequencyLayout(5,4,'Box plot'),'Box plot');
});

test('analysis supports multiple participants on one task and multiple tasks for one participant',()=>{
  const s=createSample('tasks');
  const all=observationRows(s,{participant:'',task:'',condition:'',preview:true},'all','');
  const people=['P01','P02'],names=['Information search'];
  assert.deepEqual(selectedRuns(all,[],[]),all);
  const two=selectedRuns(all,people,names);
  assert.equal(two.length,2);
  assert.deepEqual(runContext(two),{people:2,tasks:1,label:'Information search'});
  assert.equal(comparisonOptions(two,'Tool').participant,'Participant');
  assert.equal(comparisonOptions(two,'Tool').task,undefined);
  const one=selectedRuns(all,['P01'],['Route planning',...names]);
  assert.equal(one.length,3);
  assert.deepEqual(runContext(one),{people:1,tasks:2,label:'P01'});
  assert.equal(comparisonOptions(one,'Tool').task,'Task');
  assert.equal(comparisonOptions(one,'Tool').participant,undefined);
  assert.equal(runContext(selectedRuns(one,[],names)).label,'P01 · Information search');
  assert.equal(selectedRuns(one,['P02'],[]).length,0);
});
import {tasksInScope,filterFeedback} from '../prototype/analysisData';
test('outcomes and video analysis share multi-select, condition and tag filters across repeat runs',()=>{
  const study=createSample('tasks');
  const participantIds=['P01','P02'],taskNames=['Route planning','Information search'];
  const first=study.observations.find(o=>o.participantId==='P01'&&o.task==='Route planning')!;
  const condition=first.condition;
  study.participants=study.participants.map(p=>({...p,tags:p.id==='P01'?['a','b']:['a']}));
  study.observations.push({...first,id:'repeated-static',start:0,end:0});
  const scope={participantIds,taskNames,condition};
  const tags=['a','b'];
  const rows=observationRows(study,{participant:'',task:'',condition,tags,preview:true},'all','');
  const cards=tasksInScope(study,scope,tags);
  assert.deepEqual(cards.map(o=>o.id),selectedRuns(rows,participantIds,taskNames).map(r=>r.observation_id));
  assert.ok(cards.some(o=>o.id===first.id)&&cards.some(o=>o.id==='repeated-static'));
  assert.ok(cards.every(o=>o.participantId==='P01'&&o.condition===condition&&taskNames.includes(o.task)));
  assert.deepEqual(tasksInScope(study,{participantIds:[],taskNames:[],condition:''},[]),study.observations);
  assert.equal(tasksInScope(study,{...scope,condition:'absent'},[]).length,0);
});
test('two conditions narrow charts, outcome cards and evidence to the same task runs',()=>{
  const study=createSample('tasks');
  study.observations=study.observations.map(o=>({...o,condition:'Group '+o.participantId}));
  const conditionNames=['Group P01','Group P03'],taskNames=['Information search'];
  const scope={participantIds:[],taskNames,conditionNames};
  const rows=observationRows(study,filters,'all','');
  const chart=selectedRuns(rows,[],taskNames,conditionNames);
  const cards=tasksInScope(study,scope,[]);
  const evidence=collectEvidence(study,scope).filter(r=>r.clip);
  assert.deepEqual(new Set(chart.map(r=>r.condition)),new Set(conditionNames));
  assert.ok(chart.every(r=>r.task===taskNames[0]));
  assert.deepEqual(cards.map(o=>o.id),chart.map(r=>r.observation_id));
  assert.deepEqual(new Set(evidence.map(r=>r.task?.id)),new Set(cards.map(o=>o.id)));
  assert.deepEqual([...runCounts(rows,'condition',[],taskNames,conditionNames).keys()].sort(),['Group P01','Group P02','Group P03']);
  assert.deepEqual([...runCounts(rows,'participant',[],taskNames,conditionNames).keys()].sort(),['P01','P03']);
  assert.equal(runCounts(rows,'task',['P02'],taskNames,conditionNames).size,0);
  assert.equal(tasksInScope(study,{...scope,participantIds:['P02']},[]).length,0);
  assert.equal(collectEvidence(study,{...scope,conditionNames:[]}).length,collectEvidence(study,{taskNames}).length);
});
test('saved views restore multiple conditions and accept older single-condition filters',()=>{
  const study=upgradeMaterials(createSample('tasks'));
  const view={id:'v',name:'Groups',group:'condition',metric:'event_count',participant:'',task:'',condition:'A',weighting:'observation',codeId:'all',datasetId:'',spec:'{}',query:''};
  study.views=[view,{...view,id:'v2',conditionNames:['A','B']}];
  const restored=JSON.parse(JSON.stringify(study));
  assert.ok(isStudy(restored));
  assert.deepEqual(restored.views.map(selectedConditions),[['A'],['A','B']]);
  assert.deepEqual(selectedConditions({...view,conditionNames:[]}),[]);
  assert.equal(isStudy({...study,views:[{...view,conditionNames:['A',42]}]}),false);
});
test('picker counts reflect the opposite axis and include unselected alternatives',()=>{
  const rows=[{participant:'P1',task:'T1'},{participant:'P2',task:'T1'},{participant:'P1',task:'T2'},{participant:'P1',task:'T2'}];
  assert.deepEqual([...runCounts(rows,'participant',['P1'],['T1'])],[['P1',1],['P2',1]]);
  assert.deepEqual([...runCounts(rows,'task',['P1'],['T1'])],[['T1',1],['T2',2]]);
  assert.deepEqual([...runCounts(rows,'task',['P3'],[])],[]);
});
test('report evidence matches the selected participants and task',()=>{
  const s=createSample('tasks'),participantIds=['P01','P02'],taskNames=['Information search'];
  const items=collectEvidence(s,{participantIds,taskNames}).filter(r=>r.clip);
  assert.equal(items.length,9);
  assert.deepEqual(new Set(items.map(r=>r.participant)),new Set(participantIds));
  assert.ok(items.every(r=>r.task?.task===taskNames[0]));
  assert.equal(collectEvidence(s,{participantIds:[],taskNames:[]}).length,collectEvidence(s).length);
});
test('grouped transition probabilities pool outgoing pairs and never join separate people or trials',()=>{
  const s=createSample('tasks'),seed=entries(s)[0];
  const runs=[['a','b','a','b'],['a','c'],['a'],['b','a']];
  const rows=runs.map((_,i)=>({participant:i<2?'P1':'P2',observation_id:'t'+i,task:'Test',observed_seconds:30}));
  const marks=runs.flatMap((run,i)=>run.map((id,start)=>({...seed,code:{...seed.code,id},clip:{...seed.clip,id:i+'-'+start,observationId:'t'+i,start}})));
  const per=sections(rows,marks,'participant');
  assert.deepEqual(per.map(g=>transitions(g.marks).total),[4,1]);
  const grouped=sections(rows,marks,'task')[0],res=transitions(grouped.marks);
  assert.equal(res.total,5);
  assert.deepEqual(cell(res,'a','b'),{count:2,out:3,probability:2/3});
  assert.equal(cell(res,'c','b').probability,null);
  assert.equal(cell(res,'b','b').probability,0);
  assert.ok(res.edges.every(e=>e.from[0].clip.observationId===e.to[0].clip.observationId));
  assert.deepEqual([divisor(grouped,'task'),divisor(grouped,'minute'),divisor(grouped,'participant')],[4,2,2]);
});
test('shared tags include each run once per tag and keep reviewed zero-use runs',()=>{
  const rows=[{participant:'A',participant_tags:'New, Expert, New',observation_id:'a',observed_seconds:60},
    {participant:'B',participant_tags:'Expert',observation_id:'b',observed_seconds:120}];
  const groups=sections(rows,[],'tag');
  assert.deepEqual(groups.map(g=>[g.label,g.people,g.rows.length,g.minutes]),[['Expert',2,2,3],['New',1,1,1]]);
  assert.deepEqual(distribution([9,1,3,5,7]),{min:1,q1:3,median:5,q3:7,max:9});
  assert.equal(distribution([]),null);
});
test('shares preserve direct marks and interval lengths across cameras and chart styles',()=>{
  const s=createSample('tasks'),ms=entries(s),dup=[...ms,ms[0]];
  const scope=analysisOptions(s).selected!;
  for(const layout of ['codebook','code'] as const){
    const root=hierarchy(s,dup,scope,layout,false);
    assert.equal(root.value,36);
    assert.equal([...root.children.values()].reduce((n,x)=>n+x.value,0),36);
    assert.equal(hierarchy(s,dup,scope,layout,true).value,171);
    assert.equal(hierarchy(s,[{...ms[0],clip:{...ms[0].clip,end:undefined}}],scope,layout,true).value,0);
    if(layout==='code')assert.ok([...root.children.values()].every(n=>!n.children.size));
  }
});
test('sunburst separates direct marks from subcodes and navigates the same branch across participants',()=>{
  const s=createSample('tasks'),seed=entries(s)[0];
  const make=(id:string,parentId?:string,book='design')=>({...seed.code,id,label:id,parentId,book});
  s.codes=[make('refinement'),make('exploration','refinement'),make('click','exploration'),make('test','exploration'),make('check'),make('haha',undefined,'General')];
  const ms=s.codes.flatMap((code,i)=>Array.from({length:[4,2,3,3,1,1][i]},(_,j)=>({...seed,code,clip:{...seed.clip,id:code.id+j}})));
  const scope=analysisOptions(s).selected!;
  const design=hierarchy(s,ms,scope,'codebook',false);
  assert.equal(design.value,13);
  assert.equal(design.name,'design');
  assert.equal(hierarchy(s,ms,analysisOptions(s,'General').selected!,'codebook',false).value,1);
  assert.deepEqual([...design.children.keys()],['check','refinement']);
  const ref=design.children.get('refinement')!,exp=ref.children.get('exploration')!;
  assert.equal(ref.value,12);assert.equal(ref.children.get('direct:refinement')!.value,4);
  assert.equal(exp.value,8);assert.equal(exp.children.get('direct:exploration')!.value,2);
  assert.deepEqual([...exp.children.keys()],['direct:exploration','click','test']);
  const other=hierarchy(s,ms.slice(-2),scope,'codebook',false),direct=hierarchy(s,ms.slice(0,1),scope,'codebook',false);
  const focus=focusBranches([other,design,direct],['refinement']);
  assert.deepEqual(focus.visible.map(n=>n?.value),[undefined,12,1]);
  assert.equal(focus.visible[2]!.children.get('direct:refinement')!.value,1);
  assert.equal(focusBranches([other],['refinement']).crumbs.length,0);
  assert.equal(focusBranches([design],[]).visible[0],design);
});
test('sunburst respects explicit parents and never duplicates codes across competing summary parents',()=>{
  const study=createSample('tasks'),seed=entries(study)[0];
  const base={...seed.code,stream:'coding',parentId:undefined,book:'Main',id:'base'};
  const summary={...base,id:'summary',synthesizedFrom:['base']};
  function path(codes:typeof study.codes){
    const local={...study,codes};
    const root=hierarchy(local,[{...seed,code:codes[0]}],analysisOptions(local).selected!,'codebook',false);
    return [...root.children.keys()];
  }
  assert.deepEqual(path([base,summary]),['summary']);
  assert.deepEqual(path([base,summary,{...summary,id:'other'}]),['base']);
  assert.deepEqual(path([base,{...summary,book:'other'}]),['base']);
  assert.deepEqual(path([{...base,parentId:'parent'},summary,{...base,id:'parent'}]),['parent']);
});
test('Compare by uses only distinct values in the included runs',()=>{
  const first={participant:'P05',task:'Theme',condition:'A',session:'s1',group:'',execution_order:null};
  assert.deepEqual(comparisonOptions([first],'Tool'),{overall:'Overall'});
  const second={...first,participant:'P06',session:'s2',group:'Experts',condition:'Unspecified'};
  assert.deepEqual(comparisonOptions([first,second],'Tool'),{overall:'Overall',participant:'Participant'});
  const extra={...first,task:'Contrast',condition:'B',group:'Novices',session:'s3',execution_order:1};
  const rows=[first,second,extra,{...extra,execution_order:2}];
  const expected={overall:'Overall',participant:'Participant',task:'Task',condition:'Tool',group:'Participant group',session:'Session'};
  assert.deepEqual(comparisonOptions(rows,'Tool'),expected);
  assert.deepEqual(comparisonOptions(rows,'Tool',true),{...expected,execution_order:'Execution order'});
});
test('Reviewing one codebook does not start coding in another',()=>{
  const s=createSample('tasks');
  s.codes=[{...s.codes[0],book:'Main',stream:'design'},{...s.codes[0],book:'Other',id:'copy',stream:'design'}];
  s.assignments=[];
  const o=s.observations[0];
  o.reviewed=false;o.streamReviews=[];
  const reviewed=markStream(s,o.id,'Main',true);
  const row=(book:string)=>observationRows(reviewed,{participant:'',task:'',condition:'',preview:true,book,stream:analysisOptions(reviewed,book).selected!.key},'all','')[0];
  assert.equal(row('Main').coding_reviewed,true);
  assert.equal(row('Other').started,false);
  assert.equal(row('Other').coding_included,false);
});
test('Share isolates same-named streams across books and keeps one denominator for Pie and Sunburst',()=>{
  const s=createSample('tasks'),seed=entries(s)[0];
  const make=(id:string,stream:string,book='Main')=>({...seed.code,id,stream,book,parentId:undefined});
  s.codes=[make('g','General'),make('p','design'),{...make('c','design'),parentId:'p'},make('x','design','Copy'),make('empty','Unused','Unused'),{...make('t','notes','Text'),textOnly:true}];
  const ms=s.codes.slice(0,4).map((code,i)=>({...seed,code,tag:{...seed.tag,id:code.id,codeId:code.id},clip:{...seed.clip,start:0,end:i+1}}));
  s.assignments=ms.map(m=>m.tag);
  const options=analysisOptions(s);
  assert.deepEqual(options.books,['Main','Copy','Unused']);
  assert.deepEqual(analysisOptions(s,'Text','','all',true).selected,{book:'Text',name:'Text',key:'Text'});
  assert.deepEqual(options.streams.map(t=>t.name),['Main']);
  assert.equal(options.selected?.key,'Main');
  assert.equal(analysisOptions(s,'','','g').selected?.name,'Main');
  const copy=analysisOptions(s,'Copy').selected!;
  assert.equal(copy.key,'Copy');
  assert.equal(analysisOptions(s,'','Copy').selected?.book,'Copy');
  const empty=analysisOptions(s,'Unused').selected!;
  assert.equal(empty.name,'Unused');
  for(const layout of ['codebook','code'] as const){
    const root=hierarchy(s,ms,options.selected!,layout,true);
    assert.equal(root.value,6);
    assert.equal([...root.children.values()].reduce((n,v)=>n+v.value,0),6);
    assert.equal(root.children.size,layout==='codebook'?2:3);
    assert.deepEqual(root.marks.map(m=>m.code.id),['g','p','c']);
    assert.equal(hierarchy(s,ms,copy,layout,true).value,4);
    assert.equal(hierarchy(s,ms,empty,layout,false).value,0);
  }
});
test('group agreement pools contingency counts before calculating kappa',()=>{
  const a=pooledAgreement([{both:1,onlyA:0,onlyB:1,neither:0},{both:4,onlyA:1,onlyB:0,neither:3}])!;
  assert.equal(a.n,10);assert.equal(a.observed,.8);assert.ok(Math.abs(a.kappa!-7/12)<1e-8);
  assert.equal(pooledAgreement([]),null);
});
test('evidence export retains group alongside participant, task and recording provenance',()=>{
  const s=createSample('tasks'),r=collectEvidence(s)[0];
  const out=parseCsv(evidenceCSV([r],[r],'Preview',undefined,new Map([[r.id,['One','Two']]])))[0];
  assert.equal(out.comparison_group,'One | Two');assert.equal(out.participant,r.participant);
  assert.equal(out.task_id,r.task?.id);assert.equal(out.recording,r.recording);
});

import {compareGroups,correlation,describeGroup,strata} from '../prototype/statistics';
import {chartTemplate,queryFields,chartRows} from '../prototype/customTemplates';
test('statistics weight people equally, preserve real zeros and skip missing runs',()=>{
  const rows=[{participant:'A',x:0},{participant:'A',x:2},{participant:'B',x:5},{participant:'C',x:null}];
  const d=describeGroup(rows,'x',true);
  assert.deepEqual([d.n,d.mean,d.median,d.q1,d.q3,d.missing,d.runs],[2,3,3,2,4,1,3]);
  assert.equal(describeGroup(rows,'x',false).mean,7/3);
  assert.equal(describeGroup(rows.slice(0,1),'x',true).sd,null);
  assert.equal(describeGroup(rows.slice(-1),'x',true).n,0);
});
test('paired t uses participant means and matches complete pairs by ID',()=>{
  const a=[{participant:'A',x:1},{participant:'A',x:3},{participant:'B',x:4},{participant:'C',x:6},{participant:'D',x:12}];
  const b=[{participant:'C',x:3},{participant:'B',x:2},{participant:'A',x:1}];
  const result=compareGroups(a,b,'x');
  assert.equal(result.paired,true);assert.equal(result.excluded,1);
  assert.equal(result.nA,3);assert.equal(result.estimate?.difference,2);
  assert.ok(Math.abs(result.estimate!.p-.07417990022744853)<1e-7);
  assert.ok(Math.abs(result.estimate!.low-(-.4841377117))<1e-6);
  assert.equal(compareGroups(a,b.slice(0,1),'x').estimate,undefined);
  assert.equal(compareGroups(a,a,'x').estimate,undefined);
  assert.equal(compareGroups(a,[{participant:'A',x:null},{participant:'E',x:3}],'x').paired,true);
});
test('Welch uses independent people, unbalanced sizes and fractional degrees of freedom',()=>{
  const a=[2,4,6].map((x,i)=>({participant:'a'+i,x}));
  const b=[1,2,3,4].map((x,i)=>({participant:'b'+i,x}));
  const result=compareGroups(a,b,'x');
  assert.equal(result.paired,false);
  assert.ok(Math.abs(result.estimate!.df-3.234718826405868)<1e-9);
  assert.ok(Math.abs(result.estimate!.p-.3338237000775014)<1e-7);
  assert.equal(compareGroups(a,b.slice(0,1),'x').estimate,undefined);
});
test('Pearson correlation pairs measures within runs and aggregates within participant',()=>{
  const rows=[1,2,4,3].map((y,i)=>({participant:'P'+i,x:i+1,y}));
  const c=correlation([...rows,rows[0],{participant:'P1',x:200,y:null}],'x','y');
  assert.equal(c.n,4);assert.equal(c.missing,1);
  assert.ok(Math.abs(c.estimate!.r-.8)<1e-9);
  assert.ok(Math.abs(c.estimate!.p-.2)<1e-7);
  assert.equal(correlation(rows.slice(0,2),'x','y').estimate,undefined);
  assert.equal(correlation(rows.map(r=>({...r,y:0})),'x','y').estimate,undefined);
  assert.equal(correlation(rows,'x','x').estimate,undefined);
});
test('chart templates use scoped groups, separate repeated runs and chart numeric query results',()=>{
  const rows=[{participant:'P1',task:'A'},{participant:'P2',task:'A'},{participant:'P1',task:'B'}];
  assert.equal(chartRows(rows,'overall')[0].analysis_group,'All tasks');
  assert.deepEqual(chartRows(rows,'task').map(r=>[r.analysis_group,r.run_index]),[['A',1],['A',2],['B',1]]);
  assert.equal(strata(rows,'participant').size,2);
  const result=[{participant:'P1',mean_marks:1.5,runs:2}];
  assert.deepEqual(queryFields(result),{label:'participant',value:'mean_marks'});
  const spec=JSON.parse(chartTemplate('SQL result','x','X',result));
  assert.equal(spec.data.name,'query_result');assert.equal(spec.encoding.y.field,'mean_marks');
  assert.equal(queryFields([{name:'P01'}]),null);
});
test('report snapshots survive project export and reject unsafe image data',()=>{
  const s=createSample('tasks');
  const item={title:'Mean',id:'stats',note:'Mean per person',scope:'Main',created:new Date().toISOString(),rows:[{Mean:4,N:3}]};
  assert.equal(isStudy(JSON.parse(JSON.stringify({...s,analysisResults:[item]}))),true);
  assert.equal(isStudy({...s,analysisResults:[{...item,image:'https://example.org/image.png'}]}),false);
});

import {templates,preset,buildChart,patchBuilder,codeRuns,isBuilder} from '../prototype/chartBuilder';
test('Chart Builder templates round-trip and split only on dimensions not already shown',()=>{
  assert.equal(new Set(templates.map(t=>t.config.kind)).size,8);
  for(const {config} of templates){
    assert.ok(isBuilder(JSON.parse(JSON.stringify(config))));
    const base=JSON.parse(buildChart(config,{},'Tool','overall','Overall').spec);
    assert.ok(base.mark.type);
    assert.equal(base.data.name,['bar','donut'].includes(config.kind)?'code_runs':'observations');
    const split=JSON.parse(buildChart(config,{},'Tool','condition','Tool').spec);
    assert.equal(split.facet.field,'analysis_group');
    assert.equal(split.spec.mark.type,base.mark.type);
  }
  assert.equal(buildChart(preset('heat'),{},'Tool','participant','Participant').split,false);
  assert.equal(buildChart(preset('dot'),{},'Tool','task','Task').split,false);
  assert.equal(isBuilder({kind:'unknown'}),false);
});
test('Builder prevents duplicate scatter axes, invalid totals and repeated external values per code',()=>{
  const b=patchBuilder(preset('scatter'),{y:'mark_count'});
  assert.notEqual(b.x,b.y);
  assert.equal(patchBuilder(preset('bar'),{y:'duration_percent'}).aggregate,'mean');
  assert.equal(patchBuilder(preset('bar'),{y:'external_score'}).x,'task');
  assert.equal(patchBuilder(preset('heat'),{x:'participant'}).row,'task');
});
test('Builder code counts use distinct direct marks, retaining zeros and excluding unstarted runs',()=>{
  const s=createSample('tasks');
  const rows=observationRows(s,{...filters,preview:true},'all','');
  const cr=codeRuns(s,rows);
  const unique=new Set(entries(s).map(e=>JSON.stringify([e.code.id,e.clip.id])));
  assert.equal(cr.reduce((n,r)=>n+Number(r.mark_count),0),unique.size);
  const withoutFirst={...s,evidence:s.evidence.filter(e=>e.observationId!==s.observations[0].id)};
  const zeros=codeRuns(withoutFirst,rows).filter(r=>r.observation_id===s.observations[0].id);
  assert.ok(zeros.length>0&&zeros.every(r=>r.mark_count===0&&r.duration_seconds===0));
  assert.ok(cr.every(r=>Number(r.duration_percent)>=0&&Number(r.duration_percent)<=100));
  assert.equal(codeRuns(s,rows.map(r=>({...r,coding_included:false}))).length,0);
});

import {attach as attachFinding, move as moveItem, unused as unassigned, reportContent, evidenceResult, defaultReportOptions, findingCoverage, markOrigins, rowOrigins, measureOrigins} from '../prototype/reporting';
const shareOpts=defaultReportOptions;
const savedFigure={title:'Frequency',id:'figure',created:'2026-12-20T19:00:00Z',scope:'Main · P05',note:'Direct marks',rows:[{code:'Help',count:5}],restricted:false,method:'SELECT private_details'};
test('legacy snapshots stay unassigned and attaching is idempotent per finding',()=>{
 const legacy={...createSample('tasks'),analysisResults:[savedFigure]};
 assert.ok(isStudy(legacy));
 assert.equal(unassigned(legacy).length,1);
 assert.equal(reportContent(legacy,shareOpts).findings.length,0);
 const s=attachFinding(legacy,'','Help requests',savedFigure);
 const again=attachFinding(s,s.report.findings[0].id,'',savedFigure);
 assert.equal(again.report.findings[0].items.length,1);
 assert.equal(again.analysisResults.length,1);
 assert.equal(unassigned(again).length,0);
 assert.ok(isStudy(JSON.parse(JSON.stringify(again))));
 again.report.findings[0].items[0].id='missing';
 assert.equal(isStudy(again),false);
});
test('report order, exclusions and counterexamples survive a project round trip',()=>{
 const s=attachFinding(createSample('tasks'),'','First',savedFigure);
 const item=evidenceResult(collectEvidence(s,{}).find(r=>r.clip)!);
 const more=attachFinding(s,s.report.findings[0].id,'',item);
 const next:Study=attachFinding(more,'','Second');
 const report=next.report!;
 report.findings[0].items[1].counter=true;
 report.findings=moveItem(report.findings,1,-1);
 assert.deepEqual(reportContent(next,shareOpts).findings.map(f=>f.title),['Second','First']);
 report.findings[0].excluded=true;
 const restored=JSON.parse(JSON.stringify(next));
 assert.ok(isStudy(restored));
 const content=reportContent(restored,{...shareOpts,identifiers:true});
 assert.equal(content.findings.length,1);
 assert.equal(content.findings[0].items[1].counter,true);
 assert.ok(content.findings[0].items[1].source.includes(item.evidence!.participant));
});
test('export choices exclude evidence, captions, filters and queries while retaining preliminary status',()=>{
 const s=attachFinding(createSample('tasks'),'','One',savedFigure);
 const item=evidenceResult(collectEvidence(s,{}).find(r=>r.clip)!);
 item.evidence!.quote='Private excerpt';item.preliminary=true;
 const next:Study=attachFinding(s,s.report.findings[0].id,'',item);
 next.report!.findings[0].items[1].caption='Sensitive caption';
 const summary=reportContent(next,{...shareOpts,evidence:false});
 assert.equal(summary.withheld,0);
 assert.ok(summary.preliminary);
 assert.doesNotMatch(JSON.stringify(summary),/Private excerpt|Sensitive caption|P05|SELECT/);
 assert.equal(summary.findings[0].items[0].rows[0].count,5);
 const review=reportContent(next,{...shareOpts,identifiers:true});
 assert.match(JSON.stringify(review),/Private excerpt/);
 assert.doesNotMatch(JSON.stringify(review),/SELECT/);
 assert.match(JSON.stringify(reportContent(next,{...shareOpts,identifiers:true,methods:true})),/SELECT/);
});
test('finding coverage counts the same underlying clip once across cameras, charts and individual marks',()=>{
 const s=createSample('tasks');
 const records=collectEvidence(s).filter(r=>r.clip);
 const source=evidenceResult(records[0]);
 const chart={...savedFigure,origins:markOrigins(s,[{clip:records[0].clip!},{clip:records[0].clip!}])};
 const excerpt={...source,origins:{...source.origins!,clips:[]},evidence:{...source.evidence!,source:'Interview',observationId:undefined,recordId:'text/1',quote:'Interview'}};
 assert.equal(findingCoverage(s,[chart,source,excerpt,excerpt]),'1 participant · 1 task type · 1 clip · 1 excerpt');
 const rows=rowOrigins([{participant:'P01',task:'A'},{participant:'P02',task:'A'},{participant:'P02',task:'B'}]);
 assert.equal(findingCoverage(s,[{...savedFigure,origins:rows},savedFigure]),'2 participants · 2 task types · Partial coverage');
 assert.equal(findingCoverage(s,[savedFigure]),'Coverage unavailable');
 const next=attachFinding(s,'','Result',chart);
 assert.ok(isStudy(JSON.parse(JSON.stringify(next))));
 assert.equal(isStudy({...next,analysisResults:[{...chart,origins:{tasks:[],participants:[99],clips:[]}}]}),false);
});
test('export options apply to content and coverage without deleting the source finding',()=>{
 const s=createSample('tasks');
 const records=collectEvidence(s).filter(r=>r.clip);
 const support=evidenceResult(records[0]);
 const counter=evidenceResult(records.find(r=>r.participant!==records[0].participant)!);
 const start=attachFinding(s,'','Observation',support),id=start.report.findings[0].id;
 const next:Study=attachFinding(attachFinding(start,id,'',counter),id,'',{...savedFigure,restricted:true});
 next.report!.findings[0].items[1].counter=true;
 const paper=reportContent(next,shareOpts);
 assert.equal(paper.withheld,1);
 assert.equal(paper.findings[0].items.length,2);
 assert.ok(paper.findings[0].coverage.startsWith('2 participants'));
 assert.ok(!JSON.stringify(paper).includes(records[0].participant));
 const onlyCounter=reportContent(next,{...shareOpts,findings:false,evidence:false,charts:false}).findings[0];
 assert.equal(onlyCounter.title,'');
 assert.equal(onlyCounter.items.length,1);
 assert.equal(onlyCounter.items[0].counter,true);
 assert.ok(onlyCounter.coverage.startsWith('1 participant'));
 const onlySupport=reportContent(next,{...shareOpts,counterexamples:false,charts:false}).findings[0];
 assert.equal(onlySupport.items.length,1);
 assert.equal(onlySupport.items[0].counter,false);
 assert.equal(reportContent(next,{...shareOpts,findings:false,charts:false,evidence:false,counterexamples:false}).findings.length,0);
 assert.equal(reportContent(next,{...shareOpts,identifiers:true}).findings[0].items.length,3);
 assert.equal(next.report!.findings[0].items.length,3);
});
test('methods never expose raw filters and queries without identifiers',()=>{
 const s=attachFinding(createSample('tasks'),'','Example',{...savedFigure,definition:'Definition text'});
 const methods=reportContent(s,{...shareOpts,methods:true});
 assert.equal(methods.findings[0].items[0].definition,'Definition text');
 assert.doesNotMatch(JSON.stringify(methods),/P05|SELECT/);
 assert.match(JSON.stringify(reportContent(s,{...shareOpts,methods:true,identifiers:true})),/SELECT/);
});

test('chart and statistical coverage use only contributing runs and the correct mark type',()=>{
 const study=createSample('tasks');
 const rows=observationRows(study,filters,'all','').slice(0,1);
 const events=measureOrigins(rows,study,['event_count']);
 const intervals=measureOrigins(rows,study,['duration_seconds']);
 assert.ok(events.clips.length>0&&intervals.clips.length>0);
 assert.ok(events.clips.every(id=>!intervals.clips.includes(id)));
 assert.equal(measureOrigins(rows,study,['mark_count']).clips.length,events.clips.length+intervals.clips.length);
 assert.deepEqual(measureOrigins(rows,study,['external_score']).clips,[]);
});
import {prepareReview} from '../prototype/reviewer';

test('review projection keeps public aliases consistent without disclosing local keys, unrelated notes or raw participant labels',()=>{
  const s=createSample('tasks'),m=entries(s)[0],run=s.observations.find(o=>o.id===m.clip.observationId)!;
  const rs=s.sessions.find(x=>x.id===run.sessionId)!.recordings;
  m.clip.recordingIds=rs.map(r=>r.id);
  rs[1].fileKey='private-browser-file';rs[1].path='/Users/private/private.mov';
  const study=attachFinding(s,'','Participant 01 checked options with P01',{...savedFigure,origins:markOrigins(s,[m,m])});
  const {doc,traces,files}=prepareReview(study,shareOpts);
  assert.equal(doc.findings[0].title,'R01 checked options with R01');
  assert.equal(traces[0].all.rows.length,1);
  assert.equal(traces[0].items[0].rows[0].person,'R01');
  assert.equal(files.length,2);
  assert.equal(files[1].start,m.clip.start+rs[1].offset);
  assert.doesNotMatch(JSON.stringify({doc,traces}),/P01|Participant 01|private-browser-file|private.mov|Browsing and comparing|private_details/);
  assert.equal(prepareReview(study,{...shareOpts,identifiers:true}).traces[0].all.rows[0].person,'P01');
  assert.ok(isStudy(JSON.parse(JSON.stringify(study))));
});
test('saved review marks retain time, code and participant after project edits, without offering a different clip',()=>{
  const s=createSample('tasks'),m=entries(s)[0];
  m.clip.recordingIds=[s.sessions[0].recordings[0].id];
  const study=attachFinding(s,'','Result',{...savedFigure,origins:markOrigins(s,[m])});
  const before=prepareReview(study,shareOpts);
  assert.equal(before.files.length,1);
  const row=before.traces[0].all.rows[0];
  m.clip.start++;m.code.label='Changed';
  const after=prepareReview(study,shareOpts);
  assert.equal(after.files.length,0);
  assert.deepEqual(after.traces[0].all.rows[0],{...row,files:[]});
  assert.equal(after.traces[0].all.legacy,false);
});
test('unshared results, hidden evidence and excluded findings never contribute review records or media',()=>{
  const s=createSample('tasks'),m=entries(s)[0];
  const chart={...savedFigure,origins:markOrigins(s,[m])};
  const study=attachFinding(s,'','Result',chart);
  for(const opt of [{charts:false},{evidence:false}]){
    const r=prepareReview(study,{...shareOpts,...opt});
    assert.deepEqual(r.traces[0].all.rows,[]);
    assert.deepEqual(r.files,[]);
  }
  chart.restricted=true;
  const hidden=prepareReview(study,shareOpts);
  assert.equal(hidden.doc.withheld,1);
  assert.deepEqual(hidden.traces[0].items,[]);
  study.report.findings[0].excluded=true;
  assert.deepEqual(prepareReview(study,{...shareOpts,identifiers:true}).traces,[]);
});
test('legacy references never guess a code or attach unrelated records, and repeated clip citations count once',()=>{
  const s=createSample('tasks'),m=entries(s)[0];
  const origins={participants:['P01'],tasks:['Route planning'],clips:[m.clip.id,'deleted']};
  const study=attachFinding(s,'','Result',{...savedFigure,origins});
  const r=prepareReview(study,shareOpts);
  assert.equal(r.traces[0].all.legacy,true);
  assert.equal(r.traces[0].all.missing,1);
  assert.equal(r.traces[0].all.rows[0].code,'');
  const source=evidenceResult(collectEvidence(s,{}).find(x=>x.clip?.id===m.clip.id)!);
  const both=attachFinding(study,study.report.findings[0].id,'',source);
  const trace=prepareReview(both,shareOpts).traces[0];
  assert.equal(trace.all.rows.length,1);
  assert.equal(trace.all.rows[0].code,m.code.label);
  assert.equal(trace.items[0].rows[0].code,'');
  assert.match(prepareReview(attachFinding(s,'','Older',savedFigure),shareOpts).traces[0].items[0].unavailable,/older figure/);
});
test('transition filters retain both endpoints and the selected pair without exposing other clips',()=>{
  const s=createSample('tasks'),[first,second]=entries(s);
  const pair=first.code.label+' → '+second.code.label;
  const origins=markOrigins(s,[{...first,pair},{...second,pair}]);
  const study=attachFinding(s,'','Result',{...savedFigure,origins});
  const rows=prepareReview(study,shareOpts).traces[0].items[0].rows;
  assert.deepEqual(rows.map(r=>r.pair),[pair,pair]);
  assert.deepEqual(rows.map(r=>r.code),[first.code.label,second.code.label]);
});

import {activity as researchActivity,readPlan,effective as effectiveLevel,stageIds as researchStages,newRun,record as researchEvent,eventRows as researchRows,planKey,logPrefix,loadRuns} from '../prototype/assistance';
import {transcribeRecording,getAIKey,setAIKey} from '../prototype/aiClient';
test('AI is opt-in across six independent stages, including after upgrade',()=>{
  for(const raw of [null,'{bad','{"transcription":true,"suggestions":true}', '{"enabled":"true","levels":{"coding":"bogus"}}']){
    const plan=readPlan(raw);
    assert.equal(plan.enabled,false);
    assert.equal(researchStages.length,6);
    for(const stage of researchStages)assert.equal(effectiveLevel(plan,stage),'off');
  }
  const plan=readPlan('{"enabled":true,"levels":{"coding":"demand","analysis":"proactive","reporting":"automatic"}}');
  assert.deepEqual(researchStages.map(stage=>effectiveLevel(plan,stage)),['off','off','demand','off','proactive','automatic']);
  assert.equal(effectiveLevel({...plan,enabled:false},'reporting'),'off');
  assert.deepEqual(readPlan(JSON.stringify(plan)),plan);
  assert.notEqual(planKey('a'),planKey('b'));
});
test('research logs keep settings and decision timing without raw project content',()=>{
  const plan=readPlan('{"enabled":true,"levels":{"analysis":"proactive"}}'),run=newRun(' =risk',true);
  const info={source:'example' as const,interaction:'example1',duration_ms:750,model:'-formula',key:'privateKey',text:'privateText',participantId:'privateId'};
  run.events.push(researchEvent(run,plan,'settings','Started session'),researchEvent(run,plan,'analysis','Edited and accepted',info,new Date(Date.parse(run.started)+1000)));
  assert.deepEqual(run.events[0].setup,plan);
  assert.doesNotMatch(JSON.stringify(run),/private/);
  const row=researchRows([run])[1];
  assert.equal(row.level,'proactive');assert.equal(row.duration_ms,750);assert.equal(row.elapsed_ms,1000);
  assert.equal(row.model,"'-formula");assert.equal(row.condition,"'=risk");
  const data=new Map([[logPrefix('a')+run.id,JSON.stringify(run)],[logPrefix('a:a')+'other','invalid']]);
  const storage={length:data.size,key:(i:number)=>[...data.keys()][i],getItem:(k:string)=>data.get(k)} as Storage;
  assert.equal(loadRuns(storage,'a').length,1);assert.equal(loadRuns(storage,'b').length,0);
  assert.throws(()=>loadRuns(storage,'a:a'));
});
test('manual changes record only activity counts, ignoring unchanged copies',()=>{
  const s=createSample('tasks'),copy=JSON.parse(JSON.stringify(s));
  assert.deepEqual(researchActivity(s,copy),[]);
  copy.codes[0].name='privateName';
  assert.deepEqual(researchActivity(s,copy),[['codebook','Updated codes',s.codes.length]]);
});
test('transcription refuses disabled preparation before reading or sending media and keys are service-specific',async()=>{
  const endpoint='http://localhost:8787',s=createSample('tasks').sessions[0];
  setAIKey(endpoint,'private');
  assert.equal(getAIKey(endpoint),'private');assert.equal(getAIKey('https://other.invalid'),'');
  setAIKey(endpoint,'');
  let sent=false;
  await assert.rejects(transcribeRecording(readPlan('{"enabled":true,"levels":{"coding":"automatic"}}'),{endpoint,model:'demo',language:'en'},'',new Blob(),'test',s,s.recordings[0],new AbortController().signal,()=>{sent=true}),/Data preparation/);
  assert.equal(sent,false);
});

function assignmentScript(person:string,task:string,assigned=false,tool='A'):Source{
  const relative='synthetic_reading_script.txt';
  return {...pathExample(person,tool,task),path:[tool,person,task,relative].join('/'),relative,label:relative,
    ...(assigned?toSlot({scope:'task',materialRole:'transcript',asOutcome:false},'task:'+task):{purpose:'pending' as const}),suggested:!assigned};
}
test('a later correction fills the remaining 15 scripts across tools without moving any task',()=>{
  const tasks=['freestyle','theme','cvd','contrast'];
  const files:Source[]=[];
  for(let i=0;i<29;i++){
    const person='P'+i,tool='ABCD'[i%4];
    for(const task of tasks.filter(t=>t!==(i<14?'contrast':'theme'))){
      const script=assignmentScript(person,task,task!=='contrast',tool);
      files.push(script);
      for(const relative of ['final_palette.png','log.json','capture.mp4']){
        const video=relative.endsWith('.mp4');
        files.push({...script,id:script.id+relative,path:[tool,person,task,relative].join('/'),relative,label:relative,
          purpose:video?'recording':'outcome',materialRole:video?'recording':'submission',scope:'task',asOutcome:!video,
          kind:video?'video':relative.endsWith('.png')?'image':'text',duration:video?20:0,suggested:true});
      }
    }
  }
  const b=JSON.parse(JSON.stringify(createBatch(files,'Tool / Participant / Task'))) as Batch;
  assert.equal(b.sources.length,348);
  assert.equal(checks(b).pending.size,15);
  const model=b.sources[0];
  const {changes}=propose(b,model,false,'');
  assert.equal(changes.length,15);
  assert.equal(propose(b,model,true,'').changes.length,4);
  assert.equal(propose(b,model,false,'theme').changes.length,0);
  assert.ok(changes.every(c=>!c.protected&&c.slot.target==='task:contrast'&&placement(c.slot).materialRole==='transcript'));
  const next=applyProposals(b,changes,new Set(changes.map(c=>c.file.id)));
  assert.equal(checks(next).pending.size+checks(next).errors.size,0);
  assert.equal(checks(b).pending.size,15);
  assert.equal(propose(next,model,false,'').changes.length,0);
  assert.ok(next.sources.every((s,i)=>b.sources[i].purpose==='pending'||s===b.sources[i]));
  assert.equal(commitBatch(newStudy('Assignments'),next).observations.length,87);
});
test('one repaired script fills unassigned siblings in the source and other participants, including saved rules',()=>{
  const a=assignmentScript('P1','theme',true),b=assignmentScript('P1','cvd'),c=assignmentScript('P2','cvd');
  const group=createBatch([a,b,c],'Tasks');
  assert.deepEqual(propose(group,a,false,'').changes.map(x=>x.file.id),[b.id,c.id]);
  assert.equal(propose(group,a,false,'',saveRules([a,b])).changes.length,2);
  assert.equal(propose(group,a,false,'theme').changes.length,0);
  const renamed={...c,relative:'other/'+c.relative};
  assert.equal(propose(createBatch([a,renamed],'Tasks'),a,false,'').changes.length,0);
});
test('cross-task repair requires a consistent role and an unambiguous task-local mapping',()=>{
  const a=assignmentScript('P1','theme',true),b=assignmentScript('P1','cvd',true),c=assignmentScript('P2','contrast');
  const count=(files:Source[])=>propose(createBatch(files,'Tasks'),files[0],false,'').changes.length;
  assert.equal(count([a,{...b,materialRole:'log'},c]),0);
  assert.equal(count([a,{...c,target:'task:theme'}]),0);
  assert.equal(count([a,{...c,id:'duplicate'},c]),0);
  assert.equal(count([{...a,target:'order:1'},c]),0);
  assert.equal(count([a,{...c,purpose:'task-reference',materialRole:'log',suggested:false}]),0);
  assert.equal(count([a,{...c,relative:'other.txt'}]),0);
});
test('a task filter still finds unassigned files without a task folder or target',()=>{
  const a={...assignmentScript('P1','theme',true),taskFolder:''},b={...assignmentScript('P2','theme'),taskFolder:'',target:''};
  const group=folderStudy([a,b]);group.tasks=['theme'];
  assert.equal(propose(group,a,false,'theme').changes.length,1);
});

import {dockSources} from '../prototype/sourceEvidence';
test('workspace keeps task submissions and scripts out of Interview',()=>{
 const s=createSample('tasks'),o=s.observations[0];
 const json:Material={id:'json',participantId:o.participantId,sessionId:o.sessionId,scope:'task',scopeObservationId:o.id,
   label:'final_palette.json',path:'final_palette.json',kind:'text',role:'transcript',src:'',materialRole:'submission',text:'{}',
   annotations:[{id:'memo1',quote:'{}',text:'Existing note'}]};
 const png:Material={...json,id:'png',label:'final_palette.png',kind:'image',role:'reference',annotations:undefined};
 const script:Material={...json,id:'script',label:'synthetic_reading_script.txt',materialRole:'transcript',annotations:undefined};
 s.materials=[json,png,script];
 o.outcome={materialId:json.id,colors:[],note:'',evidenceIds:[]};
 o.additionalSubmissions=[{id:'final',value:{...o.outcome,materialId:png.id}}];
 const restored:Study=JSON.parse(JSON.stringify(s));
 assert.deepEqual(dockSources(restored.materials!,o),JSON.parse(JSON.stringify({scripts:[script],interviews:[],files:[json,png]})));
 assert.deepEqual(outcomesFor(restored,o).map(row=>row.value?.materialId).filter(Boolean),['json','png']);
 assert.equal(collectEvidence(restored).find(r=>r.material?.id==='json')?.source,'Other text');
 assert.equal(textSource({...json,label:'interview submission.txt'}),'Other text');
 assert.equal(textSource({...json,label:'interview-data.json',materialRole:undefined}),'Other text');
});
test('Interview only contains applicable interviews and keeps shared and legacy files accessible',()=>{
 const s=createSample('tasks'),o=s.observations[0];
 const shared:Material={id:'shared',participantId:o.participantId,label:'answers.txt',path:'answers.txt',kind:'text',role:'transcript',src:'',scope:'participant',materialRole:'interview',asOutcome:true};
 const legacy:Material={...shared,id:'legacy',label:'Post-task interview',materialRole:undefined,scope:undefined};
 const local:Material={...shared,id:'local',scope:'task',sessionId:o.sessionId,scopeObservationId:o.id};
 const condition:Material={...shared,id:'condition',scope:'condition',scopeCondition:o.condition};
 const items=[shared,legacy,local,condition,{...shared,id:'foreign',participantId:'another'}];
 assert.deepEqual(dockSources(items,o).interviews,[shared,legacy,local,condition]);
 assert.deepEqual(dockSources(items,{...o,id:'another-task',condition:'another condition'}).interviews,[shared,legacy]);
 assert.deepEqual(dockSources(items,{...o,participantId:'unrelated'}).interviews,[]);
 const ref:Material={...legacy,id:'notes',label:'notes.txt'};
 s.materials=[ref];
 assert.equal(textSource(setInterviewOutcome(s,ref.id,true).materials![0]),'Other text');
});

import {timeWindow,trimRange,transcriptBars} from '../prototype/timelineTools';
import {clipFragment,resolveClipLink} from '../prototype/evidenceLinks';
test('zoom and pan stay inside the selected task including an offset task',()=>{
 assert.deepEqual(timeWindow(48,96,1,90),{left:48,right:96,span:48});
 assert.deepEqual(timeWindow(48,96,4,48),{left:48,right:60,span:12});
 assert.deepEqual(timeWindow(48,96,4,72),{left:66,right:78,span:12});
 assert.deepEqual(timeWindow(48,96,4,100),{left:84,right:96,span:12});
 assert.ok(timeWindow(0,0,1,0).span>0);
});
test('drag trim keeps the other edge, enforces camera coverage, and uses the existing edit path',()=>{
 const s=createSample('tasks'),tag=s.assignments[0],clip=s.evidence.find(e=>e.id===tag.evidenceId)!;
 const o=s.observations.find(o=>o.id===clip.observationId)!;
 const r=s.sessions.find(se=>se.id===o.sessionId)!.recordings[0];
 const range=trimRange(s,clip,'end',16.7123,o.end);
 assert.deepEqual(range,{start:clip.start,end:16.712});
 const after=retime(s,tag,tag.codeId,range.start,range.end,o.end);
 assert.ok(isStudy(after));assert.equal(clip.end,15);
 assert.equal(after.evidence.find(e=>e.id===clip.id)?.end,16.712);
 assert.ok(trimRange(s,clip,'start',80,o.end).start<clip.end!);
 assert.ok(trimRange(s,clip,'end',-1,o.end).end>clip.start);
 r.offset=-2;r.duration=17;
 const onCamera={...clip,recordingIds:[r.id]};
 assert.equal(trimRange(s,onCamera,'start',-5,o.end).start,2);
 assert.equal(trimRange(s,onCamera,'end',80,o.end).end,19);
 assert.throws(()=>trimRange(s,{...clip,end:undefined},'start',1,o.end));
});
test('transcript bars follow the cue clock and filters without creating video marks',()=>{
 const s=upgradeMaterials(createSample('tasks')),o=s.observations[0],m=taskTranscriptMaterials(s,o.participantId)[0];
 const cue=materialCues(s,m)[0],c=s.codes.find(c=>c.id==='explore')!;
 const a={id:'quote',codeId:c.id,codeVersion:c.version,cueId:cue.id,taskId:o.id,quote:cue.text,text:'',start:0,end:1};
 const t=patchMaterial(s,m,{annotations:[a,{...a,id:'also'},{...a,id:'missing',cueId:'stale'},{...a,id:'note',codeId:undefined}]});
 const rows=collectEvidence(t,{observationId:o.id});
 const bars=transcriptBars(rows,bookOf(c),streamKey(c),5,10,.1);
 assert.deepEqual(bars.map(b=>[b.from,b.to,b.lane]),[[5,10,0],[5,10,1]]);
 assert.equal(transcriptBars(rows,'another book','',0,48,.1).length,0);
 assert.equal(transcriptBars(rows,bookOf(c),'another stream',0,48,.1).length,0);
 assert.equal(transcriptBars(rows,bookOf(c),'',20,48,.1).length,0);
 assert.deepEqual(t.assignments,s.assignments);assert.deepEqual(t.evidence,s.evidence);
 const independent=patchMaterial(t,m,{context:'independent',annotations:[a]});
 assert.equal(transcriptBars(collectEvidence(independent),bookOf(c),'',0,48,.1).length,0);
});
test('clip links resolve within one project only, including after backup and nickname edits',()=>{
 const s=createSample('tasks'),e=s.evidence[0];
 s.id='a/b #测';e.id='abc?x&y%';
 const hash=clipFragment(s.id,e.id);
 s.participants[0].name='Nickname';
 assert.deepEqual(resolveClipLink([JSON.parse(JSON.stringify(s))],hash),{project:s.id,clip:e});
 assert.equal(resolveClipLink([{...s,id:'other'}],hash),null);
 assert.equal(resolveClipLink([{...s,evidence:[]}],hash),null);
 assert.equal(resolveClipLink([s],'#clip=%'),null);
 assert.equal(resolveClipLink([s],'#evidence-2'),undefined);
});
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
test('interactive report opens the referenced entry on load and after a fragment change',()=>{
 const source=readFileSync('prototype/reviewRuntime.js','utf8');
 let scrolls=0;
 const filter={selectedIndex:1,get value(){return this.selectedIndex?'Other':''},dataset:{field:'code'}};
 const panel={open:false,querySelectorAll:(key:string)=>key==='select'?[filter]:[entry],querySelector:()=>({})};
 const entry={hidden:true,closest:()=>panel,classList:{contains:(c:string)=>c==='qr-proof'},scrollIntoView:()=>scrolls++};
 const location={hash:'#evidence-7'};
 const actions:Record<string,()=>void>={};
 const document={getElementById:(k:string)=>k==='evidence-7'?entry:null,addEventListener:()=>{}};
 runInNewContext(source,{document,location,window:{addEventListener:(k:string,f:()=>void)=>{actions[k]=f}}});
 assert.equal(panel.open,true);assert.equal(entry.hidden,false);assert.equal(filter.selectedIndex,0);
 assert.equal(scrolls,1);
 location.hash='#evidence-8';actions.hashchange();assert.equal(scrolls,1);
 location.hash='#evidence-7';actions.hashchange();assert.equal(scrolls,2);
});

import {defaultLayout,placePanel,parseLayout,notesInWorkspace,resizePanel} from '../prototype/workspaceDock';
import {interviewTasks} from '../prototype/sourceEvidence';

test('workspace docking preserves siblings and collapsed state, resetting height on a column change',()=>{
 const layout={...defaultLayout,sizes:{outcome:260,sidebar:410},collapsed:['text' as const]};
 const next=placePanel(layout,'outcome',{column:0,before:'coding'});
 assert.deepEqual(next.columns,[['video','outcome','coding'],['text']]);
 assert.deepEqual(next.sizes,{sidebar:410});
 assert.deepEqual(next.collapsed,['text']);
 assert.deepEqual(parseLayout(JSON.stringify(next)),next);
 assert.equal(parseLayout('{"columns":[["text","text"],["coding","outcome"]]}'),defaultLayout);
 assert.deepEqual(placePanel(next,'text',{column:0}).columns,[['video','outcome','coding','text'],[]]);
 assert.deepEqual(placePanel(layout,'coding',{column:0,before:'video'}).columns[0],['coding','video']);
 assert.equal(placePanel(next,'text',{column:1}),next);
 const swapped=placePanel(layout,'coding',{column:1,swap:'outcome'});
 assert.deepEqual(swapped.columns,[['video','outcome'],['text','coding']]);
 assert.deepEqual(swapped.sizes,{sidebar:410});
 assert.deepEqual(layout.columns,defaultLayout.columns);
});
test('workspace combines general notes for one participant with timed notes for just this task',()=>{
 const general={participantId:'p'},timed={...general,observationId:'one',start:0};
 const notes=[general,timed,{...timed,observationId:'two'},{participantId:'q'}];
 assert.deepEqual(notesInWorkspace(notes,'p','one'),[timed,general]);
 assert.deepEqual(notesInWorkspace(notes,'p','two'),[notes[2],general]);
});
test('shared interview links to clips and whole observations across tasks without copying evidence or syncing clocks',()=>{
 const s=upgradeMaterials(createSample('tasks')),o=s.observations[0];
 const other=s.observations.find(t=>t.id!==o.id&&t.participantId===o.participantId)!;
 const unrelated=s.observations.find(t=>t.participantId!==o.participantId)!;
 const interview:Material={id:'review',kind:'text',role:'transcript',src:'',path:'interview.txt',label:'Debrief',participantId:o.participantId,scope:'participant',materialRole:'interview',context:'independent',text:'I compared both.'};
 const a={id:'quote',quote:interview.text,text:'',codeId:'help',codeVersion:1,start:1,end:30};
 assert.ok(interviewTasks(s,interview,a).every(t=>t.participantId===o.participantId));
 const [origin,second]=[o,other].map(t=>clipOptions(s,interview,a,t)[0]);
 assert.ok(origin&&!origin.overlap&&second&&!second.overlap);
 const draft={...a,assignmentIds:[origin.tag.id,second.tag.id],observationIds:[other.id]};
 const saved=JSON.parse(JSON.stringify(saveExcerptLinks(s,interview,draft,o)));
 assert.ok(isStudy(saved));
 const current=collectEvidence(saved,{observationId:o.id}).find(r=>r.source==='Interview')!;
 const next=collectEvidence(saved,{observationId:other.id}).find(r=>r.source==='Interview')!;
 assert.equal(current.stale,false);assert.equal(next.stale,false);
 assert.equal(next.timing,undefined);assert.deepEqual(next.links,[second.tag.id]);
 assert.deepEqual(current.links,[origin.tag.id]);assert.deepEqual(current.linkedTasks,[]);
 assert.deepEqual(next.linkedTasks?.map(t=>t.id),[other.id]);
 assert.equal(collectEvidence(saved).filter(r=>r.source==='Interview').length,1);
 assert.equal(collectEvidence(saved,{observationId:unrelated.id}).some(r=>r.source==='Interview'),false);
 assert.deepEqual(saved.evidence,JSON.parse(JSON.stringify(s.evidence)));
 assert.throws(()=>saveExcerptLinks(s,interview,{...draft,observationIds:[unrelated.id]},o));
 assert.throws(()=>saveExcerptLinks(s,{...interview,scope:'task',scopeObservationId:o.id,sessionId:o.sessionId},draft,o));
 assert.throws(()=>saveExcerptLinks(s,interview,{...a,assignmentIds:['not-a-mark']},o));
 const cleared=setExcerptClipLink(saved,interview.id,a.id,other,second.tag.id,false);
 assert.deepEqual(collectEvidence(cleared).find(r=>r.source==='Interview')?.links,[origin.tag.id]);
});


import {preferredTranscript} from '../prototype/sourceEvidence';
test('Transcript opens an available script when the recording has no subtitles and respects explicit choices',()=>{
 const s=upgradeMaterials(createSample('tasks')),o=s.observations[0],recordings=s.sessions[0].recordings;
 const script:Material={id:'script',label:'synthetic_reading_script.txt',path:'synthetic_reading_script.txt',participantId:o.participantId,sessionId:o.sessionId,kind:'text',role:'transcript',materialRole:'transcript',scope:'task',src:'',text:'Test passage',textMode:'static'};
 const synced:Material={...script,id:'synced',recordingId:recordings[1].id,textMode:'timed',transcriptOrigin:'uploaded'};
 assert.equal(preferredTranscript([],recordings[0].id),undefined);
 assert.equal(preferredTranscript([synced,script],recordings[0].id),script);
 assert.equal(preferredTranscript([script,synced],recordings[1].id),synced);
 assert.equal(preferredTranscript([script,synced],recordings[1].id,script.id),script);
 assert.equal(preferredTranscript([script],recordings[0].id,'removed'),script);
});

test('each pinned script resizes and resets independently of the player and the source panel',()=>{
 const video=resizePanel(defaultLayout,'video',275,1200);
 const reader=resizePanel(video,'text',300,1200);
 const pinned=resizePanel(reader,'script:first',260,1200);
 const both=resizePanel(pinned,'script:second',80,1200);
 const restored=parseLayout(JSON.stringify(both));
 assert.deepEqual(restored.sizes,{video:275,text:300,'script:first':260,'script:second':100});
 const smaller=resizePanel(restored,'video',190,1200);
 assert.equal(smaller.sizes['script:first'],260);
 assert.deepEqual(resizePanel(smaller,'script:first',undefined,1200).sizes,{video:190,text:300,'script:second':100});
 assert.deepEqual(reader.sizes,{video:275,text:300});
});

test('new clips stay inside the task and zoom only changes the visible window',()=>{
  const limits={start:10,end:40};
  assert.deepEqual(initialClip(8,limits),{start:10,end:15});
  const clip=initialClip(22.1234,limits);
  assert.deepEqual(clip,{start:22.123,end:27.123});
  assert.deepEqual(initialClip(39,limits),{start:39,end:40});
  assert.deepEqual(initialClip(40,limits),{start:35,end:40});
  assert.deepEqual(clipDetailWindow(limits,{start:10,end:15}),{start:10,end:16});
  assert.deepEqual(clipDetailWindow(limits,{start:39.9,end:40}),{start:39.65,end:40});
  assert.deepEqual(clipDetailWindow(limits,limits),limits);
});
test('a range in Notes survives JSON without changing the recording or coding statistics',()=>{
  const s=createSample('tasks'),o=s.observations[0],r=s.sessions[0].recordings[1];
  const copy=saveCodingNote(s,o.id,{start:12.225,end:17.205,text:'Review',ids:[r.id],limit:o.end});
  const backup=JSON.parse(JSON.stringify(copy));
  assert.ok(isStudy(backup));
  const n=backup.workspaceNotes!.at(-1)!;
  assert.deepEqual([n.start,n.end,n.recordingIds,n.observationId,n.text],[12.225,17.205,[r.id],o.id,'Review']);
  assert.equal(copy.sessions,s.sessions);
  assert.equal(copy.observations,s.observations);
  assert.equal(copy.evidence,s.evidence);
  assert.equal(copy.assignments,s.assignments);
  assert.deepEqual(observationRows(copy,filters,'strategy',''),observationRows(s,filters,'strategy',''));
});
test('workspace recording titles use session order and keep original filenames for lookup',()=>{
  const name='color-buddy_abcdef0123456789abcdef01_freestyle-task-colorbuddy_10.mp4';
  assert.equal(compactFileName(name),'color-buddy · freestyle · 10.mp4');
  assert.equal(compactFileName('final_palette.png'),'final_palette.png');
  const rs=createSample('tasks').sessions[0].recordings;
  rs[0].label=rs[1].label=name;
  assert.equal(shortRecording(rs,rs[0].id),'Video 1');
  assert.equal(shortRecording(rs,rs[1].id),'Video 2');
  assert.ok(recordingLabel(rs,rs[0].id).endsWith(name));
});

import {excludeRange,restoreRange,mergedCuts,workspaceLength,skipCuts,intersectsCut,elapsedTime,playbackSpans} from '../prototype/workspaceCuts';
test('Workspace exclusions keep raw times and linked evidence, round-trip, and never change analysis denominators',()=>{
  const s=createSample('tasks'),o=s.observations[0];
  const a=excludeRange(s,o.id,{start:1.5,end:10.5});
  assert.equal(workspaceLength(a.observations[0]),39);
  assert.equal(a.observations[0].end,48);
  assert.equal(a.observations[1],s.observations[1]);
  assert.equal(a.evidence,s.evidence);
  assert.equal(a.assignments,s.assignments);
  assert.equal(a.sessions,s.sessions);
  const json=JSON.parse(JSON.stringify(a));
  assert.ok(isStudy(json));
  const get=(study:typeof s)=>observationRows(study,{...filters,preview:true},'all','')[0];
  assert.deepEqual(get(json),{...get(s),workspace_seconds:39,excluded_seconds:9});
  assert.deepEqual(restoreRange(a,o.id,0),s);
  for(const bad of [{start:-1,end:3},{start:2,end:3},{start:0,end:48},{start:20,end:20},{start:2,end:50},{start:NaN,end:5}])
    assert.throws(()=>excludeRange(a,o.id,bad));
  json.observations[0].workspaceCuts=[{start:1,end:49}];
  assert.equal(isStudy(json),false);
});
test('overlapping exclusions skip once and can be restored independently',()=>{
  let s=createSample('tasks');
  const id=s.observations[0].id;
  for(const [start,end] of [[4,10],[8,13],[13,17]])s=excludeRange(s,id,{start,end});
  const cuts=mergedCuts(s.observations[0].workspaceCuts!,0,48);
  assert.deepEqual(cuts,[{start:4,end:17}]);
  assert.equal(skipCuts(4,cuts),17);
  assert.equal(skipCuts(3.999,cuts),3.999);
  assert.ok(!intersectsCut(cuts,0,4)&&!intersectsCut(cuts,17)&&intersectsCut(cuts,0,18));
  assert.equal(workspaceLength(s.observations[0]),35);
  const restored=restoreRange(s,id,1);
  assert.equal(workspaceLength(restored.observations[0]),38);
});
test('scrubbing the workspace clock uses the original time, including at splices, offsets and part boundaries',()=>{
  const parts=[{id:'a',from:10,to:30},{id:'b',from:16,to:27}];
  const {spans,total}=playbackSpans(parts,[{start:9,end:12},{start:15,end:18},{start:21,end:25},{start:29,end:30}]);
  assert.equal(total,15);
  assert.equal(atPosition(spans,0)?.time,12);
  assert.equal(atPosition(spans,3)?.time,18);
  assert.equal(atPosition(spans,6)?.time,25);
  assert.equal(atPosition(spans,10)?.part.id,'b');
  assert.equal(atPosition(spans,10)?.time,18);
  assert.equal(atPosition(spans,15)?.time,27);
  for(const t of [0,1.25,3,6,8.5,10,13,15]){
    const p=atPosition(spans,t)!;
    assert.equal(elapsedTime(spans,p.part.id,p.time),t);
  }
});
test('coding a selection after an exclusion uses source time and supports existing evidence links',()=>{
  const study=createSample('tasks'),o=study.observations[0],r=study.sessions[0].recordings[1];
  const s=excludeRange(study,o.id,{start:0,end:9});
  const result=saveCodingNote(s,o.id,{start:17,end:20,limit:o.end,ids:[r.id],codeId:'explore',text:''});
  const added=result.evidence.at(-1)!;
  assert.equal(added.start,17);
  assert.deepEqual(added.mediaTimes,[{recordingId:r.id,start:19,end:22}]);
  assert.equal(result.workspaceNotes,s.workspaceNotes);
  assert.equal(result.assignments.at(-1)!.evidenceId,added.id);
  const linked=setClipLink(saveOutcome(result,o,'trial',{colors:[],note:'Test',evidenceIds:[]}),o.id,added.id,'trial',true);
  assert.ok(linkedClips(linked,linked.observations[0]).has(added.id));
  assert.ok(isStudy(JSON.parse(JSON.stringify(linked))));
});


import {recordingMarks,marksInSelection,hasExactMark} from '../prototype/selectionMarks';
test('selection lists overlapping intervals and points only for the chosen task and recording',()=>{
 const s=upgradeMaterials(createSample('tasks')),o=s.observations[0];
 const [a,b]=s.sessions.find(x=>x.id===o.sessionId)!.recordings;
 const marks=recordingMarks(s,o.id,a.id);
 assert.deepEqual(marksInSelection(marks,{start:14,end:25}).map(m=>m.code.id),['explore','help']);
 assert.deepEqual(marksInSelection(marks,{start:15,end:20}),[]);
 assert.deepEqual(marksInSelection(marks,{start:20,end:21}).map(m=>m.clip.start),[20]);
 assert.equal(hasExactMark(marks,{start:4,end:15},'explore'),true);
 assert.equal(hasExactMark(marks,{start:4,end:15},'reflect'),false);
 assert.equal(hasExactMark(marks,{start:4,end:14.999},'explore'),false);
 const clip=marks.find(m=>m.code.id==='explore')!.clip;
 clip.recordingIds=[b.id];
 assert.ok(!recordingMarks(s,o.id,a.id).some(m=>m.clip.id===clip.id));
 assert.ok(recordingMarks(s,o.id,b.id).some(m=>m.clip.id===clip.id));
 assert.ok(!recordingMarks(s,s.observations[1].id,b.id).some(m=>m.clip.id===clip.id));
});

import {brushRange,seekInRange,moveRange,windowAt,rangeStreams,overviewLanes,codingLanes,readClock,durationLabel,dragTiming,matchingCodes} from '../prototype/rangeTools';
import {displayClipRange} from '../prototype/clipEditing';
test('zoom, pan and dragging use original time including a nonzero task start',()=>{
 const bounds={start:48,end:96},selection={start:50.125,end:52.625};
 assert.deepEqual(windowAt(bounds,4,49),{start:48,end:60});
 assert.deepEqual(windowAt(bounds,4,96),{start:84,end:96});
 assert.deepEqual(windowAt(bounds,1,77),bounds);
 assert.deepEqual(moveRange(bounds,selection,-5),{start:48,end:50.5});
 assert.deepEqual(moveRange(bounds,selection,99),{start:93.5,end:96});
 assert.deepEqual(brushRange(bounds,52.625,50.125),selection);
 assert.deepEqual(brushRange(bounds,47,51),{start:48,end:51});
 assert.equal(brushRange(bounds,54,54),undefined);
});
test('compact workspace labels keep subsecond source times intact',()=>{
 const e={...createSample('tasks').evidence[0],start:32.4,end:89.185};
 assert.equal(displayClipRange(e),'00:32–01:29');
 assert.equal(clipRange(e),'00:32.4–01:29.185');
 assert.equal(durationLabel(.123),'<1 s');
 assert.equal(durationLabel(56.785),'57 s');
 assert.equal(readClock('01:29'),89);
 assert.equal(readClock('89'),89);
 assert.equal(readClock('1:60'),undefined);
});
test('range editor stacks simultaneous marks and keeps unused codebooks ready to code',()=>{
 const s=upgradeMaterials(createSample('tasks')),o=s.observations[0];
 const marks=recordingMarks(s,o.id,s.sessions[0].recordings[0].id);
 const first=marks[0];
 const extra={...first.code,book:'Decisions',id:'comparison'};
 const rows=rangeStreams([...s.codes,extra],[first,{...first,clip:{...first.clip,start:6,end:11}},...marks.slice(1)],{start:5,end:21},600);
 assert.deepEqual(rows.map(r=>[r.key,r.height,r.bars.length]),[['Main',2,3],['Decisions',1,0]]);
 assert.deepEqual(rows[0].bars.map(m=>m.lane),[0,1,0]);
 assert.equal(rows[1].codes[0].id,extra.id);
});

test('dragging a coded block moves or trims its original recording times without adding evidence',()=>{
 const s=upgradeMaterials(createSample('tasks')),o=s.observations[0], [a,b]=s.sessions[0].recordings;
 const marks=recordingMarks(s,o.id,a.id),m=marks.find(m=>m.code.id==='explore')!;
 assert.deepEqual(dragTiming(s,m,'start',2,o),{start:6,end:15});
 assert.deepEqual(dragTiming(s,m,'end',100,o),{start:4,end:48});
 assert.deepEqual(dragTiming(s,m,'move',-100,o),{start:0,end:11});
 const moved=dragTiming(s,m,'move',4.125,o);
 assert.deepEqual(moved,{start:8.125,end:19.125});
 const updated=retime(s,m.tag,m.code.id,moved.start,moved.end,o.end);
 assert.equal(updated.evidence.length,s.evidence.length);
 const after=recordingMarks(updated,o.id,b.id).find(n=>n.tag.id===m.tag.id)!;
 assert.equal(after.clip.id,m.clip.id);
 assert.equal(after.clip.start,moved.start);
 assert.equal(m.clip.start,4);
 assert.ok(hasExactMark([after],moved,m.code.id));
 const point=marks.find(n=>n.clip.end===undefined)!;
 assert.deepEqual(dragTiming(s,point,'move',3,o),{start:point.clip.start+3,end:undefined});
 b.duration=32;
 assert.deepEqual(dragTiming(s,m,'move',80,o),{start:19,end:30});
 assert.deepEqual(dragTiming(s,m,'end',80,o),{start:4,end:30});
});
test('search matches names, codebooks and definitions and only offers valid codes for the mode',()=>{
 const s=upgradeMaterials(createSample('tasks'));
 const source=s.codes.find(c=>c.id==='explore')!;
 const choices=Array.from({length:120},(_,i)=>({...source,id:'item'+i,label:'Option '+i,book:'Actions',definition:'Comparing routes'}));
 assert.deepEqual(matchingCodes(choices,'aCtions 119 ROUTES',false),[choices[119]]);
 assert.deepEqual(matchingCodes(choices,'other',true),[]);
 const point=s.codes.find(c=>c.kind==='point')!;
 const candidates=[point,{...source,archived:true},{...source,textOnly:true},source];
 assert.deepEqual(matchingCodes(candidates,'',false),[source]);
 assert.deepEqual(matchingCodes(candidates,'',true),[point,source]);
});


import {codesForSelection} from '../prototype/selectionMarks';
test('one workspace selection supports several codes and matches only the same task and recording set',()=>{
 const s=upgradeMaterials(createSample('tasks')),o=s.observations[0],[a,b]=s.sessions[0].recordings;
 const ids=[a.id,b.id],range={start:6.251,end:13.875};
 const input={text:'',ids,limit:o.end,...range};
 const once=saveCodingNote(s,o.id,{...input,codeId:'explore'});
 const twice=saveCodingNote(once,o.id,{...input,codeId:'strategy'});
 assert.deepEqual(codesForSelection(twice,o.id,[b.id,a.id],range),new Set(['explore','strategy']));
 assert.deepEqual(codesForSelection(twice,o.id,[a.id],range),new Set());
 assert.deepEqual(codesForSelection(twice,s.observations[1].id,ids,range),new Set());
 assert.deepEqual(codesForSelection(twice,o.id,ids,{...range,end:13.9}),new Set());
 assert.deepEqual(codesForSelection(twice,o.id,ids),new Set());
 const removed=recordRemovals(twice,removeMark(twice,twice.assignments.at(-1)!));
 assert.deepEqual(codesForSelection(removed,o.id,ids,range),new Set(['explore']));
 assert.ok(isStudy(removed));
});


import {liveCodingStep,cutImpact,cutWithCoding} from '../prototype/rangeCoding';
test('timeline buttons mark the playhead independently of whole-range assignment',()=>{
 const range={start:14,end:107};
 assert.deepEqual(liveCodingStep('interval',33,range),{type:'start',at:33});
 assert.deepEqual(liveCodingStep('interval',45,range,'explore'),{type:'finish',at:45});
 assert.deepEqual(liveCodingStep('point',39,range,'explore'),{type:'point',at:39});
 assert.deepEqual(liveCodingStep('interval',107,range,'explore'),{type:'finish',at:107});
 assert.deepEqual(liveCodingStep('interval',107,range),{type:'start',at:14});
});
test('an existing whole-range code still allows a live subclip of the same code',()=>{
 const study=createSample('tasks'),o=study.observations[0],ids=[study.sessions[0].recordings[0].id];
 const input={text:'',ids,limit:o.end,codeId:'explore'},range={start:7,end:27};
 const whole=saveCodingNote(study,o.id,{...input,...range});
 assert.ok(codesForSelection(whole,o.id,ids,range).has(input.codeId));
 const start=liveCodingStep('interval',10,range).at,end=liveCodingStep('interval',15,range,input.codeId).at;
 const both=saveCodingNote(whole,o.id,{...input,start,end});
 assert.deepEqual(both.evidence.slice(-2).map(e=>[e.start,e.end]),[[7,27],[10,15]]);
});
test('delete range splits crossing marks and updates source offsets, linked outcomes, excerpts and alternatives',()=>{
 const s=upgradeMaterials(createSample('tasks')),o=s.observations[0],m=taskTranscriptMaterials(s,'P01')[0];
 const input={start:4,end:28,ids:s.sessions[0].recordings.map(r=>r.id),limit:o.end,text:'split'};
 const a=saveCodingNote(s,o.id,{...input,codeId:'explore'});
 const b=saveCodingNote(a,o.id,{...input,codeId:'reflect'});
 const first=a.assignments.at(-1)!,second=b.assignments.at(-1)!;
 const paired=groupClips(b,[first.id,second.id],'choice');
 const linked=saveExcerptLinks(paired,m,{id:'q',text:'',quote:'Clip',codeId:'explore',codeVersion:1,taskId:o.id,assignmentIds:[first.id]},o);
 const current=saveOutcome(linked,o,'trial',{colors:[],note:'Result',evidenceIds:[first.evidenceId]});
 const source=JSON.stringify(current);
 const next=cutWithCoding(current,o.id,{start:10,end:20});
 const pieces=next.evidence.filter(e=>e.memo==='split');
 assert.deepEqual(pieces.map(e=>[e.start,e.end]),[[4,10],[20,28],[4,10],[20,28]]);
 assert.deepEqual(pieces.slice(0,2).map(e=>[e.mediaTimes![1].start,e.mediaTimes![1].end]),[[6,12],[22,30]]);
 assert.deepEqual(next.observations[0].outcome!.evidenceIds,pieces.slice(0,2).map(e=>e.id));
 const marks=next.assignments.filter(tag=>pieces.slice(0,2).some(e=>e.id===tag.evidenceId));
 const excerpt=next.materials!.find(v=>v.id===m.id)!.annotations!.find(v=>v.id==='q')!;
 assert.deepEqual(linkIds(excerpt),marks.map(v=>v.id));
 assert.deepEqual([...relations(next).values()].map(items=>items.map(i=>i.tag.relation!.rank)),[[0,1],[0,1]]);
 assert.equal(JSON.stringify(current),source);
 assert.equal(workspaceLength(next.observations[0]),workspaceLength(o)-10);
 assert.ok(isStudy(JSON.parse(JSON.stringify(next))));
});
test('delete range is half open, drops contained marks and trims just the overlapping ends',()=>{
 const s=createSample('tasks'),o=s.observations[0],ids=[s.sessions[0].recordings[0].id];
 let current=s;
 for(const [start,end] of [[2,10],[7,14],[12,16],[15,22],[20,25],[10],[20]]){
  current=saveCodingNote(current,o.id,{start,end,ids,limit:o.end,text:'boundary',codeId:end?'explore':'help'});
 }
 const range={start:10,end:20};
 assert.equal(cutImpact(current,o.id,range)-cutImpact(s,o.id,range),4);
 const next=recordRemovals(current,cutWithCoding(current,o.id,range));
 assert.deepEqual(next.evidence.filter(e=>e.memo==='boundary').map(e=>[e.start,e.end]),[[2,10],[7,10],[20,22],[20,25],[20,undefined]]);
 assert.deepEqual(next.evidence.filter(e=>e.observationId!==o.id),s.evidence.filter(e=>e.observationId!==o.id));
 assert.ok(isStudy(JSON.parse(JSON.stringify(next))));
});

test('clicks and mark inspection seek inside the original playback range without moving either edge',()=>{
 const selection=Object.freeze({start:14.02,end:107.9});
 assert.deepEqual([0,14.02,57,107.9,344].map(t=>seekInRange(t,selection)),[14.02,14.02,57,107.9,107.9]);
 assert.equal(seekInRange(320),320);
});
test('deleting a single coded clip leaves the other marks and video playback intact',()=>{
 const study=createSample('tasks'),task=study.observations[0],selection={start:3,end:35};
 const clips=recordingMarks(study,task.id,study.sessions[0].recordings[0].id);
 const added=saveCodingNote(study,task.id,{start:6,end:12,limit:task.end,ids:[study.sessions[0].recordings[0].id],codeId:'explore',text:''});
 const removed=recordRemovals(added,removeMark(added,added.assignments.at(-1)!));
 const remaining=recordingMarks(removed,task.id,study.sessions[0].recordings[0].id);
 assert.deepEqual(marksInSelection(remaining,selection).map(m=>m.tag.id),marksInSelection(clips,selection).map(m=>m.tag.id));
 assert.equal(removed.observations[0].workspaceCuts,undefined);
 assert.equal(workspaceLength(removed.observations[0]),workspaceLength(task));
 assert.ok(isStudy(removed));
});

test('the selection overview reuses the first free lane, including at adjacent boundaries',()=>{
 const view={start:0,end:344};
 const short=[{clip:{start:2,end:4}},{clip:{start:14,end:47}},{clip:{start:62,end:86}},{clip:{start:86,end:100}}];
 assert.equal(overviewLanes(short,view).count,1);
 const long={clip:{start:14,end:134}};
 const {bars,count}=overviewLanes([...short,long],view);
 assert.equal(count,2);
 assert.deepEqual(bars.map(b=>b.lane),[0,0,1,1,1]);
 assert.equal(bars[1].mark,long);
 assert.equal(overviewLanes([long,...short],{start:48,end:60}).count,1);
 assert.equal(overviewLanes(short,{start:47,end:62}).count,0);
});
test('the overview only stacks concurrent marks, including points and more than three overlaps',()=>{
 const clips=[{start:1,end:10},{start:2,end:6},{start:3,end:9},{start:5},{start:5},{start:6},{start:10}];
 const {bars,count}=overviewLanes(clips.map(clip=>({clip})),{start:4,end:11});
 assert.equal(count,5);
 assert.deepEqual(bars.map(b=>b.lane),[0,1,2,3,4,1,0]);
 assert.equal(bars[0].from,4);
});

test('live coding shares the selection and stream lane until a real overlap',()=>{
 const view={start:0,end:344};
 const marks=[{start:27,end:36},{start:43,end:55},{start:76,end:94}].map(clip=>({clip}));
 const draft=codingLanes(marks,view,109,118);
 assert.equal(draft.count,1);
 assert.deepEqual(draft.bars.map(b=>b.lane),[0,0,0,0]);
 assert.equal(draft.bars[3].mark,undefined);
 assert.equal(codingLanes(marks,view,94,118).count,1);
 assert.equal(codingLanes(marks,view,93,118).count,2);
 assert.equal(codingLanes(marks,view,36,43).count,1);
 assert.equal(codingLanes(marks,view,36,43.001).count,2);
 assert.equal(codingLanes(marks,view,36,36).bars.length,3);
 assert.equal(marks.length,3);
});

test('short adjacent clips and the live bar pack by time at every zoom level',()=>{
 const marks=[{start:20,end:20.1},{start:20.1,end:20.2},{start:20.21,end:20.22}].map(clip=>({clip}));
 for(const view of [{start:0,end:344},{start:20,end:21}]){
   assert.equal(codingLanes(marks,view,20.22,20.25).count,1);
   assert.equal(codingLanes(marks,view,20.15,20.25).count,2);
 }
 assert.equal(codingLanes(marks,{start:21,end:22},20.22,20.25).count,0);
});

test('workspace recording titles distinguish camera labels and audio without renumbering sources',()=>{
  const rs=createSample('tasks').sessions[0].recordings;
  rs[0].label='Screen recording';
  rs[1].label='participant_10.WAV';
  assert.equal(shortRecording(rs,rs[0].id),'Video 1 · Screen recording');
  assert.equal(shortRecording(rs,rs[1].id),'Audio 2');
  assert.equal(shortRecording(rs,'missing'),'Recording unavailable');
  assert.equal(rs[1].label,'participant_10.WAV');
});

import {outcomeFileKind,outcomeMaterial,uploadPlacement} from '../prototype/outcomeUpload';
test('outcomes reject recordings and default to visible submissions or subtitles',()=>{
 const rec=[{id:'screen',label:'demo.mp4',offset:0,src:''},{id:'cam',label:'camera.mp4',offset:0,src:''}];
 assert.deepEqual(uploadPlacement('final_palette.json',rec),{scope:'task',materialRole:'submission',asOutcome:true});
 for(const name of ['video.mp4','SOUND.WAV','video.mov','audio.mp3','unrecognized.mkv']){
   assert.throws(()=>outcomeFileKind({name,size:50}));
 }
 assert.deepEqual(uploadPlacement('demo.srt',rec),{scope:'recording',materialRole:'transcript',asOutcome:true,recordingTarget:'screen'});
 assert.equal(uploadPlacement('other.vtt',rec).recordingTarget,undefined);
 assert.equal(outcomeFileKind({name:'values.tsv',size:50}),'text');
 assert.throws(()=>outcomeFileKind({name:'values.csv',size:3*1024*1024}),/2 MB/);
});
test('new task upload stays attached once without replacing earlier submissions',()=>{
 const s=createSample('tasks'),o=s.observations[0];
 const input={id:'new-file',kind:'text' as const,label:'final_palette.json',text:'{}'};
 const m=outcomeMaterial(s,o,{scope:'task',materialRole:'submission'},input,true);
 const prior=saveOutcome(s,o,'trial',{note:'previous',evidenceIds:[],colors:[]});
 const updated=saveOutcome({...prior,materials:[...prior.materials??[],m]},o,'new-submission',{materialId:m.id,note:'',colors:[],evidenceIds:[]});
 assert.ok(isStudy(updated));
 assert.equal(m.scopeObservationId,o.id);
 assert.equal(m.materialRole,'submission');
 assert.equal(updated.observations[0].outcome?.note,'previous');
 const linked=outcomesFor(updated,updated.observations[0]).filter(r=>r.value?.materialId===m.id);
 assert.equal(linked.length,1);
 const removed=saveOutcome(updated,o,linked[0].id);
 assert.ok(!outcomesFor(removed,removed.observations[0]).some(r=>r.value?.materialId===m.id));
});
test('every file added in Outcomes remains visible with its own scope and details',()=>{
 const s=createSample('tasks'),o=s.observations[0],rec=s.sessions.find(x=>x.id===o.sessionId)!.recordings[0];
 const file={id:'extra',label:'notes.txt',kind:'text' as const,text:'Example'};
 const shared=outcomeMaterial(s,o,{scope:'participant',materialRole:'interview'},file,false);
 const condition=outcomeMaterial(s,o,{scope:'condition',materialRole:'questionnaire'},{...file,id:'questionnaire'},false);
 const linked=outcomeMaterial(s,o,{scope:'recording',materialRole:'log',recordingTarget:rec.id},{...file,id:'log'},false);
 const next={...s,materials:[...s.materials??[],shared,condition,linked]};
 assert.ok(isStudy(next));
 assert.equal(shared.sessionId,undefined);
 assert.equal(shared.interview,true);
 assert.equal(condition.scopeCondition,o.condition);
 assert.equal(linked.scopeRecordingId,rec.id);
 const ids=outcomesFor(next,o).map(r=>r.value?.materialId);
 assert.ok(ids.includes(shared.id)&&ids.includes(condition.id)&&ids.includes(linked.id));
 assert.throws(()=>outcomeMaterial(s,o,{scope:'recording',materialRole:'transcript'},file,false),/recording/);
 const renamed=saveOutcome(next,o,'material:extra',{materialId:'extra',name:'Follow up',note:'See Q2',colors:[],evidenceIds:[]});
 const row=outcomesFor(renamed,o).find(r=>r.id==='material:extra')!;
 assert.equal(row.label,'Follow up');
 assert.equal(row.value?.note,'See Q2');
 assert.equal(renamed.materials?.find(m=>m.id==='extra')?.label,'notes.txt');
 const removed=saveOutcome(renamed,o,'material:extra');
 assert.ok(!outcomesFor(removed,o).some(r=>r.id==='material:extra'));
 assert.ok(removed.materials?.find(m=>m.id==='extra')?.interview);
 assert.ok(isStudy(removed));
});


import {suggestedFileName,similarFileNames} from '../prototype/fileNaming';
import {canPinBelowVideo,originalFilename} from '../prototype/recordingEvidence';
test('suggestions use participant, task and view and match the same camera only',()=>{
  const study=createSample('tasks');
  const source=participantMaterials(study,'P01').find(m=>m.role==='primary')!;
  const name=suggestedFileName(study,source);
  assert.equal(name,'Participant 01 · Route planning · Video 1');
  const matches=similarFileNames(study,source,name);
  assert.equal(matches.length,5);
  assert.ok(matches.every(m=>originalFilename(m.file)==='screen.mp4'));
  assert.ok(matches.some(m=>m.name==='Participant 02 · Information search · Video 1'));
  const {next}=renameFiles(study,[{file:source,name},...matches]);
  assert.equal(shortRecording(next.sessions[0].recordings,source.id),name);
  assert.equal(next.sessions[0].recordings[1].label,'Context camera');
  assert.equal(study.sessions[0].recordings[0].label,'Screen recording');
  const renamed=participantMaterials(next,'P01').find(m=>m.id===source.id)!;
  assert.equal(originalFilename(renamed),'screen.mp4');
  assert.equal(originalFilename(renameFile(next,renamed,'Third name').next.sessions[0].recordings[0]),'screen.mp4');
  assert.deepEqual(next.evidence,study.evidence);
  assert.deepEqual(next.assignments,study.assignments);
  assert.ok(isStudy(JSON.parse(JSON.stringify(next))));
});
test('reuse edited participant and task names across matching original filenames only',()=>{
  const study=createSample('tasks');
  for(const p of study.participants)p.name=p.id;
  for(const o of study.observations)o.task=o.sessionId.endsWith('1')?'Z':'Y';
  for(const s of study.sessions){
    const t=s.id.endsWith('1')?'Z':'Y';
    const r=s.recordings[0];
    r.path=s.participantId+'/color-buddy_'+s.participantId+'_'+t+'-task-colorbuddy_10.mp4';
    r.label=r.path.split('/').pop()!;
  }
  study.sessions.at(-1)!.recordings[0].path='unrelated.mp4';
  const m=participantMaterials(study,'P01')[0];
  assert.equal(suggestedFileName(study,m),'Participant 1 · Task Z · Video 1');
  const matches=similarFileNames(study,m,'Review · Participant 1 · Task Z');
  assert.equal(matches.length,4);
  assert.ok(matches.some(row=>row.name==='Review · Participant 2 · Task Y'));
  assert.deepEqual(similarFileNames(study,m,'Fixed label'),[]);
  assert.deepEqual(similarFileNames(study,m,'P010'),[]);
  assert.equal(originalFilename({...m,path:'folder\\capture.mov'}),'capture.mov');
});
test('renaming implicit transcripts keeps the original source and linked cues',()=>{
  const s=createSample('tasks'),m=participantMaterials(s,'P01').find(f=>f.transcriptSessionId)!;
  const next=renameFile(s,m,'Notes from the session').next;
  assert.equal(participantMaterials(next,'P01').filter(f=>f.id===m.id).length,1);
  assert.equal(next.materials!.find(f=>f.id===m.id)!.path,m.path);
  assert.deepEqual(s.transcripts,next.transcripts);
});

import {namingPreview,sequenceName,suggestedTask,withAliases} from '../prototype/stagedNames';
import {taskLabel} from '../prototype/model';
test('upload preview is optional, preserves file identity, and carries display names through a saved draft',()=>{
  const s=newStudy('Optional naming');
  const b=folderStudy([pathExample('P01','A'),pathExample('P02','A')]);
  const snapshot=structuredClone(b);
  const {study,files}=namingPreview(s,b);
  const suggestion=suggestedFileName(study,files[0]);
  const matches=similarFileNames(study,files[0],suggestion,files);
  assert.equal(matches.length,1);
  assert.equal(matches[0].name,'Participant 2 · Contrast · JSON');
  assert.deepEqual(b,snapshot);
  assert.equal(s.participants.length,0);
  const untouched=commitBatch(s,b);
  assert.equal(untouched.participants[0].name,'P01');
  assert.equal(untouched.materials![0].label,b.sources[0].label);
  b.names={participants:{P01:'Tester 01',P02:'Tester 02'},tasks:{contrast:'Task Z'},files:{[files[0].id]:'Tester 01 · Task Z'}};
  const draft=JSON.parse(JSON.stringify({...s,assignmentDraft:b}));
  assert.ok(isStudy(draft));
  const next=commitBatch(draft,draft.assignmentDraft!);
  assert.equal(next.participants[1].name,'Tester 02');
  assert.equal(next.observations[0].task,'contrast');
  assert.equal(taskLabel(next,'contrast'),'Task Z');
  assert.equal(next.materials![0].path,b.sources[0].path);
  assert.equal(next.materials![0].label,'Tester 01 · Task Z');
  assert.equal(next.materials![1].label,b.sources[1].label);
  assert.equal(next.observations[0].outcome?.materialId,b.sources[0].id);
  assert.ok(isStudy(JSON.parse(JSON.stringify(next))));
});
test('single upload names are applied after subtitle pairing, without changing source names or timing',()=>{
  const original=newStudy('One participant');
  const items=suggestSession([
    {...item({id:'vid',label:'Z.mp4',path:'P04/Z.mp4'}),task:'Z'},
    {...item({id:'srt',kind:'text',role:'transcript',label:'Z.srt',path:'P04/Z.srt',text:'1\n00:00:00,000 --> 00:00:01,000\nHi'}),task:'Z'}
  ]);
  const {batch}=prepareSession(original,items,'','');
  const preview=namingPreview(original,batch);
  assert.equal(suggestedFileName(preview.study,preview.files[0]),'Participant 1 · Task Z');
  const next=commitSession(original,items,[],'','',{participants:{P04:'Person 1'},files:{vid:'Video Z',srt:'Spoken words'}});
  assert.equal(next.sessions[0].recordings[0].label,'Video Z');
  assert.equal(originalFilename(next.sessions[0].recordings[0]),'Z.mp4');
  const text=next.materials!.find(m=>m.id==='srt')!;
  assert.equal(text.label,'Spoken words');
  assert.equal(text.path,'P04/Z.srt');
  assert.equal(text.recordingId,'vid');
  assert.equal(text.textMode,'timed');
  assert.equal(items[0].label,'Z.mp4');
  assert.equal(next.participants[0].name,'Person 1');
});
test('workspace name patterns preserve analysis keys and adapt to existing names',()=>{
  const s=createSample('tasks');
  assert.equal(sequenceName('Observer 007',1,3),'Observer 009');
  assert.equal(sequenceName('Task Y',0,1),'Task Z');
  assert.equal(sequenceName('Unique',1,2),'');
  assert.equal(suggestedTask('Z',0),'Task Z');
  const next=withAliases(s,{participants:{P01:'Observer 01'},tasks:{'Route planning':'Task B'}});
  assert.equal(suggestedFileName(next,participantMaterials(next,'P01')[0]),'Observer 01 · Task B · Video 1');
  assert.equal(s.participants[0].name,'Participant 01');
  assert.deepEqual(next.observations,s.observations);
  assert.deepEqual(next.evidence,s.evidence);
  assert.deepEqual(next.datasets,s.datasets);
  assert.ok(isStudy(next));
});

import {taskPattern} from '../prototype/taskNaming';
import {dockFileGroups} from '../prototype/sourceEvidence';

test('readable task names and custom patterns keep task identity before and after import',()=>{
  assert.deepEqual(['freestyle','contrast','theme','cvd','route_planning','Z'].map(suggestedTask),
    ['Freestyle','Contrast','Theme','CVD','Route planning','Task Z']);
  assert.equal(suggestedTask('abcdef0123456789abcdef01',3),'Task 4');
  assert.equal(taskPattern('Task free','freestyle','contrast'),'Task contrast');
  assert.equal(taskPattern('Task Freestyle (pilot)','freestyle','theme'),'Task Theme (pilot)');
  assert.equal(taskPattern('Task Free','freestyle','route_planning'),'Task Route planning');
  assert.equal(taskPattern('Task B','contrast','theme'),'');
  assert.equal(taskPattern('Personal label','theme','freestyle'),'');
  const study=createSample('tasks');
  const source=participantMaterials(study,'P01')[0];
  for(const row of study.observations)row.task='cvd';
  assert.match(suggestedFileName(study,source),/ · CVD · /);
  assert.match(suggestedFileName(withAliases(study,{tasks:{cvd:'Vision check'}}),source),/ · Vision check · /);
  assert.equal(study.observations[0].task,'cvd');
});

test('the outcome reader keeps coded files across saves without mixing participants or duplicating sources',()=>{
  const s=createSample('tasks'),o=s.observations[0];
  const m:Material={id:'result-a',participantId:o.participantId,sessionId:o.sessionId,scope:'task',scopeObservationId:o.id,
    label:'result.json',path:'result.json',kind:'text',role:'transcript',src:'',materialRole:'submission',text:'{}'};
  const materials:Material[]=[m,{...m,id:'result-b',asOutcome:true},{...m,id:'image',kind:'image',asOutcome:true},
    {...m,id:'notes',materialRole:'reference'},{...m,id:'interview',materialRole:'interview',interview:true,asOutcome:true},
    {...m,id:'script',materialRole:'transcript',asOutcome:true}];
  s.materials=materials;
  o.outcome={materialId:m.id,colors:[],note:'',evidenceIds:[]};
  const coded=saveExcerptLinks(s,m,{id:'result-tag',codeId:s.codes[0].id,from:0,to:2,quote:'{}',text:'Review'},o);
  const restored:Study=JSON.parse(JSON.stringify(coded));
  const sources=dockSources(restored.materials!,o);
  const ids=new Set(outcomesFor(restored,o).map(row=>row.value?.materialId));
  const {outcomes,references}=dockFileGroups(sources.files,ids);
  assert.deepEqual(outcomes.map(m=>m.id),['result-a','result-b']);
  assert.equal(outcomes[0].annotations?.[0].id,'result-tag');
  assert.equal(collectEvidence(restored).filter(r=>r.annotation?.id==='result-tag').length,1);
  assert.deepEqual(references.map(m=>m.id),['notes']);
  assert.deepEqual(sources.interviews.map(m=>m.id),['interview']);
  assert.deepEqual(sources.scripts.map(m=>m.id),['script']);
  assert.deepEqual(dockFileGroups(dockSources(materials,{...o,participantId:'other'}).files,ids).outcomes,[]);
  assert.deepEqual(dockFileGroups(dockSources(materials,{...o,id:'different-task'}).files,ids).outcomes,[]);
});

import {participantSuggestions} from '../prototype/stagedNames';
test('participant suggestions continue consistent saved numbering and preserve custom names',()=>{
  const people=['p001','id2','p003'].map((name,i)=>({id:'id'+(i+1),name,group:''}));
  assert.deepEqual(participantSuggestions(people),['p001','p002','p003']);
  people[2].name='Observer 3';
  assert.deepEqual(participantSuggestions(people),['p001','Participant 2','Observer 3']);
});

import {roleNames} from '../prototype/scopes';
import {sourceMaterial} from '../prototype/outcomeUpload';
import {readerFiles} from '../prototype/sourceEvidence';

test('Outcome is the public role and older online import rows still work',()=>{
  assert.equal(roleNames.submission,'Outcome');
  const row=(role:string,show='yes')=>parseOnlineRow(['P01','','Task A','task',role,show,'final.json','https://example.org/file'].join('\t'));
  assert.deepEqual(row('Outcome'),row('submission'));
  assert.equal(row('outcome','').slot.purpose,'outcome');
  assert.equal(placement(row('outcome','no').slot).asOutcome,false);
});

test('a source uploaded as an outcome creates one task card and opens the same annotated text',()=>{
  const s=createSample('tasks'),o=s.observations[0];
  const file={id:'new-result',label:'decision.txt',kind:'text' as const,text:'I chose this route.'};
  const result=sourceMaterial(s,o,{scope:'task',materialRole:'submission',asOutcome:true},file);
  assert.equal(result.asOutcome,true);
  s.materials=[result];
  const saved=saveExcerptLinks(s,result,{id:'decision',codeId:s.codes[0].id,codeVersion:s.codes[0].version,from:0,to:1,quote:'I',text:''},o);
  const rows=outcomesFor(saved,o).filter(r=>r.value?.materialId===file.id);
  assert.equal(rows.length,1);
  assert.equal(rows[0].label,file.label);
  const groups=readerFiles(dockSources(saved.materials!,o),new Set(rows.map(r=>r.value?.materialId)));
  assert.deepEqual(groups.map(m=>m.id),[file.id]);
  assert.equal(groups[0].annotations?.[0].id,'decision');
  assert.equal(outcomesFor(saved,{...o,id:'other-task'}).some(r=>r.value?.materialId===file.id),false);
  assert.equal(isStudy(JSON.parse(JSON.stringify(saved))),true);
});

test('one file list keeps dual-role documents available just once',()=>{
  const s=createSample('tasks'),o=s.observations[0];
  const docs=(['transcript','interview','reference'] as const).map(materialRole=>sourceMaterial(s,o,
    {scope:materialRole==='interview'?'participant':'task',materialRole,asOutcome:false},
    {id:materialRole,label:materialRole+'.txt',kind:'text',text:'words'}));
  const sources=dockSources(docs,o);
  assert.deepEqual(readerFiles(sources,new Set()).map(m=>m.id),['transcript','interview','reference']);
  const groups=readerFiles(sources,new Set(['interview']));
  assert.deepEqual(groups.map(m=>m.id),['transcript','interview','reference']);
  assert.equal(dockSources(docs,{...o,id:'another-task'}).interviews.length,1);
  assert.deepEqual(readerFiles(dockSources([],o),new Set()),[]);
});

import {readerPassages,passageAtTime,editPassage,hasTranscriptTimes,setPassageTime} from '../prototype/materialContent';
test('task scripts follow whole-second and fractional line timestamps without timing untimed sources',()=>{
  const s=createSample('tasks'),o=s.observations[0];
  const text='Session notes\r\n[00:03] A\r\n00:06.5 B\r\n(00:00:09) C\r\n00:12–00:15 D\r\n[00:18]\r\nE';
  const m=sourceMaterial(s,o,{scope:'task',materialRole:'transcript',asOutcome:false},{id:'plain',label:'lines.txt',kind:'text',text});
  assert.equal(followsTaskClock(m,o.sessionId),true);
  assert.equal(followsTaskClock({...m,context:'independent',textMode:'static'},o.sessionId),true);
  assert.equal(followsTaskClock(m,'other'),false);
  const lines=readerPassages(s,m);
  assert.deepEqual(lines.map(l=>[l.text,l.start,l.end]),[
    ['Session notes',undefined,undefined],['A',3,6.5],['B',6.5,9],['C',9,12],['D',12,15],['E',18,s.sessions.find(t=>t.id===o.sessionId)!.duration]
  ]);
  for(const line of lines)assert.equal(text.slice(line.offset,line.offset+line.text.length),line.text);
  // The same task clock drives forward play, a backwards seek and a gap.
  assert.deepEqual([3,6.5,12,15,18,4].map(t=>passageAtTime(lines,t)?.text),['A','B','D',undefined,'E','A']);
  assert.equal(hasTranscriptTimes('Invalid [00:01]\n00:70 invalid\nRegular script.'),false);
  const interview=sourceMaterial(s,o,{scope:'participant',materialRole:'interview',asOutcome:false},{id:'interview',label:'lines.txt',kind:'text',text});
  assert.equal(followsTaskClock(interview,o.sessionId),false);
  assert.equal(readerPassages(s,interview)[1].text,'[00:03] A');
});
test('inline corrections preserve raw timestamps, shift later quotes, and keep recording offsets and clip links',()=>{
  const s=createSample('tasks'),o=s.observations[0],session=s.sessions.find(t=>t.id===o.sessionId)!;
  const r=session.recordings[1];
  r.offset=2;
  const text='[00:04] Choose A\r\n[00:09] Compare paths';
  const m=sourceMaterial(s,o,{scope:'recording',recordingTarget:r.id,materialRole:'transcript',asOutcome:false},
    {id:'plain',label:'lines.txt',kind:'text',text});
  const [first,second]=readerPassages(s,m);
  assert.equal(first.start,2);assert.equal(first.end,7);
  m.annotations=[{id:'a',from:second.offset,to:second.offset+7,quote:'Compare',assignmentIds:['link'],text:'memo'}];
  s.materials=[m];
  const edited=editPassage(s,m,first,'Choose route A'),updated=edited.materials![0],later=readerPassages(edited,updated)[1];
  assert.equal(updated.text,'[00:04] Choose route A\r\n[00:09] Compare paths');
  assert.equal(updated.annotations![0].from,later.offset);
  assert.equal(later.id,second.id);
  const fixed=editPassage(edited,updated,later,'Compared paths').materials![0];
  assert.equal(fixed.annotations![0].quote,'Compare');
  assert.deepEqual(fixed.annotations![0].assignmentIds,['link']);
  assert.throws(()=>editPassage(edited,updated,later,' paths'),/coded/);
  assert.equal(m.text,text);
});
test('a subtitle edit preserves the VTT header, settings, line endings, full precision and cue IDs',()=>{
  const s=createSample('tasks'),o=s.observations[0],r=s.sessions.find(t=>t.id===o.sessionId)!.recordings[0];
  const text='WEBVTT\r\n\r\none\r\n00:02 --> 00:04 align:start\r\nOne\r\n\r\ntwo\r\n00:05.137 --> 00:07.825\r\nTwo\r\n';
  const m=sourceMaterial(s,o,{scope:'recording',recordingTarget:r.id,materialRole:'transcript',asOutcome:false},{id:'vtt',label:'a.vtt',kind:'text',text});
  m.annotations=[{id:'a',cueId:'cue-1',from:0,to:3,quote:'Two',text:'memo'}];
  s.materials=[m];
  const [first,second]=readerPassages(s,m);
  assert.equal(first.end,4);assert.equal(second.start,5.137);
  const fixed=editPassage(s,m,second,'Three');
  assert.equal(fixed.materials![0].text,text.replace('Two','Three'));
  assert.equal(fixed.materials![0].annotations![0].quote,'Three');
  assert.equal(readerPassages(fixed,fixed.materials![0])[1].cueId,second.cueId);
  assert.equal(isStudy(JSON.parse(JSON.stringify(fixed))),true);
});
test('editing a built-in transcript updates only its own segment and preserves its timing',()=>{
  const s=upgradeMaterials(createSample('tasks')),m=taskTranscriptMaterials(s,'P01')[0];
  const line=readerPassages(s,m)[0];
  const fixed=editPassage(s,m,line,'Revised sentence.');
  assert.deepEqual(fixed.transcripts,s.transcripts.map(c=>c.id===line.id?{...c,text:'Revised sentence.'}:c));
  assert.ok(isStudy(fixed));
});
test('approved AI segments follow the same recording clock as uploaded subtitles',()=>{
  const s=createSample('tasks'),session=s.sessions[0],r=session.recordings[1];
  r.offset=2;
  const text=formatTimedText([{id:'draft',start:4.3,end:6.8,text:'Compare both routes.'}]);
  const m=recordingTranscriptMaterial(s,r.id,'reviewed.ai.srt',text,'ai');
  assert.ok(followsTaskClock(m,session.id));
  const [line]=readerPassages(s,m);
  assert.equal(line.start,2.3);assert.equal(line.end,4.8);
  const next=editPassage({...s,materials:[m]},m,line,'Compare the routes.');
  assert.equal(next.materials![0].transcriptOrigin,'ai');
  assert.equal(readerPassages(next,next.materials![0])[0].start,2.3);
});

test('marking plain passages keeps the document intact and retimes existing excerpts until the next mark',()=>{
  const study=createSample('tasks'),o=study.observations[0],text='Intro\r\n\r\nOne\r\nTwo';
  const m=sourceMaterial(study,o,{scope:'task',materialRole:'transcript',asOutcome:false},{id:'notes',kind:'text',label:'notes.txt',text});
  m.annotations=['One','Two','One'].map((word,i)=>({id:'t'+i,text:'',quote:word,from:text.indexOf(word),to:text.indexOf(word)+3,
    ...(i===2?{customTime:true,start:3,end:4}:{})}));
  study.materials=[m];
  const [,one,two]=readerPassages(study,m);
  const first=setPassageTime(study,m,one,2.25);
  const second=setPassageTime(first,first.materials![0],two,7.5);
  const saved:Study=JSON.parse(JSON.stringify(second)),doc=saved.materials![0];
  assert.ok(isStudy(saved));
  assert.equal(doc.text,text);
  assert.ok(followsTaskClock(doc,o.sessionId));
  assert.equal(readerPassages(saved,doc)[0].start,undefined);
  assert.deepEqual(doc.annotations!.map(a=>[a.start,a.end]),[[2.25,7.5],[7.5,study.sessions.find(s=>s.id===o.sessionId)!.duration],[3,4]]);
  const corrected=editPassage(saved,doc,readerPassages(saved,doc)[0],'Longer intro');
  const revised=corrected.materials![0],lines=readerPassages(corrected,revised);
  assert.equal(lines[2].start,7.5);
  assert.equal(lines[2].offset,revised.annotations![1].from);
  assert.throws(()=>setPassageTime(corrected,revised,lines[0],5),/between/);
  const removed=setPassageTime(corrected,revised,lines[1]);
  assert.equal(removed.materials![0].annotations![0].start,undefined);
  assert.equal(removed.materials![0].annotations![1].start,7.5);
  const reset=setPassageTime(removed,removed.materials![0],lines[2]);
  assert.equal(followsTaskClock(reset.materials![0],o.sessionId),false);
  assert.equal(reset.materials![0].annotations![2].start,3);
  assert.ok(isStudy(JSON.parse(JSON.stringify(reset))));
});
test('manual timestamps use the recording clock and cannot replace imported times or time an interview',()=>{
  const s=createSample('tasks'),o=s.observations[0],r=s.sessions.find(x=>x.id===o.sessionId)!.recordings[1];
  r.offset=2;
  const file={id:'script',label:'lines.txt',kind:'text' as const,text:'Opening\n[00:08] End'};
  const m=sourceMaterial(s,o,{scope:'recording',recordingTarget:r.id,materialRole:'transcript',asOutcome:false},file);
  s.materials=[m];
  const [first,last]=readerPassages(s,m);
  const next=setPassageTime(s,m,first,1.125),doc=next.materials![0];
  assert.equal(doc.passageTimes![0].seconds,3.125);
  assert.deepEqual(readerPassages(next,doc).map(p=>p.start),[1.125,6]);
  assert.throws(()=>setPassageTime(s,m,last,3));
  assert.throws(()=>setPassageTime(s,m,first,6));
  assert.throws(()=>setPassageTime(s,m,first,NaN));
  const interview=sourceMaterial(s,o,{scope:'participant',materialRole:'interview',asOutcome:false},file);
  assert.throws(()=>setPassageTime(s,interview,first,1));
  const invalid={...next,materials:[{...doc,passageTimes:[{offset:1000,seconds:0}]}]};
  assert.equal(isStudy(invalid),false);
});
test('a reviewed timed transcript opens ahead of an untimed upload, while an explicit choice wins',()=>{
  const s=createSample('tasks'),o=s.observations[0],r=s.sessions.find(x=>x.id===o.sessionId)!.recordings[0];
  const m=sourceMaterial(s,o,{scope:'recording',recordingTarget:r.id,materialRole:'transcript',asOutcome:false},
    {id:'plain',label:'script.txt',kind:'text',text:'Untimed.'});
  const timed=recordingTranscriptMaterial(s,r.id,'draft.srt','00:00 --> 00:02\nOpening','ai');
  assert.equal(preferredTranscript([m,timed],r.id),timed);
  assert.equal(preferredTranscript([m,timed],r.id,m.id),m);
});

import {openTab,closeTab,restoreTabs} from '../prototype/readerTabState';
test('reader tabs switch without duplicates, close to a neighbor and keep the primary transcript',()=>{
  const start=restoreTabs(null,[]);
  const json=openTab(start,'result','script');
  const interview=openTab(json,'interview','script');
  const back=openTab(interview,'script','script');
  assert.deepEqual(back,{ids:['result','interview'],active:''});
  const again=openTab(back,'result','script');
  assert.deepEqual(again.ids,back.ids);
  assert.deepEqual(closeTab(again,'result','script'),{ids:['interview'],active:'interview'});
  assert.deepEqual(closeTab(interview,'interview','script'),json);
  assert.deepEqual(closeTab(json,'result','script'),start);
  assert.deepEqual(closeTab(json,'script','script'),json);
});
test('reader restores available files only and ignores removed or malformed entries',()=>{
  const value={ids:['outcome','missing','outcome',null,'other'],active:'missing'};
  assert.deepEqual(restoreTabs(value,['outcome','other']),{ids:['outcome','other'],active:''});
  assert.deepEqual(restoreTabs({ids:42},['outcome']),{ids:[],active:''});
  assert.deepEqual(restoreTabs({...value,active:'outcome'},['outcome']),{ids:['outcome'],active:'outcome'});
});

test('JSON stays available for coding without a video pin, including after a display rename',()=>{
  const s=createSample('tasks'),o=s.observations[0];
  const file=sourceMaterial(s,o,{scope:'task',materialRole:'submission',asOutcome:true},
    {id:'json-tab',label:'final_palette.JSON',kind:'text',text:'{}'});
  const renamed={...file,label:'Final palette'};
  assert.equal(canPinBelowVideo(file),false);
  assert.equal(canPinBelowVideo(renamed),false);
  assert.deepEqual(readerFiles(dockSources([renamed],o),new Set([file.id])),[renamed]);
  assert.equal(canPinBelowVideo({...renamed,materialRole:'transcript',path:'script.srt'}),true);
  assert.equal(canPinBelowVideo({...renamed,materialRole:'interview',path:'interview.txt'}),true);
});

import {sourceLinks,defaultSourceLink} from '../prototype/sourceLinks';
import {conditionTask,selectedConditions} from '../prototype/taskContext';
test('source links avoid inventing group levels from filenames, placeholders or other participants',()=>{
  const s=createSample('tasks'),session=s.sessions[0],o=s.observations[0];
  const hasGroup=()=>sourceLinks(s,session,o).options.some(link=>link.scope==='condition');
  assert.equal(sourceLinks(s,session,o).count,'1 task');
  s.observations=s.observations.filter(row=>row.participantId===o.participantId);
  for(const row of s.observations)Object.assign(row,{condition:'Lab',conditionLabel:'Tool'});
  assert.equal(sourceLinks(s,session,o).options.find(link=>link.scope==='condition')?.label,'This condition · Lab (3 tasks)');
  s.observations[2].condition='Field';
  for(const placeholder of ['Unspecified','','   ']){
    s.observations[0].condition=s.observations[1].condition=placeholder;
    assert.equal(hasGroup(),false);
  }
  s.observations=[o];
  o.task='Task activity';
  session.label='Task activity';
  session.recordings=[];
  assert.deepEqual(sourceLinks(s,session,o).options.map(link=>link.label),['This participant','This session']);
});
test('source links show only a meaningful subset and match the saved scope across sessions',()=>{
  const s=createSample('tasks'),o=s.observations[1];
  s.taskAliases={[o.task]:'Navigation'};
  o.conditionLabel=s.observations[2].conditionLabel='Device';
  const links=sourceLinks(s,s.sessions[0],o);
  assert.equal(links.local.label,'This task · Navigation');
  const subset=links.options.find(link=>link.scope==='condition')!;
  assert.equal(subset.label,'This condition · B · Assisted interface (2 tasks)');
  assert.deepEqual(links.preview.map(row=>row.label),['Navigation','Information search']);
  const file=sourceMaterial(s,o,{scope:subset.scope,materialRole:'interview',asOutcome:false},
    {id:'notes',label:'notes.txt',kind:'text',text:'notes'});
  assert.deepEqual(s.observations.filter(row=>appliesTo(file,row)).map(row=>row.id),['O02','O03']);
});
test('session links use real recording IDs and switch to task scope for a split session',()=>{
  const s=createSample('sessions'),o=s.observations[0],session=s.sessions[0];
  session.recordings[0].kind='audio';
  session.recordings[0].label='notes.wav';
  const links=sourceLinks(s,session,o);
  assert.equal(links.local.label,'This session · First use');
  assert.equal(links.options.find(link=>link.scope==='recording')?.label,'Audio 1');
  assert.deepEqual(links.options.filter(link=>link.scope==='recording').map(link=>link.recordingTarget),
    session.recordings.map(r=>r.id));
  s.observations.push({...o,id:'second',task:'Follow-up'});
  assert.equal(sourceLinks(s,session,o).local.label,'This task · Free use & reflection');
});

test('participant, condition, task and recording use a stable order with local defaults',()=>{
  const s=createSample('tasks'),session=s.sessions[0],o=s.observations[0];
  const links=sourceLinks(s,session,o);
  assert.deepEqual(links.options.map(link=>link.scope),['participant','condition','task','recording','recording']);
  for(const role of ['submission','interview','reference']){
    assert.equal(defaultSourceLink(links,role,session.recordings[1].id).scope,'task');
  }
  assert.equal(defaultSourceLink(links,'transcript',session.recordings[1].id).recordingTarget,session.recordings[1].id);
  assert.equal(defaultSourceLink(links,'transcript','removed').scope,'task');
  assert.equal(conditionTask(o),'A · Basic interface · Route planning');
  s.taskAliases={[o.task]:'Map'};
  assert.equal(conditionTask(o,s),'A · Basic interface · Map');
  assert.equal(conditionTask({...o,condition:'Unspecified'},s),'Map');
  assert.equal(conditionTask({...o,condition:'Map'},s),'Map');
});
test('preview and saved condition links isolate axes, attempts and participants even after reopening',()=>{
  const s=createSample('tasks'),session=s.sessions[0],o=s.observations[0];
  for(const row of s.observations)Object.assign(row,{condition:'A',conditionLabel:'Tool'});
  s.observations[2].conditionLabel='Device';
  const links=sourceLinks(s,session,o);
  assert.deepEqual(links.preview.map(row=>row.label),['Route planning · Attempt 1','Route planning · Attempt 2']);
  const file=sourceMaterial(s,o,{scope:'condition',materialRole:'submission',asOutcome:true},
    {id:'scoped',label:'result.json',kind:'text',text:'{}'});
  s.materials=[file];
  const copy=JSON.parse(JSON.stringify(s));
  assert.ok(isStudy(copy));
  const saved=copy.materials![0];
  assert.deepEqual(s.observations.filter(row=>appliesTo(saved,row)).map(row=>row.id),links.preview.map(row=>row.id));
  assert.equal(appliesTo({...saved,scopeConditionLabel:undefined},s.observations[2]),true);
  assert.equal(isStudy({...s,materials:[{...file,scopeConditionLabel:42}]}),false);
  assert.equal(appliesTo(saved,{...o,condition:'B'}),false);
});
test('condition scope set during batch import keeps its axis when a different one is added',()=>{
  const b=createBatch([scopeFile('doc','condition','A'),scopeFile('task','task','A','Read')],'Lab');
  const s=commitBatch(newStudy('Grouped'),{...b,axis:'Tool'});
  const m=s.materials!.find(m=>m.id==='doc')!;
  assert.equal(appliesTo(m,s.observations[0]),true);
  assert.equal(appliesTo(m,{...s.observations[0],conditionLabel:'Device'}),false);
});

test('condition outcomes with the same name under two axes can be edited independently',()=>{
  const s=createSample('tasks'),[a,b]=s.observations;
  a.condition=b.condition='A';
  a.conditionLabel='Tool';
  b.conditionLabel='Device';
  const value={note:'First',colors:[],evidenceIds:[]};
  const next=saveOutcome(saveOutcome(s,a,'condition',value),b,'condition',{...value,note:'Second'});
  assert.ok(isStudy(next));
  const note=(o:typeof a)=>outcomesFor(next,o).find(row=>row.scope==='condition')?.value?.note;
  assert.equal(note(a),'First');
  assert.equal(note(b),'Second');
});

import {participantTarget,workspaceSelection} from '../prototype/workspaceSelection';

test('workspace cascades condition and task within the participant, preserving valid choices',()=>{
  const s=createSample('tasks'),rows=s.observations;
  const basic=workspaceSelection(s,rows[0]);
  assert.deepEqual(basic.conditions.map(x=>x.id),['O01','O02']);
  assert.deepEqual(basic.tasks.map(x=>x.label),['Route planning']);
  const assisted=workspaceSelection(s,rows[2]);
  assert.deepEqual(assisted.tasks.map(x=>x.id),['O02','O03']);
  assert.deepEqual(assisted.conditions.map(x=>x.id),['O01','O03']);
  assert.deepEqual(assisted.attempts,[]);
  assert.equal(participantTarget(rows,'P03',rows[2])?.id,'O08');
  assert.equal(participantTarget(rows,'P02',rows[2])?.id,'O05');
  assert.equal(participantTarget(rows,'no-recordings',rows[2]),undefined);
  assert.equal(participantTarget(rows,'P02',{...rows[2],condition:'Elsewhere'})?.id,'O06');
});

test('workspace omits missing dimensions, keeps single values and disambiguates task aliases',()=>{
  const s=createSample('tasks'), [a,b,c]=s.observations;
  s.observations=[a,b].map(o=>({...o,task:'Task activity'}));
  const conditionOnly=workspaceSelection(s,s.observations[0]);
  assert.equal(conditionOnly.conditions.length,2);
  assert.deepEqual(conditionOnly.tasks,[]);
  s.observations=[{...a,condition:'Unspecified',task:'Task activity'}];
  assert.deepEqual(workspaceSelection(s,s.observations[0]),{conditions:[],tasks:[],attempts:[]});
  s.observations=[a,c].map(o=>({...o,condition:''}));
  s.taskAliases={[a.task]:'Shared',[c.task]:'Shared'};
  const taskOnly=workspaceSelection(s,s.observations[0]);
  assert.deepEqual(taskOnly.conditions,[]);
  assert.deepEqual(taskOnly.tasks.map(t=>t.label),['Shared · Route planning','Shared · Information search']);
  s.observations=[b,c];
  assert.equal(workspaceSelection(s,b).conditions.length,1);
  assert.equal(workspaceSelection(s,b).tasks.length,2);
});

test('workspace keeps repeated attempts reachable, ordered and scoped to the selected axis',()=>{
  const s=createSample('tasks'), [a]=s.observations;
  const later={...a,id:'later',trial:7},other={...a,id:'other',conditionLabel:'Device'};
  s.observations=[later,a,other,{...a,id:'tie',trial:7},{...a,id:'none',condition:'Unspecified'}];
  const options=workspaceSelection(s,later);
  assert.deepEqual(options.conditions.map(c=>c.id),['later','other','none']);
  assert.equal(options.conditions[2].label,'No condition');
  assert.deepEqual(options.attempts.map(c=>[c.id,c.label]),[['O01','1'],['later','2'],['tie','3']]);
  assert.deepEqual(workspaceSelection(s,other).attempts,[]);
  assert.equal(participantTarget(s.observations,a.participantId,later)?.id,'later');
});

import {codeSourceLabel,codeLabel,newCodeScope} from '../prototype/codeGroups';
test('new project codes do not depend on which materials have been imported',()=>{
  const empty=newStudy('Empty');
  const s=upgradeMaterials(createSample('tasks'));
  const c={...s.codes[0],...newCodeScope(empty)};
  assert.deepEqual(newCodeScope(empty),{book:'Main'});
  assert.equal(codeSourceLabel(c),'All sources');
  const text=taskTranscriptMaterials(s,s.participants[0].id)[0];
  assert.ok(allowsText(c,text));
  assert.ok(allowsText(c,{...text,materialRole:'interview'}));
  assert.ok(allowsText(c,{...text,materialRole:'submission',recordingId:undefined,transcriptSessionId:undefined}));
  assert.equal(codeSourceLabel({...c,textOnly:true,textSources:['Interview']}),'Interview');
  assert.equal(codeSourceLabel({...c,textSources:[]}),'Recordings');
  assert.equal(versionDiff(c,{...c,textSources:['Interview','Transcript','Other text']}).length,0);
});
test('the all-codebooks view includes all legacy groups without rewriting or duplicating marks',()=>{
  const s=createAlternative(threeReadings(),{...altOptions,scope:'book',name:'Second'}).study;
  const before=JSON.stringify(s);
  const rows=workspaceRows(s,'',s.evidence,'stream');
  const ids=rows.flatMap(row=>row.marks.map(m=>m.assignmentId));
  assert.deepEqual(new Set(rows.map(r=>r.book)),new Set(['Main','Second']));
  assert.equal(new Set(ids).size,ids.length);
  assert.deepEqual(new Set(ids),new Set(s.assignments.map(a=>a.id)));
  const original=s.codes[0],copy=s.codes.find(c=>c.alternativeOf?.id===original.id)!;
  assert.notEqual(codeLabel(original,s.codes),codeLabel(copy,s.codes));
  assert.equal(newCodeScope(s).book,'Main');
  assert.equal(JSON.stringify(s),before);
  assert.ok(isStudy(JSON.parse(before)));
});

test('independent codebooks can use the same code name and recording type',()=>{
  const study=newStudy('Multiple codebooks');
  const base={...createSample('tasks').codes[0],id:'a',label:'Check',parentId:undefined,...newCodeScope(study)};
  const other={...base,id:'b',...newCodeScope(study,' Second ')};
  study.codes=[base,other];
  assert.deepEqual(newCodeScope(study,'Second'),{book:'Second'});
  assert.equal(codeLabel(base,study.codes),'Check · Main');
  assert.equal(codeLabel(other,study.codes),'Check · Second');
  assert.deepEqual(matchingCodes(study.codes,'Second',true),[other]);
  assert.deepEqual(matchingCodes(study.codes,'Main',true),[base]);
  const rows=workspaceRows(study,'',[],'stream');
  assert.deepEqual(rows.map(row=>row.label),['Main','Second']);
  assert.deepEqual(rows.map(row=>row.codes.filter(c=>streamKey(c)===row.key)),[[base],[other]]);
  assert.deepEqual(workspaceRows(study,'Second',[],'stream').map(row=>row.codes),[[other]]);
  assert.equal(analysisOptions(study,'Second').selected?.book,'Second');
  assert.ok(isStudy(JSON.parse(JSON.stringify(study))));
});

import {addRecording,removeFile} from '../prototype/fileChanges';

test('file and outcome names stay aligned through rename, replace, reload and delete',()=>{
  const study=upgradeMaterials(createSample('tasks')),o=study.observations[0];
  const m=outcomeMaterial(study,o,{scope:'task',materialRole:'submission'},
    {id:'report',kind:'text',label:'report.json',text:'{"v":1}'},true);
  study.materials!.push(m);
  o.outcome={name:'Old title',materialId:m.id,colors:[],note:'Draft',evidenceIds:[]};
  const renamed=renameFile(study,m,'Summary').next;
  const item=participantMaterials(renamed,o.participantId).find(x=>x.id===m.id)!;
  assert.equal(originalFilename(item),'report.json');
  assert.equal(item.label,'Summary');
  assert.equal(outcomesFor(renamed,renamed.observations[0])[0].label,item.label);
  assert.equal(study.observations[0].outcome?.name,'Old title');
  const revised=replaceFile(renamed,item,'revised-key','revised.json',0,'{"v":2}').next;
  const saved=JSON.parse(JSON.stringify(revised));
  assert.ok(isStudy(saved));
  const files=participantMaterials(saved,o.participantId).filter(x=>x.id===m.id);
  assert.equal(files.length,1);
  assert.equal(files[0].text,'{"v":2}');
  assert.equal(files[0].fileKey,'revised-key');
  assert.equal(outcomesFor(saved,saved.observations[0])[0].label,'revised.json');
  const deleted=removeFile(saved,files[0]).next;
  assert.ok(!deleted.observations[0].outcome);
  assert.ok(!participantMaterials(deleted,o.participantId).some(x=>x.id===m.id));
  assert.deepEqual(deleted.evidence.map(({sourceAnchors,...e})=>e),study.evidence);
  assert.deepEqual(deleted.assignments,study.assignments);
});

test('supplemental outcomes keep scope and clip links across replacement; explicit deletion clears links',()=>{
  const study=upgradeMaterials(createSample('tasks')),o=study.observations[0];
  const file=sourceMaterial(study,o,{scope:'condition',materialRole:'submission',asOutcome:true},
    {id:'shared-file',kind:'text',label:'result.txt',text:'result'});
  file.submissionName='Old label';
  study.materials!.push(file);
  study.evidence[0].linkedMaterialIds=[file.id];
  const next=renameFile(study,file,'Condition summary').next;
  const row=outcomesFor(next,next.observations[0]).find(r=>r.value?.materialId===file.id)!;
  assert.equal(row.label,'Condition summary');
  assert.equal(row.scope,'condition');
  assert.ok(!outcomesFor(next,next.observations.find(x=>x.participantId!==o.participantId)!).some(r=>r.value?.materialId===file.id));
  const revised=replaceFile(next,next.materials!.find(m=>m.id===file.id)!,'new-key','new.txt',0,'updated').next;
  assert.deepEqual(revised.evidence[0].linkedMaterialIds,[file.id]);
  assert.equal(outcomesFor(revised,revised.observations[0]).find(r=>r.value?.materialId===file.id)?.label,'new.txt');
  const removed=removeFile(next,file).next;
  assert.deepEqual(removed.evidence[0].linkedMaterialIds,[]);
  assert.ok(!outcomesFor(removed,removed.observations[0]).some(r=>r.value?.materialId===file.id));
});

test('deleting a generated transcript removes only its own cues and it stays deleted after reopening',()=>{
  const study=upgradeMaterials(createSample('tasks')),o=study.observations[0];
  const script=participantMaterials(study,o.participantId).find(m=>m.transcriptSessionId===o.sessionId)!;
  assert.ok(script);
  const next=removeFile(renameFile(study,script,'Screen transcript').next,script).next;
  assert.deepEqual(next.transcripts,study.transcripts.filter(t=>t.sessionId!==script.transcriptSessionId||t.recordingId!==script.recordingId));
  assert.ok(!participantMaterials(upgradeMaterials(next),o.participantId).some(m=>m.id===script.id));
  assert.deepEqual(next.sessions,study.sessions);
});

test('first and additional recordings use one session and are visible in participant files',()=>{
  const study=upgradeMaterials(createSample('tasks'));
  study.participants.push({id:'new',name:'New person',group:'Ungrouped'});
  const recording={id:'view-a',kind:'video' as const,label:'first.mp4',path:'first.mp4',src:'',duration:42,offset:0};
  const first=addRecording(study,'new',undefined,recording);
  const o=first.observations.find(x=>x.participantId==='new')!;
  assert.equal(o.end,42);
  const second=addRecording(first,'new',o.id,{...recording,id:'view-b',label:'second.mp4',path:'second.mp4'});
  assert.equal(second.observations.length,first.observations.length);
  assert.equal(participantMaterials(second,'new').length,2);
  const removed=removeFile(second,participantMaterials(second,'new')[0]).next;
  assert.deepEqual(participantMaterials(removed,'new').map(m=>m.id),['view-b']);
  assert.ok(isStudy(removed));
});

test('By type preserves every mark, codebook order and unused codes without empty lanes',()=>{
  const s=createSample('tasks');
  const point=s.codes.find(c=>c.kind==='point')!;
  s.codes=[point,{...point,id:'other-point',book:'Second'},...s.codes.filter(c=>c!==point)];
  const before=JSON.stringify(s);
  const combined=workspaceRows(s,'',s.evidence,'stream');
  const split=workspaceRows(s,'',s.evidence,'type');
  assert.deepEqual(split.map(r=>[r.book,r.label]),[['Main','Time ranges'],['Main','Single points'],['Second','Single points']]);
  assert.equal(new Set(split.map(r=>r.key)).size,3);
  assert.equal(split[2].marks.length,0);
  assert.ok(split[0].marks.length&&split[1].marks.length);
  assert.ok(split[0].marks.every(m=>m.clip.end!==undefined));
  assert.ok(split[1].marks.every(m=>m.clip.end===undefined));
  const ids=(rows:typeof split)=>rows.flatMap(r=>r.marks.map(m=>m.assignmentId)).sort();
  assert.deepEqual(ids(split),ids(combined));
  assert.deepEqual(workspaceRows(s,'Second',[],'type'),[split[2]]);
  assert.equal(JSON.stringify(s),before);
});

test('Counts split into time ranges and single points without changing coverage',()=>{
  const s=createSample('tasks');
  const rows=observationRows(s,filters,'all','');
  assert.equal(rows[0].range_count,2);
  assert.equal(rows[0].event_count,3);
  assert.equal(rows[0].duration_seconds,19);
  for(const row of [...rows,...codeRuns(s,rows)]){
    if(row.coding_included)assert.equal(row.mark_count,Number(row.range_count)+Number(row.event_count));
    else assert.equal(row.range_count,null);
  }
  assert.deepEqual(measureOrigins(rows,s,['range_count']),measureOrigins(rows,s,['duration_seconds']));
});

test('By codebook combines legacy tracks without changing saved groups or losing alternatives',()=>{
  const s=threeReadings();
  const group=[...relations(s).values()][0];
  const extra={...s.codes[0],id:'other-book',book:'Second',stream:'？？',parentId:undefined};
  s.codes=[...s.codes.map(c=>({...c,stream:c.id===group[0].code.id?'？？':c.id===group[1].code.id?'yes':'General'})),extra];
  const before=JSON.stringify(s);
  const rows=workspaceRows(s,'',s.evidence,'book');
  assert.deepEqual(rows.map(r=>r.label),['Main','Second']);
  assert.deepEqual(rows[1].codes,[extra]);
  assert.equal(rows[1].marks.length,0);
  assert.deepEqual(rows[0].marks.map(m=>m.assignmentId).sort(),s.assignments.map(a=>a.id).sort());
  assert.deepEqual(workspaceRows(s,'Main',s.evidence,'book'),[rows[0]]);
  assert.deepEqual(workspaceRows(s,'',[],'book')[0].codes,rows[0].codes);
  assert.equal(JSON.stringify(s),before);
});

import {upgradeCodebooks} from '../prototype/codebookMigration';

test('legacy tracks disappear from recoding, reviews and saved views without moving codes or marks',()=>{
 const s=createSample('tasks');
 s.codes=s.codes.map(c=>({...c,book:['help','retry'].includes(c.id)?'yes':'Main',
   parentId:undefined,stream:c.id==='explore'?'？？':'General',
   label:c.id==='explore'?'test':c.id==='reflect'?'check':c.label}));
 s.revisions[0].after.stream='General';
 const [first,partial,outdated]=s.observations;
 const review=(stream:string,...ids:string[])=>({stream,complete:true,versions:ids.map(id=>({id,version:1}))});
 first.streamReviews=[review('？？','explore'),review('General','reflect','strategy'),review('yes / General','help','retry')];
 partial.streamReviews=[review('？？','explore')];
 outdated.streamReviews=[...first.streamReviews,review('General','strategy')];
 const mark=taskMarks(s,first.id,'Main').find(m=>m.tag.codeId==='explore')!;
 s.streamPairs=[{kind:'coders',id:'pair',stream:'？？',labels:['A','B'],tasks:[
   {observationId:first.id,fill:false,at:'2026-12-28',reviewed:true,marks:[[mark],[]]}]}];
 s.views=['？？','yes / General','clip-choices:General:0','pair:1'].map((stream,i)=>({
   id:'view'+i,name:'View '+i,stream,group:'',metric:'',participant:'',task:'',condition:'',weighting:'',codeId:'',datasetId:'',spec:'',query:''}));
 assert.ok(isStudy(s));
 const backup=JSON.stringify(s);
 const saved=upgradeCodebooks(s);
 assert.equal(JSON.stringify(s),backup);
 const loaded=JSON.parse(JSON.stringify(saved));
 assert.ok(isStudy(loaded));
 assert.equal(upgradeCodebooks(loaded),loaded);
 assert.ok(loaded.codes.every(c=>!('stream' in c)));
 assert.ok(!('stream' in loaded.revisions[0].after));
 assert.deepEqual(loaded.assignments,s.assignments);
 assert.deepEqual(loaded.evidence,s.evidence);
 assert.deepEqual(workspaceRows(loaded,'',loaded.evidence,'book').map(r=>r.label),['Main','yes']);
 assert.deepEqual(loaded.codes.slice(1,3).map(c=>codePath(loaded,c)),['Main / test','Main / check']);
 assert.deepEqual(loaded.views.map(v=>v.stream),['Main','yes','clip-choices:Main:0','pair:1']);
 assert.equal(loaded.observations[0].reviewed,true);
 assert.equal(streamStatus(loaded,loaded.observations[1],'Main'),'stale');
 assert.equal(streamStatus(loaded,loaded.observations[2],'Main'),'stale');
 const pair=loaded.streamPairs![0];
 assert.equal(pair.id,'pair');
 assert.equal(pair.stream,'Main');
 assert.equal(pair.tasks[0].reviewed,false);
 assert.deepEqual(versionStudy(loaded,pair,0).assignments,[mark.tag]);
});
test('real codebook and code names are preserved even if they resemble legacy tracks',()=>{
 const s=createSample('tasks');
 s.codes=s.codes.map(c=>({...c,book:'General',stream:'A / B'}));
 s.codes[0].label='？？';
 const saved=upgradeCodebooks(s);
 assert.equal(codePath(saved,saved.codes[0]),'General / ？？');
 assert.equal(saved.codes[1].parentId,s.codes[0].id);
 assert.ok(isStudy(saved));
});

import {overlapLabel} from '../prototype/clipEditing';

test('offset alternatives put the chosen primary on top and use its entire interval',()=>{
 const s=createSample('tasks');
 const clips=s.evidence.slice(0,2);
 Object.assign(clips[0],{start:7,end:42});
 Object.assign(clips[1],{start:18,end:45});
 const [a,b]=s.assignments;
 const ids=[a.id,b.id],view={start:0,end:48};
 assert.equal(overlapLabel(clips[0],clips[1]),'24 s overlap');
 assert.equal(overlapLabel(clips[0],clips[0]),'');
 assert.equal(overlapLabel(clips[0],{...clips[1],start:42}),'No overlap');
 assert.equal(overlapLabel(clips[0],{...clips[1],start:41.98}),'<0.1 s overlap');
 const kept=groupClips(s,ids,'keep',b.id);
 assert.equal(resolveReadings(kept).assignments.length,s.assignments.length);
 const choice=groupClips(kept,ids,'choice',b.id);
 const swapped=groupClips(choice,ids,'choice',a.id);
 for(const [data,primary] of [[choice,b],[swapped,a]] as const){
   const row=workspaceRows(data,'',clips,'book')[0];
   assert.equal(row.marks.find(m=>m.assignmentId===primary.id)?.lane,0);
   const lanes=codingLanes(row.marks,view,10,40);
   assert.equal(lanes.bars.find(m=>m.mark?.assignmentId===primary.id)?.lane,0);
   assert.equal(lanes.count,3);
   const selected=resolveReadings(data);
   assert.deepEqual(selected.evidence.filter(e=>clips.some(c=>c.id===e.id)),[clips.find(c=>c.id===primary.evidenceId)]);
   assert.deepEqual(data.evidence,s.evidence);
 }
 const marks=workspaceRows(choice,'',clips,'book')[0].marks;
 assert.equal(codingLanes(marks,{start:7,end:15},undefined,0).count,1);
 assert.equal(codingLanes(marks,{start:19,end:24},undefined,0).bars.find(m=>m.mark?.assignmentId===b.id)?.lane,0);
});
test('a later primary leaves space for earlier independent marks, points and overlapping alternatives',()=>{
 const marks=[
  {clip:{start:1,end:8},choice:{id:'one',rank:1}},
  {clip:{start:2,end:5}},
  {clip:{start:5,end:9},choice:{id:'one',rank:0}},
  {clip:{start:5},choice:{id:'one',rank:2}},
  {clip:{start:9,end:11}},
  {clip:{start:11,end:12},choice:{id:'two',rank:1}},
  {clip:{start:11,end:12},choice:{id:'two',rank:0}}
 ];
 const {bars,count}=overviewLanes(marks,{start:0,end:13});
 assert.equal(count,3);
 const lane=(i:number)=>bars.find(b=>b.mark===marks[i])!.lane;
 assert.deepEqual(marks.map((_,i)=>lane(i)),[1,0,0,2,0,1,0]);
});

import {sharedInterval} from '../prototype/clipSegments';
import {setAlternatives} from '../prototype/clipRelations';

function offsetStudy(){
 const s=createSample('tasks');
 s.evidence=s.evidence.slice(0,2);
 s.assignments=s.assignments.slice(0,2);
 Object.assign(s.evidence[0],{start:7,end:42});
 Object.assign(s.evidence[1],{start:18,end:45});
 return s;
}
test('Overlap only keeps both ends independent and changes only the common interval in Analysis',()=>{
 const s=offsetStudy(),[a,b]=s.assignments,ids=[a.id,b.id];
 const before=JSON.stringify(s);
 const next=setAlternatives(s,ids,b.id,'overlap');
 const [group,ms]=[...relations(next)][0];
 assert.deepEqual(ms.map(m=>[m.tag.id,m.clip.start,m.clip.end]),[[b.id,18,42],[a.id,18,42]]);
 assert.deepEqual(entries(next).filter(m=>!m.tag.relation).map(m=>[m.code.id,m.clip.start,m.clip.end]),
   [['explore',7,18],['reflect',42,45]]);
 const duration=(study:Study,id:string)=>observationRows(study,filters,id,'')[0].duration_seconds;
 const primary=resolveReadings(next),switched=resolveReadings(next,[[group,a.id]]);
 assert.deepEqual(['explore','reflect','all'].map(k=>duration(primary,k)),[11,27,38]);
 assert.deepEqual(['explore','reflect','all'].map(k=>duration(switched,k)),[35,3,38]);
 assert.deepEqual(next.observations.map(o=>o.workspaceCuts),s.observations.map(o=>o.workspaceCuts));
 assert.equal(next.clipEvents?.length,1);
 assert.equal(JSON.stringify(s),before);
 const loaded=JSON.parse(JSON.stringify(next));
 assert.ok(isStudy(loaded));
 const independent=unlink(loaded,ms[0].tag);
 assert.equal(relations(independent).size,0);
 assert.deepEqual(independent.evidence,loaded.evidence);
 assert.equal(resolveReadings(independent).assignments.length,4);
 const entire=setAlternatives(s,ids,b.id,'entire');
 assert.deepEqual(entire.evidence,s.evidence);
 assert.equal(duration(resolveReadings(entire),'all'),27);
});
test('splitting only the chosen assignments preserves shared evidence, offsets, links and saved versions',()=>{
 const s=upgradeMaterials(createSample('tasks')),o=s.observations[0],m=taskTranscriptMaterials(s,'P01')[0];
 const input={ids:s.sessions[0].recordings.map(r=>r.id),limit:o.end,text:'outer'};
 const a=saveCodingNote(s,o.id,{...input,codeId:'explore',start:4,end:28});
 const b=saveCodingNote(a,o.id,{...input,codeId:'reflect',start:10,end:20,text:'inside'});
 const first=a.assignments.at(-1)!,second=b.assignments.at(-1)!;
 const original=b.evidence.find(e=>e.id===first.evidenceId)!;
 original.excerpt={recordingId:input.ids[0],start:6,end:22,title:'Details'};
 const unrelated={...first,id:'other',codeId:'strategy'};
 b.assignments.push(unrelated);
 b.codingPlans=[{book:'Main',name:'Other version',id:'plan',edits:[{id:'edit',observationId:o.id,source:first.id,marks:[]}]}];
 const linked=saveExcerptLinks(b,m,{id:'quote',text:'',quote:'Clip',codeId:'explore',codeVersion:1,taskId:o.id,assignmentIds:[first.id]},o);
 const current=saveOutcome(linked,o,'trial',{colors:[],note:'Result',evidenceIds:[first.evidenceId]});
 const next=setAlternatives(current,[first.id,second.id],first.id,'overlap');
 const parts=entries(next).filter(x=>x.code.id==='explore'&&x.clip.memo==='outer');
 assert.deepEqual(parts.map(x=>[x.clip.start,x.clip.end]),[[4,10],[10,20],[20,28]]);
 assert.deepEqual(parts.map(x=>[x.clip.excerpt!.start,x.clip.excerpt!.end]),[[6,10],[10,20],[20,22]]);
 assert.deepEqual(parts.map(x=>[x.clip.mediaTimes![1].start,x.clip.mediaTimes![1].end]),[[6,12],[12,22],[22,30]]);
 assert.deepEqual(entries(next).find(x=>x.tag.id==='other')?.clip,original);
 assert.deepEqual(next.observations[0].outcome!.evidenceIds,[original.id,...parts.map(x=>x.clip.id)]);
 assert.deepEqual(linkIds(next.materials!.find(v=>v.id===m.id)!.annotations!.find(v=>v.id==='quote')!),parts.map(v=>v.tag.id));
 assert.deepEqual(new Set(next.codingPlans![0].edits.map(e=>e.source)),new Set(parts.map(v=>v.tag.id)));
 assert.ok(isStudy(JSON.parse(JSON.stringify(next))));
});
test('only selected clips with a positive common interval support Overlap only',()=>{
 const s=offsetStudy(),[a,b]=s.assignments;
 const extra={...s.evidence[0],id:'third',start:20,end:39};
 const c={...a,id:'third-tag',evidenceId:extra.id,codeId:'strategy'};
 s.evidence.push(extra);s.assignments.push(c);
 const next=setAlternatives(s,[a.id,b.id,c.id],c.id,'overlap');
 assert.deepEqual([...relations(next).values()][0].map(m=>[m.clip.start,m.clip.end]),[[20,39],[20,39],[20,39]]);
 assert.equal(entries(next).filter(m=>!m.tag.relation).length,4);
 assert.ok(isStudy(next));
 const pair=setAlternatives(s,[a.id,b.id],a.id,'overlap');
 assert.deepEqual(entries(pair).find(m=>m.tag.id===c.id)?.clip,extra);
 assert.equal(sharedInterval([{start:0,end:5},{start:5,end:12}]),undefined);
 assert.equal(sharedInterval([{start:0,end:5},{start:3}]),undefined);
 assert.equal(sharedInterval([{start:3,end:5},{start:3,end:5}]),undefined);
 assert.deepEqual(sharedInterval([{start:0,end:5.25},{start:5.001,end:12}]),{start:5.001,end:5.25});
 extra.start=8;extra.end=12;
 assert.throws(()=>setAlternatives(s,[a.id,b.id,c.id],a.id,'overlap'));
 assert.equal(relations(s).size,0);
});
test('new and legacy alternatives support splitting without changing other marks',()=>{
 const s=offsetStudy(),[a,b]=s.assignments;
 const kept=groupClips(s,[a.id,b.id],'keep');
 const changed=setAlternatives(kept,[a.id,b.id],b.id,'overlap');
 assert.equal([...relations(changed).values()][0][0].tag.id,b.id);
 assert.equal(kept.assignments[0].relation!.kind,'keep');
 const fresh=addReading(s,a,s.codes.find(c=>c.id==='reflect')!,13,46,48,'overlap');
 assert.deepEqual([...relations(fresh).values()][0].map(m=>[m.clip.start,m.clip.end]),[[13,42],[13,42]]);
 assert.deepEqual(fresh.evidence.find(e=>e.id===b.evidenceId),s.evidence[1]);
 assert.ok(isStudy(fresh));
});

test('opening a project retires Keep both without changing marks, activity or later alternatives',()=>{
 const s=offsetStudy(),[a,b]=s.assignments,ids=[a.id,b.id];
 const old=groupClips(s,ids,'keep',b.id);
 const before=JSON.stringify(old);
 const opened=independentCodes(JSON.parse(before));
 assert.equal(relations(opened).size,0);
 assert.deepEqual(opened.assignments.map(m=>m.id),ids);
 assert.deepEqual(opened.legacyKeptMarks,old.assignments.map(m=>({
   assignmentId:m.id,groupId:m.relation!.id,rank:m.relation!.rank
 })));
 assert.deepEqual(opened.clipEvents,JSON.parse(before).clipEvents);
 assert.deepEqual(opened.evidence,JSON.parse(before).evidence);
 assert.deepEqual(resolveReadings(opened).assignments.map(m=>m.id),ids);
 assert.deepEqual(nearby(opened,opened.assignments[0]).map(m=>m.tag.id),ids);
 assert.equal(codeUsage(opened,opened.codes.find(c=>c.id===a.codeId)!)[0].role,'Independent');
 assert.equal(independentCodes(opened),opened);
 assert.ok(isStudy(opened));
 const grouped=setAlternatives(opened,ids,b.id,'overlap');
 const reloaded=independentCodes(JSON.parse(JSON.stringify(grouped)));
 assert.ok(isStudy(reloaded));
 assert.deepEqual(reloaded.legacyKeptMarks,opened.legacyKeptMarks);
 assert.equal(relations(reloaded).size,1);
 assert.deepEqual([...relations(reloaded).values()][0].map(m=>m.tag.id),[b.id,a.id]);
 assert.equal(resolveReadings(reloaded).assignments.length,3);
 assert.equal(relations(unlink(reloaded,reloaded.assignments.find(m=>m.id===b.id)!)).size,0);
});

test('compact clip times preserve short clips and distinct boundaries within a second',()=>{
 const [a,b]=offsetStudy().evidence;
 const outer={...a,start:7.417,end:42.311},inner={...b,start:18.248,end:45.721};
 assert.equal(compactClipRange(outer,[inner]),'00:07–00:42');
 assert.equal(compactClipRange(inner,[outer]),'00:18–00:45');
 assert.equal(compactClipRange(inner,[{...outer,start:18.881}]),'00:18.248–00:45.721');
 assert.equal(compactClipRange({...inner,end:18.9},[]),'00:18.248–00:18.9');
 assert.equal(compactClipRange({...inner,end:undefined},[outer]),'00:18');
});

import {evidenceBooks,evidenceChoices,evidenceIndex,evidenceQuery,evidenceSummary,matchGroups,searchEvidence} from '../prototype/evidenceSearch';
const matchingOptions={scope:'tasks',mode:'shared',query:'',codeId:'',sameTask:false} as const;
function sampleIndex(s:Study,ids?:string[],tags?:string[]){
 const origin=s.observations[0];
 return evidenceIndex(s,origin,ids??collectEvidence(s,{observationId:origin.id}).map(r=>r.id),tags);
}
test('Evidence omits zero counts and searches notes, codebooks and display names',()=>{
 assert.equal(evidenceSummary(0,1),'1 excerpt');
 assert.equal(evidenceSummary(2,0,1),'2 clips · 1 note');
 const s=createSample('tasks');
 assert.ok(evidenceQuery('main   COMPARING')(collectEvidence(s)[0]));
 const index=sampleIndex(s);
 const other=searchEvidence(index,matchingOptions);
 assert.deepEqual(new Set(other.map(h=>h.row.task?.id)),new Set(['O02','O03']));
 const same=searchEvidence(index,{...matchingOptions,scope:'others',sameTask:true,query:'Participant 02 comparing'});
 assert.deepEqual(same.map(h=>h.row.task?.id),['O04','O05']);
 assert.equal(searchEvidence(index,{...matchingOptions,query:'absent'}).length,0);
});
test('matching uses exact code identity, visible seed records and participant tags',()=>{
 const s=createSample('tasks');
 s.codes.find(c=>c.id==='help')!.label=s.codes.find(c=>c.id==='explore')!.label;
 s.participants[0].tags=s.participants[1].tags=['review'];
 const index=sampleIndex(s,['A1'],['review']);
 const results=searchEvidence(index,{...matchingOptions,scope:'others'});
 assert.ok(results.length);
 assert.ok(results.every(h=>h.row.participant==='P02'&&h.row.code?.id==='explore'));
 assert.equal(index.patterns.size,0);
 assert.equal(searchEvidence(sampleIndex(s,[]),matchingOptions).length,0);
 assert.ok(searchEvidence(sampleIndex(s,[]),{...matchingOptions,mode:'all'}).length);
});
test('sequence search compares consecutive starts, never tied marks, unrelated recordings or alternative readings',()=>{
 const s=createSample('tasks');
 const options={...matchingOptions,mode:'sequence',pattern:JSON.stringify(['explore','help'])} as const;
 const matches=()=>searchEvidence(sampleIndex(s),options);
 assert.equal(matches().length,2);
 const clip=s.evidence.find(e=>e.id==='E6')!,next=s.evidence.find(e=>e.id==='E8')!;
 clip.recordingIds=['P01-S1-screen'];next.recordingIds=['P01-S1-room'];
 assert.equal(matches().length,1);
 clip.recordingIds=next.recordingIds=['P01-S1-screen','P01-S1-room'];
 assert.equal(matches().length,2);
 clip.start=next.start;
 assert.equal(matches().length,1);
 clip.start=52;
 s.assignments[5].relation={kind:'choice',rank:1,id:'alt'};
 s.assignments[7].relation={kind:'choice',rank:0,id:'alt'};
 assert.equal(matches().length,1);
 assert.ok(searchEvidence(sampleIndex(s),{...matchingOptions,mode:'all'}).some(h=>h.row.id==='A6'));
});
test('participant-wide excerpts stay single and do not masquerade as another task',()=>{
 const s=createSample('tasks');
 s.materials=['P01','P02'].map(id=>({id:'file-'+id,participantId:id,scope:'participant',role:'reference',kind:'text',label:'Debrief',path:'original.txt',src:'',annotations:[
  {id:'quote',codeId:'explore',quote:'比较备选方案',text:''},{id:'note',text:'Check this later'}
 ]}));
 const index=sampleIndex(s);
 assert.equal(searchEvidence(index,{...matchingOptions,query:'备选'}).length,0);
 const q={...matchingOptions,scope:'others',query:'Debrief 备选'} as const;
 const hits=searchEvidence(index,q);
 assert.equal(hits.length,1);
 assert.equal(hits[0].row.task,undefined);
 assert.equal(searchEvidence(index,{...q,sameTask:true}).length,0);
 assert.equal(searchEvidence(index,{...q,mode:'all',query:'later'}).length,1);
});

test('Evidence groups interleaved codes by book even when names repeat',()=>{
 const [a,b,c]=createSample('tasks').codes;
 const codes=[{...a,book:undefined},{...b,book:'Support',label:a.label},{...c,book:' Main '}];
 assert.deepEqual(evidenceBooks(codes,code=>code).map(g=>[g.book,g.items.map(item=>item.id)]),
   [['Main',[a.id,c.id]],['Support',[b.id]]]);
});
test('matching keeps repeated times together and separates distinct tasks, people and sequences',()=>{
 const rows=collectEvidence(createSample('tasks'),{observationId:'O01'});
 const [first,second]=rows.filter(r=>r.code?.id==='help');
 const explore=rows.find(r=>r.code?.id==='explore')!,retry=rows.find(r=>r.code?.id==='retry')!;
 const groups=matchGroups([{row:first},{row:explore},{row:second},{row:first,next:explore},{row:first,next:retry},
   {row:{...first,task:{...first.task!,id:'repeat'}}},{row:{...first,participant:'another'}}]);
 assert.equal(groups.length,3);
 assert.deepEqual(groups[0].groups.map(g=>g.length),[2,1,1,1]);
 assert.deepEqual(groups[0].groups[0].map(h=>h.row.id),[first.id,second.id]);
});

import {applyClipCode,clipCodeOptions} from '../prototype/clipEditing';
test('adding another code keeps the same clip and counts independently of its alternatives',()=>{
 const s=threeReadings(),primary=s.assignments[0];
 const updated=applyClipCode(s,primary.id,'additional','reflect',48);
 const extra=updated.assignments.at(-1)!;
 assert.equal(updated.evidence,s.evidence);
 assert.equal(updated.observations,s.observations);
 assert.equal(extra.evidenceId,primary.evidenceId);
 assert.equal(extra.relation,undefined);
 assert.equal(updated.assignments[0],primary);
 assert.equal(resolveReadings(updated).assignments.length,resolveReadings(s).assignments.length+1);
 assert.throws(()=>applyClipCode(updated,primary.id,'additional','reflect',48));
 assert.throws(()=>applyClipCode(updated,primary.id,'replace','reflect',48));
 assert.ok(isStudy(updated));
});
test('replacing a grouped code preserves its primary role, timing and assignment identity',()=>{
 const s=threeReadings(),primary=s.assignments[0],clip=s.evidence[0];
 const fresh=addClipCode(s,s.codes.find(c=>c.id===primary.codeId)!,'New interpretation');
 const next=applyClipCode(fresh.study,primary.id,'replace',fresh.code.id,48);
 const mark=next.assignments[0];
 assert.equal(mark.id,primary.id);
 assert.equal(mark.codeId,fresh.code.id);
 assert.deepEqual(mark.relation,primary.relation);
 assert.equal(next.assignments.length,s.assignments.length);
 assert.equal(next.evidence[0],clip);
 assert.equal(resolveReadings(next).assignments.length,resolveReadings(s).assignments.length);
 assert.ok(isStudy(next));
});
test('clip code actions filter wrong timing types, inactive and cross-book alternatives',()=>{
 const s=threeReadings(),tag=s.assignments[0],clip=s.evidence[0],code=s.codes.find(c=>c.id===tag.codeId)!;
 const other=s.codes.find(c=>c.id==='reflect')!;
 other.book='Other';
 const options=(action:'replace'|'additional')=>clipCodeOptions(s,tag,clip,code,action).map(c=>c.id);
 assert.equal(options('replace').includes(other.id),false);
 assert.ok(options('additional').includes(other.id));
 assert.throws(()=>applyClipCode(s,tag.id,'replace',other.id,48));
 assert.throws(()=>applyClipCode(s,tag.id,'additional','help',48));
 other.archived=true;
 assert.equal(options('additional').includes(other.id),false);
});

test('Find similar limits the code and sequence menu to the selected participants and tasks',()=>{
 const s=createSample('tasks');
 const origin=s.observations[0];
 for(const o of s.observations.filter(o=>o.participantId!==origin.participantId&&o.task===origin.task)){
   const clips=new Set(s.evidence.filter(e=>e.observationId===o.id).map(e=>e.id));
   s.assignments=s.assignments.filter(a=>!clips.has(a.evidenceId)||a.codeId==='explore');
 }
 const index=sampleIndex(s);
 const same={scope:'others',sameTask:true} as const;
 const only=evidenceChoices(index,same);
 assert.deepEqual([...only.codes],['explore']);
 assert.equal(only.sharedDiffers,false);
 assert.equal(only.showCodes,false);
 assert.equal(only.sequences.size,0);
 const all=evidenceChoices(index,{...same,sameTask:false});
 assert.equal(all.showCodes,true);
 assert.ok(all.sequences.size>0);
 const sameRows=searchEvidence(index,{...matchingOptions,...same});
 assert.ok(sameRows.length&&sameRows.every(h=>h.row.task?.task===origin.task&&h.row.participant!==origin.participantId));
 assert.ok(searchEvidence(index,{...matchingOptions,...same,sameTask:false}).some(h=>h.row.task?.task!==origin.task));
});
test('Find similar retains access to alternatives even when there is only one matching code',()=>{
 const s=createSample('tasks');
 const index=sampleIndex(s);
 const hit=index.hits.find(h=>h.row.participant!==index.origin.participantId&&h.row.code?.id==='explore')!;
 const choices=evidenceChoices({...index,hits:[hit],primary:()=>false},{scope:'others',sameTask:false});
 assert.equal(choices.sharedDiffers,true);
});

import {participantLabel} from '../prototype/model';
import {recordingDisplayNames} from '../prototype/recordingEvidence';
test('Codebook and comparison use current names while source identity survives a backup',()=>{
  const s=upgradeMaterials(createSample('tasks')),o=s.observations[0];
  const camera=s.sessions.find(x=>x.id===o.sessionId)!.recordings[0];
  const file=participantMaterials(s,o.participantId).find(m=>m.id===camera.id)!;
  const original=originalFilename(file);
  s.evidence.find(e=>e.observationId===o.id)!.recordingIds=[camera.id];
  const renamed=withAliases(renameFile(s,file,'Desk').next,{participants:{[o.participantId]:'p18'},tasks:{[o.task]:'Navigation'}});
  const saved:typeof s=JSON.parse(JSON.stringify(renamed));
  const recordings=saved.sessions.find(x=>x.id===o.sessionId)!.recordings;
  assert.equal(recordingDisplayNames(recordings,[camera.id]),'Desk');
  assert.equal(originalFilename(recordings[0]),original);
  assert.equal(originalFilename(participantMaterials(saved,o.participantId).find(m=>m.id===camera.id)!),original);
  const use=codeUsage(saved,saved.codes.find(c=>c.id==='explore')!).find(u=>u.task?.id===o.id)!;
  assert.equal(use.location,'Desk');
  assert.equal(use.participant,o.participantId);
  assert.equal(use.task!.task,o.task);
  assert.equal(participantLabel(saved,use.participant),'p18');
  assert.ok(conditionTask(use.task!,saved).includes('Navigation'));
  const rows=[{participant:o.participantId,task:o.task,observed_seconds:60}];
  assert.equal(sections(rows,[],'participant',saved)[0].label,'p18');
  assert.equal(sections(rows,[],'task',saved)[0].label,'Navigation');
  assert.equal(sections(rows,[],'task',saved)[0].key,o.task);
});
test('Matching display names leave two separate participants in the usage breakdown',()=>{
  const s=createSample('tasks');
  const ids=s.participants.slice(0,2).map(p=>p.id);
  const named=withAliases(s,{participants:Object.fromEntries(ids.map(id=>[id,'Tester']))});
  const groups=sections(ids.map(participant=>({participant,observed_seconds:60})),[],'participant',named);
  assert.equal(groups.length,2);
  assert.equal(new Set(groups.map(g=>g.label)).size,2);
  assert.deepEqual(groups.map(g=>g.key),ids);
});

import {confirmBook,decideReview,reviewQueue,trackReplacements} from '../prototype/reviewQueue';
function revisedClips(){
 const s=colorStudy();
 const codes=s.codes.map(c=>['Explore','Evaluate'].includes(c.id)?{...c,version:2,definition:'New definition'}:c);
 return reviseStreams(s,{...s,codes});
}
test('review is scoped to affected assignments, with separate task completion and restorable decisions',()=>{
 const s=revisedClips(),o=s.observations[0];
 const [group]=reviewQueue(s,'Behavior',o.id);
 assert.equal(group.stale,true);
 assert.deepEqual(group.items.map(i=>i.code.id),['Explore','Evaluate']);
 assert.deepEqual(reviewQueue(s,'Response'),[]);
 const [a,b]=group.items.map(i=>i.tag.id);
 const partial=decideReview(s,'Behavior',[a],'apply');
 assert.equal(partial.assignments.find(t=>t.id===a)?.codeVersion,2);
 assert.equal(partial.assignments.find(t=>t.id===b)?.codeVersion,1);
 assert.equal(s.assignments.find(t=>t.id===a)?.codeVersion,1);
 assert.deepEqual(reviewQueue(partial,'Behavior',o.id)[0].items.map(i=>i.tag.id),[b]);
 const saved=JSON.parse(JSON.stringify(decideReview(partial,'Behavior',[b],'keep')));
 assert.ok(isStudy(saved));
 assert.equal(saved.assignments.find(t=>t.id===b)?.codeVersion,1);
 assert.equal(reviewQueue(saved,'Behavior',o.id)[0].items.length,0);
 assert.equal(streamStatus(saved,saved.observations[0],'Behavior'),'stale');
 const done=confirmBook(saved,o.id,'Behavior',true);
 assert.deepEqual(reviewQueue(done,'Behavior',o.id),[]);
 assert.equal(done.observations[0].reviewed,true);
 assert.deepEqual(done.evidence,JSON.parse(JSON.stringify(s.evidence)));
 assert.equal(reviewQueue(done,'Behavior',s.observations[1].id)[0].items.length,2);
 const next=reviseStreams(done,{...done,codes:done.codes.map(c=>c.id==='Evaluate'?{...c,version:3}:c)});
 assert.deepEqual(reviewQueue(next,'Behavior',o.id)[0].items.map(i=>i.tag.id),[b]);
});
test('intentional recoding is logged and reversible without a second approval',()=>{
 const s=colorStudy(),o=s.observations[0],tag=s.assignments[0];
 const changed=trackReplacements(s,recordRemovals(s,applyClipCode(s,tag.id,'replace','Evaluate',o.end)));
 assert.equal(streamStatus(changed,changed.observations[0],'Behavior'),'open');
 assert.equal(streamStatus(changed,changed.observations[0],'Response'),'complete');
 assert.deepEqual(reviewQueue(changed,'Behavior'),[]);
 assert.equal(changed.assignments[0].reviewLog?.at(-1)?.action,'replace');
 assert.equal(changed.assignments[0].reviewLog?.at(-1)?.fromId,'Explore');
 const restored=restoreCoding(changed,s);
 assert.equal(restored.assignments[0].codeId,'Explore');
 assert.deepEqual(restored.evidence,s.evidence);
 assert.equal(streamStatus(restored,restored.observations[0],'Behavior'),'complete');
 const accepted=confirmBook(changed,o.id,'Behavior',true);
 assert.equal(accepted.assignments[0].codeId,'Evaluate');
 assert.deepEqual(reviewQueue(accepted,'Behavior'),[]);
 assert.ok(isStudy(JSON.parse(JSON.stringify(accepted))));
});
test('Complete leaves definition reviews available in Evidence and Codebook, including after a backup',()=>{
 const s=revisedClips(),task=s.observations[0].id;
 const ids=(s:Study)=>reviewQueue(s,'Behavior',task).flatMap(g=>g.items.map(i=>i.tag.id));
 const [a,b]=ids(s);
 const done:Study=JSON.parse(JSON.stringify(confirmBook(s,task,'Behavior',true)));
 assert.ok(isStudy(done));
 assert.equal(streamStatus(done,done.observations[0],'Behavior'),'complete');
 assert.deepEqual(ids(done),[a,b]);
 assert.equal(reviewQueue(done,'Behavior').flatMap(g=>g.items).length,reviewQueue(s,'Behavior').flatMap(g=>g.items).length);
 const again=confirmBook(confirmBook(done,task,'Behavior',false),task,'Behavior',true);
 assert.deepEqual(again.assignments,done.assignments);
 const partial=decideReview(again,'Behavior',[a],'keep');
 assert.deepEqual(ids(partial),[b]);
 const applied=decideReview(partial,'Behavior',[b],'apply');
 assert.deepEqual(ids(applied),[]);
 assert.equal(applied.assignments[0].codeVersion,1);
 assert.equal(applied.assignments[1].codeVersion,2);
 assert.equal(streamStatus(applied,applied.observations[0],'Behavior'),'complete');
});
test('Complete preserves an earlier pending replacement until it is explicitly reviewed',()=>{
 const s=colorStudy(),o=s.observations[0],tag=s.assignments[0];
 const changed=applyClipCode(s,tag.id,'replace','Evaluate',o.end);
 changed.assignments[0].reviewLog=[{action:'pending',fromId:'Explore',fromVersion:1,toId:'Evaluate',toVersion:1,at:new Date().toISOString()}];
 const done=confirmBook(changed,o.id,'Behavior',true);
 assert.equal(reviewQueue(done,'Behavior',o.id)[0].items[0].previousId,'Explore');
 const previous=decideReview(done,'Behavior',[tag.id],'keep');
 assert.equal(previous.assignments[0].codeId,'Explore');
 assert.deepEqual(reviewQueue(previous,'Behavior',o.id),[]);
});
test('review supports open tasks, compatible replacements, point codes and atomic batches',()=>{
 const s=colorStudy();
 s.observations.forEach(o=>o.reviewed=false);
 const changed=reviseStreams(s,{...s,codes:s.codes.map(c=>c.book==='Response'?{...c,version:2}:c)});
 const groups=reviewQueue(changed,'Response');
 const ids=groups.map(g=>g.items[0].tag.id);
 assert.ok(groups.every(g=>!g.stale&&g.items[0].clip.end===undefined));
 assert.throws(()=>decideReview(changed,'Response',ids,'replace','Explore'));
 assert.throws(()=>decideReview(changed,'Response',[ids[0],'missing'],'apply'));
 const recoded=decideReview(changed,'Response',ids.slice(0,2),'replace','Modify');
 assert.ok(recoded.assignments.filter(a=>ids.slice(0,2).includes(a.id)).every(a=>a.codeId==='Modify'));
 assert.equal(reviewQueue(recoded,'Response').length,groups.length-2);
 assert.equal(streamStatus(recoded,recoded.observations[0],'Response'),'open');
 const done=decideReview(changed,'Response',ids,'apply');
 assert.deepEqual(reviewQueue(done,'Response'),[]);
 assert.deepEqual(done.evidence,s.evidence);
 assert.ok(isStudy(done));
});
test('a definition change leaves unrelated completed tasks intact but a new code requires checking the book',()=>{
 const s=colorStudy();
 const next=reviseStreams(s,{...s,codes:s.codes.map(c=>c.id==='Keep'?{...c,version:2}:c)});
 const queue=reviewQueue(next,'Response');
 assert.ok(queue.length>0&&queue.length<s.observations.length);
 assert.ok(queue.every(g=>g.items.length===1&&g.items[0].code.id==='Keep'));
 const untouched=next.observations.find(o=>!queue.some(g=>g.task.id===o.id))!;
 assert.equal(streamStatus(next,untouched,'Response'),'complete');
 const expanded=reviseStreams(next,{...next,codes:[...next.codes,{...next.codes.at(-1)!,id:'added',label:'Other action'}]});
 assert.equal(streamStatus(expanded,expanded.observations.find(o=>o.id===untouched.id)!,'Response'),'stale');
});

import {groupHistory} from '../prototype/groupHistory';
import {matchingClips,recodeClips,rankedMatches} from '../prototype/clipRecoding';

test('replacing one Explore clip leaves all other assignments and the shared definition intact',()=>{
 const s=colorStudy(),first=s.assignments[0];
 const next=recodeClips(s,'Explore','Evaluate',[first.id]);
 assert.equal(next.assignments[0].codeId,'Evaluate');
 assert.equal(next.codes,s.codes);
 assert.equal(next.evidence,s.evidence);
 assert.deepEqual(next.assignments.slice(1),s.assignments.slice(1));
 assert.equal(next.clipEvents?.at(-1)?.items[0].replacementId,'Evaluate');
 assert.equal(next.clipEvents?.at(-1)?.items[0].assignmentId,first.id);
 assert.deepEqual(reviewQueue(next,'Behavior'),[]);
 assert.ok(isStudy(JSON.parse(JSON.stringify(next))));
 const matches=matchingClips(next,'Explore','Evaluate');
 assert.equal(matches.length,s.assignments.filter(a=>a.codeId==='Explore').length-1);
 const ids=[matches[0].tag.id,matches[2].tag.id];
 const ranked=rankedMatches(matches,['missing',ids[1],ids[1]]);
 assert.equal(ranked.length,matches.length);
 assert.equal(ranked[0].tag.id,ids[1]);
 const batch=recodeClips(next,'Explore','Evaluate',ids);
 assert.deepEqual(batch.assignments.filter((a,i)=>a.codeId!==next.assignments[i].codeId).map(a=>a.id),ids);
 assert.equal(batch.evidence,s.evidence);
 assert.deepEqual(reviewQueue(batch,'Behavior'),[]);
 assert.ok(isStudy(batch));
 assert.throws(()=>recodeClips(batch,'Explore','Evaluate',[matches[1].tag.id,ids[0]]));
 assert.throws(()=>recodeClips(next,'Explore','Modify',ids));
 assert.throws(()=>recodeClips(next,'Explore','Evaluate',[]));
 assert.equal(next.assignments.find(a=>a.id===ids[0])?.codeId,'Explore');
});
test('matching uses identities, excludes duplicate alternatives and keeps independent tags on shared evidence',()=>{
 const s=colorStudy(),[a,b,c]=s.assignments;
 const grouped=groupClips(s,[a.id,b.id],'choice',a.id,true);
 assert.ok(matchingClips(grouped,'Explore','Evaluate').some(r=>r.tag.id===a.id));
 const exact=addReading(s,a,s.codes[1],0,5,s.observations[0].end);
 assert.ok(!matchingClips(exact,'Explore','Evaluate').some(r=>r.tag.id===a.id));
 assert.throws(()=>recodeClips(exact,'Explore','Evaluate',[a.id]));
 const next=recodeClips(grouped,'Evaluate','Fine-tune',[b.id]);
 assert.equal(next.assignments[2].codeId,c.codeId);
 assert.deepEqual(next.assignments[1].relation,grouped.assignments[1].relation);
 const [id,ms]=[...relations(next)][0];
 assert.equal(groupHistory(next,id,ms)[0].title,'Code replaced · Evaluate → Fine-tune');
 assert.ok(isStudy(next));
});
test('group history summarizes primary changes locally and keeps every raw event through export',()=>{
 const s=colorStudy(),ids=s.assignments.slice(0,2).map(a=>a.id);
 let u=groupClips(s,ids,'choice',ids[0],true);
 u=groupClips(u,ids,'choice',ids[0]);
 u=groupClips(u,ids,'choice',ids[1]);
 const [id,ms]=[...relations(u)][0];
 const raw=JSON.stringify(u.clipEvents);
 const changes=groupHistory(u,id,ms);
 assert.equal(changes.length,2);
 assert.equal(changes[0].title,'Primary changed · Explore → Evaluate');
 assert.equal(changes[0].clip?.id,s.assignments[1].evidenceId);
 assert.equal(u.clipEvents?.length,3);
 assert.equal(raw,JSON.stringify(u.clipEvents));
 assert.ok(isStudy(JSON.parse(JSON.stringify(u))));
 const legacy={...u,clipEvents:u.clipEvents!.map(e=>({...e,items:e.items.map(({groupId,assignmentId,clipId,...i})=>i)}))};
 assert.equal(groupHistory(legacy,id,ms).length,2);
 assert.deepEqual(groupHistory(legacy,'unrelated',ms),[]);
 const ambiguous={...legacy,assignments:[...legacy.assignments,{...legacy.assignments[0],id:'duplicate',relation:undefined}]};
 assert.deepEqual(groupHistory(ambiguous,id,ms),[]);
});
test('undo keeps the raw trail and records the restored code and primary',()=>{
 const s=threeReadings(),[id,ms]=[...relations(s)][0],ids=ms.map(m=>m.tag.id);
 const changed=groupClips(s,ids,'choice',ids[1]);
 const restored=restoreCoding(changed,s);
 assert.deepEqual(restored.assignments,s.assignments);
 assert.deepEqual(restored.clipEvents!.slice(0,-1),changed.clipEvents);
 assert.ok(groupHistory(restored,id,ms)[0].title.startsWith('Primary changed'));
 const removed=unlink(s,ms[0].tag,true);
 assert.ok(groupHistory(removed,id,relations(removed).get(id)!)[0].title.startsWith('Primary changed'));
 const project=colorStudy();
 const next=recodeClips(project,'Explore','Evaluate',[project.assignments[0].id]);
 const undone=restoreCoding(next,project);
 assert.deepEqual(undone.assignments,project.assignments);
 assert.deepEqual(undone.clipEvents!.map(e=>e.items[0].replacementId),['Evaluate','Explore']);
 assert.ok(isStudy(undone));
});

import {codeTimeline} from '../prototype/revisionData';

test('code timeline interleaves related changes without creating versions or dropping minor edits',()=>{
  const s=colorStudy(),[original,source,summary]=s.codes;
  const recolored={...original,version:2,color:'#ffc000'};
  const current={...recolored,version:3,label:'Look around'};
  s.codes[0]=current;
  s.revisions=[
    {id:'paint',codeId:original.id,before:original,after:recolored,at:'2026-01-02',reason:''},
    {id:'combine',codeId:summary.id,before:null,after:{...summary,synthesizedFrom:[original.id]},at:'2026-01-03',reason:''},
    {id:'rename',codeId:original.id,before:recolored,after:current,at:'2026-01-04',reason:''},
    {id:'merge',codeId:source.id,before:source,after:{...source,archived:true,version:2},at:'2026-01-05',reason:'',
      merge:{targetId:original.id,targetLabel:current.label}}
  ];
  const snapshots=versionsOf(s,current);
  const key=codeTimeline(s,current,snapshots,false);
  assert.deepEqual(key.map(e=>e.v.revision?.id),['merge','rename','combine',undefined]);
  assert.deepEqual(key.filter(e=>!e.related).map(e=>e.index),[2,0]);
  assert.deepEqual(codeTimeline(s,current,snapshots,true).map(e=>e.v.revision?.id),['merge','rename','combine','paint',undefined]);
  assert.equal(s.revisions.length,4);
});

import {moveCodes,parentOptions} from '../prototype/hierarchyEdits';

test('moving a branch records one parent change, preserves its clips and keeps undo in History',()=>{
  const s=colorStudy();
  const [branch,child,parent]=s.codes;
  child.parentId=branch.id;
  const moved=moveCodes(s,new Map([[branch.id,parent.id]]));
  assert.equal(moved.codes[0].parentId,parent.id);
  assert.equal(moved.codes[1],child);
  assert.equal(moved.assignments,s.assignments);
  assert.equal(moved.evidence,s.evidence);
  assert.equal(moved.revisions.length,1);
  assert.equal(moved.revisions[0].before,branch);
  assert.equal(moved.revisions[0].after,moved.codes[0]);
  assert.equal(moved.codes[0].version,2);
  assert.deepEqual(versionDiff(branch,moved.codes[0]),[{field:'Parent',before:'',after:parent.id}]);
  assert.equal(streamStatus(moved,moved.observations[0],'Behavior'),'stale');
  assert.equal(streamStatus(moved,moved.observations[0],'Response'),'complete');
  const restored=moveCodes(moved,new Map([[branch.id,undefined]]),true);
  assert.equal(restored.codes[0].parentId,undefined);
  assert.equal(restored.codes[0].version,3);
  assert.equal(restored.revisions.length,2);
  assert.equal(restored.revisions[1].before,moved.codes[0]);
  assert.match(restored.revisions[1].reason,/Undo move/);
  assert.ok(isStudy(JSON.parse(JSON.stringify(restored))));
});

test('invalid drops and unchanged parents do not save or create review or history entries',()=>{
  const s=colorStudy(),[a,b,c,other]=s.codes;
  b.parentId=a.id;
  c.parentId=b.id;
  for(const id of [a.id,b.id,c.id,other.id,'missing',undefined])
    assert.equal(moveCodes(s,new Map([[a.id,id]])),s);
  assert.equal(moveCodes(s,new Map([[b.id,a.id]])),s);
  for(const attrs of [{textOnly:true},{archived:true},{deletedAt:'2026-01-04'},{synthesizedFrom:[c.id]}]){
    const project={...s,codes:[{...a,...attrs},b,c]};
    assert.equal(moveCodes(project,new Map([[c.id,a.id]])),project);
    assert.ok(!parentOptions(project,c).includes(project.codes[0]));
  }
  assert.equal(s.revisions.length,0);
});

test('batch hierarchy edits check the final tree and reject cyclic edits atomically',()=>{
  const s=colorStudy(),[a,b,c]=s.codes;
  b.parentId=a.id;
  assert.equal(moveCodes(s,new Map([[a.id,c.id],[c.id,b.id]])),s);
  const swapped=moveCodes(s,new Map([[a.id,b.id],[b.id,undefined]]));
  assert.equal(swapped.codes[0].parentId,b.id);
  assert.equal(swapped.codes[1].parentId,undefined);
  assert.equal(swapped.revisions.length,2);
  assert.ok(isStudy(swapped));
});

import {participantRemoval} from '../prototype/participantRemoval';
test('participant deletion uses stable IDs, removes dependent rows and keeps a complete undo snapshot',()=>{
  const s=createSample('tasks');
  s.participants[1].name=s.participants[0].name;
  s.workspaceNotes=s.participants.map(p=>({id:'note-'+p.id,participantId:p.id,text:'Test note'}));
  const before=structuredClone(s);
  const {next,impact}=participantRemoval(s,'P01');
  assert.deepEqual(s,before);
  assert.deepEqual(next.participants,before.participants.slice(1));
  assert.deepEqual(next.workspaceNotes,s.workspaceNotes.slice(1));
  assert.equal(next.sessions.length,4);
  assert.equal(next.transcripts.length,20);
  assert.equal(next.evidence.length,23);
  assert.equal(next.assignments.length,23);
  assert.equal(observationRows(next,filters,'all','performance').length,5);
  assert.equal(impact.find(([,k])=>k==='table row')?.[0],4);
  assert.deepEqual(next.codes,before.codes);
  assert.deepEqual(next.revisions,before.revisions);
  assert.ok(isStudy(JSON.parse(JSON.stringify(next))));
  assert.throws(()=>participantRemoval(next,'P01'),/no longer/);
});
test('participant deletion removes affected snapshots, preserves prose and never widens saved filters',()=>{
  const s=createSample('tasks');
  const base={title:'Saved',created:'2026-01-01',note:'',rows:[],scope:''};
  s.analysisResults=[
    {...base,id:'mixed',origins:{participants:['P01','P02'],tasks:[],clips:[]}},
    {...base,id:'linked',rows:[{observation_id:'O01'}]},
    {...base,id:'other',origins:{participants:['P02'],tasks:[],clips:[]}},
    {...base,id:'legacy'}
  ];
  s.report={title:'',question:'',findings:[{id:'f',title:'',interpretation:'Keep prose',items:s.analysisResults.map(({id})=>({id}))}]};
  const view={name:'Saved',group:'',metric:'',participant:'P01',task:'',condition:'',weighting:'',codeId:'',datasetId:'',spec:'',query:''};
  s.views=[{...view,id:'single'},{...view,id:'mixed',participantIds:['P01','P02']},{...view,id:'all',participant:''}];
  assert.ok(isStudy(s));
  const {next,checkResults}=participantRemoval(s,'P01');
  assert.deepEqual(next.analysisResults?.map(r=>r.id),['other','legacy']);
  assert.equal(checkResults,1);
  assert.deepEqual(next.report?.findings[0].items,[{id:'other'},{id:'legacy'}]);
  assert.equal(next.report?.findings[0].interpretation,'Keep prose');
  assert.deepEqual(next.views,[{...view,id:'mixed',participant:'P02',participantIds:['P02']},s.views[2]]);
});
test('participant deletion clears only the matching media, coding history, variants and pending imports',()=>{
  const s=colorStudy(),o=s.observations[0],id=o.participantId,other=s.participants[1].id;
  const sources=[id,other].map(participant=>({id:'file-'+participant,participant,condition:'A',taskFolder:'',relative:'',path:'notes.txt',
    label:'Notes',kind:'text' as const,duration:0,purpose:'reference' as const,target:''}));
  s.assignmentDraft={sources,tasks:['Task'],label:'Batch',condition:'A',sequences:Object.fromEntries(sources.map(f=>[JSON.stringify([f.participant,'A']),['Task']])),
    names:{participants:{[id]:'Alias'},files:{[sources[0].id]:'Notes'}}};
  s.streamPairs=[{id:'pair',stream:'Behavior',labels:['a','b'],tasks:[{observationId:o.id,reviewed:false,at:'2026-01-01',fill:false,marks:[[],[]]}]}];
  s.codingPlans=[{id:'plan',name:'Plan',book:'Behavior',edits:[{id:'edit',observationId:o.id,marks:[]}]}];
  s.clipEvents=[{id:'event',task:o.id,items:[],action:'test',at:'2026-01-01'}];
  s.legacyKeptMarks=[{assignmentId:s.assignments[0].id,groupId:'group',rank:0}];
  assert.ok(isStudy(s));
  const {next}=participantRemoval(s,id);
  assert.deepEqual(next.materials,s.materials!.filter(m=>m.participantId!==id));
  assert.deepEqual(next.assignmentDraft?.sources,[sources[1]]);
  assert.deepEqual(next.assignmentDraft?.sequences,{[JSON.stringify([other,'A'])]:['Task']});
  assert.deepEqual(next.assignmentDraft?.names,{participants:{},files:{}});
  assert.deepEqual(next.streamPairs?.[0].tasks,[]);
  assert.deepEqual(next.codingPlans?.[0].edits,[]);
  assert.deepEqual(next.clipEvents,[]);
  assert.deepEqual(next.legacyKeptMarks,[]);
  assert.equal(participantRemoval(next,other).next.assignmentDraft,undefined);
});
test('removing the last participant leaves a valid empty project with its codebook',()=>{
  for(const sample of [createSample('tasks'),createSample('sessions'),colorStudy()]){
    let s=sample;
    for(const p of sample.participants)s=participantRemoval(s,p.id).next;
    assert.ok(isStudy(JSON.parse(JSON.stringify(s))));
    assert.deepEqual(s.codes,sample.codes);
    for(const rows of [s.participants,s.observations,s.sessions,s.evidence,s.assignments,s.transcripts,s.materials??[],...s.datasets.map(d=>d.rows)])assert.equal(rows.length,0);
  }
});

import {participantTasks} from '../prototype/participantTasks';
import {reviewUpload} from '../prototype/fileChanges';
test('All tasks lists every file once and a selected task includes its shared sources',()=>{
  const s=upgradeMaterials(createSample('tasks'));
  s.taskAliases={'Route planning':'Route'};
  const {files,sections,overview}=participantTasks(s,'P01');
  assert.equal(sections.length,3);
  assert.ok(sections[0].label.includes('Route')&&!sections[0].label.includes('planning'));
  assert.notEqual(sections[0].label,sections[1].label);
  assert.deepEqual(overview.flatMap(g=>g.files.map(m=>m.id)).sort(),files.map(m=>m.id).sort());
  const shared=overview.find(g=>g.label==='Shared files')!;
  assert.ok(shared.files.some(m=>m.id==='P01-interview-text'));
  assert.ok(sections.every(g=>g.files.some(m=>m.id==='P01-interview-text')));
  assert.ok(files.every(m=>m.participantId==='P01'));
  s.observations.push({...s.observations[0],id:'again',trial:2});
  assert.ok(participantTasks(s,'P01').sections.at(-1)?.label.includes('Attempt 2'));
});
test('one upload flow offers preservation for original recordings and separately previews revised copies',()=>{
  const s=colorStudy(),o=s.observations[0],r=s.sessions[0].recordings[0];
  r.path='folder/source.mp4';r.label='My display name';r.fileKey='missing';r.src='';
  const m=participantMaterials(s,o.participantId).find(x=>x.id===r.id)!;
  const match=reviewUpload(s,m,'reconnected','source.mp4',r.duration!);
  assert.equal(match.original,true);
  assert.equal(match.change.next.sessions[0].recordings[0].label,r.label);
  assert.equal(match.change.next.sessions[0].recordings[0].fileKey,'reconnected');
  assert.deepEqual(match.change.next.evidence,s.evidence);
  assert.deepEqual(match.change.next.assignments,s.assignments);
  assert.equal(r.fileKey,'missing');
  for(const [name,duration,revised] of [['source.mp4',r.duration!,true],['source.mp4',r.duration!+1,false],['different.mp4',r.duration!,false]] as const){
    const result=reviewUpload(s,m,'new',name,duration,undefined,revised);
    assert.equal(result.original,false);
    assert.equal(result.change.next.evidence.length,s.evidence.length);
    assert.ok(result.change.next.evidence.some(e=>e.sourceAnchors?.some(a=>a.review)));
    assert.match(result.change.summary,/Keep all coding/);
  }
});
test('task CSV retains the filtered order, task IDs and file details',()=>{
  const s=upgradeMaterials(createSample('tasks'));
  const selected=[s.observations[4],s.observations[0]];
  const rows=projectRows(s,'observations',undefined,selected);
  assert.deepEqual(rows.map(r=>r.observation_id),selected.map(o=>o.id));
  assert.equal(rows[0].group,'Novice');
  assert.match(String(rows[0].recording),/Screen recording/);
  assert.ok(rows[0].transcript);
  assert.ok('outcome' in rows[0]&&'coding_reviewed' in rows[0]);
});

import {conditionGroups,peopleByCondition} from '../prototype/conditionGroups';
import {filteredProjectRows} from '../prototype/projectTables';
test('condition sections use display order, unique membership and only the tasks in each condition',()=>{
  const study=createSample('tasks');
  study.participants[0].name='p10';
  study.participants[1].name='p2';
  study.participants[2].name='p1';
  study.participants.push({id:'empty',name:'p3',group:'Control'});
  const before=structuredClone(study);
  const groups=peopleByCondition(study);
  assert.equal(groups.length,3);
  for(const group of groups.slice(0,2)){
    assert.deepEqual(group.items.map(e=>e.item.name),['p1','p2','p10']);
    for(const entry of group.items)assert.ok(entry.tasks.every(o=>o.condition===group.label&&o.participantId===entry.item.id));
  }
  assert.equal(groups[2].label,'No condition');
  assert.equal(groups[2].items[0].item.id,'empty');
  assert.deepEqual(groups.flatMap(g=>g.items.flatMap(e=>e.tasks.map(o=>o.id))).sort(),study.observations.map(o=>o.id).sort());
  const selected=new Set(groups.flatMap(g=>g.items.map(e=>e.item.id)));
  assert.deepEqual(filteredProjectRows(study,'participants',undefined,selected).map(r=>r.participant_id),['P03','P02','P01','empty']);
  assert.deepEqual(study,before);
});
test('condition groups distinguish axes and preserve sessions without tasks and unassigned tasks',()=>{
  const s=createSample('tasks');
  const a={...s.observations[0],condition:'A',conditionLabel:'Tool'};
  const b={...a,id:'b',conditionLabel:'Layout'};
  const c={...a,id:'c',condition:'Unspecified'};
  const groups=conditionGroups(['shared','empty'],id=>id==='shared'?[a,b,c]:[],[a,b,c]);
  assert.deepEqual(groups.map(g=>g.label),['Layout · A','Tool · A','No condition']);
  assert.deepEqual(groups[2].items.map(e=>e.item),['shared','empty']);
  const sessions=conditionGroups(s.sessions,x=>s.observations.filter(o=>o.sessionId===x.id),s.observations);
  const selected=new Set(sessions.flatMap(g=>g.items.map(e=>e.item.id)));
  assert.equal(selected.size,s.sessions.length);
  assert.equal(filteredProjectRows(s,'media',undefined,selected).length,projectRows(s,'media',undefined).length);
  const ids=[s.observations[3].id,s.observations[0].id];
  assert.deepEqual(filteredProjectRows(s,'observations',undefined,new Set(ids)).map(r=>r.observation_id),ids);
});

import {codingProgress} from '../prototype/codingProgress';
test('participant progress tracks Workspace completion, per book and per condition, independently of file counts',()=>{
  let s=colorStudy();
  const [first,second]=s.observations;
  s=markStream(s,first.id,'Behavior',false);
  const coding=codingProgress(s);
  assert.deepEqual(coding.summary([first,second]),{complete:1,total:2});
  assert.deepEqual(codingProgress(s,'Behavior').summary([first,second]),{complete:1,total:2});
  assert.deepEqual(codingProgress(s,'Response').summary([first,second]),{complete:2,total:2});
  assert.deepEqual(codingProgress(s,'Unknown').summary([first,second]),coding.summary([first,second]));
  const groups=peopleByCondition(s);
  const all=groups.flatMap(g=>g.items.flatMap(e=>e.tasks));
  assert.deepEqual(coding.summary(all),{total:s.observations.length,complete:s.observations.length-1});
  const tasks=groups.find(g=>g.label===first.condition)!.items.flatMap(e=>e.tasks);
  assert.deepEqual(coding.summary(tasks),{total:tasks.length,complete:tasks.length-1});
  s=markStream(s,first.id,'Behavior',true);
  assert.deepEqual(codingProgress(s).summary(tasks),{total:tasks.length,complete:tasks.length});
});
test('coding progress excludes untimed tasks and reopens only affected codebooks on revision',()=>{
  const s=colorStudy(),o=s.observations[0];
  const next=reviseStreams(s,{...s,codes:s.codes.map(c=>c.id==='Explore'?{...c,version:2}:c)});
  assert.deepEqual(codingProgress(next).summary([o]),{total:1,complete:0});
  assert.deepEqual(codingProgress(next,'Response').summary([o]),{total:1,complete:1});
  const untimed={...o,id:'empty',end:o.start};
  const withEmpty={...s,observations:[o,untimed]};
  assert.deepEqual(codingProgress(withEmpty).summary(withEmpty.observations),{total:1,complete:1});
  assert.deepEqual(codingProgress({...s,codes:[]}).summary([o]),{total:0,complete:0});
});

import {builderSelection,comparisonCases,measureSelection} from '../prototype/chartSelection';
import {summaryLabels} from '../prototype/analysisData';
test('a chart match preserves ordered pairs and separates repeated runs with identical labels',()=>{
  const s=createSample('tasks'),[a,b]=entries(s);
  const task=s.observations.find(o=>o.id===a.clip.observationId)!;
  s.observations.push({...task,id:'another-run'});
  const pair=[a,{...b,clip:{...b.clip,observationId:task.id}}];
  const cases=comparisonCases(s,{title:'Transition',items:[pair,[{...a,clip:{...a.clip,observationId:'another-run'}}]]});
  assert.deepEqual(cases.map(c=>c.task.id),[task.id,'another-run']);
  assert.deepEqual(cases[0].items,[pair]);
});
test('custom chart selection respects facets, zero values, task IDs and multi-tag groups',()=>{
  const rows=[{observation_id:'a',analysis_group:'A',code:'Explore',mark_count:0},
    {observation_id:'b',analysis_group:'A',code:'Explore',mark_count:2},
    {observation_id:'c',analysis_group:'B',code:'Explore',mark_count:1},
    {observation_id:'d',analysis_group:'A',code:'Evaluate',mark_count:4}];
  assert.deepEqual(builderSelection(preset('bar'),true,{analysis_group:'A',code:'Explore'},rows),rows.slice(0,2));
  assert.deepEqual(builderSelection(preset('bar'),true,{code:'Explore'},rows),[]);
  assert.deepEqual(builderSelection({...preset('dot'),color:''},false,{observation_id:'c'},rows),[rows[2]]);
  assert.deepEqual(summaryLabels({participant_tags:'North, South'},'tag'),['North','South']);
});
test('measure selection matches codes and interval types while retaining runs with zero clips',()=>{
  const s=createSample('tasks'),a=entries(s)[0];
  const first=a.clip.observationId,other=s.observations.find(o=>o.id!==first)!.id;
  const rows=[{observation_id:first,code_id:a.code.id},{observation_id:other,code_id:'missing'}];
  const metric=a.clip.end===undefined?'event_count':'duration_seconds';
  const selection=measureSelection(s,rows,[metric],'Selected');
  assert.ok(selection.items.length);
  assert.ok(selection.items.flat().every(m=>m.code.id===a.code.id&&m.clip.observationId===first&&(m.clip.end===undefined)===(a.clip.end===undefined)));
  const cases=comparisonCases(s,selection);
  assert.equal(cases[1].task.id,other);
  assert.equal(cases[1].items.length,0);
  assert.equal(measureSelection(s,rows,['external_score'],'Score').contextOnly,true);
});

import {matrixRows,outcomePreviews} from '../prototype/outcomeLayout';
test('comparison matrix keeps repeat attempts, conditions and missing tasks distinct',()=>{
 const study=createSample('tasks'),base=study.observations[0];
 const first={...base,condition:'A',task:'Design'};
 const tasks=[first,{...first,id:'repeat',trial:2},{...first,id:'second',condition:'B'},
   {...first,id:'different',participantId:study.participants[1].id,task:'Review'}];
 const {columns,sections}=matrixRows(study,tasks);
 assert.deepEqual(columns,['Design','Review']);
 assert.deepEqual(sections.map(s=>[s.name,s.count]),[['A',3],['B',1]]);
 const row=sections[0].rows.find(([,r])=>r.person===first.participantId)![1];
 assert.deepEqual(row.cells.get('Design')?.map(t=>t.id),[first.id,'repeat']);
 assert.equal(row.cells.has('Review'),false);
 const flat=matrixRows(study,tasks,()=>'');
 assert.equal(flat.sections[0].rows.length,3);
});
test('comparison previews put images before raw data, preserve files and isolate shared results',()=>{
 const study=createSample('tasks'),base=study.observations[0];
 const data:Material={id:'data',participantId:base.participantId,kind:'text',label:'result.json',path:'result.json',role:'reference',src:'',text:'{}'};
 study.materials=[data,{...data,kind:'image',id:'image',label:'result.png',path:'result.png'}];
 const outcome={materialId:'data',note:'',colors:[],evidenceIds:[]};
 const task={...base,outcome,cameraOutcomes:{},additionalSubmissions:[{id:'second',value:{...outcome,materialId:'image'}}]};
 study.participants.find(p=>p.id===base.participantId)!.sharedOutcome={colors:['#ffaacc'],note:'',evidenceIds:[]};
 const previews=outcomePreviews(study,task,true);
 assert.deepEqual(previews.map(p=>[p.kind,p.value?.materialId]),[['Image','image'],['Data','data']]);
 assert.equal(outcomePreviews(study,task).some(p=>p.scope==='participant'),true);
 assert.equal(task.outcome.materialId,'data');
});

import {durationProfile} from '../prototype/analysisPatterns';
import {jsonPreview,metricScales} from '../prototype/outcomeLayout';
import {relativeLuminance} from '../prototype/outcomes';
test('all outcome files stay together, including multiple files of the same type',()=>{
 const study=createSample('tasks'),base=study.observations[0];
 const value={colors:['#abcdef'],evidenceIds:[],note:''};
 const items=outcomePreviews(study,{...base,outcome:value,cameraOutcomes:{},additionalSubmissions:[
   {id:'another',value},{id:'comment',value:{...value,colors:[],note:'Review'}}]},true);
 assert.deepEqual(items.map(r=>r.id),['trial','submission:another','submission:comment']);
 const other={...study.observations[1],outcome:{colors:[],note:'Text alone',evidenceIds:[]},cameraOutcomes:{},additionalSubmissions:[]};
 assert.deepEqual(outcomePreviews(study,other,true).map(r=>r.value?.note),['Text alone']);
 assert.deepEqual(outcomePreviews(study,{...other,outcome:undefined},true),[]);
});
test('file summaries handle structured data and preserve raw fallback for unusual JSON',()=>{
 assert.deepEqual(jsonPreview('{"count":0,"colors":["a","b"],"extra":null}'),[
   {name:'count',label:'0'},{name:'colors',label:'2 items'},{name:'extra',label:'null'}]);
 assert.equal(jsonPreview('not json'),undefined);
 assert.equal(jsonPreview('[]'),undefined);
});
test('duration distribution preserves counts and uses original durations for statistics',()=>{
 const data=[0,0.001,0.002,3,4,70];
 const profile=durationProfile(data)!;
 assert.equal(profile.points.reduce((n,p)=>n+p.count,0),data.length);
 assert.equal(profile.mean,describe(data)!.mean);
 assert.equal(profile.sd,describe(data)!.sd);
 assert.equal(profile.points[0].position,0);
 assert.equal(profile.points.at(-1)?.position,100);
 assert.equal(durationProfile([2,2,2])!.points.length,1);
 assert.equal(durationProfile([2])!.sd,null);
 assert.equal(durationProfile([]),null);
});
test('task measurement scales include zero and handle signed values independently',()=>{
 const scales=metricScales([{x:-3,y:8},{x:1,y:2},{x:0,z:0}]);
 assert.deepEqual(scales.get('x'),{min:-3,max:1});
 assert.deepEqual(scales.get('y'),{min:0,max:8});
 assert.deepEqual(scales.get('z'),{min:0,max:0});
 assert.equal(relativeLuminance('#000000'),0);
 assert.equal(relativeLuminance('#FFFFFF'),1);
});

import {linkMeasures,matchOutcome} from '../prototype/linkedAnalysis';
const behaviorPair={code:'explore',from:'explore',to:'evaluate'};
function linkedMark(task:string,start:number,code:string){
  const m=entries(createSample('tasks'))[0],id=task+'-'+start+'-'+code;
  return {...m,clip:{...m.clip,id,observationId:task,start,end:start+1},code:{...m.code,id:code,book:'Behavior'}};
}
const linkedRowsFixture=['t1','t2','t3','t4','t5'].map((observation_id,i)=>({
  observation_id,participant:['001','001','002','003','004'][i],coding_included:i!==4,observed_seconds:i===0?30:90
}));
test('linked scores keep participant IDs and one point per person, retaining coded zeros and excluding missing or unstarted tasks',()=>{
  const rows=matchOutcome(linkedRowsFixture,{key:'participant_id',grain:'participant',id:'d',name:'Scores',importedAt:'',
    rows:parseCsv('participant_id,score\n002,0\n004,100\n001,75\n003,')},'score');
  const a=linkedMark('t1',0,'explore'),b=linkedMark('t1',4,'evaluate');
  const r=linkMeasures(rows,[a,a,b],behaviorPair,'linked_value');
  assert.equal(r.missing,1);
  assert.deepEqual(r.points.map(p=>[p.id,p.tasks,p.outcome,p.frequency,p.transition]),[['001',['t1','t2'],75,.5,.5],['002',['t3'],0,0,0]]);
  assert.equal(r.frequency.estimate,undefined);
  assert.equal(r.points[0].pairs[0].at(-1)?.code.id,'evaluate');
});
test('linked task outcomes use identical matched tasks for all measures and omit unrelated or incomplete pairs',()=>{
  const rows=matchOutcome(linkedRowsFixture,{key:'key',grain:'observation',id:'d',name:'Scores',importedAt:'',
    rows:[{key:'t2',points:30},{key:'t3',points:'missing'},{key:'t1',points:10}]},'points');
  const marks=[linkedMark('t1',0,'explore'),linkedMark('t1',1,'other'),linkedMark('t1',4,'evaluate'),linkedMark('t1',5,'explore'),linkedMark('t2',1,'evaluate')];
  const p=linkMeasures(rows,marks,behaviorPair,'linked_value',true).points[0];
  assert.deepEqual([p.outcome,p.frequency,p.transition],[20,1,0]);
  const subset=linkMeasures(rows.slice(1),marks,behaviorPair,'linked_value');
  assert.deepEqual(subset.points.map(p=>[p.outcome,p.frequency,p.transition]),[[30,0,0]]);
});
test('linked plots respect tied starts, per-minute exposure and constant measures',()=>{
  const marks=[linkedMark('t1',0,'explore'),linkedMark('t1',3,'evaluate'),linkedMark('t1',3,'other')];
  const r=linkMeasures(linkedRowsFixture.filter(r=>r.observation_id!=='t2'),marks,behaviorPair,'observed_seconds',true);
  assert.equal(r.points[0].frequency,2);
  assert.equal(r.points[0].transition,0);
  assert.equal(r.transition.estimate,undefined);
  assert.equal(r.joint.estimate,undefined);
  assert.equal(r.frequency.estimate?.r,-1);
});
test('a code scope cannot join nonadjacent starts in the transition chart',()=>{
  const marks=['explore','other','evaluate','explore'].map((c,i)=>linkedMark('t1',i,c));
  const t=transitions(marks,new Set(['explore','evaluate']));
  assert.equal(t.total,1);
  assert.equal(t.matrix.get('evaluate')?.get('explore'),1);
  assert.equal(t.matrix.get('explore')?.get('evaluate'),undefined);
});

import {codedSpans,timelineStack,timelineScale} from '../prototype/compareTimes';
import {completeOutcomeRows} from '../prototype/outcomeLayout';
test('coded time preserves source positions and concurrent evidence while removing gaps and point marks',()=>{
  const range=(start:number,end?:number,code='explore')=>{
    const mark=linkedMark('t1',start,code);
    return {...mark,clip:{...mark.clip,end}};
  };
  const marks=[range(0,4),range(3,5,'evaluate'),range(4,5),range(7),range(9,15),range(11,13)];
  const {spans,total}=codedSpans(marks,{start:1,end:10});
  assert.deepEqual(spans.map(s=>[s.start,s.end,s.marks.length]),[[1,3,1],[3,4,2],[4,5,2],[9,10,1]]);
  assert.equal(total,5);
  assert.equal(spans[0].marks[0].clip.start,0);
  assert.equal(spans.reduce((n,s)=>n+(s.end-s.start)/total,0),1);
  assert.deepEqual(codedSpans([range(1),range(1,1)],{start:0,end:10}),{spans:[],total:0});
});
test('full outcome rows require distinct selected tasks under one participant and condition',()=>{
  const t=createSample('tasks').observations[0];
  const row=(id:string,participantId:string,condition:string,task:string)=>({...t,id,participantId,condition,task});
  const rows=[row('1','A','red','X'),row('2','A','red','X'),row('3','A','blue','Y'),row('4','B','red','X'),row('5','B','red','Y')];
  assert.deepEqual(completeOutcomeRows(rows,['X','Y']).map(t=>t.id),['4','5']);
  assert.deepEqual(completeOutcomeRows(rows,['X','Y','Z']),[]);
  assert.deepEqual(completeOutcomeRows(rows,['X','Y'],o=>o.id),[]);
});
import {chartCodes} from '../prototype/codeGroups';
test('chart colors separate duplicates without changing original or reserved code colors',()=>{
  const codes=createSample('tasks').codes.slice(0,4).map((c,i)=>({...c,book:i===3?'Other':'Behavior',color:i===2?'#7659cd':'#2963AB'}));
  const chart=chartCodes(codes);
  assert.equal(chart[0],codes[0]);
  assert.equal(chart[2],codes[2]);
  assert.equal(chart[3],codes[3]);
  assert.equal(new Set(chart.slice(0,3).map(c=>c.color)).size,3);
  assert.equal(codes[1].color,'#2963AB');
});
test('matching all selected tasks includes cvd without an outcome and excludes contrast as a substitute',()=>{
  const t=createSample('tasks').observations[0];
  const tasks=['cvd','freestyle','theme'];
  const rows=[...tasks,'contrast','freestyle','theme','theme'].map((task,i)=>({
    ...t,id:String(i),task,participantId:i<3?'A':'B',condition:'red',outcome:undefined,additionalSubmissions:[],order:i+1
  }));
  const scoped=rows.filter(o=>tasks.includes(o.task));
  assert.equal(scoped.length,6);
  assert.deepEqual(completeOutcomeRows(scoped,tasks).map(o=>o.task),tasks);
  assert.deepEqual(completeOutcomeRows(scoped,tasks).map(o=>o.participantId),['A','A','A']);
  assert.deepEqual(completeOutcomeRows(scoped.slice(1),tasks),[]);
});
test('full stacked time keeps leading, interior and trailing gaps without double-counting overlap',()=>{
  const mark=(start:number,end:number,code:string)=>{
    const m=linkedMark('t1',start,code);
    return {...m,clip:{...m.clip,end}};
  };
  const task={start:5,end:25};
  const marks=[mark(8,13,'explore'),mark(10,15,'evaluate'),mark(20,23,'explore')];
  const full=codedSpans(marks,task,true),coded=codedSpans(marks,task,false);
  assert.equal(full.total,20);
  assert.equal(coded.total,10);
  assert.deepEqual(full.spans.filter(s=>!s.marks.length).map(s=>[s.start,s.end]),[[5,8],[15,20],[23,25]]);
  assert.deepEqual(full.spans.filter(s=>s.marks.length),coded.spans);
  assert.deepEqual(codedSpans([],task,true),{total:20,spans:[{start:5,end:25,marks:[]}]});
  assert.equal(codedSpans([mark(5,25,'explore')],task,true).spans.length,1);
});

test('stacked code time removes gaps, retains simultaneous codes and normalizes each task independently',()=>{
  const range=(code:string,start:number,end:number)=>{
    const mark=linkedMark('t1',start,code);
    return {...mark,clip:{...mark.clip,end}};
  };
  const codes=[{id:'testy'},{id:'check'}];
  const stack=(marks:ReturnType<typeof range>[])=>timelineStack(marks,{start:0,end:316.715},codes,true,false);
  const a=range('check',7.417,42.311),b=range('testy',7.417,42.311);
  const row=stack([a,b]);
  assert.deepEqual(row.segments.map(s=>[s.codes[0].id,+s.duration.toFixed(3),s.fraction]),[['testy',34.894,.5],['check',34.894,.5]]);
  assert.equal(+row.total.toFixed(3),69.788);
  const second=stack([range('testy',-1,3),range('testy',2,4),range('check',7,8),range('testy',9,9)]);
  assert.equal(second.total,5);
  assert.deepEqual(second.segments.map(s=>[s.fraction,s.marks.length]),[[.8,2],[.2,1]]);
  assert.deepEqual(stack([]),{total:0,segments:[]});
});

test('time order preserves repeats and original times, code totals consolidate them, and gaps are optional in both',()=>{
  const codes=[{id:'A'},{id:'B'}],task={start:0,end:20};
  const marks=[linkedMark('t1',9,'A'),linkedMark('t1',2,'B'),linkedMark('t1',4,'A'),linkedMark('t1',9,'B')];
  const row=(byCode:boolean,gaps:boolean)=>timelineStack(marks,task,codes,byCode,gaps);
  const ordered=row(false,false);
  assert.deepEqual(ordered.segments.map(s=>[s.start,s.codes.map(c=>c.id)]),[[2,['B']],[4,['A']],[9,['A','B']]]);
  assert.equal(ordered.total,3);
  assert.equal(row(false,true).total,20);
  assert.deepEqual(row(true,false).segments.map(s=>[s.codes[0].id,s.duration,s.marks.length]),[['A',2,2],['B',2,2]]);
  const full=row(true,true);
  assert.equal(full.total,21);
  assert.equal(full.segments.at(-1)?.duration,17);
  assert.equal(full.segments.at(-1)?.start,0);
  assert.deepEqual(row(false,false).segments[0].marks,[marks[1]]);
});
test('seconds share the longest displayed task across groups and proportions normalize each row',()=>{
  const rows=[{total:8},{total:20},{total:10}];
  const seconds=timelineScale(rows,false),ratio=timelineScale(rows,true);
  assert.deepEqual(seconds.ticks.map(t=>t.value),[0,5,10,15,20]);
  assert.deepEqual(rows.map(r=>seconds.width(4,r.total)),[20,20,20]);
  assert.deepEqual(rows.map(r=>ratio.width(r.total,r.total)),[100,100,100]);
  assert.equal(timelineScale(rows.slice(2),false).width(4,10),40);
});

test('coding alternatives are only offered for relevant groups with at least two available choices',()=>{
  const s=threeReadings(),[id,members]=[...relations(s)][0];
  const tasks=new Set([members[0].clip.observationId]);
  const scope=new Set([members[0].code.id]);
  const groups=codingAlternatives(s,tasks,'',scope);
  assert.equal(groups.get(id)?.length,3);
  assert.equal(codingAlternatives(s,new Set(),'',scope).size,0);
  assert.equal(codingAlternatives(s,tasks,'Other book',scope).size,0);
  assert.equal(codingAlternatives(s,tasks,'',new Set(['unrelated'])).size,0);
  assert.equal(codingAlternatives(resolveReadings(s),tasks,'',scope).size,0);
  const inactive={...s,codes:s.codes.map(c=>c.id===members[1].code.id?{...c,archived:true}:c.id===members[2].code.id?{...c,deletedAt:'2026-12-28'}:c)};
  assert.equal(codingAlternatives(inactive,tasks,'',scope).size,0);
});

import {projectWithMeasures,readMeasures} from '../prototype/projectMeasures';
const setupCSV=(text:string)=>readMeasures(new File([text],'scores.csv',{type:'text/csv'}));
test('setup imports a numeric roster without manufacturing tasks or losing IDs and zeros',async()=>{
 const table=await setupCSV('pid,score,time\n001,0,41\n002,6,');
 const {study,measures}=projectWithMeasures(table,'pid');
 assert.deepEqual(measures,['score','time']);
 assert.deepEqual(study.participants.map(p=>p.id),['001','002']);
 assert.equal(study.observations.length,0);
 assert.equal(study.datasets[0].rows[0].score,0);
 assert.equal(study.datasets[0].rows[1].time,null);
 const rows=participantMeasures(study,study.datasets[0],[]);
 assert.deepEqual(rows.map(r=>[r.participant,r.external_score,r.external_time]),[['001',0,41],['002',6,null]]);
 assert.ok(rows.every(r=>!('observation_id' in r)));
 assert.ok(isStudy(study));
});
test('setup task scores stay on the same task when media arrives, later attempts are separate',async()=>{
 const {study}=projectWithMeasures(await setupCSV('participant_id,condition,task,score\nA,Blue,Freestyle,8'),'participant_id');
 const id=study.observations[0].id;
 const b=mixedBatch();b.sequences=parseSequences('A,F,C,T\nB,T,C,F',b);
 const withMedia=commitBatch(study,b);
 assert.equal(withMedia.observations.length,6);
 assert.equal(withMedia.sessions.length,6);
 assert.equal(withMedia.observations.find(o=>o.id===id)?.end,6);
 assert.equal(withMedia.datasets[0].rows[0].observation_id,id);
 assert.equal(study.observations[0].end,0);
 assert.equal(commitBatch(withMedia,{...b,sources:b.sources.map(f=>({...f,id:f.id+'-again'}))}).observations.length,12);
});
test('setup rejects ambiguous joins and nonnumeric tables',async()=>{
 for(const text of ['participant_id,score\nA,5\nA,6','participant_id,task,time\nA,T,1\nA,T,2','participant_id,score\nA,missing','participant_id,score\n,5']){
   const data=await setupCSV(text);
   assert.throws(()=>projectWithMeasures(data,'participant_id'));
 }
});

import {arrangeCoding,codingRows,selectedSides,timelineSections,type Arrangement} from '../prototype/streamArrangement';
test('participant choices retain filtered-out groups and allow a third interpretation',()=>{
 const s=threeReadings(),[id,ms]=[...relations(s)][0];
 const tasks=new Set([ms[0].clip.observationId]);
 const people=codingRows(s,tasks,'Main',new Set([ms[0].code.id]));
 assert.equal(people.length,1);
 const draft:Arrangement={order:[],readings:[['hidden','unrelated']],swappedTasks:[]};
 const next=arrangeCoding(people,draft,new Map([[id,2]]));
 assert.deepEqual(next.readings,[...draft.readings,[id,ms[2].tag.id]]);
 assert.equal(selectedSides(people,next).get(id),2);
 assert.deepEqual(arrangeCoding(people,next,new Map([[id,0]])),draft);
 assert.deepEqual(arrangeCoding(people,next,new Map([[id,9]])),next);
 assert.equal(codingRows(s,new Set(),'Main',new Set([ms[0].code.id])).length,0);
});
test('select one reviewed track per task without modifying either stored stream or adding missing coder marks',()=>{
 const s=createSample('tasks');
 const tasks=s.observations.slice(0,3).map((o,i)=>{
   const marks=taskMarks(s,o.id,'Main');
   return {observationId:o.id,at:'now',reviewed:i!==2,fill:false,marks:[marks,marks.slice(1)] as [typeof marks,typeof marks]};
 });
 assert.ok(tasks.every(t=>t.marks[0].length>0));
 const pair:import('../prototype/model').StreamPair={id:'tracks',stream:'Main',kind:'coders',labels:['A','B'],tasks};
 const track=versionOptions({...s,streamPairs:[pair]}).find(v=>v.key==='tracks:0')!;
 const people=codingRows(s,new Set(s.observations.map(t=>t.id)),'Main',new Set(),track);
 assert.equal(people.flatMap(p=>p.items).length,2);
 const draft:Arrangement={order:[],readings:[],swappedTasks:[]};
 const next=arrangeCoding(people,draft,new Map([[tasks[1].observationId,1]]),track);
 const mixed=versionStudy(s,pair,0,new Set(next.swappedTasks));
 assert.deepEqual(mixed.assignments,[...tasks[0].marks[0],...tasks[1].marks[1],...tasks[2].marks[0]].map(m=>m.tag));
 assert.equal(selectedSides(people,next,track).get(tasks[1].observationId),1);
 assert.equal(taskMarks(mixed,s.observations[3].id,'Main').length,0);
 assert.deepEqual(versionStudy(s,pair,0).assignments,tasks.flatMap(t=>t.marks[0].map(m=>m.tag)));
});
test('manual timeline order is stable within participants and within comparison groups',()=>{
 const study=createSample('tasks');
 const rows=[{participant:'P01',task:'a'},{participant:'P02',task:'a'},{participant:'P01',task:'b'},{participant:'P02',task:'b'}];
 const order=['P02','P01'];
 assert.deepEqual(timelineSections(rows,'overall',study,order)[0].rows,[rows[1],rows[3],rows[0],rows[2]]);
 assert.deepEqual(timelineSections(rows,'participant',study,order).map(g=>g.key),order);
 assert.ok(timelineSections(rows,'task',study,order).every(g=>g.rows[0].participant==='P02'));
});

test('tasks outside a saved pair count each current clip choice once',()=>{
 const study=threeReadings(),[,members]=[...relations(study)][0];
 const other=study.observations.find(o=>o.id!==members[0].clip.observationId)!;
 const pair:import('../prototype/model').StreamPair={id:'pair',stream:'Main',labels:['A','B'],tasks:[
   {observationId:other.id,at:'now',reviewed:true,fill:false,marks:[[],[]]}
 ]};
 const result=versionStudy(study,pair,0);
 assert.deepEqual(result.assignments.filter(a=>members.some(m=>m.tag.id===a.id)),[members[0].tag]);
});

import {pairedStreams,pairedMetrics,comparisonRecords} from '../prototype/pairedStreams';
test('compare clip readings as two streams of the same task, keeping independent marks and the chosen third reading',()=>{
 const s=threeReadings(),[id,ms]=[...relations(s)][0],original=structuredClone(s);
 const rows=s.observations.map(t=>({observation_id:t.id})),scope=new Set(s.codes.map(c=>c.id));
 const people=codingRows(s,new Set(rows.map(r=>r.observation_id)),'Main',scope);
 const pair=pairedStreams(s,people,rows,'Main',scope,[[id,ms[2].tag.id]]);
 assert.equal(pair.rows.length,1);
 const [a,b]=pair.pairs.get(ms[0].clip.observationId)!.lanes;
 assert.deepEqual(a.marks.filter(m=>m.tag.relation?.id===id).map(m=>m.tag.id),[ms[0].tag.id]);
 assert.deepEqual(b.marks.filter(m=>m.tag.relation?.id===id).map(m=>m.tag.id),[ms[2].tag.id]);
 assert.ok(a.marks.length>1);
 assert.deepEqual(a.marks.filter(m=>!m.tag.relation),b.marks.filter(m=>!m.tag.relation));
 assert.deepEqual(pairedMetrics([...pair.pairs.values()],pair.codes,'Overview')[0].values,[a.marks.length,b.marks.length]);
 assert.deepEqual(s,original);
});
test('one selected code retains alternative marks and point events when the primary has a different code',()=>{
 const s=threeReadings(),[,ms]=[...relations(s)][0],id=ms[0].clip.observationId;
 const scope=new Set([ms[1].tag.codeId]);
 const people=codingRows(s,new Set([id]),'Main',scope);
 const pair=pairedStreams(s,people,[{observation_id:id}],'Main',scope,[]);
 const [a,b]=pair.pairs.get(id)!.lanes;
 assert.equal(b.marks.length,a.marks.length+1);
 const third=pairedStreams(s,people,[{observation_id:id}],'Main',new Set([ms[2].tag.codeId]),[[ms[0].tag.relation!.id,ms[2].tag.id]]);
 const items=[...third.pairs.values()];
 assert.equal(items[0].lanes[1].marks.length,items[0].lanes[0].marks.length+1);
 assert.equal(items[0].lanes[1].seconds,items[0].lanes[0].seconds);
 assert.equal(pairedStreams(s,people,[],'Main',scope,[]).pairs.size,0);
});
test('saved paired timelines keep reviewed zeros, ignore unmatched tasks and never transition between tasks or streams',()=>{
 const s=createSample('tasks'),obs=s.observations;
 const example=taskMarks(s,obs[0].id,'Main')[0];
 const mark=(codeId:string,start:number,end:number,task=obs[0])=>{
   const id=task.id+codeId+start;
   return {tag:{...example.tag,codeId,id,evidenceId:id},clip:{...example.clip,id,observationId:task.id,start:task.start+start,end:task.start+end}};
 };
 const first=[mark('explore',1,7),mark('explore',3,8),mark('reflect',6,10)];
 const second=[mark('reflect',2,6,obs[1])];
 const pair:import('../prototype/model').StreamPair={id:'two',labels:['Alex','Bea'],stream:'Main',kind:'coders',tasks:[
   {observationId:obs[0].id,reviewed:true,at:'now',fill:false,marks:[first,[]]},
   {observationId:obs[1].id,reviewed:true,at:'now',fill:false,marks:[second,second]},
   {observationId:obs[2].id,reviewed:false,at:'now',fill:false,marks:[[],[]]}
 ]};
 const track=versionOptions({...s,streamPairs:[pair]}).find(t=>t.key==='two:0')!;
 const scope=new Set(['explore','reflect']),people=codingRows(s,new Set(obs.map(o=>o.id)),'Main',scope,track);
 const data=pairedStreams(s,people,obs.map(o=>({observation_id:o.id})),'Main',scope,[],track);
 const tasks=[...data.pairs.values()];
 assert.equal(data.rows.length,2);
 assert.deepEqual(tasks[0].lanes.map(l=>l.seconds),[9,0]);
 assert.deepEqual(pairedMetrics(tasks,data.codes,'Duration').map(m=>m.values),[[7,0],[8,4]]);
 assert.deepEqual(pairedMetrics(tasks,data.codes,'Transitions').map(m=>m.values),[[1,0],[1,0]]);
 assert.deepEqual(pairedMetrics(tasks,data.codes,'Probability').map(m=>m.values),[[50,null],[50,null]]);
 assert.deepEqual(pairedMetrics(tasks,data.codes,'Overview').map(m=>m.values).slice(0,2),[[4,1],[13,4]]);
 assert.deepEqual(pairedMetrics([tasks[0]],data.codes,'Share').map(m=>m.values[1]),[null,null]);
 assert.deepEqual(pairedMetrics([tasks[0]],data.codes,'Count').map(m=>m.values),[[2,0],[1,0]]);
 const records=comparisonRecords(s,data,['Duration','Share']);
 assert.equal(records.length,8);
 assert.equal(records[0].first_stream,'Alex');
 assert.equal(records[0].second_stream,'Bea');
 assert.equal(records[0].difference,-7);
 assert.equal(records[2].difference,null);
 assert.equal(records[2].difference_unit,'pp');
});

import {cooccurrences,phases,featureTable,profiles,hierarchyTree,cutTree,groupAverages} from '../prototype/exploration';
test('parent variables in pattern analysis agree with summary counts and union coverage including child codes',()=>{
 const s=createSample('tasks');
 s.assignments.push({...s.assignments[0],id:'another-child-label',codeId:'reflect'});
 const parent=s.codes.find(c=>c.id==='strategy')!;
 const rows=observationRows(s,{...filters,preview:true},parent.id,'performance');
 for(const behavior of ['Count','Duration','Presence'] as const){
  const table=featureTable(s,rows,[parent],behavior),key=table.fields[0].id;
  for(const [i,r] of table.records.entries())assert.equal(r[key],behavior==='Count'?rows[i].mark_count:behavior==='Duration'?rows[i].duration_seconds:1);
  assert.deepEqual(table.fields[0].codes,['strategy','explore','reflect']);
 }
});
test('all-task cohorts keep the same participant-condition subset across analyses without using repeat attempts as missing tasks',()=>{
 const rows=[
  {participant:'a',condition:'one',task:'cvd',observation_id:'a-cvd'},
  {participant:'a',condition:'one',task:'theme',observation_id:'a-theme'},
  {participant:'a',condition:'one',task:'theme',observation_id:'a-theme-2'},
  {participant:'b',condition:'one',task:'theme',observation_id:'b-theme'},
  {participant:'b',condition:'one',task:'theme',observation_id:'b-theme-2'},
  {participant:'b',condition:'two',task:'cvd',observation_id:'b-cvd-2'},
 ];
 assert.equal(selectedRuns(rows,[],['cvd','theme']).length,6);
 assert.deepEqual(selectedRuns(rows,[],['cvd','theme'],[],true).map(r=>r.observation_id),['a-cvd','a-theme','a-theme-2']);
 assert.deepEqual(selectedRuns(rows,['b'],['cvd','theme'],[],true),[]);
 assert.equal(selectedRuns(rows,[],[],[],true).length,6);
 assert.equal(selectedRuns(rows,[],['theme'],[],true).length,4);
 assert.equal(selectedRuns(rows,[],['cvd','theme','missing'],[],true).length,0);
});
test('clustering is invariant to very small and very large units and rejects nonfinite or ragged profiles',()=>{
 const data=[[1,7],[2,3],[6,9],[9,1]];
 const tree=hierarchyTree(data)!;
 for(const factor of [1e-200,1e-14,1e150]){
  const scaled=hierarchyTree(data.map(row=>row.map(v=>v*factor)))!;
  assert.ok(scaled);
  assert.deepEqual(cutTree(scaled.root,2).map(g=>g.leaves),cutTree(tree.root,2).map(g=>g.leaves));
  assert.ok(Math.abs(scaled.root.height-tree.root.height)<1e-10);
 }
 assert.equal(hierarchyTree([[1],[NaN]]),null);
 assert.equal(hierarchyTree([[1],[2,3]]),null);
 assert.equal(hierarchyTree([[1e-100],[1e-100]]),null);
});
function explorationFixture(){
 const s=createSample('tasks');
 const [a,b]=s.observations;
 a.start=10;a.end=20;b.start=20;b.end=40;
 const seed=entries(s)[0];
 const codes=['a','b','c'].map(id=>({...seed.code,id,label:id,book:'Main',kind:'interval' as const}));
 function mark(id:string,i:number,start:number,end?:number,task=a){
   return {clip:{...seed.clip,id,start,end,observationId:task.id},code:codes[i],tag:{...seed.tag,id:'tag'+id,evidenceId:id,codeId:codes[i].id}};
 }
 const marks=[mark('1',0,10,14),mark('2',0,12,16),mark('3',1,16,18),mark('4',2,15,16),mark('5',0,30,40,b)];
 const study={...s,observations:[a,b],codes,evidence:marks.map(m=>m.clip),assignments:marks.map(m=>m.tag)};
 const rows=[a,b].map(t=>({participant:t.participantId,observation_id:t.id}));
 return {study,codes,marks,mark,rows};
}
test('co-occurrence respects task boundaries, point instants, gaps, repeated coding and distinct source clips',()=>{
 const {marks,codes,mark}=explorationFixture();
 const list=[...marks,marks[0],mark('6',1,12),mark('7',1,19)];
 const pairs=cooccurrences(list,codes,codes,'Overlap',5);
 assert.equal(pairs('a','a').size,0);
 assert.equal(pairs('a','b').size,1);
 assert.deepEqual([...pairs('a','b').values()][0].map(m=>m.clip.id),['1','2','6']);
 assert.equal(pairs('b','c').size,0);
 assert.equal(cooccurrences(marks,codes,codes,'Within',0)('b','c').size,1);
 assert.equal(cooccurrences(list,[codes[0]],[codes[1]],'Same task',0)('a','b').size,1);
 assert.equal(cooccurrences([mark('x',0,10),mark('y',1,11)],codes,codes,'Within',.99)('a','b').size,0);
});
test('normalized phases use the whole task, split intervals at boundaries and average zeros',()=>{
 const {study,marks,codes,rows}=explorationFixture();
 const coverage=phases(study,rows,[...marks,marks[0]],codes,2,true);
 assert.deepEqual(coverage.get('a')!.map(x=>x.value),[50,60]);
 assert.deepEqual(coverage.get('b')!.map(x=>x.value),[0,20]);
 const starts=phases(study,rows,marks,codes,2,false);
 assert.deepEqual(starts.get('a')!.map(x=>x.value),[1,.5]);
 assert.deepEqual(starts.get('c')!.map(x=>x.items.length),[0,1]);
});
test('profiles distinguish count, union seconds, presence per task, and transitions before code filtering',()=>{
 const {study,rows,codes}=explorationFixture();
 const value=(metric:'Duration'|'Count'|'Presence')=>{
   const {fields,records}=featureTable(study,rows,codes,metric);
   return records.map(r=>r[fields[0].id]);
 };
 assert.deepEqual(value('Count'),[2,1]);
 assert.deepEqual(value('Duration'),[6,10]);
 assert.deepEqual(value('Presence'),[1,1]);
 const transitions=featureTable(study,rows,codes.slice(0,2),'Transitions',study);
 assert.deepEqual(transitions.fields.map(f=>f.label),['a → a']);
 const {fields,records}=featureTable(study,rows,codes,'Presence');
 const transposed=profiles(study,records,fields,true,true);
 assert.deepEqual(transposed.samples.map(s=>s.values),[[1,1],[1,0],[1,0]]);
 assert.equal(transposed.samples[1].rows.length,1);
});
test('participant profiles and joint means use matched rows, keep zeros and weight each person equally',()=>{
 const {study}=explorationFixture();
 const rows=[{participant:'p',x:0,y:5},{participant:'p',x:4,y:7},{participant:'q',x:10,y:0},{participant:'r',x:3,y:null}];
 const {samples,missing}=profiles(study,rows,['x','y'].map(id=>({id,label:id,codes:[]})),false);
 assert.equal(missing,1);
 assert.deepEqual(samples.map(p=>p.values),[[2,6],[10,0]]);
 assert.deepEqual(groupAverages(samples,'x'),{n:2,value:6});
 assert.deepEqual(groupAverages(samples,'z'),{n:0,value:null});
 assert.equal(correlation(rows,'x','y').n,2);
});
test('hierarchy is invariant to units, separates nearest profiles, preserves leaf order and handles sparse samples',()=>{
 for(const scale of [1,1000]){
  const tree=hierarchyTree([[0,1],[10,scale+1],[1,1],[11,scale+1]])!;
  assert.deepEqual(cutTree(tree.root,2).map(g=>g.leaves),[[0,2],[1,3]]);
  assert.deepEqual(cutTree(tree.root,3).flatMap(g=>g.leaves),tree.root.leaves);
  assert.equal(cutTree(tree.root,100).length,4);
  assert.ok(tree.root.height>tree.root.children![0].height);
 }
 assert.equal(hierarchyTree([[1],[1]]),null);
 assert.equal(hierarchyTree([[0]]),null);
 assert.equal(hierarchyTree([]),null);
});
test('mixed measures keep joins by task, with separately selectable counts, durations and directed edges',()=>{
 const {study,rows,codes}=explorationFixture();
 const {fields,records}=featureTable(study,rows.map((r,i)=>({...r,external_score:i?null:0})),codes,'Combined');
 const values=(label:string)=>records.map(r=>r[fields.find(f=>f.label===label)!.id]);
 assert.deepEqual(values('a (count)'),[2,1]);
 assert.deepEqual(values('a (s)'),[6,10]);
 assert.deepEqual(values('a → c'),[1,0]);
 assert.deepEqual(records.map(r=>r.external_score),[0,null]);
 assert.equal(new Set(fields.map(f=>f.id)).size,fields.length);
});

import {clusterRows,clusterMembers,clusterOptions,validClusterSets,outsideCluster,type ClusterSet} from '../prototype/clusterGroups';
function groupingFixture(){
 const study=createSample('tasks');
 const [a,b,c]=study.participants.map(p=>p.id);
 const set:ClusterSet={id:'cluster_example',name:'Strategies',created:'2026-12-29',variables:['Explore','score'],source:'Behavior · Count',
   groups:[{name:'Early',ids:[b]},{name:'Late',ids:[a]}]};
 study.clusterSets=[set];
 return {study,set,a,b,c};
}
test('cluster sets round trip as disjoint participant IDs without replacing experimental groups',()=>{
 const {study,set,a,b}=groupingFixture();
 assert.ok(isStudy(JSON.parse(JSON.stringify(study))));
 assert.match(clusterOptions(study)[0].hint,/Explore, score/);
 const people=new Set(study.participants.map(p=>p.id));
 for(const bad of [{...set,id:'group'},{...set,variables:[]},{...set,groups:[...set.groups,{name:'Other',ids:[a]}]},
   {...set,groups:[{name:outsideCluster,ids:[a]}]},{...set,groups:[{name:'A',ids:[a]},{name:'a',ids:[b]}]},
   {...set,groups:[{name:'Unknown',ids:['no_such_person']}]}]){
    assert.equal(validClusterSets([bad],people),false);
    assert.equal(isStudy({...study,clusterSets:[bad]}),false);
 }
 assert.equal(validClusterSets([set,{...set,id:'cluster_other'}],people),false);
 const next=participantRemoval(study,a).next;
 assert.deepEqual(next.clusterSets?.[0].groups,[set.groups[0]]);
 assert.equal(clusterMembers(set).get(a),'Late');
 assert.ok(isStudy(next));
});
test('timeline, statistics, code summary and outcomes retain the same filtered cluster members',()=>{
 const {study,set,a,b,c}=groupingFixture();
 const base=observationRows(study,filters,'all','');
 const members=clusterMembers(set);
 const rows=clusterRows(base,set);
 assert.equal(clusterRows(base),base);
 assert.ok(base.every(r=>!(set.id in r)));
 assert.equal(rows.length,base.length);
 for(const row of rows){
   assert.equal(row.group,base.find(r=>r.observation_id===row.observation_id)?.group);
   assert.equal(row[set.id],row.participant===a?'Late':row.participant===b?'Early':outsideCluster);
 }
 const selected=rows.filter(r=>r.participant!==c);
 const matrix=matrixRows(study,study.observations.filter(t=>t.participantId!==c),o=>members.get(o.participantId)??outsideCluster);
 const split=strata(selected,set.id);
 for(const group of timelineSections(selected,set.id,study,[a,b])){
   assert.deepEqual(group.rows,split.get(group.label));
   assert.equal(group.rows.length,matrix.sections.find(s=>s.name===group.label)?.count);
   assert.ok(group.rows.every(r=>summaryLabels(r,set.id)[0]===group.label));
 }
 assert.deepEqual([...split.keys()],['Early','Late']);
 assert.equal(rows.at(-1)?.[set.id],outsideCluster);
});
test('choosing clustering variables excludes unselected codes and treats missing differently from zero',()=>{
 const {study,codes,rows}=explorationFixture();
 const input=rows.map((r,i)=>({...r,participant:'P'+i,external_score:i?null:0,unused:null}));
 const {fields,records}=featureTable(study,input,[codes[0]],'Count');
 const score={id:'external_score',label:'Score',codes:[]};
 assert.deepEqual(fields.map(f=>f.label),['a']);
 assert.deepEqual(profiles(study,records,fields,false).samples.map(s=>s.values),[[2],[1]]);
 assert.deepEqual(profiles(study,records,[...fields,score],false).samples.map(s=>s.values),[[2,0]]);
 const numeric=featureTable(study,input,[],'Transitions');
 assert.equal(numeric.fields.length,0);
 assert.deepEqual(profiles(study,numeric.records,[score],false).samples.map(s=>s.values),[[0]]);
});

import {IDBFactory} from 'fake-indexeddb';
import {STORAGE,readLibrary,commitLibrary,readVersion,readRecovery,changed as tabChanged} from '../prototype/libraryStorage';
import {prepareSave,loadLibrary,parseStored,projectBackup,keepRevisions,type Decision} from '../prototype/projectHistory';
import {uploadVersion,readDriveBackup,acceptReviewedSheet,listBackups,readDriveRevision,listRevisions,DriveConflict,type DriveFile} from '../prototype/driveBackup';

test('history upgrades the original library once, respects project IDs and refuses unknown versions',()=>{
 const a=createSample('tasks'),b=newStudy('Other');
 const original=JSON.stringify({projects:[a,b],active:a.id});
 const first=prepareSave(original,loadLibrary(original),'browser');
 assert.equal(first.journals.length,2);
 for(const [i,p] of [a,b].entries()){
   const rev=first.journals[i].entries.at(-1)!;
   assert.equal(rev.kind,'baseline');
   assert.deepEqual(JSON.parse(first.additions.get(rev.id)!),JSON.parse(JSON.stringify(p)));
 }
 const second=prepareSave(first.json,loadLibrary(first.json),'browser');
 assert.equal(second.json,first.json);
 assert.equal(second.additions.size,0);
 const switched=prepareSave(second.json,{...loadLibrary(second.json),active:b.id},'browser');
 assert.equal(switched.additions.size,0);
 assert.throws(()=>loadLibrary(''));
 assert.throws(()=>loadLibrary(JSON.stringify({active:a.id,projects:[a,a]})));
 assert.throws(()=>loadLibrary(JSON.stringify({...parseStored(first.json),storageVersion:2})));
 assert.throws(()=>loadLibrary(JSON.stringify({...parseStored(first.json),appVersion:'99.0.0'})));
 assert.throws(()=>loadLibrary(JSON.stringify({...parseStored(first.json),journals:[]})));
 assert.throws(()=>prepareSave(first.json,{active:a.id,projects:[a]},'browser'));
 assert.throws(()=>loadLibrary(JSON.stringify({active:a.id,projects:[{...a,schemaVersion:99}]})));
});
test('local revisions track import, AI decision and restore provenance without losing future edits',()=>{
 const p=newStudy('Review'),lib={active:p.id,projects:[p]};
 const initial=prepareSave(null,lib,'local-1'),first=initial.journals[0].entries[0];
 const review:Decision={at:new Date().toISOString(),operation:'transcribe-v1',recordingId:'R',interaction:'request',decision:'declined',model:'demo'};
 const ai=prepareSave(initial.json,{...lib,projects:[{...p,aiReviews:[review]}]},'local-2');
 const aiRev=ai.journals[0].entries[0];
 assert.equal(aiRev.parent,first.id);
 assert.equal(aiRev.actor.id,'local-2');
 assert.equal(aiRev.kind,'ai-review');
 assert.deepEqual(aiRev.decision,review);
 const restored=prepareSave(ai.json,{...lib,intent:{kind:'restore',from:first.id}},'local-2');
 assert.equal(restored.journals[0].entries[0].from,first.id);
 assert.equal(restored.journals[0].entries[0].parent,aiRev.id);
 assert.equal(restored.journals[0].entries.length,3);
 const replaced=prepareSave(restored.json,{...lib,intent:{kind:'import',from:'elsewhere'}},'local-1');
 assert.equal(replaced.journals[0].entries[0].kind,'import');
 assert.equal(replaced.journals[0].entries[0].from,'elsewhere');
 assert.equal(isStudy({...p,aiReviews:[{...review,decision:'anything'}]}),false);
});
test('the history window keeps recent edits, daily anchors, named saves and upgrade snapshots',()=>{
 const p=newStudy('History');
 const seed=prepareSave(null,{active:p.id,projects:[p]},'browser').journals[0].entries[0];
 const list=Array.from({length:100},(_,i)=>({...seed,id:'rev_'+i,at:new Date(Date.UTC(2026,11,29-Math.floor(i/10))).toISOString(),
   kind:i===99?'baseline' as const:i===91?'checkpoint' as const:'edit' as const}));
 const result=keepRevisions(list);
 assert.deepEqual(result.slice(0,30),list.slice(0,30));
 assert.ok([30,40,50,60,91,99].every(i=>result.includes(list[i])));
 assert.ok(!result.includes(list[89]));
});
test('old inline and IndexedDB libraries survive quota failure, stale writers and a broken pointer',async()=>{
 const db=new IDBFactory(),memory=new Map<string,string>();
 let full=false;
 const original=Object.getOwnPropertyDescriptors(globalThis);
 Object.defineProperty(globalThis,'indexedDB',{configurable:true,value:db});
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
   getItem:(key:string)=>memory.get(key)??null,
   setItem:(key:string,v:string)=>{if(full)throw new DOMException('full','QuotaExceededError');memory.set(key,v)}
 }});
 try{
   const a=createSample('tasks'),b=newStudy('Second project');
   a.subtitle='A'.repeat(70000); // Exercise compression and decompression on a legacy project.
   const raw=JSON.stringify({active:a.id,projects:[a,b]});
   memory.set(STORAGE,raw);
   const old=await readLibrary();
   full=true;
   await assert.rejects(commitLibrary(old,loadLibrary(raw)),/full/);
   assert.equal((await readLibrary()).json,raw);
   full=false;
   // The last release stored a pointer to a plain JSON library in this same store.
   await new Promise<void>((resolve,reject)=>{
     const open=db.open('qualivision_general_snapshots',1);
     open.onerror=()=>reject(open.error);
     open.onsuccess=()=>{
       const tx=open.result.transaction('snapshots','readwrite');
       tx.objectStore('snapshots').put(raw,'qv-idb:legacy');
       tx.oncomplete=()=>{open.result.close();resolve()};
       tx.onabort=()=>reject(tx.error);
     };
   });
   memory.set(STORAGE,'qv-idb:legacy');
   const legacy=await readLibrary();
   assert.equal(legacy.json,raw);
   const migrated=await commitLibrary(legacy,loadLibrary(raw));
   assert.ok(migrated.token?.startsWith('qv-idb:'));
   assert.equal(await readRecovery(),raw);
   const copy=await readVersion(migrated.journals[0].entries.at(-1)!);
   assert.deepEqual(JSON.parse(copy.json),JSON.parse(JSON.stringify(a)));
   await assert.rejects(commitLibrary(old,loadLibrary(raw)),new RegExp(tabChanged));
   const base=await readLibrary(),next=loadLibrary(base.json);
   next.projects[0].title='A change';
   const writes=await Promise.allSettled([commitLibrary(base,next),commitLibrary(base,{...next,intent:{kind:'checkpoint',label:'Other tab'}})]);
   assert.equal(writes.filter(w=>w.status==='fulfilled').length,1);
   const current=await readLibrary();
   assert.equal(loadLibrary(current.json).projects[0].title,'A change');
   assert.equal(loadLibrary(current.json).projects[1].title,b.title);
   full=true;
   await assert.rejects(commitLibrary(current,{...next,intent:{kind:'restore',from:'old'}}),/full/);
   assert.deepEqual(await readLibrary(),current);
   memory.set(STORAGE,'qv-idb:missing');
   await assert.rejects(readLibrary(),/Cannot read/);
   assert.equal(loadLibrary((await readRecovery())!).projects[0].title,'A change');
 }finally{
   for(const k of ['indexedDB','localStorage'])if(original[k])Object.defineProperty(globalThis,k,original[k]);else Reflect.deleteProperty(globalThis,k);
 }
});
test('Drive revision browsing is read-only, paginated, newest first, and only pins by explicit request',async()=>{
 const p=newStudy('Previous copy');
 const revision=prepareSave(null,{active:p.id,projects:[p]},'browser').journals[0].entries[0];
 const session={token:'test',account:'test',expires:Date.now()+100000};
 const file={id:'qv',name:'File',modifiedTime:'2026-12-29',headRevisionId:'head',appProperties:{qvVersion:'1'}};
 const saved=globalThis.fetch,requests:string[]=[];
 let pinAllowed=true;
 globalThis.fetch=async(input,init)=>{
   const url=new URL(String(input));
   requests.push((init?.method??'GET')+' '+url.pathname);
   if(url.pathname.endsWith('/revisions'))return Response.json(url.searchParams.get('pageToken')==='more'
     ?{revisions:[{id:'b',modifiedTime:'2026-12-26',keepForever:true},{id:'head',modifiedTime:file.modifiedTime}]}
     :{nextPageToken:'more',revisions:[{id:'a',modifiedTime:'2026-12-25',keepForever:false}]});
   if(init?.method==='PATCH'){
     assert.deepEqual(JSON.parse(String(init.body)),{keepForever:true});
     return Response.json({id:'a',keepForever:pinAllowed});
   }
   assert.equal(url.searchParams.get('alt'),'media');
   return Response.json({format:'qualivision-backup-v1',revision,project:p});
 };
 try{
   const rows=await listRevisions(session,file);
   assert.deepEqual(rows.map(row=>row.id),['b','a']);
   await assert.rejects(readDriveRevision(session,file,rows[1]),/Confirm/);
   assert.equal(requests.length,2);
   assert.equal((await readDriveRevision(session,file,rows[0])).study.title,p.title);
   assert.ok(requests.every(r=>r.startsWith('GET')));
   pinAllowed=false;await assert.rejects(readDriveRevision(session,file,rows[1],true),/could not keep/);
   assert.equal(requests.length,4);
   pinAllowed=true;
   assert.equal((await readDriveRevision(session,file,rows[1],true)).from,revision.id);
   assert.deepEqual(requests.slice(-2),['PATCH /drive/v3/files/qv/revisions/a','GET /drive/v3/files/qv/revisions/a']);
   await assert.rejects(readDriveRevision(session,{...file,appProperties:{qvVersion:'1',qvProject:'another'}},rows[0]),/another project/);
   await assert.rejects(readDriveRevision(session,file,{...rows[1],id:'../bad'},true),/Invalid Drive ID/);
 }finally{globalThis.fetch=saved}
});

import {readTables,writeTables,tableProject,projectTables,type Workbook} from '../prototype/projectSheets';
import JSZip from 'jszip';
import {backupInventory,localArchive,readLocalArchive} from '../prototype/projectArchive';
test('portable local backup restores project and all original bytes without Google or image outcomes',async()=>{
 const study=createSample('tasks');study.id='archive-test';
 study.sessions[0].recordings[0].fileKey='video-key';
 study.materials=[{id:'script',participantId:'P01',kind:'text',role:'reference',label:'answer.txt',path:'notes/answer.txt',src:'',fileKey:'text-key',text:'A text outcome, with no image.'}];
 study.observations[0].outcome={colors:[],note:'No image required',materialId:'script',evidenceIds:[]};
 const data=new Map([['video-key',new Blob(['test original video bytes'],{type:'video/mp4'})],['text-key',new Blob(['original script'],{type:'text/plain'})]]);
 const unchanged=JSON.stringify(study);
 const archive=await localArchive(study,async key=>data.get(key));
 const restored=await readLocalArchive(archive);
 assert.deepEqual(restored.study,projectBackup(study).study);
 assert.equal(restored.files.length,2);
 for(const file of restored.files){assert.equal(await file.file.text(),await data.get(file.key)!.text());assert.equal(file.file.type,data.get(file.key)!.type)}
 assert.equal(JSON.stringify(study),unchanged);
 assert.equal(backupInventory(study).length,2);
});
test('local backups refuse unavailable originals, corrupt manifests and incomplete archives before restoring files',async()=>{
 const study=createSample('tasks');study.sessions[0].recordings[0].fileKey='key';
 await assert.rejects(()=>localArchive(study,async()=>undefined),/Original unavailable/);
 const archive=await localArchive(study,async()=>new Blob(['bytes']));
 const zip=await JSZip.loadAsync(await archive.arrayBuffer());
 zip.remove('originals/00001.bin');
 const incomplete=await zip.generateAsync({type:'uint8array'});
 await assert.rejects(()=>readLocalArchive(new Blob([incomplete as BlobPart])),/missing/);
 const tampered=await JSZip.loadAsync(await archive.arrayBuffer());
 const manifest=JSON.parse(await tampered.file('manifest.json')!.async('string'));
 manifest.files[0].entry='../outside';tampered.file('manifest.json',JSON.stringify(manifest));
 const invalid=await tampered.generateAsync({type:'uint8array'});
 await assert.rejects(()=>readLocalArchive(new Blob([invalid as BlobPart])),/Invalid original/);
});
function applySheetBatch(book:Workbook,batch:{requests:unknown[]}){
  for(const req of batch.requests as any[]){
    if(req.addSheet)book.sheets.push({properties:req.addSheet.properties});
    if(req.updateSheetProperties){
      const props=req.updateSheetProperties.properties;
      book.sheets.find(s=>s.properties.sheetId===props.sheetId)!.properties=props;
    }
    if(req.updateCells){
      const grid=req.updateCells;
      const sheet=book.sheets.find(s=>s.properties.sheetId===grid.range.sheetId)!;
      sheet.data=[{rowData:grid.rows}];
    }
  }
}
const emptyBook=():Workbook=>({sheets:[{properties:{sheetId:0,title:'Sheet1',gridProperties:{rowCount:1000,columnCount:26}}}]});
test('native Sheets stores editable typed rows, linked task data and large text without formulas',()=>{
 const p=createSample('tasks');
 p.title='=Untrusted()';
 p.subtitle='🦊测'.repeat(36000);
 p.datasets=[{name:'Scores',grain:'participant',key:'participant_id',id:'d',importedAt:'2026-12-30',
   rows:[{participant_id:p.participants[0].id,score:0,code:'001',checked:false,missing:null,value:'@qv:abc'}]}];
 const rev=prepareSave(null,{active:p.id,projects:[p]},'browser').journals[0].entries[0];
 const tables=projectTables(p,rev);
 const book=emptyBook();
 const batch=writeTables(book,new Map(),tables,p.title);
 assert.ok(!JSON.stringify(batch).includes('formulaValue'));
 assert.ok(JSON.stringify(batch).includes('"stringValue":"=Untrusted()"'));
 applySheetBatch(book,batch);
 const decoded=readTables(book);
 assert.deepEqual(tableProject(decoded).study,projectBackup(JSON.parse(JSON.stringify(p))).study);
 assert.equal(decoded.get('Participants')!.length,p.participants.length+1);
 assert.equal(decoded.get('Coding')!.length,p.assignments.length+1);
 const measures=decoded.get('Measures')!;
 measures[1][measures[0].indexOf('score')]=95;
 assert.equal(tableProject(decoded).study.datasets[0].rows[0].score,95);
 const people=decoded.get('Participants')!;
 people[1][people[0].indexOf('name')]='Edited in Sheets';
 assert.equal(tableProject(decoded).study.participants[0].name,'Edited in Sheets');
 decoded.delete('Tasks');
 assert.throws(()=>tableProject(decoded));
 const first=book.sheets[0].data![0].rowData![1].values![0];
 first.userEnteredValue={formulaValue:'=1+2'};
 assert.throws(()=>readTables(book),/formulas/);
});
test('Sheets updates one native workbook, catches external changes and preserves offline data',async()=>{
 const savedIDB=globalThis.indexedDB;globalThis.indexedDB=new IDBFactory();
 const project=newStudy('Sheet example');
 const revision=prepareSave(null,{active:project.id,projects:[project]},'browser').journals[0].entries[0];
 const session={token:'fake-token',account:'test',expires:Date.now()+100000};
 const saved=globalThis.fetch,original=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 const memory=new Map<string,string>();
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
   getItem:(key:string)=>memory.get(key)??null,setItem:(key:string,value:string)=>memory.set(key,value)
 }});
 let calls=0,creates=0,writes=0,missing=false,quota=false;
 let file:DriveFile|undefined;
 const book=emptyBook();
 globalThis.fetch=async(input,init)=>{
   calls++;
   const url=new URL(String(input)),q=url.searchParams.get('q');
   assert.equal(new Headers(init?.headers).get('Authorization'),'Bearer fake-token');
   if(url.origin==='https://sheets.googleapis.com'){
     if(url.pathname==='/v4/spreadsheets/file')return Response.json(book);
     assert.equal(url.pathname,'/v4/spreadsheets/file:batchUpdate');
     if(quota)return new Response(null,{status:429});
     writes++;
     assert.equal(init?.method,'POST');
     assert.ok(!String(init.body).includes('fake-token'));
     applySheetBatch(book,JSON.parse(String(init.body)));
     return Response.json({spreadsheetId:'file'});
   }
   assert.equal(url.origin,'https://www.googleapis.com');
   if(q)return Response.json({files:file?[file]:[]});
   if(url.pathname==='/drive/v3/files/file')return missing?new Response(null,{status:404}):Response.json(file);
   assert.equal(init?.method,'POST');
   const data=JSON.parse(String(init.body));
   assert.equal(data.mimeType,'application/vnd.google-apps.spreadsheet');
   creates++;
   file={...data,id:'file',modifiedTime:'2026-12-30'};
   return Response.json(file);
 };
 try{
   const upload=(p=project,confirm?:DriveFile)=>uploadVersion(session,p,revision,new AbortController().signal,confirm);
   assert.equal(await upload(),'file');
   const renamed={...project,title:'Renamed'};
   await upload(renamed);
   assert.equal((await readDriveBackup(session,file!)).study.title,'Renamed');
   memory.clear();
   await upload(renamed);
   assert.equal(writes,2);
   const title=book.sheets[0].data![0].rowData![1].values![readTables(book).get('Project')![0].indexOf('title')];
   title.userEnteredValue={stringValue:'Sheet edit'};
   let conflict:DriveFile|undefined;
   await assert.rejects(upload(),e=>{if(!(e instanceof DriveConflict))return false;conflict=e.file;return true});
   assert.equal((await readDriveBackup(session,file!)).study.title,'Sheet edit');
   title.userEnteredValue={stringValue:'Another edit'};
   await assert.rejects(upload(project,conflict),DriveConflict);
   assert.equal(writes,2);
   await assert.rejects(upload(),e=>{if(!(e instanceof DriveConflict))return false;conflict=e.file;return true});
   await upload(project,conflict);
   assert.equal(writes,3);
   const attached={...project,participants:[{id:'p',name:'Person',group:'Group',tags:[]}],
     materials:[{id:'doc',participantId:'p',kind:'pdf' as const,role:'reference' as const,fileKey:'key',path:'P1/doc.pdf',label:'doc.pdf',src:''}]};
   const media={...originals(attached)[0],driveId:'pdf',link:driveLink('pdf'),bytes:100,revision:'r1'};
   await upload(attached);
   assert.deepEqual(tableProject(readTables(book)).originals,[]);
   await uploadVersion(session,attached,revision,new AbortController().signal,undefined,async prior=>{
     assert.deepEqual(prior,[]);return [media];
   });
   await upload({...attached,title:'Renamed'});
   assert.deepEqual(tableProject(readTables(book)).originals,[media]);
   const beforeMediaConflict=writes;
   await assert.rejects(uploadVersion(session,attached,revision,new AbortController().signal,undefined,async prior=>{
     const currentTitle=book.sheets[0].data![0].rowData![1].values![readTables(book).get('Project')![0].indexOf('title')];
     currentTitle.userEnteredValue={stringValue:'Concurrent edit'};
     return prior;
   }),DriveConflict);
   assert.equal(writes,beforeMediaConflict);
   await assert.rejects(upload(project),e=>{if(!(e instanceof DriveConflict))return false;conflict=e.file;return true});
   await upload(project,conflict);
   assert.deepEqual(tableProject(readTables(book)).originals,[]);
   quota=true;await assert.rejects(upload(renamed),/quota/);
   assert.equal(renamed.title,'Renamed');
   missing=true;await assert.rejects(upload(renamed),/unavailable/);
   assert.equal(creates,1);
   const before=calls;
   await assert.rejects(listBackups({...session,expires:1}),/Reconnect/);
   assert.equal(calls,before);
 }finally{
   globalThis.indexedDB=savedIDB;
   globalThis.fetch=saved;
   if(original)Object.defineProperty(globalThis,'localStorage',original);else Reflect.deleteProperty(globalThis,'localStorage');
 }
});
test('restoring a reviewed live sheet advances the baseline without permitting later external edits to be overwritten',async()=>{
 const savedIDB=globalThis.indexedDB;globalThis.indexedDB=new IDBFactory();
 const project=newStudy('Restore and continue');
 const revision=prepareSave(null,{active:project.id,projects:[project]},'browser').journals[0].entries[0];
 const session={token:'fake-token',account:'test',expires:Date.now()+100000};
 const savedFetch=globalThis.fetch,savedStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),memory=new Map<string,string>();
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>memory.set(k,v)}});
 const book=emptyBook();let file:DriveFile|undefined,writes=0;
 globalThis.fetch=async(input,init)=>{
  const url=new URL(String(input));
  if(url.origin==='https://sheets.googleapis.com'){
   if(url.pathname.endsWith(':batchUpdate')){writes++;applySheetBatch(book,JSON.parse(String(init?.body)));return Response.json({spreadsheetId:'file'})}
   return Response.json(book);
  }
  if(url.searchParams.has('q'))return Response.json({files:file?[file]:[]});
  if(init?.method==='POST')file={...JSON.parse(String(init.body)),id:'file',modifiedTime:'2026-12-29'};
  return Response.json(file);
 };
 const write=(p:Study)=>uploadVersion(session,p,revision,new AbortController().signal);
 const editTitle=(text:string)=>{const col=readTables(book).get('Project')![0].indexOf('title');book.sheets[0].data![0].rowData![1].values![col].userEnteredValue={stringValue:text}};
 try{
  await write(project);editTitle('Changed in Sheets');
  const before=[...memory];const reviewed=await readDriveBackup(session,file!);
  assert.deepEqual([...memory],before,'preview must not acknowledge or write the project');
  const next={...reviewed.study,subtitle:'Local change after restoring'};
  await assert.rejects(write(next),DriveConflict);
  await assert.rejects(()=>acceptReviewedSheet(session,reviewed.baseline!,'wrong-project'),/matching/);
  await acceptReviewedSheet(session,reviewed.baseline!,next.id);
  await write(next);assert.equal(writes,2);
  assert.equal(tableProject(readTables(book)).study.subtitle,next.subtitle);
  editTitle('A later external edit');await assert.rejects(write({...next,subtitle:'Another local edit'}),DriveConflict);
  assert.equal(writes,2);
 }finally{
   globalThis.indexedDB=savedIDB;
  globalThis.fetch=savedFetch;
  if(savedStorage)Object.defineProperty(globalThis,'localStorage',savedStorage);else Reflect.deleteProperty(globalThis,'localStorage');
 }
});
async function revisionExcel(tables:ReturnType<typeof projectTables>){
 const zip=new JSZip(),names:string[]=[],rels:string[]=[];
 const escape=(v:unknown)=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
 for(const [name,rows] of tables){
   const i=names.length+1;
   names.push('<sheet name="'+escape(name)+'" r:id="r'+i+'"/>');
   rels.push('<Relationship Id="r'+i+'" Target="worksheets/sheet'+i+'.xml"/>');
   const body=rows.map((row,r)=>'<row>'+row.map((v,c)=>{
     if(v===null)return '';
     const ref=String.fromCharCode(c+65)+(r+1);
     return typeof v==='number'?'<c r="'+ref+'"><v>'+v+'</v></c>':typeof v==='boolean'?'<c r="'+ref+'" t="b"><v>'+(v?1:0)+'</v></c>':'<c r="'+ref+'" t="inlineStr"><is><t>'+escape(v)+'</t></is></c>';
   }).join('')+'</row>').join('');
   zip.file('xl/worksheets/sheet'+i+'.xml','<worksheet><sheetData>'+body+'</sheetData></worksheet>');
 }
 zip.file('xl/workbook.xml','<workbook><sheets>'+names.join('')+'</sheets></workbook>');
 zip.file('xl/_rels/workbook.xml.rels','<Relationships>'+rels.join('')+'</Relationships>');
 return zip.generateAsync({type:'arraybuffer'});
}
test('Google historical workbooks ignore cleared managed-tab formatting but reject real undeclared content',async()=>{
 const {workbookRevision}=await import('../prototype/sheetRevision');
 const s=projectBackup(createSample('tasks')).study,revision=prepareSave(null,{active:s.id,projects:[s]},'test').journals[0].entries[0];
 const tables=projectTables(s,revision);assert.equal(tables.has('Alternative books'),false);
 tables.set('Alternative books',[[],[]]);const bytes=await revisionExcel(tables),zip=await JSZip.loadAsync(bytes);
 const index=[...tables.keys()].indexOf('Alternative books')+1;
 zip.file('xl/worksheets/sheet'+index+'.xml','<worksheet><sheetData><row r="1"><c r="A1" s="2"/></row><row r="2"><c r="H2" s="2"/></row></sheetData></worksheet>');
 assert.deepEqual((await workbookRevision(await zip.generateAsync({type:'arraybuffer'}))).study,JSON.parse(JSON.stringify(s)));
 tables.set('Alternative books',[['id'],['unexpected-content']]);await assert.rejects(workbookRevision(await revisionExcel(tables)),/Reserved sheet name/);
});
test('native Google Sheets history exports a selected revision, without pinning or sending credentials to the signed content host',async()=>{
 const p=newStudy('Earlier sheet');
 const revision=prepareSave(null,{active:p.id,projects:[p]},'browser').journals[0].entries[0];
 const bytes=await revisionExcel(projectTables(p,revision));
 const book=emptyBook();applySheetBatch(book,writeTables(book,new Map(),projectTables({...p,title:'Latest sheet'},revision),p.title));
 const saved=globalThis.fetch;
 let unsafe=false;
 globalThis.fetch=async(url,init)=>{
   if(String(url).startsWith('https://sheets.googleapis.com/'))return Response.json(book);
   if(String(url).includes('/files/file/download?')){
     assert.equal(new URL(String(url)).searchParams.get('revisionId'),'20');
     return Response.json({done:true,response:{downloadUri:unsafe?'https://invalid.example/':'https://test.googleusercontent.com/file'}});
   }
   assert.equal(String(url),'https://test.googleusercontent.com/file');
   assert.equal(new Headers(init?.headers).get('Authorization'),null);
   assert.equal(init?.redirect,'follow');assert.equal(init?.credentials,'omit');
   return new Response(bytes);
 };
 try{
   const key=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(p.id))).toString('hex');
   const read=()=>readDriveRevision({account:'test',expires:Date.now()+60000,token:'dummy'},
     {id:'file',name:'test',mimeType:'application/vnd.google-apps.spreadsheet',modifiedTime:'now',appProperties:{qvVersion:'1',qvProject:key}},
     {id:'20',modifiedTime:'earlier'});
   const preview=await read();assert.equal(preview.study.title,p.title);assert.equal(preview.historical?.revisionId,'20');assert.equal(preview.historical?.projectId,p.id);
   unsafe=true;await assert.rejects(read(),/address/);
 }finally{globalThis.fetch=saved}
});

test('Sheets round trip keeps both readings, coder tracks, full scripts and participant scores independent of analysis selection',()=>{
  const sample=projectBackup(createSample('tasks')).study,o=sample.observations[0];
  const original=taskMarks(sample,o.id,'Main');
  const alt=expandLegacy(chooseForClip(sample,original[0].tag.id,'reflect'));
  const marks=startVersions(original,false);
  marks[1]=writeVersionMark(alt,o.id,'Main',[],{codeId:'reflect',start:4,end:9,recordingIds:original[0].clip.recordingIds??[]});
  const {study}=savePair(alt,'Main',['Alex','Sam'],{marks,observationId:o.id,reviewed:true,fill:false,at:'2026-12-19'},undefined,false,'coders');
  const script='开场\r\n'+('🦊请说出你的想法。\n'.repeat(11000));
  study.materials=[...(study.materials??[]),{id:'script',participantId:o.participantId,sessionId:o.sessionId,label:'Script',path:'script.md',kind:'text',role:'reference',src:'',text:script}];
  study.datasets=[{name:'Scores',grain:'participant',key:'participant_id',id:'d',importedAt:'2026-12-30',
    rows:[{participant_id:o.participantId,score:0,seconds:123.456},{participant_id:study.participants[1].id,score:null,seconds:9}]}];
  const rev=prepareSave(null,{active:study.id,projects:[study]},'browser').journals[0].entries[0];
  const book=emptyBook();
  applySheetBatch(book,writeTables(book,new Map(),projectTables(study,rev),study.title));
  const restored=tableProject(readTables(book)).study;
  assert.deepEqual(restored.streamPairs,projectBackup(JSON.parse(JSON.stringify(study))).study.streamPairs);
  assert.deepEqual(restored.assignments,JSON.parse(JSON.stringify(study.assignments)));
  const [group,entries]=[...relations(restored)][0];
  assert.deepEqual(entries.map(e=>e.code.id),[original[0].tag.codeId,'reflect']);
  const chosen=resolveReadings(restored,[[group,entries[1].tag.id]]);
  assert.ok(chosen.assignments.some(a=>a.id===entries[1].tag.id));
  assert.ok(!chosen.assignments.some(a=>a.id===entries[0].tag.id));
  assert.equal(restored.materials?.find(m=>m.id==='script')?.text,script);
  assert.deepEqual(restored.datasets,projectBackup(study).study.datasets);
});

import {liveReference,sourcesAvailable,validRecipe,type ReportRecipe} from '../prototype/reportRecipe';
test('live report items keep the analysis settings across Sheets and JSON, without generated results',()=>{
  const study=projectBackup(createSample('tasks')).study;
  const recipe:ReportRecipe={version:1,figure:'frequency',taskNames:[],conditionNames:[],tags:[],clusterId:'',
    participantIds:[study.participants[0].id],settings:{mode:'Frequency',selectedCodeId:'explore',requestedBook:'Main',config:{duration:true}}};
  const snapshot={id:'a',created:'2026-12-29',title:'Duration',scope:'old coverage',note:'old results',image:'data:image/png;base64,AAAA',rows:[{n:123}],
    origins:{participants:['P01'],tasks:[],clips:['old-clip']},definition:'old definition'};
  const item=liveReference(snapshot,recipe);
  assert.deepEqual(item.rows,[]);
  for(const value of ['old coverage','old results','old-clip','old definition','base64'])assert.ok(!JSON.stringify(item).includes(value));
  assert.equal(study.analysisResults?.length??0,0);
  const draft=attachFinding(study,'','Duration comparison',item);
  const rev=prepareSave(null,{active:draft.id,projects:[draft]},'browser').journals[0].entries[0];
  const copy=tableProject(projectTables(draft,rev)).study;
  assert.deepEqual(copy.analysisResults?.[0].recipe,projectBackup(draft).study.analysisResults?.[0].recipe);
  const allTasksRecipe={...recipe,requireAllTasks:true};
  const withAllTasks=attachFinding(study,'','All-task cohort',liveReference(snapshot,allTasksRecipe));
  const savedAllTasks=projectBackup(withAllTasks).study.analysisResults?.[0].recipe;
  assert.equal(savedAllTasks?.requireAllTasks,true);
  assert.equal(validRecipe({...recipe,requireAllTasks:'AND'} as unknown as ReportRecipe),false);
  assert.deepEqual(copy.report,draft.report);
  assert.ok(sourcesAvailable(copy,recipe));
  assert.ok(!sourcesAvailable(copy,{...recipe,settings:{datasetId:'removed'}}));
  assert.ok(!sourcesAvailable(copy,{...recipe,settings:{readings:[['missing','alternative']]}}));
  assert.equal(participantRemoval(copy,recipe.participantIds[0]).next.report?.findings[0].items.length,0);
  assert.equal(validRecipe({...recipe,settings:{'pattern.unit':0}}),false);
  assert.equal(validRecipe({...recipe,settings:{'pattern.bins':1e9}}),false);
  assert.equal(projectBackup(attachFinding(study,'','Legacy',snapshot)).study.analysisResults?.[0].image,snapshot.image);
});
test('individual source scripts are stored as plain text, never auto-collected as text in folder scans',()=>{
  for(const name of ['script.R','demo.py','task.js','analysis.sql','task.ts','run.sh']){
    assert.equal(materialKind(name),'file');
    const kind=outcomeFileKind({name,size:128});
    assert.equal(kind,'text');
    assert.equal(suggestedRole(name,kind),'reference');
  }
  assert.throws(()=>outcomeFileKind({name:'script.py',size:3*1024*1024}),/2 MB/);
});

import {originals,driveLink,matchFolder} from '../prototype/originals';
import {uploadOriginals,downloadOriginals,uploadBlob} from '../prototype/driveOriginals';
import {readFile,storeMissingFile} from '../prototype/fileStore';

test('Originals uses paths by default, deduplicates reused recordings and validates optional Drive references',()=>{
  const s=projectBackup(createSample('tasks')).study;
  const rec=s.sessions[0].recordings[0];
  Object.assign(rec,{fileKey:'recording',path:'P1/movie.mp4',src:''});
  const common={participantId:s.participants[0].id,role:'reference' as const,src:''};
  s.materials=[
    {...common,id:'copy',kind:'video',fileKey:'recording',path:'P1/movie.mp4',label:'movie.mp4'},
    {...common,id:'pic',kind:'image',fileKey:'image',path:'P1/photo.png',label:'photo.png'},
    {...common,id:'doc',kind:'pdf',fileKey:'pdf',path:'P1/doc.pdf',label:'doc.pdf'},
    {...common,id:'text',kind:'text',fileKey:'script',path:'P1/notes.txt',label:'notes.txt',text:'interview'}
  ];
  const rev=prepareSave(null,{active:s.id,projects:[s]},'browser').journals[0].entries[0];
  const files=originals(s);
  assert.deepEqual(files.map(f=>f.fileKey),['recording','image','pdf','script']);
  const local=projectTables(s,rev);
  assert.equal(local.get('Originals')!.length,5);
  assert.deepEqual(tableProject(local).originals,[]);
  assert.ok(!JSON.stringify([...local]).includes('drive.google.com'));
  const ref={...files[0],driveId:'movie1',link:driveLink('movie1'),revision:'rev1',bytes:12345};
  const cloud=projectTables(s,rev,[ref]);
  assert.deepEqual(tableProject(cloud).originals,[ref]);
  const grid=cloud.get('Originals')!;
  grid[1][grid[0].indexOf('link')]='https://example.com/file';
  assert.throws(()=>tableProject(cloud),/Invalid original/);
  local.get('Originals')!.pop();
  assert.throws(()=>tableProject(local),/Missing entries/);
});
test('Local folder recovery respects relative paths, skips ambiguous matches and never reuses a single file',()=>{
  const f=(p:string)=>Object.assign(new File(['content'],p.split('/').at(-1)!),{webkitRelativePath:p});
  const original={fileKey:'a',path:'Study/P1/task.mp4',kind:'video'};
  const first=f('Renamed/P1/task.mp4'),second=f('Renamed/P2/task.mp4');
  assert.equal(matchFolder([original],[first,second])[0].file,first);
  assert.equal(matchFolder([{...original,path:'task.mp4'}],[first,second]).length,0);
  assert.equal(matchFolder([original,{...original,fileKey:'b'}],[first]).length,0);
  assert.equal(matchFolder([original],[second]).length,0);
});
test('Drive originals transfer once, check revisions, and restore missing files offline without replacing existing data',async()=>{
  const saved=globalThis.fetch,idb=Object.getOwnPropertyDescriptor(globalThis,'indexedDB');
  const store=new IDBFactory();
  Object.defineProperty(globalThis,'indexedDB',{value:store,configurable:true});
  const session={token:'token',account:'account',expires:Date.now()+60000},signal=new AbortController().signal;
  const original={fileKey:'mock-upload',path:'P2/movie.mp4',kind:'video'};
  const chunk=8*1024*1024;
  const blob=new Blob([new Uint8Array(chunk),'end'],{type:'video/mp4'});
  let file:any,uploads=0,downloads=0,changed=false,unsafe=false;
  const ranges:string[]=[];
  globalThis.fetch=async(input,init)=>{
    const url=new URL(String(input)),headers=new Headers(init?.headers);
    assert.equal(url.origin,'https://www.googleapis.com');
    assert.equal(headers.get('Authorization'),'Bearer token');
    if(url.searchParams.has('q'))return Response.json({files:file?[file]:[]});
    if(url.pathname==='/drive/v3/files')return Response.json({id:'folder'});
    if(url.searchParams.has('uploadType')){
      uploads++;
      const body=JSON.parse(String(init?.body));
      file={...body,id:'movie',headRevisionId:'v1',size:String(blob.size),mimeType:blob.type};
      return new Response(null,{headers:{Location:unsafe?'https://example.com/unsafe':'https://www.googleapis.com/upload/drive/v3/files?upload_id=abc'}});
    }
    if(init?.method==='PUT'){
      ranges.push(headers.get('Content-Range')!);
      if(ranges.length===1)return new Response(null,{status:308,headers:{Range:'bytes=0-'+(chunk-1)}});
      assert.equal(await (init.body as Blob).text(),'end');
      return Response.json(file);
    }
    assert.equal(url.pathname,'/drive/v3/files/movie');
    if(url.searchParams.get('alt')==='media'){downloads++;return new Response(blob)}
    return Response.json(changed?{...file,headRevisionId:'v2'}:file);
  };
  try{
    await storeMissingFile(original.fileKey,blob);
    const upload=()=>uploadOriginals(session,'study','Study',[original],[],signal,()=>{});
    const links=await upload();
    assert.equal(links[0].link,driveLink('movie'));
    assert.deepEqual(ranges,['bytes 0-8388607/8388611','bytes 8388608-8388610/8388611']);
    assert.deepEqual(await upload(),links);
    assert.equal(uploads,1);
    await new Promise<void>((resolve,reject)=>{
      const db=store.open('qualivision_materials_v1',1);
      db.onsuccess=()=>{
        const tx=db.result.transaction('files','readwrite');
        tx.objectStore('files').clear();tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error);
      };
      db.onerror=()=>reject(db.error);
    });
    assert.equal(await readFile(original.fileKey),undefined);
    const restore=()=>downloadOriginals(session,'study',links,signal,()=>{});
    changed=true;await assert.rejects(restore(),/changed/);changed=false;
    await assert.rejects(downloadOriginals(session,'other',links,signal,()=>{}),/another project/);
    assert.equal(downloads,0);
    await restore();await restore();
    assert.equal(downloads,1);
    await storeMissingFile(original.fileKey,new Blob(['different']));
    assert.equal((await readFile(original.fileKey))?.size,blob.size);
    unsafe=true;
    await assert.rejects(uploadBlob(session,blob,{},signal,()=>{}),/Unexpected Drive/);
  }finally{
    globalThis.fetch=saved;
    if(idb)Object.defineProperty(globalThis,'indexedDB',idb);else Reflect.deleteProperty(globalThis,'indexedDB');
  }
});

import {mergeSheetProject} from '../prototype/sheetSync';
import {editDatasetCell,replaceDataset} from '../prototype/datasetEditing';
import {coverageMeasure,withTimeDefinition,taskTime} from '../prototype/measureDefinitions';
import {checkSheetChanges,syncBaseline,setSheetEditing,approveSheetMerge,acknowledgeAppliedSheetMerge,request as googleRequest} from '../prototype/driveBackup';
test('Google network errors explain local saving while intentional cancellation remains intact',async()=>{
 const savedFetch=globalThis.fetch,session={token:'test-only',account:'isolated-network-test',expires:Date.now()+100000};
 try{
  globalThis.fetch=async()=>{throw new TypeError('Failed to fetch')};
  await assert.rejects(googleRequest(session,'https://sheets.googleapis.com/v4/spreadsheets/test-only'),/Local saving continues/);
  const controller=new AbortController();controller.abort();
  await assert.rejects(googleRequest(session,'https://sheets.googleapis.com/v4/spreadsheets/test-only',{signal:controller.signal}),TypeError);
 }finally{globalThis.fetch=savedFetch}
});

test('three-way sheet merge combines independent fields without modifying any input',()=>{
 const base=createSample('tasks'),local=structuredClone(base),remote=structuredClone(base),before=JSON.stringify(base);
 local.participants[0].name='Local name';remote.participants[0].group='Remote group';remote.title='Sheet title';
 const result=mergeSheetProject(base,local,remote);
 assert.equal(result.unresolved.length,0);assert.equal(result.valid,true);
 assert.equal(result.study.participants[0].name,'Local name');assert.equal(result.study.participants[0].group,'Remote group');assert.equal(result.study.title,'Sheet title');assert.equal(JSON.stringify(base),before);
});
test('three-way merge requires an explicit choice for the same field and keeps deletion conflicts',()=>{
 const base=createSample('tasks'),local=structuredClone(base),remote=structuredClone(base);
 local.participants[0].name='Local';remote.participants[0].name='Sheet';
 const result=mergeSheetProject(base,local,remote);assert.equal(result.unresolved.length,1);
 const chosen=mergeSheetProject(base,local,remote,{[result.conflicts[0].path]:'remote'});
 assert.equal(chosen.unresolved.length,0);assert.equal(chosen.study.participants[0].name,'Sheet');
 remote.participants.shift();const deleted=mergeSheetProject(base,local,remote);assert.ok(deleted.conflicts.some(c=>c.remote===undefined));assert.equal(deleted.valid,true);
 const bad=mergeSheetProject(base,local,remote,Object.fromEntries(deleted.conflicts.map(c=>[c.path,'remote'])));assert.equal(bad.valid,false);
});
test('Measures merge joins by stable row keys and never by row position',()=>{
 const base=createSample('tasks'),local=structuredClone(base),remote=structuredClone(base),data=base.datasets[0];
 const first=data.rows[0],second=data.rows[1],column=Object.keys(first).find(k=>typeof first[k]==='number')!;
 local.datasets[0].rows[0][column]=13;remote.datasets[0].rows[1][column]=29;remote.datasets[0].rows.reverse();
 const result=mergeSheetProject(base,local,remote);assert.equal(result.unresolved.length,0);assert.equal(result.valid,true);
 const find=(key:unknown)=>result.study.datasets[0].rows.find(r=>r[data.key]===key)!;
 assert.equal(find(first[data.key])[column],13);assert.equal(find(second[data.key])[column],29);
});
test('concurrent additions and atomic relationship lists are handled conservatively',()=>{
 const base=newStudy('Merge'),local=structuredClone(base),remote=structuredClone(base);
 local.participants=[{id:'one',name:'One',group:''}];remote.participants=[{id:'two',name:'Two',group:''}];
 assert.deepEqual(mergeSheetProject(base,local,remote).study.participants.map(p=>p.id).sort(),['one','two']);
 const original=createSample('tasks'),a=structuredClone(original),b=structuredClone(original);
 a.evidence[0].recordingIds=['local-camera'];b.evidence[0].recordingIds=['sheet-camera'];
 assert.equal(mergeSheetProject(original,a,b).conflicts.length,1);
 assert.throws(()=>mergeSheetProject(base,local,{...remote,id:'other'}),/different/);
});
test('explicit missing and zero values are preserved in sheet conflict resolution',()=>{
 const base=createSample('tasks'),local=structuredClone(base),remote=structuredClone(base);
 base.datasets[0].rows[0].custom=1;local.datasets[0].rows[0].custom=0;remote.datasets[0].rows[0].custom=null;
 const result=mergeSheetProject(base,local,remote);assert.equal(result.unresolved.length,1);
 const choice=mergeSheetProject(base,local,remote,{[result.conflicts[0].path]:'remote'});assert.equal(choice.study.datasets[0].rows[0].custom,null);
});
test('measure correction retains raw values, rejects stale writes, and undo appends a decision',()=>{
 const base=createSample('tasks'),data=base.datasets[0],row=data.rows[0],key=String(row[data.key]),column=Object.keys(row).find(k=>typeof row[k]==='number')!,before=row[column];
 const changed=editDatasetCell(base,data.id,key,column,0,'Checked source',before);
 assert.equal(row[column],before);assert.equal(changed.datasets[0].rows[0][column],0);assert.equal(changed.datasets[0].edits![0].before,before);
 assert.throws(()=>editDatasetCell(changed,data.id,key,column,5,'Stale',before),/changed/);
 assert.throws(()=>editDatasetCell(base,data.id,key,data.key,'different','Rename',row[data.key]),/cannot/);
 assert.throws(()=>editDatasetCell(base,data.id,key,column,NaN,'Invalid',before),/finite/);
 assert.throws(()=>editDatasetCell(base,data.id,key,column,0,'',before),/reason/);
 const undone=editDatasetCell(changed,data.id,key,column,before,'Undo correction',0);
 assert.equal(undone.datasets[0].edits!.length,2);assert.equal(undone.datasets[0].rows[0][column],before);assert.ok(isStudy(undone));
 const rev=prepareSave(null,{active:undone.id,projects:[undone]},'test').journals[0].entries[0];
 assert.deepEqual(tableProject(projectTables(undone,rev)).study.datasets[0].edits,undone.datasets[0].edits);
});
test('reimporting a corrected table preserves dataset identity and invalid joins are refused',()=>{
 const s=createSample('tasks'),data=s.datasets[0],incoming={...structuredClone(data),id:'new-import',name:'Corrected'};
 incoming.rows[0].extra=0;
 const next=replaceDataset(s,data.id,incoming);
 assert.equal(next.datasets.length,s.datasets.length);assert.equal(next.datasets[0].id,data.id);assert.equal(next.datasets[0].rows[0].extra,0);assert.equal(s.datasets[0].rows[0].extra,undefined);
 assert.throws(()=>replaceDataset(s,data.id,{...incoming,rows:[...incoming.rows,incoming.rows[0]]}),/duplicate/);
 assert.throws(()=>replaceDataset(s,data.id,{...incoming,key:'wrong'}),/same/);
});
test('coverage uses interval intersection and union rather than adding overlaps or camera labels',()=>{
 assert.deepEqual(coverageMeasure([[0,20],[10,30],[10,30]],[[5,15],[10,25]]),{seconds:20,denominator:20,share:1});
 assert.deepEqual(coverageMeasure([[0,10]],[]),{seconds:0,denominator:0,share:null});
 assert.deepEqual(coverageMeasure([],[[0,120]]),{seconds:0,denominator:120,share:0});
});
test('synthetic correction and alternative reading keep a fixed 120-second denominator',()=>{
 const eligible:[number,number][]=[[0,120]];
 assert.equal(coverageMeasure([[0,30],[30,54],[54,66]],eligible).share,.55);
 assert.equal(coverageMeasure([[30,54],[54,66]],eligible).share,.30);
 assert.equal(coverageMeasure([[30,54]],eligible).share,.20);
});
test('custom eligibility remains independent of alternative coding, and absent eligibility is missing',()=>{
 const baseline=createSample('tasks'),o=baseline.observations[0];
 baseline.codes.push({id:'eligibility',book:'Eligibility',label:'Eligible reasoning',definition:'Explicit inclusion',kind:'interval',color:'#123456',archived:false,version:1});
 baseline.evidence.push({id:'eligible-time',observationId:o.id,start:o.start,end:o.end,memo:''});baseline.assignments.push({id:'eligibility-tag',evidenceId:'eligible-time',codeId:'eligibility',codeVersion:1});
 const view=structuredClone(baseline);view.assignments=view.assignments.filter(a=>a.codeId!=='eligibility');
 const rows=observationRows(view,{...filters,preview:true},'explore','');
 const definition={version:1 as const,basis:'code' as const,eligibleCodeId:'eligibility'};
 const result=withTimeDefinition(rows,view,baseline,'explore',definition,true);
 assert.equal(result[0].time_denominator_seconds,o.end-o.start);assert.ok(Math.abs(Number(result[0].duration_percent)-100*Number(result[0].duration_seconds)/(o.end-o.start))<1e-12);
 assert.equal(result[1].duration_percent,null);assert.equal(result[1].time_denominator_seconds,null);
 const missing=withTimeDefinition(rows,view,baseline,'explore',{...definition,eligibleCodeId:'deleted'},true);assert.equal(missing[0].duration_percent,null);
 baseline.observations[0].reviewed=false;assert.equal(withTimeDefinition(rows,view,baseline,'explore',definition,false)[0].duration_percent,null);
 assert.equal(withTimeDefinition(rows,view,baseline,'explore',taskTime,true)[0].time_denominator_seconds,o.end-o.start);
});
test('generic observation analysis does not manufacture palette-derived metrics',()=>{
 const s=colorStudy(),before=JSON.stringify(s),row=observationRows(s,filters,'all','')[0];
 assert.equal(row['Min contrast'],undefined);assert.equal(row['Min RGB gap'],undefined);assert.equal(JSON.stringify(s),before);
 assert.equal(row.palette,s.observations[0].outcome!.colors.join(' '),'legacy raw field remains available to saved SQL');
});
test('Sheets sync baseline, edit pause, remote pull and uncertain-write recovery use isolated fake APIs',async()=>{
 const savedIDB=globalThis.indexedDB,savedFetch=globalThis.fetch,savedStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 globalThis.indexedDB=new IDBFactory();const memory=new Map<string,string>();
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>memory.set(k,v)}});
 const project=projectBackup(createSample('tasks')).study,session={token:'test-only',account:'isolated-sync-test',expires:Date.now()+100000};
 const revision=prepareSave(null,{active:project.id,projects:[project]},'test').journals[0].entries[0];
 let file:DriveFile|undefined,writes=0,uncertain=false;const book=emptyBook();
 globalThis.fetch=async(input,init)=>{
  const url=new URL(String(input));
  if(url.origin==='https://sheets.googleapis.com'){
   if(url.pathname.endsWith(':batchUpdate')){writes++;applySheetBatch(book,JSON.parse(String(init?.body)));if(uncertain){uncertain=false;throw Error('Connection lost after server commit')}return Response.json({spreadsheetId:'isolated'})}
   return Response.json(book);
  }
  if(url.searchParams.has('q'))return Response.json({files:file?[file]:[]});
  if(init?.method==='POST')file={...JSON.parse(String(init.body)),id:'isolated',modifiedTime:'2026-12-30'};
  return Response.json(file);
 };
 try{
  const write=(p:Study)=>uploadVersion(session,p,revision,new AbortController().signal);
  await write(project);assert.equal(writes,1);assert.deepEqual(JSON.parse(JSON.stringify((await syncBaseline(session,project.id))!.base)),JSON.parse(JSON.stringify(project)));
  assert.equal(await checkSheetChanges(session,project.id),undefined);
  await setSheetEditing(session,project.id,true);await assert.rejects(write({...project,title:'Do not upload'}),/editing/);assert.equal(writes,1);
  await setSheetEditing(session,project.id,false);
  const next={...project,subtitle:'After offline edit'};uncertain=true;
  await assert.rejects(write(next),/Connection lost/);assert.ok((await syncBaseline(session,project.id))!.pending);
  await write(next);assert.equal(writes,2,'retry recognizes a committed project and does not write it again');assert.equal((await syncBaseline(session,project.id))!.pending,undefined);
  const title=book.sheets[0].data![0].rowData![1].values![readTables(book).get('Project')![0].indexOf('title')];title.userEnteredValue={stringValue:'External edit'};
  const incoming=await checkSheetChanges(session,project.id);assert.ok(incoming);assert.equal(incoming.study.title,'External edit');assert.equal(incoming.base!.title,project.title);assert.equal(project.title,'Interface strategies & task performance');
  const local={...next,subtitle:'A local correction'},merged=mergeSheetProject(incoming.base!,local,incoming.study);assert.equal(merged.unresolved.length,0);
  await approveSheetMerge(session,incoming.baseline!,incoming.study,merged.study);
  assert.equal((await syncBaseline(session,project.id))!.base.title,project.title,'review approval does not advance the common baseline');
  await assert.rejects(write(local),DriveConflict,'an old local project cannot reuse a merge approval after a crash');
  await write(merged.study);assert.equal((await syncBaseline(session,project.id))!.reviewed,undefined);
  assert.equal(tableProject(readTables(book)).study.title,'External edit');assert.equal(tableProject(readTables(book)).study.subtitle,'A local correction');
  assert.ok(!JSON.stringify([...memory]).includes('test-only'));
 }finally{globalThis.indexedDB=savedIDB;globalThis.fetch=savedFetch;if(savedStorage)Object.defineProperty(globalThis,'localStorage',savedStorage);else Reflect.deleteProperty(globalThis,'localStorage')}
});

import {inspectBackup} from '../prototype/projectArchive';
test('large and missing originals are identified before any binary archive allocation',async()=>{
 const s=newStudy('Large originals');s.participants=[{id:'001',name:'001',group:''}];s.materials=[{id:'video',participantId:'001',kind:'file',role:'reference',label:'large.mp4',path:'001/large.mp4',fileKey:'large',src:''}];
 let allocated=false;
 const large={size:501*1024*1024,type:'video/mp4',arrayBuffer:async()=>{allocated=true;throw Error('Must not allocate')}} as unknown as Blob;
 const inventory=await inspectBackup(s,async()=>large);assert.equal(inventory.canArchive,false);assert.equal(inventory.missing,0);
 await assert.rejects(()=>localArchive(s,async()=>large),/500 MB/);assert.equal(allocated,false);
 const missing=await inspectBackup(s,async()=>undefined);assert.equal(missing.missing,1);assert.equal(missing.files[0].path,'001/large.mp4');
});
test('eligibility recipes retain their definition across saved views, JSON, and managed Sheets',()=>{
 const s=projectBackup(createSample('tasks')).study;
 s.views.push({id:'time-view',name:'Time basis',group:'overall',metric:'duration_percent',participant:'',task:'',condition:'',weighting:'participant',codeId:'explore',datasetId:'',spec:'{}',query:'',timeDefinition:{version:1,basis:'code',eligibleCodeId:'reflect'}});
 assert.ok(isStudy(s));const rev=prepareSave(null,{active:s.id,projects:[s]},'test').journals[0].entries[0];
 assert.deepEqual(tableProject(projectTables(s,rev)).study.views[0].timeDefinition,s.views[0].timeDefinition);
 assert.equal(isStudy({...s,views:[{...s.views[0],timeDefinition:{version:1,basis:'code'}}]}),false);
});

import {readGoogleRevision,historyHandler} from '../server/googleHistory.mjs';
import {historicalWorkbook,approveHistoricalRestore} from '../prototype/driveBackup';
import {Readable} from 'node:stream';
import {EventEmitter} from 'node:events';
test('history transport authenticates Google export only and strips authorization at generated-content redirects',async()=>{
 const calls:string[]=[],bytes=new Uint8Array([0x50,0x4b,3,4]);
 const output=await readGoogleRevision({token:'memory-only-test',fileId:'file',revisionId:'22'},async(input,init)=>{
  const url=new URL(String(input));calls.push(url.hostname);
  if(url.hostname==='www.googleapis.com'){
   assert.equal(init?.method,'POST');assert.equal(url.searchParams.get('revisionId'),'22');assert.equal(new Headers(init?.headers).get('Authorization'),'Bearer memory-only-test');
   return Response.json({done:true,response:{downloadUri:'https://docs.google.com/spreadsheets/d/file/export?revision=22'}});
  }
  if(url.hostname==='docs.google.com'){
   assert.equal(new Headers(init?.headers).get('Authorization'),'Bearer memory-only-test');assert.equal(init?.redirect,'manual');
   return new Response(null,{status:302,headers:{Location:'https://generated.googleusercontent.com/workbook'}});
  }
  assert.equal(url.hostname,'generated.googleusercontent.com');assert.equal(new Headers(init?.headers).get('Authorization'),null);assert.equal(init?.credentials,'omit');
  return new Response(bytes);
 });
 assert.deepEqual(output,bytes);assert.deepEqual(calls,['www.googleapis.com','docs.google.com','generated.googleusercontent.com']);
});
test('history transport rejects unsafe targets, excessive exports, invalid IDs and expired Google access',async()=>{
 const input={token:'memory-only-test',fileId:'file',revisionId:'22'};let calls=0;
 await assert.rejects(readGoogleRevision({...input,fileId:'file/other'},async()=>{calls++;return Response.json({})}),/Invalid/);assert.equal(calls,0);
 for(const address of ['http://docs.google.com/spreadsheets/export','https://docs.google.com.attacker.invalid/','https://u:p@docs.google.com/spreadsheets/export','https://127.0.0.1/private']){
  let downloads=0;await assert.rejects(readGoogleRevision(input,async()=>{downloads++;return Response.json({done:true,response:{downloadUri:address}})}),/address/);assert.equal(downloads,1);
 }
 await assert.rejects(readGoogleRevision(input,async(_,init)=>init?.method==='POST'?Response.json({done:true,response:{downloadUri:'https://docs.google.com/spreadsheets/export'}}):new Response(null,{status:302,headers:{Location:'https://attacker.invalid/'}})),/address/);
 await assert.rejects(readGoogleRevision(input,async()=>new Response(null,{status:401})),/Reconnect/);
 await assert.rejects(readGoogleRevision(input,async()=>new Response(null,{status:429})),/quota/);
 await assert.rejects(readGoogleRevision(input,async(_,init)=>init?.method==='POST'?Response.json({done:true,response:{downloadUri:'https://file.googleusercontent.com/a'}}):new Response('tiny',{headers:{'content-length':String(51*1024*1024)}})),/50 MB/);
});
test('history transport polls pending operations and supports cancel before the export is ready',async()=>{
 let polled=0;
 const output=await readGoogleRevision({token:'test-only',fileId:'file',revisionId:'22'},async(input,init)=>{
  if(init?.method==='POST')return Response.json({done:false,name:'operations/test-only'});
  if(String(input).includes('/operations/')){polled++;return Response.json({done:true,response:{downloadUri:'https://a.googleusercontent.com/file'}})}
  return new Response(new Uint8Array([0x50,0x4b,3,4]));
 });assert.equal(polled,1);assert.equal(output.length,4);
 const controller=new AbortController();controller.abort();
 await assert.rejects(readGoogleRevision({token:'test',fileId:'file',revisionId:'22',signal:controller.signal},async()=>Response.json({done:false,name:'operations/test-only'})),/abort/i);
});
test('history HTTP reader checks origin, method, credentials and request shape without contacting Google',async()=>{
 let fetched=0;const handler=historyHandler({origins:['http://127.0.0.1:5187'],fetcher:async()=>{fetched++;throw Error('must not fetch')}});
 async function send(origin:string|undefined,method:string,body:string,authorization?:string){
  const req=Object.assign(Readable.from([Buffer.from(body)]),{headers:{origin,authorization,'content-type':'application/json'},method});
  const res=Object.assign(new EventEmitter(),{status:0,body:'',destroyed:false,writableEnded:false,setHeader(){},writeHead(status:number){this.status=status},end(body=''){this.body=body;this.writableEnded=true}});
  await handler(req as never,res as never);return res;
 }
 assert.equal((await send('https://untrusted.invalid','POST','{}')).status,403);
 assert.equal((await send(undefined,'POST','{}')).status,403);
 assert.equal((await send('http://127.0.0.1:5187','GET','{}')).status,405);
 assert.equal((await send('http://127.0.0.1:5187','POST','{}')).status,401);
 assert.equal((await send('http://127.0.0.1:5187','POST','{"url":"https://untrusted.invalid"}','Bearer test-only')).status,400);
 assert.equal((await send('http://127.0.0.1:5187','POST','malformed','Bearer test-only')).status,400);
 assert.equal(fetched,0);
});
test('browser history reader sends credentials only in a POST header and rejects insecure configured services',async()=>{
 const saved=globalThis.fetch,auth={token:'test-only',account:'qa',expires:Date.now()+60000};let called=0;
 globalThis.fetch=async(input,init)=>{called++;assert.equal(String(input),'http://127.0.0.1:5189/google-revision');assert.equal(init?.redirect,'error');assert.equal(init?.credentials,'omit');assert.deepEqual(JSON.parse(String(init?.body)),{fileId:'file',revisionId:'22'});assert.equal(new Headers(init?.headers).get('Authorization'),'Bearer test-only');return new Response(new Uint8Array([0x50,0x4b]))};
 try{
  assert.equal((await historicalWorkbook(auth,'file','22','http://127.0.0.1:5189/google-revision')).byteLength,2);
  await assert.rejects(historicalWorkbook(auth,'file','22','http://remote.invalid/'),/trusted/);
  await assert.rejects(historicalWorkbook(auth,'file','22','https://u:p@service.invalid/'),/trusted/);
  assert.equal(called,1);
 }finally{globalThis.fetch=saved}
});
test('historical preview is read-only; stale restore is rejected; exact restore repairs invalid coding and retains old original links',async()=>{
 const savedFetch=globalThis.fetch,savedIDB=globalThis.indexedDB,savedStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 globalThis.indexedDB=new IDBFactory();const memory=new Map<string,string>();Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>memory.set(k,v)}});
 const p=projectBackup(createSample('tasks')).study;
 p.materials=[...(p.materials??[]),{id:'qa-pdf',participantId:p.participants[0].id,label:'source.pdf',path:'qa/source.pdf',src:'',kind:'pdf',role:'reference',fileKey:'qa-history-pdf'}];
 const older=structuredClone(p);older.title='Earlier restored project';older.datasets[1].rows[0].score=0;older.datasets[1].rows[1].errors=null;
 const revision=prepareSave(null,{active:p.id,projects:[p]},'qa').journals[0].entries[0];
 const links=[{fileKey:'qa-history-pdf',path:'qa/source.pdf',kind:'pdf',driveId:'qa-old-pdf',revision:'1',bytes:17,link:'https://drive.google.com/open?id=qa-old-pdf'}];
 const excel=await revisionExcel(projectTables(older,revision,links)),book=emptyBook();applySheetBatch(book,writeTables(book,new Map(),projectTables(p,revision),p.title));
 const key=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(p.id))).toString('hex');
 const file:DriveFile={id:'historical-qa',name:p.title,mimeType:'application/vnd.google-apps.spreadsheet',modifiedTime:'now',appProperties:{qvVersion:'1',qvProject:key}};
 const auth={token:'memory-only-test',account:'historical-qa',expires:Date.now()+60000};let writes=0;
 globalThis.fetch=async(input,init)=>{
  const url=new URL(String(input));
  if(url.origin==='https://sheets.googleapis.com'){
   if(url.pathname.endsWith(':batchUpdate')){writes++;applySheetBatch(book,JSON.parse(String(init?.body)));return Response.json({})}
   return Response.json(book);
  }
  if(url.pathname.endsWith('/download'))return Response.json({done:true,response:{downloadUri:'https://history.googleusercontent.com/file'}});
  if(url.origin==='https://history.googleusercontent.com')return new Response(excel);
  if(url.searchParams.has('q'))return Response.json({files:[file]});
  return Response.json(file);
 };
 const changeTitle=(title:string)=>{const column=readTables(book).get('Project')![0].indexOf('title');book.sheets[0].data![0].rowData![1].values![column].userEnteredValue={stringValue:title}};
 try{
  const write=(study:Study)=>uploadVersion(auth,study,revision,new AbortController().signal);
  await write(p);changeTitle('Latest external title');const before=[...memory],preview=await readDriveRevision(auth,file,{id:'22',modifiedTime:'earlier'});
  assert.deepEqual([...memory],before);assert.equal(writes,0);assert.equal(preview.study.title,older.title);assert.equal(tableProject(readTables(book)).study.title,'Latest external title');
  assert.deepEqual(preview.originals,links);changeTitle('Edited after preview');
  await assert.rejects(approveHistoricalRestore(auth,preview.historical!,preview.study,preview.originals),/changed since/);assert.equal((await syncBaseline(auth,p.id))!.reviewed,undefined);
  changeTitle('Latest external title');await approveHistoricalRestore(auth,preview.historical!,preview.study,preview.originals);assert.equal(writes,0);assert.equal(tableProject(readTables(book)).study.title,'Latest external title');
  await assert.rejects(write({...older,subtitle:'Not the approved result'}),DriveConflict);
  await write(preview.study);assert.equal(writes,1);const restored=tableProject(readTables(book));assert.equal(restored.study.datasets[1].rows[0].score,0);assert.equal(restored.study.datasets[1].rows[1].errors,null);assert.deepEqual(restored.originals,links);assert.deepEqual(restored.study.assignments,older.assignments);
  const coding=book.sheets.find(s=>s.properties.title==='Coding')!,col=readTables(book).get('Coding')![0].indexOf('codeId');coding.data![0].rowData![1].values![col].userEnteredValue={stringValue:'invalid-code'};
  const repair=await readDriveRevision(auth,file,{id:'22',modifiedTime:'earlier'});await assert.rejects(write(older));
  await approveHistoricalRestore(auth,repair.historical!,repair.study,repair.originals);await write(repair.study);assert.ok(isStudy(tableProject(readTables(book)).study));assert.equal(writes,2);
  assert.ok(!JSON.stringify([...memory]).includes(auth.token));
 }finally{globalThis.fetch=savedFetch;globalThis.indexedDB=savedIDB;if(savedStorage)Object.defineProperty(globalThis,'localStorage',savedStorage);else Reflect.deleteProperty(globalThis,'localStorage')}
});


test('sequential sheet merges use the last locally applied remote without weakening crash/write guards',async()=>{
 const savedIDB=globalThis.indexedDB,savedFetch=globalThis.fetch,savedStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 globalThis.indexedDB=new IDBFactory();const memory=new Map<string,string>();
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>memory.get(k)??null,setItem:(k:string,v:string)=>memory.set(k,v)}});
 const project=projectBackup(createSample('tasks')).study,session={token:'test-only',account:'isolated-sequential-merge',expires:Date.now()+100000};
 const revision=prepareSave(null,{active:project.id,projects:[project]},'test').journals[0].entries[0];
 let file:DriveFile|undefined;const book=emptyBook();
 globalThis.fetch=async(input,init)=>{
  const url=new URL(String(input));
  if(url.origin==='https://sheets.googleapis.com'){
   if(url.pathname.endsWith(':batchUpdate')){applySheetBatch(book,JSON.parse(String(init?.body)));return Response.json({spreadsheetId:'sequential'})}
   return Response.json(book);
  }
  if(url.searchParams.has('q'))return Response.json({files:file?[file]:[]});
  if(init?.method==='POST')file={...JSON.parse(String(init.body)),id:'sequential',modifiedTime:'2027-01-01'};
  return Response.json(file);
 };
 try{
  const write=(s:Study)=>uploadVersion(session,s,revision,new AbortController().signal);
  await write(project);
  const title=book.sheets[0].data![0].rowData![1].values![readTables(book).get('Project')![0].indexOf('title')];
  title.userEnteredValue={stringValue:'First remote edit'};
  const first=(await checkSheetChanges(session,project.id))!;
  const merged=mergeSheetProject(first.base!,{...project,subtitle:'Keep this local edit'},first.study).study;
  await approveSheetMerge(session,first.baseline!,first.study,merged);
  await acknowledgeAppliedSheetMerge(session,project,revision);
  await acknowledgeAppliedSheetMerge(session,merged);
  assert.equal((await syncBaseline(session,project.id))!.observed,undefined,'unapplied or unsaved approval is not an observed ancestor');
  await assert.rejects(write(project),DriveConflict,'old state cannot reuse the approval');
  await acknowledgeAppliedSheetMerge(session,merged,revision);
  assert.equal((await syncBaseline(session,project.id))!.base.title,project.title,'upload baseline is unchanged');
  assert.equal((await syncBaseline(session,project.id))!.observed!.study.title,'First remote edit');
  assert.equal(await checkSheetChanges(session,project.id),undefined,'same reviewed remote does not repeatedly reopen');
  const laterLocal={...merged,subtitle:'New work after applying the review'};
  const reapproval=(await checkSheetChanges(session,project.id,undefined,laterLocal))!;
  assert.ok(reapproval,'new local work retains a comparison entry when the same remote requires fresh approval');
  const localOnly=mergeSheetProject(reapproval.base!,laterLocal,reapproval.study);
  assert.equal(localOnly.conflicts.length,0);assert.equal(localOnly.study.subtitle,laterLocal.subtitle);
  title.userEnteredValue={stringValue:project.title};
  const second=(await checkSheetChanges(session,project.id))!;
  assert.ok(second,'remote reversal to the old upload version remains a new change');
  assert.equal(second.base!.title,'First remote edit');
  const result=mergeSheetProject(second.base!,merged,second.study);
  assert.equal(result.conflicts.length,0);assert.equal(result.study.title,project.title);assert.equal(result.study.subtitle,'Keep this local edit');
  await approveSheetMerge(session,second.baseline!,second.study,result.study);
  await acknowledgeAppliedSheetMerge(session,result.study,revision);
  title.userEnteredValue={stringValue:'Third remote edit'};
  const third=(await checkSheetChanges(session,project.id))!;
  const diverged=mergeSheetProject(third.base!,{...result.study,title:'Concurrent local edit'},third.study);
  assert.equal(diverged.conflicts.length,1,'genuine subsequent divergence still conflicts');
  await assert.rejects(write(result.study),DriveConflict,'later remote edits invalidate an earlier upload approval');
 }finally{globalThis.indexedDB=savedIDB;globalThis.fetch=savedFetch;if(savedStorage)Object.defineProperty(globalThis,'localStorage',savedStorage);else Reflect.deleteProperty(globalThis,'localStorage')}
});

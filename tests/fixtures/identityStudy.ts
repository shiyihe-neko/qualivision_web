import {newStudy,type Study} from '../../prototype/model';

// Entirely fictional. No local originals, account, or connected Sheet is read.
export function identityFixture():Study{
  const s=newStudy('SYNTHETIC · source identity QA');s.id='test-identity-20261231';
  s.codebookModel=1;s.participants=[{id:'person-001',name:'Test person',group:'A'}];
  s.sessions=[{id:'session-1',participantId:'person-001',label:'Synthetic session',duration:60,
    recordings:[{id:'video-1',label:'Original recording',path:'original.webm',fileKey:'fake-media-key',src:'',offset:0,duration:60}]}];
  s.observations=[{id:'task-1',sessionId:'session-1',participantId:'person-001',task:'Compare options',condition:'A',trial:1,start:0,end:60,reviewed:true}];
  s.codes=[{id:'code-1',label:'Compare',book:'Main',definition:'Examines alternatives',color:'#7659cd',kind:'interval',version:1,archived:false}];
  s.evidence=[{id:'clip-1',observationId:'task-1',start:1,end:4,memo:'Synthetic evidence',recordingIds:['video-1']}];
  s.assignments=[{id:'assignment-1',evidenceId:'clip-1',codeId:'code-1',codeVersion:1}];
  s.materials=[{id:'script-1',label:'Synthetic transcript',path:'original.srt',fileKey:'fake-script-key',src:'',kind:'text',role:'transcript',materialRole:'transcript',
    participantId:'person-001',sessionId:'session-1',recordingId:'video-1',context:'task',textMode:'timed',
    text:'1\n00:00:01,000 --> 00:00:04,000\nCompare options\n\n2\n00:00:05,000 --> 00:00:08,000\nCheck the result',
    annotations:[{id:'annotation-1',codeId:'code-1',codeVersion:1,cueId:'cue-0',from:0,to:7,quote:'Compare',text:'Test note',assignmentIds:['assignment-1'],start:1,end:4}]}];
  s.datasets=[{id:'scores',name:'Synthetic measures',grain:'participant',key:'person_id',importedAt:'2026-12-31',rows:[{person_id:'person-001',score:0,missing:null}]}];
  s.views=[{id:'view-1',name:'Synthetic view',bookFilter:'Main',stream:'Main',group:'overall',metric:'external_score',participant:'',task:'',condition:'',weighting:'participant',codeId:'all',datasetId:'scores',spec:'',query:'SELECT score FROM external_data'}];
  s.analysisResults=[{id:'result-1',title:'Synthetic live chart',scope:'',note:'',created:'2026-12-31',rows:[],recipe:{version:1,figure:'summary',participantIds:[],taskNames:[],conditionNames:[],tags:[],clusterId:'',settings:{requestedBook:'Main',requestedStream:'Main',datasetId:'scores',metric:'external_score',prose:'Main is a participant quotation'}}}];
  s.workspaceNotes=[{id:'note-1',participantId:'person-001',observationId:'task-1',recordingIds:['video-1'],start:2,end:3,text:'Synthetic timed note'}];
  return s;
}

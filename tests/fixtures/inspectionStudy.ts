import {reportFixture} from './reportStudy';
import {upgradeProject} from '../../prototype/projectHistory';
import type {Study} from '../../prototype/model';

// Fictional inspection task. The later contradictory action is outside the
// initially coded clip; no participant quotation or research finding is implied.
export function inspectionFixture():Study{
 const s=reportFixture();s.id='synthetic-f03-inspection-20270101';s.title='SYNTHETIC ONLY · Omission inspection · 2027-01-01';
 s.aiReviews=[];s.observations[0].workspaceCuts=[{start:20,end:30}];
 s.materials![0].text='1\n00:00:01,000 --> 00:00:04,000\nFictional action: checks an option.\n\n2\n00:00:40,000 --> 00:00:50,000\nFictional counterexample: proceeds without checking a new option.';
 s.materials![0].annotations=[];s.materials![0].sourceId=undefined;s.materials![0].sourceRevision=undefined;s.materials![0].cueIds=undefined;
 s.participants.push({id:'text-only',name:'Text-only test person',group:'B'});
 s.materials!.push({id:'text-only-source',participantId:'text-only',label:'Untimed fictional interview',kind:'text',role:'reference',context:'independent',scope:'participant',src:'',path:'fictional.txt',text:'Fictional opening context.\n\nFictional contradictory account.\n\nFictional uncertain ending.',annotations:[]});
 s.sessions.push({id:'unknown-duration-session',participantId:s.participants[0].id,label:'Unknown duration',duration:60,recordings:[{id:'unknown-recording',label:'Unlinked recording',offset:0,src:''}]});
 s.observations.push({...s.observations[0],id:'unknown-task',sessionId:'unknown-duration-session',task:'Unknown duration',workspaceCuts:[]});
 s.report={title:s.title,question:'What actions appear in these fictional sources?',findings:[{id:'inspection-finding',title:'Provisional interpretation to inspect',interpretation:'This provisional interpretation needs comparison with sources outside the initial clip.',items:[]}]};
 return upgradeProject(s);
}

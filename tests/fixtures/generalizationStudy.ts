import {workflowFixture} from './workflowStudy';
import {upgradeProject} from '../../prototype/projectHistory';
import {newStudy,type Study} from '../../prototype/model';
export function generalizationFixture(numericOnly=false):Study{
 if(numericOnly){const s=newStudy('SYNTHETIC · numeric instruments');s.id='test-generalization-numeric';s.participants=Array.from({length:4},(_,i)=>({id:'device-'+i,name:'Instrument '+i,group:i<2?'West':'East'}));s.datasets=[{id:'instruments',name:'Instrument readings',grain:'participant',key:'device_id',importedAt:'2026-12-31',rows:s.participants.map((p,i)=>({device_id:p.id,temperature:[0,4,8,12][i],pressure:[6,4,2,0][i],trial:i+1,state:i%2?'checked':'new'}))}];return upgradeProject(s)}
 const s=workflowFixture();s.id='test-generalization-mixed';s.title='SYNTHETIC · mixed sources';s.datasets[0].name='Field observations';
 s.participants.push({id:'person-without-tasks',name:'No task yet',group:'B'});s.datasets[0].rows.push({person_id:'person-without-tasks',score:24,missing:null});
 s.sessions.push({id:'repeat-session',participantId:s.participants[0].id,label:'Repeated test',duration:60,recordings:[]});
 s.observations.push({...s.observations[1],id:'repeat-task',sessionId:'repeat-session',participantId:s.participants[0].id,trial:2});
 s.datasets.push({id:'responses',name:'Task responses',grain:'observation',key:'task_id',importedAt:'2026-12-31',rows:s.observations.map((o,i)=>({task_id:o.id,score:[2,3,5,7,10,11,6][i],trial:i+1,comment:'Fictional row '+i}))});
 return upgradeProject(s);
}

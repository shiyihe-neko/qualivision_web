import {reportFixture} from './reportStudy';
import {upgradeProject} from '../../prototype/projectHistory';
import {analysisDependencies} from '../../prototype/analysisDependencies';
// Two people × two task types = four task instances. Entirely fictional.
export function nonAiCloseoutFixture(){
 const s=reportFixture();s.id='synthetic-nonai-closeout-20270102';s.title='SYNTHETIC ONLY · Scope and task counts';
 s.participants.push({id:'person-002',name:'Test person 2',group:'B'});
 s.sessions.push({...s.sessions[0],id:'session-2',participantId:'person-002',recordings:[]});
 s.observations=[{...s.observations[0],end:30},{...s.observations[0],id:'task-2',task:'Check options',start:30},
   {...s.observations[0],id:'task-3',participantId:'person-002',sessionId:'session-2',end:30},
   {...s.observations[0],id:'task-4',participantId:'person-002',sessionId:'session-2',task:'Check options',start:30}];
 s.evidence.push(...s.observations.slice(1).map((o,i)=>({...s.evidence[0],id:'clip-'+(i+2),observationId:o.id,start:o.start+1,end:o.start+4,recordingIds:undefined,mediaTimes:undefined,sourceAnchors:undefined})));
 s.assignments.push(...s.evidence.slice(1).map((e,i)=>({...s.assignments[0],id:'assignment-'+(i+2),evidenceId:e.id})));
 s.datasets[0].rows.push({person_id:'person-002',score:4});
 const numeric=s.analysisResults!.find(a=>a.id==='score-report')!;numeric.recipe!.settings.metric='score';
 s.report!.findings[1].interpretation='The fictional mean score is 2. Imported measurements do not depend on the Compare definition.';
 const upgraded=upgradeProject(s);
 upgraded.analysisResults=upgraded.analysisResults!.map(a=>a.recipe?{...a,dependencies:analysisDependencies(upgraded,a.recipe)}:a);
 return upgraded;
}

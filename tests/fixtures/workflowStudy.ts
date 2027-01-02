import {identityFixture} from './identityStudy';
import {upgradeProject} from '../../prototype/projectHistory';
import {captureTranscription} from '../../prototype/transcriptionReview';
import type {Study} from '../../prototype/model';

// Fictional task/score profiles, not observations or quotations from a study.
export function workflowFixture():Study{
  let s=identityFixture();s.id='test-workflow-20261231';s.title='SYNTHETIC · workflow regression';
  s.codes.push({...s.codes[0],id:'code-2',label:'Check',definition:'Checks the current result',color:'#dd8617'});
  for(let i=2;i<=6;i++){
    const id='person-00'+i,group=i<=3?'A':'B';
    s.participants.push({id,name:'Test person '+i,group});
    s.sessions.push({id:'session-'+i,participantId:id,label:'Synthetic session '+i,duration:60,recordings:[]});
    s.observations.push({id:'task-'+i,sessionId:'session-'+i,participantId:id,task:'Compare options',condition:group,trial:1,start:0,end:60,reviewed:true});
    for(let j=0;j<i;j++){
      const clip='clip-'+i+'-'+j,code=j%2?'code-2':'code-1';
      s.evidence.push({id:clip,observationId:'task-'+i,start:j*8+1,end:j*8+4,memo:'Fictional action '+j});
      s.assignments.push({id:'assignment-'+i+'-'+j,evidenceId:clip,codeId:code,codeVersion:1});
    }
    s.datasets[0].rows.push({person_id:id,score:[0,0,4,7,12,16,20][i],missing:null});
  }
  // Two alternative interpretations of the same first clip, without duplication
  // into the primary analytical reading or forced mutual exclusion elsewhere.
  s.codingPlans=[{id:'plan-more-checking',book:'Main',name:'More checking',edits:[{id:'plan-edit-1',observationId:'task-1',source:'assignment-1',marks:[
    {clip:{...s.evidence[0],id:'alternate-clip-1'},tag:{id:'alternate-assignment-1',evidenceId:'alternate-clip-1',codeId:'code-2',codeVersion:1}}
  ]}]}];
  s=upgradeProject(s);
  const request=captureTranscription(s,'video-1',{endpoint:'https://synthetic-transcription.invalid',model:'SYNTHETIC FIXTURE · no model call',language:'en'},'synthetic-saved-draft');
  s.aiReviews=[{...request,at:'2026-12-31T08:00:00Z',decision:'received',draftText:'1\n00:00:01,000 --> 00:00:04,000\nFictional saved draft for review testing'}];
  return s;
}

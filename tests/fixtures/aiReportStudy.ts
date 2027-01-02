import {reportFixture} from './reportStudy';
import {appendProposalEvent,decideProposal,proposalEvent,proposalInput} from '../../prototype/aiProposals';
import {captureTranscription,reviewTranscriptions} from '../../prototype/transcriptionReview';
import {findingInputs,reviewFinding} from '../../prototype/claimDependencies';

export function aiReportFixture(){
  let s=reportFixture();s.id='synthetic-ai-report-20270101';s.title='SYNTHETIC · internal AI records and optional report statement';s.report!.title=s.title;
  const model='SYNTHETIC · no model call',endpoint='https://synthetic-adapter.invalid';
  const codebook=proposalInput(s,'codebook','PRIVATE_QA_PROMPT_47 · Suggest a fictional code','Main');
  s=appendProposalEvent(s,proposalEvent('qa-codebook','requested',model,endpoint,codebook));
  s=appendProposalEvent(s,proposalEvent('qa-codebook','received',model,endpoint,codebook,{artifact:{kind:'codebook',codes:[{label:'Reconsider',definition:'Fictional AI draft definition',kind:'interval'}]}}));
  s=decideProposal(s,'qa-codebook','accept',{kind:'codebook',codes:[{label:'Reconsider',definition:'Human revised fictional definition',kind:'interval'}]});
  const analysis=proposalInput(s,'analysis','PRIVATE_QA_PROMPT_47 · Check this fictional source','Main','task-1',true);
  s=appendProposalEvent(s,proposalEvent('qa-pending','received',model,endpoint,analysis,{artifact:{kind:'critique',text:'Unverified fictional interpretation for draft review.',citations:['clip-1','script-1']}}));
  s=appendProposalEvent(s,proposalEvent('qa-failure','failed',model,endpoint,proposalInput(s,'reporting','PRIVATE_QA_PROMPT_47 · Failed request','Main'),{message:'PRIVATE_QA_ERROR_47 · Fictional timeout'}));
  const compare=proposalInput(s,'comparison','PRIVATE_QA_PROMPT_47 · Alternative explanation','Main');
  s=appendProposalEvent(s,proposalEvent('qa-rejected','received',model,endpoint,compare,{artifact:{kind:'critique',text:'Fictional rejected explanation',citations:[]}}));
  s=decideProposal(s,'qa-rejected','reject');
  const request=captureTranscription(s,'video-1',{model,endpoint,language:'en'},'qa-transcript');
  const original='1\n00:00:01,000 --> 00:00:04,000\nPRIVATE_QA_TRANSCRIPT_47 · Fictional words';
  s=reviewTranscriptions(s,[{request,original,text:original+' reviewed'}],true).study;
  for(const f of s.report!.findings)s=reviewFinding(s,f.id,findingInputs(s,f));
  return s;
}

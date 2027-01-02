import type {Study} from './model';
import type {AIProposalEvent} from './aiProposals';
import type {Decision} from './projectHistory';
import {stageIds,type Stage} from './assistance';
import type {ReportContent} from './reporting';

export const aiStageNames:Record<Stage,string>={preparation:'data preparation',codebook:'codebook drafting',coding:'coding proposals',comparison:'comparison assistance',analysis:'analysis assistance',reporting:'report assistance'};
export type AIActivity={kind:'proposal';id:string;events:AIProposalEvent[]}|{kind:'transcription';id:string;events:Decision[]};
// Keep original journals intact. These are read-only views, not a new audit store.
export function projectAIActivities(study:Study):AIActivity[]{
  const proposals=new Map<string,AIProposalEvent[]>(),transcripts=new Map<string,Decision[]>();
  for(const e of study.aiProposals??[])proposals.set(e.run,[...proposals.get(e.run)??[],e]);
  for(const e of study.aiReviews??[])transcripts.set(e.interaction,[...transcripts.get(e.interaction)??[],e]);
  return [...proposals].map(([id,events]):AIActivity=>({kind:'proposal',id,events})).concat(
    [...transcripts].map(([id,events]):AIActivity=>({kind:'transcription',id,events})));
}
const terminal=['accepted','edited','rejected','declined'];
export function activityState(activity:AIActivity){
  const states=activity.kind==='proposal'?activity.events.map(e=>e.event):activity.events.map(e=>e.decision);
  const decision=states.findLast(s=>terminal.includes(s));
  if(decision)return decision==='declined'?'rejected':decision as 'accepted'|'edited'|'rejected';
  if(states.includes('received')||states.includes('draft-saved'))return 'pending';
  const last=states.at(-1);
  return last==='failed'||last==='canceled'?last:'incomplete';
}
// Only fixed vocabulary and counts may enter an optional report statement.
// Never copy prompts, source text, IDs, endpoints, errors or arbitrary model names.
export type AIUsageSummary={version:1;activities:number;stages:Stage[];accepted:number;edited:number;rejected:number;pending:number;failed:number;canceled:number;incomplete:number};
const counts=['accepted','edited','rejected','pending','failed','canceled','incomplete'] as const;
export function aiUsageSummary(study:Study):AIUsageSummary{
  const activities=projectAIActivities(study),stages=new Set<Stage>();
  const summary:AIUsageSummary={version:1,activities:activities.length,stages:[],accepted:0,edited:0,rejected:0,pending:0,failed:0,canceled:0,incomplete:0};
  for(const a of activities){
    summary[activityState(a)]++;
    stages.add(a.kind==='proposal'?a.events[0].input.stage:'preparation');
  }
  summary.stages=stageIds.filter(s=>stages.has(s));
  return summary;
}
export function validAIUsageSummary(raw:unknown):raw is AIUsageSummary{
  const v=raw as AIUsageSummary;
  return !!v&&v.version===1&&Number.isSafeInteger(v.activities)&&v.activities>=0&&Array.isArray(v.stages)&&
    v.stages.every(s=>stageIds.includes(s))&&new Set(v.stages).size===v.stages.length&&
    counts.every(k=>Number.isSafeInteger(v[k])&&v[k]>=0)&&counts.reduce((n,k)=>n+v[k],0)===v.activities&&
    (v.activities===0?v.stages.length===0:v.stages.length>0)&&
    Object.keys(v).every(k=>['version','activities','stages',...counts].includes(k));
}
export function aiUseStatement(summary:AIUsageSummary){
  if(!summary.activities)return 'No AI activity is recorded in this project. This statement covers activity recorded in QualiVision only.';
  const decisions=[summary.accepted&&`${summary.accepted} accepted without edits`,summary.edited&&`${summary.edited} edited and accepted`,summary.rejected&&`${summary.rejected} rejected`,summary.pending&&`${summary.pending} awaiting a decision`].filter(Boolean);
  return `Project records contain AI requests or drafts for ${summary.stages.map(s=>aiStageNames[s]).join(', ')}.`+
    (decisions.length?` Recorded human review: ${decisions.join('; ')}.`:' No human acceptance is recorded.')+
    ' This is a project-level summary, not attribution of every finding. Acceptance does not establish correctness. Detailed inputs, drafts and decisions are retained in the project.';
}
export function reportWithAIStatement(doc:ReportContent,summary:AIUsageSummary|undefined,include=false):ReportContent{
  const {aiStatement:_,...content}=doc;
  return include&&summary?{...content,aiStatement:aiUseStatement(summary)}:content;
}

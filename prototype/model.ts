import {validAIProposals,type AIProposalEvent} from './aiProposals';
import {validDependencyManifest,type DependencyManifest} from './analysisDependencies';
import {validOperations,type ProjectOperation} from './projectCommands';
import {validIdentities,type BookIdentity,type MeasureIdentity} from './identityRegistry';
import {validSources,type SourceAnchor,type SourceVersion} from './sourceVersions';
import {validTimeDefinition} from './measureDefinitions';
import {validPlanComparison} from './planImpact';
import {validComparisonInputs,type ComparisonInputs} from './comparisonInputs';
import {validInspections,type InspectionRecord} from './evidenceInspection';
import {validFindingReview,type FindingReview} from './claimDependencies';
import {validReportedValues,type ReportedValue} from './reportChecks';
import {validSentenceChecks,type SentenceCheck} from './sentenceReview';
import {validFrozenReports,type FrozenReport} from './reportVersions';
import {validRecipe,type ReportRecipe} from './reportRecipe';
import {validClusterSets,type ClusterSet} from './clusterGroups';
import {workspaceLength} from './workspaceCuts';
import {bookOf,streamKey} from './codeGroups';
import {scopeNames,roleNames,Placement} from './scopes';
export type Page = 'compare' | 'workspace' | 'codes' | 'data' | 'analysis' | 'ai' | 'guide';
export type Row = Record<string, string | number | boolean | null>;
export const personLabel=(p:Participant)=>p.name&&p.name!==p.id?p.name+' · '+p.id:p.id;
export interface Participant { conditionOutcomes?:{condition:string;conditionLabel?:string;value:Outcome}[]; sharedOutcome?: Outcome; id: string; name: string; group: string; tags?: string[] }
export interface Recording { sourceId?:string; sourceRevision?:string; id: string; label: string; src: string; offset: number; kind?: 'video' | 'audio'; fileKey?: string; path?: string; duration?: number }
export interface Session { id: string; participantId: string; label: string; duration: number; recordings: Recording[]; tags?: string[] }
export type MaterialKind = 'video' | 'audio' | 'image' | 'text' | 'pdf' | 'file';
export type MaterialRole = 'primary' | 'reference' | 'transcript';
export interface MaterialAnnotation { anchor?:SourceAnchor; observationIds?:string[]; assignmentIds?:string[]; customTime?:boolean; taskId?:string; assignmentId?:string; codeId?:string; codeVersion?:number; cueId?:string; from?:number; to?:number; id: string; text: string; quote?: string; start?: number; end?: number }
export interface Material extends Partial<Omit<Placement, "recordingTarget">> {
  sourceId?:string; sourceRevision?:string; cueIds?:string[]; recordingAnchor?:SourceAnchor;
  // Plain-text line offsets and original recording seconds, independent of the source file.
  passageTimes?:{offset:number;seconds:number}[];
  outcomeNote?:string; scopeCondition?:string; scopeConditionLabel?:string; scopeRecordingId?:string; scopeObservationId?:string; taskReference?:boolean; interviewOutcome?:boolean; interview?:boolean; id: string; participantId: string; sessionId?: string; label: string; path: string; kind: MaterialKind; role: MaterialRole; src: string; fileKey?: string; duration?: number; text?: string; context?: 'task' | 'independent'; textMode?: 'timed' | 'static'; transcriptSessionId?: string; recordingId?: string; transcriptOrigin?: 'uploaded' | 'ai'; annotations?: MaterialAnnotation[] }
export interface Outcome {
  name?: string;
  colors: string[];
  materialId?: string;
  note: string;
  evidenceIds: string[];
}
export interface StreamReview {carried?:boolean;recheck?:boolean;stream:string;complete:boolean;at?:string;versions:{id:string;version:number}[]}
export interface Observation { awaitingMaterials?:boolean; workspaceCuts?:{start:number;end:number}[]; streamReviews?:StreamReview[]; additionalSubmissions?: {id:string;value:Outcome}[]; conditionLabel?:string; cameraOutcomes?: Record<string,Outcome>; order?: number; outcome?: Outcome; id: string; sessionId: string; participantId: string; task: string; condition: string; trial: number; start: number; end: number; reviewed: boolean }
export interface Code { bookId?:string; textSources?:("Transcript"|"Interview"|"Other text")[]; textOnly?:boolean; deletedAt?:string; synthesizedFrom?:string[]; variantOf?:{id:string;version:number}; alternativeOf?:{id:string;version:number}; book?:string; stream?: string; id: string; label: string; definition: string; color: string; kind: 'point' | 'interval'; parentId?: string; archived: boolean; version: number }
export interface Evidence {
  sourceAnchors?:SourceAnchor[];
  excerpt?: {start:number;end:number;recordingId:string;title:string};
  linkedMaterialIds?: string[];
  id: string; observationId: string; start: number; end?: number; memo: string; recordingIds?: string[]; mediaTimes?: { recordingId: string; start: number; end?: number }[] }
export type ClipRelation={id:string;kind:'choice'|'keep';rank:number};
export type ClipEvent={id:string;action:string;at:string;task:string;items:{groupId?:string;assignmentId?:string;clipId?:string;replacementId?:string;replacementLabel?:string;codeId:string;label:string;start:number;end?:number;source?:string}[]};
export type ClipReviewDecision={
  action:'pending'|'apply'|'keep'|'replace';at:string;
  fromId:string;fromVersion:number;toId:string;toVersion:number;
};
export interface Assignment { reviewLog?:ClipReviewDecision[]; relation?:ClipRelation; primaryForClip?:boolean; alternative?:{codeId:string;codeVersion:number}; id: string; evidenceId: string; codeId: string; codeVersion: number }
export interface Revision { merge?:{targetId:string;targetLabel:string}; id: string; codeId: string; at: string; reason: string; before: Code | null; after: Code }
export type DatasetCellEdit={id:string;rowKey:string;column:string;before:Row[string];after:Row[string];reason:string;at:string;actor:'local'};
export interface Dataset { measures?:MeasureIdentity[]; edits?:DatasetCellEdit[]; id: string; name: string; grain: 'participant' | 'observation'; key: string; rows: Row[]; importedAt: string }
export interface Transcript { id: string; sessionId: string; start: number; end: number; text: string; source: 'sample' | 'ai'; recordingId?: string }
export type ReportRef={id:string;counter?:boolean;caption?:string};
export type Finding={id:string;title:string;interpretation:string;items:ReportRef[];excluded?:boolean;review?:FindingReview;values?:ReportedValue[];sentenceChecks?:SentenceCheck[]};
export type ReportDraft={title:string;question:string;findings:Finding[]};
export type EvidenceSnapshot={codeId?:string;codeVersion?:number;sourceAnchors?:SourceAnchor[];source:string;recordId:string;participant:string;task:string;range:string;quote:string;observationId?:string;start?:number;recordingIds?:string[]};
export type ReviewZone={x:number;y:number;w:number;h:number;field:'code'|'pair';value:string};
export type ReviewMark={codeId?:string;codeVersion?:number;clipId:string;trial?:number;run:string;participant:string;task:string;start:number;end?:number;recordings:string[];code:string;stream:string;definition:string;pair?:string};
export type EvidenceOrigins={zones?:ReviewZone[];marks?:ReviewMark[];participants:string[];tasks:string[];clips:string[]};
export type AnalysisResult={inspectionId?:string;comparisonInputs?:ComparisonInputs;reviewedAt?:string;dependencies?:DependencyManifest;recipe?:ReportRecipe;origins?:EvidenceOrigins;evidence?:EvidenceSnapshot;method?:string;preliminary?:boolean;coverage?:string;definition?:string;restricted?:boolean;id:string;title:string;scope:string;note:string;created:string;rows:Row[];image?:string};
export interface SavedView { planComparison?:import('./planImpact').PlanComparison; measureIds?:string[]; bookId?:string; streamBookId?:string; timeDefinition?:import('./measureDefinitions').TimeDefinition; swappedTasks?:string[]; timelineOrder?:string[]; builder?:import('./chartBuilder').Builder; editor?:'builder'|'dsl'|'sql'; participantIds?:string[]; taskNames?:string[]; requireAllTasks?:boolean; conditionNames?:string[]; preview?:boolean; readings?:[string,string][]; bookFilter?:string; plans?:[string,string][]; stream?: string; id: string; name: string; group: string; metric: string; participant: string; task: string; condition: string; weighting: string; codeId: string; datasetId: string; spec: string; query: string; tag?: string; tags?: string[] }
export interface WorkspaceNote {sourceAnchors?:SourceAnchor[];id:string;participantId:string;observationId?:string;recordingIds?:string[];start?:number;end?:number;text:string}
export interface AlternativeBook {
  name:string; source:string; scope:'code'|'book'; mode:'empty'|'copy'; at:string; reason:string;
}
export type VersionMark={clip:Evidence;tag:Assignment};
export type VersionTask={observationId:string;fill:boolean;reviewed:boolean;marks:[VersionMark[],VersionMark[]];at:string};
export type StreamPair={kind?:"coders"|"clips";id:string;stream:string;labels:[string,string];tasks:VersionTask[]};
export type PlanEdit={id:string;observationId:string;source?:string;marks:VersionMark[]};
export type CodingPlan={id:string;book:string;name:string;primary?:boolean;edits:PlanEdit[]};
export type DisplayNames = Partial<Record<'participants'|'tasks'|'files',Record<string,string>>>;
export const alias=(names:Record<string,string>|undefined,key:string)=>names&&Object.hasOwn(names,key)?names[key]:undefined;
// Display names are resolved at render time. Keys, joins and imported paths stay unchanged.
export function participantLabels(people:Study['participants']){
  const names=new Map(people.map(p=>[p.id,p.name?.trim()||p.id]));
  const seen=new Set<string>(),duplicates=new Set<string>();
  for(const name of names.values()){
    if(seen.has(name))duplicates.add(name);
    seen.add(name);
  }
  for(const [id,name] of names)if(duplicates.has(name)&&id!==name)names.set(id,name+' · '+id);
  return names;
}
export function participantLabel(study:Study,id:string){
  const name=study.participants.find(p=>p.id===id)?.name?.trim();
  if(!name||name===id)return id;
  return study.participants.some(p=>p.id!==id&&(p.name?.trim()||p.id)===name)?name+' · '+id:name;
}
export const taskLabel=(study:Study,task:string)=>alias(study.taskAliases,task)||task;
export interface Study {
  evidenceInspections?:InspectionRecord[];
  reportVersions?:FrozenReport[];
  operations?:ProjectOperation[];
  identityVersion?:1; books?:BookIdentity[]; sourceVersions?:SourceVersion[];
  aiReviews?:import('./projectHistory').Decision[];
  aiProposals?:AIProposalEvent[];
  clusterSets?:ClusterSet[];
  codebookModel?:1;
  taskAliases?:Record<string,string>;
  clipEvents?:ClipEvent[];
  // Import provenance only. These IDs never participate in active clip relationships.
  legacyKeptMarks?:{assignmentId:string;groupId:string;rank:number}[];
  codingPlans?:CodingPlan[];
  editingPlan?:string;
  streamPairs?:StreamPair[];
  alternativeBooks?: AlternativeBook[];
  workspaceNotes?: WorkspaceNote[];
  assignmentDraft?: import('./assignment').Batch;
  assignmentTemplate?: {tasks:string[]; slots:Record<string,import('./assignment').Slot>};
  schemaVersion: 1; id: string; title: string; subtitle: string; template?: 'sessions' | 'tasks';
  participants: Participant[]; sessions: Session[]; observations: Observation[]; codes: Code[];
  evidence: Evidence[]; assignments: Assignment[]; revisions: Revision[]; datasets: Dataset[];
  transcripts: Transcript[]; views: SavedView[]; analysisResults?:AnalysisResult[]; report?:ReportDraft; materials?: Material[];
}
export function conditionTitle(study:Study){
  const labels=new Set(study.observations.filter(o=>o.condition!=='Unspecified').map(o=>o.conditionLabel||'Condition'));
  return labels.size===1?[...labels][0]:'Condition';
}
export function newStudy(name:string):Study{
  if(!name.trim())throw Error('Enter a project name.');
  return {
    schemaVersion:1,codebookModel:1,id:'project-'+crypto.randomUUID(),title:name.trim(),subtitle:'',
    participants:[],sessions:[],observations:[],codes:[],evidence:[],assignments:[],
    revisions:[],datasets:[],transcripts:[],views:[],materials:[],
  };
}
export const uid = (prefix: string) => `${prefix}_${crypto.randomUUID()}`;
export const clock = (value: number) => `${Math.floor(value / 60).toString().padStart(2, '0')}:${Math.floor(value % 60).toString().padStart(2, '0')}`;
export const download = (name: string, content: string, type = 'text/plain') => {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
export function toCsv(rows: Row[]) {
  if (!rows.length) return '';
  const columns = [...new Set(rows.flatMap(Object.keys))];
  const escape = (v: unknown) => `"${String(v ?? '').replaceAll('"', '""')}"`;
  return '\uFEFF' + [columns.map(escape).join(','), ...rows.map(r => columns.map(k => escape(r[k])).join(','))].join('\r\n');
}
export function parseCsv(text: string): Row[] {
  const records: string[][] = []; let row: string[] = [], field = '', quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') { if (quoted && text[i + 1] === '"') { field += '"'; i++; } else if (quoted || !field.length) quoted = !quoted; else throw new Error("Invalid CSV quoting."); }
    else if (c === ',' && !quoted) { row.push(field); field = ''; }
    else if ((c === '\n' || c === '\r') && !quoted) { if (c === '\r' && text[i + 1] === '\n') i++; row.push(field); if (row.some(v => v.trim())) records.push(row); row = []; field = ''; }
    else field += c;
  }
  if (quoted) throw new Error("Unclosed quote in CSV.");
  row.push(field); if (row.some(v => v.trim())) records.push(row);
  if (records.length < 2) throw new Error("CSV needs a header and at least one data row.");
  const headers = records.shift()!.map(v => v.trim());
  if (headers.some(v => !v) || new Set(headers).size !== headers.length) throw new Error("Column names must be nonempty and unique.");
  if (headers.some(v => ['__proto__', 'prototype', 'constructor'].includes(v))) throw new Error("This column name is not supported.");
  return records.map((values, i) => {
    if (values.length !== headers.length) throw new Error(`Row  ${i + 2}  has a different number of columns than the header.`);
    return Object.fromEntries(headers.map((h, n) => {
      const s = values[n].trim();
      // Identifiers stay text, including 001. Only canonical numeric literals become numbers.
      return [h, !s ? null : /^-?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(s) && !/(?:^id$|_id$)/i.test(h) ? Number(s) : s];
    }));
  });
}
export function validateDataset(study: Study, rows: Row[], grain: Dataset['grain'], key: string) {
  const valid = new Set(grain === 'participant' ? study.participants.map(p => p.id) : study.observations.map(o => o.id));
  const seen = new Set<string>(), duplicates: string[] = [], unmatched: string[] = [];
  rows.forEach(row => { const value = String(row[key] ?? ''); if (seen.has(value)) duplicates.push(value); seen.add(value); if (!valid.has(value)) unmatched.push(value || "(empty)"); });
  return { duplicates: [...new Set(duplicates)], unmatched: [...new Set(unmatched)], matched: rows.filter(row => valid.has(String(row[key] ?? ''))).length };
}
export function isStudy(value: unknown): value is Study {
  try {
  if (!value || typeof value !== 'object') return false;
  const s = value as Study;
  if (s.schemaVersion !== 1 || typeof s.id !== 'string' || typeof s.title !== 'string' || typeof s.subtitle !== 'string' || (s.template!==undefined&&!['sessions', 'tasks'].includes(s.template))) return false;
  if (![s.participants, s.sessions, s.observations, s.codes, s.evidence, s.assignments, s.revisions, s.datasets, s.transcripts, s.views].every(Array.isArray)) return false;
  if(s.assignments.some(a=>a.reviewLog!==undefined&&(!Array.isArray(a.reviewLog)||a.reviewLog.some(d=>
    !['pending','apply','keep','replace'].includes(d.action)||typeof d.at!=='string'||
    typeof d.fromId!=='string'||typeof d.toId!=='string'||!Number.isInteger(d.fromVersion)||d.fromVersion<1||
    !Number.isInteger(d.toVersion)||d.toVersion<1))))return false;
  if(s.observations.some(o=>o.workspaceCuts!==undefined&&(!Array.isArray(o.workspaceCuts)||o.workspaceCuts.some(c=>
    !Number.isFinite(c.start)||!Number.isFinite(c.end)||c.start<o.start||c.end>o.end||c.start>=c.end)||
    (o.workspaceCuts.length>0&&workspaceLength(o)<=0))))return false;
  if(s.observations.some(o=>o.streamReviews!==undefined&&(!Array.isArray(o.streamReviews)||o.streamReviews.some(r=>
    (r.carried!==undefined&&typeof r.carried!=='boolean')||(r.recheck!==undefined&&typeof r.recheck!=='boolean')||typeof r.stream!=='string'||typeof r.complete!=='boolean'||(r.at!==undefined&&typeof r.at!=='string')||
    !Array.isArray(r.versions)||!r.versions.every(c=>typeof c.id==='string'&&Number.isInteger(c.version)&&c.version>0)))))return false;
  if(s.observations.some(o=>o.conditionLabel!==undefined&&typeof o.conditionLabel!=='string'))return false;
  for(const names of [s.taskAliases,s.assignmentDraft?.names?.participants,s.assignmentDraft?.names?.tasks,s.assignmentDraft?.names?.files]){
    if(names!==undefined&&(!names||typeof names!=='object'||Array.isArray(names)||Object.values(names).some(n=>typeof n!=='string'||!n.trim()||n.length>140)))return false;
  }
  if (s.assignmentDraft && (!Array.isArray(s.assignmentDraft.sources) || !Array.isArray(s.assignmentDraft.tasks)
    || !s.assignmentDraft.sequences || !s.assignmentDraft.sources.every(f=>typeof f.path==='string' && typeof f.participant==='string' && typeof f.target==='string' && typeof f.id==='string'))) return false;
  if (s.assignmentTemplate && (!Array.isArray(s.assignmentTemplate.tasks)||!s.assignmentTemplate.slots)) return false;
  const unique = (rows: { id: string }[]) => rows.every(r => typeof r?.id === 'string') && new Set(rows.map(r => r.id)).size === rows.length;
  if (![s.participants, s.sessions, s.observations, s.codes, s.evidence, s.assignments, s.datasets].every(unique)) return false;
  if(s.aiReviews!==undefined&&(!Array.isArray(s.aiReviews)||s.aiReviews.some(r=>!r||r.operation!=='transcribe-v1'||
    typeof r.model!=='string'||typeof r.recordingId!=='string'||typeof r.interaction!=='string'||!Number.isFinite(Date.parse(r.at))||
    !['requested','received','draft-saved','failed','canceled','accepted','edited','declined'].includes(r.decision)||(r.materialId!==undefined&&typeof r.materialId!=='string')||(r.provider!==undefined&&typeof r.provider!=='string')||(r.language!==undefined&&typeof r.language!=='string')||(r.estimate!==undefined&&(!r.estimate||typeof r.estimate.currency!=='string'||!Number.isFinite(r.estimate.cost)||r.estimate.cost<0||typeof r.estimate.basis!=='string')))))return false;
  if(s.aiReviews?.some(r=>(r.draftText!==undefined&&typeof r.draftText!=='string')||(r.reviewedText!==undefined&&typeof r.reviewedText!=='string')||
    (r.source!==undefined&&(!r.source||r.source.version!==1||['projectId','sessionId','recordingId','sourceId','revision'].some(k=>typeof (r.source as Record<string,unknown>)[k]!=='string')||
      !Number.isFinite(r.source.offset)||!Number.isFinite(r.source.duration)||r.source.duration<=0||r.source.recordingId!==r.recordingId))))return false;
  if(!validClusterSets(s.clusterSets,new Set(s.participants.map(p=>p.id))))return false;
  if (!s.participants.every(p => typeof p.name === 'string' && typeof p.group === 'string')) return false;
  if (!s.participants.every(p => p.tags === undefined || Array.isArray(p.tags) && p.tags.every(t => typeof t === 'string'))) return false;
  if (s.materials !== undefined && (!Array.isArray(s.materials) || !unique(s.materials) || !s.materials.every(m => m && s.participants.some(p => p.id === m.participantId) && (!m.sessionId || s.sessions.some(x => x.id === m.sessionId && x.participantId === m.participantId)) && ['video', 'audio', 'image', 'text', 'pdf', 'file'].includes(m.kind) && ['primary', 'reference', 'transcript'].includes(m.role) && typeof m.label === 'string' && typeof m.path === 'string' && typeof m.src === 'string' && !m.src.startsWith('blob:') && (m.text === undefined || typeof m.text === 'string')))) return false;
  if (s.materials?.some(m=>m.passageTimes!==undefined&&(!Array.isArray(m.passageTimes)||
    m.passageTimes.some(t=>!t||!Number.isInteger(t.offset)||t.offset<0||t.offset>=(m.text?.length??0)||!Number.isFinite(t.seconds)||t.seconds<0))))return false;
  if (s.materials?.some(m => (m.textMode !== undefined && !['timed', 'static'].includes(m.textMode)) || (m.transcriptSessionId !== undefined && !s.sessions.some(x => x.id === m.transcriptSessionId && x.id === m.sessionId && x.participantId === m.participantId)) || (m.annotations !== undefined && (!Array.isArray(m.annotations) || !unique(m.annotations) || !m.annotations.every(a => typeof a.text === 'string' && (a.quote === undefined || typeof a.quote === 'string') && (a.start === undefined || Number.isFinite(a.start) && a.start >= 0) && (a.end === undefined || a.start !== undefined && Number.isFinite(a.end) && a.end > a.start)))))) return false;
  if (s.materials?.some(m => m.recordingId !== undefined && (m.kind !== 'text' || !s.sessions.some(x => x.id === m.sessionId && x.participantId === m.participantId && x.recordings.some(r => r.id === m.recordingId))))) return false;
  if (s.materials?.some(m=>m.interviewOutcome!==undefined&&(typeof m.interviewOutcome!=='boolean'||(m.interviewOutcome&&(!m.interview||m.kind!=='text'||!!m.recordingId||!!m.transcriptSessionId)))))return false;
  if(s.materials?.some(m=>
    (m.outcomeNote!==undefined&&typeof m.outcomeNote!=='string')||
    (m.submissionName!==undefined&&typeof m.submissionName!=='string')||
    (m.materialRole!==undefined&&!Object.hasOwn(roleNames,m.materialRole))||
    (m.asOutcome!==undefined&&typeof m.asOutcome!=='boolean')||
    (m.scope!==undefined&&!Object.hasOwn(scopeNames,m.scope))||
    (m.scopeConditionLabel!==undefined&&(typeof m.scopeConditionLabel!=='string'||!m.scopeConditionLabel.trim()))||
    (m.scope==='condition'&&(typeof m.scopeCondition!=='string'||!m.scopeCondition.trim()||!!m.sessionId))||
    (m.scope==='participant'&&!!m.sessionId)||
    (m.scope==='task'&&!m.sessionId)||
    (m.scopeObservationId&&!s.observations.some(o=>o.id===m.scopeObservationId&&o.sessionId===m.sessionId&&o.participantId===m.participantId))||
    (m.scope==='recording'&&!s.sessions.some(x=>x.id===m.sessionId&&x.recordings.some(r=>r.id===(m.scopeRecordingId??m.recordingId))))
  ))return false;
  const validShared=(v:Outcome,pid:string,taskId?:string)=>Array.isArray(v.colors)&&v.colors.every(c=>/^#[a-f0-9]{6}$/i.test(c))&&typeof v.note==='string'&&Array.isArray(v.evidenceIds)&&
    (taskId?new Set(v.evidenceIds).size===v.evidenceIds.length&&v.evidenceIds.every(id=>s.evidence.some(e=>e.id===id&&e.observationId===taskId)):!v.evidenceIds.length)&&
    (v.materialId===undefined||s.materials?.some(m=>m.id===v.materialId&&m.participantId===pid&&['text','image','pdf'].includes(m.kind)&&!m.recordingId&&!m.transcriptSessionId));
  if (s.participants.some(p=>p.sharedOutcome&&!validShared(p.sharedOutcome,p.id)))return false;
  if(s.participants.some(p=>p.conditionOutcomes!==undefined&&(!Array.isArray(p.conditionOutcomes)||
    p.conditionOutcomes.some((c,i,list)=>!c||typeof c.condition!=='string'||!c.condition.trim()||!c.value||
      (c.conditionLabel!==undefined&&(typeof c.conditionLabel!=='string'||!c.conditionLabel.trim()))||
      list.findIndex(other=>other?.condition===c.condition&&(!other.conditionLabel||!c.conditionLabel||other.conditionLabel===c.conditionLabel))!==i||!validShared(c.value,p.id)))))return false;
  if (s.observations.some(o=>o.cameraOutcomes&&Object.entries(o.cameraOutcomes).some(([id,v])=>
    !validShared(v,o.participantId,o.id)||!s.sessions.some(x=>x.id===o.sessionId&&x.recordings.some(r=>r.id===id)))))return false;
  if(s.codes.some(c=>c.textOnly!==undefined&&typeof c.textOnly!=='boolean'))return false;
  if(s.codes.some(c=>c.textSources!==undefined&&(!Array.isArray(c.textSources)||c.textOnly&&!c.textSources.length||!c.textSources.every(v=>['Transcript','Interview','Other text'].includes(v)))))return false;
  if(s.materials?.some(m=>m.annotations?.some(a=>
    (a.observationIds!==undefined&&(!Array.isArray(a.observationIds)||!a.observationIds.every(id=>typeof id==='string'&&id.length)))||
    (a.assignmentIds!==undefined&&(!Array.isArray(a.assignmentIds)||!a.assignmentIds.every(id=>typeof id==='string'&&id.length)))||
    (a.customTime!==undefined&&(typeof a.customTime!=='boolean'||a.customTime&&(a.start===undefined||a.end===undefined))))))return false;
  if(s.materials?.some(m=>m.annotations?.some(a=>(a.taskId!==undefined&&typeof a.taskId!=='string')||(a.assignmentId!==undefined&&typeof a.assignmentId!=='string'))))return false;
  if (s.materials?.some(m=>m.annotations?.some(a=>a.codeId!==undefined&&!s.codes.some(c=>c.id===a.codeId&&a.codeVersion&&a.codeVersion<=c.version))))return false;
  if(s.workspaceNotes&&(!Array.isArray(s.workspaceNotes)||!unique(s.workspaceNotes)||!s.workspaceNotes.every(n=>{
    if(typeof n.text!=='string'||!s.participants.some(p=>p.id===n.participantId))return false;
    if(n.start===undefined)return !n.observationId&&!n.recordingIds&&n.end===undefined;
    const o=s.observations.find(x=>x.id===n.observationId&&x.participantId===n.participantId);
    const sess=s.sessions.find(x=>x.id===o?.sessionId);
    return !!o&&Number.isFinite(n.start)&&n.start>=o.start&&n.start<=o.end&&(n.end===undefined||Number.isFinite(n.end)&&n.end>n.start&&n.end<=o.end)&&
      !!n.recordingIds?.length&&n.recordingIds.every(id=>sess?.recordings.some(r=>r.id===id));
  })))return false;
  if (!s.observations.every(o => {
    const extras=o.additionalSubmissions??[];
    if(!Array.isArray(extras)||!unique(extras)||extras.some(x=>!x.value))return false;
    const results=[...(o.outcome===undefined?[]:[o.outcome]),...extras.map(x=>x.value)];
    const files=results.flatMap(v=>v?.materialId?[v.materialId]:[]);
    if(new Set(files).size!==files.length)return false;
    return results.every(result=>!!result&&(result.name===undefined||typeof result.name==='string')&&
      typeof result.note === 'string' && Array.isArray(result.colors)
      && result.colors.every(c => typeof c === 'string' && /^#[a-f0-9]{6}$/i.test(c))
      && (result.materialId === undefined || s.materials?.some(m => m.id === result.materialId
        && m.participantId === o.participantId && ['image','pdf','text'].includes(m.kind)))
      && Array.isArray(result.evidenceIds) && new Set(result.evidenceIds).size === result.evidenceIds.length
      && result.evidenceIds.every(id => s.evidence.some(e => e.id === id && e.observationId === o.id)));
  })) return false;
  if(s.alternativeBooks!==undefined){
    const books=s.alternativeBooks;
    if(!Array.isArray(books)||books.some(b=>!b||typeof b.name!=='string'||!b.name.trim()||typeof b.source!=='string'||
      typeof b.at!=='string'||typeof b.reason!=='string'||!['code','book'].includes(b.scope)||!['empty','copy'].includes(b.mode)||
      !s.codes.some(c=>bookOf(c)===b.name&&c.alternativeOf))||new Set(books.map(b=>b.name)).size!==books.length)return false;
    const known=new Set(s.codes.map(bookOf).filter(name=>!books.some(b=>b.name===name)));
    for(const b of books){if(!known.has(b.source))return false;known.add(b.name)}
  }
  if(s.clipEvents!==undefined&&(!Array.isArray(s.clipEvents)||!s.clipEvents.every(e=>typeof e.id==='string'&&typeof e.at==='string'&&typeof e.task==='string'&&typeof e.action==='string'&&Array.isArray(e.items)&&e.items.every(i=>[i.groupId,i.assignmentId,i.clipId,i.replacementId,i.replacementLabel,i.source].every(v=>v===undefined||typeof v==='string')&&typeof i.codeId==='string'&&typeof i.label==='string'&&Number.isFinite(i.start)&&(i.end===undefined||Number.isFinite(i.end))))))return false;
  if(s.legacyKeptMarks!==undefined&&(!Array.isArray(s.legacyKeptMarks)||!s.legacyKeptMarks.every(m=>
    m&&typeof m.assignmentId==='string'&&typeof m.groupId==='string'&&Number.isInteger(m.rank)&&m.rank>=0)))return false;
  const rels=new Map<string,{task:string;book:string;kind:string;ranks:Set<number>}>();
  for(const a of s.assignments){
    const r=a.relation;if(r===undefined)continue;
    const task=s.evidence.find(e=>e.id===a.evidenceId)?.observationId,c=s.codes.find(x=>x.id===a.codeId);
    if(!task||!c||!r||!r.id||typeof r.id!=='string'||!['choice','keep'].includes(r.kind)||!Number.isInteger(r.rank)||r.rank<0)return false;
    const prev=rels.get(r.id)??{task,book:bookOf(c),kind:r.kind,ranks:new Set<number>()};
    if(prev.task!==task||prev.book!==bookOf(c)||prev.kind!==r.kind||prev.ranks.has(r.rank))return false;
    prev.ranks.add(r.rank);rels.set(r.id,prev);
  }
  for(const c of s.codes)if(c.synthesizedFrom!==undefined&&(!Array.isArray(c.synthesizedFrom)||!c.synthesizedFrom.every(id=>id!==c.id&&s.codes.some(x=>x.id===id&&bookOf(x)===bookOf(c)))))return false;
  if(s.editingPlan!==undefined&&(typeof s.editingPlan!=='string'||!Array.isArray(s.codingPlans)||!s.codingPlans.some(p=>p?.id===s.editingPlan)))return false;
  if(s.codingPlans!==undefined){
    const plans=s.codingPlans;
    if(!Array.isArray(plans)||!unique(plans))return false;
    const main=plans.filter(p=>p.primary).map(p=>p.book);
    if(new Set(main).size!==main.length)return false;
    const planNames=new Set<string>();
    const seen=new Set([...s.assignments,...s.evidence].map(row=>row.id));
    for(const p of plans){
      if(!p.id||typeof p.book!=='string'||typeof p.name!=='string'||!p.name.trim()||
        p.primary!==undefined&&typeof p.primary!=='boolean'||!Array.isArray(p.edits)||!unique(p.edits))return false;
      const key=JSON.stringify([p.book,p.name.trim().toLowerCase()]);
      if(!p.book.trim()||p.name.trim().toLowerCase()==='original'||planNames.has(key))return false;
      planNames.add(key);
      const hidden=p.edits.filter(e=>e.source).map(e=>e.source);
      if(new Set(hidden).size!==hidden.length)return false;
      for(const edit of p.edits){
        const o=s.observations.find(o=>o.id===edit.observationId);
        const session=s.sessions.find(x=>x.id===o?.sessionId);
        if(!o||!session||!Array.isArray(edit.marks)||edit.source!==undefined&&typeof edit.source!=='string')return false;
        const source=s.assignments.find(a=>a.id===edit.source);
        if(source&&(!s.evidence.some(e=>e.id===source.evidenceId&&e.observationId===o.id)||!s.codes.some(c=>c.id===source.codeId&&bookOf(c)===p.book)))return false;
        for(const mark of edit.marks){
          if(!mark?.clip||!mark.tag)return false;
          const {clip,tag}=mark;
          const code=s.codes.find(c=>c.id===tag.codeId);
          if(tag.alternative!==undefined&&!s.codes.some(x=>x.id===tag.alternative?.codeId&&code&&code.id!==x.id&&streamKey(code)===streamKey(x)&&code.kind===x.kind&&Number.isInteger(tag.alternative.codeVersion)&&tag.alternative.codeVersion>0&&tag.alternative.codeVersion<=x.version))return false;
          if(!code||bookOf(code)!==p.book||!Number.isInteger(tag.codeVersion)||tag.codeVersion<1||tag.codeVersion>code.version||
            typeof clip.id!=='string'||typeof tag.id!=='string'||seen.has(tag.id)||seen.has(clip.id)||tag.evidenceId!==clip.id||
            clip.observationId!==o.id||typeof clip.memo!=='string'||!Number.isFinite(clip.start)||clip.start<o.start||clip.start>=o.end||
            code.kind!==(clip.end===undefined?'point':'interval')||clip.end!==undefined&&(!Number.isFinite(clip.end)||clip.end<=clip.start||clip.end>o.end)||
            clip.recordingIds!==undefined&&(!Array.isArray(clip.recordingIds)||clip.recordingIds.some(id=>!session.recordings.some(r=>r.id===id))))return false;
          seen.add(tag.id);seen.add(clip.id);
        }
      }
    }
  }
  if(s.streamPairs!==undefined&&(!Array.isArray(s.streamPairs)||!unique(s.streamPairs)||s.streamPairs.some(p=>
    (p.kind!==undefined&&p.kind!=='coders')||typeof p.stream!=='string'||!Array.isArray(p.labels)||p.labels.length!==2||p.labels.some(n=>typeof n!=='string'||!n.trim())||
    !Array.isArray(p.tasks)||new Set(p.tasks.map(t=>t.observationId)).size!==p.tasks.length||p.tasks.some(t=>
      typeof t.observationId!=='string'||typeof t.reviewed!=='boolean'||typeof t.fill!=='boolean'||typeof t.at!=='string'||
      !Array.isArray(t.marks)||t.marks.length!==2||t.marks.some(side=>!Array.isArray(side)||side.some(({clip,tag})=>
        !clip||!tag||typeof clip.id!=='string'||typeof tag.id!=='string'||tag.evidenceId!==clip.id||clip.observationId!==t.observationId||
        typeof clip.memo!=='string'||!Number.isFinite(clip.start)||(clip.end!==undefined&&(!Number.isFinite(clip.end)||clip.end<=clip.start))||
        (clip.recordingIds!==undefined&&(!Array.isArray(clip.recordingIds)||clip.recordingIds.some(id=>typeof id!=='string')))||
        !s.codes.some(c=>c.id===tag.codeId&&tag.codeVersion>0&&tag.codeVersion<=c.version)))))))return false;
  if (!s.codes.every(code => {
    if(code.deletedAt!==undefined&&(!code.archived||typeof code.deletedAt!=='string'))return false;
    if(code.variantOf!==undefined){
      let item:Code=code;
      const visited=new Set<string>();
      while(item.variantOf){
        if(visited.has(item.id))return false;
        visited.add(item.id);
        const ref=item.variantOf,base=s.codes.find(c=>c.id===ref.id);
        if(!base||!Number.isInteger(ref.version)||ref.version<1||ref.version>base.version||
          bookOf(item)!==bookOf(base))return false;
        item=base;
      }
      if(!code.variantOf)return false;
    }
    if(code.alternativeOf!==undefined){
      const ref=code.alternativeOf,branch=s.alternativeBooks?.find(b=>b.name===bookOf(code));
      if(!ref||!branch||!Number.isInteger(ref.version)||ref.version<1||
        !s.codes.some(c=>c.id===ref.id&&bookOf(c)===branch.source&&c.version>=ref.version))return false;
    }
    if (code.book!==undefined&&(typeof code.book!=='string'||!code.book.trim()))return false;
    if(code.parentId&&bookOf(code)!==bookOf(s.codes.find(c=>c.id===code.parentId)??{}))return false;
    if (code.stream !== undefined && (typeof code.stream !== 'string' || !code.stream.trim())) return false;
    if(s.codebookModel===1&&code.stream!==undefined)return false;
    const seen = new Set<string>([code.id]); let parent = code.parentId;
    while (parent) { if (seen.has(parent)) return false; seen.add(parent); parent = s.codes.find(c => c.id === parent)?.parentId; }
    return true;
  })) return false;
  if (s.observations.some(a => s.observations.some(b => a.id !== b.id && a.sessionId === b.sessionId && a.start < b.end && a.end > b.start))) return false;
  if (!s.revisions.every(r => r && typeof r.id === 'string' && typeof r.reason === 'string' && typeof r.at === 'string' && r.after && typeof r.after.label === 'string' && typeof r.after.version === 'number' && (!r.before || typeof r.before.label === 'string'))) return false;
  if (!s.transcripts.every(t => t && typeof t.text === 'string' && s.sessions.some(x => x.id === t.sessionId && t.start >= 0 && t.end > t.start && (t.recordingId ? x.recordings.some(r => r.id === t.recordingId && t.end <= (r.duration ?? x.duration + r.offset)) : t.end <= x.duration)))) return false;
  if(s.analysisResults!==undefined&&(!Array.isArray(s.analysisResults)||!s.analysisResults.every(a=>
    a&&(a.inspectionId===undefined||typeof a.inspectionId==='string')&&(a.comparisonInputs===undefined||a.comparisonInputs.data?.id===s.id&&validComparisonInputs(a.comparisonInputs))&&(a.dependencies===undefined||validDependencyManifest(a.dependencies))&&(a.recipe===undefined||validRecipe(a.recipe))&&[a.id,a.title,a.scope,a.note,a.created].every(v=>typeof v==='string')&&
    (a.origins===undefined||a.origins&&[a.origins.participants,a.origins.tasks,a.origins.clips].every(xs=>Array.isArray(xs)&&xs.every(v=>typeof v==='string')))&&
    (a.origins?.zones===undefined||Array.isArray(a.origins.zones)&&a.origins.zones.every(z=>z&&
      ['code','pair'].includes(z.field)&&typeof z.value==='string'&&[z.x,z.y,z.w,z.h].every(x=>Number.isFinite(x)&&x>=0&&x<=1)))&&
    (a.origins?.marks===undefined||Array.isArray(a.origins.marks)&&a.origins.marks.every(m=>m&&
      [m.clipId,m.run,m.participant,m.task,m.code,m.stream,m.definition].every(x=>typeof x==='string')&&
      (m.codeId===undefined||typeof m.codeId==='string')&&(m.codeVersion===undefined||Number.isInteger(m.codeVersion)&&m.codeVersion>0)&&
      (m.trial===undefined||Number.isFinite(m.trial))&&(m.pair===undefined||typeof m.pair==='string')&&Number.isFinite(m.start)&&(m.end===undefined||Number.isFinite(m.end)&&m.end>m.start)&&
      Array.isArray(m.recordings)&&m.recordings.every(x=>typeof x==='string')))&&
    [a.method,a.coverage,a.definition].every(x=>x===undefined||typeof x==='string')&&
    [a.restricted,a.preliminary].every(x=>x===undefined||typeof x==='boolean')&&
    (a.evidence===undefined||a.evidence&&[a.evidence.recordId,a.evidence.source,a.evidence.participant,a.evidence.range,a.evidence.task,a.evidence.quote].every(x=>typeof x==='string')&&
      (a.evidence.codeId===undefined||typeof a.evidence.codeId==='string')&&(a.evidence.codeVersion===undefined||Number.isInteger(a.evidence.codeVersion)&&a.evidence.codeVersion>0)&&
      (a.evidence.observationId===undefined||typeof a.evidence.observationId==='string')&&(a.evidence.start===undefined||Number.isFinite(a.evidence.start))&&
      (!a.evidence.recordingIds||Array.isArray(a.evidence.recordingIds)&&a.evidence.recordingIds.every(x=>typeof x==='string')))&&
    (a.image===undefined||typeof a.image==='string'&&/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(a.image))&&
    Array.isArray(a.rows)&&a.rows.every(r=>r&&typeof r==='object'&&!Array.isArray(r)&&Object.values(r).every(v=>v===null||['string','boolean','number'].includes(typeof v))))))return false;
  if(s.report!==undefined){
    const r=s.report,ids=new Set(s.analysisResults?.map(x=>x.id));
    if(!r||typeof r.title!=='string'||typeof r.question!=='string'||!Array.isArray(r.findings)||
      ids.size!==(s.analysisResults?.length??0)||!r.findings.every(f=>f&&[f.id,f.title,f.interpretation].every(k=>typeof k==='string')&&
        validReportedValues(f.values)&&validSentenceChecks(f.sentenceChecks)&&(f.review===undefined||validFindingReview(f.review))&&(f.excluded===undefined||typeof f.excluded==='boolean')&&Array.isArray(f.items)&&f.items.every(i=>i&&ids.has(i.id)&&
          (i.counter===undefined||typeof i.counter==='boolean')&&(i.caption===undefined||typeof i.caption==='string'))&&
        new Set(f.items.map(i=>i.id)).size===f.items.length)||new Set(r.findings.map(f=>f.id)).size!==r.findings.length)return false;
  }
  if (!s.views.every(v => v && (v.planComparison===undefined||validPlanComparison(v.planComparison)) && (v.timeDefinition===undefined||validTimeDefinition(v.timeDefinition)) && [v.participantIds,v.taskNames,v.conditionNames,v.swappedTasks,v.timelineOrder].every(a=>a===undefined||Array.isArray(a)&&a.every(x=>typeof x==='string')) && (v.requireAllTasks===undefined||typeof v.requireAllTasks==="boolean") && (v.preview===undefined||typeof v.preview==="boolean") && (v.bookFilter===undefined||typeof v.bookFilter==="string") && (v.readings===undefined||Array.isArray(v.readings)&&v.readings.every(row=>Array.isArray(row)&&row.length===2&&row.every(x=>typeof x==="string"))) && (v.plans===undefined||Array.isArray(v.plans)&&v.plans.every(row=>Array.isArray(row)&&row.length===2&&row.every(x=>typeof x==='string'))) && typeof v.name === 'string' && typeof v.spec === 'string' && typeof v.query === 'string' && (v.tags === undefined || Array.isArray(v.tags) && v.tags.every(t => typeof t === 'string')))) return false;
  if(!validAIProposals(s.aiProposals)||!validInspections(s.evidenceInspections))return false;
  if(!validIdentities(s)||!validSources(s)||!validOperations(s)||!validFrozenReports(s))return false;
  return s.sessions.every(x => s.participants.some(p => p.id === x.participantId) && Number.isFinite(x.duration) && (x.duration > 0 || (x.duration===0 && x.recordings.length===0)) && Array.isArray(x.recordings) && x.recordings.every(r => Number.isFinite(r.offset) && typeof r.src === 'string' && !r.src.startsWith('blob:')))
    && s.observations.every(o => typeof o.reviewed === 'boolean' && (o.order===undefined || (Number.isInteger(o.order)&&o.order>0)) && typeof o.task === 'string' && typeof o.condition === 'string' && Number.isInteger(o.trial) && o.trial > 0 && s.sessions.some(x => x.id === o.sessionId && x.participantId === o.participantId && o.end <= x.duration) && Number.isFinite(o.start) && Number.isFinite(o.end) && o.start >= 0 && (o.end > o.start || (o.start===0 && o.end===0 && !o.reviewed && s.sessions.some(x=>x.id===o.sessionId && x.duration===0))))
    && s.codes.every(c => ['point', 'interval'].includes(c.kind) && typeof c.label === 'string' && Number.isInteger(c.version) && c.version > 0 && (!c.parentId || s.codes.some(p => p.id === c.parentId && p.id !== c.id)))
    && s.evidence.every(e => typeof e.memo === 'string'
      && (e.excerpt===undefined||!!e.excerpt&&typeof e.excerpt.title==='string'&&typeof e.excerpt.recordingId==='string'
        && Number.isFinite(e.excerpt.start)&&Number.isFinite(e.excerpt.end)&&e.excerpt.start>=0&&e.excerpt.end>e.excerpt.start)
      && (e.linkedMaterialIds===undefined||Array.isArray(e.linkedMaterialIds)&&e.linkedMaterialIds.every(id=>typeof id==='string'))
      && s.observations.some(o => o.id === e.observationId && e.start >= o.start && e.start < o.end && (e.end === undefined || e.end <= o.end) && (e.recordingIds === undefined || Array.isArray(e.recordingIds) && e.recordingIds.length > 0 && new Set(e.recordingIds).size === e.recordingIds.length && e.recordingIds.every(id => s.sessions.find(x => x.id === o.sessionId)?.recordings.some(r => r.id === id)))) && Number.isFinite(e.start) && (e.end === undefined || Number.isFinite(e.end) && e.end > e.start))
    && s.assignments.every(a => s.evidence.some(e => e.id === a.evidenceId && s.codes.some(c => c.id === a.codeId && !c.textOnly && c.kind === (e.end === undefined ? 'point' : 'interval') && a.codeVersion > 0 && a.codeVersion <= c.version
      && (a.primaryForClip===undefined||typeof a.primaryForClip==='boolean') && (a.alternative===undefined||!!a.alternative&&s.codes.some(x=>x.id===a.alternative!.codeId&&!x.textOnly&&x.id!==c.id&&streamKey(x)===streamKey(c)&&x.kind===c.kind&&Number.isInteger(a.alternative!.codeVersion)&&a.alternative!.codeVersion>0&&a.alternative!.codeVersion<=x.version)))))
    && s.datasets.every(d => (d.edits===undefined||Array.isArray(d.edits)&&d.edits.every(e=>e&&[e.id,e.rowKey,e.column,e.reason,e.at].every(v=>typeof v==='string')&&e.actor==='local'&&[e.before,e.after].every(v=>v===null||typeof v==='string'||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v)))) && typeof d.name === 'string' && typeof d.key === 'string' && ['participant', 'observation'].includes(d.grain) && Array.isArray(d.rows) && d.rows.every(row => row && Object.values(row).every(v => v === null || ['number', 'string', 'boolean'].includes(typeof v))) && validateDataset(s, d.rows, d.grain, d.key).duplicates.length === 0 && validateDataset(s, d.rows, d.grain, d.key).unmatched.length === 0);
  } catch { return false; }
}

import {withoutClusterParticipant} from './clusterGroups';
import {blockKey} from './assignment';
import {participantMaterials} from './materials';
import {isStudy,type Study,type AnalysisResult} from './model';

// Match stable project keys only. Display names, filenames and task labels may be shared.
export function participantRemoval(study:Study,id:string){
  const person=study.participants.find(p=>p.id===id);
  if(!person)throw Error('This participant is no longer in the project.');
  const sessions=new Set(study.sessions.filter(s=>s.participantId===id).map(s=>s.id));
  const tasks=new Set(study.observations.filter(o=>o.participantId===id).map(o=>o.id));
  const clips=new Set(study.evidence.filter(e=>tasks.has(e.observationId)).map(e=>e.id));
  const marks=study.assignments.filter(a=>clips.has(a.evidenceId));
  const tags=new Set(marks.map(a=>a.id));
  const groups=new Set(marks.map(a=>a.relation?.id).filter(Boolean));
  const files=participantMaterials(study,id);
  const materials=study.materials?.filter(m=>m.participantId!==id);
  const notes=study.workspaceNotes?.filter(n=>n.participantId!==id);
  const events=study.clipEvents?.filter(e=>!tasks.has(e.task));
  const knownClips=new Set(clips);
  // Saved variants and snapshots can refer to clips that no longer exist in the live coding.
  for(const p of study.codingPlans??[])for(const e of p.edits)if(tasks.has(e.observationId)){
    for(const m of e.marks){knownClips.add(m.clip.id);tags.add(m.tag.id);if(m.tag.relation)groups.add(m.tag.relation.id)}
  }
  for(const p of study.streamPairs??[])for(const t of p.tasks)if(tasks.has(t.observationId)){
    for(const m of t.marks.flat()){knownClips.add(m.clip.id);tags.add(m.tag.id);if(m.tag.relation)groups.add(m.tag.relation.id)}
  }
  for(const e of study.clipEvents??[])if(tasks.has(e.task))for(const item of e.items){
    if(item.clipId)knownClips.add(item.clipId);
    if(item.assignmentId)tags.add(item.assignmentId);
    if(item.groupId)groups.add(item.groupId);
  }

  let rows=0;
  const datasets=study.datasets.map(d=>{
    const kept=d.rows.filter(r=>d.grain==='participant'?String(r[d.key])!==id:!tasks.has(String(r[d.key])));
    rows+=d.rows.length-kept.length;
    return kept.length===d.rows.length?d:{...d,rows:kept};
  });
  const views=study.views.flatMap(view=>{
    const ids=view.participantIds??(view.participant?[view.participant]:[]);
    const remaining=ids.filter(p=>p!==id);
    // An empty participant filter means "all". Never broaden a saved single-person view.
    if(ids.length&&!remaining.length)return [];
    const readings=view.readings?.filter(([group,tag])=>!groups.has(group)&&!tags.has(tag));
    const filtered=readings?.length===view.readings?.length?view:{...view,readings};
    if(ids.length===remaining.length&&view.participant!==id)return [filtered];
    return [{...filtered,participant:remaining[0]??'',participantIds:remaining}];
  });

  // Figures contain frozen values/images. Removing just the source row would leave
  // stale values in the chart. Remove the affected snapshot and detach its references.
  function affected(result:AnalysisResult){
    const {origins:o,evidence:e}=result;
    if(result.recipe){
      const {settings,participantIds}=result.recipe;
      if(participantIds.includes(id)||[settings.observation,settings['timeline.task']].some(v=>tasks.has(String(v))))return true;
      if(Array.isArray(settings.readings)&&settings.readings.some(r=>Array.isArray(r)&&(groups.has(r[0])||tags.has(r[1]))))return true;
    }
    return e?.participant===id||(e?.observationId&&tasks.has(e.observationId))||
      o?.participants.includes(id)||o?.clips.some(c=>knownClips.has(c))||
      o?.marks?.some(m=>m.participant===id||tasks.has(m.run)||knownClips.has(m.clipId))||
      result.rows.some(r=>[r.participant,r.participant_id].some(v=>v!=null&&String(v)===id)||
        [r.observation_id,r.task_id].some(v=>v!=null&&tasks.has(String(v)))||
        (r.clip_id!=null&&knownClips.has(String(r.clip_id))));
  }
  const results=new Set(study.analysisResults?.filter(affected).map(r=>r.id));
  const analysisResults=study.analysisResults?.filter(r=>!results.has(r.id)).map(r=>{
    if(!r.recipe)return r;
    const settings={...r.recipe.settings};
    if(Array.isArray(settings.timelineOrder))settings.timelineOrder=settings.timelineOrder.filter(value=>value!==id);
    if(Array.isArray(settings.swappedTasks))settings.swappedTasks=settings.swappedTasks.filter(value=>!tasks.has(value));
    return {...r,recipe:{...r.recipe,settings}};
  });
  const report=study.report&&{...study.report,findings:study.report.findings.map(f=>({
    ...f,items:f.items.filter(i=>!results.has(i.id))
  }))};

  let assignmentDraft=study.assignmentDraft;
  const sources=assignmentDraft?.sources.filter(f=>f.participant===id)??[];
  if(assignmentDraft&&sources.length){
    const remaining=assignmentDraft.sources.filter(f=>f.participant!==id);
    const sequences={...assignmentDraft.sequences};
    const names={...assignmentDraft.names,participants:{...assignmentDraft.names?.participants},files:{...assignmentDraft.names?.files}};
    delete names.participants[id];
    for(const source of sources){delete sequences[blockKey(source)];delete names.files[source.id]}
    assignmentDraft=remaining.length?{...assignmentDraft,sources:remaining,sequences,names}:undefined;
  }
  const next:Study={
    ...study,aiReviews:study.aiReviews?.filter(r=>!study.sessions.some(s=>sessions.has(s.id)&&s.recordings.some(rec=>rec.id===r.recordingId))),clusterSets:withoutClusterParticipant(study.clusterSets,id),participants:study.participants.filter(p=>p.id!==id),sessions:study.sessions.filter(s=>!sessions.has(s.id)),
    observations:study.observations.filter(o=>!tasks.has(o.id)),evidence:study.evidence.filter(e=>!clips.has(e.id)),
    assignments:study.assignments.filter(a=>!clips.has(a.evidenceId)),materials,workspaceNotes:notes,
    transcripts:study.transcripts.filter(t=>!sessions.has(t.sessionId)),clipEvents:events,
    legacyKeptMarks:study.legacyKeptMarks?.filter(m=>!tags.has(m.assignmentId)),
    streamPairs:study.streamPairs?.map(p=>({...p,tasks:p.tasks.filter(t=>!tasks.has(t.observationId))})),
    codingPlans:study.codingPlans?.map(p=>({...p,edits:p.edits.filter(e=>!tasks.has(e.observationId))})),
    datasets,views,analysisResults,report,assignmentDraft
  };
  if(!isStudy(next))throw Error('Some records are still linked. No changes were made.');
  return {next,person,impact:[
    [tasks.size,'task'],[files.length,'file'],[clips.size,'clip'],
    [files.reduce((n,f)=>n+(f.annotations?.length??0),0),'text annotation'],
    [(study.workspaceNotes?.length??0)-(notes?.length??0),'note'],[rows,'table row'],
    [study.views.length-views.length,'saved view'],[results.size,'saved result'],[sources.length,'pending import file']
  ] as [number,string][],checkResults:analysisResults?.filter(r=>!r.recipe&&!r.evidence&&!r.origins?.participants.length&&!r.origins?.marks?.length).length??0};
}

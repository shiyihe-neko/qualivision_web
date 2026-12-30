import {participantLabel,participantLabels,taskLabel} from './model';
import React,{useMemo,useState} from 'react';
import {Layers,ListChecks,Tags,Users} from 'lucide-react';
import {conditionName} from './taskContext';
import {runCounts,selectedRuns} from './comparison';
import {filterFeedback,type FilterAxis} from './analysisData';
import type {Row,Study} from './model';
import {AnalysisPicker} from './AnalysisPicker';
import {allTags,matchesTags} from './materials';

export function useAnalysisSelection(){
  const [clusterId,setClusterId]=useState('');
  const [participantIds,setParticipants]=useState<string[]>([]);
  const [taskNames,setTasks]=useState<string[]>([]);
  const [requireAllTasks,setRequireAllTasks]=useState(false);
  const [conditionNames,setConditions]=useState<string[]>([]);
  const reset=()=>{setParticipants([]);setTasks([]);setConditions([]);setRequireAllTasks(false)};
  return {clusterId,setClusterId,participantIds,setParticipants,taskNames,setTasks,requireAllTasks,setRequireAllTasks,conditionNames,setConditions,reset};
}
export type AnalysisFilters=ReturnType<typeof useAnalysisSelection>;
type Props={
  taskMatch?:{requireAll:boolean;change:(value:boolean)=>void;eligibleRows?:Row[]};
  study:Study; candidateRows?:Row[]; filters:AnalysisFilters; children:React.ReactNode;
  clipMatches?:Map<string,Set<string>>;clearCodes?:()=>void;hasSharedResults?:boolean;conflictMessage?:string;
  filterTags:string[];setFilterTags:(tags:string[])=>void;
};

export function AnalysisSelection({study,taskMatch,candidateRows,filters,filterTags,setFilterTags,children,clipMatches,clearCodes,hasSharedResults,conflictMessage}:Props){
  const {participantIds,taskNames,setParticipants,setTasks,conditionNames,setConditions}=filters;
  const conditions=[...new Set([...study.observations.map(o=>o.condition),
    ...(study.materials??[]).flatMap(m=>m.scopeCondition?[m.scopeCondition]:[])])];
  const people=useMemo(()=>Array.from(participantLabels(study.participants),([id,label])=>({id,label}))
    .sort((a,b)=>a.label.localeCompare(b.label,undefined,{numeric:true})),[study.participants]);
  const tasks=useMemo(()=>[...new Set(study.observations.map(o=>o.task))].map(id=>({id,label:taskLabel(study,id)})),[study]);
  const tags=[...new Set([...allTags(study),...filterTags])].sort();
  const runs=useMemo(()=>{
    if(candidateRows)return candidateRows;
    const tagged=new Set(study.participants.filter(p=>matchesTags(p.tags,filterTags)).map(p=>p.id));
    return study.observations.filter(o=>tagged.has(o.participantId)&&(!clipMatches||clipMatches.has(o.id)))
      .map(o=>({participant:o.participantId,condition:o.condition,task:o.task}));
  },[candidateRows,study,filterTags,clipMatches]);
  const eligible=taskMatch?.eligibleRows??runs;
  const match=taskNames.length>1?(taskMatch??{requireAll:filters.requireAllTasks,change:filters.setRequireAllTasks}):undefined;
  const noCompleteTasks=!!match?.requireAll&&!selectedRuns(runs,participantIds,taskNames,conditionNames,true).length;
  const feedback=useMemo(()=>filterFeedback(study,filters,filterTags,clipMatches),
    [study,participantIds,taskNames,conditionNames,filterTags,clipMatches]);
  const reset:Record<FilterAxis,()=>void>={
    participants:()=>setParticipants([]),conditions:()=>setConditions([]),tasks:()=>setTasks([]),
    tags:()=>setFilterTags([]),codes:()=>clearCodes?.()
  };
  const active=[participantIds.length,taskNames.length,conditionNames.length,filterTags.length,clipMatches].filter(Boolean).length;
  const conflict=feedback.empty&&!hasSharedResults&&active>0;
  const excluded=feedback.excluded.map(id=>participantLabel(study,id));
  const mismatch=participantIds.length&&conditionNames.length&&!study.observations.some(o=>participantIds.includes(o.participantId)&&conditionNames.includes(o.condition));
  return <><div className="qa-selection">
    <AnalysisPicker label="Filter participants" icon={Users} all="All participants" multiple
      options={people} value={participantIds} change={setParticipants}
      counts={!study.observations.length?undefined:()=>runCounts(eligible,'participant',participantIds,taskNames,conditionNames)}/>
    {conditions.some(conditionName)&&<AnalysisPicker label="Filter conditions" icon={Layers} all="All conditions" multiple
      options={conditions.filter(Boolean).map(id=>({id,label:conditionName(id)||'No condition'}))}
      value={conditionNames} change={setConditions}
      counts={()=>runCounts(eligible,'condition',participantIds,taskNames,conditionNames)}/>}
    {tasks.length>0&&<AnalysisPicker label="Filter tasks" icon={ListChecks} all="All tasks" multiple
      options={tasks} value={taskNames} change={setTasks}
      summary={match?(match.requireAll?'All ':'Any of ')+taskNames.length+' tasks':undefined}
      selectionHeader={match&&<div className="qa-match-mode qa-task-match" role="radiogroup" aria-label="Match selected tasks">
        <label title="At least one selected task">
          <input type="radio" name="task-match" checked={!match.requireAll} onChange={()=>match.change(false)}/>Any (OR)
        </label>
        <label title="Every selected task for the same participant and condition">
          <input type="radio" name="task-match" checked={match.requireAll} onChange={()=>match.change(true)}/>All (AND)
        </label>
      </div>}
      counts={()=>runCounts(runs,'task',participantIds,taskNames,conditionNames)}/>}
    {!!tags.length&&<AnalysisPicker label="Participant tags" icon={Tags} all="No tag filter" multiple
      summary={filterTags.length?'Tags ('+filterTags.length+')':'Tags'}
      note={'Match all tags · '+study.participants.filter(p=>matchesTags(p.tags,filterTags)).length+' participants'}
      options={tags.map(id=>({id,label:id}))} value={filterTags} change={setFilterTags}/>}
    {children}
  </div>
  {conflict||noCompleteTasks?<div className="qa-filter-feedback" role="status">
    <span>{conflictMessage??(noCompleteTasks?'No matches for all '+taskNames.length+' tasks in the same condition.':mismatch?'No selected participants have tasks in the selected conditions.':'No matches for these filters.')}</span>
    {noCompleteTasks&&<button className="qv-text-button" onClick={()=>match!.change(false)}>Match any task</button>}
    {feedback.recover.map(axis=><button key={axis} className="qv-text-button" onClick={reset[axis]}>
      Clear {axis==='codes'?'clip codes':axis}
    </button>)}
  </div>:!hasSharedResults&&active>1&&excluded.length>0&&<div className="qa-filter-feedback" role="status">
    <span title={excluded.join(', ')}>No matching tasks for {excluded.slice(0,3).join(', ')}{excluded.length>3?' and '+(excluded.length-3)+' more':''}.</span>
  </div>}
  </>;
}

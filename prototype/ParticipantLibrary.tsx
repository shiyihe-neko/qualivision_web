import {ProjectReadiness} from './DataOverview';
import {useAnalysisState} from './analysisContext';
import {codingProgress} from './codingProgress';
import {TaskProgress} from './CodingStatus';
import {peopleByCondition} from './conditionGroups';
import {useConditionSections} from './ConditionHeader';
import {participantLabels} from './model';
import {participantTarget} from './workspaceSelection';
import ParticipantFiles from './ParticipantFiles';
import Help from './Help';
import React, { useState } from 'react';
import { Plus, FolderOpen, Search, Tag, Table2, ArrowLeft } from 'lucide-react';
import { assignParticipantTags, matchesTags, parseTags } from './materials';
import { Study } from './model';
import Resources from './Resources';
import ParticipantTagFilter from './ParticipantTagFilter';


type TagEdit = { ids: string[]; mode: 'add' | 'remove' | 'replace' };
export default function ParticipantLibrary({ book,setBook,removed,blocked,observationId,selectContext,single,openTrial,study, setStudy, notify, onImport, openParticipant, filterTags, setFilterTags }: { book:string;setBook:(name:string)=>void;removed:(next:Study,id:string,context:string,tags:string[])=>void;blocked?:string;observationId:string;selectContext:(id:string)=>void;single:()=>void; openTrial:(id:string)=>void;filterTags: string[]; setFilterTags: (tags: string[]) => void; study: Study; setStudy: React.Dispatch<React.SetStateAction<Study>>; notify: (s: string) => void; onImport: () => void; openParticipant: (id: string) => void }) {
  const [query, setQuery] = useAnalysisState('data.search',''), [advanced, setAdvanced] = useAnalysisState('data.tables',false);
  const [selected, setSelected] = useState<string[]>([]), [editing, setEditing] = useState<TagEdit | null>(null), [tagDraft, setTagDraft] = useState('');
  const coding=React.useMemo(()=>codingProgress(study,book),[study,book]);
  React.useEffect(()=>{if(book&&!coding.book)setBook('')},[book,coding.book,setBook]);
  const names=participantLabels(study.participants);
  const term=query.trim().toLowerCase();
  const section=useConditionSections(JSON.stringify([term,filterTags]));
  const groups=peopleByCondition(study).map(g=>({...g,items:g.items.filter(({item:p})=>
    [p.id,p.name,p.group,g.label,...p.tags??[]].some(field=>field.toLowerCase().includes(term)) && matchesTags(p.tags, filterTags))
  })).filter(g=>g.items.length);
  const visible=[...new Set(groups.flatMap(g=>g.items.map(entry=>entry.item)))];
  const displayedTasks=groups.flatMap(g=>g.items.flatMap(e=>e.tasks));
  const selectedIds = selected.filter(id => study.participants.some(p => p.id === id));
  const allVisibleSelected = visible.length > 0 && visible.every(p => selectedIds.includes(p.id));
  const edit = (ids: string[], mode: TagEdit['mode'], draft = '') => { setEditing({ ids, mode }); setTagDraft(draft); };
  const apply = () => {
    if (!editing) return;
    setStudy(s => assignParticipantTags(s, editing.ids, parseTags(tagDraft), editing.mode));
    notify(`Updated tags for ${editing.ids.length} participants.`); setEditing(null);
  };
  if(!study.participants.length)return <>
    <section className="qv-panel participant-start">
      <FolderOpen size={32}/><h2>Add participants</h2>
      <div className="project-import-actions">
        <button className="qv-button qv-primary" onClick={onImport}>{study.assignmentDraft?'Resume batch':'Import files'}</button>
        <button className="qv-button" onClick={single}>Add participant</button>
      </div>
      <button className="qv-text-button" onClick={()=>setAdvanced(!advanced)}>{advanced?'Hide project tables':'Project tables'}</button>
    </section>
    {advanced&&<Resources openTrial={openTrial} study={study} setStudy={setStudy} notify={notify}/>}
  </>;
  const current=study.observations.find(o=>o.id===observationId);
  const activeId=current?.participantId??observationId.replace(/^materials:/,'');
  const person=visible.find(p=>p.id===activeId)??visible[0];
  const memberships=groups.flatMap(g=>g.items.filter(e=>e.item===person));
  const active=memberships.find(e=>current&&e.tasks.includes(current))??memberships[0];
  const o=person&&(current&&active.tasks.includes(current)?current:participantTarget(active.tasks,person.id,current));
  function remove(next:Study){
    const remaining=visible.filter(p=>p.id!==person!.id);
    const index=visible.indexOf(person!);
    const filtered=next.participants.filter(p=>matchesTags(p.tags,filterTags));
    const target=remaining[Math.min(index,remaining.length-1)]??filtered[0]??next.participants[0];
    const context=target?(participantTarget(next.observations,target.id,current)?.id??'materials:'+target.id):'';
    if(!remaining.length)setQuery('');
    setSelected(ids=>ids.filter(id=>id!==person!.id));
    removed(next,person!.id,context,filtered.length?filterTags:[]);
  }
  const search=<label className="pf-search"><Search size={15}/><input type="search" aria-label="Search participants" value={query}
    onChange={e=>setQuery(e.target.value)} placeholder="Name, ID, condition or tag"/></label>;
  const tags=<ParticipantTagFilter study={study} selected={filterTags} onChange={setFilterTags}/>;
  return <div className="pf"><ProjectReadiness study={study} open={openTrial} tables={()=>setAdvanced(true)}/>
    <div className="pf-tools">
      {advanced?<button className="qv-text-button" onClick={()=>setAdvanced(false)}><ArrowLeft size={15}/>Back to files</button>:<>
        {!!coding.books.length&&<div className="pf-coding" role="group" aria-label="Coding progress">
          <strong>Coding progress</strong>
          <Help label="Coding progress">Counts tasks with a time range that match your participant filters. A task is complete when every primary codebook is marked Complete in Workspace. Choose a codebook to track it separately.</Help>
          {coding.books.length>1&&<select aria-label="Track codebook" value={coding.book} onChange={e=>setBook(e.target.value)}>
            <option value="">All codebooks</option>{coding.books.map(b=><option key={b}>{b}</option>)}
          </select>}
          <TaskProgress coding={coding} tasks={displayedTasks} size="overview"/>
        </div>}
        <div className="spacer"/>
        <button className="qv-text-button" onClick={()=>setAdvanced(true)}><Table2 size={15}/>Project tables</button>
        <button className="qv-button" onClick={single}><Plus size={15}/>Add participant</button>
        <button className="qv-button qv-primary" onClick={onImport}><FolderOpen size={15}/>{study.assignmentDraft?'Resume batch':'Import files'}</button>
      </>}
    </div>
    {advanced?<Resources {...{openTrial,study,setStudy,notify,filterTags,setFilterTags}}/>:
      <div className="pf-columns">
        <section className="qv-panel pf-people">
          <header><input type="checkbox" aria-label="Select all matching participants" checked={allVisibleSelected}
            ref={el=>{if(el)el.indeterminate=!allVisibleSelected&&visible.some(p=>selectedIds.includes(p.id))}}
            onChange={e=>setSelected(e.target.checked?[...new Set([...selected,...visible.map(p=>p.id)])]:selected.filter(id=>!visible.some(p=>p.id===id)))}/>
            <h2>Participants</h2><span className="pf-count">{visible.length}</span><div className="spacer"/>{tags}
          </header>
          {search}
          {!!selectedIds.length&&<div className="pf-bulk">
            <button className="qv-text-button" onClick={()=>edit(selectedIds,'add')}><Tag size={14}/>Assign tags ({selectedIds.length})</button>
            <button className="qv-text-button" onClick={()=>setSelected([])}>Clear</button>
          </div>}
          <div className="pf-rows">{groups.map(g=>{
            const {header,expanded}=section(g.key,g.label,g.items.length,
              <TaskProgress coding={coding} tasks={g.items.flatMap(e=>e.tasks)} size="condition"/>);
            const titled=!!g.key||groups.length>1;
            return <div key={g.key} role="group" aria-label={g.label} className="pf-condition">{titled&&header}
            {(!titled||expanded)&&g.items.map(entry=>{
              const {item:p,tasks}=entry;
              const meta=[p.group!=='Ungrouped'&&p.group!==g.label&&p.group,...p.tags??[]].filter(Boolean).join(' · ');
              return <div key={p.id} className="pf-person" data-active={entry===active}>
                <input type="checkbox" aria-label={'Select participant '+names.get(p.id)} checked={selectedIds.includes(p.id)}
                  onChange={e=>setSelected(e.target.checked?[...selected,p.id]:selected.filter(id=>id!==p.id))}/>
                <button aria-pressed={entry===active} title={p.id}
                  onClick={()=>selectContext(participantTarget(tasks,p.id,current)?.id??'materials:'+p.id)}>
                  <strong>{names.get(p.id)}</strong>
                  {meta&&<small>{meta}</small>}
                </button>
                <TaskProgress coding={coding} tasks={tasks} size="person"/>
                <button className="qv-icon-button" title="Edit tags" aria-label={'Edit tags for '+names.get(p.id)} onClick={()=>edit([p.id],'replace',p.tags?.join(', ')??'')}><Tag size={14}/></button>
              </div>})}</div>})}</div>
          {!person&&<div className="qv-empty">No matching participants <button className="qv-text-button" onClick={()=>{setQuery('');setFilterTags([])}}>Clear filters</button></div>}
        </section>
        {person&&<ParticipantFiles key={person.id} {...{coding,study,setStudy,o,selectContext,remove,blocked}} participantId={person.id} open={id=>id?openTrial(id):openParticipant(person.id)}/>}
      </div>}
    {editing && <div className="qv-modal-backdrop"><section className="qv-modal" role="dialog" aria-modal="true" aria-label="Assign participant tags"><h2>{editing.ids.length === 1 ? `Tags for ${names.get(editing.ids[0])}` : `Tags for ${editing.ids.length} participants`}</h2>{editing.ids.length>1&&<p className="qv-tag-targets">{editing.ids.map(id=>names.get(id)).join(', ')}</p>}<label className="qv-field"><span>Operation<Help label="Tag operation">{editing.mode === 'replace' ? 'Every listed participant will have exactly these tags. An empty list clears all tags.' : editing.mode === 'remove' ? 'Only the entered tags are removed. Other tags stay assigned.' : 'Entered tags are added once. Other tags stay assigned.'}</Help></span><select aria-label="Tag assignment operation" value={editing.mode} onChange={e => setEditing({ ...editing, mode: e.target.value as TagEdit['mode'] })}><option value="add">Add tags</option><option value="remove">Remove tags</option><option value="replace">Replace all tags</option></select></label><label className="qv-field"><span>Tags<Help label="Tags">Separate tags with commas.</Help></span><input autoFocus aria-label="Tags to assign" value={tagDraft} onChange={e => setTagDraft(e.target.value)} placeholder="Separate tags with commas"/></label><div className="qv-actions"><button className="qv-button" onClick={() => setEditing(null)}>Cancel</button><button className="qv-button qv-primary" disabled={editing.mode !== 'replace' && !parseTags(tagDraft).length} onClick={apply}>Apply tags</button></div></section></div>}
  </div>;
}

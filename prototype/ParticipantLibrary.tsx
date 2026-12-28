import {participantLabels} from './model';
import {participantTarget} from './workspaceSelection';
import ParticipantFiles from './ParticipantFiles';
import Help from './Help';
import React, { useState } from 'react';
import { Plus, FolderOpen, Search, Tag } from 'lucide-react';
import { assignParticipantTags, matchesTags, parseTags } from './materials';
import { Study } from './model';
import TrialMatrix from './TrialMatrix';
import Resources from './Resources';
import ParticipantTagFilter from './ParticipantTagFilter';


type TagEdit = { ids: string[]; mode: 'add' | 'remove' | 'replace' };
export default function ParticipantLibrary({ observationId,selectContext,single,openTrial,study, setStudy, notify, onImport, openParticipant, filterTags, setFilterTags }: { observationId:string;selectContext:(id:string)=>void;single:()=>void; openTrial:(id:string)=>void;filterTags: string[]; setFilterTags: (tags: string[]) => void; study: Study; setStudy: React.Dispatch<React.SetStateAction<Study>>; notify: (s: string) => void; onImport: () => void; openParticipant: (id: string) => void }) {
  const [matrix,setMatrix]=useState(false);
  const [query, setQuery] = useState(''), [advanced, setAdvanced] = useState(false);
  const [selected, setSelected] = useState<string[]>([]), [editing, setEditing] = useState<TagEdit | null>(null), [tagDraft, setTagDraft] = useState('');
  const names=participantLabels(study.participants);
  const visible = study.participants.filter(p => `${p.id} ${p.name}`.toLowerCase().includes(query.toLowerCase()) && matchesTags(p.tags, filterTags));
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
  const o=person&&(current?.participantId===person.id?current:participantTarget(study.observations,person.id,current));
  const search=<label className="pf-search"><Search size={15}/><input type="search" aria-label="Search participants" value={query}
    onChange={e=>setQuery(e.target.value)} placeholder="Search participants"/></label>;
  const tags=<ParticipantTagFilter study={study} selected={filterTags} onChange={setFilterTags}/>;
  return <div className="pf">
    <div className="pf-tools">
      <div className="switcher">
        <button aria-pressed={!advanced&&!matrix} onClick={()=>{setAdvanced(false);setMatrix(false)}}>Files</button>
        <button aria-pressed={!advanced&&matrix} onClick={()=>{setAdvanced(false);setMatrix(true)}}>Task matrix</button>
        <button aria-pressed={advanced} onClick={()=>setAdvanced(true)}>Project tables</button>
      </div>
      <div className="spacer"/>
      <button className="qv-button" onClick={single}><Plus size={15}/>Add participant</button>
      <button className="qv-button qv-primary" onClick={onImport}><FolderOpen size={15}/>{study.assignmentDraft?'Resume batch':'Import files'}</button>
    </div>
    {advanced?<Resources openTrial={openTrial} study={study} setStudy={setStudy} notify={notify}/>:matrix?
      <><div className="pf-tools">{search}{tags}</div><TrialMatrix study={study} setStudy={setStudy} ids={visible.map(p=>p.id)} open={openTrial} notify={notify}/></>:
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
          <div className="pf-rows">{visible.map(p=><div key={p.id} className="pf-person" data-active={p.id===person?.id}>
            <input type="checkbox" aria-label={'Select participant '+names.get(p.id)} checked={selectedIds.includes(p.id)}
              onChange={e=>setSelected(e.target.checked?[...selected,p.id]:selected.filter(id=>id!==p.id))}/>
            <button aria-pressed={p.id===person?.id} title={p.id}
              onClick={()=>selectContext(participantTarget(study.observations,p.id,current)?.id??'materials:'+p.id)}>
              <strong>{names.get(p.id)}</strong>
              {(!!p.tags?.length||p.group&&p.group!=='Ungrouped')&&<small>{[p.group!=='Ungrouped'&&p.group,...p.tags??[]].filter(Boolean).join(' · ')}</small>}
            </button>
            <button className="qv-icon-button" title="Edit tags" aria-label={'Edit tags for '+names.get(p.id)} onClick={()=>edit([p.id],'replace',p.tags?.join(', ')??'')}><Tag size={14}/></button>
          </div>)}</div>
          {!person&&<div className="qv-empty">No matching participants</div>}
        </section>
        {person&&<ParticipantFiles key={person.id} {...{study,setStudy,o,selectContext}} participantId={person.id} open={()=>o?openTrial(o.id):openParticipant(person.id)}/>}
      </div>}
    {editing && <div className="qv-modal-backdrop"><section className="qv-modal" role="dialog" aria-modal="true" aria-label="Assign participant tags"><h2>{editing.ids.length === 1 ? `Tags for ${editing.ids[0]}` : `Tags for ${editing.ids.length} participants`}</h2><p className="qv-tag-targets">{editing.ids.join(', ')}</p><label className="qv-field"><span>Operation<Help label="Tag operation">{editing.mode === 'replace' ? 'Every listed participant will have exactly these tags. An empty list clears all tags.' : editing.mode === 'remove' ? 'Only the entered tags are removed. Other tags stay assigned.' : 'Entered tags are added once. Other tags stay assigned.'}</Help></span><select aria-label="Tag assignment operation" value={editing.mode} onChange={e => setEditing({ ...editing, mode: e.target.value as TagEdit['mode'] })}><option value="add">Add tags</option><option value="remove">Remove tags</option><option value="replace">Replace all tags</option></select></label><label className="qv-field"><span>Tags<Help label="Tags">Separate tags with commas.</Help></span><input autoFocus aria-label="Tags to assign" value={tagDraft} onChange={e => setTagDraft(e.target.value)} placeholder="Separate tags with commas"/></label><div className="qv-actions"><button className="qv-button" onClick={() => setEditing(null)}>Cancel</button><button className="qv-button qv-primary" disabled={editing.mode !== 'replace' && !parseTags(tagDraft).length} onClick={apply}>Apply tags</button></div></section></div>}
  </div>;
}

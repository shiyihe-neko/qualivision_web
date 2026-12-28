import React from 'react';
import { Study } from './model';
import { allTags, matchesTags } from './materials';

export default function ParticipantTagFilter({ study, selected, onChange }: { study: Study; selected: string[]; onChange: (tags: string[]) => void }) {
  const options = [...new Set([...allTags(study), ...selected])].sort();
  const matches = study.participants.filter(p => matchesTags(p.tags, selected));
  if(!options.length)return null;
  return <details className="qv-tag-intersection" aria-label="Participant tag intersection"><summary>Tags {selected.length>0&&<span>{selected.join(' + ')} · {matches.length} participants</span>}</summary><fieldset><legend>Match all</legend><div>{options.map(tag => <label className={`qv-tag-checkbox ${selected.includes(tag) ? 'selected' : ''}`} key={tag}><input type="checkbox" aria-label={`Require tag ${tag}`} checked={selected.includes(tag)} onChange={e => onChange(e.target.checked ? [...selected, tag] : selected.filter(t => t !== tag))}/>{tag}</label>)}{!options.length && <span>No tags yet. Assign tags when importing or editing participants.</span>}</div></fieldset><div className="qv-tag-result" aria-live="polite"><span>{matches.length} participants</span>{!!selected.length && <button className="qv-text-button" onClick={() => onChange([])}>Clear tag filters</button>}</div></details>;
}

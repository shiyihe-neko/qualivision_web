import type {Study} from './model';
import {numericColumns} from './measureSchema';
// A measurement-only project should not reopen on an empty video uploader.
export function projectLanding(study:Study):'workspace'|'analysis'|'data'{
  if(!study.participants.length)return 'data';
  const content=study.sessions.some(s=>s.recordings.length)||!!study.materials?.length||study.evidence.length>0||study.transcripts.length>0;
  return !content&&study.datasets.some(d=>numericColumns(d).length>0)?'analysis':'workspace';
}

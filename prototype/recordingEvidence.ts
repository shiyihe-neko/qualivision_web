import type {Evidence,Material,Recording} from './model';

// Older recordings may only have a source URL or their original label.
export function originalFilename(file:{path?:string;label:string;src?:string}){
  const leaf=file.path?.split(/[\\/]/).pop();
  if(leaf)return leaf;
  const src=file.src?.split(/[?#]/)[0];
  if(src&&!/^(blob|data):/i.test(src)){
    const name=src.split('/').pop();
    if(name&&/\.[a-z0-9]{2,6}$/i.test(name)){
      try{return decodeURIComponent(name)}catch{return name}
    }
  }
  return file.label;
}

// Renaming a file for display must not change whether it can be pinned.
export function canPinBelowVideo(m:Material){
  return m.kind==='text'&&!/\.json$/i.test(originalFilename(m).trim());
}

// Generated transcript captions inherit the recording name until a user names the file.
export function textFileLabel(m:Material){
  return (m.transcriptSessionId||m.transcriptOrigin)&&/ · (?:AI |unassigned session )?transcript$/.test(m.label)
    ?originalFilename(m):m.label;
}

// Session numbers stay stable when the workspace board is reordered or filtered.
export function recordingLabel(recordings:Recording[],id:string){
  const index=recordings.findIndex(r=>r.id===id);
  if(index<0)return 'Recording unavailable';
  const r=recordings[index];
  const folder=(item:Recording)=>item.path?.split(/[\\/]/).at(-2);
  const parent=folder(r);
  const duplicate=recordings.some(other=>other!==r&&other.label===r.label&&folder(other)!==parent);
  return '#'+(index+1)+' · '+(duplicate&&parent?parent+'/':'')+r.label;
}
export function recordingNames(recordings:Recording[],ids:string[]){
  return recordings.filter(r=>ids.includes(r.id)).map(r=>recordingLabel(recordings,r.id)).join(' + ');
}
export function codedIds(recordings:Recording[],clip:Evidence){
  const ids=clip.recordingIds?.length?clip.recordingIds:clip.mediaTimes?.map(t=>t.recordingId);
  if(!ids?.length)return recordings.length===1?[recordings[0].id]:[];
  return recordings.filter(r=>ids.includes(r.id)).map(r=>r.id);
}
export function textRecordingId(m:Material,recordings:Recording[]){
  return m.recordingId??m.scopeRecordingId??(m.transcriptSessionId&&recordings.length===1?recordings[0].id:undefined);
}
export function preferredSources(clipIds:string[],textId?:string){
  return textId&&clipIds.includes(textId)?[textId]:clipIds;
}

// Display only. Keep the extension and trailing take number, and keep the
// stable session number even when two cameras have similar file names.
export function compactFileName(name:string){
  const chars=Array.from(name);
  if(chars.length<=32)return name;
  const short=name.replace(/(^|[-_ .])(?:[a-f\d]{16,}|[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12})(?=$|[-_ .])/ig,'$1…');
  const parts=Array.from(short.replace(/[-_ .]*…[-_ .]*/g,'…'));
  if(parts.length<=32)return parts.join('');
  const tail=short.match(/[-_ ](\d{1,5}\.[a-z\d]+)$/i)?.[1];
  if(tail&&short.includes('…')){
    const [prefix,rest]=parts.join('').split('…');
    const task=rest.split(/[-_ .]/)[0];
    const summary=[prefix,task,tail].filter(Boolean).join(' · ');
    if(summary.length<=32)return summary;
  }
  return parts.slice(0,16).join('').split('…')[0].replace(/[-_ .]+$/,'')+'…'+parts.slice(-15).join('').split('…').at(-1)!.replace(/^[-_ .]+/,'');
}
// Display the session source number, never a take number parsed from a filename.
// Keep deliberate labels (e.g. camera angles) and leave paths/exports untouched.
export function shortRecording(recordings:Recording[],id:string){
  const index=recordings.findIndex(r=>r.id===id);
  if(index<0)return 'Recording unavailable';
  const r=recordings[index], label=r.label.trim();
  const audio=/\.(?:wav|mp3|m4a|ogg|aac|flac|opus|aiff?)$/i.test(label);
  const kind=r.kind??(audio?'audio':'video');
  const title=(kind==='audio'?'Audio ':'Video ')+(index+1);
  if(r.path&&label&&label!==originalFilename(r))return label;
  const fileName=audio||/\.(?:mp4|webm|mov|m4v|ogv|mkv|avi)$/i.test(label);
  return !label||fileName||label.toLowerCase()===title.toLowerCase()?title:title+' · '+compactFileName(label);
}

export function recordingDisplayNames(recordings:Recording[],ids:string[]){
  return recordings.filter(r=>ids.includes(r.id)).map(r=>shortRecording(recordings,r.id)).join(' + ');
}

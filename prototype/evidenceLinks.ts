import type {Study} from './model';

// The fragment stays in the browser. It contains only the two stable object keys.
export function clipFragment(project:string,clip:string){
  return '#clip='+encodeURIComponent(JSON.stringify([project,clip]));
}
export function resolveClipLink(projects:Study[],hash:string){
  if(!hash.startsWith('#clip='))return undefined;
  try{
    const pair=JSON.parse(decodeURIComponent(hash.slice(6)));
    if(!Array.isArray(pair)||pair.length!==2||!pair.every(k=>typeof k==='string'&&k))return null;
    const study=projects.find(p=>p.id===pair[0]);
    const clip=study?.evidence.find(e=>e.id===pair[1]);
    if(!study||!clip||!study.observations.some(o=>o.id===clip.observationId))return null;
    return {project:study.id,clip};
  }catch{return null}
}

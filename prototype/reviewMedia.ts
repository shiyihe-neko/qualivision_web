import {readFile} from './fileStore';
import type {Recording} from './model';
import type {MediaLink,MediaMode,SourceFile} from './reviewer';
import {sampleRoot} from './site';

export function localSample(r:Recording){
  return !r.fileKey&&r.src.startsWith(sampleRoot)&&/^(screen|room|color\/[\w-]+)\.mp4$/.test(r.src.slice(sampleRoot.length));
}
async function localBlob(r:Recording){
  if(r.fileKey)return readFile(r.fileKey);
  if(localSample(r)){
    const response=await fetch(r.src,{mode:'same-origin',redirect:'error'});
    if(response.ok&&response.headers.get('content-type')?.startsWith('video/'))return response.blob();
  }
}
async function trim(blob:Blob,start:number,end:number){
  if(!Number.isFinite(end)||!Number.isFinite(start)||start<0||end<=start)throw Error('Invalid interval');
  const m=await import('mediabunny');
  const input=new m.Input({source:new m.BlobSource(blob),formats:[m.MP4,m.WEBM,m.MATROSKA,m.WAVE,m.MP3,m.OGG,m.FLAC,m.ADTS]});
  try{
    const video=await input.getPrimaryVideoTrack(),audio=await input.getPrimaryAudioTrack();
    if(!video&&!audio||end>await input.computeDuration()+.01)throw Error('Range unavailable');
    for(const webm of [false,true]){
      const target=new m.BufferTarget();
      const output=new m.Output({target,format:webm?new m.WebMOutputFormat():new m.Mp4OutputFormat()});
      // Re-encode selected ranges only. No source tags, extra tracks or copying the full file on failure.
      const job=await m.Conversion.init({input,output,trim:{start,end},tracks:'primary',tags:{},showWarnings:false,
        video:{codec:webm?'vp9':'avc',forceTranscode:true},audio:{codec:webm?'opus':'aac',forceTranscode:true}});
      if(!job.isValid||job.discardedTracks.some(t=>t.track===audio||t.track===video))continue;
      await job.execute();
      if(!target.buffer?.byteLength)throw Error('Empty clip');
      const data=new Blob([target.buffer],{type:(video?'video/':'audio/')+(webm?'webm':'mp4')});
      const check=new m.Input({source:new m.BlobSource(data),formats:[m.MP4,m.WEBM]});
      try{
        const duration=await check.computeDuration();
        if(!Number.isFinite(duration)||duration<=0||duration>end-start+.1||video&&!await check.getPrimaryVideoTrack()||audio&&!await check.getPrimaryAudioTrack())throw Error('Invalid clip');
      }finally{check.dispose()}
      return {data,ext:webm?'webm':video?'mp4':'m4a',audio:!video};
    }
    throw Error('Encoding not available');
  }finally{input.dispose()}
}
function original(blob:Blob,r:Recording){
  const mime=blob.type.split(';')[0];
  const ext=({'video/mp4':'mp4','video/webm':'webm','video/quicktime':'mov','audio/wav':'wav','audio/x-wav':'wav',
    'audio/mpeg':'mp3','audio/webm':'webm','audio/mp4':'m4a','audio/ogg':'ogg','audio/flac':'flac'} as Record<string,string>)[mime];
  if(!ext)throw Error('Unknown type');
  return {data:blob,ext,audio:r.kind==='audio'||mime.startsWith('audio/')};
}
export async function packageMedia(files:SourceFile[],ids:Set<number>,mode:MediaMode,html:(links:Map<number,MediaLink>)=>string,progress:(s:string)=>void){
  if(!ids.size||mode==='none')throw Error('Select media');
  const {default:Zip}=await import('jszip');
  const zip=new Zip(),links=new Map<number,MediaLink>(),saved=new Map<string,MediaLink>();
  for(const [i,id] of [...ids].entries()){
    progress('Preparing '+(i+1)+' of '+ids.size+'…');
    const f=files[id],full=mode==='full';
    const key=full?f.file:f.key;
    let link=saved.get(key);
    if(!link){
      const blob=await localBlob(f.recording);
      if(!blob?.size)throw Error('Original unavailable');
      const output=full?original(blob,f.recording):await trim(blob,f.start,f.end!);
      const url='media/'+(full?'recording-':'clip-')+String(saved.size+1).padStart(3,'0')+'.'+output.ext;
      zip.file(url,output.data);
      link={url,audio:output.audio};saved.set(key,link);
    }
    links.set(id,full?{...link,start:f.start,end:f.end}:link);
  }
  progress('Packing report…');
  zip.file('report.html',html(links));
  return zip.generateAsync({type:'blob',compression:'STORE'});
}

import type {Study} from './model';

export type Original={fileKey:string;path:string;kind:string};
export type DriveOriginal=Original&{driveId:string;link:string;bytes:number;revision:string};
export const driveLink=(id:string)=>'https://drive.google.com/open?id='+id;
export const sizeLabel=(n:number)=>n<1048576?Math.ceil(n/1024)+' KB':n<1073741824?(n/1048576).toFixed(1)+' MB':(n/1073741824).toFixed(2)+' GB';

// A recording can also be a material, or be reused across tasks. Its immutable
// local file key identifies the original independently of names and locations.
export function originals(s:Study,inventoryVersion:1|2=2){
  const files=new Map<string,Original>();
  for(const f of [...s.sessions.flatMap(x=>x.recordings),...s.materials??[]]){
    const kind=f.kind??'video';
    const supported=inventoryVersion===1?['video','audio','image','pdf']:['video','audio','image','pdf','text','file'];
    if(!f.fileKey||!supported.includes(kind)||files.has(f.fileKey))continue;
    files.set(f.fileKey,{fileKey:f.fileKey,path:f.path||f.label,kind});
  }
  return [...files.values()];
}
export function readOriginals(s:Study,rows:Record<string,unknown>[],inventoryVersion:1|2=2){
  const known=new Map(originals(s,inventoryVersion).map(o=>[o.fileKey,o]));
  const links:DriveOriginal[]=[];
  for(const row of rows){
    const {fileKey,driveId,bytes,revision,link}=row;
    const source=typeof fileKey==='string'?known.get(fileKey):undefined;
    if(!source)throw Error('Unknown or duplicate entry in Originals.');
    known.delete(source.fileKey);
    if(driveId==null&&link==null&&revision==null&&bytes==null)continue;
    if(typeof driveId!=='string'||!/^[-\w]+$/.test(driveId)||typeof revision!=='string'||!/^[-\w]+$/.test(revision)||
       typeof bytes!=='number'||!Number.isSafeInteger(bytes)||bytes<0||link!==driveLink(driveId))throw Error('Invalid original file link. Review the Originals tab.');
    links.push({...source,driveId,bytes,revision,link});
  }
  if(known.size)throw Error('Missing entries in Originals. Check the spreadsheet history.');
  return links;
}

// A selected folder may have a new root. Never choose between duplicate filenames.
export function matchFolder(missing:Original[],files:File[]){
  const parts=(p:string)=>p.replaceAll('\\','/').split('/').filter(Boolean);
  const candidates=files.map(file=>({file,path:parts(file.webkitRelativePath||file.name)}));
  const matches=missing.flatMap(o=>{
    const path=parts(o.path);
    if(!path.length||path.includes('..'))return [];
    const scored=candidates.filter(c=>c.file.name===path.at(-1)).map(c=>{
      let n=0;
      while(n<Math.min(c.path.length,path.length)&&c.path.at(-n-1)===path.at(-n-1))n++;
      return {...c,n};
    });
    const best=scored.reduce((max,c)=>Math.max(max,c.n),0);
    const picks=scored.filter(c=>c.n===best);
    if(picks.length!==1||best<Math.max(1,path.length-1)||best===1&&path.length>1&&picks[0].path.length!==2)return [];
    return [{...o,file:picks[0].file}];
  });
  return matches.filter(m=>matches.filter(x=>x.file===m.file).length===1);
}

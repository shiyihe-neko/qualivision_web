import JSZip from 'jszip';
import type {Study} from './model';
import {projectBackup} from './projectHistory';

export type BackupFile={key:string;path:string;file:Blob};
type Inventory={key:string;path:string};
const format='qualivision-project-bundle-v1';
const limit=500*1024*1024;
export async function inspectBackup(study:Study,read:(key:string)=>Promise<Blob|undefined>){
  const files=[];let bytes=0;
  for(const item of backupInventory(study)){
    const file=await read(item.key);bytes+=file?.size??0;
    files.push({...item,available:!!file,bytes:file?.size??null,type:file?.type??null});
  }
  return {format:'qualivision-originals-manifest-v1',projectId:study.id,files,bytes,missing:files.filter(f=>!f.available).length,canArchive:bytes<=limit&&files.every(f=>f.available)};
}
export function backupInventory(study:Study):Inventory[]{
  const files=new Map<string,Inventory>();
  for(const f of [...study.sessions.flatMap(s=>s.recordings),...study.materials??[]])
    if(f.fileKey&&!files.has(f.fileKey))files.set(f.fileKey,{key:f.fileKey,path:f.path||f.label});
  return [...files.values()];
}
// The reader is injected so archive portability can be checked without browser storage.
export async function localArchive(study:Study,read:(key:string)=>Promise<Blob|undefined>,progress:(text:string)=>void=()=>{}){
  const check=await inspectBackup(study,read);
  if(check.missing)throw Error('Original unavailable: '+check.files.find(f=>!f.available)!.path+'. Reconnect it or export project data only.');
  if(!check.canArchive)throw Error('Originals exceed the 500 MB browser archive limit. Export project data and keep your original folder separately.');
  const zip=new JSZip(),files=[];
  zip.file('project.json',JSON.stringify(study,null,2));
  let bytes=0;
  const inventory=backupInventory(study);
  for(const [i,item] of inventory.entries()){
    progress('Reading original '+(i+1)+' of '+inventory.length);
    const file=await read(item.key);
    if(!file)throw Error('Original unavailable: '+item.path+'. Reconnect it or export project data only.');
    bytes+=file.size;
    if(bytes>limit)throw Error('Originals exceed the 500 MB browser archive limit. Export project data and keep your original folder separately.');
    const path='originals/'+String(i+1).padStart(5,'0')+'.bin';
    files.push({...item,entry:path,bytes:file.size,type:file.type});
    zip.file(path,new Uint8Array(await file.arrayBuffer()));
  }
  zip.file('manifest.json',JSON.stringify({format,project:'project.json',files},null,2));
  progress('Preparing backup…');
  const result=await zip.generateAsync({type:'uint8array',compression:'STORE'});
  return new Blob([new Uint8Array(result).buffer],{type:'application/zip'});
}
export async function readLocalArchive(file:Blob){
  let zip:JSZip;
  try{zip=await JSZip.loadAsync(await file.arrayBuffer(),{checkCRC32:true})}
  catch{throw Error('This ZIP is damaged or incomplete. Choose a complete QualiVision backup. Your current project is unchanged.')}
  const manifest=zip.file('manifest.json'),project=zip.file('project.json');
  if(!manifest||!project)throw Error('Choose a QualiVision project backup. A history ZIP must be extracted first.');
  const doc=JSON.parse(await manifest.async('string'));
  if(doc.format!==format||doc.project!=='project.json'||!Array.isArray(doc.files))throw Error('Invalid backup manifest.');
  const value=projectBackup(JSON.parse(await project.async('string')));
  const expected=new Map(backupInventory(value.study).map(f=>[f.key,f]));
  const files:BackupFile[]=[];
  let bytes=0;
  for(const [i,item] of doc.files.entries()){
    if(!item||!expected.has(item.key)||item.path!==expected.get(item.key)!.path||
      item.entry!=='originals/'+String(i+1).padStart(5,'0')+'.bin'||typeof item.type!=='string'||
      !Number.isSafeInteger(item.bytes)||item.bytes<0||(bytes+=item.bytes)>limit)throw Error('Invalid original file in backup.');
    expected.delete(item.key);
    const entry=zip.file(item.entry);
    if(!entry)throw Error('An original file is missing from this backup.');
    const data=await entry.async('uint8array');
    if(data.byteLength!==item.bytes)throw Error('An original file is damaged.');
    files.push({key:item.key,path:item.path,file:new Blob([new Uint8Array(data).buffer],{type:item.type})});
  }
  if(expected.size)throw Error('This backup does not include all its originals.');
  return {...value,files};
}
